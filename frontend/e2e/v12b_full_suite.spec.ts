import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";
import { test, expect, type Page } from "@playwright/test";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");
const SCREENSHOT_DIR = path.join(REPO_ROOT, "docs/v12b/screenshots");
const MANIFEST_PATH = path.join(REPO_ROOT, "docs/v12b/SCREENSHOT_MANIFEST.json");
const MATRIX_RESULTS_PATH = path.join(REPO_ROOT, "test-artifacts/v12b-e2e-summary.json");

interface ScreenSpec {
  id: string;
  area: "public" | "auth" | "customer" | "admin" | "system";
  route: string;
  state: string;
  fixtureId: string;
  criticalWidths?: number[];
  expectText?: string;
}

const ALL_46_SCREENS: ScreenSpec[] = [
  // Public (P01-P06)
  { id: "P01", area: "public", route: "/", state: "default", fixtureId: "synth_public_cap16", criticalWidths: [320, 768, 920, 1280] },
  { id: "P02", area: "public", route: "/pricing", state: "default", fixtureId: "synth_public_cap16", criticalWidths: [320, 768, 920, 1280] },
  { id: "P03", area: "public", route: "/how-it-works", state: "default", fixtureId: "synth_public_cap16" },
  { id: "P04", area: "public", route: "/faq", state: "default", fixtureId: "synth_public_cap16" },
  { id: "P05", area: "public", route: "/support", state: "default", fixtureId: "synth_public_cap16" },
  { id: "P06", area: "public", route: "/legal/terms", state: "default", fixtureId: "synth_public_cap16" },

  // Auth (U01-U04)
  { id: "U01", area: "auth", route: "/login", state: "default", fixtureId: "synth_anon", criticalWidths: [320, 768, 920, 1280] },
  { id: "U02", area: "auth", route: "/register", state: "default", fixtureId: "synth_anon" },
  { id: "U03", area: "auth", route: "/verify-email", state: "default", fixtureId: "synth_anon" },
  { id: "U04", area: "auth", route: "/forgot-password", state: "default", fixtureId: "synth_anon" },

  // System (X01)
  { id: "X01", area: "system", route: "/404", state: "default", fixtureId: "synth_system_error" },

  // Customer Console (C01-C17)
  { id: "C01", area: "customer", route: "/app", state: "default", fixtureId: "synth_dev_demo", criticalWidths: [320, 768, 920, 1280] },
  { id: "C02", area: "customer", route: "/app/new", state: "default", fixtureId: "synth_dev_demo" },
  { id: "C03", area: "customer", route: "/app/campaigns/cmp_draft_03/plan", state: "default", fixtureId: "synth_dev_demo" },
  { id: "C04", area: "customer", route: "/app/campaigns/cmp_draft_03/checkout", state: "default", fixtureId: "synth_dev_demo" },
  { id: "C05", area: "customer", route: "/app/checkout/return?order_id=ord_demo_03&campaign_id=cmp_draft_03", state: "pending", fixtureId: "synth_dev_demo" },
  { id: "C06", area: "customer", route: "/app/campaigns/cmp_setup_02/setup", state: "reachability-404", fixtureId: "synth_dev_demo", criticalWidths: [320, 768, 920, 1280] },
  { id: "C07", area: "customer", route: "/app/campaigns/cmp_active_01", state: "default", fixtureId: "synth_dev_demo", criticalWidths: [320, 768, 920, 1280] },
  { id: "C08", area: "customer", route: "/app/campaigns/cmp_active_01/testers", state: "default", fixtureId: "synth_dev_demo" },
  { id: "C09", area: "customer", route: "/app/campaigns/cmp_active_01/activity", state: "default", fixtureId: "synth_dev_demo" },
  { id: "C10", area: "customer", route: "/app/campaigns/cmp_active_01/feedback", state: "default", fixtureId: "synth_dev_demo" },
  { id: "C11", area: "customer", route: "/app/campaigns/cmp_active_01/report", state: "default", fixtureId: "synth_dev_demo" },
  { id: "C12", area: "customer", route: "/app/campaigns/cmp_active_01/production", state: "default", fixtureId: "synth_dev_demo" },
  { id: "C13", area: "customer", route: "/app/billing", state: "default", fixtureId: "synth_dev_demo" },
  { id: "C14", area: "customer", route: "/app/support", state: "default", fixtureId: "synth_dev_demo" },
  { id: "C15", area: "customer", route: "/app/campaigns/cmp_rejected_04/retest", state: "default", fixtureId: "synth_dev_demo" },
  { id: "C16", area: "customer", route: "/app/settings", state: "default", fixtureId: "synth_dev_demo" },
  { id: "C17", area: "customer", route: "/app/integrations", state: "default", fixtureId: "synth_dev_demo" },

  // Admin Operations Portal (A01-A18)
  { id: "A01", area: "admin", route: "/admin", state: "default", fixtureId: "synth_ops_demo", criticalWidths: [320, 768, 920, 1280] },
  { id: "A02", area: "admin", route: "/admin/orders", state: "default", fixtureId: "synth_ops_demo" },
  { id: "A03", area: "admin", route: "/admin/campaigns", state: "default", fixtureId: "synth_ops_demo", criticalWidths: [320, 768, 920, 1280] },
  { id: "A04", area: "admin", route: "/admin/campaigns/cmp_active_01", state: "default", fixtureId: "synth_ops_demo" },
  { id: "A05", area: "admin", route: "/admin/campaigns/cmp_setup_02/setup", state: "default", fixtureId: "synth_ops_demo" },
  { id: "A06", area: "admin", route: "/admin/testers", state: "default", fixtureId: "synth_ops_demo" },
  { id: "A07", area: "admin", route: "/admin/campaigns/cmp_active_01/activity", state: "default", fixtureId: "synth_ops_demo" },
  { id: "A08", area: "admin", route: "/admin/devices", state: "default", fixtureId: "synth_ops_demo", criticalWidths: [320, 768, 920, 1280] },
  { id: "A09", area: "admin", route: "/admin/jobs", state: "default", fixtureId: "synth_ops_demo" },
  { id: "A10", area: "admin", route: "/admin/alerts", state: "default", fixtureId: "synth_ops_demo" },
  { id: "A11", area: "admin", route: "/admin/retests-refunds", state: "default", fixtureId: "synth_ops_demo" },
  { id: "A12", area: "admin", route: "/admin/support", state: "default", fixtureId: "synth_ops_demo" },
  { id: "A13", area: "admin", route: "/admin/payments", state: "default", fixtureId: "synth_ops_demo" },
  { id: "A14", area: "admin", route: "/admin/costs", state: "default", fixtureId: "synth_ops_demo" },
  { id: "A15", area: "admin", route: "/admin/analytics", state: "default", fixtureId: "synth_ops_demo" },
  { id: "A16", area: "admin", route: "/admin/users", state: "default", fixtureId: "synth_ops_demo" },
  { id: "A17", area: "admin", route: "/admin/audit", state: "default", fixtureId: "synth_ops_demo" },
  { id: "A18", area: "admin", route: "/admin/settings", state: "default", fixtureId: "synth_ops_demo" }
];

