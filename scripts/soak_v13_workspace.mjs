#!/usr/bin/env node
/**
 * GOOtester V13 — Real Wall-Clock Browser Burn-In & Soak Harness
 * --------------------------------------------------------------
 * Executes a real wall-clock Chromium soak (NO fake clocks, NO time compression!) against
 * an isolated `scripts/v12b_local_server.mjs` (real Worker + LocalD1 0001..0011 + compiled dist/).
 *
 * Usage:
 *   node scripts/soak_v13_workspace.mjs --duration-sec=180      # 3-min burn-in (local Gate G5)
 *   node scripts/soak_v13_workspace.mjs --duration-sec=86400    # 24h real elapsed soak (V13-215)
 *   node scripts/soak_v13_workspace.mjs --duration-sec=259200   # 72h real elapsed soak (V13-216)
 *
 * Records real UTC start/end timestamps, monotonic elapsed seconds, CDP V8 JSHeapUsedSize,
 * DOM Node count, JSEventListeners, W05 poll counts, thread switching, inspector cycles,
 * offline/online recovery, and 401 reauth simulation into `docs/v13/SOAK_METRICS.json`.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const requireFromFrontend = createRequire(path.join(REPO_ROOT, "frontend", "package.json"));
const playwright = requireFromFrontend("playwright");

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? "true"];
  })
);
const DURATION_SEC = Math.max(30, Number(args["duration-sec"] || process.env.V13_SOAK_SEC || 180));
const SAMPLE_INTERVAL_SEC = Math.max(10, Number(args["sample-sec"] || 15));
const PORT = Number(args.port || process.env.V13_SOAK_PORT || 4215);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const OUT_PATH = path.join(REPO_ROOT, "docs", "v13", "SOAK_METRICS.json");
const CHECKPOINT_PATH =
  typeof args["checkpoint-path"] === "string" && args["checkpoint-path"] !== "true" && args["checkpoint-path"].trim()
    ? path.resolve(args["checkpoint-path"].trim())
    : process.env.V13_SOAK_CHECKPOINT_PATH
      ? path.resolve(process.env.V13_SOAK_CHECKPOINT_PATH.trim())
      : null;

function writeCheckpointAtomic(filePath, payload) {
  if (!filePath) return;
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
    fs.renameSync(tmp, filePath);
  } catch {
    // non-fatal telemetry write
  }
}

function resolveChromiumExe() {
  if (process.env.PLAYWRIGHT_EXECUTABLE_PATH) return process.env.PLAYWRIGHT_EXECUTABLE_PATH;
  const def = playwright.chromium.executablePath();
  if (def && fs.existsSync(def)) return def;
  const cacheRoot = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
  if (fs.existsSync(cacheRoot)) {
    for (const dir of fs.readdirSync(cacheRoot).sort().reverse()) {
      if (!dir.startsWith("chromium-")) continue;
      const cand = path.join(
        cacheRoot,
        dir,
        "chrome-mac-arm64",
        "Google Chrome for Testing.app",
        "Contents",
        "MacOS",
        "Google Chrome for Testing"
      );
      if (fs.existsSync(cand)) return cand;
    }
  }
  return def;
}

async function waitForServer(url, timeoutMs = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const r = await fetch(`${url}/api/public/summary`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Server at ${url} did not become ready`);
}

async function sampleCdpMetrics(cdp, page) {
  const { metrics } = await cdp.send("Performance.getMetrics");
  const map = Object.fromEntries(metrics.map((m) => [m.name, m.value]));
  const domStats = await page.evaluate(() => ({
    dom_elements: document.querySelectorAll("*").length,
    mounted_rows: document.querySelectorAll("[data-ws-msg-id]").length,
    active_animations: document.getAnimations().filter((a) => a.playState === "running").length,
    inline_styles: document.querySelectorAll("[style]").length
  }));
  return {
    utc: new Date().toISOString(),
    js_heap_used_mb: Number(((map.JSHeapUsedSize || 0) / (1024 * 1024)).toFixed(2)),
    js_heap_total_mb: Number(((map.JSHeapTotalSize || 0) / (1024 * 1024)).toFixed(2)),
    cdp_nodes: Math.round(map.Nodes || 0),
    js_event_listeners: Math.round(map.JSEventListeners || 0),
    ...domStats
  };
}

async function main() {
  const commitSha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: REPO_ROOT, encoding: "utf8" }).trim();
  const serverProc = spawn(process.execPath, [path.join(REPO_ROOT, "scripts", "v12b_local_server.mjs")], {
    cwd: REPO_ROOT,
    env: { ...process.env, V12B_PORT: String(PORT), V13_WORKSPACE_ENABLED: "true" },
    stdio: ["ignore", "pipe", "pipe"]
  });

  let browser = null;
  try {
    await waitForServer(BASE_URL);
    const exe = resolveChromiumExe();
    browser = await playwright.chromium.launch({ headless: true, executablePath: exe });
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Performance.enable");

    const consoleErrors = [];
    const pageErrors = [];
    let w05PollCount = 0;
    let totalApiRequests = 0;
    let failedApiRequests = 0;

    page.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push({ utc: new Date().toISOString(), text: m.text() });
    });
    page.on("pageerror", (e) => {
      pageErrors.push({ utc: new Date().toISOString(), error: String(e) });
    });
    page.on("request", (req) => {
      const u = req.url();
      if (u.includes("/api/")) totalApiRequests += 1;
      if (u.includes("/api/app/workspace/events")) w05PollCount += 1;
    });
    page.on("response", (res) => {
      if (res.url().includes("/api/") && res.status() >= 500) failedApiRequests += 1;
    });

    // Authenticate
    await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
    await page.fill('input[type="email"]', "dev_demo@example.test");
    await page.fill('input[type="password"]', "DemoPass!123");
    await page.click('button[type="submit"]');
    await page.waitForURL((u) => u.pathname.startsWith("/app"));
    await page.waitForSelector(".ws-shell");
    await page.waitForTimeout(400);

    const startedAtUtc = new Date().toISOString();
    const monoStartMs = performance.now();
    const samples = [];
    const cycleEvents = [];

    // Initial baseline sample
    samples.push({
      elapsed_sec: 0,
      phase: "baseline",
      w05_polls_cumulative: w05PollCount,
      ...(await sampleCdpMetrics(cdp, page))
    });

    let cycleNo = 0;
    let offlineTested = false;
    let reauthTested = false;
    let nextSampleAtMs = monoStartMs + SAMPLE_INTERVAL_SEC * 1000;

    while (performance.now() - monoStartMs < DURATION_SEC * 1000) {
      cycleNo += 1;
      const elapsedSec = (performance.now() - monoStartMs) / 1000;

      // Cycle workload: switch threads, scroll, toggle inspector panels, toggle palette
      const threadTargets = ["PocketHabit", "FocusTimer", "Confirming Play Console", "GOO Assistant"];
      const targetName = threadTargets[cycleNo % threadTargets.length];
      const threadBtn = page.locator(`.ws-sidebar button.ws-thread-item:has-text("${targetName}")`).first();
      if ((await threadBtn.count()) > 0) {
        await threadBtn.click();
        await page.waitForTimeout(350);
      }

      // Scroll transcript up and down
      await page.evaluate(() => {
        const sc = document.querySelector(".ws-scroll");
        if (sc) {
          sc.scrollTop = 0;
          sc.scrollTop = sc.scrollHeight;
        }
      });

      // Open/close inspector panels cleanly
      const panelBtns = [
        'button[aria-label="Billing"]',
        'button[aria-label="My apps"]',
        'button[aria-label="Tools"]',
        'button[aria-label="Account & Security"]'
      ];
      const panelSel = panelBtns[cycleNo % panelBtns.length];
      if ((await page.locator(panelSel).count()) > 0) {
        await page.click(panelSel);
        await page.waitForTimeout(350);
        const closeBtn = page.locator('.ws-inspector button[aria-label*="Close" i]').first();
        if ((await closeBtn.count()) > 0) {
          await closeBtn.click();
          await page.waitForTimeout(200);
        }
      }

      // Toggle command palette & close with Escape
      await page.keyboard.press("Control+k");
      await page.waitForTimeout(180);
      await page.keyboard.press("Escape");

      // Mid-soak offline/online reconnect test (~35% elapsed)
      if (!offlineTested && elapsedSec >= DURATION_SEC * 0.35) {
        offlineTested = true;
        await ctx.setOffline(true);
        await page.evaluate(() => window.dispatchEvent(new Event("offline")));
        await page.waitForSelector('[data-screen="S27"]', { timeout: 5000 });
        await page.waitForTimeout(2000);
        await ctx.setOffline(false);
        await page.evaluate(() => window.dispatchEvent(new Event("online")));
        await page.waitForTimeout(800);
        cycleEvents.push({
          elapsed_sec: Number(elapsedSec.toFixed(1)),
          event: "offline_online_reconnect",
          status: "PASS"
        });
      }

      // Late-soak 401 reauth halt + recovery verification (~70% elapsed) on dedicated secondary page
      if (!reauthTested && elapsedSec >= DURATION_SEC * 0.7) {
        reauthTested = true;
        const p2 = await ctx.newPage();
        await p2.route("**/api/app/workspace/events*", (route) =>
          route.fulfill({
            status: 401,
            contentType: "application/json",
            body: JSON.stringify({ ok: false, error: { code: "UNAUTHORIZED", message: "Expired" }, request_id: "req_soak_401" })
          })
        );
        await p2.goto(`${BASE_URL}/app?settle=1`, { waitUntil: "networkidle" });
        await p2.evaluate(() => window.dispatchEvent(new Event("focus")));
        await p2.waitForSelector('[data-screen="S28"]', { timeout: 6000 });
        await p2.close();
        cycleEvents.push({
          elapsed_sec: Number(elapsedSec.toFixed(1)),
          event: "401_reauth_halt_verified",
          status: "PASS"
        });
      }

      // Wait calmly until next sample or 4s cycle cadence so W05 polling runs naturally
      const waitMs = Math.min(4000, Math.max(500, DURATION_SEC * 1000 - (performance.now() - monoStartMs)));
      await page.waitForTimeout(waitMs);

      const nowMs = performance.now();
      const elapsedNowSec = Number(((nowMs - monoStartMs) / 1000).toFixed(2));
      if (nowMs >= nextSampleAtMs || nowMs - monoStartMs >= DURATION_SEC * 1000) {
        samples.push({
          elapsed_sec: Number(((nowMs - monoStartMs) / 1000).toFixed(1)),
          phase: "soak_sample",
          cycles_completed: cycleNo,
          w05_polls_cumulative: w05PollCount,
          ...(await sampleCdpMetrics(cdp, page))
        });
        nextSampleAtMs = nowMs + SAMPLE_INTERVAL_SEC * 1000;
      }

      if (CHECKPOINT_PATH) {
        const latestSample = samples[samples.length - 1] || null;
        writeCheckpointAtomic(CHECKPOINT_PATH, {
          status: "running",
          pid: process.pid,
          commit_sha: commitSha,
          started_at_utc: startedAtUtc,
          updated_at_utc: new Date().toISOString(),
          requested_duration_sec: DURATION_SEC,
          monotonic_elapsed_sec: elapsedNowSec,
          milestone_24h_reached: elapsedNowSec >= 86400,
          milestone_72h_reached: elapsedNowSec >= 259200,
          cycles_completed: cycleNo,
          w05_poll_requests: w05PollCount,
          total_api_requests: totalApiRequests,
          failed_5xx_api_requests: failedApiRequests,
          console_errors: consoleErrors.length,
          page_errors: pageErrors.length,
          offline_online_verified: offlineTested,
          reauth_401_verified: reauthTested,
          latest_sample: latestSample,
          recent_samples: samples.slice(-20)
        });
      }
    }

    // Final settled sample
    const endedAtUtc = new Date().toISOString();
    const totalElapsedSec = Number(((performance.now() - monoStartMs) / 1000).toFixed(2));
    samples.push({
      elapsed_sec: totalElapsedSec,
      phase: "final_settled",
      cycles_completed: cycleNo,
      w05_polls_cumulative: w05PollCount,
      ...(await sampleCdpMetrics(cdp, page))
    });

    const heaps = samples.map((s) => s.js_heap_used_mb);
    const domCounts = samples.map((s) => s.dom_elements);
    const heapGrowthMb = Number((heaps[heaps.length - 1] - heaps[0]).toFixed(2));
    const maxDomNodes = Math.max(...domCounts);
    const pollsPerMin = Number((w05PollCount / Math.max(0.1, totalElapsedSec / 60)).toFixed(2));

    const burnInPassed =
      pageErrors.length === 0 &&
      consoleErrors.length === 0 &&
      failedApiRequests === 0 &&
      maxDomNodes < 1500 &&
      offlineTested &&
      reauthTested &&
      samples.every((s) => s.inline_styles === 0);

    const report = {
      ok: burnInPassed,
      commit_sha: commitSha,
      soak_kind:
        DURATION_SEC >= 259200
          ? "72h_real_elapsed_soak"
          : DURATION_SEC >= 86400
            ? "24h_real_elapsed_soak"
            : "multi_minute_local_burn_in_not_24h_or_72h",
      v13_215_24h_status: DURATION_SEC >= 86400 && burnInPassed ? "PASS" : "NOT_RUN",
      v13_216_72h_status: DURATION_SEC >= 259200 && burnInPassed ? "PASS" : "NOT_RUN",
      environment: {
        browser: `Chromium ${browser.version()}`,
        platform: `${os.platform()} ${os.arch()}`,
        cpu: os.cpus()[0]?.model || "unknown",
        total_mem_gb: Number((os.totalmem() / (1024 ** 3)).toFixed(1)),
        target_url: BASE_URL
      },
      started_at_utc: startedAtUtc,
      ended_at_utc: endedAtUtc,
      requested_duration_sec: DURATION_SEC,
      monotonic_elapsed_sec: totalElapsedSec,
      cycles_completed: cycleNo,
      summary: {
        js_heap_start_mb: heaps[0],
        js_heap_end_mb: heaps[heaps.length - 1],
        js_heap_max_mb: Math.max(...heaps),
        js_heap_delta_mb: heapGrowthMb,
        dom_elements_start: domCounts[0],
        dom_elements_end: domCounts[domCounts.length - 1],
        dom_elements_max: maxDomNodes,
        w05_poll_requests: w05PollCount,
        w05_polls_per_min: pollsPerMin,
        total_api_requests: totalApiRequests,
        failed_5xx_api_requests: failedApiRequests,
        console_errors: consoleErrors.length,
        page_errors: pageErrors.length,
        offline_online_verified: offlineTested,
        reauth_401_verified: reauthTested
      },
      cycle_events: cycleEvents,
      samples
    };

    fs.writeFileSync(OUT_PATH, `${JSON.stringify(report, null, 2)}\n`, "utf8");
    if (CHECKPOINT_PATH) {
      writeCheckpointAtomic(CHECKPOINT_PATH, {
        ...report,
        status: "completed",
        pid: process.pid,
        updated_at_utc: endedAtUtc,
        milestone_24h_reached: totalElapsedSec >= 86400,
        milestone_72h_reached: totalElapsedSec >= 259200
      });
    }
    console.log(JSON.stringify({ ok: burnInPassed, soak_kind: report.soak_kind, monotonic_elapsed_sec: totalElapsedSec, summary: report.summary }, null, 2));
    if (!burnInPassed) process.exitCode = 1;
  } finally {
    if (browser) await browser.close().catch(() => {});
    serverProc.kill("SIGTERM");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
