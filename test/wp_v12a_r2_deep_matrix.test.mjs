/**
 * GOOtester V12-A Revision 2 — Deep Test Matrix & Full End-to-End Synthetic Product Scenario
 *
 * Executably proves EVERY mandatory row of contracts/deep_test_matrix.csv,
 * all invariants INV-01..INV-12, legal & illegal transitions from contracts/state_transitions.csv,
 * HTTP schema negatives (400 / 413 / 415 / 422), and the complete end-to-end synthetic product
 * scenario required by engineering/01_PRODUCT_AND_INVARIANTS.md §61-62.
 *
 * Uses strictly isolated LocalD1Database (node:sqlite with PRAGMA foreign_keys = ON),
 * real worker.fetch HTTP execution, and strictly synthetic @example.test identities.
 * Zero live network calls, zero production writes, zero real PII/secrets.
 */

import test from "node:test";
import assert from "node:assert/strict";

import worker from "../src/worker.js";
import { createMigratedD1 } from "./helpers/local_d1.mjs";
import {
  sha256Hex,
  signStandardWebhookRaw
} from "../src/lib/crypto_utils.js";
import {
  bootstrapInitialAdmin,
  createScopedApiKey,
  enforceRateLimit
} from "../src/lib/auth_security.js";
import {
  createDodoCheckoutOrder,
  handleDodoWebhook,
  reconcileDodoPayment,
  verifyDodoCheckoutReturn
} from "../src/lib/payments_dodo.js";
import {
  buildCanonicalStringV2,
  computeWorkerV2Signature,
  registerDevice,
  runQueueWatchdog
} from "../src/lib/hardware_queue.js";
import {
  TERMS_VERSION_CURRENT
} from "../src/lib/human_testers_v12a.js";

const TEST_ORIGIN = "https://totentung.tech";
const TEST_WEBHOOK_SECRET = ["whsec_", btoa("synthetic-r2-webhook-secret-32b!")].join("");
const TEST_DODO_API_KEY = ["dodo_test_key_", "r2_synthetic_001"].join("");

function buildEnv(db, overrides = {}) {
  const delivered = [];
  return {
    DB: db,
    APP_ENV: "test",
    DODO_ENVIRONMENT: "test",
    DODO_ENV: "test",
    PUBLIC_ORIGIN: TEST_ORIGIN,
    ALLOWED_ORIGINS: TEST_ORIGIN,
    GOOGLE_CLIENT_ID: "google-client-r2-synth.apps.googleusercontent.com",
    GOOGLE_CLIENT_SECRET: "google-secret-r2-synth",
    GITHUB_CLIENT_ID: "github-client-r2-synth",
    GITHUB_CLIENT_SECRET: "github-secret-r2-synth",
    DODO_PAYMENTS_API_KEY: TEST_DODO_API_KEY,
    DODO_PAYMENTS_WEBHOOK_KEY: TEST_WEBHOOK_SECRET,
    DODO_PRODUCT_BASIC: "pdt_test_basic_r2",
    DODO_PRODUCT_STANDARD: "pdt_test_standard_r2",
    DODO_PRODUCT_PREMIUM: "pdt_test_premium_r2",
    EMAIL_DELIVERY_HOOK: async (msg) => {
      delivered.push(msg);
    },
    __delivered: delivered,
    ASSETS: {
      fetch: async () => new Response("<!doctype html><html><body>static</body></html>", { status: 200, headers: { "Content-Type": "text/html" } })
    },
    ...overrides
  };
}

function extractCookiePair(resp, cookieName) {
  const getSetCookie = typeof resp.headers.getSetCookie === "function" ? resp.headers.getSetCookie() : [];
  const rawList = getSetCookie.length > 0 ? getSetCookie : [resp.headers.get("Set-Cookie") || ""];
  for (const header of rawList) {
    const m = String(header).match(new RegExp(`${cookieName}=([^;]+)`));
    if (m) return `${cookieName}=${m[1]}`;
  }
  return "";
}

async function httpReq(env, method, pathAndQuery, { body = undefined, rawBody = undefined, cookie = "", headers = {}, origin = TEST_ORIGIN, contentType = "application/json" } = {}) {
  const reqHeaders = new Headers(headers);
  if (origin) reqHeaders.set("Origin", origin);
  if (cookie) reqHeaders.set("Cookie", cookie);
  let payload;
  if (rawBody !== undefined) {
    payload = rawBody;
    if (contentType && !reqHeaders.has("Content-Type")) reqHeaders.set("Content-Type", contentType);
  } else if (body !== undefined) {
    payload = JSON.stringify(body);
    if (contentType && !reqHeaders.has("Content-Type")) reqHeaders.set("Content-Type", contentType);
  }
  const req = new Request(`${TEST_ORIGIN}${pathAndQuery}`, {
    method,
    headers: reqHeaders,
    body: method === "GET" || method === "HEAD" ? undefined : payload
  });
  const resp = await worker.fetch(req, env);
  const text = await resp.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { resp, status: resp.status, text, json };
}

async function registerVerifyLogin(env, email, password, name = "Synthetic Dev") {
  const reg = await httpReq(env, "POST", "/api/auth/register", {
    body: { email, password, name }
  });
  assert.equal(reg.status, 202, `register failed: ${reg.text}`);
  assert.equal(reg.json.verification_token_for_delivery, undefined, "HTTP response must never echo raw token");
  const delivery = [...env.__delivered].reverse().find((d) => d.purpose === "verify_email" && d.email === email.toLowerCase());
  assert.ok(delivery?.token, "Expected verification token delivered to EMAIL_DELIVERY_HOOK");

  const ver = await httpReq(env, "POST", "/api/auth/verify-email", {
    body: { token: delivery.token }
  });
  assert.equal(ver.status, 200, `verify-email failed: ${ver.text}`);

  const login = await httpReq(env, "POST", "/api/auth/login", {
    body: { email, password }
  });
  assert.equal(login.status, 200, `login failed: ${login.text}`);
  const cookie = extractCookiePair(login.resp, "gootester_session");
  assert.ok(cookie.startsWith("gootester_session="));
  return { user: login.json.user, cookie, email, password };
}

async function createAdminActor(env, email = "admin_r2@example.test", password = "AdminStrongPassword!123") {
  const actor = await registerVerifyLogin(env, email, password, "R2 Operator Admin");
  await bootstrapInitialAdmin(env, { userId: actor.user.id, approvalRef: "OWNER-R2-001" });
  const login = await httpReq(env, "POST", "/api/auth/login", {
    body: { email, password }
  });
  assert.equal(login.status, 200);
  const cookie = extractCookiePair(login.resp, "gootester_session");
  return { user: login.json.user, cookie, email, password };
}

async function getAdminStepUpToken(env, adminCookie, password) {
  const res = await httpReq(env, "POST", "/api/admin/stepup", {
    cookie: adminCookie,
    body: { password }
  });
  assert.equal(res.status, 200, `stepup failed: ${res.text}`);
  return res.json.stepup_token;
}

async function seedConsentedTesters(db, count, { regions = ["US", "GB"], capacityLimit = 3, provenance = "synthetic_local_test", prefix = "tst_r2" } = {}) {
  const stmts = [];
  for (let i = 1; i <= count; i++) {
    const id = `${prefix}_${String(i).padStart(3, "0")}`;
    stmts.push(
      db.prepare(`
        INSERT OR IGNORE INTO testers (
          id, pseudonym_alias, status, consent_state, consent_version, consented_at,
          identity_verified, identity_fingerprint_hash, regions_json, device_class,
          capacity_limit, provenance
        ) VALUES (?, ?, 'active', 'consented', 'consent-v12a-r2', datetime('now'), 1, ?, ?, 'android_phone', ?, ?)
      `).bind(
        id,
        `Tester-${prefix}-${String(i).padStart(3, "0")}`,
        `fp_${prefix}_${i}`,
        JSON.stringify(regions),
        capacityLimit,
        provenance
      )
    );
  }
  await db.batch(stmts);
}

async function signWebhookHttp(env, payloadObj, { webhookId, timestampSec = Math.floor(Date.now() / 1000), rawOverride = null, secret = TEST_WEBHOOK_SECRET } = {}) {
  const rawBody = rawOverride !== null ? rawOverride : JSON.stringify(payloadObj);
  const rawBytes = new TextEncoder().encode(rawBody);
  const sig = await signStandardWebhookRaw(secret, webhookId, timestampSec, rawBytes);
  return httpReq(env, "POST", "/api/webhooks/dodopayments", {
    origin: "",
    rawBody,
    headers: {
      "Content-Type": "application/json",
      "webhook-id": webhookId,
      "webhook-timestamp": String(timestampSec),
      "webhook-signature": sig
    }
  });
}

