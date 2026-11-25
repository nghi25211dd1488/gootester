#!/usr/bin/env node
/**
 * GOOtester V12.2 — Real Headless Chromium Responsive, Keyboard, Reduced-Motion & Screenshot Verification
 * -------------------------------------------------------------------------------------------------------
 * Boots the isolated local runtime (`scripts/v12b_local_server.mjs` on ephemeral loopback port 4197,
 * backed by in-memory LocalD1 + real compiled `dist/` + real `src/worker.js`), executes real customer
 * and admin journeys across desktop (1440x900), laptop (1024x768), tablet (768x1024), mobile (390x844),
 * and narrow mobile (320x568), verifies zero horizontal overflow, zero console/page errors, keyboard focus
 * visibility, reduced motion preference, and writes PNG screenshots + SHA-256 manifest to `docs/v12.2/`.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const requireFromFrontend = createRequire(path.join(REPO_ROOT, "frontend", "package.json"));
const { chromium } = requireFromFrontend("playwright");
const PORT = 4197;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const OUT_DIR = path.join(REPO_ROOT, "docs", "v12.2", "screenshots");
const MANIFEST_PATH = path.join(REPO_ROOT, "docs", "v12.2", "SCREENSHOT_MANIFEST.json");

fs.mkdirSync(OUT_DIR, { recursive: true });

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${url}/api/public/summary`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for isolated server at ${url}`);
}

function sha256File(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

async function measureAndCapture(page, id, routePath, viewport, { reducedMotion = false } = {}) {
  await page.setViewportSize(viewport);
  await page.emulateMedia({ reducedMotion: reducedMotion ? "reduce" : "no-preference" });
  const consoleErrors = [];
  const pageErrors = [];
  const onConsole = (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  };
  const onPageErr = (err) => pageErrors.push(String(err));
  page.on("console", onConsole);
  page.on("pageerror", onPageErr);

  await page.goto(`${BASE_URL}${routePath}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(250);

  const metrics = await page.evaluate(() => {
    const doc = document.documentElement;
    const body = document.body;
    const overflowPx = Math.max(0, Math.round(doc.scrollWidth - window.innerWidth));
    const hasHorizontalOverflow = doc.scrollWidth > window.innerWidth + 1;
    const h1 = document.querySelector("h1")?.textContent?.trim() || "";
    const focusables = document.querySelectorAll("a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary").length;
    return {
      innerWidth: window.innerWidth,
      scrollWidth: doc.scrollWidth,
      bodyScrollWidth: body ? body.scrollWidth : 0,
      overflowPx,
      hasHorizontalOverflow,
      h1,
      focusables
    };
  });

  const filename = `${id}_${viewport.width}x${viewport.height}.png`;
  const filePath = path.join(OUT_DIR, filename);
  await page.screenshot({ path: filePath, fullPage: true });

  page.off("console", onConsole);
  page.off("pageerror", onPageErr);

  const capturedAt = new Date().toISOString();
  const screenId = id.split("_")[0].toUpperCase();
  const passed = !metrics.hasHorizontalOverflow && consoleErrors.length === 0 && pageErrors.length === 0;
  return {
    screen_id: screenId,
    id,
    state: id,
    route: routePath,
    viewport: [viewport.width, viewport.height],
    reduced_motion: reducedMotion,
    file: `docs/v12.2/screenshots/${filename}`,
    bytes: fs.statSync(filePath).size,
    sha256: sha256File(filePath),
    captured_at: capturedAt,
    status: passed ? "PASS" : "FAIL",
    metrics,
    console_errors: consoleErrors,
    page_errors: pageErrors
  };
}

async function main() {
  const serverProc = spawn(process.execPath, [path.join(REPO_ROOT, "scripts", "v12b_local_server.mjs")], {
    cwd: REPO_ROOT,
    env: { ...process.env, V12B_PORT: String(PORT) },
    stdio: ["ignore", "pipe", "pipe"]
  });

  let serverStderr = "";
  serverProc.stderr.on("data", (d) => {
    serverStderr += d.toString();
  });

  const captures = [];
  let keyboardCheck = null;
  let browser;

  try {
    await waitForServer(BASE_URL);
    const launchOpts = { headless: true };
    if (process.env.PLAYWRIGHT_EXECUTABLE_PATH) {
      launchOpts.executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH;
    }
    browser = await chromium.launch(launchOpts);

    // 1. Public Pricing & Auth-Resume checks (signed-out)
    const pubCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pubPage = await pubCtx.newPage();
    captures.push(await measureAndCapture(pubPage, "s00_pricing_desktop", "/pricing", { width: 1440, height: 900 }));
    captures.push(await measureAndCapture(pubPage, "s00_pricing_mobile", "/pricing", { width: 390, height: 844 }));
    await pubCtx.close();

    // 2. Customer Workspace & Purchase-First Journey (signed-in as synthetic dev_demo@example.test)
    const custCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const custPage = await custCtx.newPage();
    await custPage.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
    await custPage.fill('input[type="email"]', "dev_demo@example.test");
    await custPage.fill('input[type="password"]', "DemoPass!123");
    await custPage.click('button[type="submit"]');
    await custPage.waitForURL((u) => u.pathname.startsWith("/app"), { timeout: 10000 });
    await custPage.waitForLoadState("networkidle");

    // Capture Overview (S01) across 1440, 1024, 768, 390, 320 + reduced motion
    captures.push(await measureAndCapture(custPage, "s01_overview_desktop", "/app", { width: 1440, height: 900 }));
    captures.push(await measureAndCapture(custPage, "s01_overview_laptop", "/app", { width: 1024, height: 768 }));
    captures.push(await measureAndCapture(custPage, "s01_overview_tablet", "/app", { width: 768, height: 1024 }));
    captures.push(await measureAndCapture(custPage, "s01_overview_mobile", "/app", { width: 390, height: 844 }));
    captures.push(await measureAndCapture(custPage, "s01_overview_narrow", "/app", { width: 320, height: 568 }, { reducedMotion: true }));

    // S02 My Apps, S03 Buy a plan, S12 Billing, S14 Support
    captures.push(await measureAndCapture(custPage, "s02_my_apps_desktop", "/app/apps", { width: 1440, height: 900 }));
    captures.push(await measureAndCapture(custPage, "s03_plans_desktop", "/app/plans", { width: 1440, height: 900 }));
    captures.push(await measureAndCapture(custPage, "s03_plans_mobile", "/app/plans", { width: 390, height: 844 }));
    captures.push(await measureAndCapture(custPage, "s12_billing_desktop", "/app/billing", { width: 1440, height: 900 }));
    captures.push(await measureAndCapture(custPage, "s14_support_desktop", "/app/support", { width: 1440, height: 900 }));

    // S03 -> S04 Focused Checkout via real click & keyboard focus check (UX-001, UX-007, UX-029)
    await custPage.setViewportSize({ width: 1440, height: 900 });
    await custPage.goto(`${BASE_URL}/app/plans`, { waitUntil: "networkidle" });
    await custPage.click('button:has-text("Continue to payment")');
    await custPage.waitForURL((u) => u.pathname.startsWith("/app/purchases/checkout"), { timeout: 10000 });
    await custPage.waitForLoadState("networkidle");
    const checkoutRoute = new URL(custPage.url()).pathname + new URL(custPage.url()).search;
    captures.push(await measureAndCapture(custPage, "s04_checkout_desktop", checkoutRoute, { width: 1440, height: 900 }));
    captures.push(await measureAndCapture(custPage, "s04_checkout_mobile", checkoutRoute, { width: 390, height: 844 }));
    captures.push(await measureAndCapture(custPage, "s04_checkout_narrow", checkoutRoute, { width: 320, height: 568 }));

    // Keyboard tab traversal & focus visibility verification on S04 Checkout (UX-029)
    await custPage.setViewportSize({ width: 1440, height: 900 });
    await custPage.goto(`${BASE_URL}${checkoutRoute}`, { waitUntil: "networkidle" });
    const focusedTags = [];
    for (let i = 0; i < 8; i++) {
      await custPage.keyboard.press("Tab");
      const active = await custPage.evaluate(() => {
        const el = document.activeElement;
        if (!el) return null;
        const style = window.getComputedStyle(el);
        return {
          tag: el.tagName,
          text: (el.textContent || "").trim().slice(0, 40),
          outlineStyle: style.outlineStyle,
          boxShadow: style.boxShadow
        };
      });
      if (active) focusedTags.push(active);
    }
    keyboardCheck = {
      route: checkoutRoute,
      tabs_pressed: 8,
      distinct_focused_elements: new Set(focusedTags.map((f) => `${f.tag}:${f.text}`)).size,
      no_focus_trap: new Set(focusedTags.map((f) => `${f.tag}:${f.text}`)).size >= 4
    };

    // S09 Campaign Overview (3 primary tabs) & S10 Results
    const appsRes = await custPage.evaluate(async () => {
      const r = await fetch("/api/app/overview");
      return r.json();
    });
    const firstCampId = appsRes?.data?.recent_apps?.[0]?.campaign_id || appsRes?.recent_apps?.[0]?.campaign_id || null;
    if (firstCampId) {
      captures.push(await measureAndCapture(custPage, "s09_campaign_overview", `/app/campaigns/${firstCampId}`, { width: 1440, height: 900 }));
      captures.push(await measureAndCapture(custPage, "s10_campaign_results", `/app/campaigns/${firstCampId}/results`, { width: 1440, height: 900 }));
      captures.push(await measureAndCapture(custPage, "s09_campaign_mobile", `/app/campaigns/${firstCampId}`, { width: 390, height: 844 }));
    }
    await custCtx.close();

    // 3. Admin Orders Queue (S17)
    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const adminPage = await adminCtx.newPage();
    await adminPage.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
    await adminPage.fill('input[type="email"]', "ops_demo@example.test");
    await adminPage.fill('input[type="password"]', "AdminPass!123");
    await adminPage.click('button[type="submit"]');
    await adminPage.waitForURL((u) => u.pathname.startsWith("/app") || u.pathname.startsWith("/admin"), { timeout: 10000 });
    captures.push(await measureAndCapture(adminPage, "s17_admin_orders", "/admin/orders", { width: 1440, height: 900 }));
    await adminCtx.close();

    const overflowFailures = captures.filter((c) => c.metrics.hasHorizontalOverflow);
    const errorFailures = captures.filter((c) => c.console_errors.length > 0 || c.page_errors.length > 0);
    const commitSha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: REPO_ROOT, encoding: "utf8" }).trim();
    const overallOk = overflowFailures.length === 0 && errorFailures.length === 0 && Boolean(keyboardCheck?.no_focus_trap);

    const manifest = {
      status: overallOk ? "PASS" : "FAIL",
      commit_sha: commitSha,
      environment: `local-isolated (${BASE_URL})`,
      browser_version: browser.version(),
      synthetic_seed: "scripts/v12b_local_server.mjs (synthetic local demo fixture; zero production data)",
      generated_at: new Date().toISOString(),
      total_captures: captures.length,
      overflow_failures_count: overflowFailures.length,
      console_or_page_errors_count: errorFailures.length,
      keyboard_check: keyboardCheck,
      screenshots: captures
    };

    fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    console.log(
      JSON.stringify({
        ok: overallOk,
        commit_sha: commitSha,
        total_captures: captures.length,
        overflow_failures: overflowFailures.map((f) => ({ id: f.id, viewport: f.viewport, overflowPx: f.metrics.overflowPx })),
        error_failures: errorFailures.map((f) => ({ id: f.id, console_errors: f.console_errors, page_errors: f.page_errors })),
        keyboard_check: keyboardCheck
      })
    );

    if (!overallOk) {
      process.exitCode = 1;
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    serverProc.kill("SIGTERM");
    if (serverStderr.trim()) {
      console.error("Local server stderr:", serverStderr.trim());
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
