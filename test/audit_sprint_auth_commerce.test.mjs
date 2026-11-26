/**
 * Sprint 1–4 Audit Remediation Verification Suite
 * Covers owned backend modules:
 *   - src/lib/payments_dodo.js
 *   - src/lib/commerce_v122.js
 *   - src/lib/promo_codes.js
 *   - src/lib/email_service.js
 *   - src/lib/auth_security.js
 */
import test from "node:test";
import assert from "node:assert/strict";

import { createMigratedD1 } from "./helpers/local_d1.mjs";
import { sha256Hex, signStandardWebhookRaw } from "../src/lib/crypto_utils.js";
import {
  authenticateApiKeyV12,
  bootstrapInitialAdmin,
  buildCorsHeaders,
  buildSessionCookieHeader,
  completeOAuthCallback,
  confirmPasswordReset,
  createScopedApiKey,
  createSessionForUserV12,
  getAuthenticatedUserV12,
  issueAdminStepUpToken,
  loginEmailUser,
  pruneEphemeralSecurityTables,
  registerEmailUser,
  requestPasswordReset,
  sanitizeNextPath,
  startOAuthFlow,
  verifyCsrf,
  verifyEmailOtp,
  verifyEmailToken,
  writeRedactedAuditLog
} from "../src/lib/auth_security.js";
import {
  createDodoCheckoutOrder,
  getPaymentDiscrepancyReport,
  handleDodoWebhook,
  reconcileDodoPayment,
  reconcileOrphanOrders,
  verifyDodoCheckoutReturn
} from "../src/lib/payments_dodo.js";
import {
  adminReconcileOrderV122,
  bindEntitlementToAppV122,
  createPurchaseCheckoutV122,
  createPurchaseIntentV122,
  getCustomerPurchaseDetailV122,
  getOperationalBacklogMetrics,
  previewUnboundPromoV122,
  redeemUnboundPromoV122,
  verifyPurchaseV122
} from "../src/lib/commerce_v122.js";
import {
  createAdminPromo,
  listAdminPromos,
  redeemPromoCode
} from "../src/lib/promo_codes.js";
import {
  sendAuthOtpEmail,
  sendOpsAlertEmail,
  sendTransactionalEmail
} from "../src/lib/email_service.js";

const TEST_ORIGIN = "https://dashboard.gootester.com";
const TEST_WEBHOOK_SECRET = ["whsec_", btoa("synthetic-sprint-audit-whsec-32b")].join("");
const TEST_DODO_API_KEY = ["dodo_test_key_", "sprint_audit_001"].join("");

function makeEnv(db, overrides = {}) {
  return {
    DB: db,
    APP_ENV: "test",
    DODO_ENV: "test",
    DODO_ENVIRONMENT: "test",
    PUBLIC_ORIGIN: "https://gootester.com",
    DASHBOARD_ORIGIN: "https://dashboard.gootester.com",
    ADMIN_ORIGIN: "https://admin.gootester.com",
    COOKIE_DOMAIN: ".gootester.com",
    DODO_PAYMENTS_TEST_API_KEY: TEST_DODO_API_KEY,
    DODO_PAYMENTS_TEST_WEBHOOK_KEY: TEST_WEBHOOK_SECRET,
    DODO_PAYMENTS_API_KEY: TEST_DODO_API_KEY,
    DODO_PAYMENTS_WEBHOOK_KEY: TEST_WEBHOOK_SECRET,
    DODO_PRODUCT_BASIC: "pdt_audit_basic",
    DODO_PRODUCT_STANDARD: "pdt_audit_standard",
    DODO_PRODUCT_PREMIUM: "pdt_audit_premium",
    GOOGLE_CLIENT_ID: "synthetic-google-cid.apps.googleusercontent.com",
    GOOGLE_CLIENT_SECRET: "synthetic-google-secret",
    ...overrides
  };
}

async function seedVerifiedUser(db, { id, email, name = "Audit Dev", role = "customer", password = "StrongPassword#2026!" } = {}) {
  const env = makeEnv(db);
  const reg = await registerEmailUser(env, { email, password, name });
  assert.equal(reg.ok, true);
  const ver = await verifyEmailToken(env, reg.verification_token_for_delivery);
  assert.equal(ver.ok, true);
  let userId = reg.user.id;
  if (id && id !== userId) {
    await db.prepare("UPDATE users SET id = ? WHERE id = ?").bind(id, userId).run().catch(() => {});
    userId = (await db.prepare("SELECT id FROM users WHERE email = ?").bind(email.toLowerCase()).first()).id;
  }
  if (role === "admin") {
    await db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").bind(userId).run();
  }
  const row = await db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first();
  return row;
}

async function seedConsentedTesters(db, count = 30, { capacityLimit = 5, regions = ["US", "KR", "DE"] } = {}) {
  const ts = new Date().toISOString();
  for (let i = 1; i <= count; i++) {
    await db
      .prepare(
        `INSERT INTO testers (
           id, pseudonym_alias, status, consent_state, consent_version, consented_at,
           identity_verified, identity_fingerprint_hash, regions_json, capacity_limit, provenance, created_at, updated_at
         ) VALUES (?, ?, 'active', 'consented', 'v12', ?, 1, ?, ?, ?, 'operator_verified', ?, ?)`
      )
      .bind(
        `tst_aud_${i}_${Math.random().toString(36).slice(2, 6)}`,
        `AuditTester${i}`,
        ts,
        `fp_aud_${i}_${Math.random().toString(36).slice(2, 8)}`,
        JSON.stringify(regions),
        capacityLimit,
        ts,
        ts
      )
      .run();
  }
}