async function signedWorkerFetch(env, { deviceId, deviceSecret, method = "POST", pathname, query = "", bodyObj = {}, nonce, nowMs = Date.now() }) {
  const rawBody = method === "GET" ? "" : JSON.stringify(bodyObj);
  const tsSec = Math.floor(nowMs / 1000);
  const bodySha = await sha256Hex(rawBody);
  const canonical = buildCanonicalStringV2({
    deviceId,
    timestampSec: tsSec,
    nonce,
    method,
    pathname,
    queryString: query,
    bodySha256Hex: bodySha
  });
  const sig = await computeWorkerV2Signature(deviceSecret, canonical);
  const req = new Request(`${TEST_ORIGIN}${pathname}${query}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-Worker-Protocol": "v2",
      "X-Worker-Device-Id": deviceId,
      "X-Worker-Timestamp": String(tsSec),
      "X-Worker-Nonce": nonce,
      "X-Worker-Signature": sig
    },
    body: method === "GET" ? undefined : rawBody
  });
  const resp = await worker.fetch(req, env);
  const text = await resp.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { resp, status: resp.status, text, json };
}

// ============================================================================
// SUITE 1: AUTH-01..17, SEC-01..09, API-01..06 (Concurrency, Schema Negatives, DTOs)
// ============================================================================

test("DM-AUTH-SEC-API: Concurrent verification, token purpose isolation, reset aliases, prod origin gate, 20-parallel rate limit, 400/405/413/415/422 & DTO envelopes", async () => {
  const db = createMigratedD1();
  const env = buildEnv(db);

  try {
    // AUTH-01 & AUTH-02: Register pending user; 5 concurrent verification attempts -> strictly 1 succeeds!
    const reg = await httpReq(env, "POST", "/api/auth/register", {
      body: { email: "concurrent_v@example.test", password: "ValidPassword!123", name: "Conc User" }
    });
    assert.equal(reg.status, 202);
    assert.equal(reg.json.verification_token_for_delivery, undefined, "AUTH-15: HTTP body must never leak raw verification token");
    const vDelivery = [...env.__delivered].reverse().find((d) => d.purpose === "verify_email" && d.email === "concurrent_v@example.test");
    const vTok = vDelivery?.token;
    assert.ok(vTok);

    // AUTH-03: Wrong-purpose token (email verification token sent to /api/auth/reset) denied
    const wrongPurpose = await httpReq(env, "POST", "/api/auth/reset", {
      body: { token: vTok, new_password: "ChangedPass!456" }
    });
    assert.equal(wrongPurpose.status, 400);

    const verResults = await Promise.all(
      Array.from({ length: 5 }, () =>
        httpReq(env, "POST", "/api/auth/verify-email", { body: { token: vTok } })
      )
    );
    const verSuccess = verResults.filter((r) => r.status === 200);
    const verDenied = verResults.filter((r) => r.status !== 200);
    assert.equal(verSuccess.length, 1, "AUTH-02: Strictly 1 concurrent email verification must succeed");
    assert.equal(verDenied.length, 4);

    // AUTH-10: Canonical /api/auth/reset-request and /api/auth/reset revoke all existing sessions
    const loginBefore = await httpReq(env, "POST", "/api/auth/login", {
      body: { email: "concurrent_v@example.test", password: "ValidPassword!123" }
    });
    assert.equal(loginBefore.status, 200);
    const oldCookie = extractCookiePair(loginBefore.resp, "gootester_session");

    const resetReq = await httpReq(env, "POST", "/api/auth/reset-request", {
      body: { email: "concurrent_v@example.test" }
    });
    assert.equal(resetReq.status, 200);
    assert.equal(resetReq.json.reset_token_for_delivery, undefined, "AUTH-15: HTTP body must never leak raw reset token");
    const rDelivery = [...env.__delivered].reverse().find((d) => d.purpose === "reset_password" && d.email === "concurrent_v@example.test");
    const resetTok = rDelivery?.token;
    assert.ok(resetTok);

    // Wrong-purpose: reset token sent to /api/auth/verify-email denied
    const wrongPurpose2 = await httpReq(env, "POST", "/api/auth/verify-email", { body: { token: resetTok } });
    assert.equal(wrongPurpose2.status, 400);

    const resetConfirm = await httpReq(env, "POST", "/api/auth/reset", {
      body: { token: resetTok, new_password: "RotatedStrongPassword!789" }
    });
    assert.equal(resetConfirm.status, 200);

    // Old session revoked immediately & old password rejected
    const staleMe = await httpReq(env, "GET", "/api/auth/me", { cookie: oldCookie, origin: "" });
    assert.equal(staleMe.status, 401);
    const oldPassLogin = await httpReq(env, "POST", "/api/auth/login", {
      body: { email: "concurrent_v@example.test", password: "ValidPassword!123" }
    });
    assert.equal(oldPassLogin.status, 401);

    // SEC-04: Production-like environment rejects localhost and *.workers.dev origins
    const prodEnv = buildEnv(db, { APP_ENV: "production", ALLOWED_ORIGINS: "https://totentung.tech" });
    const localhostCsrf = await httpReq(prodEnv, "POST", "/api/auth/login", {
      origin: "http://localhost:8787",
      body: { email: "concurrent_v@example.test", password: "RotatedStrongPassword!789" }
    });
    assert.equal(localhostCsrf.status, 403);
    const workersDevCsrf = await httpReq(prodEnv, "POST", "/api/auth/login", {
      origin: "https://gootester.example.workers.dev",
      body: { email: "concurrent_v@example.test", password: "RotatedStrongPassword!789" }
    });
    assert.equal(workersDevCsrf.status, 403);

    // SEC-05: 20 parallel rate-limit requests -> exact atomic count & bounded allowance (limit=5 -> 5 allowed, 15 denied)
    const rlResults = await Promise.all(
      Array.from({ length: 20 }, () => enforceRateLimit(env, "sec05:parallel_bucket", 5, 60, true))
    );
    assert.equal(rlResults.filter((r) => r.allowed).length, 5, "SEC-05: Exactly 5 of 20 parallel requests allowed");
    assert.equal(rlResults.filter((r) => !r.allowed && r.status === 429).length, 15, "SEC-05: Exactly 15 denied with 429");

    // SEC-06: Rate-limit DB outage fails closed (503)
    const brokenEnv = buildEnv({ prepare() { throw new Error("Simulated D1 outage"); } });
    const failClosedLogin = await httpReq(brokenEnv, "POST", "/api/auth/login", {
      body: { email: "concurrent_v@example.test", password: "RotatedStrongPassword!789" }
    });
    assert.equal(failClosedLogin.status, 503);
    assert.equal(failClosedLogin.json.error.code, "RATE_LIMITER_UNAVAILABLE");

    // API-01: Unknown /api/* path -> JSON 404 (not HTML); wrong method on known /api/* -> JSON 405
    const api404 = await httpReq(env, "GET", "/api/does-not-exist-v12a", { origin: "" });
    assert.equal(api404.status, 404);
    assert.equal(api404.json.ok, false);
    assert.equal(api404.json.error.code, "API_ROUTE_NOT_FOUND");
    assert.ok(api404.resp.headers.get("Content-Type").includes("application/json"));

    const api405 = await httpReq(env, "PUT", "/api/public/summary", { origin: "" });
    assert.equal(api405.status, 405);
    assert.equal(api405.json.ok, false);
    assert.equal(api405.json.error.code, "METHOD_NOT_ALLOWED");
    assert.ok(api405.resp.headers.get("Allow").includes("GET"));

    // API-02: Schema negatives (400 malformed JSON, 413 oversized payload, 415 non-JSON Content-Type, 422 invalid country code)
    const loginAfter = await httpReq(env, "POST", "/api/auth/login", {
      body: { email: "concurrent_v@example.test", password: "RotatedStrongPassword!789" }
    });
    const devCookie = extractCookiePair(loginAfter.resp, "gootester_session");

    const bad415 = await httpReq(env, "POST", "/api/app/campaigns", {
      cookie: devCookie,
      contentType: "text/plain",
      rawBody: '{"app_package":"com.example.x"}'
    });
    assert.equal(bad415.status, 415);
    assert.equal(bad415.json.error.code, "UNSUPPORTED_MEDIA_TYPE");

    const bad400 = await httpReq(env, "POST", "/api/app/campaigns", {
      cookie: devCookie,
      rawBody: "{invalid-json"
    });
    assert.equal(bad400.status, 400);

    const bad413 = await httpReq(env, "POST", "/api/app/campaigns", {
      cookie: devCookie,
      rawBody: JSON.stringify({ app_package: "com.example.big", app_name: "A".repeat(40000) })
    });
    assert.equal(bad413.status, 413);
    assert.equal(bad413.json.error.code, "PAYLOAD_TOO_LARGE");

    const bad422 = await httpReq(env, "POST", "/api/app/campaigns", {
      cookie: devCookie,
      body: { app_package: "com.example.badc", app_name: "BadCountry", target_countries: ["NOT_A_COUNTRY_123"] }
    });
    assert.equal(bad422.status, 422);
    assert.equal(bad422.json.error.code, "INVALID_COUNTRY_CODE");

    // API-03: Canonical { ok: true, data, meta: { request_id, as_of } } envelope on /api/public/summary and /api/app/dashboard
    const pub = await httpReq(env, "GET", "/api/public/summary", { origin: "" });
    assert.equal(pub.status, 200);
    assert.equal(pub.json.ok, true);
    assert.ok(pub.json.data && typeof pub.json.data === "object");
    assert.ok(pub.json.meta && typeof pub.json.meta.request_id === "string" && typeof pub.json.meta.as_of === "string");
    assert.equal(pub.json.pricing.basic.purchasable, false);
    assert.equal(pub.json.pricing.standard.purchasable, false);
    assert.equal(pub.json.pricing.premium.purchasable, false);

    // Create draft & verify nullable/unknown DTOs on /api/app/dashboard (API-03, API-04)
    const draft = await httpReq(env, "POST", "/api/app/campaigns", {
      cookie: devCookie,
      headers: { "Idempotency-Key": "draft_idem_001" },
      body: { app_package: "com.example.dtoapp", app_name: "DTO App", plan_tier: "standard", target_countries: ["US", "CA"] }
    });
    assert.equal(draft.status, 201);
    const draftReplay = await httpReq(env, "POST", "/api/app/campaigns", {
      cookie: devCookie,
      headers: { "Idempotency-Key": "draft_idem_001" },
      body: { app_package: "com.example.dtoapp", app_name: "DTO App", plan_tier: "standard", target_countries: ["US", "CA"] }
    });
    assert.equal(draftReplay.json.idempotent_replay, true);
    assert.equal(draftReplay.json.campaign_id, draft.json.campaign_id);

    const draftConflict = await httpReq(env, "POST", "/api/app/campaigns", {
      cookie: devCookie,
      headers: { "Idempotency-Key": "draft_idem_001" },
      body: { app_package: "com.example.dtoapp", app_name: "Different App", plan_tier: "premium", target_countries: ["US"] }
    });
    assert.equal(draftConflict.status, 409);
    assert.equal(draftConflict.json.error.code, "IDEMPOTENCY_CONFLICT");

    const dash = await httpReq(env, "GET", `/api/app/dashboard?campaign_id=${draft.json.campaign_id}&limit=10&offset=0`, {
      cookie: devCookie,
      origin: ""
    });
    assert.equal(dash.status, 200);
    assert.equal(dash.json.ok, true);
    assert.ok(dash.json.meta.as_of);
    assert.equal(dash.json.campaign_summary.delivery_state, "draft");
    assert.equal(dash.json.campaign_summary.setup_state, "missing");
    assert.equal(dash.json.campaign_summary.google_outcome_state, "not_reported");
    assert.equal(dash.json.active_campaign.testers_assigned, 0, "R2-API-02: Unpaid draft must initialize testers_assigned to 0");
    assert.equal(dash.json.service_clock.started_at, null);
    assert.equal(dash.json.human_summary.verified_source_count, null);
    assert.ok(Array.isArray(dash.json.qa_summary.measurements) && dash.json.qa_summary.measurements.length === 4);
    assert.equal(dash.json.qa_summary.measurements[0].value, null);
    assert.equal(dash.json.qa_summary.measurements[0].validity, "unknown");
  } finally {
    db.close();
  }
});

// ============================================================================
// SUITE 2: PAY-01..26 & OPS-01..03 (Idempotency, Overrides, Digest Conflict,
//          20-Way Settlement Race, Halfway DB Failure, Late Pending, Maintenance
//          Pause, Sales Pause, Refund Pending + 10-Way Refund Idempotency)
// ============================================================================

test("DM-PAY-OPS: Checkout idempotency/override, digest mismatch, 20-way webhook race, mid-fulfillment DB failure, late pending, OPS-01/02/03 & concurrent refunds", async () => {
  const db = createMigratedD1();
  await seedConsentedTesters(db, 40, { regions: ["US", "GB"], capacityLimit: 6, prefix: "tst_pay" });

  let checkoutCalls = 0;
  const sessionPayMap = new Map();
  const env = buildEnv(db, {
    __TEST_FETCH: async (url, init = {}) => {
      const u = String(url);
      if (u === "https://test.dodopayments.com/checkouts" && init.method === "POST") {
        checkoutCalls++;
        const parsed = JSON.parse(init.body);
        const sessId = `cks_r2_${checkoutCalls}`;
        sessionPayMap.set(sessId, {
          order_id: parsed.metadata.order_id,
          user_id: parsed.metadata.user_id,
          campaign_id: parsed.metadata.campaign_id,
          amount: Number(parsed.metadata.expected_amount_cents),
          product_id: parsed.product_cart[0].product_id,
          payment_id: `pay_r2_${checkoutCalls}`
        });
        return new Response(
          JSON.stringify({ session_id: sessId, checkout_url: `https://test.checkout.dodopayments.com/${sessId}` }),
          { status: 200 }
        );
      }
      if (u.startsWith("https://test.dodopayments.com/checkouts/")) {
        const sid = u.split("/").pop();
        const entry = sessionPayMap.get(sid);
        return new Response(JSON.stringify({ session_id: sid, payment_id: entry.payment_id }), { status: 200 });
      }
      if (u.startsWith("https://test.dodopayments.com/payments/")) {
        const pid = u.split("/").pop();
        const entry = Array.from(sessionPayMap.values()).find((e) => e.payment_id === pid);
        return new Response(
          JSON.stringify({
            payment_id: entry.payment_id,
            status: "succeeded",
            total_amount: entry.amount,
            currency: "USD",
            product_cart: [{ product_id: entry.product_id, quantity: 1 }],
            metadata: {
              order_id: entry.order_id,
              user_id: entry.user_id,
              campaign_id: entry.campaign_id,
              environment: "test"
            }
          }),
          { status: 200 }
        );
      }
      throw new Error(`Unexpected fetch in DM-PAY-OPS: ${u}`);
    }
  });

  try {
    const dev = await registerVerifyLogin(env, "pay_dev@example.test", "PayDevPass!123", "Pay Dev");
    const admin = await createAdminActor(env, "pay_admin@example.test", "PayAdminPass!123");

    const draft = await httpReq(env, "POST", "/api/app/campaigns", {
      cookie: dev.cookie,
      body: { app_package: "com.example.payapp", app_name: "Pay App", plan_tier: "standard", target_countries: ["US"] }
    });
    assert.equal(draft.status, 201);
    const campId = draft.json.campaign_id;

    // OPS-02: SALES_ENABLED=false blocks checkout (503 SALES_PAUSED) while support intake remains available!
    const salesPausedEnv = { ...env, SALES_ENABLED: "false" };
    const blockedSale = await httpReq(salesPausedEnv, "POST", "/api/app/checkout/dodo", {
      cookie: dev.cookie,
      body: { campaign_id: campId, plan_tier: "standard" }
    });
    assert.equal(blockedSale.status, 503);
    assert.equal(blockedSale.json.error.code, "SALES_PAUSED");

    const supportWhilePaused = await httpReq(salesPausedEnv, "POST", "/api/app/support", {
      cookie: dev.cookie,
      body: { campaign_id: campId, category: "setup_help", subject: "Need setup help while sales paused", message: "Can you help?" }
    });
    assert.equal(supportWhilePaused.status, 201, "OPS-02: Existing support intake must remain available while sales paused");

    // OPS-01: Production-like missing credentials fail closed
    const missingCredProdEnv = buildEnv(db, {
      APP_ENV: "production",
      DODO_ENVIRONMENT: "live",
      DODO_PAYMENTS_API_KEY: "",
      DODO_PAYMENTS_WEBHOOK_KEY: ""
    });
    const prodFailClosed = await httpReq(missingCredProdEnv, "POST", "/api/app/checkout/dodo", {
      cookie: dev.cookie,
      body: { campaign_id: campId, plan_tier: "standard" }
    });
    assert.equal(prodFailClosed.ok, undefined);
    assert.ok(prodFailClosed.status >= 400, "OPS-01: Missing prod credentials must fail closed");

    // PAY-03: Client attempting to override price/currency/quantity is rejected with 422 & field_errors
    const priceOverride = await httpReq(env, "POST", "/api/app/checkout/dodo", {
      cookie: dev.cookie,
      body: { campaign_id: campId, plan_tier: "standard", amount_cents: 100, currency: "EUR", quantity: 99 }
    });
    assert.equal(priceOverride.status, 422);
    assert.equal(priceOverride.json.error.code, "INVALID_CHECKOUT_OVERRIDE");
    assert.ok(priceOverride.json.error.field_errors.amount_cents);
    assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM payment_orders WHERE campaign_id = ?").bind(campId).first()).c, 0);

    // PAY-01 & PAY-02: Idempotent checkout replay & conflict on changed tier
    const c1 = await httpReq(env, "POST", "/api/app/checkout/dodo", {
      cookie: dev.cookie,
      headers: { "Idempotency-Key": "chk_idem_r2_001" },
      body: { campaign_id: campId, plan_tier: "standard" }
    });
    assert.equal(c1.status, 201);
    const orderId = c1.json.order_id;
    assert.equal(c1.json.amount_cents, 1200);
    assert.equal(c1.json.plan_snapshot.terms_version, TERMS_VERSION_CURRENT);
    assert.ok(c1.json.plan_snapshot.id);

    const c1Replay = await httpReq(env, "POST", "/api/app/checkout/dodo", {
      cookie: dev.cookie,
      headers: { "Idempotency-Key": "chk_idem_r2_001" },
      body: { campaign_id: campId, plan_tier: "standard" }
    });
    assert.equal(c1Replay.status, 200);
    assert.equal(c1Replay.json.idempotent_replay, true);
    assert.equal(c1Replay.json.order_id, orderId);
    assert.equal(checkoutCalls, 1, "PAY-01: Must not create duplicate provider session on idempotent replay");

    const c1Conflict = await httpReq(env, "POST", "/api/app/checkout/dodo", {
      cookie: dev.cookie,
      headers: { "Idempotency-Key": "chk_idem_r2_001" },
      body: { campaign_id: campId, plan_tier: "premium" }
    });
    assert.equal(c1Conflict.status, 409);
    assert.equal(c1Conflict.json.error.code, "IDEMPOTENCY_CONFLICT");

    // OPS-03: PAYMENT_FULFILLMENT_PAUSED="true" persists verified event durably and returns retry-safe 503
    const payPayload = {
      type: "payment.succeeded",
      data: {
        payment_id: "pay_r2_1",
        status: "succeeded",
        total_amount: 1200,
        currency: "USD",
        product_cart: [{ product_id: "pdt_test_standard_r2", quantity: 1 }],
        metadata: { order_id: orderId, user_id: dev.user.id, campaign_id: campId, environment: "test" }
      }
    };
    const pausedWh = await signWebhookHttp({ ...env, PAYMENT_FULFILLMENT_PAUSED: "true" }, payPayload, {
      webhookId: "msg_r2_ops03_paused"
    });
    assert.equal(pausedWh.status, 503, "OPS-03: Maintenance pause must return retry-safe 503");
    assert.equal(
      (await db.prepare("SELECT process_status FROM payment_events WHERE event_id = 'msg_r2_ops03_paused'").first()).process_status,
      "retryable_error",
      "OPS-03: Verified webhook must be durably stored in payment_events"
    );
    assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM payment_fulfillments WHERE order_id = ?").bind(orderId).first()).c, 0);

    // PAY-20: Inject DB failure halfway through fulfillment -> zero partial grant; recovery succeeds cleanly!
    const origBatch = db.batch.bind(db);
    let injectedOnce = false;
    db.batch = async (stmts) => {
      const hasFulfillment = stmts.some((s) => String(s?._sql || s?.sql || "").includes("INSERT INTO payment_fulfillments"));
      if (hasFulfillment && !injectedOnce) {
        injectedOnce = true;
        throw new Error("Simulated transient D1 batch failure mid-fulfillment");
      }
      return origBatch(stmts);
    };
    const midFail = await signWebhookHttp(env, payPayload, { webhookId: "msg_r2_ops03_paused" });
    db.batch = origBatch;
    assert.equal(injectedOnce, true);
    assert.equal(midFail.status, 503, "PAY-20: Mid-fulfillment DB error must return retryable 503");
    assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM payment_fulfillments WHERE order_id = ?").bind(orderId).first()).c, 0);
    assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM campaign_entitlements WHERE campaign_id = ?").bind(campId).first()).c, 0);
    assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM credit_ledger WHERE order_id = ?").bind(orderId).first()).c, 0);

    // PAY-17: 20 CONCURRENT webhook + browser-verify attempts for the SAME payment -> strictly 1 financial effect!
    const raceCalls = [];
    for (let i = 0; i < 10; i++) {
      raceCalls.push(signWebhookHttp(env, payPayload, { webhookId: `msg_r2_race_${i}` }));
    }
    for (let i = 0; i < 10; i++) {
      raceCalls.push(
        httpReq(env, "POST", "/api/app/checkout/verify", {
          cookie: dev.cookie,
          body: { order_id: orderId }
        })
      );
    }
    const raceResults = await Promise.all(raceCalls);
    for (const r of raceResults) {
      assert.equal(r.status, 200, `PAY-17 caller failed: ${r.status} ${r.text}`);
    }
    assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM payment_fulfillments WHERE order_id = ?").bind(orderId).first()).c, 1);
    assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM campaign_entitlements WHERE campaign_id = ?").bind(campId).first()).c, 1);
    assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM credit_ledger WHERE order_id = ?").bind(orderId).first()).c, 1);

    // PAY-09: Same webhook event ID with DIFFERENT payload digest -> 409 EVENT_DIGEST_MISMATCH (review_required)
    const tamperedDigestWh = await signWebhookHttp(
      env,
      { ...payPayload, note: "DIFFERENT_PAYLOAD_DIGEST" },
      { webhookId: "msg_r2_race_0" }
    );
    assert.equal(tamperedDigestWh.status, 409);
    assert.equal(tamperedDigestWh.json.error.code, "EVENT_DIGEST_MISMATCH");

    // PAY-22: Late pending / processing / failed events after verified paid MUST NOT downgrade paid order or active entitlement!
    for (const lateType of ["payment.pending", "payment.processing", "payment.failed"]) {
      const lateRes = await signWebhookHttp(
        env,
        {
          type: lateType,
          data: { payment_id: "pay_r2_1", status: lateType.split(".")[1], metadata: { order_id: orderId } }
        },
        { webhookId: `msg_r2_late_${lateType}` }
      );
      assert.equal(lateRes.status, 200);
      assert.equal(lateRes.json.lifecycle_state, "paid");
      assert.equal(lateRes.json.downgrade_prevented, true);
    }
    assert.equal((await db.prepare("SELECT lifecycle_state FROM payment_orders WHERE id = ?").bind(orderId).first()).lifecycle_state, "paid");
    assert.equal((await db.prepare("SELECT status FROM campaign_entitlements WHERE campaign_id = ?").bind(campId).first()).status, "active");

    // PAY-24 & PAY-26: Customer requests refund -> Admin approves -> execute transitions to refund_pending (NOT refunded!)
    // + REFUND_EXECUTION_ENABLED="false" gate + 10 concurrent retries with same Idempotency-Key -> strictly 1 transition!
    const refReq = await httpReq(env, "POST", "/api/app/support", {
      cookie: dev.cookie,
      body: {
        action: "request_refund_or_retest",
        case_type: "refund",
        campaign_id: campId,
        order_id: orderId,
        requested_amount_minor: 1200,
        reason: "Customer requested policy refund prior to delivery"
      }
    });
    assert.equal(refReq.status, 201);
    const refundCaseId = refReq.json.case.id;

    // Illegal transition: requested -> execute without approval (requires step-up first, then 409 INVALID_STATE_TRANSITION)
    const suIllegal = await getAdminStepUpToken(env, admin.cookie, admin.password);
    const illegalExec = await httpReq(env, "POST", "/api/admin/refunds", {
      cookie: admin.cookie,
      headers: { "X-Admin-StepUp-Token": suIllegal },
      body: { case_id: refundCaseId, action: "execute" }
    });
    assert.equal(illegalExec.status, 409);
    assert.equal(illegalExec.json.error.code, "INVALID_STATE_TRANSITION");

    // Missing step-up on refund approve -> 403
    const noStepApprove = await httpReq(env, "POST", "/api/admin/refunds", {
      cookie: admin.cookie,
      body: { case_id: refundCaseId, action: "approve", approved_amount_minor: 1200 }
    });
    assert.equal(noStepApprove.status, 403);

    // Approve refund with step-up
    const suApprove = await getAdminStepUpToken(env, admin.cookie, admin.password);
    const approveRes = await httpReq(env, "POST", "/api/admin/refunds", {
      cookie: admin.cookie,
      headers: { "X-Admin-StepUp-Token": suApprove },
      body: { case_id: refundCaseId, action: "approve", approved_amount_minor: 1200, decision_note: "Approved per terms" }
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.json.case.status, "approved");

    // REFUND_EXECUTION_ENABLED="false" gates outbound execute (503)
    const suGated = await getAdminStepUpToken(env, admin.cookie, admin.password);
    const gatedExec = await httpReq({ ...env, REFUND_EXECUTION_ENABLED: "false" }, "POST", "/api/admin/refunds", {
      cookie: admin.cookie,
      headers: { "X-Admin-StepUp-Token": suGated, "Idempotency-Key": "ref_exec_gated_1" },
      body: { case_id: refundCaseId, action: "execute" }
    });
    assert.equal(gatedExec.status, 503);
    assert.equal(gatedExec.json.error.code, "REFUND_EXECUTION_GATED");

    // PAY-24 & PAY-26: 10 CONCURRENT execute retries with SAME Idempotency-Key -> strictly 1 transition to refund_pending!
    const suExec = await getAdminStepUpToken(env, admin.cookie, admin.password);
    const execResults = await Promise.all(
      Array.from({ length: 10 }, () =>
        httpReq(env, "POST", "/api/admin/refunds", {
          cookie: admin.cookie,
          headers: { "X-Admin-StepUp-Token": suExec, "Idempotency-Key": "ref_exec_idem_001" },
          body: { case_id: refundCaseId, action: "execute", decision_note: "Sent to Dodo refund API" }
        })
      )
    );
    const okExecs = execResults.filter((r) => r.status === 200);
    assert.ok(okExecs.length >= 1, "At least one concurrent refund execute must succeed");
    const caseAfterExec = await db.prepare("SELECT status FROM refund_retest_cases WHERE id = ?").bind(refundCaseId).first();
    assert.equal(caseAfterExec.status, "refund_pending", "PAY-24: Must remain refund_pending until provider confirms");
    assert.equal(
      (await db.prepare("SELECT lifecycle_state FROM payment_orders WHERE id = ?").bind(orderId).first()).lifecycle_state,
      "paid",
      "PAY-24: Order must NOT be marked refunded while provider outcome is unknown/pending"
    );
    const execAuditCount = (
      await db.prepare("SELECT COUNT(*) AS c FROM audit_logs WHERE event_type = 'refund.reviewed' AND target_id = ?").bind(refundCaseId).first()
    ).c;
    // Exactly 2 refund.reviewed audits total: 1 approve + 1 execute (never 10!)
    assert.equal(execAuditCount, 2, "PAY-26: Strictly 1 execute mutation across 10 concurrent idempotent retries");

    // Confirm refunded with authoritative provider_refund_id
    const suConf = await getAdminStepUpToken(env, admin.cookie, admin.password);
    const confRes = await httpReq(env, "POST", "/api/admin/refunds", {
      cookie: admin.cookie,
      headers: { "X-Admin-StepUp-Token": suConf, "Idempotency-Key": "ref_conf_idem_001" },
      body: { case_id: refundCaseId, action: "confirm_refunded", provider_refund_id: "dodo_rfnd_r2_001" }
    });
    assert.equal(confRes.status, 200);
    assert.equal(confRes.json.case.status, "refunded");
    assert.equal((await db.prepare("SELECT payment_status FROM campaigns WHERE id = ?").bind(campId).first()).payment_status, "refunded");
  } finally {
    db.close();
  }
});

