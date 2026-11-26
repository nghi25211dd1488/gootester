#!/usr/bin/env node
/**
 * scripts/gootester-play-sync.mjs — Zero-Trust Local Google Play Developer API v3 Sync CLI
 * ----------------------------------------------------------------------------------------
 * Keeps your Google Play Service Account JSON 100% LOCAL on your machine!
 * 1. Reads local Service Account JSON (`--service-account <path>`, `--sa-key <path>`, or `GOOGLE_APPLICATION_CREDENTIALS`).
 * 2. Calls Google Play Developer API v3 directly from your machine:
 *      edits.insert -> edits.tracks.list -> edits.testers.get -> merge Google Group ->
 *      edits.testers.update -> edits.commit.
 * 3. Reports ONLY verified non-secret track metadata to `POST /api/v1/agent/campaigns/:id/play-track-synced`
 *    so GOOtester auto-completes setup and launches your campaign!
 */

import fs from "node:fs";
import path from "node:path";
import { syncPlayClosedTestingTrack } from "../src/lib/play_console_sync_v12f.js";

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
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

export async function runLocalPlaySyncCli({
  serviceAccountPath,
  serviceAccountJson,
  packageName,
  campaignId,
  apiUrl = "https://gootester.com",
  apiKey = "",
  googleGroup = process.env.GOOTESTER_GOOGLE_GROUP || "gootester-community@googlegroups.com",
  track = null,
  commit = true,
  autoLaunch = true,
  fetchFn = globalThis.fetch,
  nowSec = Math.floor(Date.now() / 1000)
}) {
  let saRaw = serviceAccountJson;
  if (!saRaw) {
    const resolvedPath = serviceAccountPath || process.env.GOOGLE_APPLICATION_CREDENTIALS || "";
    if (!resolvedPath) {
      return {
        ok: false,
        code: "SERVICE_ACCOUNT_PATH_REQUIRED",
        error: "Pass --service-account <path.json> (or --sa-key <path.json>) or set GOOGLE_APPLICATION_CREDENTIALS."
      };
    }
    const absPath = path.resolve(resolvedPath);
    if (!fs.existsSync(absPath)) {
      return { ok: false, code: "SERVICE_ACCOUNT_FILE_NOT_FOUND", error: `File not found: ${absPath}` };
    }
    saRaw = fs.readFileSync(absPath, "utf8");
  }

  // 1. Execute Google Play Developer API v3 strictly locally (Service Account key NEVER leaves machine)
  const playRes = await syncPlayClosedTestingTrack({
    serviceAccount: saRaw,
    packageName,
    googleGroup,
    track,
    commit,
    fetchFn,
    nowSec
  });
  saRaw = "";
  if (!playRes.ok) return playRes;

  // 2. Optionally report verified non-secret metadata to GOOtester
  let reported = null;
  if (campaignId && apiKey) {
    const reportUrl = `${apiUrl.replace(/\/+$/, "")}/api/v1/agent/campaigns/${encodeURIComponent(campaignId)}/play-track-synced`;
    const reportBody = {
      track: playRes.track,
      google_group: playRes.google_group_target,
      google_groups_count: playRes.google_groups_count,
      google_group_added: playRes.google_group_added,
      latest_version_code: playRes.latest_version_code,
      latest_version_name: playRes.latest_version_name,
      release_status: playRes.release_status,
      country_targeting: playRes.country_targeting,
      edit_committed: playRes.edit_committed,
      auto_launch: autoLaunch,
      source: "local_delegated_cli_v12f"
    };
    const resp = await fetchFn(reportUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      body: JSON.stringify(reportBody)
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return {
        ok: false,
        code: data?.error?.code || "GOOTESTER_REPORT_FAILED",
        status: resp.status,
        error: data?.error?.message || `Failed to report Play sync to GOOtester (HTTP ${resp.status}).`,
        play_sync: playRes
      };
    }
    reported = data;
  }

  return {
    ok: true,
    local_zero_trust: true,
    play_sync: playRes,
    gootester_report: reported
  };
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.help) {
    console.log(
      [
        "Usage: node scripts/gootester-play-sync.mjs --package <com.example.app> [options]",
        "  --service-account <path>   Path to Google Play Service Account JSON (alias: --sa-key, or GOOGLE_APPLICATION_CREDENTIALS)",
        "  --sa-key <path>            Alias for --service-account <path>",
        "  --campaign-id <id>         GOOtester campaign ID to auto-update & launch",
        "  --track <name>             Optional Play track name (default: auto-discover alpha/closed track)",
        "  --group <email>            Google Group email to merge (default: GOOTESTER_GOOGLE_GROUP or gootester-community@googlegroups.com)",
        "  --api-url <url>            GOOtester API base URL (default: GOOTESTER_API_URL or https://gootester.com)",
        "  --dry-run                  Skip edits.commit"
      ].join("\n")
    );
    process.exit(0);
  }

  const res = await runLocalPlaySyncCli({
    serviceAccountPath: args["service-account"] || args["sa-key"] || process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_PATH || "",
    serviceAccountJson: process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON || "",
    packageName: String(args.package || process.env.GOOTESTER_APP_PACKAGE || ""),
    campaignId: String(args["campaign-id"] || process.env.GOOTESTER_CAMPAIGN_ID || ""),
    apiUrl: String(args["api-url"] || process.env.GOOTESTER_API_URL || "https://gootester.com"),
    apiKey: String(args["api-key"] || process.env.GOOTESTER_API_KEY || ""),
    googleGroup: String(args.group || process.env.GOOTESTER_GOOGLE_GROUP || "gootester-community@googlegroups.com"),
    track: typeof args.track === "string" ? args.track : null,
    commit: !args["dry-run"],
    autoLaunch: !args["no-launch"]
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