async function createSignedWebhookRequest(payloadObj, { webhookId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}` } = {}) {
  const rawBody = JSON.stringify(payloadObj);
  const nowSec = Math.floor(Date.now() / 1000);
  const sigHeader = await signStandardWebhookRaw(TEST_WEBHOOK_SECRET, webhookId, String(nowSec), rawBody);
  return new Request(`${TEST_ORIGIN}/api/webhooks/dodo`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "webhook-id": webhookId,
      "webhook-timestamp": String(nowSec),
      "webhook-signature": sigHeader
    },
    body: rawBody
  });
}

// ============================================================================
// 1. P0-1: Dodo VAT/Tax-Inclusive Subtotal Resilience, billing_currency,
//    Checkout URL Host Check, Fallback Lookup & Admin Rescue of review_required
// ============================================================================

test("SPRINT-P0-1: Tax-inclusive & USD-settled Dodo payments reconcile cleanly; tampered subtotal still blocks; admin rescues review_required", async () => {
  const db = createMigratedD1();
  const env = makeEnv(db);
  await seedConsentedTesters(db, 30);

  const cust = await seedVerifiedUser(db, { email: "vatbuyer@example.test", name: "VAT Buyer" });
  const admin = await seedVerifiedUser(db, { email: "vatadmin@example.test", name: "VAT Admin", role: "admin" });

  // 1a. createPurchaseCheckoutV122 passes billing_currency: "USD"
  const intent1 = await createPurchaseIntentV122(env, cust, { tier: "standard" });
  assert.equal(intent1.ok, true);
  let capturedV122Body = null;
  const chk1 = await createPurchaseCheckoutV122(
    env,
    cust,
    {
      intent_id: intent1.intent.id,
      revision: intent1.intent.revision,
      terms_version: intent1.intent.quote.terms_version,
      accepted_terms: true
    },
    {
      origin: TEST_ORIGIN,
      idempotencyKey: "idem_vat_v122_01",
      fetchFn: async (_url, init) => {
        capturedV122Body = JSON.parse(init.body);
        return new Response(
          JSON.stringify({ session_id: "cks_vat_1", checkout_url: "https://test.checkout.dodopayments.com/cks_vat_1" }),
          { status: 200 }
        );
      }
    }
  );
  assert.equal(chk1.ok, true);
  assert.equal(capturedV122Body.billing_currency, "USD");

  // Taxed USD payment: 1200 subtotal + 240 VAT = 1440 total_amount -> MUST reconcile cleanly!
  const taxedRes = await reconcileDodoPayment(env, {
    source: "dodo_webhook",
    environment: "test",
    runtimeEnvironment: "test",
    eventId: "evt_vat_taxed_usd",
    eventType: "payment.succeeded",
    paymentPayload: {
      payment_id: "pay_vat_taxed_usd",
      status: "succeeded",
      total_amount: 1440,
      tax: 240,
      currency: "USD",
      product_cart: [{ product_id: "pdt_audit_standard", quantity: 1 }],
      metadata: {
        order_id: chk1.order_id,
        user_id: cust.id,
        order_flow: "purchase_first_v1",
        environment: "test"
      }
    }
  });
  assert.equal(taxedRes.ok, true, JSON.stringify(taxedRes));
  assert.equal(taxedRes.lifecycle_state, "paid");
  assert.ok(taxedRes.entitlement_id);

  // 1b. Localized EUR payment with USD settlement (settlement_amount - settlement_tax === 1200) -> MUST reconcile cleanly!
  const intent2 = await createPurchaseIntentV122(env, cust, { tier: "standard" });
  const chk2 = await createPurchaseCheckoutV122(
    env,
    cust,
    {
      intent_id: intent2.intent.id,
      revision: intent2.intent.revision,
      terms_version: intent2.intent.quote.terms_version,
      accepted_terms: true
    },
    {
      origin: TEST_ORIGIN,
      idempotencyKey: "idem_vat_v122_02",
      fetchFn: async () =>
        new Response(
          JSON.stringify({ session_id: "cks_vat_2", checkout_url: "https://test.checkout.dodopayments.com/cks_vat_2" }),
          { status: 200 }
        )
    }
  );
  const eurSettledRes = await reconcileDodoPayment(env, {
    source: "dodo_webhook",
    environment: "test",
    runtimeEnvironment: "test",
    eventId: "evt_vat_eur_usd",
    eventType: "payment.succeeded",
    paymentPayload: {
      payment_id: "pay_vat_eur_usd",
      status: "succeeded",
      total_amount: 1320,
      currency: "EUR",
      settlement_currency: "USD",
      settlement_amount: 1440,
      settlement_tax: 240,
      product_cart: [{ product_id: "pdt_audit_standard", quantity: 1 }],
      metadata: {
        order_id: chk2.order_id,
        user_id: cust.id,
        order_flow: "purchase_first_v1",
        environment: "test"
      }
    }
  });
  assert.equal(eurSettledRes.ok, true, JSON.stringify(eurSettledRes));
  assert.equal(eurSettledRes.lifecycle_state, "paid");

  // 1c. Tampered subtotal (total_amount 900, tax 240 -> 660 !== 1200) -> MUST route to review_required!
  const intent3 = await createPurchaseIntentV122(env, cust, { tier: "standard" });
  const chk3 = await createPurchaseCheckoutV122(
    env,
    cust,
    {
      intent_id: intent3.intent.id,
      revision: intent3.intent.revision,
      terms_version: intent3.intent.quote.terms_version,
      accepted_terms: true
    },
    {
      origin: TEST_ORIGIN,
      idempotencyKey: "idem_vat_v122_03",
      fetchFn: async () =>
        new Response(
          JSON.stringify({ session_id: "cks_vat_3", checkout_url: "https://test.checkout.dodopayments.com/cks_vat_3" }),
          { status: 200 }
        )
    }
  );
  const tamperedRes = await reconcileDodoPayment(env, {
    source: "dodo_webhook",
    environment: "test",
    runtimeEnvironment: "test",
    eventId: "evt_vat_tampered",
    eventType: "payment.succeeded",
    paymentPayload: {
      payment_id: "pay_vat_rescue_03",
      status: "succeeded",
      total_amount: 900,
      tax: 240,
      currency: "USD",
      product_cart: [{ product_id: "pdt_audit_standard", quantity: 1 }],
      metadata: {
        order_id: chk3.order_id,
        user_id: cust.id,
        order_flow: "purchase_first_v1",
        environment: "test"
      }
    }
  });
  assert.equal(tamperedRes.ok, false);
  assert.equal(tamperedRes.lifecycle_state, "review_required");
  assert.ok(tamperedRes.reasons.includes("AMOUNT_MISMATCH"));

  // Customer verify does NOT override review_required by default
  const custVerifyBlocked = await verifyDodoCheckoutReturn(env, cust, { order_id: chk3.order_id });
  assert.equal(custVerifyBlocked.lifecycle_state, "review_required");

  // Admin rescue via adminReconcileOrderV122 (with forceAuthoritativeRecheck + checkout fallback to GET /payments/:id!)
  const su = await issueAdminStepUpToken(env, admin, { password: "StrongPassword#2026!" });
  const adminReq = new Request("https://admin.gootester.com/api/admin/orders/reconcile", {
    method: "POST",
    headers: { "X-Admin-StepUp-Token": su.stepup_token }
  });
  const calledUrls = [];
  const rescued = await adminReconcileOrderV122(
    env,
    admin,
    adminReq,
    { order_id: chk3.order_id, reason: "Rescue taxed order after authoritative Dodo API recheck" },
    {
      fetchFn: async (url) => {
        const u = String(url);
        calledUrls.push(u);
        if (u.includes("/checkouts/cks_vat_3")) {
          // Simulate session endpoint omitting payment_id -> must fall back to GET /payments/pay_vat_rescue_03!
          return new Response(JSON.stringify({ session_id: "cks_vat_3", payment_id: null }), { status: 200 });
        }
        if (u.includes("/payments/pay_vat_rescue_03")) {
          return new Response(
            JSON.stringify({
              payment_id: "pay_vat_rescue_03",
              status: "succeeded",
              total_amount: 1320,
              tax_amount: 120,
              currency: "USD",
              product_cart: [{ product_id: "pdt_audit_standard", quantity: 1 }],
              metadata: {
                order_id: chk3.order_id,
                user_id: cust.id,
                order_flow: "purchase_first_v1",
                environment: "test"
              }
            }),
            { status: 200 }
          );
        }
        return new Response("{}", { status: 404 });
      }
    }
  );
  assert.equal(rescued.ok, true, JSON.stringify(rescued));
  assert.equal(rescued.lifecycle_state, "paid");
  assert.ok(rescued.entitlement_id);
  assert.ok(calledUrls.some((u) => u.includes("/checkouts/cks_vat_3")));
  assert.ok(calledUrls.some((u) => u.includes("/payments/pay_vat_rescue_03")), "Must fall back to GET /payments/:id");

  // 1d. Legacy createDodoCheckoutOrder passes billing_currency: "USD" & blocks phishing checkout_url host
  await db
    .prepare(
      `INSERT INTO campaigns (id, user_id, app_package, app_name, plan_tier, price_usd, payment_status, status)
       VALUES ('camp_leg_hostchk', ?, 'com.example.hostchk', 'HostChk App', 'basic', 6, 'unpaid', 'draft')`
    )
    .bind(cust.id)
    .run();
  let capturedLegBody = null;
  const evilLegChk = await createDodoCheckoutOrder(
    env,
    cust,
    { campaign_id: "camp_leg_hostchk", plan_tier: "basic" },
    {
      origin: TEST_ORIGIN,
      fetchFn: async (_url, init) => {
        capturedLegBody = JSON.parse(init.body);
        return new Response(
          JSON.stringify({ session_id: "cks_evil_leg", checkout_url: "https://evil-phish.example.com/pay" }),
          { status: 200 }
        );
      }
    }
  );
  assert.equal(capturedLegBody.billing_currency, "USD");
  assert.equal(evilLegChk.ok, false);
  assert.equal(evilLegChk.status, 502);
  assert.equal(evilLegChk.code, "UNAUTHORIZED_CHECKOUT_HOST");

  db.close();
});

// ============================================================================
// 2. P1-2 & P1-7: GRANT_PENDING_REPAIR Self-Heal on Verify + Cron,
//    2-Hour Abandoned Order Expiry & Capacity Reservation Release
// ============================================================================

test("SPRINT-P1-2/7: GRANT_PENDING_REPAIR self-heals on verifyPurchaseV122 & reconcileOrphanOrders; 2h expiry releases capacity holds", async () => {
  const db = createMigratedD1();
  const env = makeEnv(db);
  await seedConsentedTesters(db, 30);

  const cust = await seedVerifiedUser(db, { email: "selfheal@example.test", name: "Self Heal" });

  // Order A: Self-heal via customer verifyPurchaseV122
  const intentA = await createPurchaseIntentV122(env, cust, { tier: "basic" });
  const chkA = await createPurchaseCheckoutV122(
    env,
    cust,
    {
      intent_id: intentA.intent.id,
      revision: intentA.intent.revision,
      terms_version: intentA.intent.quote.terms_version,
      accepted_terms: true
    },
    {
      origin: TEST_ORIGIN,
      idempotencyKey: "idem_heal_verify_01",
      fetchFn: async () =>
        new Response(
          JSON.stringify({ session_id: "cks_heal_a", checkout_url: "https://test.checkout.dodopayments.com/cks_heal_a" }),
          { status: 200 }
        )
    }
  );

  db.setFailureMode((sql) => /INSERT\s+INTO\s+service_entitlements/i.test(sql));
  const whA = await handleDodoWebhook(
    env,
    await createSignedWebhookRequest({
      type: "payment.succeeded",
      data: {
        payment_id: "pay_heal_a",
        status: "succeeded",
        total_amount: 600,
        currency: "USD",
        product_cart: [{ product_id: "pdt_audit_basic", quantity: 1 }],
        metadata: { order_id: chkA.order_id, user_id: cust.id, order_flow: "purchase_first_v1", environment: "test" }
      }
    })
  );
  db.setFailureMode(null);
  assert.equal(whA.code, "GRANT_PENDING_REPAIR");

  // Customer clicks "Check status" -> verifyPurchaseV122 self-heals!
  const verifyHeal = await verifyPurchaseV122(env, cust, chkA.order_id);
  assert.equal(verifyHeal.ok, true);
  assert.equal(verifyHeal.verified, true);
  assert.equal(verifyHeal.grant_ready, true);
  assert.equal(verifyHeal.fulfillment_state, "fulfilled");
  assert.ok(verifyHeal.entitlement?.id);

  // Order B: Self-heal via reconcileOrphanOrders cron sweep
  const intentB = await createPurchaseIntentV122(env, cust, { tier: "basic" });
  const chkB = await createPurchaseCheckoutV122(
    env,
    cust,
    {
      intent_id: intentB.intent.id,
      revision: intentB.intent.revision,
      terms_version: intentB.intent.quote.terms_version,
      accepted_terms: true
    },
    {
      origin: TEST_ORIGIN,
      idempotencyKey: "idem_heal_cron_02",
      fetchFn: async () =>
        new Response(
          JSON.stringify({ session_id: "cks_heal_b", checkout_url: "https://test.checkout.dodopayments.com/cks_heal_b" }),
          { status: 200 }
        )
    }
  );

  db.setFailureMode((sql) => /INSERT\s+INTO\s+service_entitlements/i.test(sql));
  await handleDodoWebhook(
    env,
    await createSignedWebhookRequest({
      type: "payment.succeeded",
      data: {
        payment_id: "pay_heal_b",
        status: "succeeded",
        total_amount: 600,
        currency: "USD",
        product_cart: [{ product_id: "pdt_audit_basic", quantity: 1 }],
        metadata: { order_id: chkB.order_id, user_id: cust.id, order_flow: "purchase_first_v1", environment: "test" }
      }
    })
  );
  db.setFailureMode(null);

  // Order C: Abandoned unpaid order 3 hours old (should expire under default 2h window & release capacity hold!)
  const intentC = await createPurchaseIntentV122(env, cust, { tier: "basic" });
  const chkC = await createPurchaseCheckoutV122(
    env,
    cust,
    {
      intent_id: intentC.intent.id,
      revision: intentC.intent.revision,
      terms_version: intentC.intent.quote.terms_version,
      accepted_terms: true
    },
    {
      origin: TEST_ORIGIN,
      idempotencyKey: "idem_abandoned_3h",
      fetchFn: async () =>
        new Response(
          JSON.stringify({ session_id: "cks_abandoned_3h", checkout_url: "https://test.checkout.dodopayments.com/cks_abandoned_3h" }),
          { status: 200 }
        )
    }
  );
  await db
    .prepare("UPDATE payment_orders SET created_at = datetime('now', '-3 hours') WHERE id = ?")
    .bind(chkC.order_id)
    .run();

  // Order D: Recent unpaid order (20 mins old) -> MUST NOT expire!
  const intentD = await createPurchaseIntentV122(env, cust, { tier: "basic" });
  const chkD = await createPurchaseCheckoutV122(
    env,
    cust,
    {
      intent_id: intentD.intent.id,
      revision: intentD.intent.revision,
      terms_version: intentD.intent.quote.terms_version,
      accepted_terms: true
    },
    {
      origin: TEST_ORIGIN,
      idempotencyKey: "idem_recent_20m",
      fetchFn: async () =>
        new Response(
          JSON.stringify({ session_id: "cks_recent_20m", checkout_url: "https://test.checkout.dodopayments.com/cks_recent_20m" }),
          { status: 200 }
        )
    }
  );
  await db
    .prepare("UPDATE payment_orders SET created_at = datetime('now', '-20 minutes') WHERE id = ?")
    .bind(chkD.order_id)
    .run();

  // Backlog metrics exclude abandoned >60m order C and count recent order D!
  const backlogBefore = await getOperationalBacklogMetrics(env);
  assert.equal(backlogBefore.pending_purchase_first_orders, 1, "Only pending orders within 60m count toward backlog");

  const cronRes = await reconcileOrphanOrders(env, {
    fetchFn: async () => new Response(JSON.stringify({ payment_id: null }), { status: 200 })
  });
  assert.equal(cronRes.ok, true);
  assert.equal(cronRes.repaired, 1, "Cron must repair GRANT_PENDING_REPAIR order B");
  assert.equal(cronRes.expired, 1, "Cron must expire 3h-old unpaid order C under 2h default");

  const entB = await db.prepare("SELECT * FROM service_entitlements WHERE order_id = ?").bind(chkB.order_id).first();
  assert.ok(entB, "Order B entitlement created by cron repair");
  const resC = await db.prepare("SELECT status FROM capacity_reservations WHERE order_id = ?").bind(chkC.order_id).first();
  assert.ok(resC.status === "expired" || resC.status === "released", `Order C capacity hold must be released/expired, got ${resC.status}`);
  const ordD = await db.prepare("SELECT lifecycle_state FROM payment_orders WHERE id = ?").bind(chkD.order_id).first();
  assert.equal(ordD.lifecycle_state, "awaiting_payment", "20m-old order D must stay awaiting_payment");

  db.close();
});

// ============================================================================
// 3. P0-2, P1-3, P1-6: Live vs Test Discrepancy Report + V12.2 Receipts,
//    Cumulative Partial Refunds, refund_state DTO, Bound Capacity Release & Disputes
// ============================================================================

test("SPRINT-P0-2/P1-3/6: Revenue separation, V12.2 receipt counts, cumulative partial refunds, refund_state DTO & dispute.lost/won", async () => {
  const db = createMigratedD1();
  const env = makeEnv(db);
  await seedConsentedTesters(db, 40, { capacityLimit: 8 });

  const cust = await seedVerifiedUser(db, { email: "refunds@example.test", name: "Refund Dev" });

  async function buyAndSettle(tier, keySuffix) {
    const intent = await createPurchaseIntentV122(env, cust, { tier });
    const chk = await createPurchaseCheckoutV122(
      env,
      cust,
      {
        intent_id: intent.intent.id,
        revision: intent.intent.revision,
        terms_version: intent.intent.quote.terms_version,
        accepted_terms: true
      },
      {
        origin: TEST_ORIGIN,
        idempotencyKey: `idem_ref_${keySuffix}`,
        fetchFn: async () =>
          new Response(
            JSON.stringify({ session_id: `cks_${keySuffix}`, checkout_url: `https://test.checkout.dodopayments.com/cks_${keySuffix}` }),
            { status: 200 }
          )
      }
    );
    const amountCents = tier === "basic" ? 600 : tier === "premium" ? 2000 : 1200;
    const productId = tier === "basic" ? "pdt_audit_basic" : tier === "premium" ? "pdt_audit_premium" : "pdt_audit_standard";
    const wh = await handleDodoWebhook(
      env,
      await createSignedWebhookRequest({
        type: "payment.succeeded",
        data: {
          payment_id: `pay_${keySuffix}`,
          status: "succeeded",
          total_amount: amountCents,
          currency: "USD",
          product_cart: [{ product_id: productId, quantity: 1 }],
          metadata: { order_id: chk.order_id, user_id: cust.id, order_flow: "purchase_first_v1", environment: "test" }
        }
      })
    );
    assert.equal(wh.ok, true);
    return { orderId: chk.order_id, entitlementId: wh.entitlement_id, paymentId: `pay_${keySuffix}` };
  }

  // Order 1: Cumulative partial refunds (600 + 600 = 1200) on a BOUND order!
  const o1 = await buyAndSettle("standard", "cum1");
  const bind1 = await bindEntitlementToAppV122(env, cust, o1.entitlementId, {
    app_name: "CumRefund App",
    app_package: "com.example.cumrefund"
  });
  assert.equal(bind1.ok, true);

  // First 50% partial refund -> partially_refunded
  const ref1a = await handleDodoWebhook(
    env,
    await createSignedWebhookRequest({
      type: "refund.succeeded",
      data: { payment_id: o1.paymentId, refund_id: "rf_cum_1", amount: 600, is_partial: true, metadata: { order_id: o1.orderId } }
    })
  );
  assert.equal(ref1a.lifecycle_state, "partially_refunded");

  // Dispute opened -> dispute won MUST preserve partially_refunded on V12.2 order!
  await handleDodoWebhook(
    env,
    await createSignedWebhookRequest({
      type: "dispute.opened",
      data: { payment_id: o1.paymentId, metadata: { order_id: o1.orderId } }
    })
  );
  const dispWon1 = await handleDodoWebhook(
    env,
    await createSignedWebhookRequest({
      type: "dispute.won",
      data: { payment_id: o1.paymentId, metadata: { order_id: o1.orderId } }
    })
  );
  assert.equal(dispWon1.lifecycle_state, "partially_refunded");
  const entAfterWon = await db.prepare("SELECT hold_state FROM service_entitlements WHERE id = ?").bind(o1.entitlementId).first();
  assert.equal(entAfterWon.hold_state, "review_required");

  // Second 50% partial refund (marked is_partial: true by provider) -> cumulative 1200 >= 1200 -> FULL REFUND!
  const ref1b = await handleDodoWebhook(
    env,
    await createSignedWebhookRequest({
      type: "refund.succeeded",
      data: { payment_id: o1.paymentId, refund_id: "rf_cum_2", amount: 600, is_partial: true, metadata: { order_id: o1.orderId } }
    })
  );
  assert.equal(ref1b.lifecycle_state, "refunded");
  assert.equal(ref1b.cumulative_refunded_cents, 1200);

  const ent1After = await db.prepare("SELECT state, hold_state FROM service_entitlements WHERE id = ?").bind(o1.entitlementId).first();
  assert.equal(ent1After.state, "revoked");
  const cap1After = await db.prepare("SELECT status FROM capacity_reservations WHERE order_id = ?").bind(o1.orderId).first();
  assert.equal(cap1After.status, "released", "Bound full refund MUST release capacity reservation");

  // Check buildOrderSummaryDto refund_state is NOT shadowed by entitlement.hold_state = 'none'!
  const detail1 = await getCustomerPurchaseDetailV122(env, cust, o1.orderId);
  assert.equal(detail1.ok, true);
  assert.equal(detail1.order.refund_state, "refunded");

  // Order 2: dispute.lost revokes service_entitlements & releases capacity_reservations!
  const o2 = await buyAndSettle("basic", "displost2");
  const dispLost = await handleDodoWebhook(
    env,
    await createSignedWebhookRequest({
      type: "dispute.lost",
      data: { payment_id: o2.paymentId, metadata: { order_id: o2.orderId } }
    })
  );
  assert.equal(dispLost.ok, true);
  assert.equal(dispLost.entitlement_status, "revoked");
  const ent2After = await db.prepare("SELECT state FROM service_entitlements WHERE id = ?").bind(o2.entitlementId).first();
  assert.equal(ent2After.state, "revoked");
  const cap2After = await db.prepare("SELECT status FROM capacity_reservations WHERE order_id = ?").bind(o2.orderId).first();
  assert.equal(cap2After.status, "released");

  // Order 3: Active test paid V12.2 order + 1 seeded live paid order -> verify live vs test separation & V12.2 receipt counts
  const o3 = await buyAndSettle("premium", "active3");
  await db
    .prepare(
      `INSERT INTO payment_orders (
         id, user_id, user_email, plan_tier, amount_usd, amount_cents, currency, quantity,
         provider, environment, status, lifecycle_state, fulfillment_state, order_flow, paid_at
       ) VALUES ('ord_live_sep_1', ?, ?, 'standard', 12, 1200, 'USD', 1, 'dodopayments', 'live', 'paid', 'paid', 'fulfilled', 'purchase_first_v1', datetime('now'))`
    )
    .bind(cust.id, cust.email)
    .run();
  await db
    .prepare(
      `INSERT INTO order_settlement_receipts (
         id, order_id, user_id, order_flow, source_type, provider, environment, provider_payment_id, amount_cents, currency
       ) VALUES ('osr_live_sep_1', 'ord_live_sep_1', ?, 'purchase_first_v1', 'dodo_paid', 'dodopayments', 'live', 'pay_live_sep_1', 1200, 'USD')`
    )
    .bind(cust.id)
    .run();
  await db
    .prepare(
      `INSERT INTO service_entitlements (
         id, order_id, settlement_receipt_id, user_id, source_type, plan_tier, amount_cents, currency,
         target_testers, service_days, buffer_days, terms_version, state, hold_state, revision
       ) VALUES ('sent_live_sep_1', 'ord_live_sep_1', 'osr_live_sep_1', ?, 'dodo_paid', 'standard', 1200, 'USD', 15, 14, 2, 'v12-2026-11-25', 'available', 'none', 1)`
    )
    .bind(cust.id)
    .run();

  const report = await getPaymentDiscrepancyReport(env);
  assert.equal(report.ok, true);
  assert.equal(report.live_paid_total_cents, 1200);
  assert.equal(report.test_paid_total_cents, 2000);
  assert.equal(report.live_totals_by_currency.length, 1);
  assert.equal(report.test_totals_by_currency.length, 1);
  assert.ok(report.counts.v122_paid_receipts_count >= 2);
  assert.equal(report.paid_without_fulfillment.length, 0);
  assert.equal(report.has_discrepancies, false, JSON.stringify(report.anomalies));
  assert.ok(o3.orderId);

  db.close();
});