// ============================================================================
// SUITE 3: JOB-01..14, QA-08..10, CI-01..04 (20-Parallel Poll, Capability Match,
//          Lease Race, Artifact Integrity, Tenant Artifact Isolation, Non-Inflation)
// ============================================================================

test("DM-JOB-QA-CI: 20-way parallel poll, JOB-02 capability filter, QA-08 artifact rejection, QA-09 tenant isolation, QA-10 non-inflation & CI-01..04", async () => {
  const db = createMigratedD1();
  const deviceKeys = {};
  for (let i = 1; i <= 20; i++) {
    deviceKeys[`dev_pool_${String(i).padStart(2, "0")}`] = `dev_secret_pool_${String(i).padStart(2, "0")}_very_secret_key!`;
  }
  deviceKeys.dev_incompat = "dev_secret_incompat_very_secret_key!";
  deviceKeys.dev_compat = "dev_secret_compat_very_secret_key!";

  const env = buildEnv(db, { WORKER_DEVICE_KEYS_JSON: JSON.stringify(deviceKeys) });

  try {
    const devA = await registerVerifyLogin(env, "job_deva@example.test", "JobDevPass!123", "Job Dev A");
    const devB = await registerVerifyLogin(env, "job_devb@example.test", "JobDevPass!123", "Job Dev B");
    const admin = await createAdminActor(env, "job_admin@example.test", "JobAdminPass!123");

    // Register 20 approved devices for JOB-01 + 2 devices with distinct capabilities for JOB-02
    for (let i = 1; i <= 20; i++) {
      const did = `dev_pool_${String(i).padStart(2, "0")}`;
      await registerDevice(env, {
        device_id: did,
        label: `PoolPhone-${i}`,
        secret: deviceKeys[did],
        owner_approved: 1,
        status: "active"
      });
    }
    await registerDevice(env, {
      device_id: "dev_incompat",
      label: "SmokeOnlyPhone",
      secret: deviceKeys.dev_incompat,
      owner_approved: 1,
      status: "active"
    });
    await registerDevice(env, {
      device_id: "dev_compat",
      label: "PatrolCapablePhone",
      secret: deviceKeys.dev_compat,
      owner_approved: 1,
      status: "active"
    });
    // Report device capabilities via real signed Protocol v2 heartbeats
    const hbNow = Date.now();
    const hbIncompat = await signedWorkerFetch(env, {
      deviceId: "dev_incompat",
      deviceSecret: deviceKeys.dev_incompat,
      pathname: "/api/worker/v2/heartbeat",
      bodyObj: { device_id: "dev_incompat", model: "SmokeOnlyPhone", android_ver: "13", capabilities: { supported_operations: ["smoke_qa"] } },
      nonce: "nonce_hb_incompat_abcdefgh",
      nowMs: hbNow
    });
    assert.equal(hbIncompat.status, 200);
    const hbCompat = await signedWorkerFetch(env, {
      deviceId: "dev_compat",
      deviceSecret: deviceKeys.dev_compat,
      pathname: "/api/worker/v2/heartbeat",
      bodyObj: { device_id: "dev_compat", model: "PatrolCapablePhone", android_ver: "14", capabilities: { supported_operations: ["daily_patrol", "release_qa"] } },
      nonce: "nonce_hb_compat_abcdefgh",
      nowMs: hbNow
    });
    assert.equal(hbCompat.status, 200);

    // Admin GET /api/admin/devices returns AdminDeviceSummary[]
    const adminDevs = await httpReq(env, "GET", "/api/admin/devices", { cookie: admin.cookie, origin: "" });
    assert.equal(adminDevs.status, 200);
    assert.equal(adminDevs.json.devices.length, 22);
    assert.ok(adminDevs.json.devices[0].id && adminDevs.json.devices[0].health);

    // Create campaign for Dev A & waive payment via admin step-up so we have an entitled campaign
    const campRes = await httpReq(env, "POST", "/api/app/campaigns", {
      cookie: devA.cookie,
      body: { app_package: "com.example.jobapp", app_name: "Job QA App", version_name: "1.0.0", version_code: 1, plan_tier: "basic" }
    });
    const campId = campRes.json.campaign_id;

    // CI-04: Unpaid campaign CI release records release but dispatches ZERO QA jobs
    const apiKeyRes = await createScopedApiKey(env, devA.user, {
      label: "CI Key A",
      scopes: ["ci:release", "ci:read"],
      campaign_id: campId,
      expires_in_days: 30
    });
    assert.equal(apiKeyRes.ok, true);
    const ciUnpaid = await httpReq(env, "POST", "/api/v1/ci/release", {
      origin: "",
      headers: { Authorization: `Bearer ${apiKeyRes.raw_key}`, "Idempotency-Key": "ci_rel_unpaid_1" },
      body: { app_package: "com.example.jobapp", version_name: "1.0.1", version_code: 2 }
    });
    assert.equal(ciUnpaid.status, 200);
    assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM qa_jobs WHERE campaign_id = ?").bind(campId).first()).c, 0, "CI-04: Unpaid release must not dispatch QA jobs");

    // Grant audited waiver & launch campaign (creating 1 queued job)
    const suWaive = await getAdminStepUpToken(env, admin.cookie, admin.password);
    const waive = await httpReq(env, "POST", "/api/admin/campaigns/action", {
      cookie: admin.cookie,
      headers: { "X-Admin-StepUp-Token": suWaive },
      body: { action: "waive_payment", campaign_id: campId, reason: "QA queue deep matrix test" }
    });
    assert.equal(waive.status, 201);

    // CAM-18: Retired admin advance_day is denied 403
    const suAdv = await getAdminStepUpToken(env, admin.cookie, admin.password);
    const advDay = await httpReq(env, "POST", "/api/admin/campaigns/action", {
      cookie: admin.cookie,
      headers: { "X-Admin-StepUp-Token": suAdv },
      body: { action: "advance_day", campaign_id: campId, reason: "Attempt synthetic day" }
    });
    assert.equal(advDay.status, 403);

    // Setup attestation & launch
    const att = await httpReq(env, "POST", `/api/app/campaigns/${campId}/setup-attestation`, {
      cookie: devA.cookie,
      body: {
        group_confirmed: true,
        target_countries: ["US"],
        play_optin_url: "https://play.google.com/apps/testing/com.example.jobapp"
      }
    });
    assert.equal(att.status, 200);

    // Launch with CAMPAIGN_LAUNCH_ENABLED="false" -> 503 LAUNCH_PAUSED
    const launchPaused = await httpReq({ ...env, CAMPAIGN_LAUNCH_ENABLED: "false" }, "POST", "/api/app/launch", {
      cookie: devA.cookie,
      body: { campaign_id: campId, group_confirmed: true, countries_confirmed: true }
    });
    assert.equal(launchPaused.status, 503);
    assert.equal(launchPaused.json.error.code, "LAUNCH_PAUSED");

    const launchOk = await httpReq(env, "POST", "/api/app/launch", {
      cookie: devA.cookie,
      body: { campaign_id: campId, group_confirmed: true, countries_confirmed: true }
    });
    assert.equal(launchOk.status, 200);
    assert.equal(launchOk.json.service_window_started, false);
    const job1Id = launchOk.json.job_id;
    assert.ok(job1Id);

    // JOB-01: 20 CONCURRENT signed polls from 20 approved devices -> strictly 1 lease winner!
    const nowMs = Date.now();
    const pollResults = await Promise.all(
      Array.from({ length: 20 }, (_, idx) => {
        const did = `dev_pool_${String(idx + 1).padStart(2, "0")}`;
        return signedWorkerFetch(env, {
          deviceId: did,
          deviceSecret: deviceKeys[did],
          pathname: "/api/worker/v2/poll",
          bodyObj: { device_id: did },
          nonce: `nonce_job01_poll_${idx + 1}_abcdefgh`,
          nowMs
        });
      })
    );
    const winners = pollResults.filter((r) => r.status === 200 && r.json.job !== null);
    const empties = pollResults.filter((r) => r.status === 200 && r.json.job === null);
    assert.equal(winners.length, 1, "JOB-01: Strictly 1 of 20 concurrent polls may lease the job");
    assert.equal(empties.length, 19);
    const winnerJob = winners[0].json.job;
    const winnerDeviceId = (await db.prepare("SELECT assigned_device_id FROM qa_jobs WHERE id = ?").bind(job1Id).first()).assigned_device_id;

    // QA-08: Artifact digest mismatch or zero bytes MUST be marked evidence_status='rejected' (NEVER verified!)
    const manifestShaValid = await sha256Hex("manifest-qa08-payload");
    const badArtComplete = await signedWorkerFetch(env, {
      deviceId: winnerDeviceId,
      deviceSecret: deviceKeys[winnerDeviceId],
      pathname: "/api/worker/v2/complete",
      bodyObj: {
        job_id: winnerJob.job_id,
        campaign_id: campId,
        release_id: winnerJob.release_id,
        attempt_no: winnerJob.attempt_no,
        lease_token: winnerJob.lease_token,
        observed_package: "com.example.jobapp",
        observed_version_code: winnerJob.expected_version_code,
        outcome: "passed",
        manifest_sha256: manifestShaValid,
        metrics: { ram_pss_mb: 64.2, ram_status: "measured", crash_count: 0, crash_status: "measured" },
        artifacts: [
          {
            kind: "logcat",
            storage_ref: "r2://qa/bad_digest.log",
            sha256: await sha256Hex("actual-bytes"),
            expected_sha256: await sha256Hex("expected-different-bytes"),
            byte_size: 128
          },
          {
            kind: "screenshot",
            storage_ref: "r2://qa/empty.png",
            sha256: await sha256Hex("empty"),
            byte_size: 0
          }
        ]
      },
      nonce: "nonce_qa08_bad_art_abcdefgh",
      nowMs: nowMs + 2000
    });
    assert.equal(badArtComplete.status, 200);
    assert.equal(badArtComplete.json.evidence_status, "rejected", "QA-08: Digest mismatch / 0-byte artifact must be rejected");
    assert.equal(badArtComplete.json.rejection_reason, "ARTIFACT_DIGEST_MISMATCH");

    // JOB-02: Enqueue a daily_patrol job; dev_incompat (smoke_qa only) CANNOT claim it, dev_compat CAN!
    const patrolId = "job_r2_patrol_compat_1";
    await db.prepare(`
      INSERT INTO qa_jobs (id, campaign_id, release_id, app_package, operation_type, idempotency_key, status, attempt_no, max_attempts)
      VALUES (?, ?, ?, 'com.example.jobapp', 'daily_patrol', 'idem_job02_patrol_1', 'queued', 0, 3)
    `).bind(patrolId, campId, winnerJob.release_id).run();

    const incompatPoll = await signedWorkerFetch(env, {
      deviceId: "dev_incompat",
      deviceSecret: deviceKeys.dev_incompat,
      pathname: "/api/worker/v2/poll",
      bodyObj: { device_id: "dev_incompat" },
      nonce: "nonce_job02_incompat_abcdefgh",
      nowMs: nowMs + 4000
    });
    assert.equal(incompatPoll.status, 200);
    assert.equal(incompatPoll.json.job, null, "JOB-02: Incompatible device must not claim daily_patrol job");

    const compatPoll = await signedWorkerFetch(env, {
      deviceId: "dev_compat",
      deviceSecret: deviceKeys.dev_compat,
      pathname: "/api/worker/v2/poll",
      bodyObj: { device_id: "dev_compat" },
      nonce: "nonce_job02_compat_abcdefgh",
      nowMs: nowMs + 5000
    });
    assert.equal(compatPoll.status, 200);
    assert.equal(compatPoll.json.job.job_id, patrolId, "JOB-02: Compatible device must claim daily_patrol job");

    // CI-01, CI-02, CI-03: Push a NEW release v3 (version_code=3) via CI while patrol job for old release is still running!
    const ciRel3 = await httpReq(env, "POST", "/api/v1/ci/release", {
      origin: "",
      headers: { Authorization: `Bearer ${apiKeyRes.raw_key}`, "Idempotency-Key": "ci_rel_v3" },
      body: { app_package: "com.example.jobapp", version_name: "1.1.0", version_code: 3 }
    });
    assert.equal(ciRel3.status, 200);
    const ciRel3Dup = await httpReq(env, "POST", "/api/v1/ci/release", {
      origin: "",
      headers: { Authorization: `Bearer ${apiKeyRes.raw_key}`, "Idempotency-Key": "ci_rel_v3" },
      body: { app_package: "com.example.jobapp", version_name: "1.1.0", version_code: 3 }
    });
    assert.equal(ciRel3Dup.status, 200);
    assert.equal(ciRel3Dup.json.release_id, ciRel3.json.release_id, "CI-01: Duplicate CI release stays idempotent");

    const ciRel3Conflict = await httpReq(env, "POST", "/api/v1/ci/release", {
      origin: "",
      headers: { Authorization: `Bearer ${apiKeyRes.raw_key}`, "Idempotency-Key": "ci_rel_v3" },
      body: { app_package: "com.example.jobapp", version_name: "1.1.9-different", version_code: 3 }
    });
    assert.equal(ciRel3Conflict.status, 409, "CI-02: Conflicting payload for same idempotency key rejected");

    // Complete the OLD patrol job with valid artifact -> CI-03 stays bound to old release, QA-09 artifact isolated, QA-10 zero human inflation!
    const goodArtSha = await sha256Hex("verified-redacted-logcat-bytes");
    const goodComplete = await signedWorkerFetch(env, {
      deviceId: "dev_compat",
      deviceSecret: deviceKeys.dev_compat,
      pathname: "/api/worker/v2/complete",
      bodyObj: {
        job_id: patrolId,
        campaign_id: campId,
        release_id: winnerJob.release_id,
        attempt_no: compatPoll.json.job.attempt_no,
        lease_token: compatPoll.json.job.lease_token,
        observed_package: "com.example.jobapp",
        observed_version_code: compatPoll.json.job.expected_version_code,
        outcome: "passed",
        manifest_sha256: await sha256Hex("verified-manifest-compat"),
        metrics: { ram_pss_mb: 71.5, ram_status: "measured", jank_pct: null, jank_status: "not_measured", crash_count: 0, crash_status: "measured", anr_count: 0, anr_status: "measured" },
        artifacts: [{ kind: "logcat", storage_ref: "r2://qa/verified_log.txt", sha256: goodArtSha, byte_size: 4096, redacted: true }]
      },
      nonce: "nonce_qa09_good_complete_abcdefgh",
      nowMs: nowMs + 8000
    });
    assert.equal(goodComplete.status, 200);
    assert.equal(goodComplete.json.evidence_status, "verified");
    assert.equal(goodComplete.json.release_id, winnerJob.release_id, "CI-03: Old run stays bound to old release_id, never relabeled to v3");

    // QA-09: Tenant B cannot read Tenant A's artifact; Tenant A can; Admin review cannot promote legacy_unverified or overwrite outcome
    const artRow = await db.prepare("SELECT id FROM qa_artifacts WHERE run_id = ? LIMIT 1").bind(goodComplete.json.run_id).first();
    assert.ok(artRow?.id);
    const tenantBArt = await httpReq(env, "GET", `/api/app/artifacts/${artRow.id}`, { cookie: devB.cookie, origin: "" });
    assert.equal(tenantBArt.status, 404, "QA-09: Foreign tenant must be denied artifact access");

    const tenantAArt = await httpReq(env, "GET", `/api/app/artifacts/${artRow.id}`, { cookie: devA.cookie, origin: "" });
    assert.equal(tenantAArt.status, 200);
    assert.equal(tenantAArt.json.evidence.artifact.sha256, goodArtSha);

    const adminEvList = await httpReq(env, "GET", `/api/admin/evidence?campaign_id=${campId}`, { cookie: admin.cookie, origin: "" });
    assert.equal(adminEvList.status, 200);
    assert.ok(adminEvList.json.evidence.length >= 2);

    const overwriteDenied = await httpReq(env, "POST", "/api/admin/evidence", {
      cookie: admin.cookie,
      body: { run_id: goodComplete.json.run_id, outcome: "failed", decision: "reviewed_valid", reason: "Attempt overwrite" }
    });
    assert.equal(overwriteDenied.status, 403);
    assert.equal(overwriteDenied.json.error.code, "EVIDENCE_IMMUTABLE");

    const reviewOk = await httpReq(env, "POST", "/api/admin/evidence", {
      cookie: admin.cookie,
      body: { run_id: goodComplete.json.run_id, decision: "reviewed_valid", reason: "Verified logcat redaction and digest" }
    });
    assert.equal(reviewOk.status, 201);

    // QA-10: Automated QA completion MUST NOT inflate human_summary counts or google_outcome!
    const dashAfterQa = await httpReq(env, "GET", `/api/app/dashboard?campaign_id=${campId}`, { cookie: devA.cookie, origin: "" });
    assert.equal(dashAfterQa.json.qa_summary.passed_runs, 1);
    assert.equal(dashAfterQa.json.human_summary.assigned_count, 0);
    assert.equal(dashAfterQa.json.human_summary.reported_opt_in_count, 0);
    assert.equal(dashAfterQa.json.human_summary.verified_source_count, null);
    assert.equal(dashAfterQa.json.google_outcome.state, "not_reported");

    // JOB-08: Watchdog expiry vs concurrent renew race
    const raceJobId = "job_r2_expiry_race";
    const pastIso = new Date(nowMs - 60000).toISOString();
    const raceLeaseTok = "lease_tok_race_001";
    await db.prepare(`
      INSERT INTO qa_jobs (id, campaign_id, release_id, app_package, operation_type, idempotency_key, status, assigned_device_id, attempt_no, max_attempts, active_lease_hash, leased_until, lease_started_at)
      VALUES (?, ?, ?, 'com.example.jobapp', 'daily_patrol', 'idem_job08_race', 'leased', 'dev_compat', 1, 3, ?, ?, ?)
    `).bind(raceJobId, campId, winnerJob.release_id, await sha256Hex(raceLeaseTok), pastIso, pastIso).run();

    const [wdRes, staleRenew] = await Promise.all([
      runQueueWatchdog(env, { nowMs: nowMs + 10000 }),
      signedWorkerFetch(env, {
        deviceId: "dev_compat",
        deviceSecret: deviceKeys.dev_compat,
        pathname: "/api/worker/v2/renew",
        bodyObj: { job_id: raceJobId, attempt_no: 1, lease_token: raceLeaseTok },
        nonce: "nonce_job08_stale_renew_abcdefgh",
        nowMs: nowMs + 10000
      })
    ]);
    assert.equal(wdRes.requeued_count, 1);
    assert.equal(staleRenew.json.ok, false);
    assert.ok([403, 409].includes(staleRenew.status), `JOB-08: Stale lease renew must be denied (403/409), got ${staleRenew.status}`);
  } finally {
    db.close();
  }
});

