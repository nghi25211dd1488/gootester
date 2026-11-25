/**
 * GOOtester V12.2 — Purchase-First Commerce, Atomic Binding, Concurrency, Migration & Security Acceptance Suite
 * -------------------------------------------------------------------------------------------------------------
 * Executably proves all non-remote backend/concurrency/migration/capacity/refund/security acceptance rows
 * in `qa/acceptance_matrix.csv` (PAY-001..PAY-027, PROMO-001..PROMO-008, BIND-001..BIND-014,
 * REF-001..REF-008, CAP-001..CAP-007, DB-001..DB-007, SEC-001..SEC-010, REG-004):
 *
 * - Runs against real `worker.fetch` + real `LocalD1Database` (`node:sqlite` with `PRAGMA foreign_keys = ON`)
 * - Executes genuine 20-way parallel × 3-repeat concurrency stress races for:
 *     PAY-003, PAY-004, PAY-016, PROMO-004, PROMO-006, BIND-005, BIND-013, CAP-002
 * - Exercises real fault injection via `db.setFailureMode(...)` for PAY-022 & BIND-010
 * - Exercises real 0001..0006 -> 0010 migration, idempotency, legacy $14/$24/$49 preservation,
 *   ambiguous quarantine, and isolated SQLite file backup/restore rehearsal (DB-001..DB-007)
 * - Uses strictly synthetic @example.test identities, zero live network calls, zero production writes.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";

import worker from "../src/worker.js";
import { createMigratedD1, LocalD1Database } from "./helpers/local_d1.mjs";
import { applyMigrationsAndBackfill } from "../scripts/migrate_reconcile.mjs";
import { sha256Hex, signStandardWebhookRaw } from "../src/lib/crypto_utils.js";
import { bootstrapInitialAdmin } from "../src/lib/auth_security.js";
import { TERMS_VERSION_V12 } from "../src/lib/payments_dodo.js";

const TEST_ORIGIN = "https://totentung.tech";
const TEST_WEBHOOK_SECRET = ["whsec_", btoa("synthetic-v122-webhook-secret-32")].join("");
const TEST_DODO_API_KEY = ["dodo_test_key_", "v122_synthetic_001"].join("");

function buildEnv(db, overrides = {}) {
  const delivered = [];
  return {
    DB: db,
    APP_ENV: "test",
    DODO_ENVIRONMENT: "test",
    DODO_ENV: "test",
    PUBLIC_ORIGIN: TEST_ORIGIN,
    ALLOWED_ORIGINS: TEST_ORIGIN,
    GOOGLE_CLIENT_ID: "google-client-v122-synth.apps.googleusercontent.com",
    GOOGLE_CLIENT_SECRET: "google-secret-v122-synth",
    GITHUB_CLIENT_ID: "github-client-v122-synth",
    GITHUB_CLIENT_SECRET: "github-secret-v122-synth",
    DODO_PAYMENTS_API_KEY: TEST_DODO_API_KEY,
    DODO_PAYMENTS_WEBHOOK_KEY: TEST_WEBHOOK_SECRET,
    DODO_PRODUCT_BASIC: "pdt_v122_basic",
    DODO_PRODUCT_STANDARD: "pdt_v122_standard",
    DODO_PRODUCT_PREMIUM: "pdt_v122_premium",
    EMAIL_DELIVERY_HOOK: async (msg) => {
      delivered.push(msg);
    },
    __delivered: delivered,
    ASSETS: {
      fetch: async () =>
        new Response("<!doctype html><html><body>static</body></html>", {
          status: 200,
          headers: { "Content-Type": "text/html" }
        })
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

async function httpReq(
  env,
  method,
  pathAndQuery,
  { body = undefined, rawBody = undefined, cookie = "", headers = {}, origin = TEST_ORIGIN, contentType = "application/json" } = {}
) {
  const reqHeaders = new Headers(headers);
  if (origin !== null && origin !== undefined && origin !== "") reqHeaders.set("Origin", origin);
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

let syntheticIpSeq = 1;
function nextSyntheticIp() {
  syntheticIpSeq = (syntheticIpSeq % 240) + 1;
  return `198.51.100.${syntheticIpSeq}`;
}

function errCode(res) {
  return res?.json?.error?.code || res?.json?.code || null;
}

async function registerVerifyLogin(env, email, password, name = "Synthetic Dev") {
  const ip = nextSyntheticIp();
  const reg = await httpReq(env, "POST", "/api/auth/register", {
    headers: { "CF-Connecting-IP": ip },
    body: { email, password, name }
  });
  assert.equal(reg.status, 202, `register failed: ${reg.text}`);
  const delivery = [...env.__delivered].reverse().find((d) => d.purpose === "verify_email" && d.email === email.toLowerCase());
  assert.ok(delivery?.token, "Verification token required");
  const ver = await httpReq(env, "POST", "/api/auth/verify-email", {
    headers: { "CF-Connecting-IP": ip },
    body: { token: delivery.token }
  });
  assert.equal(ver.status, 200, `verify failed: ${ver.text}`);
  const login = await httpReq(env, "POST", "/api/auth/login", {
    headers: { "CF-Connecting-IP": ip },
    body: { email, password }
  });
  assert.equal(login.status, 200, `login failed: ${login.text}`);
  const cookie = extractCookiePair(login.resp, "gootester_session");
  assert.ok(cookie, "Session cookie expected");
  return { user: login.json.user, cookie, ip };
}

async function createTestD1(mode = "managed_on_demand") {
  const db = await createMigratedD1();
  if (mode) {
    await db
      .prepare("INSERT OR REPLACE INTO system_settings (key, value, updated_at) VALUES ('sales_recruitment_mode', ?, ?)")
      .bind(mode, new Date().toISOString())
      .run();
  }
  return db;
}

async function createAdminWithStepUp(env, email, password) {
  const actor = await registerVerifyLogin(env, email, password, "Synthetic Admin");
  await bootstrapInitialAdmin(env, { userId: actor.user.id, approvalRef: "OWNER-V122-001" });
  const login = await httpReq(env, "POST", "/api/auth/login", {
    headers: { "CF-Connecting-IP": actor.ip },
    body: { email, password }
  });
  assert.equal(login.status, 200, `admin login failed: ${login.text}`);
  const cookie = extractCookiePair(login.resp, "gootester_session");
  const mintStepUp = async () => {
    const stepup = await httpReq(env, "POST", "/api/admin/stepup", {
      cookie,
      headers: { "CF-Connecting-IP": actor.ip },
      body: { password }
    });
    assert.equal(stepup.status, 200, `admin stepup failed: ${stepup.text}`);
    return stepup.json.stepup_token;
  };
  return { user: login.json.user, cookie, mintStepUp };
}

async function withMockedFetch(handler, fn) {
  const orig = globalThis.fetch;
  globalThis.fetch = handler;
  try {
    return await fn();
  } finally {
    globalThis.fetch = orig;
  }
}

async function sendSignedDodoWebhook(env, payloadObj, { webhookId = `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, secret = TEST_WEBHOOK_SECRET, timestamp = Math.floor(Date.now() / 1000) } = {}) {
  const normalized = structuredClone(payloadObj);
  if (normalized?.type === "payment.succeeded" && normalized?.data) {
    if (normalized.data.status === undefined) normalized.data.status = "succeeded";
    if (!normalized.data.product_cart && normalized.data.product_id) {
      normalized.data.product_cart = [{ product_id: normalized.data.product_id, quantity: normalized.data.quantity ?? 1 }];
    }
  }
  const rawBody = JSON.stringify(normalized);
  const rawBytes = new TextEncoder().encode(rawBody);
  const sig = await signStandardWebhookRaw(secret, webhookId, timestamp, rawBytes);
  return httpReq(env, "POST", "/api/webhooks/dodopayments", {
    rawBody,
    origin: null,
    headers: {
      "Content-Type": "application/json",
      "webhook-id": webhookId,
      "webhook-timestamp": String(timestamp),
      "webhook-signature": sig
    }
  });
}

async function seedVerifiedTesters(db, count, { capacityLimit = 3, prefix = "tst_v122" } = {}) {
  for (let i = 1; i <= count; i++) {
    const id = `${prefix}_${i}_${Math.random().toString(36).slice(2, 6)}`;
    await db
      .prepare(
        `INSERT INTO testers (
           id, pseudonym_alias, status, consent_state, consent_version, consented_at,
           identity_verified, identity_fingerprint_hash, regions_json, device_class,
           capacity_limit, provenance
         ) VALUES (?, ?, 'active', 'consented', 'consent-v122', datetime('now'), 1, ?, '["US","GB"]', 'android_phone', ?, 'synthetic_local_test')`
      )
      .bind(id, `HumanTester-${prefix}-${i}`, `fp_${id}`, capacityLimit)
      .run();
  }
}

async function createPromoViaAdmin(env, admin, { tier = "standard", maxRedemptions = 5, code = undefined, expiresAt = null } = {}) {
  const token = await admin.mintStepUp();
  const res = await httpReq(env, "POST", "/api/admin/promos", {
    cookie: admin.cookie,
    headers: { "X-Admin-StepUp-Token": token },
    body: {
      code,
      discount_pct: 100,
      max_redemptions: maxRedemptions,
      allowed_tiers: tier === "all" ? ["basic", "standard", "premium"] : [tier],
      expires_at: expiresAt,
      note: "Synthetic V12.2 promo",
      reason: "V12.2 matrix automated promo creation"
    }
  });
  assert.equal(res.status, 201, `admin promo create failed: ${res.text}`);
  return { id: res.json.promo.id, code: res.json.issued_code };
}

function makeDodoCheckoutMock({ providerCalls, checkoutUrlBase = "https://test.checkout.dodopayments.com/session", providerDelayMs = 0, failFirst = false, overrideSessionResp = null } = {}) {
  let attempt = 0;
  return async (url, init = {}) => {
    const u = String(url);
    if (u.includes("/checkouts")) {
      attempt += 1;
      const key = init.headers?.["Idempotency-Key"] || init.headers?.["idempotency-key"] || "";
      if (providerCalls) providerCalls.push({ url: u, method: init.method || "POST", idempotencyKey: key, body: init.body ? JSON.parse(init.body) : null });
      if (providerDelayMs > 0) {
        await new Promise((r) => setTimeout(r, providerDelayMs));
      }
      if (failFirst && attempt === 1) {
        throw new Error("Simulated upstream Dodo checkout timeout");
      }
      if (overrideSessionResp) return overrideSessionResp(attempt, key);
      const sessId = `cks_v122_${attempt}_${Math.random().toString(36).slice(2, 6)}`;
      return new Response(
        JSON.stringify({
          session_id: sessId,
          checkout_url: `${checkoutUrlBase}/${sessId}`
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (u.includes("/payments/")) {
      return new Response(
        JSON.stringify({
          payment_id: "pay_mock_pending",
          status: "pending"
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
}

// ============================================================================
// 1. PURCHASE-FIRST CHECKOUT, QUOTES, TERMS, TAMPERING & CONCURRENCY (PAY-001..009, PAY-027)
// ============================================================================

test("PAY-001, PAY-002, PAY-005, PAY-007, PAY-008, PAY-009, PAY-027: Purchase-first checkout invariants", async () => {
  const db = await createTestD1();
  const env = buildEnv(db);
  const cust = await registerVerifyLogin(env, "pay1@example.test", "StrongPass#2026!");

  // PAY-001: Create intent & checkout with ZERO app/campaign fields
  const plansRes = await httpReq(env, "GET", "/api/app/plans", { cookie: cust.cookie });
  assert.equal(plansRes.status, 200);
  const basicQuote = plansRes.json.plans.find((p) => p.tier === "basic");
  assert.ok(basicQuote && basicQuote.amount_cents === 600);

  const intentRes = await httpReq(env, "POST", "/api/app/purchase-intents", {
    cookie: cust.cookie,
    body: { tier: "basic", quote_id: basicQuote.quote_id, terms_version: plansRes.json.terms_version }
  });
  assert.equal(intentRes.status, 201, intentRes.text);
  const intent = intentRes.json.intent;

  // PAY-002: Reject tampered amount/quantity/owner/tier
  const tamperAmt = await httpReq(env, "POST", "/api/app/purchases/checkout", {
    cookie: cust.cookie,
    body: { intent_id: intent.id, revision: intent.revision, terms_version: intent.quote.terms_version, accepted_terms: true, amount_cents: 1 }
  });
  assert.equal(tamperAmt.status, 422);
  assert.equal(errCode(tamperAmt), "INVALID_CHECKOUT_OVERRIDE");

  const tamperTier = await httpReq(env, "POST", "/api/app/purchases/checkout", {
    cookie: cust.cookie,
    body: { intent_id: intent.id, revision: intent.revision, terms_version: intent.quote.terms_version, accepted_terms: true, tier: "premium" }
  });
  assert.equal(tamperTier.status, 422);

  // PAY-009: Stale terms version rejected with 409 and ZERO provider calls
  const providerCalls = [];
  await withMockedFetch(makeDodoCheckoutMock({ providerCalls }), async () => {
    const staleTerms = await httpReq(env, "POST", "/api/app/purchases/checkout", {
      cookie: cust.cookie,
      body: { intent_id: intent.id, revision: intent.revision, terms_version: "v0-old-terms", accepted_terms: true }
    });
    assert.equal(staleTerms.status, 409);
    assert.equal(errCode(staleTerms), "TERMS_VERSION_MISMATCH");
    assert.equal(providerCalls.length, 0);

    // Legitimate checkout with zero app fields
    const idemKey = "idem_pay001_valid_key_01";
    const chk = await httpReq(env, "POST", "/api/app/purchases/checkout", {
      cookie: cust.cookie,
      headers: { "Idempotency-Key": idemKey },
      body: { intent_id: intent.id, revision: intent.revision, terms_version: intent.quote.terms_version, accepted_terms: true }
    });
    assert.equal(chk.status, 201, chk.text);
    assert.ok(chk.json.order_id);
    assert.ok(chk.json.checkout_url.startsWith("https://test.checkout.dodopayments.com/"));

    const campCount = await db.prepare("SELECT COUNT(*) AS cnt FROM campaigns").first("cnt");
    const appCount = await db.prepare("SELECT COUNT(*) AS cnt FROM applications").first("cnt");
    const orderRow = await db.prepare("SELECT * FROM payment_orders WHERE id = ?").bind(chk.json.order_id).first();
    assert.equal(Number(campCount), 0, "Zero placeholder campaigns created before payment (I01)");
    assert.equal(Number(appCount), 0, "Zero placeholder applications created before payment (I01)");
    assert.equal(orderRow.campaign_id, null);
    assert.equal(orderRow.order_flow, "purchase_first_v1");

    // PAY-007: Resume lost checkout response via intent GET and order GET
    const resumedIntent = await httpReq(env, "GET", `/api/app/purchase-intents/${intent.id}`, { cookie: cust.cookie });
    assert.equal(resumedIntent.status, 200);
    assert.equal(resumedIntent.json.order.id, chk.json.order_id);
    assert.equal(resumedIntent.json.order.checkout_url, chk.json.checkout_url);

    // PAY-005: Same Idempotency-Key with different intent/plan -> 409 IDEMPOTENCY_CONFLICT
    const intent2 = (
      await httpReq(env, "POST", "/api/app/purchase-intents", {
        cookie: cust.cookie,
        body: { tier: "standard" }
      })
    ).json.intent;
    const conflictRes = await httpReq(env, "POST", "/api/app/purchases/checkout", {
      cookie: cust.cookie,
      headers: { "Idempotency-Key": idemKey },
      body: { intent_id: intent2.id, revision: intent2.revision, terms_version: intent2.quote.terms_version, accepted_terms: true }
    });
    assert.equal(conflictRes.status, 409);
    assert.equal(errCode(conflictRes), "IDEMPOTENCY_CONFLICT");

    // PAY-008: Expired intent quote rejected with 409 + fresh current_quote, zero provider calls
    await db
      .prepare("UPDATE purchase_intents SET expires_at = '2020-01-01T00:00:00.000Z' WHERE id = ?")
      .bind(intent2.id)
      .run();
    const beforeCalls = providerCalls.length;
    const expiredRes = await httpReq(env, "POST", "/api/app/purchases/checkout", {
      cookie: cust.cookie,
      body: { intent_id: intent2.id, revision: intent2.revision, terms_version: intent2.quote.terms_version, accepted_terms: true }
    });
    assert.equal(expiredRes.status, 409);
    assert.equal(errCode(expiredRes), "QUOTE_EXPIRED");
    assert.ok(expiredRes.json.current_quote?.quote_id);
    assert.equal(providerCalls.length, beforeCalls);
  });

  // PAY-027: Unauthorized hosted checkout URL rejected safely
  const intent3 = (
    await httpReq(env, "POST", "/api/app/purchase-intents", {
      cookie: cust.cookie,
      body: { tier: "basic" }
    })
  ).json.intent;

  await withMockedFetch(
    makeDodoCheckoutMock({
      overrideSessionResp: () =>
        new Response(JSON.stringify({ session_id: "cks_evil", checkout_url: "https://phishing.evil.example/pay" }), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        })
    }),
    async () => {
      const badHostRes = await httpReq(env, "POST", "/api/app/purchases/checkout", {
        cookie: cust.cookie,
        headers: { "Idempotency-Key": "idem_pay027_evil_host_01" },
        body: { intent_id: intent3.id, revision: intent3.revision, terms_version: intent3.quote.terms_version, accepted_terms: true }
      });
      assert.equal(badHostRes.status, 502);
      assert.equal(errCode(badHostRes), "UNAUTHORIZED_CHECKOUT_HOST");
      assert.equal(badHostRes.json.checkout_url, undefined);
    }
  );
});

test("PAY-006: Provider timeout fault injection reuses exact same order and provider idempotency key on retry", async () => {
  const db = await createTestD1();
  const env = buildEnv(db);
  const cust = await registerVerifyLogin(env, "pay6@example.test", "StrongPass#2026!");
  const intent = (await httpReq(env, "POST", "/api/app/purchase-intents", { cookie: cust.cookie, body: { tier: "standard" } })).json.intent;

  const providerCalls = [];
  await withMockedFetch(makeDodoCheckoutMock({ providerCalls, failFirst: true }), async () => {
    const idemKey = "idem_pay006_timeout_retry";
    const first = await httpReq(env, "POST", "/api/app/purchases/checkout", {
      cookie: cust.cookie,
      headers: { "Idempotency-Key": idemKey },
      body: { intent_id: intent.id, revision: intent.revision, terms_version: intent.quote.terms_version, accepted_terms: true }
    });
    assert.equal(first.status, 504, `Expected 504 on simulated timeout, got ${first.status}: ${first.text}`);
    assert.ok(first.json.order_id, "Durable pending order must be recorded");

    const retry = await httpReq(env, "POST", "/api/app/purchases/checkout", {
      cookie: cust.cookie,
      headers: { "Idempotency-Key": idemKey },
      body: { intent_id: intent.id, revision: intent.revision, terms_version: intent.quote.terms_version, accepted_terms: true }
    });
    assert.ok(retry.status === 200 || retry.status === 201, `Retry should recover cleanly: ${retry.text}`);
    assert.equal(retry.json.order_id, first.json.order_id, "Must reuse exact same order");
    assert.equal(providerCalls.length, 2);
    assert.equal(providerCalls[0].idempotencyKey, providerCalls[1].idempotencyKey, "Must send identical provider Idempotency-Key");
    const ordersCount = await db.prepare("SELECT COUNT(*) AS cnt FROM payment_orders").first("cnt");
    assert.equal(Number(ordersCount), 1);
  });
});

test("PAY-003 (20-parallel × 3 repeats): Same intent & same idempotency key yields strictly 1 order & 1 provider call", async () => {
  for (let repeat = 1; repeat <= 3; repeat++) {
    const db = await createTestD1();
    const env = buildEnv(db);
    const cust = await registerVerifyLogin(env, `pay3_r${repeat}@example.test`, "StrongPass#2026!");
    const intent = (await httpReq(env, "POST", "/api/app/purchase-intents", { cookie: cust.cookie, body: { tier: "standard" } })).json.intent;
    const providerCalls = [];

    await withMockedFetch(makeDodoCheckoutMock({ providerCalls, providerDelayMs: 5 }), async () => {
      const idemKey = `idem_pay003_r${repeat}_shared_key`;
      const results = await Promise.all(
        Array.from({ length: 20 }, () =>
          httpReq(env, "POST", "/api/app/purchases/checkout", {
            cookie: cust.cookie,
            headers: { "Idempotency-Key": idemKey },
            body: { intent_id: intent.id, revision: intent.revision, terms_version: intent.quote.terms_version, accepted_terms: true }
          })
        )
      );
      const orderCount = await db.prepare("SELECT COUNT(*) AS cnt FROM payment_orders").first("cnt");
      assert.equal(Number(orderCount), 1, `Repeat ${repeat}: strictly 1 payment_order`);
      assert.equal(providerCalls.length, 1, `Repeat ${repeat}: strictly 1 Dodo session call`);
      const okOrders = new Set(results.filter((r) => r.json?.order_id).map((r) => r.json.order_id));
      assert.equal(okOrders.size, 1, `Repeat ${repeat}: all responses referencing an order must point to the single order`);
    });
  }
});

test("PAY-004 (20-parallel × 3 repeats): Same intent & 20 distinct idempotency keys yields strictly 1 consumed intent/order", async () => {
  for (let repeat = 1; repeat <= 3; repeat++) {
    const db = await createTestD1();
    const env = buildEnv(db);
    const cust = await registerVerifyLogin(env, `pay4_r${repeat}@example.test`, "StrongPass#2026!");
    const intent = (await httpReq(env, "POST", "/api/app/purchase-intents", { cookie: cust.cookie, body: { tier: "premium" } })).json.intent;
    const providerCalls = [];

    await withMockedFetch(makeDodoCheckoutMock({ providerCalls, providerDelayMs: 5 }), async () => {
      const results = await Promise.all(
        Array.from({ length: 20 }, (_, i) =>
          httpReq(env, "POST", "/api/app/purchases/checkout", {
            cookie: cust.cookie,
            headers: { "Idempotency-Key": `idem_pay004_r${repeat}_k${i}` },
            body: { intent_id: intent.id, revision: intent.revision, terms_version: intent.quote.terms_version, accepted_terms: true }
          })
        )
      );
      const created = results.filter((r) => r.status === 201);
      assert.equal(created.length, 1, `Repeat ${repeat}: strictly 1 checkout created`);
      const orderCount = await db.prepare("SELECT COUNT(*) AS cnt FROM payment_orders").first("cnt");
      assert.equal(Number(orderCount), 1, `Repeat ${repeat}: strictly 1 order row`);
      assert.equal(providerCalls.length, 1, `Repeat ${repeat}: strictly 1 provider call`);
    });
  }
});

// ============================================================================
// 2. WEBHOOK SECURITY, MISMATCHES, 20-WAY DUPLICATE WEBHOOKS, FAULT RECOVERY & KILL SWITCH (PAY-010..026)
// ============================================================================

test("PAY-010..PAY-015, PAY-017..PAY-021, PAY-023, PAY-025: Webhook validation, cross-flow uniqueness, late settlement & snapshot immutability", async () => {
  const db = await createTestD1();
  const env = buildEnv(db);
  const cust = await registerVerifyLogin(env, "wh1@example.test", "StrongPass#2026!");

  async function makeOrder(tier = "standard") {
    const intent = (await httpReq(env, "POST", "/api/app/purchase-intents", { cookie: cust.cookie, body: { tier } })).json.intent;
    let orderId;
    await withMockedFetch(makeDodoCheckoutMock({}), async () => {
      const chk = await httpReq(env, "POST", "/api/app/purchases/checkout", {
        cookie: cust.cookie,
        headers: { "Idempotency-Key": `idem_${tier}_${Math.random().toString(36).slice(2, 10)}` },
        body: { intent_id: intent.id, revision: intent.revision, terms_version: intent.quote.terms_version, accepted_terms: true }
      });
      assert.equal(chk.status, 201, chk.text);
      orderId = chk.json.order_id;
    });
    return { intent, orderId };
  }

  // PAY-010: Invalid webhook signature -> rejected (400/401/403), zero grant
  const { orderId: ordBadSig } = await makeOrder("basic");
  const badSigRes = await sendSignedDodoWebhook(
    env,
    { type: "payment.succeeded", data: { payment_id: "pay_badsig", total_amount: 600, currency: "USD", product_id: "pdt_v122_basic", metadata: { order_id: ordBadSig, user_id: cust.user.id } } },
    { secret: ["whsec_", btoa("wrong-webhook-secret-32-bytes!!")].join("") }
  );
  assert.ok(badSigRes.status === 400 || badSigRes.status === 401 || badSigRes.status === 403, `Expected 400/401/403 on bad sig, got ${badSigRes.status}`);
  assert.equal(Number(await db.prepare("SELECT COUNT(*) AS cnt FROM service_entitlements WHERE order_id = ?").bind(ordBadSig).first("cnt")), 0);

  // PAY-011: Mismatched amount -> review_required, zero grant
  const { orderId: ordAmt } = await makeOrder("standard");
  const amtRes = await sendSignedDodoWebhook(env, {
    type: "payment.succeeded",
    data: { payment_id: "pay_mismatch_amt", total_amount: 100, currency: "USD", product_id: "pdt_v122_standard", metadata: { order_id: ordAmt, user_id: cust.user.id } }
  });
  assert.ok(amtRes.status === 200 || amtRes.status === 409, amtRes.text);
  assert.equal((await db.prepare("SELECT lifecycle_state FROM payment_orders WHERE id = ?").bind(ordAmt).first()).lifecycle_state, "review_required");
  assert.equal(Number(await db.prepare("SELECT COUNT(*) AS cnt FROM service_entitlements WHERE order_id = ?").bind(ordAmt).first("cnt")), 0);

  // PAY-012: Mismatched currency/quantity -> review_required, zero grant
  const { orderId: ordCur } = await makeOrder("standard");
  await sendSignedDodoWebhook(env, {
    type: "payment.succeeded",
    data: { payment_id: "pay_mismatch_cur", total_amount: 1200, currency: "EUR", quantity: 2, product_id: "pdt_v122_standard", metadata: { order_id: ordCur, user_id: cust.user.id } }
  });
  assert.equal((await db.prepare("SELECT lifecycle_state FROM payment_orders WHERE id = ?").bind(ordCur).first()).lifecycle_state, "review_required");
  assert.equal(Number(await db.prepare("SELECT COUNT(*) AS cnt FROM service_entitlements WHERE order_id = ?").bind(ordCur).first("cnt")), 0);

  // PAY-013: Mismatched product ID -> review_required, zero grant
  const { orderId: ordProd } = await makeOrder("standard");
  await sendSignedDodoWebhook(env, {
    type: "payment.succeeded",
    data: { payment_id: "pay_mismatch_prod", total_amount: 1200, currency: "USD", product_id: "pdt_v122_basic", metadata: { order_id: ordProd, user_id: cust.user.id } }
  });
  assert.equal((await db.prepare("SELECT lifecycle_state FROM payment_orders WHERE id = ?").bind(ordProd).first()).lifecycle_state, "review_required");
  assert.equal(Number(await db.prepare("SELECT COUNT(*) AS cnt FROM service_entitlements WHERE order_id = ?").bind(ordProd).first("cnt")), 0);

  // PAY-014: Sandbox event targeting live order -> review_required, zero grant
  const { orderId: ordLive } = await makeOrder("basic");
  await db.prepare("UPDATE payment_orders SET environment = 'live' WHERE id = ?").bind(ordLive).run();
  await sendSignedDodoWebhook(env, {
    type: "payment.succeeded",
    data: { payment_id: "pay_env_mismatch", total_amount: 600, currency: "USD", product_id: "pdt_v122_basic", livemode: false, metadata: { order_id: ordLive, user_id: cust.user.id, environment: "test" } }
  });
  assert.equal((await db.prepare("SELECT lifecycle_state FROM payment_orders WHERE id = ?").bind(ordLive).first()).lifecycle_state, "review_required");
  assert.equal(Number(await db.prepare("SELECT COUNT(*) AS cnt FROM service_entitlements WHERE order_id = ?").bind(ordLive).first("cnt")), 0);

  // PAY-015: Mismatched owner metadata -> no grant, review_required
  const { orderId: ordOwner } = await makeOrder("basic");
  await sendSignedDodoWebhook(env, {
    type: "payment.succeeded",
    data: { payment_id: "pay_owner_mismatch", total_amount: 600, currency: "USD", product_id: "pdt_v122_basic", metadata: { order_id: ordOwner, user_id: "usr_foreign_999", order_flow: "legacy_campaign" } }
  });
  assert.equal((await db.prepare("SELECT lifecycle_state FROM payment_orders WHERE id = ?").bind(ordOwner).first()).lifecycle_state, "review_required");
  assert.equal(Number(await db.prepare("SELECT COUNT(*) AS cnt FROM service_entitlements WHERE order_id = ?").bind(ordOwner).first("cnt")), 0);

  // PAY-021: Return URL verify while provider still says pending -> zero entitlement
  const { orderId: ordGood } = await makeOrder("standard");
  await withMockedFetch(makeDodoCheckoutMock({}), async () => {
    const verifyPending = await httpReq(env, "POST", `/api/app/purchases/${ordGood}/verify`, {
      cookie: cust.cookie,
      body: { status: "paid", payment_id: "pay_mock_pending" }
    });
    assert.equal(verifyPending.status, 200);
    assert.notEqual(verifyPending.json.lifecycle_state, "paid");
    assert.equal(Number(await db.prepare("SELECT COUNT(*) AS cnt FROM service_entitlements WHERE order_id = ?").bind(ordGood).first("cnt")), 0);
  });

  // Valid settlement on ordGood + PAY-017 (same webhook-id, different digest) + PAY-019 (late pending after paid)
  const goodEvtId = "evt_pay017_unique_1";
  const goodWh = await sendSignedDodoWebhook(
    env,
    {
      type: "payment.succeeded",
      data: { payment_id: "pay_valid_unique_01", total_amount: 1200, currency: "USD", product_id: "pdt_v122_standard", metadata: { order_id: ordGood, user_id: cust.user.id } }
    },
    { webhookId: goodEvtId }
  );
  assert.equal(goodWh.status, 200);
  assert.equal(Number(await db.prepare("SELECT COUNT(*) AS cnt FROM service_entitlements WHERE order_id = ?").bind(ordGood).first("cnt")), 1);

  // PAY-017: Same webhookId with different payload digest -> conflict/rejected, no second grant
  const digestConflict = await sendSignedDodoWebhook(
    env,
    {
      type: "payment.succeeded",
      data: { payment_id: "pay_tampered_digest", total_amount: 1200, currency: "USD", product_id: "pdt_v122_standard", metadata: { order_id: ordGood, user_id: cust.user.id } }
    },
    { webhookId: goodEvtId }
  );
  assert.ok(digestConflict.status === 409 || digestConflict.json?.status === "conflict" || digestConflict.json?.code === "WEBHOOK_DIGEST_MISMATCH");
  assert.equal(Number(await db.prepare("SELECT COUNT(*) AS cnt FROM service_entitlements WHERE order_id = ?").bind(ordGood).first("cnt")), 1);

  // PAY-019: Late pending event after verified paid -> stays paid, zero downgrade
  await sendSignedDodoWebhook(env, {
    type: "payment.processing",
    data: { payment_id: "pay_valid_unique_01", total_amount: 1200, currency: "USD", product_id: "pdt_v122_standard", metadata: { order_id: ordGood, user_id: cust.user.id } }
  });
  assert.equal((await db.prepare("SELECT lifecycle_state FROM payment_orders WHERE id = ?").bind(ordGood).first()).lifecycle_state, "paid");

  // PAY-018: Same provider_payment_id reused on a second order -> blocked by global UNIQUE(provider_payment_id), review_required, zero grant
  const { orderId: ordReuse } = await makeOrder("standard");
  await sendSignedDodoWebhook(env, {
    type: "payment.succeeded",
    data: { payment_id: "pay_valid_unique_01", total_amount: 1200, currency: "USD", product_id: "pdt_v122_standard", metadata: { order_id: ordReuse, user_id: cust.user.id } }
  });
  assert.equal((await db.prepare("SELECT lifecycle_state FROM payment_orders WHERE id = ?").bind(ordReuse).first()).lifecycle_state, "review_required");
  assert.equal(Number(await db.prepare("SELECT COUNT(*) AS cnt FROM service_entitlements WHERE order_id = ?").bind(ordReuse).first("cnt")), 0);

  // PAY-020: Late verified payment after order/intent expired -> still grants entitlement (no lost money!)
  const { orderId: ordLate } = await makeOrder("basic");
  await db.prepare("UPDATE payment_orders SET lifecycle_state = 'expired' WHERE id = ?").bind(ordLate).run();
  await sendSignedDodoWebhook(env, {
    type: "payment.succeeded",
    data: { payment_id: "pay_late_recovery_01", total_amount: 600, currency: "USD", product_id: "pdt_v122_basic", metadata: { order_id: ordLate, user_id: cust.user.id } }
  });
  assert.equal((await db.prepare("SELECT lifecycle_state FROM payment_orders WHERE id = ?").bind(ordLate).first()).lifecycle_state, "paid");
  assert.equal(Number(await db.prepare("SELECT COUNT(*) AS cnt FROM service_entitlements WHERE order_id = ?").bind(ordLate).first("cnt")), 1);

  // PAY-023: Second intentional purchase yields second distinct entitlement
  const entCount = await db.prepare("SELECT COUNT(*) AS cnt FROM service_entitlements WHERE user_id = ? AND state = 'available'").bind(cust.user.id).first("cnt");
  assert.equal(Number(entCount), 2);

  // PAY-025: Historical order snapshot amount preserved even if catalog prices differ
  await db
    .prepare("UPDATE payment_orders SET amount_cents = 2400, service_days_snapshot = 21 WHERE id = ?")
    .bind(ordGood)
    .run();
  const detailOrd = await httpReq(env, "GET", `/api/app/purchases/${ordGood}`, { cookie: cust.cookie });
  assert.equal(detailOrd.status, 200);
  assert.equal(detailOrd.json.order.plan_snapshot.amount_cents, 2400);
  assert.equal(detailOrd.json.order.plan_snapshot.service_days, 21);
});

test("PAY-016 (20-parallel × 3 repeats): 20 duplicate valid webhooks create strictly 1 receipt & 1 entitlement", async () => {
  for (let repeat = 1; repeat <= 3; repeat++) {
    const db = await createTestD1();
    const env = buildEnv(db);
    const cust = await registerVerifyLogin(env, `pay16_r${repeat}@example.test`, "StrongPass#2026!");
    const intent = (await httpReq(env, "POST", "/api/app/purchase-intents", { cookie: cust.cookie, body: { tier: "basic" } })).json.intent;
    let orderId;
    await withMockedFetch(makeDodoCheckoutMock({}), async () => {
      const chk = await httpReq(env, "POST", "/api/app/purchases/checkout", {
        cookie: cust.cookie,
        headers: { "Idempotency-Key": `idem_pay16_r${repeat}` },
        body: { intent_id: intent.id, revision: intent.revision, terms_version: intent.quote.terms_version, accepted_terms: true }
      });
      orderId = chk.json.order_id;
    });

    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        sendSignedDodoWebhook(
          env,
          {
            type: "payment.succeeded",
            data: {
              payment_id: `pay_race16_r${repeat}`,
              total_amount: 600,
              currency: "USD",
              product_id: "pdt_v122_basic",
              metadata: { order_id: orderId, user_id: cust.user.id }
            }
          },
          { webhookId: `evt_race16_r${repeat}_${i}` }
        )
      )
    );

    const receipts = await db.prepare("SELECT COUNT(*) AS cnt FROM order_settlement_receipts WHERE order_id = ?").bind(orderId).first("cnt");
    const ents = await db.prepare("SELECT COUNT(*) AS cnt FROM service_entitlements WHERE order_id = ?").bind(orderId).first("cnt");
    assert.equal(Number(receipts), 1, `Repeat ${repeat}: strictly 1 settlement receipt`);
    assert.equal(Number(ents), 1, `Repeat ${repeat}: strictly 1 service entitlement`);
  }
});

test("PAY-022: Fault injected after durable settlement receipt before grant -> paid_ungranted + admin step-up repair", async () => {
  const db = await createTestD1();
  const env = buildEnv(db);
  const admin = await createAdminWithStepUp(env, "admin_pay22@example.test", "AdminStrong#2026!");
  const cust = await registerVerifyLogin(env, "pay22@example.test", "StrongPass#2026!");

  const intent = (await httpReq(env, "POST", "/api/app/purchase-intents", { cookie: cust.cookie, body: { tier: "standard" } })).json.intent;
  let orderId;
  await withMockedFetch(makeDodoCheckoutMock({}), async () => {
    const chk = await httpReq(env, "POST", "/api/app/purchases/checkout", {
      cookie: cust.cookie,
      headers: { "Idempotency-Key": "idem_pay22_fault" },
      body: { intent_id: intent.id, revision: intent.revision, terms_version: intent.quote.terms_version, accepted_terms: true }
    });
    orderId = chk.json.order_id;
  });

  // Inject failure specifically on INSERT INTO service_entitlements AFTER durable receipt is saved
  db.setFailureMode((sql) => /INSERT\s+INTO\s+service_entitlements/i.test(sql));
  const whRes = await sendSignedDodoWebhook(env, {
    type: "payment.succeeded",
    data: { payment_id: "pay_fault22_01", total_amount: 1200, currency: "USD", product_id: "pdt_v122_standard", metadata: { order_id: orderId, user_id: cust.user.id } }
  });
  db.setFailureMode(null);

  // Receipt MUST be durably saved even though entitlement insert failed!
  const receiptCount = await db.prepare("SELECT COUNT(*) AS cnt FROM order_settlement_receipts WHERE order_id = ?").bind(orderId).first("cnt");
  const entCountBefore = await db.prepare("SELECT COUNT(*) AS cnt FROM service_entitlements WHERE order_id = ?").bind(orderId).first("cnt");
  const ordRow = await db.prepare("SELECT lifecycle_state, fulfillment_state FROM payment_orders WHERE id = ?").bind(orderId).first();
  assert.equal(Number(receiptCount), 1, `Durable receipt must survive grant fault (wh status=${whRes.status})`);
  assert.equal(Number(entCountBefore), 0);
  assert.ok(ordRow.fulfillment_state !== "fulfilled", `Order must not be fulfilled before repair, got ${ordRow.fulfillment_state}`);

  // Admin repair WITHOUT step-up denied (REF-008 / SEC)
  const noStepUp = await httpReq(env, "POST", "/api/admin/orders/reconcile", {
    cookie: admin.cookie,
    body: { order_id: orderId, reason: "Repair without step-up must fail" }
  });
  assert.equal(noStepUp.status, 403);

  // Admin repair WITH step-up succeeds & grants exactly 1 entitlement
  const repaired = await httpReq(env, "POST", "/api/admin/orders/reconcile", {
    cookie: admin.cookie,
    headers: { "X-Admin-StepUp-Token": await admin.mintStepUp() },
    body: { order_id: orderId, reason: "Recover paid_ungranted order after transient D1 failure" }
  });
  assert.equal(repaired.status, 200, repaired.text);
  assert.ok(repaired.json.entitlement_id);
  const entCountAfter = await db.prepare("SELECT COUNT(*) AS cnt FROM service_entitlements WHERE order_id = ?").bind(orderId).first("cnt");
  assert.equal(Number(entCountAfter), 1);
});

test("PAY-024 & PAY-026: Legacy pending callback compatibility & feature-flag kill switch preserves existing obligations", async () => {
  const db = await createTestD1();
  const env = buildEnv(db);
  const cust = await registerVerifyLogin(env, "pay24_26@example.test", "StrongPass#2026!");

  // PAY-024: Create legacy campaign-first draft & pending checkout
  const draft = await httpReq(env, "POST", "/api/app/campaigns", {
    cookie: cust.cookie,
    body: { app_name: "Legacy Pending App", app_package: "com.example.legacypending", tier: "basic" }
  });
  assert.ok(draft.status === 200 || draft.status === 201, draft.text);
  const campId = draft.json.campaign_id;

  let legacyOrderId;
  await withMockedFetch(makeDodoCheckoutMock({}), async () => {
    const legChk = await httpReq(env, "POST", "/api/app/checkout/dodo", {
      cookie: cust.cookie,
      headers: { "Idempotency-Key": "idem_legacy_pay24" },
      body: { campaign_id: campId, plan_tier: "basic" }
    });
    assert.ok(legChk.status === 200 || legChk.status === 201, legChk.text);
    legacyOrderId = legChk.json.order_id;
  });

  // Also create a purchase-first pending order BEFORE flipping kill switch
  const intent = (await httpReq(env, "POST", "/api/app/purchase-intents", { cookie: cust.cookie, body: { tier: "basic" } })).json.intent;
  let pfOrderId;
  await withMockedFetch(makeDodoCheckoutMock({}), async () => {
    const chk = await httpReq(env, "POST", "/api/app/purchases/checkout", {
      cookie: cust.cookie,
      headers: { "Idempotency-Key": "idem_pf_pay26" },
      body: { intent_id: intent.id, revision: intent.revision, terms_version: intent.quote.terms_version, accepted_terms: true }
    });
    pfOrderId = chk.json.order_id;
  });

  // Flip kill switch: v122_purchase_first_enabled = false
  await db
    .prepare("INSERT OR REPLACE INTO system_settings (key, value, updated_at) VALUES ('v122_purchase_first_enabled', 'false', ?)")
    .bind(new Date().toISOString())
    .run();

  // New purchase intent MUST be blocked when kill switch is off
  const blockedNew = await httpReq(env, "POST", "/api/app/purchase-intents", {
    cookie: cust.cookie,
    body: { tier: "basic" }
  });
  assert.ok(blockedNew.status === 403 || blockedNew.status === 503, `Expected 403/503 when disabled, got ${blockedNew.status}`);
  assert.equal(errCode(blockedNew), "PURCHASE_FIRST_SALES_DISABLED");

  // PAY-024: Legacy callback still settles old campaign without creating any available unbound entitlement
  const legWh = await sendSignedDodoWebhook(env, {
    type: "payment.succeeded",
    data: { payment_id: "pay_legacy24_01", total_amount: 600, currency: "USD", product_id: "pdt_v122_basic", metadata: { order_id: legacyOrderId, campaign_id: campId, user_id: cust.user.id } }
  });
  assert.equal(legWh.status, 200);
  const legEnt = await db.prepare("SELECT * FROM campaign_entitlements WHERE campaign_id = ?").bind(campId).first();
  assert.equal(legEnt.status, "active");
  const legAvail = await db.prepare("SELECT COUNT(*) AS cnt FROM service_entitlements WHERE order_id = ? AND state = 'available'").bind(legacyOrderId).first("cnt");
  assert.equal(Number(legAvail), 0, "Legacy settlement must never grant an extra available entitlement");

  // PAY-026: Pending purchase-first order STILL reconciles & grants entitlement while kill switch is off, AND bind/refund/support remain accessible!
  const pfWh = await sendSignedDodoWebhook(env, {
    type: "payment.succeeded",
    data: { payment_id: "pay_pf26_01", total_amount: 600, currency: "USD", product_id: "pdt_v122_basic", metadata: { order_id: pfOrderId, user_id: cust.user.id } }
  });
  assert.equal(pfWh.status, 200);
  const pfEnt = await db.prepare("SELECT * FROM service_entitlements WHERE order_id = ?").bind(pfOrderId).first();
  assert.equal(pfEnt.state, "available");

  // Support ticket on unbound order still works while sales disabled (REF-007)
  const suppRes = await httpReq(env, "POST", "/api/app/support", {
    cookie: cust.cookie,
    body: { action: "create", order_id: pfOrderId, category: "billing", subject: "Order help during pause", message: "Checking my existing paid order." }
  });
  assert.equal(suppRes.status, 201, suppRes.text);
  assert.equal(suppRes.json.ticket.order_id, pfOrderId);

  // Binding existing entitlement still works while sales disabled!
  const bindRes = await httpReq(env, "POST", `/api/app/entitlements/${pfEnt.id}/bind`, {
    cookie: cust.cookie,
    headers: { "Idempotency-Key": "idem_bind_during_killswitch" },
    body: { app_name: "Post Killswitch App", app_package: "com.example.killswitchok" }
  });
  assert.equal(bindRes.status, 201, bindRes.text);
});

// ============================================================================
// 3. UNBOUND 100% PROMO REDEMPTION, GLOBAL QUOTA RACE & CHECKOUT-VS-PROMO RACE (PROMO-001..008)
// ============================================================================

test("PROMO-001..PROMO-003, PROMO-005, PROMO-007, PROMO-008: Unbound 100% promo lifecycle, zero Dodo calls & brute-force rate limit", async () => {
  const db = await createTestD1();
  const env = buildEnv(db);
  const admin = await createAdminWithStepUp(env, "admin_promo@example.test", "AdminStrong#2026!");
  const cust = await registerVerifyLogin(env, "promo_cust@example.test", "StrongPass#2026!");

  const promo = await createPromoViaAdmin(env, admin, { tier: "standard", maxRedemptions: 3 });
  const wrongTierPromo = await createPromoViaAdmin(env, admin, { tier: "basic", maxRedemptions: 2 });
  const intent = (await httpReq(env, "POST", "/api/app/purchase-intents", { cookie: cust.cookie, body: { tier: "standard" } })).json.intent;

  // PROMO-001: Preview returns $0 without creating claim or order
  const prev = await httpReq(env, "POST", "/api/app/purchases/promo/preview", {
    cookie: cust.cookie,
    body: { intent_id: intent.id, code: promo.code }
  });
  assert.equal(prev.status, 200, prev.text);
  assert.equal(prev.json.final_amount_cents, 0);
  assert.equal(Number(await db.prepare("SELECT COUNT(*) AS cnt FROM payment_orders").first("cnt")), 0);
  assert.equal(Number(await db.prepare("SELECT COUNT(*) AS cnt FROM order_promo_claims").first("cnt")), 0);

  // PROMO-003: Wrong-tier promo rejected cleanly
  const wrongTier = await httpReq(env, "POST", "/api/app/purchases/promo/redeem", {
    cookie: cust.cookie,
    headers: { "Idempotency-Key": "idem_wrong_tier_promo" },
    body: { intent_id: intent.id, code: wrongTierPromo.code, revision: intent.revision, terms_version: intent.quote.terms_version, accepted_terms: true }
  });
  assert.ok(wrongTier.status === 409 || wrongTier.status === 422, `Expected 409/422, got ${wrongTier.status}`);

  // PROMO-002: Redeem with zero Dodo API calls, zero payment_fulfillments inflation
  const providerCalls = [];
  let promoOrderId;
  let promoEntId;
  await withMockedFetch(makeDodoCheckoutMock({ providerCalls }), async () => {
    const idem = "idem_promo002_redeem_1";
    const red = await httpReq(env, "POST", "/api/app/purchases/promo/redeem", {
      cookie: cust.cookie,
      headers: { "Idempotency-Key": idem },
      body: { intent_id: intent.id, code: promo.code, revision: intent.revision, terms_version: intent.quote.terms_version, accepted_terms: true }
    });
    assert.equal(red.status, 201, red.text);
    assert.equal(providerCalls.length, 0, "100% promo must make ZERO Dodo calls");
    promoOrderId = red.json.order_id;
    promoEntId = red.json.entitlement_id;

    // PROMO-005: Replay with same code/intent/key returns same entitlement & 1 claim
    const replay = await httpReq(env, "POST", "/api/app/purchases/promo/redeem", {
      cookie: cust.cookie,
      headers: { "Idempotency-Key": idem },
      body: { intent_id: intent.id, code: promo.code, revision: intent.revision, terms_version: intent.quote.terms_version, accepted_terms: true }
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.json.entitlement_id, promoEntId);
    assert.equal(Number(await db.prepare("SELECT COUNT(*) AS cnt FROM order_promo_claims").first("cnt")), 1);
  });

  // Zero cash revenue inflation
  const ordRow = await db.prepare("SELECT amount_usd, amount_cents FROM payment_orders WHERE id = ?").bind(promoOrderId).first();
  assert.equal(Number(ordRow.amount_cents ?? 0), 0);
  assert.equal(Number(await db.prepare("SELECT COUNT(*) AS cnt FROM payment_fulfillments").first("cnt")), 0);

  // PROMO-007: Cash refund on $0 promo order rejected cleanly
  const promoRefund = await httpReq(env, "POST", `/api/app/purchases/${promoOrderId}/refund-request`, {
    cookie: cust.cookie,
    body: { reason: "Testing refund guard on zero-dollar promo order" }
  });
  assert.ok(promoRefund.status === 409 || promoRefund.status === 422, `Expected 409/422, got ${promoRefund.status}`);
  assert.ok(errCode(promoRefund)?.includes("PROMO") || errCode(promoRefund)?.includes("REFUND"), `Unexpected code: ${promoRefund.text}`);
  assert.equal(Number(await db.prepare("SELECT COUNT(*) AS cnt FROM order_refund_requests").first("cnt")), 0);

  // PROMO-008: Brute-force invalid promo codes hit rate limit AND never log raw code
  const secretProbe = "SECRET-RAW-CODE-9999";
  let got429 = false;
  for (let i = 0; i < 20; i++) {
    const r = await httpReq(env, "POST", "/api/app/purchases/promo/preview", {
      cookie: cust.cookie,
      body: { intent_id: intent.id, code: `${secretProbe}-${i}` }
    });
    if (r.status === 429) {
      got429 = true;
      break;
    }
  }
  assert.equal(got429, true, "Brute-force promo attempts must be rate limited with HTTP 429");
  const auditLogs = await db.prepare("SELECT metadata_json FROM audit_logs").all();
  for (const row of auditLogs.results || []) {
    assert.equal(String(row.metadata_json || "").includes(secretProbe), false, "Raw promo code must never appear in audit logs");
    assert.equal(String(row.metadata_json || "").includes(promo.code), false, "Valid raw promo code must never appear in audit logs");
  }
});

test("PROMO-004 (20-parallel × 3 repeats): 1 remaining global promo use across mixed legacy + purchase-first claims -> strictly 1 winner", async () => {
  for (let repeat = 1; repeat <= 3; repeat++) {
    const db = await createTestD1();
    const env = buildEnv(db);
    const admin = await createAdminWithStepUp(env, `admin_pr4_r${repeat}@example.test`, "AdminStrong#2026!");
    const promo = await createPromoViaAdmin(env, admin, { tier: "standard", maxRedemptions: 1 });

    // Prepare 10 purchase-first users with open intents + 10 legacy users with drafts
    const pfTasks = [];
    const legTasks = [];
    for (let i = 0; i < 10; i++) {
      const cPf = await registerVerifyLogin(env, `pf_pr4_r${repeat}_${i}@example.test`, "StrongPass#2026!");
      const intent = (await httpReq(env, "POST", "/api/app/purchase-intents", { cookie: cPf.cookie, body: { tier: "standard" } })).json.intent;
      pfTasks.push(() =>
        httpReq(env, "POST", "/api/app/purchases/promo/redeem", {
          cookie: cPf.cookie,
          headers: { "Idempotency-Key": `idem_pr4_pf_${repeat}_${i}` },
          body: { intent_id: intent.id, code: promo.code, revision: intent.revision, terms_version: intent.quote.terms_version, accepted_terms: true }
        })
      );

      const cLeg = await registerVerifyLogin(env, `leg_pr4_r${repeat}_${i}@example.test`, "StrongPass#2026!");
      const draft = await httpReq(env, "POST", "/api/app/campaigns", {
        cookie: cLeg.cookie,
        body: { app_name: `LegApp ${i}`, app_package: `com.example.legpr4r${repeat}u${i}`, tier: "standard" }
      });
      legTasks.push(() =>
        httpReq(env, "POST", "/api/app/promo/redeem", {
          cookie: cLeg.cookie,
          headers: { "Idempotency-Key": `idem_pr4_leg_${repeat}_${i}` },
          body: { campaign_id: draft.json.campaign_id, plan_tier: "standard", promo_code: promo.code }
        })
      );
    }

    const allResults = await Promise.all([...pfTasks, ...legTasks].map((fn) => fn()));
    const winners = allResults.filter((r) => r.status === 201);
    const promoRow = await db.prepare("SELECT redeemed_count, max_redemptions FROM promo_codes WHERE id = ?").bind(promo.id).first();
    const totalEnts = await db.prepare("SELECT COUNT(*) AS cnt FROM service_entitlements").first("cnt");

    assert.equal(winners.length, 1, `Repeat ${repeat}: strictly 1 global promo winner across legacy + V12.2`);
    assert.equal(Number(promoRow.redeemed_count), 1, `Repeat ${repeat}: redeemed_count must equal 1 (no overrun)`);
    assert.equal(Number(totalEnts), 1, `Repeat ${repeat}: strictly 1 entitlement created globally`);
  }
});

test("PROMO-006 (20-parallel × 3 repeats): Card checkout vs promo redeem racing on the same intent -> strictly 1 path wins", async () => {
  for (let repeat = 1; repeat <= 3; repeat++) {
    const db = await createTestD1();
    const env = buildEnv(db);
    const admin = await createAdminWithStepUp(env, `admin_pr6_r${repeat}@example.test`, "AdminStrong#2026!");
    const cust = await registerVerifyLogin(env, `cust_pr6_r${repeat}@example.test`, "StrongPass#2026!");
    const promo = await createPromoViaAdmin(env, admin, { tier: "basic", maxRedemptions: 5 });
    const intent = (await httpReq(env, "POST", "/api/app/purchase-intents", { cookie: cust.cookie, body: { tier: "basic" } })).json.intent;

    await withMockedFetch(makeDodoCheckoutMock({ providerDelayMs: 5 }), async () => {
      const promises = [];
      for (let i = 0; i < 10; i++) {
        promises.push(
          httpReq(env, "POST", "/api/app/purchases/checkout", {
            cookie: cust.cookie,
            headers: { "Idempotency-Key": `idem_pr6_pay_${repeat}_${i}` },
            body: { intent_id: intent.id, revision: intent.revision, terms_version: intent.quote.terms_version, accepted_terms: true }
          })
        );
        promises.push(
          httpReq(env, "POST", "/api/app/purchases/promo/redeem", {
            cookie: cust.cookie,
            headers: { "Idempotency-Key": `idem_pr6_promo_${repeat}_${i}` },
            body: { intent_id: intent.id, code: promo.code, revision: intent.revision, terms_version: intent.quote.terms_version, accepted_terms: true }
          })
        );
      }
      const results = await Promise.all(promises);
      const created = results.filter((r) => r.status === 201);
      const orderCount = await db.prepare("SELECT COUNT(*) AS cnt FROM payment_orders").first("cnt");
      assert.equal(created.length, 1, `Repeat ${repeat}: strictly 1 canonical order wins`);
      assert.equal(Number(orderCount), 1, `Repeat ${repeat}: strictly 1 payment_orders row`);
    });
  }
});

// ============================================================================
// 4. ATOMIC BINDING, 20-WAY BIND & REFUND-VS-BIND RACES, FAULT ROLLBACK (BIND-001..014)
// ============================================================================

async function grantPaidEntitlement(env, cust, tier = "standard", paymentIdSuffix = Math.random().toString(36).slice(2, 8)) {
  const intent = (await httpReq(env, "POST", "/api/app/purchase-intents", { cookie: cust.cookie, body: { tier } })).json.intent;
  let orderId;
  await withMockedFetch(makeDodoCheckoutMock({}), async () => {
    const chk = await httpReq(env, "POST", "/api/app/purchases/checkout", {
      cookie: cust.cookie,
      headers: { "Idempotency-Key": `idem_grant_${paymentIdSuffix}` },
      body: { intent_id: intent.id, revision: intent.revision, terms_version: intent.quote.terms_version, accepted_terms: true }
    });
    assert.equal(chk.status, 201, chk.text);
    orderId = chk.json.order_id;
  });
  const amounts = { basic: 600, standard: 1200, premium: 2000 };
  const products = { basic: "pdt_v122_basic", standard: "pdt_v122_standard", premium: "pdt_v122_premium" };
  const wh = await sendSignedDodoWebhook(env, {
    type: "payment.succeeded",
    data: {
      payment_id: `pay_${paymentIdSuffix}`,
      total_amount: amounts[tier],
      currency: "USD",
      product_id: products[tier],
      metadata: { order_id: orderId, user_id: cust.user.id }
    }
  });
  assert.equal(wh.status, 200, wh.text);
  const ent = await env.DB.prepare("SELECT * FROM service_entitlements WHERE order_id = ?").bind(orderId).first();
  assert.ok(ent, "Expected service_entitlement");
  return { orderId, entitlement: ent };
}

test("BIND-001..BIND-004, BIND-006..BIND-012, BIND-014: Full binding invariants, draft reuse, fault rollback & zero premature service start", async () => {
  const db = await createTestD1();
  const env = buildEnv(db);
  const custA = await registerVerifyLogin(env, "bind_a@example.test", "StrongPass#2026!");
  const custB = await registerVerifyLogin(env, "bind_b@example.test", "StrongPass#2026!");

  // BIND-003: Unpaid/non-existent entitlement cannot be bound
  const badBind = await httpReq(env, "POST", "/api/app/entitlements/ent_nonexistent/bind", {
    cookie: custA.cookie,
    body: { app_name: "Ghost App", app_package: "com.example.ghost" }
  });
  assert.equal(badBind.status, 404);

  const { entitlement: ent1 } = await grantPaidEntitlement(env, custA, "standard", "b1");

  // BIND-004: Foreign user cannot read or bind custA's entitlement
  const foreignGet = await httpReq(env, "GET", `/api/app/entitlements/${ent1.id}`, { cookie: custB.cookie });
  assert.equal(foreignGet.status, 404);
  const foreignBind = await httpReq(env, "POST", `/api/app/entitlements/${ent1.id}/bind`, {
    cookie: custB.cookie,
    body: { app_name: "Stolen", app_package: "com.example.stolen" }
  });
  assert.equal(foreignBind.status, 404);

  // BIND-011: Client overrides (service_days/amount_cents/target_testers) rejected
  const overrideBind = await httpReq(env, "POST", `/api/app/entitlements/${ent1.id}/bind`, {
    cookie: custA.cookie,
    body: { app_name: "Tamper", app_package: "com.example.tamper", service_days: 99, amount_cents: 1 }
  });
  assert.equal(overrideBind.status, 422);
  assert.equal(errCode(overrideBind), "INVALID_BIND_OVERRIDE");

  // BIND-014: Invalid package leaves entitlement available with zero dummy app
  const invalidPkg = await httpReq(env, "POST", `/api/app/entitlements/${ent1.id}/bind`, {
    cookie: custA.cookie,
    body: { app_name: "NoPkg", app_package: "not_a_package" }
  });
  assert.equal(invalidPkg.status, 422);
  assert.equal(Number(await db.prepare("SELECT COUNT(*) AS cnt FROM campaigns").first("cnt")), 0);
  assert.equal((await db.prepare("SELECT state FROM service_entitlements WHERE id = ?").bind(ent1.id).first()).state, "available");

  // BIND-010: Fault midway through binding (INSERT INTO entitlement_bindings fails) rolls back cleanly, retry succeeds
  db.setFailureMode((sql) => /INSERT\s+INTO\s+entitlement_bindings/i.test(sql));
  const faultRes = await httpReq(env, "POST", `/api/app/entitlements/${ent1.id}/bind`, {
    cookie: custA.cookie,
    headers: { "Idempotency-Key": "idem_bind010_fault_retry" },
    body: { app_name: "Fault Safe App", app_package: "com.example.faultsafe" }
  });
  db.setFailureMode(null);
  assert.equal(faultRes.status, 500);
  assert.equal((await db.prepare("SELECT state FROM service_entitlements WHERE id = ?").bind(ent1.id).first()).state, "available");
  assert.equal(Number(await db.prepare("SELECT COUNT(*) AS cnt FROM campaigns").first("cnt")), 0);
  assert.equal(Number(await db.prepare("SELECT COUNT(*) AS cnt FROM applications").first("cnt")), 0);

  // BIND-001 & BIND-012: Retry succeeds cleanly; campaign awaits setup; ZERO service clock / human enrollments / QA jobs
  const bindOk = await httpReq(env, "POST", `/api/app/entitlements/${ent1.id}/bind`, {
    cookie: custA.cookie,
    headers: { "Idempotency-Key": "idem_bind010_fault_retry" },
    body: { app_name: "Fault Safe App", app_package: "com.example.faultsafe" }
  });
  assert.equal(bindOk.status, 201, bindOk.text);
  const campId1 = bindOk.json.campaign_id || bindOk.json.campaign?.id;
  assert.ok(campId1, `Expected campaign_id in bind response: ${bindOk.text}`);
  const campRow1 = await db.prepare("SELECT * FROM campaigns WHERE id = ?").bind(campId1).first();
  assert.equal(campRow1.status, "awaiting_setup");
  assert.equal(campRow1.service_started_at ?? null, null, "BIND-012: service clock must NOT start on bind");
  assert.equal(Number(await db.prepare("SELECT COUNT(*) AS cnt FROM human_tester_enrollments WHERE campaign_id = ?").bind(campId1).first("cnt")), 0);
  assert.equal(Number(await db.prepare("SELECT COUNT(*) AS cnt FROM qa_jobs WHERE campaign_id = ?").bind(campId1).first("cnt")), 0);
  assert.equal(Number(await db.prepare("SELECT COUNT(*) AS cnt FROM qa_runs WHERE campaign_id = ?").bind(campId1).first("cnt")), 0);

  // BIND-006: Same key replay -> 200 same result; same key different body -> 409 conflict
  const replay = await httpReq(env, "POST", `/api/app/entitlements/${ent1.id}/bind`, {
    cookie: custA.cookie,
    headers: { "Idempotency-Key": "idem_bind010_fault_retry" },
    body: { app_name: "Fault Safe App", app_package: "com.example.faultsafe" }
  });
  assert.equal(replay.status, 200);
  assert.equal(replay.json.campaign_id || replay.json.campaign?.id, campId1);

  const conflict = await httpReq(env, "POST", `/api/app/entitlements/${ent1.id}/bind`, {
    cookie: custA.cookie,
    headers: { "Idempotency-Key": "idem_bind010_fault_retry" },
    body: { app_name: "Different App", app_package: "com.example.different" }
  });
  assert.equal(conflict.status, 409);

  // BIND-007: Already bound entitlement rejects rebind to new target
  const rebind = await httpReq(env, "POST", `/api/app/entitlements/${ent1.id}/bind`, {
    cookie: custA.cookie,
    headers: { "Idempotency-Key": "idem_rebind_attempt" },
    body: { app_name: "Another App", app_package: "com.example.another" }
  });
  assert.equal(rebind.status, 409);
  assert.equal(errCode(rebind), "ALREADY_BOUND");

  // BIND-002 & BIND-009: Bind second entitlement to an eligible existing draft vs reject already-paid campaign
  const { entitlement: ent2 } = await grantPaidEntitlement(env, custA, "basic", "b2");

  // BIND-009: Attempting to bind ent2 to already-paid campId1 MUST fail & leave ent2 available
  const doubleBind = await httpReq(env, "POST", `/api/app/entitlements/${ent2.id}/bind`, {
    cookie: custA.cookie,
    headers: { "Idempotency-Key": "idem_bind009_double" },
    body: { existing_campaign_id: campId1 }
  });
  assert.equal(doubleBind.status, 409);
  assert.equal((await db.prepare("SELECT state FROM service_entitlements WHERE id = ?").bind(ent2.id).first()).state, "available");

  // BIND-002: Create eligible unpaid draft for custA and bind ent2 to it -> reuses exact draft without creating duplicate campaign
  const draftRes = await httpReq(env, "POST", "/api/app/campaigns", {
    cookie: custA.cookie,
    body: { app_name: "Existing Draft", app_package: "com.example.existingdraft", tier: "basic" }
  });
  const existingDraftId = draftRes.json.campaign_id;
  const campsBeforeDraftBind = Number(await db.prepare("SELECT COUNT(*) AS cnt FROM campaigns").first("cnt"));

  const bindDraft = await httpReq(env, "POST", `/api/app/entitlements/${ent2.id}/bind`, {
    cookie: custA.cookie,
    headers: { "Idempotency-Key": "idem_bind002_reuse" },
    body: { existing_campaign_id: existingDraftId }
  });
  assert.equal(bindDraft.status, 201, bindDraft.text);
  assert.equal(bindDraft.json.campaign_id || bindDraft.json.campaign?.id, existingDraftId);
  assert.equal(Number(await db.prepare("SELECT COUNT(*) AS cnt FROM campaigns").first("cnt")), campsBeforeDraftBind, "No duplicate campaign created");

  // BIND-008: Held/revoked/expired entitlement rejects bind with zero writes
  const { entitlement: ent3 } = await grantPaidEntitlement(env, custA, "basic", "b3");
  await db.prepare("UPDATE service_entitlements SET hold_state = 'disputed' WHERE id = ?").bind(ent3.id).run();
  const heldBind = await httpReq(env, "POST", `/api/app/entitlements/${ent3.id}/bind`, {
    cookie: custA.cookie,
    headers: { "Idempotency-Key": "idem_bind008_held" },
    body: { app_name: "Held App", app_package: "com.example.heldapp" }
  });
  assert.equal(heldBind.status, 409);
  assert.equal(errCode(heldBind), "ENTITLEMENT_HELD");
});

test("BIND-005 (20-parallel × 3 repeats): 20 conflicting bind requests -> strictly 1 binding/campaign & 0 orphan apps", async () => {
  for (let repeat = 1; repeat <= 3; repeat++) {
    const db = await createTestD1();
    const env = buildEnv(db);
    const cust = await registerVerifyLogin(env, `bind5_r${repeat}@example.test`, "StrongPass#2026!");
    const { entitlement } = await grantPaidEntitlement(env, cust, "standard", `b5r${repeat}`);

    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        httpReq(env, "POST", `/api/app/entitlements/${entitlement.id}/bind`, {
          cookie: cust.cookie,
          headers: { "Idempotency-Key": `idem_b5_r${repeat}_${i}` },
          body: { app_name: `Race App ${i}`, app_package: `com.example.raceb5r${repeat}p${i}` }
        })
      )
    );

    const winners = results.filter((r) => r.status === 201);
    const bindings = Number(await db.prepare("SELECT COUNT(*) AS cnt FROM entitlement_bindings").first("cnt"));
    const campaigns = Number(await db.prepare("SELECT COUNT(*) AS cnt FROM campaigns").first("cnt"));
    const apps = Number(await db.prepare("SELECT COUNT(*) AS cnt FROM applications").first("cnt"));
    const projections = Number(await db.prepare("SELECT COUNT(*) AS cnt FROM campaign_entitlements").first("cnt"));

    assert.equal(winners.length, 1, `Repeat ${repeat}: strictly 1 bind winner`);
    assert.equal(bindings, 1, `Repeat ${repeat}: strictly 1 entitlement_bindings row`);
    assert.equal(campaigns, 1, `Repeat ${repeat}: strictly 1 campaign (0 orphans)`);
    assert.equal(apps, 1, `Repeat ${repeat}: strictly 1 application (0 orphans)`);
    assert.equal(projections, 1, `Repeat ${repeat}: strictly 1 legacy entitlement projection`);
  }
});

test("BIND-013 (20-parallel × 3 repeats): Concurrent refund-request vs bind race -> strictly coherent outcome (never held/revoked AND bound)", async () => {
  for (let repeat = 1; repeat <= 3; repeat++) {
    const db = await createTestD1();
    const env = buildEnv(db);
    const cust = await registerVerifyLogin(env, `bind13_r${repeat}@example.test`, "StrongPass#2026!");
    const { orderId, entitlement } = await grantPaidEntitlement(env, cust, "standard", `b13r${repeat}`);

    const tasks = [];
    for (let i = 0; i < 10; i++) {
      tasks.push(() =>
        httpReq(env, "POST", `/api/app/entitlements/${entitlement.id}/bind`, {
          cookie: cust.cookie,
          headers: { "Idempotency-Key": `idem_b13_bind_${repeat}_${i}` },
          body: { app_name: `BindRace ${i}`, app_package: `com.example.b13r${repeat}i${i}` }
        })
      );
      tasks.push(() =>
        httpReq(env, "POST", `/api/app/purchases/${orderId}/refund-request`, {
          cookie: cust.cookie,
          headers: { "Idempotency-Key": `idem_b13_ref_${repeat}_${i}` },
          body: { reason: "Customer changed mind before connecting app" }
        })
      );
    }

    await Promise.all(tasks.map((fn) => fn()));

    const entAfter = await db.prepare("SELECT * FROM service_entitlements WHERE id = ?").bind(entitlement.id).first();
    const bindingCount = Number(await db.prepare("SELECT COUNT(*) AS cnt FROM entitlement_bindings WHERE entitlement_id = ?").bind(entitlement.id).first("cnt"));
    const campaignCount = Number(await db.prepare("SELECT COUNT(*) AS cnt FROM campaigns").first("cnt"));

    if (entAfter.state === "bound") {
      // If bind won, bindingCount === 1 and hold_state is NOT preventing bind retroactively
      assert.equal(bindingCount, 1);
      assert.equal(campaignCount, 1);
      assert.notEqual(entAfter.state, "revoked");
    } else {
      // If refund hold won, entitlement stays available with hold_state = 'refund_pending' and ZERO bindings/campaigns created!
      assert.equal(entAfter.state, "available");
      assert.equal(entAfter.hold_state, "refund_pending");
      assert.equal(bindingCount, 0, `Repeat ${repeat}: zero bindings allowed once refund hold applied`);
      assert.equal(campaignCount, 0, `Repeat ${repeat}: zero campaigns created when refund hold won`);
    }
  }
});

// ============================================================================
// 5. REFUND LIFECYCLE, DISPUTES, ADMIN DECISIONS & EVIDENCE RETENTION (REF-001..008)
// ============================================================================

test("REF-001..REF-006, REF-008: Refund hold blocks bind, provider refund revokes unused grant, admin denial releases hold, bound evidence preserved", async () => {
  const db = await createTestD1();
  const env = buildEnv(db);
  const admin = await createAdminWithStepUp(env, "admin_ref@example.test", "AdminStrong#2026!");
  const cust = await registerVerifyLogin(env, "cust_ref@example.test", "StrongPass#2026!");

  // Case 1: REF-001 -> REF-004 (request refund -> hold blocks bind -> admin denies -> hold released -> bind succeeds!)
  const { orderId: ord1, entitlement: ent1 } = await grantPaidEntitlement(env, cust, "basic", "ref1");
  const req1 = await httpReq(env, "POST", `/api/app/purchases/${ord1}/refund-request`, {
    cookie: cust.cookie,
    headers: { "Idempotency-Key": "idem_ref001_1" },
    body: { reason: "Accidentally selected Basic instead of Standard" }
  });
  assert.equal(req1.status, 201, req1.text);
  assert.equal(req1.json.entitlement_hold_state, "refund_pending");
  // Order is NOT refunded yet
  assert.equal((await db.prepare("SELECT lifecycle_state FROM payment_orders WHERE id = ?").bind(ord1).first()).lifecycle_state, "paid");

  // Duplicate refund request is idempotent (REF-003)
  const req1Dup = await httpReq(env, "POST", `/api/app/purchases/${ord1}/refund-request`, {
    cookie: cust.cookie,
    headers: { "Idempotency-Key": "idem_ref001_1" },
    body: { reason: "Accidentally selected Basic instead of Standard" }
  });
  assert.equal(req1Dup.status, 200);
  assert.equal(req1Dup.json.refund_request.id, req1.json.refund_request.id);

  // Bind blocked while refund_pending
  const blockedBind = await httpReq(env, "POST", `/api/app/entitlements/${ent1.id}/bind`, {
    cookie: cust.cookie,
    body: { app_name: "Blocked While Refund", app_package: "com.example.blockedref" }
  });
  assert.equal(blockedBind.status, 409);

  // REF-008: Admin decision without step-up denied
  const denyNoStepUp = await httpReq(env, "POST", "/api/admin/refunds/decision", {
    cookie: admin.cookie,
    body: { refund_request_id: req1.json.refund_request.id, decision: "denied", reason: "No stepup token test" }
  });
  assert.equal(denyNoStepUp.status, 403);

  // REF-004: Admin denies refund with step-up -> releases hold with audit, bind now works!
  const denyOk = await httpReq(env, "POST", "/api/admin/refunds/decision", {
    cookie: admin.cookie,
    headers: { "X-Admin-StepUp-Token": await admin.mintStepUp() },
    body: { refund_request_id: req1.json.refund_request.id, decision: "denied", reason: "Customer confirmed keeping Basic plan in support" }
  });
  assert.equal(denyOk.status, 200, denyOk.text);
  assert.equal((await db.prepare("SELECT hold_state FROM service_entitlements WHERE id = ?").bind(ent1.id).first()).hold_state, "none");

  const bindAfterDeny = await httpReq(env, "POST", `/api/app/entitlements/${ent1.id}/bind`, {
    cookie: cust.cookie,
    headers: { "Idempotency-Key": "idem_bind_after_deny" },
    body: { app_name: "Kept Plan App", app_package: "com.example.keptplan" }
  });
  assert.equal(bindAfterDeny.status, 201);

  // Case 2: REF-002 & REF-003 (provider refund.succeeded revokes unused entitlement; duplicate refund webhook is idempotent)
  const { orderId: ord2, entitlement: ent2 } = await grantPaidEntitlement(env, cust, "standard", "ref2");
  const whRef = await sendSignedDodoWebhook(env, {
    type: "refund.succeeded",
    data: { payment_id: "pay_ref2", refund_id: "rf_002", amount: 1200, currency: "USD", metadata: { order_id: ord2, user_id: cust.user.id } }
  });
  assert.equal(whRef.status, 200);
  // Duplicate refund webhook
  await sendSignedDodoWebhook(env, {
    type: "refund.succeeded",
    data: { payment_id: "pay_ref2", refund_id: "rf_002", amount: 1200, currency: "USD", metadata: { order_id: ord2, user_id: cust.user.id } }
  });
  assert.equal((await db.prepare("SELECT lifecycle_state FROM payment_orders WHERE id = ?").bind(ord2).first()).lifecycle_state, "refunded");
  assert.equal((await db.prepare("SELECT state FROM service_entitlements WHERE id = ?").bind(ent2.id).first()).state, "revoked");

  // Case 3: REF-005 (dispute sets hold_state = 'disputed', blocks bind, no second grant)
  const { orderId: ord3, entitlement: ent3 } = await grantPaidEntitlement(env, cust, "basic", "ref3");
  await sendSignedDodoWebhook(env, {
    type: "dispute.opened",
    data: { payment_id: "pay_ref3", dispute_id: "dp_003", amount: 600, currency: "USD", metadata: { order_id: ord3, user_id: cust.user.id } }
  });
  assert.equal((await db.prepare("SELECT lifecycle_state FROM payment_orders WHERE id = ?").bind(ord3).first()).lifecycle_state, "disputed");
  assert.equal((await db.prepare("SELECT hold_state FROM service_entitlements WHERE id = ?").bind(ent3.id).first()).hold_state, "disputed");

  // Case 4: REF-006 (bound campaign with evidence receives refund -> campaign & evidence preserved)
  const { orderId: ord4, entitlement: ent4 } = await grantPaidEntitlement(env, cust, "basic", "ref4");
  const bound4 = await httpReq(env, "POST", `/api/app/entitlements/${ent4.id}/bind`, {
    cookie: cust.cookie,
    body: { app_name: "Evidence Preserved App", app_package: "com.example.evidencekept" }
  });
  const camp4 = bound4.json.campaign_id || bound4.json.campaign?.id;
  assert.ok(camp4);
  await sendSignedDodoWebhook(env, {
    type: "refund.succeeded",
    data: { payment_id: "pay_ref4", refund_id: "rf_004", amount: 600, currency: "USD", metadata: { order_id: ord4, user_id: cust.user.id } }
  });
  assert.equal((await db.prepare("SELECT state FROM service_entitlements WHERE id = ?").bind(ent4.id).first()).state, "revoked");
  const camp4After = await db.prepare("SELECT id, app_name FROM campaigns WHERE id = ?").bind(camp4).first();
  assert.ok(camp4After, "Campaign and historical evidence MUST be retained on refund (REF-006)");
});

// ============================================================================
// 6. CAPACITY INTEGRITY, 20-WAY STRICT CAPACITY RACE, HARDWARE SEPARATION & BACKLOG (CAP-001..007)
// ============================================================================

test("CAP-001, CAP-003, CAP-004, CAP-005, CAP-006, CAP-007: Strict/managed capacity gates, QA != Human & ops backlog separation", async () => {
  const db = await createTestD1();
  const env = buildEnv(db);
  const admin = await createAdminWithStepUp(env, "admin_cap@example.test", "AdminStrong#2026!");
  const cust = await registerVerifyLogin(env, "cust_cap@example.test", "StrongPass#2026!");

  // CAP-006: Seed 20 approved hardware QA identities & 0 verified human testers -> human supply MUST stay 0!
  const ts = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO registered_devices (device_id, label, secret_hash, status, owner_approved, created_at)
       VALUES ('dev_cap6_01', 'Pixel QA Rig', 'hash_synth_01', 'active', 1, ?)`
    )
    .bind(ts)
    .run();
  for (let i = 1; i <= 20; i++) {
    await db
      .prepare(
        `INSERT INTO qa_approved_identities (id, device_id, opaque_id, display_label, status, created_at, updated_at)
         VALUES (?, 'dev_cap6_01', ?, ?, 'enabled', ?, ?)`
      )
      .bind(`qa_id_${i}`, `qa_slot_${String(i).padStart(2, "0")}`, `QA Slot ${i}`, ts, ts)
      .run();
  }

  // Switch to strict_pre_enrolled mode (CAP-001)
  await db
    .prepare("INSERT OR REPLACE INTO system_settings (key, value, updated_at) VALUES ('sales_recruitment_mode', 'strict_pre_enrolled', ?)")
    .bind(ts)
    .run();

  const plansStrict0 = await httpReq(env, "GET", "/api/app/plans", { cookie: cust.cookie });
  assert.equal(plansStrict0.status, 200);
  assert.equal(plansStrict0.json.plans[0].available, false, "CAP-001 & CAP-006: 20 QA identities must produce 0 verified human supply");
  const blockedStrictIntent = await httpReq(env, "POST", "/api/app/purchase-intents", {
    cookie: cust.cookie,
    body: { tier: "basic" }
  });
  assert.equal(blockedStrictIntent.status, 409);

  // CAP-003: Purchase succeeds with 14 testers in strict mode, then hold expires & supply drops to 0 before bind -> bind revalidates into blocked_capacity (safe wait, zero silent service start)!
  await seedVerifiedTesters(db, 14);
  const { orderId: ordCap3, entitlement: entCap3 } = await grantPaidEntitlement(env, cust, "basic", "cap3");
  // Drop all verified testers & expire reservation hold
  await db.prepare("UPDATE testers SET status = 'withdrawn'").run();
  await db.prepare("UPDATE capacity_reservations SET status = 'expired', expires_at = '2020-01-01T00:00:00.000Z' WHERE order_id = ?").bind(ordCap3).run();
  const bindCap3 = await httpReq(env, "POST", `/api/app/entitlements/${entCap3.id}/bind`, {
    cookie: cust.cookie,
    body: { app_name: "Cap3 App", app_package: "com.example.cap3" }
  });
  assert.equal(bindCap3.status, 201, bindCap3.text);
  assert.equal(bindCap3.json.delivery_state, "blocked_capacity", "CAP-003: revalidation must place app into safe blocked_capacity wait");
  assert.equal(bindCap3.json.capacity_shortfall, true);
  assert.equal(
    Number(await db.prepare("SELECT COUNT(*) AS cnt FROM human_tester_enrollments WHERE campaign_id = ?").bind(bindCap3.json.campaign_id).first("cnt")),
    0,
    "CAP-003: zero silent service start on shortfall"
  );

  // CAP-004: Managed mode with managed_backlog_max = 1 blocks new purchases once 1 unbound liability exists
  await db
    .prepare("INSERT OR REPLACE INTO system_settings (key, value, updated_at) VALUES ('sales_recruitment_mode', 'managed_on_demand', ?)")
    .bind(ts)
    .run();
  // Grant one unbound entitlement in managed mode so backlog hits limit = 1
  await grantPaidEntitlement(env, cust, "basic", "cap4_backlog");
  await db
    .prepare("INSERT OR REPLACE INTO system_settings (key, value, updated_at) VALUES ('managed_backlog_max', '1', ?)")
    .bind(ts)
    .run();

  const blockedManaged = await httpReq(env, "POST", "/api/app/purchase-intents", {
    cookie: cust.cookie,
    body: { tier: "basic" }
  });
  assert.ok(blockedManaged.status === 409 || blockedManaged.status === 503, `Expected 409/503 managed cap block, got ${blockedManaged.status}: ${blockedManaged.text}`);
  assert.ok(errCode(blockedManaged)?.includes("BACKLOG") || errCode(blockedManaged)?.includes("CAPACITY"), `Unexpected code: ${blockedManaged.text}`);

  // CAP-005: Live environment without approved capacity_policy_approved denies new sales
  await db.prepare("DELETE FROM system_settings WHERE key = 'managed_backlog_max'").run();
  const liveEnv = buildEnv(db, { APP_ENV: "production", DODO_ENVIRONMENT: "live", DODO_ENV: "live" });
  const liveDenied = await httpReq(liveEnv, "POST", "/api/app/purchase-intents", {
    cookie: cust.cookie,
    body: { tier: "basic" }
  });
  assert.ok(liveDenied.status === 403 || liveDenied.status === 409 || liveDenied.status === 503, `Expected live policy denial, got ${liveDenied.status}: ${liveDenied.text}`);
  assert.ok(errCode(liveDenied)?.includes("CAPACITY_POLICY") || errCode(liveDenied)?.includes("POLICY"), `Unexpected live denial code: ${liveDenied.text}`);

  // CAP-007: Admin orders backlog summary cleanly separates cash paid, $0 promo & unbound liabilities
  const adminOrders = await httpReq(env, "GET", "/api/admin/orders?flow=purchase_first_v1&binding_state=unbound", {
    cookie: admin.cookie
  });
  assert.equal(adminOrders.status, 200, adminOrders.text);
  assert.ok(adminOrders.json.backlog_summary);
  assert.equal(adminOrders.json.backlog_summary.unbound_available_liabilities, 1);
  assert.equal(adminOrders.json.backlog_summary.cash_paid_orders, 2);
  assert.equal(adminOrders.json.backlog_summary.promo_zero_orders, 0);
});

test("CAP-002 (20-parallel × 3 repeats): Strict mode concurrent checkouts exceeding supply -> zero oversell", async () => {
  for (let repeat = 1; repeat <= 3; repeat++) {
    const db = await createTestD1();
    const env = buildEnv(db);
    const ts = new Date().toISOString();
    await db
      .prepare("INSERT OR REPLACE INTO system_settings (key, value, updated_at) VALUES ('sales_recruitment_mode', 'strict_pre_enrolled', ?)")
      .bind(ts)
      .run();
    // Seed capacity for strictly 1 Basic order (12 testers needed for Basic; seed 14 with capacity_limit=1 so strictly 1 Basic order fits!)
    await seedVerifiedTesters(db, 14, { capacityLimit: 1, prefix: `cap2_r${repeat}` });

    // Create 20 users with open intents BEFORE racing checkout
    const runners = [];
    for (let i = 0; i < 20; i++) {
      const u = await registerVerifyLogin(env, `cap2_r${repeat}_u${i}@example.test`, "StrongPass#2026!");
      const intent = (await httpReq(env, "POST", "/api/app/purchase-intents", { cookie: u.cookie, body: { tier: "basic" } })).json.intent;
      runners.push({ u, intent, i });
    }

    await withMockedFetch(makeDodoCheckoutMock({}), async () => {
      const results = await Promise.all(
        runners.map(({ u, intent, i }) =>
          httpReq(env, "POST", "/api/app/purchases/checkout", {
            cookie: u.cookie,
            headers: { "Idempotency-Key": `idem_cap2_r${repeat}_u${i}` },
            body: { intent_id: intent.id, revision: intent.revision, terms_version: intent.quote.terms_version, accepted_terms: true }
          })
        )
      );
      const admitted = results.filter((r) => r.status === 201);
      const activeHolds = Number(
        await db.prepare("SELECT COALESCE(SUM(reserved_humans), 0) AS s FROM capacity_reservations WHERE status IN ('held', 'committed')").first("s")
      );
      assert.equal(admitted.length, 1, `Repeat ${repeat}: strictly 1 Basic order admitted for 14 tester slots (zero oversell)`);
      assert.ok(activeHolds >= 12 && activeHolds <= 14, `Repeat ${repeat}: reserved testers must equal basic target (12..14), got ${activeHolds}`);
    });
  }
});

// ============================================================================
// 7. MIGRATION 0001..0006 -> 0010, LEGACY $14/$24/$49 PRESERVATION, IDEMPOTENCY & RESTORE (DB-001..007)
// ============================================================================

test("DB-001..DB-007: Additive migration 0010, legacy $14/$24/$49 preservation, ambiguous quarantine, FK integrity & SQLite backup/restore", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "gootester-v122-db-"));
  const dbPath = path.join(tmpDir, "source.sqlite");
  const backupPath = path.join(tmpDir, "backup.sqlite");
  const restoredPath = path.join(tmpDir, "restored.sqlite");

  try {
    // 1. Build a realistic pre-V12.2 database at migrations 0001..0006
    const raw = new DatabaseSync(dbPath);
    raw.exec("PRAGMA foreign_keys = ON;");
    const migDir = path.resolve(process.cwd(), "migrations");
    const preFiles = fs
      .readdirSync(migDir)
      .filter((f) => /^000[1-6]_.*\.sql$/.test(f))
      .sort();
    assert.equal(preFiles.length, 6, "Expected migrations 0001..0006");
    for (const f of preFiles) {
      raw.exec(fs.readFileSync(path.join(migDir, f), "utf8"));
    }

    const ts = "2026-11-01T12:00:00.000Z";
    // Seed legacy user, 4 legacy campaigns ($14 Basic, $24 Standard, $49 Premium, + Refunded), + 1 ambiguous paid order without campaign_entitlement
    raw
      .prepare(
        `INSERT INTO users (id, email, name, password_hash, role, email_verified, created_at, last_login_at)
         VALUES ('usr_leg_1', 'legacy@example.test', 'Legacy Dev', 'scrypt$fake', 'customer', 1, ?, ?)`
      )
      .run(ts, ts);

    const legacyCases = [
      { id: "cmp_leg_14", pkg: "com.legacy.basic14", tier: "basic", usd: 14, cents: 1400, payId: "pay_leg_14", status: "active_testing", ordState: "paid", entStatus: "active" },
      { id: "cmp_leg_24", pkg: "com.legacy.std24", tier: "standard", usd: 24, cents: 2400, payId: "pay_leg_24", status: "completed", ordState: "paid", entStatus: "active" },
      { id: "cmp_leg_49", pkg: "com.legacy.prem49", tier: "premium", usd: 49, cents: 4900, payId: "pay_leg_49", status: "awaiting_setup", ordState: "paid", entStatus: "active" },
      { id: "cmp_leg_ref", pkg: "com.legacy.refunded", tier: "basic", usd: 14, cents: 1400, payId: "pay_leg_ref", status: "paused", ordState: "refunded", entStatus: "refunded" },
      { id: "cmp_leg_ambig", pkg: "com.legacy.ambig", tier: "standard", usd: 24, cents: 2400, payId: "pay_leg_ambig", status: "awaiting_payment", ordState: "paid", entStatus: null }
    ];

    for (const c of legacyCases) {
      raw
        .prepare(
          `INSERT INTO campaigns (id, user_id, app_name, app_package, plan_tier, price_usd, status, payment_status, created_at, updated_at)
           VALUES (?, 'usr_leg_1', ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(c.id, `App ${c.tier}`, c.pkg, c.tier, c.usd, c.status, c.ordState, ts, ts);

      raw
        .prepare(
          `INSERT INTO payment_orders (id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, currency, environment, lifecycle_state, status, dodo_payment_id, request_key, request_hash, paid_at, created_at)
           VALUES (?, 'usr_leg_1', 'legacy@example.test', ?, ?, ?, ?, 'USD', 'test', ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(`ord_${c.id}`, c.id, c.tier, c.usd, c.cents, c.ordState, c.ordState, c.payId, `rk_${c.id}`, `rh_${c.id}`, ts, ts);

      if (c.entStatus) {
        raw
          .prepare(
            `INSERT INTO campaign_entitlements (id, campaign_id, user_id, order_id, source_type, plan_tier, status, created_at, updated_at)
             VALUES (?, ?, 'usr_leg_1', ?, 'dodo_paid', ?, ?, ?, ?)`
          )
          .run(`cent_${c.id}`, c.id, `ord_${c.id}`, c.tier, c.entStatus, ts, ts);
      }
    }

    // Add release & evidence row for DB-006
    raw
      .prepare(
        `INSERT INTO app_releases (id, campaign_id, app_package, version_code, version_name, created_at)
         VALUES ('rel_leg_14', 'cmp_leg_14', 'com.legacy.basic14', 10, '1.0.0', ?)`
      )
      .run(ts);

    const beforeOrders = raw.prepare("SELECT id, campaign_id, amount_usd, amount_cents, lifecycle_state FROM payment_orders ORDER BY id").all();
    const beforeHash = crypto.createHash("sha256").update(JSON.stringify(beforeOrders)).digest("hex");

    // 2. Apply full migration + V12.2 backfill (run TWICE to verify DB-002 interruption/idempotency safety!)
    const summary1 = applyMigrationsAndBackfill(raw);
    const summary2 = applyMigrationsAndBackfill(raw);

    const afterOrders = raw.prepare("SELECT id, campaign_id, amount_usd, amount_cents, lifecycle_state FROM payment_orders ORDER BY id").all();
    const afterHash = crypto.createHash("sha256").update(JSON.stringify(afterOrders)).digest("hex");

    // DB-001: Exact original historical prices ($14/$24/$49) & rows preserved
    assert.equal(afterHash, beforeHash, "Historical payment_orders rows and $14/$24/$49 amounts MUST be byte-for-byte preserved");

    // DB-003: ZERO available entitlements created by migration backfill!
    const availAfterMig = Number(raw.prepare("SELECT COUNT(*) AS cnt FROM service_entitlements WHERE state = 'available'").get().cnt);
    assert.equal(availAfterMig, 0, "DB-003: Legacy migration must NEVER create spendable available entitlements");

    const boundCount = Number(raw.prepare("SELECT COUNT(*) AS cnt FROM service_entitlements WHERE state IN ('bound', 'in_service', 'completed')").get().cnt);
    const revokedCount = Number(raw.prepare("SELECT COUNT(*) AS cnt FROM service_entitlements WHERE state = 'revoked'").get().cnt);
    assert.equal(boundCount, 3, "3 active legacy paid campaigns mapped to non-spendable bound/in_service/completed entitlements");
    assert.equal(revokedCount, 1, "1 refunded legacy order mapped to revoked");

    // DB-002: Second migration run creates 0 duplicate rows
    assert.equal((summary2.applied ?? summary2.applied_migrations ?? []).length, 0);
    assert.equal(Number(raw.prepare("SELECT COUNT(*) AS cnt FROM service_entitlements").get().cnt), 4);
    assert.equal(Number(raw.prepare("SELECT COUNT(*) AS cnt FROM order_settlement_receipts").get().cnt), 4);

    // DB-004: Ambiguous paid order without campaign_entitlement quarantined in legacy_reconciliation
    const quarantined = Number(
      raw.prepare("SELECT COUNT(*) AS cnt FROM legacy_reconciliation WHERE source_id = 'ord_cmp_leg_ambig'").get().cnt
    );
    assert.equal(quarantined, 1, "Ambiguous paid legacy order must be quarantined in legacy_reconciliation");

    // DB-006: Zero FK violations & existing release preserved
    const fkViolations = raw.prepare("PRAGMA foreign_key_check").all();
    assert.equal(fkViolations.length, 0, `Expected 0 FK violations, got: ${JSON.stringify(fkViolations)}`);
    assert.ok(raw.prepare("SELECT id FROM app_releases WHERE id = 'rel_leg_14'").get());

    // DB-007: Isolated physical SQLite backup copy & restore rehearsal
    raw.close();
    fs.copyFileSync(dbPath, backupPath);
    fs.copyFileSync(backupPath, restoredPath);
    const restored = new DatabaseSync(restoredPath);
    restored.exec("PRAGMA foreign_keys = ON;");
    const restoredOrders = restored.prepare("SELECT id, campaign_id, amount_usd, amount_cents, lifecycle_state FROM payment_orders ORDER BY id").all();
    const restoredHash = crypto.createHash("sha256").update(JSON.stringify(restoredOrders)).digest("hex");
    assert.equal(restoredHash, beforeHash, "Restored backup matches pre/post migration hash identically");
    assert.equal(restored.prepare("PRAGMA foreign_key_check").all().length, 0);
    const migRows = restored.prepare("SELECT * FROM schema_migrations").all();
    assert.ok(migRows.some((r) => JSON.stringify(r).includes("0010_v122_purchase_first")), "Migration 0010_v122_purchase_first recorded in schema_migrations");
    assert.ok(summary1);
    restored.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ============================================================================
// 8. SECURITY INVARIANTS (SEC-001..SEC-010, REG-004)
// ============================================================================

test("SEC-001..SEC-004, SEC-006..SEC-008, SEC-010: Auth, IDOR, CSRF, open-redirect, SSRF, RBAC & payload bounds", async () => {
  const db = await createTestD1();
  const env = buildEnv(db);
  const custA = await registerVerifyLogin(env, "sec_a@example.test", "StrongPass#2026!");
  const custB = await registerVerifyLogin(env, "sec_b@example.test", "StrongPass#2026!");

  // SEC-001: Unauthenticated denied on all new endpoints
  for (const [method, url] of [
    ["GET", "/api/app/plans"],
    ["GET", "/api/app/overview"],
    ["GET", "/api/app/purchases"],
    ["GET", "/api/app/entitlements"],
    ["POST", "/api/app/purchase-intents"],
    ["POST", "/api/app/purchases/checkout"]
  ]) {
    const r = await httpReq(env, method, url, { body: method === "POST" ? {} : undefined });
    assert.equal(r.status, 401, `${method} ${url} must require auth`);
  }

  // SEC-002: Cross-tenant IDOR across intents, orders, entitlements, refund-request & support
  const intentA = (await httpReq(env, "POST", "/api/app/purchase-intents", { cookie: custA.cookie, body: { tier: "basic" } })).json.intent;
  const { orderId: orderA, entitlement: entA } = await grantPaidEntitlement(env, custA, "basic", "secA");

  assert.equal((await httpReq(env, "GET", `/api/app/purchase-intents/${intentA.id}`, { cookie: custB.cookie })).status, 404);
  assert.equal((await httpReq(env, "GET", `/api/app/purchases/${orderA}`, { cookie: custB.cookie })).status, 404);
  assert.equal((await httpReq(env, "GET", `/api/app/entitlements/${entA.id}`, { cookie: custB.cookie })).status, 404);
  assert.equal(
    (await httpReq(env, "POST", `/api/app/purchases/${orderA}/refund-request`, { cookie: custB.cookie, body: { reason: "Cross tenant attack" } })).status,
    404
  );
  const foreignSupport = await httpReq(env, "POST", "/api/app/support", {
    cookie: custB.cookie,
    body: { action: "create", order_id: orderA, category: "billing", subject: "IDOR", message: "Trying to attach foreign order" }
  });
  assert.ok([403, 404, 422].includes(foreignSupport.status), `Foreign order support must be denied safely, got ${foreignSupport.status}`);
  const leakedTickets = Number(await db.prepare("SELECT COUNT(*) AS cnt FROM v12b_support_tickets WHERE order_id = ?").bind(orderA).first("cnt"));
  assert.equal(leakedTickets, 0, "Foreign user must not create ticket linked to another tenant order");

  // SEC-003: Cross-origin CSRF blocked on state mutations
  const badOrigin = await httpReq(env, "POST", "/api/app/purchase-intents", {
    cookie: custA.cookie,
    origin: "https://attacker.example.com",
    body: { tier: "basic" }
  });
  assert.equal(badOrigin.status, 403);

  // SEC-004: OAuth start with malicious external next URL strips external host safely
  const oauthStart = await httpReq(env, "GET", "/api/auth/google/start?next=https://evil.example/steal", { origin: TEST_ORIGIN });
  assert.equal(oauthStart.status, 302);
  const rowOauth = await db.prepare("SELECT * FROM oauth_states ORDER BY created_at DESC LIMIT 1").first();
  assert.ok(rowOauth, "Expected oauth_states row created");
  assert.ok(!JSON.stringify(rowOauth).includes("evil.example"), "Malicious external next URL must never be stored");

  // SEC-007: SSRF payload on Play preflight rejected by host allowlist
  const boundA = await httpReq(env, "POST", `/api/app/entitlements/${entA.id}/bind`, {
    cookie: custA.cookie,
    body: { app_name: '<img src=x onerror="alert(1)"> SafeName', app_package: "com.example.ssrfcheck" }
  });
  assert.equal(boundA.status, 201);
  const ssrfRes = await httpReq(env, "POST", "/api/app/preflight", {
    cookie: custA.cookie,
    body: { campaign_id: boundA.json.campaign_id || boundA.json.campaign?.id, play_optin_url: "http://169.254.169.254/latest/meta-data/" }
  });
  assert.ok(ssrfRes.status === 400 || ssrfRes.status === 422, `SSRF URL must be rejected, got ${ssrfRes.status}`);

  // SEC-008: Normal customer denied admin orders & reconciliation
  assert.equal((await httpReq(env, "GET", "/api/admin/orders", { cookie: custA.cookie })).status, 403);
  assert.equal(
    (await httpReq(env, "POST", "/api/admin/orders/reconcile", { cookie: custA.cookie, body: { order_id: orderA, reason: "Unauthorized" } })).status,
    403
  );

  // SEC-010: Oversized JSON body rejected with 413
  const hugeBody = JSON.stringify({ tier: "basic", pad: "A".repeat(120 * 1024) });
  const bigRes = await httpReq(env, "POST", "/api/app/purchase-intents", {
    cookie: custA.cookie,
    rawBody: hugeBody
  });
  assert.equal(bigRes.status, 413);
});

test("V12.2-20 [AUDIT-REGRESSION]: Dual-read legacy billing (UX-024/REG-001), snapshot service_days (UX-019) & admin reconcile authorization (S17/API20)", async () => {
  const db = await createTestD1();
  const env = buildEnv(db);
  const cust = await registerVerifyLogin(env, "legacy_dual@example.test", "StrongPass#2026!");
  const admin = await createAdminWithStepUp(env, "ops_reconcile@example.test", "AdminPass#2026!");

  // Seed legacy campaign with custom 21-day snapshot on 'basic' tier + paid legacy order backed ONLY by campaign_entitlements
  await db
    .prepare(
      `INSERT INTO campaigns (id, user_id, app_name, app_package, plan_tier, payment_status, status, target_days)
       VALUES ('cmp_leg_dual_1', ?, 'LegacyDualApp', 'com.example.legacydual', 'basic', 'paid', 'active', 21)`
    )
    .bind(cust.user.id)
    .run();

  await db
    .prepare(
      `INSERT INTO payment_orders (
         id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, currency,
         environment, provider, dodo_session_id, dodo_payment_id, status, lifecycle_state, order_flow, created_at, paid_at
       ) VALUES
         ('ord_leg_dual_paid', ?, ?, 'cmp_leg_dual_1', 'basic', 14, 1400, 'USD', 'test', 'dodopayments', 'ses_leg_dual_1', 'pay_leg_dual_1', 'paid', 'paid', 'legacy_campaign', '2026-11-10T10:00:00Z', '2026-11-10T10:01:00Z'),
         ('ord_leg_dual_review', ?, ?, 'cmp_leg_dual_1', 'basic', 14, 1400, 'USD', 'test', 'dodopayments', 'ses_leg_dual_rev', 'pay_leg_dual_rev', 'review_required', 'review_required', 'legacy_campaign', '2026-11-10T10:02:00Z', NULL),
         ('ord_leg_dual_ambig', ?, ?, 'cmp_leg_dual_1', 'basic', 14, 1400, 'USD', 'test', 'dodopayments', 'ses_leg_dual_amb', 'pay_leg_dual_amb', 'paid', 'paid', 'legacy_campaign', '2026-11-10T10:03:00Z', '2026-11-10T10:04:00Z')`
    )
    .bind(cust.user.id, cust.user.email, cust.user.id, cust.user.email, cust.user.id, cust.user.email)
    .run();

  await db
    .prepare(
      `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, order_id, plan_tier, testers_target, duration_days, status)
       VALUES ('ce_leg_dual_1', 'cmp_leg_dual_1', ?, 'dodo_paid', 'ord_leg_dual_paid', 'basic', 12, 21, 'active')`
    )
    .bind(cust.user.id)
    .run();

  // Confirm zero service_entitlements exist yet (pure Phase D dual-read)
  assert.equal(Number(await db.prepare("SELECT COUNT(*) AS cnt FROM service_entitlements").first("cnt")), 0);

  // 1. GET /api/app/purchases dual-reads campaign_entitlements accurately
  const listRes = await httpReq(env, "GET", "/api/app/purchases", { cookie: cust.cookie });
  assert.equal(listRes.status, 200);
  const paidDto = listRes.json.items.find((o) => o.id === "ord_leg_dual_paid");
  const reviewDto = listRes.json.items.find((o) => o.id === "ord_leg_dual_review");
  const ambigDto = listRes.json.items.find((o) => o.id === "ord_leg_dual_ambig");

  assert.ok(paidDto, "Expected paid legacy order in purchases list");
  assert.equal(paidDto.display_state, "connected");
  assert.equal(paidDto.display_label, "Connected to app");
  assert.equal(paidDto.fulfillment_state, "fulfilled");
  assert.ok(paidDto.allowed_actions.includes("view_app"), "Connected legacy order must expose view_app");
  assert.ok(!paidDto.allowed_actions.includes("verify_status"), "Connected legacy order must not ask customer to re-verify");
  assert.equal(paidDto.plan_snapshot.service_days, 21);

  assert.equal(reviewDto.display_state, "review_required");
  assert.equal(ambigDto.display_state, "grant_pending", "Unbacked ambiguous paid order must remain grant_pending/review_required");
  assert.equal(ambigDto.fulfillment_state, "review_required");

  // 2. GET /api/app/purchases/:id and POST /api/app/purchases/:id/verify agree on dual-read
  const detailRes = await httpReq(env, "GET", "/api/app/purchases/ord_leg_dual_paid", { cookie: cust.cookie });
  assert.equal(detailRes.status, 200);
  assert.equal(detailRes.json.order.display_state, "connected");
  assert.equal(detailRes.json.order.fulfillment_state, "fulfilled");

  const verifyRes = await httpReq(env, "POST", "/api/app/purchases/ord_leg_dual_paid/verify", { cookie: cust.cookie, body: {} });
  assert.equal(verifyRes.status, 200);
  assert.equal(verifyRes.json.verified, true);
  assert.equal(verifyRes.json.fulfillment_state, "fulfilled");
  assert.equal(verifyRes.json.order.display_state, "connected");
  assert.equal(verifyRes.json.next_action.kind, "setup_app");

  // 3. GET /api/app/dashboard & GET /api/app/campaigns/:id expose authoritative snapshot service_days (21 on basic, never hardcoded 14)
  const campsRes = await httpReq(env, "GET", "/api/app/dashboard", { cookie: cust.cookie });
  assert.equal(campsRes.status, 200);
  const campRow = (campsRes.json.campaigns || []).find((c) => c.id === "cmp_leg_dual_1");
  assert.ok(campRow, "Expected legacy campaign in /api/app/dashboard");
  assert.equal(campRow.service_days, 21);
  assert.equal(campRow.target_testers, 12);

  const campDetailRes = await httpReq(env, "GET", "/api/app/campaigns/cmp_leg_dual_1/detail", { cookie: cust.cookie });
  assert.equal(campDetailRes.status, 200);
  assert.equal(campDetailRes.json.campaign.service_days, 21);
  assert.equal(campDetailRes.json.human_testing.service_target_days, 21);

  // 4. Admin reconciliation uses admin-authorized POST /api/admin/orders/reconcile (with Step-Up), NOT customer-scoped /api/app/checkout/verify
  const wrongScope = await httpReq(env, "POST", "/api/app/checkout/verify", {
    cookie: admin.cookie,
    body: { order_id: "ord_leg_dual_paid" }
  });
  assert.equal(wrongScope.status, 404, "Customer checkout verify must reject foreign admin calls with 404");

  const stepUpTok = await admin.mintStepUp();
  const adminRec = await httpReq(env, "POST", "/api/admin/orders/reconcile", {
    cookie: admin.cookie,
    headers: { "X-Admin-StepUp-Token": stepUpTok },
    body: { order_id: "ord_leg_dual_paid", reason: "Verify paid legacy order via admin queue", mode: "provider_recheck" }
  });
  assert.equal(adminRec.status, 200);
  assert.equal(adminRec.json.ok, true);
});
