/**
 * WP0 Baseline Vulnerability & Defect Reproduction Suite (Isolated Synthetic Fixtures)
 *
 * Reproduces the static and behavioral P0/P1 findings documented in 01_BASELINE_AUDIT.md
 * against the immutable baseline commit 1ad9e911dbf014e109465f1928dd8d62cb9b1467 in memory.
 *
 * GOVERNANCE:
 * - Zero network requests, zero live targets, zero real PII/secrets/serials.
 * - Reads baseline blobs strictly via `git show <baseline_sha>:<path>` so this suite
 *   remains deterministic and passing after V12 fixes land on the feature branch.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import vm from "node:vm";

const BASELINE_SHA = "1ad9e911dbf014e109465f1928dd8d62cb9b1467";

function readBaselineFile(relPath) {
  return execFileSync("git", ["show", `${BASELINE_SHA}:${relPath}`], {
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024
  });
}

function listBaselineTree() {
  return execFileSync("git", ["ls-tree", "-r", "--name-only", BASELINE_SHA], {
    encoding: "utf8"
  })
    .split("\n")
    .filter(Boolean);
}

function extractFunctionSource(source, fnName) {
  const start = source.indexOf(`function ${fnName}(`);
  assert.notEqual(start, -1, `Expected baseline function ${fnName} to exist`);
  const asyncPrefix = source.slice(Math.max(0, start - 6), start) === "async " ? start - 6 : start;
  let braceStart = source.indexOf("{", start);
  let depth = 0;
  for (let i = braceStart; i < source.length; i++) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}") {
      depth--;
      if (depth === 0) {
        return source.slice(asyncPrefix, i + 1);
      }
    }
  }
  throw new Error(`Unclosed function body for ${fnName}`);
}

const baselineWorker = readBaselineFile("src/worker.js");
const baselineSchema = readBaselineFile("schema.sql");
const baselineAdminHtml = readBaselineFile("public/admin.html");
const baselineReadme = readBaselineFile("README.md");
const baselineWrangler = readBaselineFile("wrangler.toml");
const baselineAdbCore = readBaselineFile("agent/adb_core.py");
const baselineAppRunner = readBaselineFile("agent/app_runner.py");
const baselineTree = listBaselineTree();

test("WP0-P0-01: Baseline allows unverified email session, email-based OAuth auto-link, hardcoded admin allowlists & raw sessions", () => {
  // Unverified email registration immediately calls createSessionForUser & sets cookie
  assert.ok(
    /VALUES \(\?, \?, \?, \?, 'email', 0, \?, \?, 0, 'customer'\)/.test(baselineWorker),
    "Baseline inserts unverified email user"
  );
  assert.ok(
    /auth\.register_email[\s\S]{0,250}createSessionForUser\(env, userId, request\)/.test(baselineWorker),
    "Baseline immediately issues session for unverified email signup"
  );
  // OAuth callback looks up existing user solely by email without separate user_identities
  assert.ok(
    /SELECT \* FROM users WHERE email = \?[\s\S]{0,1200}UPDATE users SET name = \?, avatar_url = \?, email_verified = 1, role = \?/.test(baselineWorker),
    "Baseline OAuth callback auto-links & elevates role by email match"
  );
  // Hardcoded admin allowlists exist in baseline worker
  assert.ok(/const VERIFIED_ADMIN_EMAILS = new Set\(/.test(baselineWorker), "Baseline hardcodes admin emails");
  assert.ok(/const VERIFIED_ADMIN_GITHUB_LOGINS = new Set\(/.test(baselineWorker), "Baseline hardcodes admin GitHub logins");
  // Raw session tokens stored directly in sessions.token
  assert.ok(
    /INSERT INTO sessions \(token, user_id, ip_address, user_agent, expires_at\)/.test(baselineWorker),
    "Baseline stores raw session token in D1"
  );
});

test("WP0-P0-02: Baseline 403 HTML renderer and admin.html are vulnerable to raw HTML/XSS injection", () => {
  const fnSrc = extractFunctionSource(baselineWorker, "renderForbiddenAdminHtml");
  const sandbox = {};
  vm.runInNewContext(`${fnSrc}; this.renderForbiddenAdminHtml = renderForbiddenAdminHtml;`, sandbox);
  const payload = '<img src=x onerror="alert(1)">';
  const rendered = sandbox.renderForbiddenAdminHtml(payload);
  // Reproduces unescaped XSS sink on synthetic payload
  assert.ok(rendered.includes(payload), "Baseline 403 template fails to escape HTML special characters");
  // Baseline admin.html uses raw innerHTML interpolation
  assert.match(baselineAdminHtml, /\.innerHTML\s*=/);
  // Baseline worker lacks Content-Security-Policy header
  assert.ok(!baselineWorker.includes("Content-Security-Policy"), "Baseline worker omits CSP header");
});

test("WP0-P0-03: Baseline Dodo payment reconciliation allows missing metadata bypass, non-atomic checks & non-unique payment ID", () => {
  // Optional metadata check bypass: (!metaOrder || metaOrder === order.id)
  assert.match(baselineWorker, /pData\.status === "succeeded" && \(!metaOrder \|\| metaOrder === order\.id\)/);
  // Webhook fulfills on checkout.completed directly without authoritative settlement check
  assert.match(baselineWorker, /eventType === "payment\.succeeded" \|\| eventType === "checkout\.completed"/);
  // Baseline payment_orders.dodo_payment_id lacks UNIQUE constraint
  const paymentTableMatch = baselineSchema.match(/CREATE TABLE payment_orders \(([\s\S]*?)\);/);
  assert.ok(paymentTableMatch, "Baseline payment_orders table exists");
  assert.ok(
    !/dodo_payment_id\s+TEXT\s+UNIQUE/i.test(paymentTableMatch[1]),
    "Baseline payment_orders.dodo_payment_id is not unique"
  );
});

test("WP0-P0-04: Baseline /api/app/launch fabricates Day-1 verified check-in, opt-in & default vitals before hardware runs", () => {
  const launchIdx = baselineWorker.indexOf('url.pathname === "/api/app/launch"');
  assert.notEqual(launchIdx, -1);
  const launchSlice = baselineWorker.slice(launchIdx, launchIdx + 3200);
  assert.match(launchSlice, /testers_opted_in = \?/);
  assert.match(launchSlice, /avg_ram_mb = CASE WHEN avg_ram_mb > 0 THEN avg_ram_mb ELSE 83\.4 END/);
  assert.match(launchSlice, /VALUES \(\?, 1, date\('now'\), \?, \?, 83\.4, 4\.2, 0, 0, \?, 'verified'\)/);
});

test("WP0-P0-05: Baseline uses static FLAGSHIP_FLEET_PROFILES and hardcoded single device serial", () => {
  assert.match(baselineWorker, /const FLAGSHIP_FLEET_PROFILES = \[/);
  assert.match(baselineWorker, /'ALL_8_ACCOUNTS'/);
});

test("WP0-P0-06: Baseline report generator fabricates telemetry on zero-day drafts & admin advance_day synthesizes verified rows", () => {
  const fnSrc = extractFunctionSource(baselineWorker, "buildProductionAnswersStructured");
  const sandbox = {};
  vm.runInNewContext(`${fnSrc}; this.buildProductionAnswersStructured = buildProductionAnswersStructured;`, sandbox);
  const draftReport = sandbox.buildProductionAnswersStructured(
    "Synthetic Draft App",
    "com.example.draftapp",
    15,
    14,
    0,
    0,
    0,
    "1.0.0",
    1
  );
  // Even with completedDays=0 and 0 measured vitals, baseline claims 100% crash-free & 83.20 MB RAM!
  assert.match(draftReport.q3, /83\.20 MB/);
  assert.match(draftReport.q3, /100% crash-free sessions/);
  assert.match(draftReport.q1, /recruited 15 verified Android testers/);
  // Admin advance_day writes 'verified' directly
  assert.match(baselineWorker, /action === "advance_day"[\s\S]{0,1200}'verified'/);
});

test("WP0-P0-07: Baseline schema.sql contains 13 destructive DROP TABLE statements & README documents remote execution", () => {
  const dropMatches = baselineSchema.match(/DROP TABLE IF EXISTS/gi) || [];
  assert.equal(dropMatches.length, 13, "Baseline schema.sql drops all 13 tables");
  assert.match(baselineReadme, /wrangler d1 execute .*--remote --file=schema\.sql/);
});

test("WP0-P1-HW: Baseline Python agent falls back to synthetic vitals (82.4 MB / 4.2% jank) on failure", () => {
  assert.match(baselineAdbCore, /82\.4/);
  assert.match(baselineAdbCore, /4\.2/);
  assert.match(baselineAppRunner, /def /);
});

test("WP0-P1-Q: Baseline worker HMAC omits query params and nonce (reproducing query tampering & replay)", async () => {
  const helpers = [
    "bytesToHex",
    "timingSafeEqualStr",
    "sha256Hex",
    "computeHmacSha256Hex",
    "verifyWorkerRequest"
  ]
    .map((fn) => extractFunctionSource(baselineWorker, fn))
    .join("\n");

  const sandbox = { crypto, TextEncoder, URL };
  vm.runInNewContext(`${helpers}; this.verifyWorkerRequest = verifyWorkerRequest; this.sha256Hex = sha256Hex; this.computeHmacSha256Hex = computeHmacSha256Hex;`, sandbox);

  const syntheticSecret = "synthetic_worker_secret_v11_test_only";
  const ts = Math.floor(Date.now() / 1000);
  const bodyHash = await sandbox.sha256Hex("");
  // Baseline canonical string ignores query string completely!
  const canonical = `${ts}.GET./api/worker/poll.${bodyHash}`;
  const sig = await sandbox.computeHmacSha256Hex(syntheticSecret, canonical);

  const makeReq = (serial) =>
    new Request(`https://example.test/api/worker/poll?serial=${serial}`, {
      method: "GET",
      headers: {
        "X-Worker-Timestamp": String(ts),
        "X-Worker-Signature": sig
      }
    });

  // Same signature validates for a completely different ?serial= value AND replays!
  const res1 = await sandbox.verifyWorkerRequest(makeReq("dev_sim_001"), "", { WORKER_HMAC_SECRET: syntheticSecret });
  const res2 = await sandbox.verifyWorkerRequest(makeReq("dev_sim_999"), "", { WORKER_HMAC_SECRET: syntheticSecret });
  assert.equal(res1.ok, true);
  assert.equal(res2.ok, true, "Baseline HMAC accepts tampered query string & replayed request");
});

test("WP0-P1-API: Baseline rate limiter fails open on DB error, 404 is treated as closed-track ready, and raw errors leak", async () => {
  const rlSrc = extractFunctionSource(baselineWorker, "checkRateLimit");
  const sandbox = {};
  vm.runInNewContext(`${rlSrc}; this.checkRateLimit = checkRateLimit;`, sandbox);

  const brokenEnv = {
    DB: {
      prepare() {
        throw new Error("Simulated D1 outage");
      }
    }
  };
  const rlRes = await sandbox.checkRateLimit(brokenEnv, "auth_login:203.0.113.10", 10, 5);
  assert.equal(rlRes.allowed, true, "Baseline rate limiter fails open on D1 outage");

  // 404 falsely mapped to closed_track_ready_for_group_optin
  assert.match(baselineWorker, /playResp\.status === 404[\s\S]{0,260}closed_track_ready_for_group_optin/);
  // Raw exception message leaked in top-level catch
  assert.match(baselineWorker, /error:\s*String\(err\.message \|\| err\)/);
});

test("WP0-P1-DATA & WP0-P1-OPS: Baseline lacks foreign keys, tracks legacy reports/config, and lacks CI/staging/package.json", () => {
  assert.ok(!/FOREIGN KEY/i.test(baselineSchema), "Baseline schema.sql has zero FOREIGN KEY constraints");
  assert.ok(baselineTree.includes("config.json"), "Baseline tracks config.json");
  assert.ok(baselineTree.some((p) => p.startsWith("reports/")), "Baseline tracks reports/");
  assert.ok(!baselineTree.includes("package.json"), "Baseline lacks package.json");
  assert.ok(!baselineTree.some((p) => p.startsWith(".github/workflows/")), "Baseline lacks GitHub Actions CI");
  assert.ok(!/\[env\.staging\]/.test(baselineWrangler), "Baseline wrangler.toml lacks isolated [env.staging]");
  assert.ok(!/run_worker_first\s*=\s*true/.test(baselineWrangler), "Baseline wrangler.toml uses partial path allowlist instead of run_worker_first = true");
});