// ============================================================================
// 4. P2-3 & P2-5: Binding Edge Cases, Checkout Timeout DTO, Promo Hardening & Admin Union
// ============================================================================

test("SPRINT-P2-3/5: Binding google_group + legacy draft app reuse + expired/released res commit + promo fail-closed & admin union", async () => {
  const db = createMigratedD1();
  const env = makeEnv(db);
  await seedConsentedTesters(db, 30, { capacityLimit: 5, regions: ["US", "KR"] });

  const admin = await seedVerifiedUser(db, { email: "promoadmin@example.test", name: "Promo Admin", role: "admin" });
  const cust = await seedVerifiedUser(db, { email: "bindcust@example.test", name: "Bind Cust" });

  // Custom default_google_group in system_settings
  await db
    .prepare("INSERT OR REPLACE INTO system_settings (key, value) VALUES ('default_google_group', 'qa-group@gootester.com')")
    .run();

  // createAdminPromo rejects <100 discount_pct
  const badPromo = await createAdminPromo(env, admin, { code: "HALF50", discount_pct: 50, max_redemptions: 5 });
  assert.equal(badPromo.ok, false);
  assert.equal(badPromo.status, 422);

  // Create valid 100% promo & redeem via V12.2 unbound promo flow
  const goodPromo = await createAdminPromo(env, admin, { code: "V122UNION100", discount_pct: 100, max_redemptions: 3 });
  assert.equal(goodPromo.ok, true);

  const intent1 = await createPurchaseIntentV122(env, cust, { tier: "basic" });
  const redV122 = await redeemUnboundPromoV122(
    env,
    cust,
    { intent_id: intent1.intent.id, code: "V122UNION100", accepted_terms: true },
    { idempotencyKey: "idem_v122_promo_union_1" }
  );
  assert.equal(redV122.ok, true, JSON.stringify(redV122));

  // Verify listAdminPromos includes V12.2 order_promo_claims in recent_redemptions!
  const adminList = await listAdminPromos(env);
  assert.equal(adminList.ok, true);
  assert.ok(
    adminList.recent_redemptions.some((r) => r.order_id === redV122.order_id && r.flow === "purchase_first_v1"),
    "listAdminPromos must include V12.2 order_promo_claims"
  );

  // Empty allowed_tiers_json = '[]' fails CLOSED in V12.2 promo preview
  const emptyTiersHash = await sha256Hex("EMPTYTIERS100");
  await db
    .prepare(
      `INSERT INTO promo_codes (id, code_hash, code_hint, discount_pct, allowed_tiers_json, max_redemptions, status, created_by)
       VALUES ('prm_empty_tiers', ?, 'EMPT***00', 100, '[]', 5, 'active', ?)`
    )
    .bind(emptyTiersHash, admin.id)
    .run();
  const intentEmpty = await createPurchaseIntentV122(env, cust, { tier: "basic" });
  const emptyPrev = await previewUnboundPromoV122(env, cust, { intent_id: intentEmpty.intent.id, code: "EMPTYTIERS100" });
  assert.equal(emptyPrev.ok, false);
  assert.equal(emptyPrev.code, "PROMO_TIER_NOT_ALLOWED");

  // Reusing same request_key from another payment_order in redeemUnboundPromoV122 returns 409 IDEMPOTENCY_CONFLICT (not 500)
  const dupKeyRes = await redeemUnboundPromoV122(
    env,
    cust,
    { intent_id: intentEmpty.intent.id, code: "V122UNION100", accepted_terms: true },
    { idempotencyKey: "idem_v122_promo_union_1" }
  );
  assert.equal(dupKeyRes.ok, false);
  assert.equal(dupKeyRes.status, 409);
  assert.equal(dupKeyRes.code, "IDEMPOTENCY_CONFLICT");

  // Checkout timeout rollback returns order.payment_state === 'created'
  const intentTo = await createPurchaseIntentV122(env, cust, { tier: "basic" });
  const timeoutRes = await createPurchaseCheckoutV122(
    env,
    cust,
    {
      intent_id: intentTo.intent.id,
      revision: intentTo.intent.revision,
      terms_version: intentTo.intent.quote.terms_version,
      accepted_terms: true
    },
    {
      origin: TEST_ORIGIN,
      idempotencyKey: "idem_timeout_dto_chk",
      fetchFn: async () => {
        throw new Error("Simulated network timeout");
      }
    }
  );
  assert.equal(timeoutRes.status, 504);
  assert.equal(timeoutRes.lifecycle_state, "created");
  assert.equal(timeoutRes.order.payment_state, "created");

  // Bind V12.2 entitlement to a legacy draft with application_id IS NULL while an existing applications row shares the package_id!
  await db
    .prepare(
      `INSERT INTO applications (id, user_id, package_id, display_name, allowed_countries_json, all_countries_required, state)
       VALUES ('app_preexisting_1', ?, 'com.example.legacydraft', 'Preexisting App', '[]', 0, 'active')`
    )
    .bind(cust.id)
    .run();
  await db
    .prepare(
      `INSERT INTO campaigns (id, user_id, application_id, app_package, app_name, plan_tier, payment_status, status, google_group)
       VALUES ('camp_leg_null_app', ?, NULL, 'com.example.legacydraft', 'Legacy Draft App', 'basic', 'unpaid', 'draft', NULL)`
    )
    .bind(cust.id)
    .run();

  // Expire reservation so bind re-commits it when live capacity passes!
  await db
    .prepare("UPDATE capacity_reservations SET status = 'expired', expires_at = '2020-01-01T00:00:00Z' WHERE order_id = ?")
    .bind(redV122.order_id)
    .run();

  const bindRes = await bindEntitlementToAppV122(
    env,
    cust,
    redV122.entitlement_id,
    { existing_campaign_id: "camp_leg_null_app" },
    { idempotencyKey: "idem_bind_leg_draft_1" }
  );
  assert.equal(bindRes.ok, true, JSON.stringify(bindRes));
  assert.equal(bindRes.application_id, "app_preexisting_1", "Must reuse existing applications row by (user_id, package_id)");
  const boundCamp = await db.prepare("SELECT google_group, application_id FROM campaigns WHERE id = 'camp_leg_null_app'").first();
  assert.equal(boundCamp.google_group, "qa-group@gootester.com", "Must populate campaigns.google_group from system_settings");
  assert.equal(boundCamp.application_id, "app_preexisting_1");
  const recommittedCap = await db.prepare("SELECT status FROM capacity_reservations WHERE order_id = ?").bind(redV122.order_id).first();
  assert.equal(recommittedCap.status, "committed", "Expired reservation must re-commit when live capacity passes at bind time");

  // Also test legacy promo_codes.js redeemPromoCode with same-day past ISO expiry (julianday check!)
  const pastSameDayIso = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  const isoExpHash = await sha256Hex("SAMEDAYEXP100");
  await db
    .prepare(
      `INSERT INTO promo_codes (id, code_hash, code_hint, discount_pct, allowed_tiers_json, max_redemptions, status, expires_at, created_by)
       VALUES ('prm_sameday_exp', ?, 'SAME***00', 100, '["basic"]', 5, 'active', ?, ?)`
    )
    .bind(isoExpHash, pastSameDayIso, admin.id)
    .run();
  await db
    .prepare(
      `INSERT INTO campaigns (id, user_id, app_package, app_name, plan_tier, payment_status, status)
       VALUES ('camp_iso_exp', ?, 'com.example.isoexp', 'ISO Exp', 'basic', 'unpaid', 'draft')`
    )
    .bind(cust.id)
    .run();
  const isoExpRes = await redeemPromoCode(env, cust, { campaign_id: "camp_iso_exp", promo_code: "SAMEDAYEXP100" });
  assert.equal(isoExpRes.ok, false);
  assert.equal(isoExpRes.code, "PROMO_EXPIRED");

  db.close();
});