// ============================================================================
// SUITE 4: COMPLETE END-TO-END SYNTHETIC PRODUCT SCENARIO (01_PRODUCT_AND_INVARIANTS.md §61-62)
// ============================================================================

test("DM-FULL-SCENARIO (01_PRODUCT_AND_INVARIANTS §61-62): End-to-end journey from empty roster -> verified testers -> Dodo fixture -> setup -> dropout & fresh replacement -> optional QA -> versioned reports -> Google rejection -> linked retest", async () => {
  const db = createMigratedD1();
  const deviceSecret = "dev_secret_e2e_scenario_very_secret_key!";
  let lastOrderMeta = null;

  const env = buildEnv(db, {
    WORKER_DEVICE_KEYS_JSON: JSON.stringify({ dev_e2e_qa_1: deviceSecret }),
    __TEST_FETCH: async (inputUrl, init = {}) => {
      const u = String(inputUrl);
      if (u.startsWith("https://play.google.com/store/apps/details")) {
        return new Response("Not Found", { status: 404 });
      }
      if (u === "https://test.dodopayments.com/checkouts" && init.method === "POST") {
        lastOrderMeta = JSON.parse(init.body).metadata;
        return new Response(
          JSON.stringify({ session_id: "cks_scenario_001", checkout_url: "https://test.checkout.dodopayments.com/cks_scenario_001" }),
          { status: 200 }
        );
      }
      throw new Error(`Unexpected fetch in DM-FULL-SCENARIO: ${u}`);
    }
  });

  try {
    // 1. New developer registers & verifies email; Admin operator bootstrapped
    const dev = await registerVerifyLogin(env, "founder_journey@example.test", "FounderPass!2026", "Indie Founder");
    const admin = await createAdminActor(env, "ops_journey@example.test", "OpsJourneyPass!2026");

    // 2. Empty roster -> /api/public/summary reports purchasable: false for all plans & checkout is blocked (INV-05)
    const pubEmpty = await httpReq(env, "GET", "/api/public/summary", { origin: "" });
    assert.equal(pubEmpty.json.pricing.basic.purchasable, false);
    assert.equal(pubEmpty.json.pricing.standard.purchasable, false);
    assert.equal(pubEmpty.json.pricing.premium.purchasable, false);

    // Create draft targeting ONLY ["US", "GB"] (explicitly proving NO forced "all countries"!)
    const draftRes = await httpReq(env, "POST", "/api/app/campaigns", {
      cookie: dev.cookie,
      headers: { "Idempotency-Key": "journey_draft_1" },
      body: {
        app_package: "com.example.habittrack",
        app_name: "HabitTrack Android",
        version_name: "1.0.0",
        version_code: 10,
        plan_tier: "standard",
        target_countries: ["US", "GB"]
      }
    });
    assert.equal(draftRes.status, 201);
    const campId = draftRes.json.campaign_id;
    const relV1Id = draftRes.json.release_id;

    // Checkout blocked before verified consented human testers exist
    const blockedChk = await httpReq(env, "POST", "/api/app/checkout/dodo", {
      cookie: dev.cookie,
      body: { campaign_id: campId, plan_tier: "standard" }
    });
    assert.equal(blockedChk.status, 409);
    assert.equal(blockedChk.json.error.code, "INSUFFICIENT_VERIFIED_TESTER_CAPACITY");

    // 3. Seed 16 consented synthetic human testers via POST /api/admin/testers in test mode (regions US/GB)
    //    -> basic (12) & standard (15) become purchasable, while premium (25) stays blocked!
    const testerIds = [];
    for (let i = 1; i <= 16; i++) {
      const tRes = await httpReq(env, "POST", "/api/admin/testers", {
        cookie: admin.cookie,
        body: {
          pseudonym_alias: `Human-${String(i).padStart(2, "0")}`,
          consent_state: "consented",
          consent_version: "consent-v12a-r2",
          identity_verified: true,
          identity_fingerprint: `person_unique_${i}`,
          regions: i % 2 === 0 ? ["US", "GB"] : ["US"],
          device_class: "android_phone",
          capacity_limit: 2,
          provenance: "synthetic_local_test"
        }
      });
      assert.equal(tRes.status, 201, `register tester ${i} failed: ${tRes.text}`);
      testerIds.push(tRes.json.tester.id);
    }

    const pubSeeded = await httpReq(env, "GET", "/api/public/summary", { origin: "" });
    assert.equal(pubSeeded.json.pricing.basic.purchasable, true);
    assert.equal(pubSeeded.json.pricing.standard.purchasable, true);
    assert.equal(pubSeeded.json.pricing.premium.purchasable, false, "16 testers cannot unlock 25-tester Premium plan");

    // 4. Dodo sandbox fixture purchase for Standard ($12 / 15 humans / 14d + 2d buffer)
    const chk = await httpReq(env, "POST", "/api/app/checkout/dodo", {
      cookie: dev.cookie,
      headers: { "Idempotency-Key": "journey_checkout_std_1" },
      body: { campaign_id: campId, plan_tier: "standard" }
    });
    assert.equal(chk.status, 201);
    const orderId = chk.json.order_id;
    assert.equal(chk.json.amount_cents, 1200);
    assert.equal(chk.json.plan_snapshot.target_testers, 15);
    assert.equal(chk.json.plan_snapshot.service_days, 14);
    assert.equal(chk.json.plan_snapshot.buffer_days, 2);

    const whPaid = await signWebhookHttp(
      env,
      {
        type: "payment.succeeded",
        data: {
          payment_id: "pay_journey_std_001",
          status: "succeeded",
          total_amount: 1200,
          currency: "USD",
          product_cart: [{ product_id: "pdt_test_standard_r2", quantity: 1 }],
          metadata: lastOrderMeta
        }
      },
      { webhookId: "msg_journey_paid_001" }
    );
    assert.equal(whPaid.status, 200);
    assert.equal(whPaid.json.lifecycle_state, "paid");

    // 5. Setup pending: service clock has NOT started on payment (INV-04)!
    const dashPreSetup = await httpReq(env, "GET", `/api/app/dashboard?campaign_id=${campId}`, { cookie: dev.cookie, origin: "" });
    assert.equal(dashPreSetup.json.campaign_summary.setup_state, "missing");
    assert.equal(dashPreSetup.json.service_clock.started_at, null);
    assert.equal(dashPreSetup.json.campaign_detail.setup_instructions.all_countries_required, false);

    // Preflight HTTP 404 -> reachability: not_publicly_reachable, eligibility: unknown (CAM-06)
    const pref = await httpReq(env, "POST", "/api/app/preflight", {
      cookie: dev.cookie,
      body: { campaign_id: campId, play_optin_url: "https://play.google.com/apps/testing/com.example.habittrack" }
    });
    assert.equal(pref.status, 200);
    assert.equal(pref.json.http_status, 404);
    assert.equal(pref.json.reachability, "not_publicly_reachable");
    assert.equal(pref.json.eligibility, "unknown");

    // Customer submits setup attestation with ["US", "GB"]; operator approves setup; customer launches
    const setupAtt = await httpReq(env, "POST", `/api/app/campaigns/${campId}/setup-attestation`, {
      cookie: dev.cookie,
      body: {
        group_confirmed: true,
        target_countries: ["US", "GB"],
        play_optin_url: "https://play.google.com/apps/testing/com.example.habittrack"
      }
    });
    assert.equal(setupAtt.status, 200);

    const setupReview = await httpReq(env, "POST", "/api/admin/assignments", {
      cookie: admin.cookie,
      body: { action: "review_setup", campaign_id: campId, decision: "ready_for_recruitment", note: "Group and closed track verified", auto_orchestrate: false }
    });
    assert.equal(setupReview.status, 200);

    const launchRes = await httpReq(env, "POST", "/api/app/launch", {
      cookie: dev.cookie,
      body: { campaign_id: campId, group_confirmed: true, countries_confirmed: true }
    });
    assert.equal(launchRes.status, 200);
    assert.equal(launchRes.json.service_window_started, false);

    // 6. Operator assigns 15 region-matched consented testers & explicitly starts the service window on Day 0
    const day0Ms = Date.parse("2026-11-01T10:00:00.000Z");
    const assign15 = await httpReq(env, "POST", "/api/admin/assignments", {
      cookie: admin.cookie,
      body: {
        action: "assign",
        campaign_id: campId,
        tester_ids: testerIds.slice(0, 15)
      }
    });
    assert.equal(assign15.status, 201, `assign15 failed: ${assign15.text}`);
    assert.equal(assign15.json.assignments.length, 15);

    const startWin = await httpReq(env, "POST", "/api/admin/assignments", {
      cookie: admin.cookie,
      body: {
        action: "start_service_window",
        campaign_id: campId,
        recruitment_started_at: new Date(day0Ms).toISOString(),
        nowMs: day0Ms
      }
    });
    assert.equal(startWin.status, 201, `start_service_window failed: ${startWin.text}`);
    assert.ok(startWin.json.service_window.started_at);

    // 7. Record opt-in observations on Day 0 for all 15 testers + real structured feedback on Release v1
    for (let i = 0; i < 15; i++) {
      const asgn = assign15.json.assignments[i];
      const obs = await httpReq(env, "POST", "/api/admin/observations", {
        cookie: admin.cookie,
        headers: { "Idempotency-Key": `journey_optin_${i}` },
        body: {
          campaign_id: campId,
          assignment_id: asgn.id,
          release_id: relV1Id,
          event_type: "opt_in",
          observed_at: new Date(day0Ms + 3600_000).toISOString(),
          source: "tester_self_report",
          notes: "Joined closed test via Play opt-in link"
        }
      });
      assert.equal(obs.status, 201);
    }

    // Real tester feedback on v1 via POST /api/admin/observations (event_type='feedback') -> developer links fix_release_id on v2 (CAM-16)
    const fbHttp = await httpReq(env, "POST", "/api/admin/observations", {
      cookie: admin.cookie,
      body: {
        campaign_id: campId,
        assignment_id: assign15.json.assignments[0].id,
        release_id: relV1Id,
        event_type: "feedback",
        observed_at: new Date(day0Ms + 7200_000).toISOString(),
        source: "tester_self_report",
        feedback: {
          severity: "high",
          task_attempted: "Complete onboarding reminder toggle",
          observed_behavior: "Notification permission sheet stayed blank on dark mode",
          content: "Onboarding reminder toggle shows blank sheet in dark mode on Android 14"
        }
      }
    });
    assert.equal(fbHttp.status, 201, `feedback obs failed: ${fbHttp.text}`);
    const fbRes = fbHttp.json;
    assert.ok(fbRes.feedback?.id);

    // Seed Release v2 & link developer fix via POST /api/app/campaigns/:id/feedback
    const relV2Id = "rel_journey_v2";
    await db.prepare(`
      INSERT INTO app_releases (id, campaign_id, app_package, version_name, version_code, source_origin)
      VALUES (?, ?, 'com.example.habittrack', '1.0.1', 11, 'ci_api')
    `).bind(relV2Id, campId).run();

    const fixRes = await httpReq(env, "POST", `/api/app/campaigns/${campId}/feedback`, {
      cookie: dev.cookie,
      body: {
        feedback_id: fbRes.feedback.id,
        issue_status: "fixed",
        fix_release_id: relV2Id,
        developer_note: "Fixed dark theme contrast in v1.0.1 (build 11)"
      }
    });
    assert.equal(fixRes.status, 200);
    assert.equal(fixRes.json.feedback.fix_release_id, relV2Id);

    // 8. Tester #15 opts out on Day 5 (breaking continuity!) -> replacement Tester #16 starts fresh at Day 0 (CAM-11, CAM-12)
    const day5Ms = day0Ms + 5 * 86400_000;
    const dropoutAsgn = assign15.json.assignments[14];
    const optOut = await httpReq(env, "POST", "/api/admin/observations", {
      cookie: admin.cookie,
      body: {
        campaign_id: campId,
        assignment_id: dropoutAsgn.id,
        release_id: relV1Id,
        event_type: "opt_out",
        observed_at: new Date(day5Ms).toISOString(),
        source: "tester_self_report",
        notes: "Uninstalled app on Day 5"
      }
    });
    assert.equal(optOut.status, 201);

    const withdraw = await httpReq(env, "POST", "/api/admin/assignments", {
      cookie: admin.cookie,
      body: {
        action: "withdraw",
        assignment_id: dropoutAsgn.id,
        reason: "Tester opted out on Day 5"
      }
    });
    assert.equal(withdraw.status, 200, `withdraw failed: ${withdraw.text}`);
    assert.equal(withdraw.json.assignment.state, "withdrawn");

    const assignRepl = await httpReq(env, "POST", "/api/admin/assignments", {
      cookie: admin.cookie,
      body: {
        action: "assign",
        campaign_id: campId,
        tester_ids: [testerIds[15]],
        replaced_assignment_id: dropoutAsgn.id
      }
    });
    assert.equal(assignRepl.status, 201, `assign replacement failed: ${assignRepl.text}`);
    const replAsgn = assignRepl.json.assignments[0];
    assert.equal(replAsgn.replaced_assignment_id, dropoutAsgn.id);

    const replOptIn = await httpReq(env, "POST", "/api/admin/observations", {
      cookie: admin.cookie,
      body: {
        campaign_id: campId,
        assignment_id: replAsgn.id,
        release_id: relV2Id,
        event_type: "opt_in",
        observed_at: new Date(day5Ms + 7200_000).toISOString(),
        source: "tester_self_report",
        notes: "Replacement tester opted in fresh on Day 5"
      }
    });
    assert.equal(replOptIn.status, 201);

    // 9. Optional automated QA run on registered device -> NEVER inflates human counts (QA-10)
    await registerDevice(env, {
      device_id: "dev_e2e_qa_1",
      label: "Pixel-Synth-8",
      secret: deviceSecret,
      owner_approved: 1,
      status: "active"
    });
    const qaJobId = "job_journey_qa_1";
    await db.prepare(`
      INSERT INTO qa_jobs (id, campaign_id, release_id, app_package, operation_type, idempotency_key, status, attempt_no, max_attempts)
      VALUES (?, ?, ?, 'com.example.habittrack', 'release_qa', 'idem_journey_qa_1', 'queued', 0, 3)
    `).bind(qaJobId, campId, relV2Id).run();

    const nowQaMs = Date.now();
    const qaPoll = await signedWorkerFetch(env, {
      deviceId: "dev_e2e_qa_1",
      deviceSecret,
      pathname: "/api/worker/v2/poll",
      bodyObj: { device_id: "dev_e2e_qa_1" },
      nonce: "nonce_journey_qa_poll_abcdefgh",
      nowMs: nowQaMs
    });
    assert.equal(qaPoll.status, 200);
    assert.equal(qaPoll.json.job.job_id, qaJobId);

    const qaDone = await signedWorkerFetch(env, {
      deviceId: "dev_e2e_qa_1",
      deviceSecret,
      pathname: "/api/worker/v2/complete",
      bodyObj: {
        job_id: qaJobId,
        campaign_id: campId,
        release_id: relV2Id,
        attempt_no: 1,
        lease_token: qaPoll.json.job.lease_token,
        observed_package: "com.example.habittrack",
        observed_version_code: 11,
        outcome: "passed",
        manifest_sha256: await sha256Hex("journey-qa-manifest"),
        metrics: { ram_pss_mb: 78.5, ram_status: "measured", jank_pct: null, jank_status: "not_measured", crash_count: 0, crash_status: "measured", anr_count: 0, anr_status: "measured" },
        artifacts: [{ kind: "manifest", storage_ref: "r2://qa/journey_manifest.json", sha256: await sha256Hex("journey-qa-manifest"), byte_size: 512 }]
      },
      nonce: "nonce_journey_qa_done_abcdefgh",
      nowMs: nowQaMs + 3000
    });
    assert.equal(qaDone.status, 200);
    assert.equal(qaDone.json.evidence_status, "verified");

    // 10. Generate immutable Report v1 & v2 -> honest gaps, correct v1->v2 feedback linkage, separate QA & human sections (CAM-15..17)
    const repV1 = await httpReq(env, "POST", `/api/app/campaigns/${campId}/report`, {
      cookie: dev.cookie,
      body: { nowMs: day5Ms + 86400_000 }
    });
    assert.equal(repV1.status, 201);
    assert.equal(repV1.json.report.version, 1);
    assert.equal(repV1.json.report.sections.automated_qa_results.separate_from_human_testing, true);
    assert.equal(repV1.json.report.sections.automated_qa_results.passed_runs, 1);
    assert.equal(repV1.json.report.sections.issues_and_developer_changes.length, 1);
    assert.equal(repV1.json.report.sections.issues_and_developer_changes[0].fix_release_id, relV2Id);
    assert.ok(repV1.json.report.sections.data_gaps.includes("GOOGLE_OUTCOME_NOT_REPORTED"));
    assert.ok(repV1.json.report.sections.testing_engagement.continuity_gaps_count >= 1, "Dropout on Day 5 must surface as continuity gap");

    // Verify replacement tester interval starts fresh on Day 5 (no inherited days from dropped tester!)
    const replRow = repV1.json.report.sections.recruitment;
    assert.equal(replRow.target_count, 15);
    assert.equal(replRow.verified_source_count, null, "Self-reports must NEVER be promoted to verified_source_count");

    const repV2 = await httpReq(env, "POST", `/api/app/campaigns/${campId}/report`, {
      cookie: dev.cookie,
      body: { nowMs: day5Ms + 2 * 86400_000 }
    });
    assert.equal(repV2.status, 201);
    assert.equal(repV2.json.report.version, 2);

    const repList = await httpReq(env, "GET", `/api/app/campaigns/${campId}/report`, { cookie: dev.cookie, origin: "" });
    assert.equal(repList.status, 200);
    assert.equal(repList.json.versions.length, 2, "CAM-17: Report correction must preserve v1 immutably");

    // R2-API-01 & R2-API-02 Check during Attempt 1 delivery: /api/app/dashboard AND /api/v1/ci/status MUST surface
    // Rev 2 tester_assignments, observations, feedback, continuity_status, and accurate synced testers_assigned!
    const dashAttempt1 = await httpReq(env, "GET", `/api/app/dashboard?campaign_id=${campId}&limit=50`, {
      cookie: dev.cookie,
      origin: ""
    });
    assert.equal(dashAttempt1.status, 200);
    assert.equal(dashAttempt1.json.active_campaign.testers_assigned, 15, "R2-API-02: campaigns.testers_assigned must match 15 active assignments after withdrawal + replacement");
    assert.equal(dashAttempt1.json.human_tester_enrollments.length, 16, "R2-API-01: /api/app/dashboard must expose all 16 pseudonymous Rev 2 tester_assignments (15 active + 1 withdrawn)");
    assert.equal(dashAttempt1.json.honest_report.human_testing_summary.assigned_human_testers, 15);
    assert.equal(dashAttempt1.json.honest_report.human_testing_summary.reported_human_testers, 15);
    assert.equal(dashAttempt1.json.honest_report.human_testing_summary.continuity_status, "in_progress");
    assert.ok(dashAttempt1.json.honest_report.human_testing_summary.continuity_gaps_count >= 1);
    assert.equal(dashAttempt1.json.honest_report.human_testing_summary.feedback_items.length, 1);
    assert.equal(dashAttempt1.json.honest_report.human_testing_summary.feedback_items[0].fix_release_id, relV2Id);
    assert.equal(
      dashAttempt1.json.honest_report.missing_prerequisites.some((m) => m.includes("No verified human tester feedback recorded yet")),
      false,
      "R2-API-01: Must not falsely report missing feedback when Rev 2 tester_feedback exists"
    );

    const scenarioKey = await createScopedApiKey(env, dev.user, {
      label: "Scenario CI Read Key",
      scopes: ["ci:read"],
      campaign_id: campId,
      expires_in_days: 7
    });
    assert.equal(scenarioKey.ok, true);
    const ciStatusAttempt1 = await httpReq(env, "GET", `/api/v1/ci/status?campaign_id=${campId}`, {
      origin: "",
      headers: { Authorization: `Bearer ${scenarioKey.raw_key}` }
    });
    assert.equal(ciStatusAttempt1.status, 200);
    assert.equal(ciStatusAttempt1.json.honest_report.human_testing_summary.assigned_human_testers, 15);
    assert.equal(ciStatusAttempt1.json.honest_report.human_testing_summary.feedback_items.length, 1);
    assert.equal(ciStatusAttempt1.json.human_summary.reported_opt_in_count, 15);

    // 11. Customer reports Google Play rejection -> independent outcome + auto-opened support case (CAM-19)
    const gRej = await httpReq(env, "POST", `/api/app/campaigns/${campId}/google-outcome`, {
      cookie: dev.cookie,
      body: {
        state: "reported_rejected",
        source: "customer_reported",
        rejection_reason: "Google Play requested additional testing engagement before production access"
      }
    });
    assert.equal(gRej.status, 201);
    assert.equal(gRej.json.google_outcome.state, "reported_rejected");
    assert.ok(gRej.json.support_case?.id, "CAM-19: Google rejection must auto-open a linked support case");

    // 12. Customer requests retest -> operator approves & schedules linked Retest Attempt 2 (no second payment, attempt 1 evidence intact!) (CAM-20)
    const retestReq = await httpReq(env, "POST", "/api/app/support", {
      cookie: dev.cookie,
      body: {
        action: "request_refund_or_retest",
        case_type: "retest",
        campaign_id: campId,
        order_id: orderId,
        support_case_id: gRej.json.support_case.id,
        reason: "Requesting linked retest attempt after Google Play rejection"
      }
    });
    assert.equal(retestReq.status, 201);
    const retestCaseId = retestReq.json.case.id;

    // Illegal transition: requested -> start without approve & schedule -> 409
    const badRetestStart = await httpReq(env, "POST", "/api/admin/refunds", {
      cookie: admin.cookie,
      body: { case_id: retestCaseId, action: "start" }
    });
    assert.equal(badRetestStart.status, 409);

    const approveRetest = await httpReq(env, "POST", "/api/admin/refunds", {
      cookie: admin.cookie,
      body: { case_id: retestCaseId, action: "approve", decision_note: "Approved retest under Rev 2 policy" }
    });
    assert.equal(approveRetest.status, 200);
    assert.equal(approveRetest.json.case.status, "approved");

    const scheduleRetest = await httpReq(env, "POST", "/api/admin/refunds", {
      cookie: admin.cookie,
      body: { case_id: retestCaseId, action: "schedule", check_capacity: false, decision_note: "Scheduled Attempt 2" }
    });
    assert.equal(scheduleRetest.status, 200);
    assert.equal(scheduleRetest.json.case.status, "scheduled");
    assert.ok(scheduleRetest.json.case.linked_service_window_id);

    // Final scenario invariants check:
    // - 2 service_windows rows (Attempt 1 + Attempt 2 linked to retest_case_id)
    // - Strictly 1 payment_order (zero second charge for retest)
    // - All Attempt 1 QA runs, tester feedback, observations, and report versions preserved!
    const swRows = await db.prepare("SELECT attempt_no, retest_case_id FROM service_windows WHERE campaign_id = ? ORDER BY attempt_no ASC").bind(campId).all();
    assert.equal(swRows.results.length, 2);
    assert.equal(swRows.results[0].attempt_no, 1);
    assert.equal(swRows.results[1].attempt_no, 2);
    assert.equal(swRows.results[1].retest_case_id, retestCaseId);
    assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM payment_orders WHERE campaign_id = ?").bind(campId).first()).c, 1);
    assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM qa_runs WHERE campaign_id = ?").bind(campId).first()).c, 1);
    assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM tester_feedback WHERE campaign_id = ?").bind(campId).first()).c, 1);
    assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM report_versions WHERE campaign_id = ?").bind(campId).first()).c, 2);

    // After scheduling Attempt 2 retest, CI status shows independent Google rejection, Attempt 2 starts clean (0 assignments/gaps),
    // while preserving Attempt 1 honest report feedback & QA evidence!
    const ciStatusPostRetest = await httpReq(env, "GET", `/api/v1/ci/status?campaign_id=${campId}`, {
      origin: "",
      headers: { Authorization: `Bearer ${scenarioKey.raw_key}` }
    });
    assert.equal(ciStatusPostRetest.status, 200);
    assert.equal(ciStatusPostRetest.json.google_outcome.state, "reported_rejected");
    assert.equal(ciStatusPostRetest.json.honest_report.human_testing_summary.assigned_human_testers, 0, "R2-API-05: Attempt 2 must not inherit Attempt 1 assignments");
    assert.equal(ciStatusPostRetest.json.honest_report.human_testing_summary.continuity_gaps_count, 0, "R2-API-05: Attempt 2 must not inherit Attempt 1 gaps");
    assert.equal(ciStatusPostRetest.json.honest_report.human_testing_summary.feedback_items.length, 1);

    // Admin overview surfaces AdminAuditDTO, human_capacity, operator_queues, support_cases, refund_retest_cases
    const adminOv = await httpReq(env, "GET", "/api/admin/overview", { cookie: admin.cookie, origin: "" });
    assert.equal(adminOv.status, 200);
    assert.ok(Array.isArray(adminOv.json.admin_audit) && adminOv.json.admin_audit.length > 0);
    assert.ok(adminOv.json.human_capacity && adminOv.json.operator_queues);
    assert.ok(adminOv.json.support_cases.length >= 1);
    assert.ok(adminOv.json.refund_retest_cases.length >= 1);
  } finally {
    db.close();
  }
});

