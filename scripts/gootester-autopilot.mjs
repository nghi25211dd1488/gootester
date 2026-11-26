#!/usr/bin/env node
/**
 * scripts/gootester-autopilot.mjs — 1-Command End-to-End Customer Automation CLI (V12-F)
 * --------------------------------------------------------------------------------------
 * Executes the complete 100% automated loop in 1 command without opening a browser:
 *   1. Inspect APK binary & compute SHA-256 locally
 *   2. Bootstrap campaign (& optional promo code redemption) via POST /api/v1/agent/campaigns/bootstrap
 *   3. Zero-Trust Local Google Play Developer API v3 track discovery & testers@gootester.com Google Group merge
 *      (Service Account JSON stays 100% local on developer's machine!)
 *   4. Stream raw binary APK (<= 150 MB, zero Base64) to R2 & trigger physical TINNO P780 QA
 *      via PUT /api/v1/agent/releases/upload-binary?run_qa=1
 *   5. Poll /api/v1/agent/qa-jobs/:jobId/diagnostics until completion
 *   6. Download every captured PNG screenshot via /api/v1/agent/artifacts/:artifactId/raw into local folder
 *   7. Fetch unified live tracking feed via GET /api/v1/agent/campaigns/:id/events-feed
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { runLocalPlaySyncCli } from "./gootester-play-sync.mjs";

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (!tok.startsWith("--")) continue;
    const key = tok.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      args[key] = true;
    } else {
      args[key] = next;
      i++;
    }
  }
  return args;
}

export async function runGootesterAutopilot({
  apiUrl = "https://gootester.com",
  apiKey,
  appPackage,
  appName = "",
  versionCode = 1,
  versionName = "1.0.0",
  planTier = "standard",
  promoCode = "",
  apkPath,
  serviceAccountPath = "",
  serviceAccountJson = "",
  playTrack = null,
  googleGroup = "gootester-community@googlegroups.com",
  queueLane = "L0_express",
  rotationCount = 1,
  screenshotsDir = "./build/gootester-screenshots",
  maxPollAttempts = 20,
  pollIntervalMs = 2000,
  fetchFn = globalThis.fetch,
  sleepFn = (ms) => new Promise((r) => setTimeout(r, ms))
}) {
  const baseUrl = String(apiUrl || "https://gootester.com").replace(/\/+$/, "");
  if (!apiKey) {
    return { ok: false, stage: "config", code: "API_KEY_REQUIRED", error: "GOOTESTER_API_KEY is required." };
  }
  if (!appPackage) {
    return { ok: false, stage: "config", code: "APP_PACKAGE_REQUIRED", error: "--package <com.example.app> is required." };
  }
  if (!apkPath || !fs.existsSync(path.resolve(apkPath))) {
    return { ok: false, stage: "apk_read", code: "APK_NOT_FOUND", error: `APK file not found: ${apkPath || "(missing)"}` };
  }

  const resolvedApkPath = path.resolve(apkPath);
  const apkBytes = fs.readFileSync(resolvedApkPath);
  const apkSha256 = crypto.createHash("sha256").update(apkBytes).digest("hex");

  const authHeaders = {
    Authorization: `Bearer ${apiKey}`,
    Accept: "application/json"
  };

  // Step 1: Bootstrap campaign (+ optional 100% promo code)
  const bootResp = await fetchFn(`${baseUrl}/api/v1/agent/campaigns/bootstrap`, {
    method: "POST",
    headers: { ...authHeaders, "Content-Type": "application/json" },
    body: JSON.stringify({
      app_package: appPackage,
      app_name: appName || appPackage.split(".").pop() || appPackage,
      version_code: Number(versionCode),
      version_name: String(versionName),
      plan_tier: planTier,
      ...(promoCode ? { promo_code: promoCode } : {})
    })
  });
  const bootJson = await bootResp.json().catch(() => ({}));
  if (!bootResp.ok || !bootJson.ok) {
    return {
      ok: false,
      stage: "bootstrap",
      status: bootResp.status,
      error: bootJson?.error?.message || `Bootstrap failed (HTTP ${bootResp.status})`,
      response: bootJson
    };
  }
  const campaignId = bootJson.campaign_id || bootJson.campaign?.id;

  // Step 2: Optional Local Zero-Trust Google Play Track Discovery & testers@gootester.com Google Group Merge
  let playSyncSummary = null;
  if (serviceAccountPath || serviceAccountJson) {
    const syncRes = await runLocalPlaySyncCli({
      serviceAccountPath,
      serviceAccountJson,
      packageName: appPackage,
      campaignId,
      apiUrl: baseUrl,
      apiKey,
      googleGroup,
      track: playTrack,
      commit: true,
      autoLaunch: true,
      fetchFn
    });
    if (!syncRes.ok) {
      return { ok: false, stage: "play_sync", error: syncRes.error, details: syncRes };
    }
    playSyncSummary = syncRes;
  }

  // Step 3: Stream raw binary APK directly to Cloudflare R2 & trigger physical TINNO P780 QA
  const qs = new URLSearchParams({
    campaign_id: campaignId,
    app_package: appPackage,
    version_code: String(versionCode),
    version_name: String(versionName),
    queue_lane: queueLane,
    rotation_count: String(rotationCount),
    run_qa: "1"
  });
  const uploadResp = await fetchFn(`${baseUrl}/api/v1/agent/releases/upload-binary?${qs.toString()}`, {
    method: "PUT",
    headers: {
      ...authHeaders,
      "Content-Type": "application/vnd.android.package-archive",
      "X-Apk-Sha256": apkSha256
    },
    body: apkBytes
  });
  const uploadJson = await uploadResp.json().catch(() => ({}));
  if (!uploadResp.ok || !uploadJson.ok) {
    return {
      ok: false,
      stage: "upload_binary",
      status: uploadResp.status,
      error: uploadJson?.error?.message || `Binary APK upload failed (HTTP ${uploadResp.status})`,
      response: uploadJson
    };
  }

  const jobId = uploadJson.job?.job_id || uploadJson.job?.id || null;

  // Step 4: Poll P780 diagnostics until terminal
  let diagnostics = null;
  const terminalStatuses = new Set(["succeeded", "failed", "inconclusive", "canceled", "dead_letter"]);
  if (jobId) {
    for (let attempt = 1; attempt <= Math.max(1, maxPollAttempts); attempt++) {
      const diagResp = await fetchFn(`${baseUrl}/api/v1/agent/qa-jobs/${encodeURIComponent(jobId)}/diagnostics`, {
        method: "GET",
        headers: authHeaders
      });
      const diagJson = await diagResp.json().catch(() => ({}));
      if (diagResp.ok && diagJson.ok) {
        diagnostics = diagJson;
        if (terminalStatuses.has(String(diagJson.job_status || ""))) {
          break;
        }
      }
      if (attempt < maxPollAttempts && pollIntervalMs > 0) {
        await sleepFn(pollIntervalMs);
      }
    }
  }

  // Step 5: Download captured PNG screenshots locally
  const downloadedScreenshots = [];
  const shots = Array.isArray(diagnostics?.screenshots) ? diagnostics.screenshots : [];
  if (shots.length > 0) {
    const outDir = path.resolve(screenshotsDir);
    fs.mkdirSync(outDir, { recursive: true });
    for (const shot of shots) {
      const rawUrl = shot.download_url || (shot.raw_path ? `${baseUrl}${shot.raw_path}` : null);
      if (!rawUrl) continue;
      const ssResp = await fetchFn(rawUrl, { method: "GET", headers: authHeaders });
      if (!ssResp.ok) continue;
      const bytes = new Uint8Array(await ssResp.arrayBuffer());
      const safeName = `${shot.opaque_id || "device"}_${(shot.case_id || shot.artifact_id).replace(/[^a-zA-Z0-9._-]/g, "_")}.png`;
      const destPath = path.join(outDir, safeName);
      fs.writeFileSync(destPath, bytes);
      downloadedScreenshots.push({
        artifact_id: shot.artifact_id,
        opaque_id: shot.opaque_id,
        case_id: shot.case_id,
        sha256: shot.sha256,
        byte_size: bytes.byteLength,
        saved_path: destPath
      });
    }
  }

  // Step 6: Fetch unified live tracking feed
  let liveFeed = null;
  const feedResp = await fetchFn(`${baseUrl}/api/v1/agent/campaigns/${encodeURIComponent(campaignId)}/events-feed`, {
    method: "GET",
    headers: authHeaders
  });
  if (feedResp.ok) {
    liveFeed = await feedResp.json().catch(() => null);
  }

  return {
    ok: true,
    campaign_id: campaignId,
    app_package: appPackage,
    apk_sha256: apkSha256,
    apk_size_bytes: apkBytes.byteLength,
    bootstrap: { activated: Boolean(bootJson.activated), campaign_status: bootJson.campaign?.status || null },
    play_sync: playSyncSummary,
    release: uploadJson.release,
    job_id: jobId,
    diagnostics_summary: diagnostics
      ? {
          job_status: diagnostics.job_status,
          aggregate_outcome: diagnostics.aggregate_outcome,
          ram_pss_mb: diagnostics.ram_pss_mb,
          jank_pct: diagnostics.jank_pct,
          crash_count: diagnostics.crash_count,
          anr_count: diagnostics.anr_count
        }
      : null,
    downloaded_screenshots: downloadedScreenshots,
    live_feed_events_count: liveFeed?.total_events ?? 0,
    live_feed_url: `${baseUrl}/api/v1/agent/campaigns/${encodeURIComponent(campaignId)}/events-feed`,
    counts_toward_human_testers: false
  };
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.help) {
    console.log(
      [
        "Usage: node scripts/gootester-autopilot.mjs --package <com.example.app> --apk <path.apk> [options]",
        "  --name <App Name>              App display name",
        "  --version-code <int>           APK versionCode (default: 1)",
        "  --version-name <str>           APK versionName (default: 1.0.0)",
        "  --plan <basic|standard|premium>",
        "  --promo-code <code>            Optional 100% promo code",
        "  --service-account <path.json>  Optional local Play Service Account JSON (stays 100% local)",
        "  --track <alpha>                Optional Google Play closed testing track",
        "  --lane <L0_express|L1_standard|L2_deep>",
        "  --screenshots-dir <dir>        Output folder for downloaded PNG screenshots (default: ./build/gootester-screenshots)",
        "  --api-url <url>                GOOtester API base URL (default: GOOTESTER_API_URL or https://gootester.com)"
      ].join("\n")
    );
    process.exit(0);
  }

  const res = await runGootesterAutopilot({
    apiUrl: String(args["api-url"] || process.env.GOOTESTER_API_URL || "https://gootester.com"),
    apiKey: String(args["api-key"] || process.env.GOOTESTER_API_KEY || ""),
    appPackage: String(args.package || process.env.GOOTESTER_APP_PACKAGE || ""),
    appName: String(args.name || ""),
    versionCode: Number(args["version-code"] || 1),
    versionName: String(args["version-name"] || "1.0.0"),
    planTier: String(args.plan || "standard"),
    promoCode: String(args["promo-code"] || ""),
    apkPath: String(args.apk || ""),
    serviceAccountPath: String(args["service-account"] || process.env.GOOGLE_APPLICATION_CREDENTIALS || ""),
    playTrack: typeof args.track === "string" ? args.track : null,
    googleGroup: String(args.group || "gootester-community@googlegroups.com"),
    queueLane: String(args.lane || "L0_express"),
    rotationCount: Number(args["rotation-count"] || 1),
    screenshotsDir: String(args["screenshots-dir"] || "./build/gootester-screenshots")
  });
  console.log(JSON.stringify(res, null, 2));
  process.exit(res.ok ? 0 : 1);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  main().catch((err) => {
    console.error(JSON.stringify({ ok: false, error: err?.message || "Unexpected error" }));
    process.exit(1);
  });
}