function getCommitSha(): string {
  try {
    return execSync("git rev-parse HEAD", { cwd: REPO_ROOT, encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

function sha256File(filePath: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

async function loginViaApi(page: Page, email: string, password: string) {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  const resp = await page.evaluate(
    async ({ email, password }) => {
      const r = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
      });
      return { ok: r.ok, status: r.status };
    },
    { email, password }
  );
  expect(resp.ok, `Login failed for ${email} (${resp.status})`).toBe(true);
}

async function logoutViaApi(page: Page) {
  await page.evaluate(async () => {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
  });
}

test.describe.serial("GOOtester V12-B Full 46-Screen Runtime E2E, Security, Responsive & Screenshot Suite", () => {
  const manifestEntries: Array<Record<string, unknown>> = [];
  const screenResults: Array<Record<string, unknown>> = [];
  const commitSha = getCommitSha();
  const sha8 = commitSha.slice(0, 8);

  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    fs.mkdirSync(path.dirname(MATRIX_RESULTS_PATH), { recursive: true });
  });

  test.afterAll(() => {
    const manifest = {
      schema_version: 1,
      commit_sha: commitSha,
      environment: "local_isolated_synthetic_worker_d1",
      total_captures: manifestEntries.length,
      entries: manifestEntries
    };
    fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    fs.writeFileSync(MATRIX_RESULTS_PATH, `${JSON.stringify({ commit_sha: commitSha, screens: screenResults }, null, 2)}\n`, "utf8");
  });

  test("G5-SEC: Unauthenticated guards, non-admin 403, XSS inert text, internal-note privacy, and logout cache clear", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    // 1. Unauthenticated /app and /admin redirect to /login
    const unauthApp = await page.request.get(`${baseURL}/app`, { maxRedirects: 0 });
    expect(unauthApp.status()).toBe(302);
    expect(unauthApp.headers()["location"]).toContain("/login");

    const unauthAdmin = await page.request.get(`${baseURL}/admin`, { maxRedirects: 0 });
    expect(unauthAdmin.status()).toBe(302);
    expect(unauthAdmin.headers()["location"]).toContain("/login?next=/admin");

    // 2. Customer signed in cannot access /admin (403)
    await loginViaApi(page, "dev_demo@example.test", "DemoPass!123");
    const custAdminResp = await page.goto("/admin", { waitUntil: "domcontentloaded" });
    expect(custAdminResp?.status()).toBe(403);

    // 3. Customer /app/support MUST NOT leak admin internal_only note
    await page.goto("/app/support", { waitUntil: "networkidle" });
    await page.waitForTimeout(300);
    const supportText = await page.locator("body").innerText();
    expect(supportText).not.toContain("INTERNAL_OPS_ONLY_NOTE_PRIVATE_DO_NOT_EXPOSE_TO_CUSTOMER");

    // 4. Customer /app/campaigns/cmp_active_01/feedback renders XSS string strictly as inert text
    await page.goto("/app/campaigns/cmp_active_01/feedback", { waitUntil: "networkidle" });
    await page.waitForTimeout(300);
    const xssFired = await page.evaluate(() => Boolean((window as unknown as { __xss?: unknown }).__xss));
    expect(xssFired).toBe(false);

    // 5. Logout clears cached apps before switching to Tenant B (B15)
    await logoutViaApi(page);
    await loginViaApi(page, "dev_other@example.test", "DemoPass!123");
    await page.goto("/app", { waitUntil: "networkidle" });
    await page.waitForTimeout(300);
    const tenantBText = await page.locator("body").innerText();
    expect(tenantBText).not.toContain("PocketHabit");
    expect(tenantBText).toContain("OtherTenant Private App");

    await context.close();
  });

  test("G5-VISUAL-ALL-46: Capture runtime screenshots at 1440x900 & 390x844 (+ critical widths) with zero console errors & zero overflow", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    let currentActor: "anon" | "customer" | "admin" = "anon";

    const ensureActor = async (area: ScreenSpec["area"]) => {
      const target: "anon" | "customer" | "admin" =
        area === "admin" ? "admin" : area === "customer" ? "customer" : "anon";
      if (target === currentActor) return;
      if (currentActor !== "anon") {
        await logoutViaApi(page);
      }
      if (target === "customer") {
        await loginViaApi(page, "dev_demo@example.test", "DemoPass!123");
      } else if (target === "admin") {
        await loginViaApi(page, "ops_demo@example.test", "AdminPass!123");
      }
      currentActor = target;
    };

    for (const screen of ALL_46_SCREENS) {
      await ensureActor(screen.area);
      const beforeConsoleLen = consoleErrors.length;
      const beforePageErrLen = pageErrors.length;

      const widths = [1440, 390, ...(screen.criticalWidths || [])];
      const uniqueWidths = [...new Set(widths)];
      const widthChecks: Record<number, { overflowPx: number; status: string }> = {};

      // Navigate ONCE at desktop 1440x900, then test responsive layout widths without redundant reloads
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(screen.route, { waitUntil: "networkidle" });
      await page.waitForTimeout(250);

      for (const width of uniqueWidths) {
        const height = width <= 420 ? 844 : 900;
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(150);

        // Verify at least one H1 heading is visible
        const h1Count = await page.locator("h1").count();
        expect(h1Count, `Screen ${screen.id} (${screen.route}) at ${width}px must render an <h1>`).toBeGreaterThanOrEqual(1);

        // Verify zero horizontal viewport overflow
        const overflowPx = await page.evaluate(() => {
          return Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
        });
        expect(
          overflowPx,
          `Horizontal viewport overflow (${overflowPx}px) detected on ${screen.id} (${screen.route}) at ${width}px`
        ).toBeLessThanOrEqual(1);

        // Verify business-truth invariants on Admin & Public & Customer screens
        const bodyText = await page.locator("body").innerText();
        if (screen.area === "admin") {
          expect(bodyText, `Admin screen ${screen.id} must NEVER expose +1 Day action`).not.toContain("+1 Day");
        }
        if (screen.area === "public") {
          expect(bodyText).not.toMatch(/2,400\+ apps|100% approval|guaranteed approval/i);
        }

        widthChecks[width] = { overflowPx, status: "PASS" };

        // Capture full runtime PNG at 1440 and 390 (and critical widths for core journeys)
        const shouldSavePng = width === 1440 || width === 390 || (screen.criticalWidths && width === 320);
        if (shouldSavePng) {
          const filename = `${screen.id}-${screen.state}-${width}-${sha8}.png`;
          const absPath = path.join(SCREENSHOT_DIR, filename);
          await page.screenshot({ path: absPath, fullPage: true });
          const digest = sha256File(absPath);
          manifestEntries.push({
            screen_id: screen.id,
            state: screen.state,
            actual_route: screen.route,
            fixture_id: screen.fixtureId,
            viewport_width: width,
            viewport_height: height,
            browser: "chromium",
            theme: screen.area === "admin" ? "admin-dark-sidebar-light-content" : "light-cream",
            captured_at_utc: new Date().toISOString(),
            relative_path: `docs/v12b/screenshots/${filename}`,
            sha256: digest,
            status: "PASS",
            notes: `overflow=${overflowPx}px; h1_count=${h1Count}`
          });
        }
      }

      const newConsoleErrs = consoleErrors.slice(beforeConsoleLen).filter((e) => {
        // X01 (/404) intentionally receives HTTP 404 from server
        if (screen.id === "X01" && e.includes("404")) return false;
        return true;
      });
      const newPageErrs = pageErrors.slice(beforePageErrLen);
      expect(newConsoleErrs, `Console errors on ${screen.id}: ${newConsoleErrs.join(" | ")}`).toEqual([]);
      expect(newPageErrs, `Uncaught page errors on ${screen.id}: ${newPageErrs.join(" | ")}`).toEqual([]);

      screenResults.push({
        screen_id: screen.id,
        route: screen.route,
        widths: widthChecks,
        console_errors: newConsoleErrs.length,
        page_errors: newPageErrs.length,
        status: "PASS"
      });
    }

    await context.close();
  });
});
