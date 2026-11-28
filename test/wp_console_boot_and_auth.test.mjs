/**
 * GOOtester Console Redesign & Sub-500ms Performance Overhaul Tests (Workstream A)
 * --------------------------------------------------------------------------------
 * Verifies:
 * 1. GET /api/app/boot (unauth 401, ?soft=1 200, unverified 200, verified single-roundtrip boot,
 *    D1 .batch() usage & fallback, non-blocking idle touch via ctx.waitUntil).
 * 2. POST /api/app/purchases/:orderId/cancel (owner cancel unpaid order, idempotent repeat,
 *    cross-tenant 404, paid order 409, review_required 409, CSRF enforcement).
 * 3. GET /app* serves /console.html with Link preload for /api/app/boot + strict SECURITY_HEADERS,
 *    fallback to /v12b-app.html -> /app.html, zero blocking session UPDATE, /console.html auth gate.
 * 4. Campaign progress consistency between getCustomerOverviewV122 and /api/app/campaigns/:id/detail
 *    (legacy/seeded unverified isolation + Rev-2 active service_windows parity).
 * 5. Staging vs Production session cookie isolation (gootester_session_staging vs gootester_session)
 *    + wrangler.toml [env.staging.vars] verification.
 * 6. scripts/postbuild_v12b.mjs strict CSP validation on dist/console.html.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import worker from "../src/worker.js";
import { createMigratedD1 } from "./helpers/local_d1.mjs";
import {
  CSRF_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  createSessionForUserV12,
  getSessionCookieName
} from "../src/lib/auth_security.js";
import { getConsoleHtmlBootSingleBatch, getCustomerOverviewV122 } from "../src/lib/commerce_v122.js";
import { SECURITY_HEADERS } from "../src/lib/crypto_utils.js";
import { getCampaignDetailInternal } from "../src/lib/v12b_routes.js";

const ORIGIN = "https://dashboard.gootester.com";
const STAGING_ORIGIN = "https://staging-dashboard.gootester.com";

function makeConsoleAssets({ includeConsoleHtml = true } = {}) {
  const fetchedPaths = [];
  return {
    fetchedPaths,
    async fetch(req) {
      const p = new URL(req.url).pathname;
      fetchedPaths.push(p);
      if (p === "/console.html") {
        if (!includeConsoleHtml) {
          return new Response("Not found", { status: 404 });
        }
        return new Response(
          '<!doctype html><html lang="en"><head><title>GOOtester Console</title></head><body><div id="console-root">CONSOLE_SHELL</div><script type="module" src="/assets/console-abc12345.js"></script></body></html>',
          { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
        );
      }
      if (p === "/v12b-app.html") {
        return new Response(
          '<!doctype html><html lang="en"><head><title>GOOtester V12B</title></head><body><div id="root">V12B_SHELL</div></body></html>',
          { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
        );
      }
      if (p === "/app.html") {
        return new Response(
          '<!doctype html><html lang="en"><head><title>GOOtester Legacy</title></head><body><div id="app">LEGACY_SHELL</div></body></html>',
          { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
        );
      }
      return new Response("Not found", { status: 404 });
    }
  };
}

function makeEnv(db, overrides = {}) {
  return {
    DB: db,
    ASSETS: overrides.ASSETS || makeConsoleAssets(),
    APP_ENV: "test",
    DODO_ENV: "test",
    DODO_ENVIRONMENT: "test",
    PUBLIC_ORIGIN: "https://gootester.com",
    DASHBOARD_ORIGIN: ORIGIN,
    ADMIN_ORIGIN: "https://admin.gootester.com",
    ALLOWED_ORIGINS: `https://gootester.com,${ORIGIN},https://admin.gootester.com,${STAGING_ORIGIN}`,
    DODO_PAYMENTS_TEST_API_KEY: "dodo_test_key_synthetic",
    DODO_PRODUCT_BASIC: "pdt_test_basic",
    DODO_PRODUCT_STANDARD: "pdt_test_standard",
    DODO_PRODUCT_PREMIUM: "pdt_test_premium",
    ...overrides
  };
}

async function seedUser(db, { id, email, name = "Test Dev", role = "customer", emailVerified = 1 }) {
  await db
    .prepare(
      `INSERT INTO users (id, email, name, auth_provider, email_verified, credits, role, account_state)
       VALUES (?, ?, ?, 'email', ?, 0, ?, 'active')`
    )
    .bind(id, email, name, emailVerified, role)
    .run();
  await db
    .prepare(
      `INSERT INTO user_identities (id, user_id, provider, provider_subject, provider_email, email_verified)
       VALUES (?, ?, 'email', ?, ?, ?)`
    )
    .bind(`uid_${id}`, id, email, email, emailVerified)
    .run();
}

async function createAuthedCookie(env, userId, { origin = ORIGIN, cookieName = null } = {}) {
  const sess = await createSessionForUserV12(env, userId, new Request(`${origin}/api/auth/login`), {});
  const name = cookieName || getSessionCookieName(env);
  const csrf = "csrf_console_test_token_1234567890";
  return {
    rawToken: sess.rawToken,
    sessionHash: sess.sessionHash,
    csrf,
    cookieHeader: `${name}=${sess.rawToken}; ${CSRF_COOKIE_NAME}=${csrf}`,
    setCookieHeaders: sess.setCookieHeaders
  };
}

// ============================================================================
// 1. GET /api/app/boot — Auth modes, Single-Roundtrip D1 .batch(), Non-Blocking Idle
// ============================================================================

test("BOOT-1: GET /api/app/boot handles unauth 401, ?soft=1 200, unverified 200, and verified full boot via D1 .batch()", async () => {
  const db = createMigratedD1();
  try {
    const env = makeEnv(db);
    await db
      .prepare("INSERT OR REPLACE INTO system_settings (key, value) VALUES ('default_google_group', 'boot-testers@googlegroups.com')")
      .run();
    await db
      .prepare("INSERT OR REPLACE INTO system_settings (key, value) VALUES ('sales_recruitment_mode', 'managed_on_demand')")
      .run();

    await seedUser(db, { id: "usr_boot_unv", email: "unverified-boot@example.test", emailVerified: 0 });
    await seedUser(db, { id: "usr_boot_ver", email: "verified-boot@example.test", name: "Verified Dev", emailVerified: 1 });

    // 1a. Unauthenticated -> 401 UNAUTHENTICATED with Cache-Control: no-store
    const unauthResp = await worker.fetch(new Request(`${ORIGIN}/api/app/boot`), env);
    assert.equal(unauthResp.status, 401);
    assert.equal(unauthResp.headers.get("Cache-Control"), "no-store");
    const unauthJson = await unauthResp.json();
    assert.equal(unauthJson.ok, false);
    assert.equal(unauthJson.error?.code, "UNAUTHENTICATED");

    // 1b. Non-GET -> 405
    const postResp = await worker.fetch(
      new Request(`${ORIGIN}/api/app/boot`, { method: "POST", headers: { Origin: ORIGIN } }),
      env
    );
    assert.equal(postResp.status, 405);

    // 1c. Unauthenticated ?soft=1 -> 200 { ok: true, authenticated: false, user: null }
    const softResp = await worker.fetch(new Request(`${ORIGIN}/api/app/boot?soft=1`), env);
    assert.equal(softResp.status, 200);
    assert.equal(softResp.headers.get("Cache-Control"), "no-store");
    const softJson = await softResp.json();
    assert.equal(softJson.ok, true);
    assert.equal(softJson.authenticated, false);
    assert.equal(softJson.user, null);

    // 1d. Authenticated unverified -> 200 with email_verified: false, overview: null, plans: []
    const unvAuth = await createAuthedCookie(env, "usr_boot_unv");
    const unvResp = await worker.fetch(
      new Request(`${ORIGIN}/api/app/boot`, { headers: { Cookie: unvAuth.cookieHeader } }),
      env
    );
    assert.equal(unvResp.status, 200);
    assert.equal(unvResp.headers.get("Cache-Control"), "no-store");
    const unvJson = await unvResp.json();
    assert.equal(unvJson.ok, true);
    assert.equal(unvJson.authenticated, true);
    assert.equal(unvJson.email_verified, false);
    assert.equal(unvJson.user.email, "unverified-boot@example.test");
    assert.equal(unvJson.overview, null);
    assert.equal(unvJson.default_google_group, null);
    assert.deepEqual(unvJson.plans, []);

    // Seed an unbound ready entitlement + a pending unpaid order for the verified user
    await db
      .prepare(
        `INSERT INTO payment_orders (
           id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, currency, quantity,
           credits_granted, provider, environment, status, lifecycle_state, paid_at, fulfillment_state, order_flow
         ) VALUES (
           'ord_boot_paid', 'usr_boot_ver', 'verified-boot@example.test', NULL, 'standard', 24, 2400, 'USD', 1,
           1, 'dodopayments', 'test', 'paid', 'paid', datetime('now'), 'fulfilled', 'purchase_first_v1'
         )`
      )
      .run();
    await db
      .prepare(
        `INSERT INTO order_settlement_receipts (
           id, order_id, user_id, order_flow, source_type, provider, environment, amount_cents, currency
         ) VALUES ('osr_boot_paid', 'ord_boot_paid', 'usr_boot_ver', 'purchase_first_v1', 'dodo_paid', 'dodopayments', 'test', 2400, 'USD')`
      )
      .run();
    await db
      .prepare(
        `INSERT INTO service_entitlements (
           id, order_id, settlement_receipt_id, user_id, source_type, plan_tier, amount_cents, currency,
           target_testers, service_days, buffer_days, terms_version, state, hold_state, revision
         ) VALUES (
           'sent_boot_ready', 'ord_boot_paid', 'osr_boot_paid', 'usr_boot_ver', 'dodo_paid', 'standard', 2400, 'USD',
           15, 14, 2, 'v12-2026-11-25', 'available', 'none', 1
         )`
      )
      .run();
    await db
      .prepare(
        `INSERT INTO payment_orders (
           id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, currency, quantity,
           credits_granted, provider, environment, status, lifecycle_state, fulfillment_state, order_flow, checkout_url
         ) VALUES (
           'ord_boot_pend', 'usr_boot_ver', 'verified-boot@example.test', NULL, 'basic', 14, 1400, 'USD', 1,
           1, 'dodopayments', 'test', 'pending', 'awaiting_payment', 'pending', 'purchase_first_v1', 'https://checkout.dodopayments.com/session/cks_boot_1'
         )`
      )
      .run();

    // Force stale idle_expires_at to verify non-blocking ctx.waitUntil behavior
    const verAuth = await createAuthedCookie(env, "usr_boot_ver");
    await db
      .prepare("UPDATE sessions SET idle_expires_at = datetime('now', '+600 seconds') WHERE session_hash = ?")
      .bind(verAuth.sessionHash)
      .run();

    // Spy on db.batch AND db.prepare to confirm D1 .batch() is used and no blocking UPDATE sessions occurs before response
    let batchCalls = 0;
    let maxBatchLen = 0;
    const origBatch = db.batch.bind(db);
    db.batch = async (stmts) => {
      batchCalls += 1;
      maxBatchLen = Math.max(maxBatchLen, stmts.length);
      return origBatch(stmts);
    };

    const backgroundTasks = [];
    const mockCtx = {
      waitUntil(p) {
        backgroundTasks.push(Promise.resolve(p));
      }
    };

    const bootResp = await worker.fetch(
      new Request(`${ORIGIN}/api/app/boot`, { headers: { Cookie: verAuth.cookieHeader } }),
      env,
      mockCtx
    );
    assert.equal(bootResp.status, 200);
    assert.equal(bootResp.headers.get("Cache-Control"), "no-store");
    const bootJson = await bootResp.json();

    assert.equal(bootJson.ok, true);
    assert.equal(bootJson.authenticated, true);
    assert.equal(bootJson.email_verified, true);
    assert.equal(bootJson.user.id, "usr_boot_ver");
    assert.equal(bootJson.user.stepup_verified, false);
    assert.equal(Array.isArray(bootJson.user.identities), true);
    assert.equal(bootJson.user.identities.length, 1);
    assert.equal(bootJson.default_google_group, "boot-testers@googlegroups.com");
    assert.equal(Array.isArray(bootJson.plans), true);
    assert.equal(bootJson.plans.length, 3);

    // Overview includes ready_entitlements, available_entitlements, pending_orders, counts, primary_action
    assert.ok(bootJson.overview);
    assert.equal(bootJson.overview.counts.available_plans, 1);
    assert.equal(bootJson.overview.ready_entitlements.length, 1);
    assert.equal(bootJson.overview.ready_entitlements[0].id, "sent_boot_ready");
    assert.equal(bootJson.overview.available_entitlements.length, 1);
    assert.equal(bootJson.overview.pending_orders.length, 1);
    assert.equal(bootJson.overview.pending_orders[0].id, "ord_boot_pend");
    assert.ok(bootJson.overview.pending_orders[0].allowed_actions.includes("cancel_order"));

    // Confirm D1 .batch() was used for single-roundtrip overview query (11 SELECTs in 1 batch)
    assert.ok(batchCalls >= 1, `Expected env.DB.batch() to be called, got ${batchCalls}`);
    assert.ok(maxBatchLen >= 9, `Expected overview batch to consolidate >=9 SELECTs, got ${maxBatchLen}`);

    // Confirm stale idle touch was scheduled non-blockingly via ctx.waitUntil
    assert.equal(backgroundTasks.length, 1, "Expected stale session idle touch scheduled via ctx.waitUntil");
    await Promise.all(backgroundTasks);

    // 1e. Fallback when mock DB does not implement .batch()
    const noBatchDb = { prepare: db.prepare.bind(db) };
    const fallbackOverview = await getCustomerOverviewV122({ DB: noBatchDb }, { id: "usr_boot_ver", email_verified: 1 });
    assert.equal(fallbackOverview.ok, true);
    assert.equal(fallbackOverview.ready_entitlements.length, 1);
    assert.equal(fallbackOverview.pending_orders.length, 1);
  } finally {
    db.close();
  }
});

// ============================================================================
// 2. POST /api/app/purchases/:orderId/cancel — Strict Unpaid Ownership & Guards
// ============================================================================

test("CANCEL-1: POST /api/app/purchases/:orderId/cancel cancels own unpaid order, rejects other user 404 & paid order 409", async () => {
  const db = createMigratedD1();
  try {
    const env = makeEnv(db);
    await seedUser(db, { id: "usr_own_a", email: "owner-a@example.test", emailVerified: 1 });
    await seedUser(db, { id: "usr_other_b", email: "other-b@example.test", emailVerified: 1 });

    const authA = await createAuthedCookie(env, "usr_own_a");
    const authB = await createAuthedCookie(env, "usr_other_b");

    // Seed plan snapshot + purchase intent + unpaid order + capacity hold
    await db
      .prepare(
        `INSERT INTO plan_snapshots (id, tier, amount_minor, currency, target_testers, service_days, buffer_days, terms_version)
         VALUES ('ps_can_1', 'standard', 2400, 'USD', 15, 14, 2, 'v12-2026-11-25')`
      )
      .run();
    await db
      .prepare(
        `INSERT INTO purchase_intents (
           id, user_id, plan_tier, plan_snapshot_id, quote_id, amount_cents, currency,
           target_testers, service_days, buffer_days, terms_version, status, order_id, revision, expires_at
         ) VALUES (
           'pint_can_1', 'usr_own_a', 'standard', 'ps_can_1', 'qt_standard_2400', 2400, 'USD',
           15, 14, 2, 'v12-2026-11-25', 'consumed', NULL, 2, datetime('now', '+30 minutes')
         )`
      )
      .run();
    await db
      .prepare(
        `INSERT INTO payment_orders (
           id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, currency, quantity,
           credits_granted, provider, environment, status, lifecycle_state, fulfillment_state,
           order_flow, purchase_intent_id, checkout_url
         ) VALUES (
           'ord_can_unpaid', 'usr_own_a', 'owner-a@example.test', NULL, 'standard', 24, 2400, 'USD', 1,
           1, 'dodopayments', 'test', 'pending', 'awaiting_payment', 'pending',
           'purchase_first_v1', 'pint_can_1', 'https://checkout.dodopayments.com/session/cks_can_1'
         )`
      )
      .run();
    await db
      .prepare("UPDATE purchase_intents SET order_id = 'ord_can_unpaid' WHERE id = 'pint_can_1'")
      .run();
    await db
      .prepare(
        `INSERT INTO capacity_reservations (
           id, order_id, campaign_id, plan_tier, reserved_humans, status, expires_at
         ) VALUES ('cap_can_1', 'ord_can_unpaid', NULL, 'standard', 15, 'held', datetime('now', '+30 minutes'))`
      )
      .run();

    // Seed a paid order with entitlement for user A
    await db
      .prepare(
        `INSERT INTO payment_orders (
           id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, currency, quantity,
           credits_granted, provider, environment, status, lifecycle_state, paid_at, fulfillment_state, order_flow
         ) VALUES (
           'ord_can_paid', 'usr_own_a', 'owner-a@example.test', NULL, 'basic', 14, 1400, 'USD', 1,
           1, 'dodopayments', 'test', 'paid', 'paid', datetime('now'), 'fulfilled', 'purchase_first_v1'
         )`
      )
      .run();
    await db
      .prepare(
        `INSERT INTO service_entitlements (
           id, order_id, user_id, source_type, plan_tier, amount_cents, currency,
           target_testers, service_days, buffer_days, terms_version, state, hold_state, revision
         ) VALUES (
           'sent_can_paid', 'ord_can_paid', 'usr_own_a', 'dodo_paid', 'basic', 1400, 'USD',
           12, 14, 0, 'v12-2026-11-25', 'available', 'none', 1
         )`
      )
      .run();

    // Seed a review_required order for user A
    await db
      .prepare(
        `INSERT INTO payment_orders (
           id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, currency, quantity,
           credits_granted, provider, environment, status, lifecycle_state, fulfillment_state, order_flow
         ) VALUES (
           'ord_can_review', 'usr_own_a', 'owner-a@example.test', NULL, 'basic', 14, 1400, 'USD', 1,
           1, 'dodopayments', 'test', 'review_required', 'review_required', 'review_required', 'purchase_first_v1'
         )`
      )
      .run();

    // 2a. CSRF missing Origin -> 403
    const noCsrfResp = await worker.fetch(
      new Request(`${ORIGIN}/api/app/purchases/ord_can_unpaid/cancel`, {
        method: "POST",
        headers: { Cookie: authA.cookieHeader }
      }),
      env
    );
    assert.equal(noCsrfResp.status, 403);

    // 2b. Other user attempts to cancel user A's order -> 404 ORDER_NOT_FOUND
    const otherResp = await worker.fetch(
      new Request(`${ORIGIN}/api/app/purchases/ord_can_unpaid/cancel`, {
        method: "POST",
        headers: {
          Origin: ORIGIN,
          Cookie: authB.cookieHeader,
          "X-CSRF-Token": authB.csrf
        }
      }),
      env
    );
    assert.equal(otherResp.status, 404);
    const otherJson = await otherResp.json();
    assert.equal(otherJson.error?.code, "ORDER_NOT_FOUND");

    // 2c. Paid order cannot be canceled -> 409 ORDER_ALREADY_PAID
    const paidResp = await worker.fetch(
      new Request(`${ORIGIN}/api/app/purchases/ord_can_paid/cancel`, {
        method: "POST",
        headers: {
          Origin: ORIGIN,
          Cookie: authA.cookieHeader,
          "X-CSRF-Token": authA.csrf
        }
      }),
      env
    );
    assert.equal(paidResp.status, 409);
    const paidJson = await paidResp.json();
    assert.equal(paidJson.error?.code, "ORDER_ALREADY_PAID");

    // 2d. review_required order cannot be canceled -> 409 ORDER_NOT_CANCELABLE
    const revResp = await worker.fetch(
      new Request(`${ORIGIN}/api/app/purchases/ord_can_review/cancel`, {
        method: "POST",
        headers: {
          Origin: ORIGIN,
          Cookie: authA.cookieHeader,
          "X-CSRF-Token": authA.csrf
        }
      }),
      env
    );
    assert.equal(revResp.status, 409);
    const revJson = await revResp.json();
    assert.equal(revJson.error?.code, "ORDER_NOT_CANCELABLE");

    // 2e. Owner cancels own unpaid pending order -> 200 { ok: true, order_id, status: 'canceled' }
    const okResp = await worker.fetch(
      new Request(`${ORIGIN}/api/app/purchases/ord_can_unpaid/cancel`, {
        method: "POST",
        headers: {
          Origin: ORIGIN,
          Cookie: authA.cookieHeader,
          "X-CSRF-Token": authA.csrf
        }
      }),
      env
    );
    assert.equal(okResp.status, 200);
    const okJson = await okResp.json();
    assert.equal(okJson.ok, true);
    assert.equal(okJson.order_id, "ord_can_unpaid");
    assert.equal(okJson.status, "canceled");

    // Verify DB mutations: payment_orders, purchase_intents, capacity_reservations, audit_logs
    const orderRow = await db.prepare("SELECT status, lifecycle_state, review_reason FROM payment_orders WHERE id = 'ord_can_unpaid'").first();
    assert.equal(orderRow.status, "canceled");
    assert.equal(orderRow.lifecycle_state, "canceled");
    assert.equal(orderRow.review_reason, "customer_canceled_unpaid");

    const intentRow = await db.prepare("SELECT status FROM purchase_intents WHERE id = 'pint_can_1'").first();
    assert.equal(intentRow.status, "cancelled");

    const capRow = await db.prepare("SELECT status FROM capacity_reservations WHERE id = 'cap_can_1'").first();
    assert.equal(capRow.status, "released");

    const auditRow = await db
      .prepare("SELECT event_type, target_id FROM audit_logs WHERE event_type = 'commerce.order_canceled_unpaid' AND target_id = 'ord_can_unpaid'")
      .first();
    assert.ok(auditRow, "Audit event commerce.order_canceled_unpaid must be recorded");

    // 2f. Idempotent repeat cancel on already-canceled order -> 200 { ok: true, order_id, status: 'canceled', already_closed: true }
    const repeatResp = await worker.fetch(
      new Request(`${ORIGIN}/api/app/purchases/ord_can_unpaid/cancel`, {
        method: "POST",
        headers: {
          Origin: ORIGIN,
          Cookie: authA.cookieHeader,
          "X-CSRF-Token": authA.csrf
        }
      }),
      env
    );
    assert.equal(repeatResp.status, 200);
    const repeatJson = await repeatResp.json();
    assert.equal(repeatJson.ok, true);
    assert.equal(repeatJson.order_id, "ord_can_unpaid");
    assert.equal(repeatJson.status, "canceled");
    assert.equal(repeatJson.already_closed, true);
  } finally {
    db.close();
  }
});

// ============================================================================
// 3. GET /app* — Fast /console.html Serving, Link Preload, Strict Security Headers
// ============================================================================

test("HTML-1: GET /app* serves /console.html with Link preload, strict SECURITY_HEADERS, fallback, and zero blocking session write", async () => {
  const db = createMigratedD1();
  try {
    const assets = makeConsoleAssets({ includeConsoleHtml: true });
    const env = makeEnv(db, { ASSETS: assets });
    await seedUser(db, { id: "usr_html_1", email: "html-dev@example.test", emailVerified: 1 });
    const auth = await createAuthedCookie(env, "usr_html_1");

    // Unauthenticated /app AND direct /console.html must redirect to /login (no bypass!)
    const unauthApp = await worker.fetch(new Request(`${ORIGIN}/app`), env);
    assert.equal(unauthApp.status, 302);
    assert.ok(unauthApp.headers.get("Location").includes("/login"));

    const unauthConsoleHtml = await worker.fetch(new Request(`${ORIGIN}/console.html`), env);
    assert.equal(unauthConsoleHtml.status, 302);
    assert.ok(unauthConsoleHtml.headers.get("Location").includes("/login"));

    // Make session idle_expires_at stale and verify GET /app does NOT run UPDATE sessions
    await db
      .prepare("UPDATE sessions SET idle_expires_at = datetime('now', '+600 seconds') WHERE session_hash = ?")
      .bind(auth.sessionHash)
      .run();

    const sessionUpdateSqls = [];
    const origPrepare = db.prepare.bind(db);
    db.prepare = (sql) => {
      if (/UPDATE\s+sessions/i.test(String(sql))) {
        sessionUpdateSqls.push(String(sql));
      }
      return origPrepare(sql);
    };

    for (const routePath of ["/app", "/app/start", "/app/setup/camp_1", "/app/billing", "/app/settings"]) {
      const resp = await worker.fetch(
        new Request(`${ORIGIN}${routePath}`, { headers: { Cookie: auth.cookieHeader } }),
        env
      );
      assert.equal(resp.status, 200, `Expected 200 on ${routePath}`);
      const html = await resp.text();
      assert.ok(html.includes("CONSOLE_SHELL"), `Expected /console.html served on ${routePath}`);
      assert.equal(
        resp.headers.get("Link"),
        "</api/app/boot>; rel=preload; as=fetch; crossorigin=use-credentials",
        `Expected Link preload header on ${routePath}`
      );
      assert.equal(resp.headers.get("Cache-Control"), "no-store");
      assert.equal(resp.headers.get("X-Robots-Tag"), "noindex, nofollow");
      for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
        assert.equal(resp.headers.get(k), v, `Missing or altered security header ${k} on ${routePath}`);
      }
    }
    assert.equal(sessionUpdateSqls.length, 0, "HTML navigation on /app* must NOT write UPDATE sessions");

    // Fallback test when /console.html returns 404 -> falls back cleanly to /v12b-app.html
    const fallbackAssets = makeConsoleAssets({ includeConsoleHtml: false });
    const fallbackEnv = makeEnv(db, { ASSETS: fallbackAssets });
    const fallbackResp = await worker.fetch(
      new Request(`${ORIGIN}/app`, { headers: { Cookie: auth.cookieHeader } }),
      fallbackEnv
    );
    assert.equal(fallbackResp.status, 200);
    const fallbackHtml = await fallbackResp.text();
    assert.ok(fallbackHtml.includes("V12B_SHELL"));
    assert.equal(
      fallbackResp.headers.get("Link"),
      "</api/app/boot>; rel=preload; as=fetch; crossorigin=use-credentials"
    );
  } finally {
    db.close();
  }
});

// ============================================================================
// 4. Campaign Progress Consistency: overview vs /api/app/campaigns/:id/detail
// ============================================================================

test("CONSISTENCY-1: overview and detail agree on service_clock, observed_days, and observed_opt_ins without fabricating legacy evidence", async () => {
  const db = createMigratedD1();
  try {
    const env = makeEnv(db);
    await seedUser(db, { id: "usr_cons_1", email: "cons-dev@example.test", emailVerified: 1 });
    const user = { id: "usr_cons_1", email: "cons-dev@example.test", email_verified: 1, role: "customer" };

    // Case A: Legacy/seeded campaign with accepted setup + assigned/legacy_unverified enrollments ONLY (zero service_windows, zero verified opt-ins)
    await db
      .prepare(
        `INSERT INTO campaigns (
           id, user_id, app_package, app_name, plan_tier, price_usd, payment_status,
           google_group, play_optin_url, group_confirmed, status, current_day, target_days,
           setup_state, delivery_state, provenance
         ) VALUES (
           'camp_legacy_seed_01', 'usr_cons_1', 'com.example.legacyseed', 'Legacy Seed App', 'standard', 24, 'paid',
           'gootester-community@googlegroups.com', 'https://play.google.com/apps/testing/com.example.legacyseed', 1, 'active', 9, 14,
           'ready_for_recruitment', 'recruiting', 'legacy_unverified'
         )`
      )
      .run();
    await db
      .prepare(
        `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, plan_tier, testers_target, duration_days, buffer_days, status)
         VALUES ('ent_leg_1', 'camp_legacy_seed_01', 'usr_cons_1', 'dodo_paid', 'standard', 15, 14, 2, 'active')`
      )
      .run();
    await db
      .prepare(
        `INSERT INTO campaign_setup_reviews (id, campaign_id, group_saved_attested, countries_saved_attested, admin_review_state)
         VALUES ('csr_leg_1', 'camp_legacy_seed_01', 1, 1, 'accepted')`
      )
      .run();
    await db
      .prepare(
        `INSERT INTO human_tester_enrollments (id, campaign_id, participant_ref, enrollment_status, provenance, recorded_at)
         VALUES
           ('hte_leg_1', 'camp_legacy_seed_01', 'tester_unver_1', 'assigned', 'human_attested', datetime('now', '-10 days')),
           ('hte_leg_2', 'camp_legacy_seed_01', 'tester_legacy_2', 'opted_in_verified', 'legacy_unverified', datetime('now', '-10 days'))`
      )
      .run();

    // Case B: Active Rev-2 campaign with active service_window (started 6 days ago) + verified Rev-2 tester observation
    const sixDaysAgoIso = new Date(Date.now() - 6 * 86400_000).toISOString();
    const eightDaysAheadIso = new Date(Date.now() + 8 * 86400_000).toISOString();
    const tenDaysAheadIso = new Date(Date.now() + 10 * 86400_000).toISOString();
    await db
      .prepare(
        `INSERT INTO campaigns (
           id, user_id, app_package, app_name, plan_tier, price_usd, payment_status,
           google_group, play_optin_url, group_confirmed, status, current_day, target_days,
           setup_state, delivery_state, provenance
         ) VALUES (
           'camp_rev2_active_01', 'usr_cons_1', 'com.example.rev2app', 'Rev2 Active App', 'basic', 14, 'paid',
           'gootester-community@googlegroups.com', 'https://play.google.com/apps/testing/com.example.rev2app', 1, 'active', 6, 14,
           'ready_for_recruitment', 'ongoing', 'v12_verified'
         )`
      )
      .run();
    await db
      .prepare(
        `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, plan_tier, testers_target, duration_days, buffer_days, status)
         VALUES ('ent_rev2_1', 'camp_rev2_active_01', 'usr_cons_1', 'dodo_paid', 'basic', 12, 14, 0, 'active')`
      )
      .run();
    await db
      .prepare(
        `INSERT INTO service_windows (
           id, campaign_id, attempt_no, plan_tier, service_days, buffer_days, terms_version,
           status, setup_ready_at, recruitment_started_at, started_at, service_end_at, buffer_end_at
         ) VALUES (
           'sw_rev2_1', 'camp_rev2_active_01', 1, 'basic', 14, 0, 'v12-2026-11-25',
           'active', ?, ?, ?, ?, ?
         )`
      )
      .bind(sixDaysAgoIso, sixDaysAgoIso, sixDaysAgoIso, eightDaysAheadIso, tenDaysAheadIso)
      .run();
    await db
      .prepare(
        `INSERT INTO testers (
           id, pseudonym_alias, status, consent_state, consent_version, consented_at,
           identity_verified, regions_json, device_class, capacity_limit, provenance
         ) VALUES
           ('tes_cons_1', 'ConsTester-1', 'active', 'consented', 'v12a-1', ?, 1, '["US"]', 'android_14', 3, 'operator_verified'),
           ('tes_cons_2', 'ConsTester-Stale', 'active', 'consented', 'v12a-1', ?, 1, '["US"]', 'android_14', 3, 'operator_verified')`
      )
      .bind(sixDaysAgoIso, sixDaysAgoIso)
      .run();
    await db
      .prepare(
        `INSERT INTO tester_assignments (
           id, campaign_id, service_window_id, attempt_no, tester_id, pseudonym_alias, state, assigned_at
         ) VALUES
           ('ta_cons_1', 'camp_rev2_active_01', 'sw_rev2_1', 1, 'tes_cons_1', 'ConsTester-1', 'active_observed', ?),
           ('ta_cons_2', 'camp_rev2_active_01', 'sw_rev2_1', 1, 'tes_cons_2', 'ConsTester-Stale', 'active_observed', ?)`
      )
      .bind(sixDaysAgoIso, sixDaysAgoIso)
      .run();
    // ConsTester-1 has unbroken daily verified observations (Days 0..6); ConsTester-Stale only has a 6-day-old stale event (>48h gap -> fail-closed!)
    for (let d = 6; d >= 0; d -= 1) {
      const obsIso = new Date(Date.now() - d * 86400_000).toISOString();
      await db
        .prepare(
          `INSERT INTO tester_optin_events (
             id, campaign_id, assignment_id, tester_id, event_type, observed_at, source, verification_state, provenance
           ) VALUES (?, 'camp_rev2_active_01', 'ta_cons_1', 'tes_cons_1', ?, ?, 'operator_observed', 'verified_source', 'operator_verified')`
        )
        .bind(`toe_cons_1_d${d}`, d === 6 ? "opt_in" : "participation", obsIso)
        .run();
    }
    await db
      .prepare(
        `INSERT INTO tester_optin_events (
           id, campaign_id, assignment_id, tester_id, event_type, observed_at, source, verification_state, provenance
         ) VALUES (
           'toe_cons_stale_1', 'camp_rev2_active_01', 'ta_cons_2', 'tes_cons_2', 'opt_in', ?, 'operator_observed', 'verified_source', 'operator_verified'
         )`
      )
      .bind(sixDaysAgoIso)
      .run();

    const overview = await getCustomerOverviewV122(env, user);
    assert.equal(overview.ok, true);

    const legacyOv = overview.recent_apps.find((a) => a.campaign_id === "camp_legacy_seed_01");
    const legacyDetail = await getCampaignDetailInternal(env, "camp_legacy_seed_01", { requestingUser: user });
    assert.ok(legacyOv);
    assert.equal(legacyDetail.ok, true);
    // Neither overview nor detail fabricates elapsed days from wall clock on an unverified non-windowed campaign!
    assert.equal(legacyOv.observed_days, null);
    assert.equal(legacyDetail.human_testing.observed_days, null);
    assert.equal(legacyOv.service_clock?.elapsed_days ?? null, legacyDetail.human_testing.service_clock.elapsed_days);
    assert.equal(legacyOv.observed_opt_ins, 0, "legacy_unverified must never count as verified human opt-ins");

    const rev2Ov = overview.recent_apps.find((a) => a.campaign_id === "camp_rev2_active_01");
    const rev2Detail = await getCampaignDetailInternal(env, "camp_rev2_active_01", { requestingUser: user });
    assert.ok(rev2Ov);
    assert.equal(rev2Detail.ok, true);
    assert.equal(rev2Ov.service_state, rev2Detail.campaign.service_state);
    assert.equal(rev2Ov.service_state, "active_testing");
    assert.equal(rev2Ov.observed_days, rev2Detail.human_testing.observed_days);
    assert.equal(rev2Ov.service_clock.elapsed_days, rev2Detail.human_testing.service_clock.elapsed_days);
    assert.equal(rev2Ov.service_clock.started_at, rev2Detail.human_testing.service_clock.started_at);
    assert.equal(rev2Ov.service_clock.service_end_at, rev2Detail.human_testing.service_clock.service_end_at);
    assert.equal(rev2Ov.observed_opt_ins, rev2Detail.human_testing.confirmed_opt_in_count);
    assert.equal(rev2Ov.observed_opt_ins, 1);
  } finally {
    db.close();
  }
});

// ============================================================================
// 4b. V17 Portfolio Summary, Per-App QA Summary & Optional-Tail Graceful Fallback
// ============================================================================

async function seedV17PortfolioFixture(db, userId) {
  const sixDaysAgoIso = new Date(Date.now() - 6 * 86400_000).toISOString();
  const eightDaysAheadIso = new Date(Date.now() + 8 * 86400_000).toISOString();
  await db
    .prepare(
      `INSERT INTO campaigns (
         id, user_id, app_package, app_name, plan_tier, price_usd, payment_status,
         google_group, play_optin_url, group_confirmed, status, current_day, target_days,
         setup_state, delivery_state, provenance
       ) VALUES (
         'camp_v17_pf_01', ?, 'com.example.v17portfolio', 'V17 Portfolio App', 'basic', 14, 'paid',
         'gootester-community@googlegroups.com', 'https://play.google.com/apps/testing/com.example.v17portfolio', 1, 'active', 6, 14,
         'ready_for_recruitment', 'ongoing', 'v12_verified'
       )`
    )
    .bind(userId)
    .run();
  await db
    .prepare(
      `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, plan_tier, testers_target, duration_days, buffer_days, status)
       VALUES ('ent_v17_pf_1', 'camp_v17_pf_01', ?, 'dodo_paid', 'basic', 12, 14, 0, 'active')`
    )
    .bind(userId)
    .run();
  await db
    .prepare(
      `INSERT INTO service_windows (
         id, campaign_id, attempt_no, plan_tier, service_days, buffer_days, terms_version,
         status, setup_ready_at, recruitment_started_at, started_at, service_end_at, buffer_end_at
       ) VALUES ('sw_v17_pf_1', 'camp_v17_pf_01', 1, 'basic', 14, 0, 'v12-2026-11-25', 'active', ?, ?, ?, ?, ?)`
    )
    .bind(sixDaysAgoIso, sixDaysAgoIso, sixDaysAgoIso, eightDaysAheadIso, eightDaysAheadIso)
    .run();
  await db
    .prepare(
      `INSERT INTO testers (
         id, pseudonym_alias, status, consent_state, consent_version, consented_at,
         identity_verified, regions_json, device_class, capacity_limit, provenance
       ) VALUES ('tes_v17_pf_1', 'V17Tester-1', 'active', 'consented', 'v12a-1', ?, 1, '["US"]', 'android_14', 3, 'operator_verified')`
    )
    .bind(sixDaysAgoIso)
    .run();
  await db
    .prepare(
      `INSERT INTO tester_assignments (
         id, campaign_id, service_window_id, attempt_no, tester_id, pseudonym_alias, state, assigned_at
       ) VALUES ('ta_v17_pf_1', 'camp_v17_pf_01', 'sw_v17_pf_1', 1, 'tes_v17_pf_1', 'V17Tester-1', 'active_observed', ?)`
    )
    .bind(sixDaysAgoIso)
    .run();
  for (let d = 6; d >= 0; d -= 1) {
    await db
      .prepare(
        `INSERT INTO tester_optin_events (
           id, campaign_id, assignment_id, tester_id, event_type, observed_at, source, verification_state, provenance
         ) VALUES (?, 'camp_v17_pf_01', 'ta_v17_pf_1', 'tes_v17_pf_1', ?, ?, 'operator_observed', 'verified_source', 'operator_verified')`
      )
      .bind(`toe_v17_pf_d${d}`, d === 6 ? "opt_in" : "participation", new Date(Date.now() - d * 86400_000).toISOString())
      .run();
  }
  // Physical ARM64 lab device with a fresh heartbeat (owner-approved + active)
  await db
    .prepare(
      `INSERT INTO registered_devices (device_id, label, secret_hash, status, owner_approved, last_heartbeat_at)
       VALUES ('dev_v17_pf_arm64', 'ARM64 Lab', 'hash_v17_synthetic', 'active', 1, datetime('now'))`
    )
    .run();
  // 2 verified QA runs (1 measured crash, 2 measured ANRs) + 1 non-verified run that must be excluded
  const runs = [
    ["qr_v17_pf_1", "qj_v17_pf_1", "verified", 1, "measured", 0, "measured"],
    ["qr_v17_pf_2", "qj_v17_pf_2", "verified", 3, "not_measured", 2, "measured"],
    ["qr_v17_pf_3", "qj_v17_pf_3", "pending", 9, "measured", 9, "measured"]
  ];
  for (const [runId, jobId, evidence, crashes, crashStatus, anrs, anrStatus] of runs) {
    await db
      .prepare(
        `INSERT INTO qa_jobs (id, campaign_id, release_id, app_package, status, aggregate_outcome)
         VALUES (?, 'camp_v17_pf_01', NULL, 'com.example.v17portfolio', 'succeeded', 'complete')`
      )
      .bind(jobId)
      .run();
    await db
      .prepare(
        `INSERT INTO qa_runs (
           id, job_id, attempt_no, campaign_id, release_id, device_id, outcome, evidence_status,
           crash_count, crash_status, anr_count, anr_status, started_at, completed_at
         ) VALUES (?, ?, 1, 'camp_v17_pf_01', NULL, 'dev_v17_pf_arm64', 'passed', ?, ?, ?, ?, ?, datetime('now', '-1 hour'), datetime('now'))`
      )
      .bind(runId, jobId, evidence, crashes, crashStatus, anrs, anrStatus)
      .run();
  }
  // Wallet ledger ($2 welcome + $3 admin grant) and one active 5-pack bundle with 4 remaining slots
  await db
    .prepare(
      `INSERT INTO credit_wallet_ledger (id, user_id, delta_cents, entry_type, reference_id)
       VALUES ('cwl_v17_1', ?, 200, 'referral_welcome', 'ref_v17_1'), ('cwl_v17_2', ?, 300, 'admin_grant', 'adm_v17_1')`
    )
    .bind(userId, userId)
    .run();
  await db
    .prepare(
      `INSERT INTO app_credit_bundles (
         id, user_id, bundle_code, plan_tier, total_slots, remaining_slots, discount_pct,
         unit_price_cents, total_amount_cents, wallet_bonus_cents, currency, status, environment
       ) VALUES ('acb_v17_1', ?, 'pack5_standard', 'standard', 5, 4, 20, 2400, 9600, 0, 'USD', 'active', 'test')`
    )
    .bind(userId)
    .run();
}

test("PORTFOLIO-1: overview + HTML boot expose portfolio_summary and per-app qa_summary in ONE batch, separating humans from automated QA", async () => {
  const db = createMigratedD1();
  try {
    const env = makeEnv(db);
    await seedUser(db, { id: "usr_v17_pf", email: "v17-portfolio@example.test", emailVerified: 1 });
    await seedV17PortfolioFixture(db, "usr_v17_pf");
    const user = { id: "usr_v17_pf", email: "v17-portfolio@example.test", email_verified: 1, role: "customer" };

    let batchCalls = 0;
    let maxBatchLen = 0;
    const origBatch = db.batch.bind(db);
    db.batch = async (stmts) => {
      batchCalls += 1;
      maxBatchLen = Math.max(maxBatchLen, stmts.length);
      return origBatch(stmts);
    };

    const overview = await getCustomerOverviewV122(env, user);
    assert.equal(overview.ok, true);
    assert.equal(batchCalls, 1, "overview + optional tail must execute in exactly ONE D1 batch RPC");
    assert.equal(maxBatchLen, 15, "11 required + 4 optional tail SELECTs");

    const app = overview.recent_apps.find((a) => a.campaign_id === "camp_v17_pf_01");
    assert.ok(app);
    assert.deepEqual(Object.keys(app.qa_summary).sort(), ["last_qa_at", "measured_anrs", "measured_crashes", "verified_runs"]);
    assert.equal(app.qa_summary.verified_runs, 2, "only evidence_status=verified runs count");
    assert.equal(app.qa_summary.measured_crashes, 1, "not_measured crash counts must never be summed");
    assert.equal(app.qa_summary.measured_anrs, 2);
    assert.ok(app.qa_summary.last_qa_at);

    const ps = overview.portfolio_summary;
    assert.ok(ps);
    assert.equal(ps.total_verified_human_testers, 1, "only verified consented humans count");
    assert.equal(ps.automated_runs_count_as_human_testers, false);
    assert.equal(ps.wallet_balance_cents, 500);
    assert.equal(ps.wallet_currency, "USD");
    assert.equal(ps.active_bundle_slots, 4);
    assert.equal(ps.active_bundles_count, 1);
    assert.equal(ps.total_qa_runs, 2);
    assert.equal(ps.total_measured_crashes, 1);
    assert.equal(ps.device_lab_online, true);
    assert.ok(ps.device_last_heartbeat_at);
    // Backward-compatible fields preserved
    for (const key of ["counts", "primary_action", "actionable_items", "available_entitlements", "ready_entitlements", "pending_orders", "recent_apps", "total_apps", "as_of"]) {
      assert.ok(key in overview, `overview must preserve ${key}`);
    }

    // /api/app/boot forwards portfolio_summary inside overview
    const auth = await createAuthedCookie(env, "usr_v17_pf");
    const bootResp = await worker.fetch(new Request(`${ORIGIN}/api/app/boot`, { headers: { Cookie: auth.cookieHeader } }), env, {
      waitUntil() {}
    });
    assert.equal(bootResp.status, 200);
    const bootJson = await bootResp.json();
    assert.equal(bootJson.overview.portfolio_summary.wallet_balance_cents, 500);
    assert.equal(bootJson.overview.portfolio_summary.device_lab_online, true);
    assert.equal(bootJson.overview.recent_apps[0].qa_summary.verified_runs, 2);

    // HTML single-RTT boot (getConsoleHtmlBootSingleBatch) carries the same enrichment in ONE batch
    batchCalls = 0;
    maxBatchLen = 0;
    const htmlBoot = await getConsoleHtmlBootSingleBatch(env, auth.sessionHash);
    assert.equal(batchCalls, 1, "HTML boot must stay single-RTT");
    assert.equal(maxBatchLen, 18, "3 session/identity/group + 11 overview + 4 optional tail SELECTs");
    assert.equal(htmlBoot.boot.overview.portfolio_summary.total_verified_human_testers, 1);
    assert.equal(htmlBoot.boot.overview.portfolio_summary.active_bundle_slots, 4);
    assert.equal(htmlBoot.boot.overview.recent_apps[0].qa_summary.measured_anrs, 2);
  } finally {
    db.close();
  }
});

test("PORTFOLIO-2: optional wallet/bundle tables absent (pre-0013) degrade gracefully without failing overview or boot", async () => {
  const db = createMigratedD1();
  try {
    const env = makeEnv(db);
    await seedUser(db, { id: "usr_v17_fb", email: "v17-fallback@example.test", emailVerified: 1 });
    await seedV17PortfolioFixture(db, "usr_v17_fb");
    // Simulate a pre-0013 database: optional tables are missing entirely
    db.prepare("ALTER TABLE credit_wallet_ledger RENAME TO credit_wallet_ledger_absent_v17").run();
    db.prepare("ALTER TABLE app_credit_bundles RENAME TO app_credit_bundles_absent_v17").run();
    const user = { id: "usr_v17_fb", email: "v17-fallback@example.test", email_verified: 1, role: "customer" };

    const overview = await getCustomerOverviewV122(env, user);
    assert.equal(overview.ok, true);
    assert.equal(overview.portfolio_summary.wallet_balance_cents, 0);
    assert.equal(overview.portfolio_summary.active_bundle_slots, 0);
    assert.equal(overview.portfolio_summary.active_bundles_count, 0);
    // Remaining optional queries still succeed individually in the fallback path
    assert.equal(overview.portfolio_summary.total_qa_runs, 2);
    assert.equal(overview.portfolio_summary.device_lab_online, true);
    assert.equal(overview.recent_apps[0].qa_summary.verified_runs, 2);
    assert.equal(overview.portfolio_summary.total_verified_human_testers, 1);

    const auth = await createAuthedCookie(env, "usr_v17_fb");
    const htmlBoot = await getConsoleHtmlBootSingleBatch(env, auth.sessionHash);
    assert.ok(htmlBoot.boot, "HTML boot must still succeed when optional tables are absent");
    assert.equal(htmlBoot.boot.overview.portfolio_summary.wallet_balance_cents, 0);
    assert.equal(htmlBoot.boot.overview.recent_apps.length, 1);

    // No DB.batch at all (mock DB): optional tail still runs statement-by-statement
    const noBatchDb = { prepare: db.prepare.bind(db) };
    const noBatchOverview = await getCustomerOverviewV122({ DB: noBatchDb }, user);
    assert.equal(noBatchOverview.ok, true);
    assert.equal(noBatchOverview.portfolio_summary.total_qa_runs, 2);
    assert.equal(noBatchOverview.portfolio_summary.wallet_balance_cents, 0);
  } finally {
    db.close();
  }
});

// ============================================================================
// 5. Staging vs Production Session Cookie Isolation
// ============================================================================

test("COOKIE-ISO-1: Staging SESSION_COOKIE_NAME isolates staging and production sessions without reading or overwriting", async () => {
  assert.equal(SESSION_COOKIE_NAME, "gootester_session");
  assert.equal(getSessionCookieName({}), "gootester_session");
  assert.equal(getSessionCookieName({ SESSION_COOKIE_NAME: "gootester_session_staging" }), "gootester_session_staging");

  const prodDb = createMigratedD1();
  const stagingDb = createMigratedD1();
  try {
    const prodEnv = makeEnv(prodDb, {
      APP_ENV: "production",
      COOKIE_DOMAIN: ".gootester.com"
    });
    const stagingEnv = makeEnv(stagingDb, {
      APP_ENV: "staging",
      PUBLIC_ORIGIN: "https://staging.gootester.com",
      DASHBOARD_ORIGIN: STAGING_ORIGIN,
      ADMIN_ORIGIN: "https://staging-admin.gootester.com",
      COOKIE_DOMAIN: ".gootester.com",
      SESSION_COOKIE_NAME: "gootester_session_staging",
      ALLOWED_ORIGINS: `https://staging.gootester.com,${STAGING_ORIGIN},https://staging-admin.gootester.com`
    });

    await seedUser(prodDb, { id: "usr_prod_1", email: "prod-user@example.test", emailVerified: 1 });
    await seedUser(stagingDb, { id: "usr_stg_1", email: "staging-user@example.test", emailVerified: 1 });

    // Create sessions in each environment
    const prodSess = await createSessionForUserV12(prodEnv, "usr_prod_1", new Request(`${ORIGIN}/api/auth/login`));
    const stgSess = await createSessionForUserV12(stagingEnv, "usr_stg_1", new Request(`${STAGING_ORIGIN}/api/auth/login`));

    // Staging Set-Cookie headers must ONLY touch gootester_session_staging, NEVER gootester_session
    assert.ok(stgSess.setCookieHeaders.every((h) => h.startsWith("gootester_session_staging=")));
    assert.ok(!stgSess.setCookieHeaders.some((h) => h.startsWith("gootester_session=")));
    assert.ok(prodSess.setCookieHeaders.every((h) => h.startsWith("gootester_session=")));

    // Staging worker ignores production cookie (gootester_session)
    const stgWithProdCookie = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/app/boot`, {
        headers: { Cookie: `gootester_session=${prodSess.rawToken}` }
      }),
      stagingEnv
    );
    assert.equal(stgWithProdCookie.status, 401);

    // Production worker ignores staging cookie (gootester_session_staging)
    const prodWithStgCookie = await worker.fetch(
      new Request(`${ORIGIN}/api/app/boot`, {
        headers: { Cookie: `gootester_session_staging=${stgSess.rawToken}` }
      }),
      prodEnv
    );
    assert.equal(prodWithStgCookie.status, 401);

    // Carrying BOTH cookies simultaneously authenticates each environment cleanly with its own user
    const bothCookies = `gootester_session=${prodSess.rawToken}; gootester_session_staging=${stgSess.rawToken}`;
    const stgOk = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/app/boot`, { headers: { Cookie: bothCookies } }),
      stagingEnv
    );
    assert.equal(stgOk.status, 200);
    assert.equal((await stgOk.json()).user.email, "staging-user@example.test");

    const prodOk = await worker.fetch(
      new Request(`${ORIGIN}/api/app/boot`, { headers: { Cookie: bothCookies } }),
      prodEnv
    );
    assert.equal(prodOk.status, 200);
    assert.equal((await prodOk.json()).user.email, "prod-user@example.test");

    // Logout on staging clears ONLY gootester_session_staging and NEVER overwrites gootester_session
    const stgLogout = await worker.fetch(
      new Request(`${STAGING_ORIGIN}/api/auth/logout`, {
        method: "POST",
        headers: {
          Origin: STAGING_ORIGIN,
          Cookie: bothCookies
        }
      }),
      stagingEnv
    );
    assert.equal(stgLogout.status, 200);
    const logoutCookies = stgLogout.headers.getSetCookie();
    assert.ok(logoutCookies.length >= 1);
    assert.ok(logoutCookies.every((h) => h.startsWith("gootester_session_staging=")));
    assert.ok(!logoutCookies.some((h) => h.startsWith("gootester_session=")));

    // Verify wrangler.toml sets SESSION_COOKIE_NAME ONLY under [env.staging.vars]
    const wranglerContent = fs.readFileSync(path.join(process.cwd(), "wrangler.toml"), "utf8");
    const prodVarsSection = wranglerContent.split("[env.staging]")[0];
    const stagingVarsSection = wranglerContent.split("[env.staging.vars]")[1].split("[env.local]")[0];
    assert.ok(!/SESSION_COOKIE_NAME\s*=/.test(prodVarsSection), "Production [vars] must NOT override SESSION_COOKIE_NAME");
    assert.ok(
      /SESSION_COOKIE_NAME\s*=\s*"gootester_session_staging"/.test(stagingVarsSection),
      "[env.staging.vars] must set SESSION_COOKIE_NAME = \"gootester_session_staging\""
    );
  } finally {
    prodDb.close();
    stagingDb.close();
  }
});

// ============================================================================
// 6. scripts/postbuild_v12b.mjs — Strict CSP Check on dist/console.html
// ============================================================================

test("POSTBUILD-CSP-1: scripts/postbuild_v12b.mjs validates dist/console.html with strict zero-inline CSP", () => {
  const scriptPath = path.join(process.cwd(), "scripts", "postbuild_v12b.mjs");
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "gootester-postbuild-"));
  try {
    const distDir = path.join(tmpRoot, "dist");
    fs.mkdirSync(distDir, { recursive: true });
    const cleanHtml =
      '<!doctype html><html lang="en"><head><link rel="stylesheet" href="/assets/app.css"></head><body><div id="root"></div><script type="module" src="/assets/app.js"></script></body></html>';
    fs.writeFileSync(path.join(distDir, "index.html"), cleanHtml, "utf8");
    fs.writeFileSync(path.join(distDir, "console.html"), cleanHtml, "utf8");

    const okOut = execFileSync(process.execPath, [scriptPath], { cwd: tmpRoot, encoding: "utf8" });
    const okParsed = JSON.parse(okOut.trim());
    assert.equal(okParsed.ok, true);
    assert.equal(okParsed.console_shell, "dist/console.html");
    assert.equal(okParsed.csp_checked, true);

    // Inject inline <script> into dist/console.html -> must fail non-zero!
    fs.writeFileSync(
      path.join(distDir, "console.html"),
      '<!doctype html><html><body><script>alert(1)</script></body></html>',
      "utf8"
    );
    assert.throws(() => {
      execFileSync(process.execPath, [scriptPath], { cwd: tmpRoot, stdio: "pipe" });
    }, /CSP ERROR/);

    // Inject inline style= into dist/console.html -> must fail non-zero!
    fs.writeFileSync(
      path.join(distDir, "console.html"),
      '<!doctype html><html><body><div style="color:red">bad</div></body></html>',
      "utf8"
    );
    assert.throws(() => {
      execFileSync(process.execPath, [scriptPath], { cwd: tmpRoot, stdio: "pipe" });
    }, /CSP ERROR/);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
