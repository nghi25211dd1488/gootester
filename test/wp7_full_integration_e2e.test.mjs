/**
 * WP7 Full Integrated End-to-End Acceptance Suite (src/worker.js + Local D1 + Real Public Assets)
 *
 * Drives the complete Cloudflare Worker router (`src/worker.js`) over synthetic fixtures,
 * real SQLite/D1 migrations (`test/helpers/local_d1.mjs`), real static files in `public/`,
 * and deterministic mocked provider HTTP handlers (`env.__TEST_FETCH`).
 *
 * ZERO live network calls, ZERO real PII/secrets/serials, ZERO production mutations.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";

import worker from "../src/worker.js";
import { createMigratedD1 } from "./helpers/local_d1.mjs";
import { CSP_HEADER, sha256Hex, signStandardWebhookRaw } from "../src/lib/crypto_utils.js";
import { bootstrapInitialAdmin } from "../src/lib/auth_security.js";
import { registerDevice, signWorkerV2Request } from "../src/lib/hardware_queue.js";

const REPO_ROOT = process.cwd();
const PUBLIC_DIR = path.join(REPO_ROOT, "public");
const ORIGIN = "https://totentung.tech";
const TEST_WHSEC = "whsec_" + Buffer.from("synthetic_v12_webhook_secret_key").toString("base64");
const TEST_DEVICE_ID = "dev_e2e_001";
const TEST_DEVICE_SECRET = "synthetic_e2e_device_secret_v12_0001";

function mimeForPath(relPath) {
  if (relPath.endsWith(".html")) return "text/html; charset=utf-8";
  if (relPath.endsWith(".css")) return "text/css; charset=utf-8";
  if (relPath.endsWith(".js") || relPath.endsWith(".mjs")) return "application/javascript; charset=utf-8";
  if (relPath.endsWith(".jpg") || relPath.endsWith(".jpeg")) return "image/jpeg";
  if (relPath.endsWith(".png")) return "image/png";
  if (relPath.endsWith(".json")) return "application/json; charset=utf-8";
  return "application/octet-stream";
}

function createLocalAssetsBinding() {
  return {
    async fetch(req) {
      const u = new URL(req.url);
      let rel = u.pathname === "/" ? "/index.html" : u.pathname;
      const safeRel = path.normalize(rel).replace(/^(\.\.[/\\])+/, "");
      const abs = path.join(PUBLIC_DIR, safeRel);
      if (!abs.startsWith(PUBLIC_DIR) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
        return new Response("Not Found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
      }
      const data = fs.readFileSync(abs);
      return new Response(data, {
        status: 200,
        headers: { "Content-Type": mimeForPath(safeRel) }
      });
    }
  };
}

function extractSetCookies(resp) {
  if (typeof resp.headers.getSetCookie === "function") {
    return resp.headers.getSetCookie();
  }
  const single = resp.headers.get("Set-Cookie");
  return single ? [single] : [];
}

function extractCookiePair(resp, cookieName) {
  for (const sc of extractSetCookies(resp)) {
    if (sc.startsWith(`${cookieName}=`)) {
      return sc.split(";")[0];
    }
  }
  return "";
}

function buildTestEnv(db, overrides = {}) {
  const delivered = [];
  return {
    DB: db,
    ASSETS: createLocalAssetsBinding(),
    APP_ENV: "test",
    DODO_ENV: "test",
    DODO_ENVIRONMENT: "test",
    ALLOWED_ORIGINS: "https://totentung.tech,https://gootester.totentung.tech,http://127.0.0.1:8787",
    DODO_PAYMENTS_TEST_API_KEY: "dodo_test_api_key_synthetic",
    DODO_PAYMENTS_TEST_WEBHOOK_KEY: TEST_WHSEC,
    DODO_PRODUCT_BASIC: "pdt_test_basic_v12",
    DODO_PRODUCT_STANDARD: "pdt_test_standard_v12",
    DODO_PRODUCT_PREMIUM: "pdt_test_premium_v12",
    GOOGLE_CLIENT_ID: "synthetic-google-client-id",
    GOOGLE_CLIENT_SECRET: "synthetic-google-client-secret",
    GITHUB_CLIENT_ID: "synthetic-github-client-id",
    GITHUB_CLIENT_SECRET: "synthetic-github-client-secret",
    WORKER_DEVICE_KEYS_JSON: JSON.stringify({ [TEST_DEVICE_ID]: TEST_DEVICE_SECRET }),
    EMAIL_DELIVERY_HOOK: async (msg) => {
      delivered.push(msg);
    },
    __delivered: delivered,
    ...overrides
  };
}

async function apiReq(env, method, pathname, { body, cookie, origin = ORIGIN, headers = {} } = {}) {
  const h = new Headers(headers);
  if (origin) h.set("Origin", origin);
  if (cookie) h.set("Cookie", cookie);
  let rawBody;
  if (body !== undefined) {
    if (!h.has("Content-Type")) h.set("Content-Type", "application/json");
    rawBody = typeof body === "string" ? body : JSON.stringify(body);
  }
  const req = new Request(`${ORIGIN}${pathname}`, { method, headers: h, body: rawBody });
  const resp = await worker.fetch(req, env);
  const text = await resp.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (_) {}
  return { resp, status: resp.status, text, json, headers: resp.headers };
}

async function registerVerifyAndLogin(env, email, password, name = "Synthetic Dev") {
  const reg = await apiReq(env, "POST", "/api/auth/register", {
    body: { email, password, name }
  });
  assert.equal(reg.status, 202);
  assert.equal(reg.json.verification_token_for_delivery, undefined, "HTTP JSON must never echo verification token");
  const delivery = [...env.__delivered].reverse().find((d) => d.purpose === "verify_email" && d.email === email.toLowerCase());
  assert.ok(delivery?.token, "Verification token should be delivered via outbound hook");

  // Unverified login must fail 403 EMAIL_VERIFICATION_REQUIRED (A01)
  const blockedLogin = await apiReq(env, "POST", "/api/auth/login", { body: { email, password } });
  assert.equal(blockedLogin.status, 403);
  assert.equal(blockedLogin.json.error.code, "EMAIL_VERIFICATION_REQUIRED");

  const ver = await apiReq(env, "POST", "/api/auth/verify-email", { body: { token: delivery.token } });
  assert.equal(ver.status, 200);

  // Token reuse rejected (A06)
  const reuse = await apiReq(env, "POST", "/api/auth/verify-email", { body: { token: delivery.token } });
  assert.equal(reuse.status, 400);

  const login = await apiReq(env, "POST", "/api/auth/login", { body: { email, password } });
  assert.equal(login.status, 200);
  const sessionCookie = extractCookiePair(login.resp, "gootester_session");
  assert.ok(sessionCookie.startsWith("gootester_session=gts_"), "Must set host-only session cookie");
  const rawSetCookie = extractSetCookies(login.resp).find((c) => c.startsWith("gootester_session="));
  assert.ok(rawSetCookie.includes("HttpOnly"));
  assert.ok(rawSetCookie.includes("Secure"));
  assert.ok(rawSetCookie.includes("SameSite=Lax"));
  assert.ok(!rawSetCookie.includes("Domain="), "Session cookie must be host-only");
  assert.equal(login.json.token, undefined, "Raw session token must never appear in JSON body");

  return { user: login.json.user, cookie: sessionCookie };
}

test("E2E-1 (X01-X03, S01, B01, B03, B06): Route casing/guards, escaped 403 HTML, strict CSP, unknown /api/* JSON & CSRF/CORS", async () => {
  const db = createMigratedD1();
  const env = buildTestEnv(db);

  try {
    // Public landing serves HTML with strict CSP & security headers (X03)
    const landing = await apiReq(env, "GET", "/", { origin: "" });
    assert.equal(landing.status, 200);
    assert.equal(landing.headers.get("Content-Security-Policy"), CSP_HEADER);
    assert.equal(landing.headers.get("X-Content-Type-Options"), "nosniff");
    assert.ok((landing.headers.get("Strict-Transport-Security") || "").includes("max-age=31536000"));
    assert.equal(landing.headers.get("Referrer-Policy"), "strict-origin-when-cross-origin");

    // Unauthenticated canonical & alternate path variants redirect cleanly with no-store (S01)
    for (const p of ["/admin", "/ADMIN", "/admin/", "/admin.html", "/ADMIN.HTML", "/app", "/APP", "/app.html", "/dashboard", "/console"]) {
      const r = await apiReq(env, "GET", p, { origin: "" });
      assert.equal(r.status, 302, `Expected 302 redirect on unauthenticated ${p}`);
      assert.equal(r.headers.get("Cache-Control"), "no-store");
      assert.equal(r.headers.get("Content-Security-Policy"), CSP_HEADER);
    }

    // Authenticated customer with XSS payload in name/email receives escaped 403 HTML on /ADMIN (X02)
    const xssCustomer = await registerVerifyAndLogin(
      env,
      'dev_xss@example.test',
      "SyntheticPass!123",
      '<img src=x onerror="alert(1)">'
    );
    // Inject synthetic XSS characters into user's stored email display via test DB update to exercise renderForbiddenAdminHtml escaping directly
    await db.prepare("UPDATE users SET email = ? WHERE id = ?")
      .bind('xss+<img src=x onerror=alert(1)>@example.test', xssCustomer.user.id)
      .run();

    const adminDenied = await apiReq(env, "GET", "/ADMIN/", { cookie: xssCustomer.cookie, origin: "" });
    assert.equal(adminDenied.status, 403);
    assert.equal(adminDenied.headers.get("Cache-Control"), "no-store");
    assert.equal(adminDenied.headers.get("Content-Security-Policy"), CSP_HEADER);
    assert.ok(!adminDenied.text.includes("<img src=x onerror=alert(1)>"), "Raw XSS markup must be escaped in 403 HTML");
    assert.ok(adminDenied.text.includes("&lt;img src=x onerror=alert(1)&gt;"), "Escaped entity text must be rendered");
    assert.ok(!/style\s*=/i.test(adminDenied.text), "403 HTML must not use inline styles under strict CSP");

    // Unknown /api/* returns JSON 404 envelope with request_id, NEVER static HTML (B01, B06)
    const unknownApi = await apiReq(env, "GET", "/api/does-not-exist", { origin: "" });
    assert.equal(unknownApi.status, 404);
    assert.equal(unknownApi.json.ok, false);
    assert.equal(unknownApi.json.error.code, "API_ROUTE_NOT_FOUND");
    assert.ok(unknownApi.json.error.request_id.startsWith("req_"));
    assert.equal(unknownApi.headers.get("X-Request-Id"), unknownApi.json.error.request_id);

    // Unsupported method on known API returns JSON 405 + Allow header (B01)
    const badMethod = await apiReq(env, "DELETE", "/api/public/summary", { origin: "" });
    assert.equal(badMethod.status, 405);
    assert.equal(badMethod.json.error.code, "METHOD_NOT_ALLOWED");
    assert.equal(badMethod.headers.get("Allow"), "GET");

    // Invalid Content-Type -> 415, oversized body -> 413, invalid JSON -> 400 (B01)
    const badCt = await apiReq(env, "POST", "/api/app/campaigns", {
      cookie: xssCustomer.cookie,
      headers: { "Content-Type": "text/plain" },
      body: "not-json"
    });
    assert.equal(badCt.status, 415);

    const bigBody = await apiReq(env, "POST", "/api/app/campaigns", {
      cookie: xssCustomer.cookie,
      body: JSON.stringify({ app_package: "com.example.big", pad: "x".repeat(40000) })
    });
    assert.equal(bigBody.status, 413);

    // Untrusted Origin denied on CORS & CSRF (B03)
    const badOrigin = await apiReq(env, "POST", "/api/app/campaigns", {
      cookie: xssCustomer.cookie,
      origin: "https://evil.example.org",
      body: { app_package: "com.example.csrf" }
    });
    assert.equal(badOrigin.status, 403);
    assert.equal(badOrigin.headers.get("Access-Control-Allow-Origin"), null);

    // Public summary reports truthful capabilities and zero simulated fleet counts (E05)
    const pubSum = await apiReq(env, "GET", "/api/public/summary", { origin: "" });
    assert.equal(pubSum.status, 200);
    assert.equal(pubSum.json.observed_approved_devices, 0);
    assert.equal(pubSum.json.capabilities.automated_runs_count_as_human_testers, false);
    assert.equal(pubSum.json.capabilities.production_approval_guaranteed, false);
  } finally {
    db.close();
  }
});

test("E2E-2 (A01-A06, B02): Full HTTP Auth Lifecycle, OAuth PKCE/Collision/Link, Password Reset, Admin Step-Up & Fail-Closed Rate Limit", async () => {
  const db = createMigratedD1();
  const env = buildTestEnv(db, {
    __TEST_FETCH: async (inputUrl) => {
      const u = String(inputUrl);
      if (u.startsWith("https://oauth2.googleapis.com/token")) {
        return new Response(JSON.stringify({ access_token: "syn_google_tok" }), { status: 200 });
      }
      if (u.startsWith("https://www.googleapis.com/oauth2/v3/userinfo")) {
        return new Response(
          JSON.stringify({
            sub: "google_sub_immutable_101",
            email: "dev_oauth@example.test",
            email_verified: true,
            name: "OAuth Dev"
          }),
          { status: 200 }
        );
      }
      throw new Error(`Unexpected fetch in E2E-2: ${u}`);
    }
  });

  try {
    // 1. Register + verify + login customer A
    const devA = await registerVerifyAndLogin(env, "dev_oauth@example.test", "InitialPass!123", "Dev OAuth");

    // 2. OAuth collision with existing verified local account -> redirects with LINK_CONFIRMATION_REQUIRED (A02, A03)
    const startResp = await apiReq(env, "GET", "/api/auth/google/start", { origin: "" });
    assert.equal(startResp.status, 302);
    const redirectUrl = new URL(startResp.headers.get("Location"));
    const state = redirectUrl.searchParams.get("state");
    assert.equal(redirectUrl.searchParams.get("code_challenge_method"), "S256");
    const bindCookie = extractCookiePair(startResp.resp, "gootester_oauth_bind");
    assert.ok(bindCookie);

    const cbResp = await apiReq(env, "GET", `/api/auth/google/callback?code=syn_code&state=${encodeURIComponent(state)}`, {
      cookie: bindCookie,
      origin: ""
    });
    assert.equal(cbResp.status, 302);
    const cbLoc = new URL(cbResp.headers.get("Location"));
    assert.equal(cbLoc.searchParams.get("error"), "LINK_CONFIRMATION_REQUIRED");
    const linkToken = cbLoc.searchParams.get("link_token");
    assert.ok(linkToken);

    // State replay rejected (A03)
    const replayCb = await apiReq(env, "GET", `/api/auth/google/callback?code=syn_code&state=${encodeURIComponent(state)}`, {
      cookie: bindCookie,
      origin: ""
    });
    assert.equal(replayCb.status, 302);
    assert.equal(new URL(replayCb.headers.get("Location")).searchParams.get("error"), "INVALID_OAUTH_STATE");

    // Confirm link with fresh password (works without session cookie!)
    const linkOk = await apiReq(env, "POST", "/api/auth/link/confirm", {
      body: { token: linkToken, email: "dev_oauth@example.test", password: "InitialPass!123" }
    });
    assert.equal(linkOk.status, 200);
    const linkedCookie = extractCookiePair(linkOk.resp, "gootester_session");
    assert.ok(linkedCookie);

    // Prior session was revoked upon explicit link! (A04/A05)
    const oldMe = await apiReq(env, "GET", "/api/auth/me", { cookie: devA.cookie, origin: "" });
    assert.equal(oldMe.status, 401);

    // 3. Password reset revokes all sessions (A04, A06)
    const resetReq = await apiReq(env, "POST", "/api/auth/password-reset/request", {
      body: { email: "dev_oauth@example.test" }
    });
    assert.equal(resetReq.status, 200);
    assert.equal(resetReq.json.reset_token_for_delivery, undefined);
    const resetDelivery = [...env.__delivered].reverse().find((d) => d.purpose === "reset_password");
    assert.ok(resetDelivery?.token);

    const resetConf = await apiReq(env, "POST", "/api/auth/password-reset/confirm", {
      body: { token: resetDelivery.token, new_password: "RotatedPassword!789" }
    });
    assert.equal(resetConf.status, 200);

    const afterResetMe = await apiReq(env, "GET", "/api/auth/me", { cookie: linkedCookie, origin: "" });
    assert.equal(afterResetMe.status, 401, "All sessions must be revoked on password reset");

    // 4. Controlled offline bootstrap of initial admin + step-up role management (A04)
    const admin1 = await registerVerifyAndLogin(env, "admin1@example.test", "AdminPass!123", "Admin One");
    const boot = await bootstrapInitialAdmin(env, { userId: admin1.user.id, approvalRef: "OWNER-TICKET-V12-001" });
    assert.equal(boot.ok, true);
    // Re-login after bootstrap revoked sessions
    const adminLogin = await apiReq(env, "POST", "/api/auth/login", {
      body: { email: "admin1@example.test", password: "AdminPass!123" }
    });
    const adminCookie = extractCookiePair(adminLogin.resp, "gootester_session");

    // Admin role change WITHOUT step-up rejected 403
    const noStepUp = await apiReq(env, "POST", "/api/admin/users/role", {
      cookie: adminCookie,
      body: { user_id: devA.user.id, role: "admin", reason: "Promotion test" }
    });
    assert.equal(noStepUp.status, 403);

    // Acquire step-up token via /api/admin/stepup
    const stepUpRes = await apiReq(env, "POST", "/api/admin/stepup", {
      cookie: adminCookie,
      body: { password: "AdminPass!123" }
    });
    assert.equal(stepUpRes.status, 200);
    const stepUpToken = stepUpRes.json.stepup_token;
    assert.ok(stepUpToken);

    // Elevate devA to admin using step-up token
    const promoteRes = await apiReq(env, "POST", "/api/admin/users/role", {
      cookie: adminCookie,
      headers: { "X-Admin-StepUp-Token": stepUpToken },
      body: { user_id: devA.user.id, role: "admin", reason: "Authorized secondary admin" }
    });
    assert.equal(promoteRes.status, 200);

    // 5. Fail-closed rate limit on DB outage (B02, B06 - never leaks SQL/internal message)
    db.setFailureMode(true, "SQLITE_BUSY: database is locked");
    const outageResp = await apiReq(env, "POST", "/api/auth/login", {
      body: { email: "admin1@example.test", password: "AdminPass!123" }
    });
    db.setFailureMode(false);
    assert.equal(outageResp.status, 503);
    assert.equal(outageResp.json.error.code, "RATE_LIMITER_UNAVAILABLE");
    assert.ok(!outageResp.text.includes("SQLITE_BUSY"), "Internal DB errors must never leak to client");
  } finally {
    db.close();
  }
});

test("E2E-3 (P01-P10, E01-E10, Q01-Q09, S02, B04-B05): Complete Dodo Checkout/Race/Refund + Honest QA Launch + Worker v2 + CI Bridge + Admin Waiver", async () => {
  const db = createMigratedD1();
  let lastCreatedOrderMeta = null;
  let lastSessionId = "dodo_sess_e2e_001";
  const dodoPaymentId = "dodo_pay_e2e_001";

  const env = buildTestEnv(db, {
    __TEST_FETCH: async (inputUrl, init = {}) => {
      const u = String(inputUrl);
      if (u.startsWith("https://play.google.com/store/apps/details")) {
        // Simulate HTTP 404 for closed-track app (E04)
        return new Response("Not Found", { status: 404 });
      }
      if (u === "https://test.dodopayments.com/checkouts" && init.method === "POST") {
        const parsed = JSON.parse(init.body);
        lastCreatedOrderMeta = parsed.metadata;
        return new Response(
          JSON.stringify({
            session_id: lastSessionId,
            checkout_url: `https://test.checkout.dodopayments.com/session/${lastSessionId}`
          }),
          { status: 200 }
        );
      }
      if (u === `https://test.dodopayments.com/checkouts/${lastSessionId}`) {
        return new Response(
          JSON.stringify({ session_id: lastSessionId, payment_id: dodoPaymentId, payment_status: "succeeded" }),
          { status: 200 }
        );
      }
      if (u === `https://test.dodopayments.com/payments/${dodoPaymentId}`) {
        return new Response(
          JSON.stringify({
            payment_id: dodoPaymentId,
            status: "succeeded",
            total_amount: 2400,
            currency: "USD",
            product_cart: [{ product_id: "pdt_test_standard_v12", quantity: 1 }],
            metadata: lastCreatedOrderMeta
          }),
          { status: 200 }
        );
      }
      throw new Error(`Unexpected fetch in E2E-3: ${u}`);
    }
  });

  try {
    // Seed Tenant A, Tenant B, and Admin
    const tenantA = await registerVerifyAndLogin(env, "tenant_a@example.test", "TenantPassA!123", "Tenant A");
    const tenantB = await registerVerifyAndLogin(env, "tenant_b@example.test", "TenantPassB!123", "Tenant B");
    const adminUser = await registerVerifyAndLogin(env, "admin_ops@example.test", "AdminOpsPass!123", "Admin Ops");
    await bootstrapInitialAdmin(env, { userId: adminUser.user.id, approvalRef: "OWNER-E2E-001" });
    const adminLogin = await apiReq(env, "POST", "/api/auth/login", {
      body: { email: "admin_ops@example.test", password: "AdminOpsPass!123" }
    });
    const adminCookie = extractCookiePair(adminLogin.resp, "gootester_session");

    // 1. Tenant A creates campaign draft
    const createCamp = await apiReq(env, "POST", "/api/app/campaigns", {
      cookie: tenantA.cookie,
      body: {
        app_package: "com.example.e2eapp",
        app_name: "E2E Truthful App",
        version_name: "1.0.0",
        version_code: 1,
        plan_tier: "standard"
      }
    });
    assert.equal(createCamp.status, 201);
    const campaignId = createCamp.json.campaign_id;

    // Cross-tenant isolation: Tenant B cannot access Tenant A's campaign via dashboard, preflight, checkout, or launch (S01)
    const bDash = await apiReq(env, "GET", `/api/app/dashboard?campaign_id=${encodeURIComponent(campaignId)}`, {
      cookie: tenantB.cookie,
      origin: ""
    });
    assert.equal(bDash.status, 404);

    // 2. Unpaid launch denied (E03)
    const unpaidLaunch = await apiReq(env, "POST", "/api/app/launch", {
      cookie: tenantA.cookie,
      body: { campaign_id: campaignId, group_confirmed: true, countries_confirmed: true }
    });
    assert.equal(unpaidLaunch.status, 402);

    // 3. Honest Play Store preflight treats HTTP 404 as unknown / not_listed_or_unverified (E04)
    const preflight = await apiReq(env, "POST", "/api/app/preflight", {
      cookie: tenantA.cookie,
      body: { campaign_id: campaignId, play_optin_url: "https://play.google.com/apps/testing/com.example.e2eapp" }
    });
    assert.equal(preflight.status, 200);
    assert.equal(preflight.json.play_store_http_status, 404);
    assert.equal(preflight.json.public_reachability, "not_listed_or_unverified");
    assert.equal(preflight.json.readiness_status, "unknown");
    assert.equal(preflight.json.closed_track_verified, false);

    // 4. INV-05 Capacity Gate blocks checkout when 0 verified consented testers exist; then seed synthetic testers in test mode
    const blockedCheckout = await apiReq(env, "POST", "/api/app/checkout/dodo", {
      cookie: tenantA.cookie,
      body: { campaign_id: campaignId, plan_tier: "standard" }
    });
    assert.equal(blockedCheckout.status, 409);
    assert.equal(blockedCheckout.json.error.code, "INSUFFICIENT_VERIFIED_TESTER_CAPACITY");

    // Seed 20 synthetic consented testers in local/test mode so standard (15 humans) is fulfillable
    for (let i = 1; i <= 20; i++) {
      await db.prepare(`
        INSERT INTO testers (
          id, pseudonym_alias, status, consent_state, consent_version, consented_at,
          identity_verified, identity_fingerprint_hash, regions_json, device_class,
          capacity_limit, provenance
        ) VALUES (?, ?, 'active', 'consented', 'consent-v12a-r2', datetime('now'), 1, ?, '["US","GB","DE"]', 'android_phone', 3, 'synthetic_local_test')
      `).bind(`tst_e2e3_${i}`, `Tester-E2E-${String(i).padStart(2, "0")}`, `fp_e2e3_${i}`).run();
    }

    // Dodo Checkout + Concurrent Webhook & Browser Verify Race (P01, P02, P06)
    const checkout = await apiReq(env, "POST", "/api/app/checkout/dodo", {
      cookie: tenantA.cookie,
      body: { campaign_id: campaignId, plan_tier: "standard" }
    });
    assert.equal(checkout.status, 201);
    const orderId = checkout.json.order_id;

    // Reject invalid webhook signature cleanly (P02)
    const badWh = await apiReq(env, "POST", "/api/webhooks/dodopayments", {
      origin: "",
      headers: {
        "webhook-id": "msg_bad_001",
        "webhook-timestamp": String(Math.floor(Date.now() / 1000)),
        "webhook-signature": "v1,invalidSignatureBase64=="
      },
      body: JSON.stringify({ type: "payment.succeeded", data: {} })
    });
    assert.equal(badWh.status, 400);

    // Fire signed payment.succeeded webhook AND browser verify CONCURRENTLY (P06)
    const whPayload = JSON.stringify({
      type: "payment.succeeded",
      data: {
        payment_id: dodoPaymentId,
        status: "succeeded",
        total_amount: 2400,
        currency: "USD",
        product_cart: [{ product_id: "pdt_test_standard_v12", quantity: 1 }],
        metadata: lastCreatedOrderMeta
      }
    });
    const whTs = String(Math.floor(Date.now() / 1000));
    const whId = "msg_e2e_race_001";
    const whSig = await signStandardWebhookRaw(TEST_WHSEC, whId, whTs, whPayload);

    const [whResp, verifyResp] = await Promise.all([
      apiReq(env, "POST", "/api/webhooks/dodopayments", {
        origin: "",
        headers: { "webhook-id": whId, "webhook-timestamp": whTs, "webhook-signature": whSig },
        body: whPayload
      }),
      apiReq(env, "POST", "/api/app/checkout/verify", {
        cookie: tenantA.cookie,
        body: { order_id: orderId }
      })
    ]);
    assert.equal(whResp.status, 200);
    assert.equal(verifyResp.status, 200);

    const fulCount = await db.prepare("SELECT COUNT(*) AS c FROM payment_fulfillments WHERE order_id = ?").bind(orderId).first();
    const ledgerCount = await db.prepare("SELECT COUNT(*) AS c FROM credit_ledger WHERE order_id = ?").bind(orderId).first();
    assert.equal(fulCount.c, 1, "Concurrent webhook + browser verify must create strictly 1 fulfillment");
    assert.equal(ledgerCount.c, 1, "Concurrent webhook + browser verify must create strictly 1 ledger entry");

    // Repeated checkout blocked once entitled (P09)
    const dupCheckout = await apiReq(env, "POST", "/api/app/checkout/dodo", {
      cookie: tenantA.cookie,
      body: { campaign_id: campaignId, plan_tier: "premium" }
    });
    assert.equal(dupCheckout.status, 409);

    // 5. Register & approve hardware device, then launch idempotently (E01, E02, E05)
    await registerDevice(env, {
      device_id: TEST_DEVICE_ID,
      label: "Synthetic QA Node 01",
      secret: TEST_DEVICE_SECRET,
      owner_approved: 1,
      status: "active"
    });

    const launch1 = await apiReq(env, "POST", "/api/app/launch", {
      cookie: tenantA.cookie,
      body: { campaign_id: campaignId, group_confirmed: true, countries_confirmed: true }
    });
    assert.equal(launch1.status, 200);
    assert.equal(launch1.json.job_queued, true);
    assert.equal(launch1.json.verified_runs, 0, "Launch must never fabricate verified runs");

    const launch2 = await apiReq(env, "POST", "/api/app/launch", {
      cookie: tenantA.cookie,
      body: { campaign_id: campaignId, group_confirmed: true, countries_confirmed: true }
    });
    assert.equal(launch2.status, 200);
    assert.equal(launch2.json.job_id, launch1.json.job_id, "Repeated launch must be idempotent");

    const checkinsCount = await db.prepare("SELECT COUNT(*) AS c FROM daily_checkins WHERE campaign_id = ?").bind(campaignId).first();
    assert.equal(checkinsCount.c, 0, "Launch must never insert daily_checkins rows");

    // 6. Worker Protocol v1 rejected (426), Worker Protocol v2 heartbeat + poll + renew + complete (Q01-Q06, Q09)
    const v1Resp = await apiReq(env, "GET", "/api/worker/poll?serial=dev_sim_001", { origin: "" });
    assert.equal(v1Resp.status, 426);
    assert.equal(v1Resp.json.error.code, "LEGACY_PROTOCOL_DISABLED");

    const hbBody = JSON.stringify({ model: "Synthetic Phone V12", android_ver: "14", capabilities: { gfxinfo: true } });
    const hbSigned = await signWorkerV2Request({
      deviceId: TEST_DEVICE_ID,
      secret: TEST_DEVICE_SECRET,
      method: "POST",
      urlOrPath: `${ORIGIN}/api/worker/v2/heartbeat`,
      rawBody: hbBody
    });
    const hbResp = await apiReq(env, "POST", "/api/worker/v2/heartbeat", {
      origin: "",
      headers: hbSigned.headers,
      body: hbBody
    });
    assert.equal(hbResp.status, 200);

    // Nonce replay blocked with 409 (Q04)
    const hbReplay = await apiReq(env, "POST", "/api/worker/v2/heartbeat", {
      origin: "",
      headers: hbSigned.headers,
      body: hbBody
    });
    assert.equal(hbReplay.status, 409);
    assert.equal(hbReplay.json.error.code, "NONCE_REPLAY");

    // Poll job atomically
    const pollBody = JSON.stringify({ device_id: TEST_DEVICE_ID });
    const pollSigned = await signWorkerV2Request({
      deviceId: TEST_DEVICE_ID,
      secret: TEST_DEVICE_SECRET,
      method: "POST",
      urlOrPath: `${ORIGIN}/api/worker/v2/poll`,
      rawBody: pollBody
    });
    const pollResp = await apiReq(env, "POST", "/api/worker/v2/poll", {
      origin: "",
      headers: pollSigned.headers,
      body: pollBody
    });
    assert.equal(pollResp.status, 200);
    const leasedJob = pollResp.json.job;
    assert.ok(leasedJob?.lease_token);
    assert.equal(leasedJob.job_id, launch1.json.job_id);

    // Complete job with real measured RAM/crashes and explicitly unmeasured jank (null, not 0!) (E09, Q06)
    const manifestSha = await sha256Hex(`manifest:${leasedJob.job_id}:attempt1`);
    const compBody = JSON.stringify({
      job_id: leasedJob.job_id,
      campaign_id: leasedJob.campaign_id,
      release_id: leasedJob.release_id,
      attempt_no: leasedJob.attempt_no,
      lease_token: leasedJob.lease_token,
      observed_package: "com.example.e2eapp",
      observed_version_code: 1,
      observed_version_name: "1.0.0",
      outcome: "passed",
      manifest_sha256: manifestSha,
      metrics: {
        ram_pss_mb: 72.5,
        ram_status: "measured",
        jank_pct: null,
        jank_status: "not_measured",
        crash_count: 0,
        crash_status: "measured",
        anr_count: 0,
        anr_status: "measured"
      },
      steps: [{ name: "launch_smoke", expected: "foreground", actual: "foreground", passed: true }]
    });
    const compSigned = await signWorkerV2Request({
      deviceId: TEST_DEVICE_ID,
      secret: TEST_DEVICE_SECRET,
      method: "POST",
      urlOrPath: `${ORIGIN}/api/worker/v2/complete`,
      rawBody: compBody
    });
    const compResp = await apiReq(env, "POST", "/api/worker/v2/complete", {
      origin: "",
      headers: compSigned.headers,
      body: compBody
    });
    assert.equal(compResp.status, 200);
    assert.equal(compResp.json.evidence_status, "verified");
    assert.equal(compResp.json.outcome, "passed");

    // 7. Dashboard & Honest Report separate human vs automated & show null jank as not_measured (E06, E07, E09, B05)
    const dashA = await apiReq(env, "GET", `/api/app/dashboard?campaign_id=${encodeURIComponent(campaignId)}`, {
      cookie: tenantA.cookie,
      origin: ""
    });
    assert.equal(dashA.status, 200);
    assert.equal(dashA.json.honest_report.automated_qa_summary.verified_runs_total, 1);
    assert.equal(dashA.json.honest_report.automated_qa_summary.avg_ram_pss_mb.value, 72.5);
    assert.equal(dashA.json.honest_report.automated_qa_summary.avg_jank_pct.value, null);
    assert.equal(dashA.json.honest_report.automated_qa_summary.avg_jank_pct.status, "not_measured");
    assert.equal(dashA.json.honest_report.human_testing_summary.verified_human_testers, 0);
    assert.equal(dashA.json.honest_report.requires_developer_review, true);

    // 8. Scoped Developer API Key -> CI Release idempotency & version preservation (S02, B04, E10)
    const keyRes = await apiReq(env, "POST", "/api/app/api-keys", {
      cookie: tenantA.cookie,
      body: { label: "E2E CI Key", scopes: ["ci:release", "ci:read"], campaign_id: campaignId, expires_in_days: 30 }
    });
    assert.equal(keyRes.status, 201);
    const rawApiKey = keyRes.json.raw_key;
    assert.ok(rawApiKey.startsWith("gt_live_"));

    const ciRel1 = await apiReq(env, "POST", "/api/v1/ci/release", {
      origin: "",
      headers: { Authorization: `Bearer ${rawApiKey}`, "Idempotency-Key": "idem-e2e-v2" },
      body: { campaign_id: campaignId, app_package: "com.example.e2eapp", version_name: "1.1.0", version_code: 2 }
    });
    assert.equal(ciRel1.status, 200);
    assert.equal(ciRel1.json.idempotent_replay, false);

    // Same Idempotency-Key + different payload -> 409 IDEMPOTENCY_CONFLICT (B04)
    const ciConflict = await apiReq(env, "POST", "/api/v1/ci/release", {
      origin: "",
      headers: { Authorization: `Bearer ${rawApiKey}`, "Idempotency-Key": "idem-e2e-v2" },
      body: { campaign_id: campaignId, app_package: "com.example.e2eapp", version_name: "1.2.0", version_code: 3 }
    });
    assert.equal(ciConflict.status, 409);
    assert.equal(ciConflict.json.error.code, "IDEMPOTENCY_CONFLICT");

    // CI status returns honest report and preserves v1 run intact
    const ciStatus = await apiReq(env, "GET", `/api/v1/ci/status?campaign_id=${encodeURIComponent(campaignId)}`, {
      origin: "",
      headers: { Authorization: `Bearer ${rawApiKey}` }
    });
    assert.equal(ciStatus.status, 200);
    assert.equal(ciStatus.json.honest_report.automated_qa_summary.verified_runs_total, 1);

    // 9. Admin advance_day permanently rejected (E10); audited waiver works with step-up & zero fake payment_orders (P10)
    const advDay = await apiReq(env, "POST", "/api/admin/campaigns/action", {
      cookie: adminCookie,
      body: { campaign_id: campaignId, action: "advance_day" }
    });
    assert.equal(advDay.status, 403);
    assert.equal(advDay.json.error.code, "UNSUPPORTED_SYNTHETIC_EVIDENCE");

    const campB = await apiReq(env, "POST", "/api/app/campaigns", {
      cookie: tenantB.cookie,
      body: { app_package: "com.example.waivedapp", app_name: "Waived App", plan_tier: "basic" }
    });
    assert.equal(campB.status, 201);

    const stepUpAdmin = await apiReq(env, "POST", "/api/admin/stepup", {
      cookie: adminCookie,
      body: { password: "AdminOpsPass!123" }
    });
    assert.equal(stepUpAdmin.status, 200);

    const waiveRes = await apiReq(env, "POST", "/api/admin/campaigns/action", {
      cookie: adminCookie,
      headers: { "X-Admin-StepUp-Token": stepUpAdmin.json.stepup_token },
      body: { campaign_id: campB.json.campaign_id, action: "waive_payment", reason: "Owner approved open-source QA grant" }
    });
    assert.equal(waiveRes.status, 201);
    assert.equal(waiveRes.json.source_type, "admin_waiver");

    const fakeWaiverOrder = await db
      .prepare("SELECT COUNT(*) AS c FROM payment_orders WHERE campaign_id = ?")
      .bind(campB.json.campaign_id)
      .first();
    assert.equal(fakeWaiverOrder.c, 0, "Admin waiver must create ZERO fake payment_orders");

    // 10. Full refund webhook transitions entitlement while preserving historical qa_runs (P08)
    const refundPayload = JSON.stringify({
      type: "refund.succeeded",
      data: {
        payment_id: dodoPaymentId,
        amount: 2400,
        is_partial: false,
        metadata: { order_id: orderId }
      }
    });
    const refTs = String(Math.floor(Date.now() / 1000));
    const refId = "msg_e2e_refund_001";
    const refSig = await signStandardWebhookRaw(TEST_WHSEC, refId, refTs, refundPayload);
    const refResp = await apiReq(env, "POST", "/api/webhooks/dodopayments", {
      origin: "",
      headers: { "webhook-id": refId, "webhook-timestamp": refTs, "webhook-signature": refSig },
      body: refundPayload
    });
    assert.equal(refResp.status, 200);
    assert.equal(refResp.json.lifecycle_state, "refunded");

    const preservedRuns = await db.prepare("SELECT COUNT(*) AS c FROM qa_runs WHERE campaign_id = ?").bind(campaignId).first();
    assert.equal(preservedRuns.c, 1, "Refund must preserve historical QA evidence");

    // 11. Admin overview exposes redacted metrics, boolean secret status & discrepancy report (B05)
    const adminOv = await apiReq(env, "GET", "/api/admin/overview?limit=10&offset=0", {
      cookie: adminCookie,
      origin: ""
    });
    assert.equal(adminOv.status, 200);
    assert.equal(typeof adminOv.json.secret_status.dodo_api_key_configured, "boolean");
    assert.ok(!adminOv.text.includes("dodo_test_api_key_synthetic"), "Admin overview must never leak raw secrets");
    assert.ok(!adminOv.text.includes("pbkdf2_sha256"), "Admin overview must never leak password hashes");
    assert.equal(adminOv.json.discrepancy_report.refunded_count, 1);

    // 12. Cron scheduled handler runs cleanly (Q07/Q08)
    await worker.scheduled({}, env, null);
  } finally {
    db.close();
  }
});

test("E2E-4 (U01-U03, X03, C01-C03): Local ephemeral HTTP server serves CSP-compliant UI assets and Worker APIs end-to-end", async () => {
  const db = createMigratedD1();
  const env = buildTestEnv(db);

  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined;
    const reqUrl = `http://127.0.0.1:${server.address().port}${req.url}`;
    const webReq = new Request(reqUrl, {
      method: req.method,
      headers: req.headers,
      body: req.method === "GET" || req.method === "HEAD" ? undefined : body
    });
    const webResp = await worker.fetch(webReq, env);
    const respHeaders = {};
    webResp.headers.forEach((v, k) => {
      respHeaders[k] = v;
    });
    res.writeHead(webResp.status, respHeaders);
    const buf = Buffer.from(await webResp.arrayBuffer());
    res.end(buf);
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // Verify landing, login, CSS, and JS modules serve cleanly with strict CSP over real HTTP
    for (const route of ["/", "/login", "/styles/editorial.css", "/js/dom.js", "/js/index.js", "/js/login.js", "/js/app.js", "/js/admin.js"]) {
      const r = await fetch(`${baseUrl}${route}`, { redirect: "manual" });
      assert.equal(r.status, 200, `Expected HTTP 200 for ${route}`);
      assert.equal(r.headers.get("Content-Security-Policy"), CSP_HEADER);
      assert.equal(r.headers.get("X-Content-Type-Options"), "nosniff");
    }

    // Verify /api/public/summary over real HTTP
    const pub = await fetch(`${baseUrl}/api/public/summary`);
    assert.equal(pub.status, 200);
    const pubJson = await pub.json();
    assert.equal(pubJson.ok, true);
    assert.equal(pubJson.api_version, "v12");

    // Verify /admin redirects unauthenticated browser to /login?next=/admin
    const adminUnauth = await fetch(`${baseUrl}/admin`, { redirect: "manual" });
    assert.equal(adminUnauth.status, 302);
    assert.ok((adminUnauth.headers.get("Location") || "").endsWith("/login?next=/admin"));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }
});