// ============================================================================
// 5. Email Service: Custom replyTo in OTP HTML, sendTransactionalEmail & sendOpsAlertEmail
// ============================================================================

test("SPRINT-EMAIL: OTP uses configured replyTo; sendTransactionalEmail & sendOpsAlertEmail deliver HTML/text & audit", async () => {
  const db = createMigratedD1();
  const sentEmails = [];
  const hooked = [];
  const env = makeEnv(db, {
    EMAIL_FROM: "noreply@gootester.com",
    EMAIL_FROM_NAME: "GOOtester",
    EMAIL_REPLY_TO: "billing@gootester.com",
    OPS_ALERT_EMAIL: "ops@gootester.com",
    EMAIL_DELIVERY_HOOK: async (payload) => hooked.push(payload),
    EMAIL: {
      async send(msg) {
        sentEmails.push(msg);
        return { messageId: `msg_tx_${sentEmails.length}` };
      }
    }
  });

  // 1. OTP email embeds resolved EMAIL_REPLY_TO instead of hardcoded default
  const otpRes = await sendAuthOtpEmail(env, {
    purpose: "verify_email",
    email: "otpreply@example.test",
    otpCode: "123456",
    recipientName: "Reply Tester",
    auditLogger: writeRedactedAuditLog
  });
  assert.equal(otpRes.ok, true);
  assert.ok(sentEmails[0].html.includes("billing@gootester.com"));

  // 2. sendTransactionalEmail delivers clean HTML + plain-text + safe CTA & audits
  const txRes = await sendTransactionalEmail(env, {
    to: "customer@example.test",
    subject: "Payment received for your Standard plan",
    eyebrow: "ORDER RECEIPT",
    heading: "Your Standard testing plan is ready",
    greetingName: "Alex",
    bodyLines: ["Thank you for your order.", "Connect your Android app whenever you are ready."],
    ctaLabel: "Connect App",
    ctaUrl: "https://dashboard.gootester.com/app/plans/owned",
    eventType: "payment.receipt",
    requestId: "req_tx_1",
    auditLogger: writeRedactedAuditLog
  });
  assert.equal(txRes.ok, true);
  assert.equal(txRes.provider, "cloudflare_email_sending");
  assert.equal(txRes.messageId, "msg_tx_2");
  assert.ok(sentEmails[1].html.includes("Connect App"));
  assert.ok(sentEmails[1].text.includes("https://dashboard.gootester.com/app/plans/owned"));
  assert.ok(sentEmails[1].html.includes("billing@gootester.com"));
  assert.equal(hooked.length, 2);

  // 3. sendOpsAlertEmail sends to OPS_ALERT_EMAIL & skips cleanly when unset
  const opsRes = await sendOpsAlertEmail(env, {
    title: "Order entered review_required",
    detail: "Order ord_123 failed subtotal check.",
    severity: "critical",
    category: "review_required",
    href: "/admin/orders",
    requestId: "req_ops_1",
    auditLogger: writeRedactedAuditLog
  });
  assert.equal(opsRes.ok, true);
  assert.equal(sentEmails.length, 3);
  assert.equal(sentEmails[2].to, "ops@gootester.com");
  assert.ok(sentEmails[2].subject.includes("[GOOtester OPS · CRITICAL]"));
  assert.ok(sentEmails[2].html.includes("https://admin.gootester.com/admin/orders"));

  const skipOps = await sendOpsAlertEmail(makeEnv(db), { title: "No recipient configured" });
  assert.equal(skipOps.ok, true);
  assert.equal(skipOps.skipped, true);

  const auditRows = await db
    .prepare("SELECT event_type, outcome FROM audit_logs WHERE event_type = 'email.transactional_delivered'")
    .all();
  assert.equal(auditRows.results.length, 2);

  db.close();
});