// ============================================================================
// SUITE 5: R2-API-05 Regression — play_console_export (verified_source)
//          Day-1 in_progress vs Day-14 verified_by_play_export & attempt_no scoping
// ============================================================================

test("DM-R2-API-05: play_console_export verified_source counts verified_human_testers > 0, stays in_progress on Day 1, and reaches verified_by_play_export only after >= service_days", async () => {
  const db = createMigratedD1();
  const env = buildEnv(db);
  await seedConsentedTesters(db, 12, { regions: ["US"], capacityLimit: 2, prefix: "tst_vplay" });

  try {
    const dev = await registerVerifyLogin(env, "vplay_dev@example.test", "VPlayPass!2026", "VPlay Dev");
    const admin = await createAdminActor(env, "vplay_admin@example.test", "VPlayAdmin!2026");

    const draft = await httpReq(env, "POST", "/api/app/campaigns", {
      cookie: dev.cookie,
      body: { app_package: "com.example.vplay", app_name: "VPlay App", plan_tier: "basic", target_countries: ["US"] }
    });
    assert.equal(draft.status, 201);
    const campId = draft.json.campaign_id;

    // Grant waiver + setup + review + assign 12 testers + start 14-day service window on Day 0
    const suWaive = await getAdminStepUpToken(env, admin.cookie, admin.password);
    assert.equal(
      (await httpReq(env, "POST", "/api/admin/campaigns/action", {
        cookie: admin.cookie,
        headers: { "X-Admin-StepUp-Token": suWaive },
        body: { action: "waive_payment", campaign_id: campId, reason: "R2-API-05 verified continuity test" }
      })).status,
      201
    );
    assert.equal(
      (await httpReq(env, "POST", `/api/app/campaigns/${campId}/setup-attestation`, {
        cookie: dev.cookie,
        body: { group_confirmed: true, target_countries: ["US"], play_optin_url: "https://play.google.com/apps/testing/com.example.vplay" }
      })).status,
      200
    );
    assert.equal(
      (await httpReq(env, "POST", "/api/admin/assignments", {
        cookie: admin.cookie,
        body: { action: "review_setup", campaign_id: campId, decision: "ready_for_recruitment", note: "Ready", auto_orchestrate: false }
      })).status,
      200
    );

    const testerIds = Array.from({ length: 12 }, (_, i) => `tst_vplay_${String(i + 1).padStart(3, "0")}`);
    const assignRes = await httpReq(env, "POST", "/api/admin/assignments", {
      cookie: admin.cookie,
      body: { action: "assign", campaign_id: campId, tester_ids: testerIds }
    });
    assert.equal(assignRes.status, 201);
    const assignments = assignRes.json.assignments;

    const day0Ms = Date.parse("2026-11-01T00:00:00.000Z");
    assert.equal(
      (await httpReq(env, "POST", "/api/admin/assignments", {
        cookie: admin.cookie,
        body: { action: "start_service_window", campaign_id: campId, recruitment_started_at: new Date(day0Ms).toISOString(), nowMs: day0Ms }
      })).status,
      201
    );

    // Day 0: Record play_console_export (verification_state='verified_source') opt_in for all 12 testers
    for (const a of assignments) {
      const obs0 = await httpReq(env, "POST", "/api/admin/observations", {
        cookie: admin.cookie,
        body: {
          campaign_id: campId,
          assignment_id: a.id,
          event_type: "opt_in",
          observed_at: new Date(day0Ms).toISOString(),
          source: "play_console_export",
          verification_state: "verified_source",
          evidence_ref: "play_export://day0_optin_csv",
          notes: "Day 0 Play Console export verified opt-in"
        }
      });
      assert.equal(obs0.status, 201);
      assert.equal(obs0.json.event.verification_state, "verified_source");
    }

    // Day 1 check: verified_human_testers MUST be 12 (>0), but continuity_status MUST remain "in_progress" (NOT premature verified_by_play_export!)
    const dashDay1 = await httpReq(env, "GET", `/api/app/dashboard?campaign_id=${campId}&limit=50`, { cookie: dev.cookie, origin: "" });
    assert.equal(dashDay1.status, 200);
    assert.equal(dashDay1.json.honest_report.human_testing_summary.verified_human_testers, 12, "R2-API-05: play_console_export verified_source must count in verified_human_testers");
    assert.equal(dashDay1.json.honest_report.human_testing_summary.continuity_status, "in_progress", "R2-API-05: Day-1 verified opt-in must NOT prematurely report verified_by_play_export");

    // Day 14 check: Record verified Day-14 participation observations spanning >= 14 continuous days
    const day14Ms = day0Ms + 14 * 86400_000;
    for (const a of assignments) {
      const obs14 = await httpReq(env, "POST", "/api/admin/observations", {
        cookie: admin.cookie,
        body: {
          campaign_id: campId,
          assignment_id: a.id,
          event_type: "participation",
          observed_at: new Date(day14Ms).toISOString(),
          source: "play_console_export",
          verification_state: "verified_source",
          evidence_ref: "play_export://day14_optin_csv",
          notes: "Day 14 Play Console export confirmed continuous opt-in"
        }
      });
      assert.equal(obs14.status, 201);
    }

    const dashDay14 = await httpReq(env, "GET", `/api/app/dashboard?campaign_id=${campId}&limit=50`, { cookie: dev.cookie, origin: "" });
    assert.equal(dashDay14.status, 200);
    assert.equal(dashDay14.json.honest_report.human_testing_summary.verified_human_testers, 12);
    assert.equal(dashDay14.json.honest_report.human_testing_summary.continuity_status, "verified_by_play_export", "R2-API-05: After >= service_days continuous verified observations, continuity_status reaches verified_by_play_export");
  } finally {
    db.close();
  }
});