// ============================================================================
// 6. Auth Security: Atomic OTP Lockout, Idle Write Throttle, Admin CORS/CSRF,
//    Duplicate Cookie Shadowing, OTP Reset Verifies Email, FORCE_SECURE_COOKIES,
//    account_state Enforcement, sanitizeNextPath & pruneEphemeralSecurityTables
// ============================================================================

test("SPRINT-AUTH: Atomic OTP attempts, throttled session idle writes, admin CORS/CSRF isolation, cookie shadowing, account_state & table pruning", async () => {
  const db = createMigratedD1();
  const env = makeEnv(db);

  // 1. Atomic OTP attempts lockout under parallel wrong guesses
  const reg = await registerEmailUser(env, {
    email: "atomicotp@example.test",
    password: "StrongPassword#2026!",
    name: "Atomic OTP"
  });
  const wrongCode = reg.verification_otp_for_delivery === "000000" ? "111111" : "000000";
  const parallelAttempts = await Promise.all(
    Array.from({ length: 5 }, () => verifyEmailOtp(env, null, { email: "atomicotp@example.test", code: wrongCode }))
  );
  assert.ok(parallelAttempts.some((r) => r.code === "OTP_ATTEMPTS_EXCEEDED"), "5 parallel wrong attempts must lock OTP");
  const validAfterLock = await verifyEmailOtp(env, null, {
    email: "atomicotp@example.test",
    code: reg.verification_otp_for_delivery
  });
  assert.equal(validAfterLock.ok, false, "Locked OTP must reject even the real code");

  // 2. confirmPasswordReset via 6-digit OTP also sets email_verified = 1 on unverified user!
  const resetReq = await requestPasswordReset(env, "atomicotp@example.test");
  assert.equal(resetReq.ok, true);
  const resetConf = await confirmPasswordReset(env, {
    email: "atomicotp@example.test",
    code: resetReq.reset_otp_for_delivery,
    new_password: "NewResetPassword#2026!"
  });
  assert.equal(resetConf.ok, true);
  assert.equal(resetConf.email_verified, 1);
  const loginAfterReset = await loginEmailUser(
    env,
    new Request("https://dashboard.gootester.com/api/auth/login", { method: "POST" }),
    { email: "atomicotp@example.test", password: "NewResetPassword#2026!" }
  );
  assert.equal(loginAfterReset.ok, true, "User verified via password reset OTP must be able to sign in");
  assert.ok(Array.isArray(loginAfterReset.setCookieHeaders) && loginAfterReset.setCookieHeaders.length === 2, "Domain login should emit host-only clear cookie too");

  // 3. Duplicate gootester_session cookie shadowing: valid token still authenticates!
  const validTok = loginAfterReset.setCookieHeader.match(/^gootester_session=([^;]+)/)[1];
  const shadowedReq = new Request("https://dashboard.gootester.com/api/auth/me", {
    headers: { Cookie: `gootester_session=gts_stale_host_only_token_0000000000; gootester_session=${validTok}` }
  });
  const authShadowed = await getAuthenticatedUserV12(shadowedReq, env);
  assert.ok(authShadowed, "Must try all candidate session cookies instead of failing on stale first/last");
  assert.equal(authShadowed.email, "atomicotp@example.test");

  // 4. Throttled idle_expires_at write (no write within 5 mins; refreshes when >5m stale)
  const sessBefore = await db
    .prepare("SELECT session_hash, idle_expires_at FROM sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 1")
    .bind(authShadowed.id)
    .first();
  await getAuthenticatedUserV12(shadowedReq, env);
  const sessFresh = await db
    .prepare("SELECT idle_expires_at FROM sessions WHERE session_hash = ?")
    .bind(sessBefore.session_hash)
    .first();
  assert.equal(sessFresh.idle_expires_at, sessBefore.idle_expires_at, "Fresh session should skip redundant idle UPDATE");

  await db
    .prepare("UPDATE sessions SET idle_expires_at = datetime('now', '+23 hours') WHERE session_hash = ?")
    .bind(sessBefore.session_hash)
    .run();
  const staleBefore = (
    await db.prepare("SELECT idle_expires_at FROM sessions WHERE session_hash = ?").bind(sessBefore.session_hash).first()
  ).idle_expires_at;
  await getAuthenticatedUserV12(shadowedReq, env);
  const staleAfter = (
    await db.prepare("SELECT idle_expires_at FROM sessions WHERE session_hash = ?").bind(sessBefore.session_hash).first()
  ).idle_expires_at;
  assert.notEqual(staleAfter, staleBefore, "Stale (>5m) session idle_expires_at must be refreshed");

  // 5. Admin host CORS & CSRF strict isolation
  const prodEnv = makeEnv(db, { APP_ENV: "production" });
  const adminUrl = new URL("https://admin.gootester.com/api/admin/orders");
  const corsMarketingOnAdmin = buildCorsHeaders(
    new Request(adminUrl.toString(), { headers: { Origin: "https://gootester.com" } }),
    prodEnv
  );
  assert.equal(corsMarketingOnAdmin["Access-Control-Allow-Origin"], undefined);

  const corsAdminOnAdmin = buildCorsHeaders(
    new Request(adminUrl.toString(), { headers: { Origin: "https://admin.gootester.com" } }),
    prodEnv
  );
  assert.equal(corsAdminOnAdmin["Access-Control-Allow-Origin"], "https://admin.gootester.com");

  const csrfMarketingOnAdmin = verifyCsrf(
    new Request(adminUrl.toString(), {
      method: "POST",
      headers: { Origin: "https://gootester.com", Cookie: `gootester_session=${validTok}` }
    }),
    adminUrl,
    prodEnv
  );
  assert.equal(csrfMarketingOnAdmin.ok, false);
  assert.equal(csrfMarketingOnAdmin.code, "CSRF_ORIGIN_DENIED");

  const csrfAdminOnAdmin = verifyCsrf(
    new Request(adminUrl.toString(), {
      method: "POST",
      headers: { Origin: "https://admin.gootester.com", Cookie: `gootester_session=${validTok}` }
    }),
    adminUrl,
    prodEnv
  );
  assert.equal(csrfAdminOnAdmin.ok, true);

  // 6. FORCE_SECURE_COOKIES & sanitizeNextPath export
  const localHttpCookie = buildSessionCookieHeader("gts_local_123", { APP_ENV: "local" }, 3600, "http://localhost:8787/login");
  assert.equal(localHttpCookie.includes("Secure"), false);
  const localForcedCookie = buildSessionCookieHeader(
    "gts_local_123",
    { APP_ENV: "local", FORCE_SECURE_COOKIES: "true" },
    3600,
    "http://localhost:8787/login"
  );
  assert.equal(localForcedCookie.includes("Secure"), true);
  assert.equal(sanitizeNextPath("/app/billing?tab=1"), "/app/billing?tab=1");
  assert.equal(sanitizeNextPath("https://evil.example/phish"), "");

  // 7. account_state = 'suspended' denies session, login, OAuth, and API key auth!
  const apiKeyRes = await createScopedApiKey(env, authShadowed, { scopes: ["ci:read"] });
  assert.equal(apiKeyRes.ok, true);
  await db.prepare("UPDATE users SET account_state = 'suspended' WHERE id = ?").bind(authShadowed.id).run();

  const authSuspended = await getAuthenticatedUserV12(shadowedReq, env);
  assert.equal(authSuspended, null, "Suspended user session must be denied");

  const loginSuspended = await loginEmailUser(
    env,
    new Request("https://dashboard.gootester.com/api/auth/login", { method: "POST" }),
    { email: "atomicotp@example.test", password: "NewResetPassword#2026!" }
  );
  assert.equal(loginSuspended.ok, false);
  assert.equal(loginSuspended.status, 403);
  assert.equal(loginSuspended.code, "ACCOUNT_SUSPENDED");

  const keySuspended = await authenticateApiKeyV12(
    new Request("https://dashboard.gootester.com/api/v1/ci/status", {
      headers: { Authorization: `Bearer ${apiKeyRes.raw_key}` }
    }),
    env,
    { requiredScope: "ci:read" }
  );
  assert.equal(keySuspended.ok, false);
  assert.equal(keySuspended.status, 403);
  assert.equal(keySuspended.code, "ACCOUNT_SUSPENDED");

  const oauthStart = await startOAuthFlow(env, "google", { origin: "https://dashboard.gootester.com" });
  const oauthCbSuspended = await completeOAuthCallback(
    env,
    "google",
    new Request("https://dashboard.gootester.com/api/auth/google/callback", {
      headers: { Cookie: `gootester_oauth_bind=${oauthStart.browser_nonce}` }
    }),
    {
      code: "goog_code_susp",
      state: oauthStart.state,
      origin: "https://dashboard.gootester.com",
      fetchFn: async (u) => {
        if (String(u).includes("oauth2.googleapis.com/token")) {
          return new Response(JSON.stringify({ access_token: "tok_susp" }), { status: 200 });
        }
        return new Response(
          JSON.stringify({ sub: "sub_susp_1", email: "atomicotp@example.test", email_verified: true, name: "Susp" }),
          { status: 200 }
        );
      }
    }
  );
  assert.equal(oauthCbSuspended.ok, false);
  assert.equal(oauthCbSuspended.status, 403);
  assert.equal(oauthCbSuspended.code, "ACCOUNT_SUSPENDED");

  // 8. pruneEphemeralSecurityTables cleans expired rows & expires stale purchase_intents
  await db.prepare("INSERT INTO rate_limits (bucket_key, hit_count, window_start) VALUES ('rl_old', 5, datetime('now', '-3 hours'))").run();
  await db.prepare("INSERT INTO rate_limits (bucket_key, hit_count, window_start) VALUES ('rl_fresh', 1, datetime('now'))").run();
  await db
    .prepare(
      `INSERT INTO auth_tokens (id, user_id, purpose, token_hash, expires_at)
       VALUES ('atok_old', ?, 'verify_email', 'hash_old_tok', datetime('now', '-1 hour'))`
    )
    .bind(authShadowed.id)
    .run();
  await db
    .prepare(
      `INSERT INTO oauth_states (state_hash, provider, code_verifier, browser_binding_hash, expires_at)
       VALUES ('st_old', 'google', 'cv', 'bh', datetime('now', '-1 hour'))`
    )
    .run();
  await db
    .prepare(
      `INSERT INTO sessions (token, session_hash, user_id, expires_at, revoked_at)
       VALUES ('v12:exp_s', 'exp_s', ?, datetime('now', '-1 hour'), NULL)`
    )
    .bind(authShadowed.id)
    .run();
  await db
    .prepare(
      `INSERT INTO idempotency_receipts (id, actor_scope, operation, key, request_digest, status_code, expires_at)
       VALUES ('idr_old', ?, 'bind', 'k1', 'd1', 201, datetime('now', '-1 day'))`
    )
    .bind(authShadowed.id)
    .run();
  await db
    .prepare(
      `INSERT INTO plan_snapshots (id, tier, amount_minor, currency, target_testers, service_days, buffer_days, terms_version)
       VALUES ('ps_prune_1', 'basic', 600, 'USD', 12, 14, 0, 'v12-2026-11-25')`
    )
    .run();
  await db
    .prepare(
      `INSERT INTO purchase_intents (
         id, user_id, plan_tier, plan_snapshot_id, quote_id, amount_cents, currency,
         target_testers, service_days, buffer_days, terms_version, status, revision, expires_at, created_at, updated_at
       ) VALUES (
         'pint_stale_1', ?, 'basic', 'ps_prune_1', 'qt_1', 600, 'USD',
         12, 14, 0, 'v12-2026-11-25', 'consuming', 1, datetime('now', '-3 hours'), datetime('now', '-3 hours'), datetime('now', '-3 hours')
       )`
    )
    .bind(authShadowed.id)
    .run();

  const pruneRes = await pruneEphemeralSecurityTables(env);
  assert.equal(pruneRes.ok, true);
  assert.equal(pruneRes.counts.rate_limits, 1);
  assert.ok(pruneRes.counts.auth_tokens >= 1);
  assert.ok(pruneRes.counts.oauth_states >= 1);
  assert.ok(pruneRes.counts.sessions >= 1);
  assert.equal(pruneRes.counts.idempotency_receipts, 1);
  assert.equal(pruneRes.counts.purchase_intents_expired, 1);

  assert.ok(await db.prepare("SELECT bucket_key FROM rate_limits WHERE bucket_key = 'rl_fresh'").first(), "Fresh rate limit must survive");
  assert.equal(
    (await db.prepare("SELECT status FROM purchase_intents WHERE id = 'pint_stale_1'").first()).status,
    "expired"
  );

  // Verify bootstrapInitialAdmin still works cleanly on active verified admin
  const freshActive = await seedVerifiedUser(db, { email: "boot@example.test", name: "Boot" });
  const boot = await bootstrapInitialAdmin(env, { userId: freshActive.id, approvalRef: "OWNER-AUDIT-OK" });
  assert.equal(boot.ok, true);

  db.close();
});
