/**
 * GOOtester V12 — Dodo Payments Integrity, Authoritative Reconciliation,
 * Atomic Single Fulfillment, Refund/Dispute Lifecycle, Admin Waivers & Discrepancy Reporting.
 */

import {
  decodeUtf8Strict,
  generateRequestId,
  randomOpaqueToken,
  redactValue,
  sha256Hex,
  verifyStandardWebhookRaw
} from "./crypto_utils.js";
import {
  isLocalOrTestEnv,
  requireVerifiedCustomer,
  verifyAdminStepUp,
  writeRedactedAuditLog
} from "./auth_security.js";
import {
  TERMS_VERSION_CURRENT,
  commitOrBlockCapacityOnPayment,
  createPlanSnapshot,
  getPlanAvailability,
  releaseCapacityReservation,
  reserveCapacityForOrder
} from "./human_testers_v12a.js";

export const TERMS_VERSION_V12 = TERMS_VERSION_CURRENT;

function withFetchTimeout(init = {}, ms = 10_000) {
  const base = init && typeof init === "object" ? init : {};
  if (base.signal || typeof AbortSignal === "undefined" || typeof AbortSignal.timeout !== "function") {
    return base;
  }
  return { ...base, signal: AbortSignal.timeout(ms) };
}

const OVERRIDABLE_DISCREPANCY_CODES = new Set([
  "AMOUNT_MISMATCH",
  "EXPECTED_AMOUNT_META_MISMATCH",
  "CURRENCY_MISMATCH",
  "PRODUCT_ID_MISMATCH",
  "QUANTITY_MISMATCH",
  "PLAN_TIER_MISMATCH",
  "PRODUCT_CART_LENGTH_MISMATCH",
  "MISSING_PRODUCT_ID",
  "INVALID_QUANTITY",
  "MISSING_PRODUCT_CART",
  "MULTIPLE_PRODUCTS_NOT_SUPPORTED"
]);

export const PRICING_PLANS_V12 = Object.freeze({
  basic: Object.freeze({
    tier: "basic",
    name: "Basic",
    amount_cents: 600,
    price_cents: 600,
    price_usd: 6,
    currency: "USD",
    quantity: 1,
    testers_target: 12,
    target_testers: 12,
    duration_days: 14,
    service_days: 14,
    buffer_days: 0,
    terms_version: TERMS_VERSION_V12
  }),
  standard: Object.freeze({
    tier: "standard",
    name: "Standard",
    amount_cents: 1200,
    price_cents: 1200,
    price_usd: 12,
    currency: "USD",
    quantity: 1,
    testers_target: 15,
    target_testers: 15,
    duration_days: 14,
    service_days: 14,
    buffer_days: 2,
    terms_version: TERMS_VERSION_V12
  }),
  premium: Object.freeze({
    tier: "premium",
    name: "Premium",
    amount_cents: 2000,
    price_cents: 2000,
    price_usd: 20,
    currency: "USD",
    quantity: 1,
    testers_target: 25,
    target_testers: 25,
    duration_days: 21,
    service_days: 21,
    buffer_days: 3,
    terms_version: TERMS_VERSION_V12
  })
});

export const ORDER_LIFECYCLE_STATES = Object.freeze([
  "created",
  "checkout_pending",
  "awaiting_payment",
  "paid",
  "canceled",
  "expired",
  "failed",
  "refunded",
  "partially_refunded",
  "disputed",
  "review_required"
]);

export const VALID_ORDER_TRANSITIONS = Object.freeze({
  created: new Set(["checkout_pending", "failed", "canceled", "expired"]),
  checkout_pending: new Set(["awaiting_payment", "paid", "failed", "canceled", "expired", "review_required"]),
  awaiting_payment: new Set(["paid", "failed", "canceled", "expired", "review_required"]),
  paid: new Set(["refunded", "partially_refunded", "disputed"]),
  partially_refunded: new Set(["refunded", "disputed"]),
  disputed: new Set(["paid", "refunded", "partially_refunded"]),
  review_required: new Set(["paid", "refunded", "canceled", "failed"]),
  canceled: new Set([]),
  expired: new Set([]),
  failed: new Set([]),
  refunded: new Set([])
});

const MAX_WEBHOOK_BODY_BYTES = 262144; // 256 KB

// ============================================================================
// Settings & Environment Helpers
// ============================================================================

function isNonProductionAppEnv(env = {}) {
  const appEnv = String(env?.APP_ENV || "").trim().toLowerCase();
  return appEnv === "local" || appEnv === "test" || appEnv === "staging";
}

export async function getDodoSettings(env) {
  const map = {
    dodo_mode: isNonProductionAppEnv(env) ? "test" : "live",
    dodo_product_basic: env?.DODO_PRODUCT_BASIC || "",
    dodo_product_standard: env?.DODO_PRODUCT_STANDARD || "",
    dodo_product_premium: env?.DODO_PRODUCT_PREMIUM || ""
  };
  try {
    const res = await env.DB.prepare(
      "SELECT key, value FROM system_settings WHERE key IN ('dodo_mode', 'dodo_product_basic', 'dodo_product_standard', 'dodo_product_premium')"
    ).all();
    for (const row of res?.results || []) {
      if (row.key && typeof row.value === "string" && row.value.trim()) {
        map[row.key] = row.value.trim();
      }
    }
  } catch (_) {}
  return map;
}

export function resolveDodoEnvironment(env = {}, settings = {}) {
  // C03 / P10 Guard: local, test, and staging environments are STRICTLY capped to 'test' (never 'live')!
  if (isNonProductionAppEnv(env)) {
    return "test";
  }
  const explicitEnv = String(env?.DODO_ENV || env?.DODO_ENVIRONMENT || "").trim().toLowerCase();
  if (explicitEnv === "test" || explicitEnv === "live") {
    return explicitEnv;
  }
  const settingMode = String(settings?.dodo_mode || "").trim().toLowerCase();
  if (settingMode === "test" || settingMode === "live") {
    return settingMode;
  }
  return isLocalOrTestEnv(env) ? "test" : "live";
}

export function getDodoApiBase(environment) {
  return environment === "live" ? "https://live.dodopayments.com" : "https://test.dodopayments.com";
}

function getDodoWebhookSecret(env, environment) {
  if (environment === "test" && env?.DODO_PAYMENTS_TEST_WEBHOOK_KEY) {
    return String(env.DODO_PAYMENTS_TEST_WEBHOOK_KEY).trim();
  }
  return String(env?.DODO_PAYMENTS_WEBHOOK_KEY || "").trim();
}

function getDodoApiKey(env, environment) {
  if (environment === "test" && env?.DODO_PAYMENTS_TEST_API_KEY) {
    return String(env.DODO_PAYMENTS_TEST_API_KEY).trim();
  }
  return String(env?.DODO_PAYMENTS_API_KEY || "").trim();
}

function resolveProductIdForTier(tierKey, settings, env) {
  if (tierKey === "basic") return settings.dodo_product_basic || env?.DODO_PRODUCT_BASIC || "";
  if (tierKey === "premium") return settings.dodo_product_premium || env?.DODO_PRODUCT_PREMIUM || "";
  return settings.dodo_product_standard || env?.DODO_PRODUCT_STANDARD || "";
}

function extractPaymentProductAndQuantity(paymentPayload) {
  if (Array.isArray(paymentPayload?.product_cart)) {
    if (paymentPayload.product_cart.length !== 1) {
      return { valid: false, reason: "PRODUCT_CART_LENGTH_MISMATCH" };
    }
    const item = paymentPayload.product_cart[0];
    if (!item || typeof item.product_id !== "string" || !item.product_id.trim()) {
      return { valid: false, reason: "MISSING_PRODUCT_ID" };
    }
    const qty = Number(item.quantity);
    if (!Number.isInteger(qty) || qty < 1) {
      return { valid: false, reason: "INVALID_QUANTITY" };
    }
    return { valid: true, product_id: item.product_id.trim(), quantity: qty };
  }

  if (typeof paymentPayload?.product_id === "string" && paymentPayload.product_id.trim()) {
    const qty = paymentPayload.quantity === undefined ? 1 : Number(paymentPayload.quantity);
    if (!Number.isInteger(qty) || qty < 1) {
      return { valid: false, reason: "INVALID_QUANTITY" };
    }
    return { valid: true, product_id: paymentPayload.product_id.trim(), quantity: qty };
  }

  return { valid: false, reason: "MISSING_PRODUCT_ID" };
}

function extractPaymentAmountCents(paymentPayload) {
  // Authoritative minor-unit integer amount in Dodo Payments API is `total_amount`
  if (Number.isInteger(paymentPayload?.total_amount)) {
    return paymentPayload.total_amount;
  }
  if (Number.isInteger(paymentPayload?.amount_cents)) {
    return paymentPayload.amount_cents;
  }
  return null;
}

function extractPaymentTaxCents(paymentPayload) {
  if (Number.isInteger(paymentPayload?.tax) && paymentPayload.tax >= 0) {
    return paymentPayload.tax;
  }
  if (Number.isInteger(paymentPayload?.tax_amount) && paymentPayload.tax_amount >= 0) {
    return paymentPayload.tax_amount;
  }
  return 0;
}

function isAllowedDodoHostedCheckoutUrl(rawUrl, env = {}) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return false;
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch (_) {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  if (parsed.protocol === "https:") {
    if (host === "dodopayments.com" || host.endsWith(".dodopayments.com")) {
      return true;
    }
    const extraHosts = String(env?.DODO_ALLOWED_CHECKOUT_HOSTS || "")
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean);
    if (extraHosts.includes(host)) {
      return true;
    }
    if (isLocalOrTestEnv(env) && (host === "localhost" || host === "127.0.0.1")) {
      return true;
    }
    return false;
  }
  if (
    parsed.protocol === "http:" &&
    isLocalOrTestEnv(env) &&
    (host === "localhost" || host === "127.0.0.1")
  ) {
    return true;
  }
  return false;
}

// ============================================================================
// Durable Order Creation & External Dodo Checkout (P07, P09)
// ============================================================================

/**
 * Creates an immutable durable payment_orders row (`created -> checkout_pending -> awaiting_payment`)
 * BEFORE calling external Dodo Payments API, passing Idempotency-Key & strict metadata.
 * Blocks creating a new paid checkout if campaign already holds an active entitlement (P09).
 */
export async function createDodoCheckoutOrder(
  env,
  user,
  input = {},
  { origin = "", fetchFn = fetch, clientIp = "0.0.0.0", requestId = null } = {}
) {
  const reqId = requestId || generateRequestId();
  const verifiedCheck = requireVerifiedCustomer(user);
  if (!verifiedCheck.ok) return verifiedCheck;

  // OPS-02: Explicit sales kill-switch (existing orders & support stay available)
  if (String(env?.SALES_ENABLED || "").trim().toLowerCase() === "false") {
    return {
      ok: false,
      status: 503,
      code: "SALES_PAUSED",
      message: "New plan checkout is currently paused by operations. Existing orders and support remain available."
    };
  }

  // PAY-03: Reject client attempts to override server-authoritative amount, currency, or quantity
  const forbiddenPriceOverrides = [
    "amount",
    "amount_cents",
    "amount_usd",
    "price_cents",
    "price_usd",
    "currency",
    "quantity"
  ];
  const overrideErrors = {};
  for (const field of forbiddenPriceOverrides) {
    if (Object.prototype.hasOwnProperty.call(input || {}, field) && input[field] !== undefined) {
      overrideErrors[field] = `Client cannot override server-computed '${field}'.`;
    }
  }
  if (Object.keys(overrideErrors).length > 0) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_CHECKOUT_OVERRIDE",
      field_errors: overrideErrors,
      message: "Server computes plan amount, currency, and quantity from approved plan definitions; client overrides are rejected."
    };
  }

  const campaignId = typeof input.campaign_id === "string" ? input.campaign_id.trim() : "";
  if (!campaignId) {
    return { ok: false, status: 400, code: "CAMPAIGN_ID_REQUIRED", message: "campaign_id is required." };
  }

  // Strict tenant ownership — never trust user_id in request body
  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? AND user_id = ? LIMIT 1")
    .bind(campaignId, user.id)
    .first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", message: "Campaign not found for this account." };
  }

  // Block repeated checkout when campaign already has an active entitlement (P09)
  const activeEntitlement = await env.DB.prepare(
    "SELECT id, source_type, plan_tier, order_id FROM campaign_entitlements WHERE campaign_id = ? AND status = 'active' LIMIT 1"
  ).bind(camp.id).first();

  if (activeEntitlement || camp.payment_status === "paid" || camp.payment_status === "waived_admin") {
    await writeRedactedAuditLog(env, {
      userId: user.id,
      actorType: "user",
      eventType: "payment.duplicate_checkout_blocked",
      targetId: camp.id,
      ipAddress: clientIp,
      requestId: reqId,
      metadata: { existing_entitlement_id: activeEntitlement?.id || null },
      outcome: "denied"
    });
    return {
      ok: false,
      status: 409,
      code: "CAMPAIGN_ALREADY_ENTITLED",
      message: "This campaign already has an active entitlement. Repeated paid checkout is not allowed."
    };
  }

  const requestedTier = typeof input.plan_tier === "string" ? input.plan_tier.trim().toLowerCase() : "";
  const tierKey = PRICING_PLANS_V12[requestedTier]
    ? requestedTier
    : PRICING_PLANS_V12[camp.plan_tier]
      ? camp.plan_tier
      : "standard";
  const plan = PRICING_PLANS_V12[tierKey];

  // PAY-01 / PAY-02: Explicit client Idempotency-Key deduplication & conflict check
  const explicitRequestKey =
    typeof input.idempotency_key === "string" && input.idempotency_key.trim().length >= 8
      ? input.idempotency_key.trim().slice(0, 128)
      : null;
  const requestHash = await sha256Hex(
    JSON.stringify({
      user_id: user.id,
      campaign_id: camp.id,
      plan_tier: plan.tier
    })
  );

  if (explicitRequestKey) {
    const existingByReqKey = await env.DB.prepare(
      `SELECT * FROM payment_orders WHERE user_id = ? AND request_key = ? LIMIT 1`
    )
      .bind(user.id, explicitRequestKey)
      .first();
    if (existingByReqKey) {
      if (existingByReqKey.request_hash === requestHash) {
        const snapPlan = PRICING_PLANS_V12[existingByReqKey.plan_tier] || plan;
        return {
          ok: true,
          status: 200,
          idempotent_replay: true,
          order_id: existingByReqKey.id,
          campaign_id: existingByReqKey.campaign_id,
          plan_tier: existingByReqKey.plan_tier,
          plan_snapshot: {
            id: existingByReqKey.plan_snapshot_id || null,
            tier: existingByReqKey.plan_tier,
            price_cents: existingByReqKey.amount_cents ?? snapPlan.amount_cents,
            amount_cents: existingByReqKey.amount_cents ?? snapPlan.amount_cents,
            currency: existingByReqKey.currency || snapPlan.currency,
            target_testers: existingByReqKey.target_testers_snapshot ?? snapPlan.target_testers,
            service_days: existingByReqKey.service_days_snapshot ?? snapPlan.service_days,
            buffer_days: existingByReqKey.buffer_days_snapshot ?? snapPlan.buffer_days,
            terms_version: existingByReqKey.terms_version || snapPlan.terms_version
          },
          amount_cents: existingByReqKey.amount_cents ?? snapPlan.amount_cents,
          currency: existingByReqKey.currency || snapPlan.currency,
          environment: existingByReqKey.environment,
          session_id: existingByReqKey.dodo_session_id || "",
          checkout_url: existingByReqKey.checkout_url || null,
          lifecycle_state: existingByReqKey.lifecycle_state || "awaiting_payment"
        };
      }
      return {
        ok: false,
        status: 409,
        code: "IDEMPOTENCY_CONFLICT",
        order_id: existingByReqKey.id,
        message: "Idempotency-Key was already used for a different checkout plan or campaign."
      };
    }
  }

  // INV-05 Capacity Sales Gate: verify real consented human tester supply BEFORE creating order/provider checkout!
  let targetCountries = [];
  if (typeof camp.target_countries_json === "string" && camp.target_countries_json.trim()) {
    try {
      const parsedCountries = JSON.parse(camp.target_countries_json);
      if (Array.isArray(parsedCountries)) targetCountries = parsedCountries;
    } catch (_) {}
  }
  const availability = await getPlanAvailability(env, { target_countries: targetCountries });
  const tierAvailability = availability?.plans?.[plan.tier];
  if (!tierAvailability || tierAvailability.purchasable !== true) {
    const blockCode = tierAvailability?.block_reason || "INSUFFICIENT_VERIFIED_TESTER_CAPACITY";
    const blockStatus = blockCode === "SALES_CAPACITY_PAUSED" ? 503 : 409;
    await writeRedactedAuditLog(env, {
      userId: user.id,
      actorType: "user",
      eventType: "payment.checkout_blocked_capacity",
      targetId: camp.id,
      ipAddress: clientIp,
      requestId: reqId,
      metadata: {
        plan_tier: plan.tier,
        required_testers: plan.target_testers,
        available_humans: availability?.roster_summary?.available_humans ?? 0,
        block_reason: blockCode
      },
      outcome: "denied"
    });
    return {
      ok: false,
      status: blockStatus,
      code: blockCode,
      availability,
      message:
        blockCode === "SALES_CAPACITY_PAUSED"
          ? "New plan sales are temporarily paused while capacity is verified."
          : `Verified consented human tester supply (${availability?.roster_summary?.available_humans ?? 0}) is below required ${plan.target_testers} for plan '${plan.tier}'.`
    };
  }

  const settings = await getDodoSettings(env);
  const environment = resolveDodoEnvironment(env, settings);
  const dodoApiKey = getDodoApiKey(env, environment);
  if (!dodoApiKey) {
    return {
      ok: false,
      status: 503,
      code: "PAYMENT_PROVIDER_NOT_CONFIGURED",
      message: "Payment provider credentials are not configured for this environment."
    };
  }

  const productId = resolveProductIdForTier(tierKey, settings, env);
  if (!productId) {
    return {
      ok: false,
      status: 503,
      code: "PAYMENT_PRODUCT_NOT_CONFIGURED",
      message: `Dodo product ID is not configured for plan tier '${tierKey}'.`
    };
  }

  // Immutable contractual plan snapshot (INV-03)
  const snapRes = await createPlanSnapshot(env, plan.tier, { terms_version: plan.terms_version });
  const planSnapshotId = snapRes.ok ? snapRes.snapshot.id : null;

  // Sync draft campaign tier BEFORE locking immutable order snapshot (never after payment!)
  await env.DB.prepare(`
    UPDATE campaigns
    SET plan_tier = ?, price_usd = ?, target_days = ?, buffer_days = ?,
        plan_snapshot_id = ?, terms_version = ?, updated_at = datetime('now')
    WHERE id = ? AND user_id = ? AND payment_status NOT IN ('paid', 'waived_admin')
  `).bind(
    plan.tier,
    plan.price_usd,
    plan.duration_days,
    plan.buffer_days,
    planSnapshotId,
    plan.terms_version,
    camp.id,
    user.id
  ).run();

  const orderId = `ord_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
  const idempotencyKey = explicitRequestKey || `checkout_${orderId}`;

  // Step 1: Persist durable order snapshot BEFORE external API call (created -> checkout_pending, P07, INV-03)
  try {
    await env.DB.prepare(`
      INSERT INTO payment_orders (
        id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, currency, quantity,
        credits_granted, provider, environment, dodo_product_id, status, lifecycle_state,
        plan_snapshot_id, terms_version, target_testers_snapshot, service_days_snapshot, buffer_days_snapshot,
        request_key, request_hash, fulfillment_state
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'dodopayments', ?, ?, 'pending', 'checkout_pending', ?, ?, ?, ?, ?, ?, ?, 'pending')
    `).bind(
      orderId,
      user.id,
      user.email,
      camp.id,
      plan.tier,
      plan.price_usd,
      plan.amount_cents,
      plan.currency,
      plan.quantity,
      environment,
      productId,
      planSnapshotId,
      plan.terms_version,
      plan.target_testers,
      plan.service_days,
      plan.buffer_days,
      explicitRequestKey,
      requestHash
    ).run();
  } catch (err) {
    // Handle concurrent race on identical (user_id, request_key)
    if (explicitRequestKey && String(err?.message || err).includes("UNIQUE")) {
      const raced = await env.DB.prepare(
        "SELECT * FROM payment_orders WHERE user_id = ? AND request_key = ? LIMIT 1"
      ).bind(user.id, explicitRequestKey).first();
      if (raced && raced.request_hash === requestHash) {
        return {
          ok: true,
          status: 200,
          idempotent_replay: true,
          order_id: raced.id,
          campaign_id: raced.campaign_id,
          plan_tier: raced.plan_tier,
          amount_cents: raced.amount_cents,
          currency: raced.currency,
          environment: raced.environment,
          session_id: raced.dodo_session_id || "",
          checkout_url: raced.checkout_url || null,
          lifecycle_state: raced.lifecycle_state || "awaiting_payment"
        };
      }
      return {
        ok: false,
        status: 409,
        code: "IDEMPOTENCY_CONFLICT",
        message: "Idempotency-Key was already used with a different checkout payload."
      };
    }
    throw err;
  }

  // Step 1b: Atomically place temporary capacity hold BEFORE external Dodo checkout call (INV-05, CAM-09)
  const capHold = await reserveCapacityForOrder(
    env,
    {
      order_id: orderId,
      campaign_id: camp.id,
      plan_tier: plan.tier,
      target_countries: targetCountries
    },
    { actorId: user.id, requestId: reqId }
  );
  if (!capHold.ok) {
    await env.DB.prepare(`
      UPDATE payment_orders SET status = 'canceled', lifecycle_state = 'canceled', review_reason = ?
      WHERE id = ? AND lifecycle_state = 'checkout_pending'
    `).bind(capHold.code || "INSUFFICIENT_VERIFIED_TESTER_CAPACITY", orderId).run();
    return {
      ok: false,
      status: capHold.status || 409,
      code: capHold.code || "INSUFFICIENT_VERIFIED_TESTER_CAPACITY",
      availability: capHold.availability,
      message: capHold.error || "Insufficient verified human tester capacity."
    };
  }

  const rawReturnOrigin = String(
    origin || env?.DASHBOARD_ORIGIN || env?.PUBLIC_ORIGIN || "https://dashboard.gootester.com"
  ).replace(/\/+$/, "");
  const returnOrigin =
    rawReturnOrigin === "https://gootester.com" || rawReturnOrigin === "https://www.gootester.com"
      ? String(env?.DASHBOARD_ORIGIN || "https://dashboard.gootester.com").replace(/\/+$/, "")
      : rawReturnOrigin;
  const returnUrl = `${returnOrigin}/app?checkout=return&order_id=${encodeURIComponent(orderId)}`;
  const apiBase = getDodoApiBase(environment);

  let dodoResp;
  try {
    dodoResp = await fetchFn(`${apiBase}/checkouts`, withFetchTimeout({
      method: "POST",
      headers: {
        Authorization: `Bearer ${dodoApiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey
      },
      body: JSON.stringify({
        product_cart: [{ product_id: productId, quantity: plan.quantity }],
        billing_currency: plan.currency || "USD",
        customer: { email: user.email, name: user.name },
        return_url: returnUrl,
        metadata: {
          order_id: orderId,
          user_id: user.id,
          campaign_id: camp.id,
          plan_tier: plan.tier,
          terms_version: plan.terms_version,
          target_testers: String(plan.target_testers),
          service_days: String(plan.service_days),
          buffer_days: String(plan.buffer_days),
          expected_amount_cents: String(plan.amount_cents),
          currency: plan.currency,
          environment
        }
      })
    }));
  } catch (_) {
    // Ambiguous network timeout (P07): keep durable order in `checkout_pending` for safe reconciliation!
    await writeRedactedAuditLog(env, {
      userId: user.id,
      actorType: "user",
      eventType: "payment.checkout_timeout",
      targetId: orderId,
      ipAddress: clientIp,
      requestId: reqId,
      metadata: { campaign_id: camp.id, environment, lifecycle_state: "checkout_pending" },
      outcome: "error"
    });
    return {
      ok: false,
      status: 504,
      code: "CHECKOUT_PROVIDER_TIMEOUT",
      order_id: orderId,
      campaign_id: camp.id,
      lifecycle_state: "checkout_pending",
      message: "Payment provider timed out. Order has been durably recorded for safe reconciliation."
    };
  }

  const dodoJson = await dodoResp.json().catch(() => ({}));
  if (!dodoResp.ok || typeof dodoJson?.checkout_url !== "string") {
    await env.DB.prepare(`
      UPDATE payment_orders
      SET status = 'failed', lifecycle_state = 'failed'
      WHERE id = ? AND lifecycle_state = 'checkout_pending'
    `).bind(orderId).run();
    await releaseCapacityReservation(env, orderId, "CHECKOUT_PROVIDER_ERROR").catch(() => {});

    await writeRedactedAuditLog(env, {
      userId: user.id,
      actorType: "user",
      eventType: "payment.checkout_provider_error",
      targetId: orderId,
      ipAddress: clientIp,
      requestId: reqId,
      metadata: { http_status: dodoResp.status, environment },
      outcome: "error"
    });
    return {
      ok: false,
      status: 502,
      code: "CHECKOUT_PROVIDER_ERROR",
      order_id: orderId,
      lifecycle_state: "failed",
      message: "Unable to initialize checkout session with payment provider."
    };
  }

  if (!isAllowedDodoHostedCheckoutUrl(dodoJson.checkout_url, env)) {
    await env.DB.prepare(`
      UPDATE payment_orders
      SET status = 'review_required', lifecycle_state = 'review_required', review_reason = 'UNAUTHORIZED_CHECKOUT_HOST'
      WHERE id = ? AND lifecycle_state = 'checkout_pending'
    `).bind(orderId).run();
    await releaseCapacityReservation(env, orderId, "UNAUTHORIZED_CHECKOUT_HOST").catch(() => {});

    await writeRedactedAuditLog(env, {
      userId: user.id,
      actorType: "system",
      eventType: "payment.unauthorized_checkout_url_rejected",
      targetId: orderId,
      ipAddress: clientIp,
      requestId: reqId,
      metadata: { environment },
      outcome: "denied"
    });
    return {
      ok: false,
      status: 502,
      code: "UNAUTHORIZED_CHECKOUT_HOST",
      order_id: orderId,
      lifecycle_state: "review_required",
      message: "Provider returned an unapproved checkout host. Redirect was blocked for your security."
    };
  }

  const sessionId = typeof dodoJson.session_id === "string" ? dodoJson.session_id.trim() : "";

  // Conditional transition: never downgrade if a webhook already settled this order mid-flight!
  await env.DB.prepare(`
    UPDATE payment_orders
    SET dodo_session_id = COALESCE(NULLIF(?, ''), dodo_session_id),
        checkout_url = ?,
        lifecycle_state = CASE WHEN lifecycle_state = 'checkout_pending' THEN 'awaiting_payment' ELSE lifecycle_state END
    WHERE id = ?
  `).bind(sessionId, dodoJson.checkout_url, orderId).run();

  const updatedOrder = await env.DB.prepare("SELECT lifecycle_state, status FROM payment_orders WHERE id = ? LIMIT 1")
    .bind(orderId)
    .first();

  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "user",
    eventType: "payment.checkout_created",
    targetId: orderId,
    ipAddress: clientIp,
    requestId: reqId,
    metadata: {
      campaign_id: camp.id,
      plan_tier: plan.tier,
      amount_cents: plan.amount_cents,
      currency: plan.currency,
      environment,
      dodo_session_id: sessionId
    },
    outcome: "success"
  });

  return {
    ok: true,
    status: 201,
    order_id: orderId,
    campaign_id: camp.id,
    plan_tier: plan.tier,
    plan_snapshot: {
      id: planSnapshotId,
      tier: plan.tier,
      price_cents: plan.price_cents,
      amount_cents: plan.amount_cents,
      currency: plan.currency,
      target_testers: plan.target_testers,
      service_days: plan.service_days,
      buffer_days: plan.buffer_days,
      terms_version: plan.terms_version
    },
    reservation_id: capHold.reservation?.id || null,
    reservation_expires_at: capHold.reservation?.expires_at || null,
    amount_cents: plan.amount_cents,
    currency: plan.currency,
    environment,
    session_id: sessionId,
    checkout_url: dodoJson.checkout_url,
    lifecycle_state: updatedOrder?.lifecycle_state || "awaiting_payment"
  };
}

// ============================================================================
// Server-to-Server Authoritative Dodo Lookup
// ============================================================================

async function fetchAuthoritativeDodoPayment(
  env,
  environment,
  { sessionId = "", paymentId = "", subscriptionId = "" },
  fetchFn = fetch
) {
  const apiKey = getDodoApiKey(env, environment);
  if (!apiKey) {
    return { ok: false, retryable: true, code: "PAYMENT_API_KEY_MISSING" };
  }
  const apiBase = getDodoApiBase(environment);
  let resolvedPaymentId = paymentId;
  let resolvedSubscriptionId = subscriptionId;
  let sessionObj = null;

  // Prefer session lookup first when sessionId is present to bind payment/subscription to stored checkout session
  if (sessionId) {
    let sessResp;
    try {
      sessResp = await fetchFn(`${apiBase}/checkouts/${encodeURIComponent(sessionId)}`, withFetchTimeout({
        method: "GET",
        headers: { Authorization: `Bearer ${apiKey}` }
      }));
    } catch (_) {
      return { ok: false, retryable: true, code: "PROVIDER_SESSION_LOOKUP_TIMEOUT" };
    }

    if (sessResp.status >= 500 || sessResp.status === 429) {
      return { ok: false, retryable: true, code: "PROVIDER_SESSION_LOOKUP_RETRYABLE" };
    }
    if (sessResp.ok) {
      const sessData = await sessResp.json().catch(() => ({}));
      sessionObj = sessData;
      const sessPayId = typeof sessData?.payment_id === "string" ? sessData.payment_id.trim() : "";
      const sessSubId = typeof sessData?.subscription_id === "string" ? sessData.subscription_id.trim() : "";
      if (sessPayId) resolvedPaymentId = sessPayId;
      if (sessSubId) resolvedSubscriptionId = sessSubId;
      if (!resolvedPaymentId && !resolvedSubscriptionId) {
        return {
          ok: true,
          settled: false,
          payment: null,
          session: sessData
        };
      }
    }
  }

  // BP-01: Support Dodo Subscription checkouts when checkout returns subscription_id without immediate payment_id
  if (!resolvedPaymentId && resolvedSubscriptionId) {
    let subResp;
    try {
      subResp = await fetchFn(`${apiBase}/subscriptions/${encodeURIComponent(resolvedSubscriptionId)}`, withFetchTimeout({
        method: "GET",
        headers: { Authorization: `Bearer ${apiKey}` }
      }));
    } catch (_) {
      return { ok: false, retryable: true, code: "PROVIDER_SUBSCRIPTION_LOOKUP_TIMEOUT" };
    }
    if (subResp.status >= 500 || subResp.status === 429) {
      return { ok: false, retryable: true, code: "PROVIDER_SUBSCRIPTION_LOOKUP_RETRYABLE" };
    }
    if (!subResp.ok) {
      return { ok: false, retryable: false, code: "PROVIDER_SUBSCRIPTION_NOT_FOUND" };
    }
    const sub = await subResp.json().catch(() => null);
    if (!sub || typeof sub !== "object") {
      return { ok: false, retryable: false, code: "PROVIDER_SUBSCRIPTION_MALFORMED" };
    }
    const subStatus = String(sub.status || "").trim().toLowerCase();
    const isSubActive = subStatus === "active";
    const subPayId =
      (typeof sub.payment_id === "string" && sub.payment_id.trim()) ||
      (typeof sub.latest_payment_id === "string" && sub.latest_payment_id.trim()) ||
      `subpay_${resolvedSubscriptionId}`;
    const normalizedPayment = isSubActive
      ? {
          payment_id: subPayId,
          subscription_id: resolvedSubscriptionId,
          status: "succeeded",
          subscription_status: subStatus,
          total_amount: sub.recurring_pre_tax_amount ?? sub.amount ?? sub.total_amount ?? null,
          currency: sub.currency || "USD",
          product_id: sub.product_id || null,
          customer: sub.customer || null,
          metadata: sub.metadata || sessionObj?.metadata || {},
          current_period_start: sub.previous_billing_date || sub.created_at || null,
          current_period_end: sub.next_billing_date || null,
        }
      : null;
    return {
      ok: true,
      settled: isSubActive,
      is_subscription: true,
      subscription: sub,
      payment: normalizedPayment,
      session: sessionObj
    };
  }

  if (!resolvedPaymentId) {
    return { ok: true, settled: false, payment: null };
  }

  let payResp;
  try {
    payResp = await fetchFn(`${apiBase}/payments/${encodeURIComponent(resolvedPaymentId)}`, withFetchTimeout({
      method: "GET",
      headers: { Authorization: `Bearer ${apiKey}` }
    }));
  } catch (_) {
    return { ok: false, retryable: true, code: "PROVIDER_PAYMENT_LOOKUP_TIMEOUT" };
  }

  if (payResp.status >= 500 || payResp.status === 429) {
    return { ok: false, retryable: true, code: "PROVIDER_PAYMENT_LOOKUP_RETRYABLE" };
  }
  if (!payResp.ok) {
    return { ok: false, retryable: false, code: "PROVIDER_PAYMENT_NOT_FOUND" };
  }

  const payment = await payResp.json().catch(() => null);
  if (!payment || typeof payment !== "object") {
    return { ok: false, retryable: false, code: "PROVIDER_PAYMENT_MALFORMED" };
  }

  return { ok: true, settled: payment.status === "succeeded", payment, session: sessionObj };
}

// ============================================================================
// Shared Authoritative Reconciliation Service (P01 - P10)
// ============================================================================

async function recordOrCheckPaymentEvent(env, { environment, eventId, eventType, orderId, dodoPaymentId, payloadSha256, payloadObj }) {
  if (!eventId) return { duplicate: false, rowId: null };

  const rowId = `pevt_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
  const redactedPayload = JSON.stringify(redactValue(payloadObj || {}));

  const insertRes = await env.DB.prepare(`
    INSERT INTO payment_events (
      id, provider, environment, event_id, event_type, order_id, dodo_payment_id,
      payload_sha256, payload_redacted_json, process_status
    ) VALUES (?, 'dodopayments', ?, ?, ?, ?, ?, ?, ?, 'received')
    ON CONFLICT(provider, environment, event_id) DO NOTHING
  `).bind(
    rowId,
    environment,
    eventId,
    eventType,
    orderId || null,
    dodoPaymentId || null,
    payloadSha256,
    redactedPayload
  ).run();

  if (Number(insertRes?.meta?.changes || 0) === 0) {
    const existing = await env.DB.prepare(`
      SELECT id, process_status, payload_sha256 FROM payment_events
      WHERE provider = 'dodopayments' AND environment = ? AND event_id = ?
      LIMIT 1
    `).bind(environment, eventId).first();

    // PAY-09: Same provider event_id arriving with a DIFFERENT payload digest -> conflict/review, never silent dedupe!
    if (existing && existing.payload_sha256 && payloadSha256 && existing.payload_sha256 !== payloadSha256) {
      await env.DB.prepare(
        "UPDATE payment_events SET process_status = 'review_required' WHERE id = ?"
      ).bind(existing.id).run();
      return {
        duplicate: false,
        digestConflict: true,
        rowId: existing.id,
        process_status: "review_required"
      };
    }

    // Allow reprocessing if previous attempt failed transiently (`retryable_error` or `received`)
    if (existing && existing.process_status !== "retryable_error" && existing.process_status !== "received") {
      return { duplicate: true, rowId: existing.id, process_status: existing.process_status };
    }
    return { duplicate: false, rowId: existing?.id || null };
  }

  return { duplicate: false, rowId };
}

async function markPaymentEventStatus(env, rowId, status, orderId = null, dodoPaymentId = null) {
  if (!rowId) return;
  await env.DB.prepare(`
    UPDATE payment_events
    SET process_status = ?,
        order_id = COALESCE(?, order_id),
        dodo_payment_id = COALESCE(?, dodo_payment_id)
    WHERE id = ?
  `).bind(status, orderId, dodoPaymentId, rowId).run();
}

async function markOrderReviewRequired(
  env,
  orderId,
  reasonCode,
  { clientIp, requestId, actorType, userId, details = {}, dodoPaymentId = null } = {}
) {
  await env.DB.prepare(`
    UPDATE payment_orders
    SET status = 'review_required',
        lifecycle_state = 'review_required',
        review_reason = ?,
        dodo_payment_id = COALESCE(dodo_payment_id, ?)
    WHERE id = ? AND status NOT IN ('paid', 'refunded', 'partially_refunded', 'disputed')
  `).bind(String(reasonCode).slice(0, 240), dodoPaymentId || null, orderId).run();

  await writeRedactedAuditLog(env, {
    userId: userId || null,
    actorType: actorType || "reconciler",
    eventType: "payment.review_required",
    targetId: orderId,
    ipAddress: clientIp || "0.0.0.0",
    requestId,
    metadata: { reason: reasonCode, ...details },
    outcome: "review_required"
  });
}

/**
 * Shared reconciliation service used by webhooks, browser return verification, and periodic orphan jobs.
 * Enforces strict metadata & snapshot matching, environment isolation, atomic single fulfillment,
 * and refund/dispute state transitions without deleting historical QA evidence.
 */
export async function reconcileDodoPayment(env, input, fetchFn = fetch) {
  const requestId = input?.requestId || generateRequestId();
  const clientIp = input?.clientIp || "0.0.0.0";
  const source = input?.source || "reconciler";
  const settings = await getDodoSettings(env);
  const runtimeEnv = input?.runtimeEnvironment || resolveDodoEnvironment(env, settings);
  const eventEnv = input?.environment || runtimeEnv;
  const eventType = String(input?.eventType || "").trim();
  const eventId = typeof input?.eventId === "string" && input.eventId.trim() ? input.eventId.trim() : null;
  const rawPayloadObj = input?.rawEvent || input?.paymentPayload || {};
  const payloadSha256 =
    input?.payloadSha256 || (await sha256Hex(JSON.stringify(rawPayloadObj)));

  const initialData = input?.paymentPayload || rawPayloadObj?.data || {};
  const initialMeta = initialData?.metadata || {};
  const initialOrderId =
    (typeof input?.expectedOrderId === "string" && input.expectedOrderId.trim()) ||
    (typeof initialMeta?.order_id === "string" ? initialMeta.order_id.trim() : "");
  const initialPaymentId =
    typeof initialData?.payment_id === "string"
      ? initialData.payment_id.trim()
      : typeof initialData?.id === "string"
        ? initialData.id.trim()
        : "";

  // 1. Append-only event receipt with idempotent deduplication
  const eventRec = await recordOrCheckPaymentEvent(env, {
    environment: eventEnv,
    eventId,
    eventType: eventType || "verify_lookup",
    orderId: initialOrderId || null,
    dodoPaymentId: initialPaymentId || null,
    payloadSha256,
    payloadObj: rawPayloadObj
  });

  if (eventRec.digestConflict) {
    await writeRedactedAuditLog(env, {
      actorType: source,
      eventType: "payment.event_digest_mismatch",
      targetId: initialOrderId || eventId || "unknown",
      ipAddress: clientIp,
      requestId,
      metadata: { event_id: eventId, environment: eventEnv },
      outcome: "review_required"
    });
    return {
      ok: false,
      status: 409,
      code: "EVENT_DIGEST_MISMATCH",
      lifecycle_state: "review_required",
      message: "Duplicate provider event_id received with a conflicting payload digest; routed to manual review."
    };
  }

  if (eventRec.duplicate) {
    return {
      ok: true,
      status: 200,
      deduplicated: true,
      process_status: eventRec.process_status
    };
  }

  // OPS-03: Maintenance fulfillment pause — signed event is ALREADY durably persisted in payment_events inbox
  // so no provider notification is lost; return retry-safe 503 for automatic provider/reconciler replay.
  if (String(env?.PAYMENT_FULFILLMENT_PAUSED || "").trim().toLowerCase() === "true") {
    await markPaymentEventStatus(env, eventRec.rowId, "retryable_error", initialOrderId || null, initialPaymentId || null);
    return {
      ok: false,
      status: 503,
      retryable: true,
      event_recorded: Boolean(eventRec.rowId),
      code: "PAYMENT_FULFILLMENT_PAUSED",
      message: "Payment fulfillment is temporarily paused for maintenance; event durably stored in inbox for safe replay."
    };
  }

  // 2. Handle Refund events (P08)
  if (eventType === "refund.succeeded") {
    const refundOrderId = typeof initialMeta?.order_id === "string" ? initialMeta.order_id.trim() : "";
    const refundPaymentId = typeof initialData?.payment_id === "string" ? initialData.payment_id.trim() : "";
    const order = refundOrderId
      ? await env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? LIMIT 1").bind(refundOrderId).first()
      : refundPaymentId
        ? await env.DB.prepare(
            "SELECT * FROM payment_orders WHERE provider = 'dodopayments' AND environment = ? AND dodo_payment_id = ? LIMIT 1"
          ).bind(eventEnv, refundPaymentId).first()
        : null;

    if (!order) {
      await markPaymentEventStatus(env, eventRec.rowId, "unmatched_order");
      return { ok: true, status: 200, settled: false, lifecycle_state: "unmatched_order" };
    }
    if (order.environment !== eventEnv) {
      await markPaymentEventStatus(env, eventRec.rowId, "review_required", order.id, refundPaymentId);
      return { ok: false, status: 409, code: "ENVIRONMENT_MISMATCH", message: "Refund environment does not match order." };
    }
    const curState = order.lifecycle_state || order.status;
    if (!["paid", "partially_refunded", "disputed"].includes(curState)) {
      await markPaymentEventStatus(env, eventRec.rowId, "ignored_invalid_state", order.id, refundPaymentId);
      return { ok: true, status: 200, ignored: true, order_id: order.id, lifecycle_state: curState };
    }

    const refundAmount =
      Number.isInteger(initialData?.amount) && initialData.amount > 0 ? initialData.amount : null;
    const expectedOrderAmountCents = Number.isInteger(order.amount_cents)
      ? order.amount_cents
      : Math.round(Number(order.amount_usd || 0) * 100);

    // Track cumulative partial refunds across prior processed refund.succeeded events (P1-3)
    let priorRefundedCents = 0;
    try {
      const priorRefundEvents = await env.DB.prepare(`
        SELECT id, payload_redacted_json
        FROM payment_events
        WHERE order_id = ?
          AND event_type = 'refund.succeeded'
          AND process_status = 'processed'
          AND (? IS NULL OR id != ?)
      `).bind(order.id, eventRec.rowId || null, eventRec.rowId || null).all();
      for (const evtRow of priorRefundEvents?.results || []) {
        try {
          const parsed = JSON.parse(evtRow.payload_redacted_json || "{}");
          const amt = parsed?.data?.amount ?? parsed?.amount;
          if (Number.isInteger(amt) && amt > 0) {
            priorRefundedCents += amt;
          }
        } catch (_) {
          // ignore malformed prior receipt JSON
        }
      }
    } catch (_) {
      priorRefundedCents = 0;
    }

    const cumulativeRefundedCents =
      refundAmount !== null ? priorRefundedCents + refundAmount : priorRefundedCents;
    const reachesFullRefund =
      expectedOrderAmountCents > 0 &&
      refundAmount !== null &&
      cumulativeRefundedCents >= expectedOrderAmountCents;

    const isPartial = reachesFullRefund
      ? false
      : initialData?.is_partial === true ||
        (refundAmount !== null &&
          refundAmount > 0 &&
          expectedOrderAmountCents > 0 &&
          cumulativeRefundedCents < expectedOrderAmountCents);

    const nextState = isPartial ? "partially_refunded" : "refunded";
    const ledgerDelta = isPartial ? 0 : -1;
    const ledgerReason = isPartial
      ? `Dodo partial refund (${refundAmount ?? "unknown"} cents; cumulative ${cumulativeRefundedCents} cents) on order ${order.id}; historical QA evidence preserved`
      : `Dodo full refund (cumulative ${cumulativeRefundedCents || refundAmount || expectedOrderAmountCents} cents) on order ${order.id}; entitlement revoked and historical QA evidence preserved`;

    const nextFulfillmentState = isPartial ? "partially_refunded" : "refunded";
    const nextHoldState = isPartial ? "partially_refunded" : "refunded";
    const stmts = [
      env.DB.prepare(`
        UPDATE payment_orders
        SET status = ?, lifecycle_state = ?, fulfillment_state = ?, refund_hold_state = ?,
            order_revision = COALESCE(order_revision, 1) + 1
        WHERE id = ? AND status IN ('paid', 'partially_refunded', 'disputed')
      `).bind(nextState, nextState, nextFulfillmentState, nextHoldState, order.id),
      env.DB.prepare(`
        INSERT INTO credit_ledger (user_id, campaign_id, order_id, plan_tier, delta, balance_after, reason)
        VALUES (
          ?, ?, ?, ?, ?,
          COALESCE((SELECT SUM(delta) FROM credit_ledger WHERE user_id = ?), 0) + ?,
          ?
        )
      `).bind(order.user_id, order.campaign_id, order.id, order.plan_tier, ledgerDelta, order.user_id, ledgerDelta, ledgerReason)
    ];

    if (order.campaign_id) {
      stmts.push(
        env.DB.prepare(`
          UPDATE campaign_entitlements
          SET status = ?, updated_at = datetime('now')
          WHERE campaign_id = ? AND order_id = ?
        `).bind(nextState, order.campaign_id, order.id),
        env.DB.prepare(`
          UPDATE campaigns
          SET payment_status = ?, updated_at = datetime('now')
          WHERE id = ? AND paid_order_id = ?
        `).bind(nextState, order.campaign_id, order.id)
      );
    }

    // V12.2 (REF-002 / REF-005): Full refund revokes unused/bound service_entitlement without deleting evidence
    // and releases held/committed capacity reservations for BOTH bound and unbound orders;
    // partial refund places explicit review_required hold rather than silently revoking or double-granting!
    if (isPartial) {
      stmts.push(
        env.DB.prepare(`
          UPDATE service_entitlements
          SET hold_state = 'review_required',
              hold_reason = 'Partial refund received from provider; manual review required',
              revision = revision + 1,
              updated_at = datetime('now')
          WHERE order_id = ?
        `).bind(order.id),
        env.DB.prepare(`
          UPDATE order_refund_requests
          SET status = 'partially_refunded',
              provider_refund_id = COALESCE(provider_refund_id, ?),
              updated_at = datetime('now')
          WHERE order_id = ? AND status IN ('requested', 'reviewing', 'approved', 'refund_pending')
        `).bind(typeof initialData?.refund_id === "string" ? initialData.refund_id.trim() : null, order.id)
      );
    } else {
      stmts.push(
        env.DB.prepare(`
          UPDATE service_entitlements
          SET state = 'revoked',
              hold_state = 'none',
              hold_reason = 'Full refund confirmed by provider',
              revision = revision + 1,
              updated_at = datetime('now')
          WHERE order_id = ?
        `).bind(order.id),
        env.DB.prepare(`
          UPDATE order_refund_requests
          SET status = 'refunded',
              provider_refund_id = COALESCE(provider_refund_id, ?),
              updated_at = datetime('now')
          WHERE order_id = ? AND status IN ('requested', 'reviewing', 'approved', 'refund_pending')
        `).bind(typeof initialData?.refund_id === "string" ? initialData.refund_id.trim() : null, order.id),
        env.DB.prepare(`
          UPDATE capacity_reservations
          SET status = 'released',
              reason = 'ORDER_REFUNDED',
              released_at = COALESCE(released_at, datetime('now')),
              updated_at = datetime('now')
          WHERE order_id = ? AND status IN ('held', 'committed', 'blocked_shortfall')
        `).bind(order.id)
      );
    }

    await env.DB.batch(stmts);
    await markPaymentEventStatus(env, eventRec.rowId, "processed", order.id, refundPaymentId || order.dodo_payment_id);
    await writeRedactedAuditLog(env, {
      userId: order.user_id,
      actorType: source,
      eventType: `payment.${nextState}`,
      targetId: order.id,
      ipAddress: clientIp,
      requestId,
      metadata: {
        campaign_id: order.campaign_id,
        is_partial: isPartial,
        refund_amount_cents: refundAmount,
        cumulative_refunded_cents: cumulativeRefundedCents,
        qa_evidence_preserved: true
      },
      outcome: "success"
    });

    return {
      ok: true,
      status: 200,
      order_id: order.id,
      campaign_id: order.campaign_id,
      lifecycle_state: nextState,
      entitlement_status: nextState,
      cumulative_refunded_cents: cumulativeRefundedCents
    };
  }

  // 3. Handle Dispute events (P08)
  if (eventType.startsWith("dispute.")) {
    const disputeOrderId = typeof initialMeta?.order_id === "string" ? initialMeta.order_id.trim() : "";
    const disputePaymentId = typeof initialData?.payment_id === "string" ? initialData.payment_id.trim() : "";
    const order = disputeOrderId
      ? await env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? LIMIT 1").bind(disputeOrderId).first()
      : disputePaymentId
        ? await env.DB.prepare(
            "SELECT * FROM payment_orders WHERE provider = 'dodopayments' AND environment = ? AND dodo_payment_id = ? LIMIT 1"
          ).bind(eventEnv, disputePaymentId).first()
        : null;

    if (!order) {
      await markPaymentEventStatus(env, eventRec.rowId, "unmatched_order");
      return { ok: true, status: 200, settled: false, lifecycle_state: "unmatched_order" };
    }
    if (order.environment !== eventEnv) {
      await markPaymentEventStatus(env, eventRec.rowId, "review_required", order.id, disputePaymentId);
      return { ok: false, status: 409, code: "ENVIRONMENT_MISMATCH", message: "Dispute environment does not match order." };
    }
    const curState = order.lifecycle_state || order.status;
    if (!["paid", "partially_refunded", "disputed"].includes(curState)) {
      await markPaymentEventStatus(env, eventRec.rowId, "ignored_invalid_state", order.id, disputePaymentId);
      return { ok: true, status: 200, ignored: true, order_id: order.id, lifecycle_state: curState };
    }

    const isWon = eventType === "dispute.won";
    const isLost = eventType === "dispute.lost";
    const preservePartiallyRefunded =
      isWon &&
      (curState === "partially_refunded" ||
        (order.order_flow === "purchase_first_v1" && order.fulfillment_state === "partially_refunded"));

    const nextOrderState = isWon
      ? preservePartiallyRefunded
        ? "partially_refunded"
        : "paid"
      : "disputed";
    const nextEntitlementState = isLost
      ? "revoked"
      : isWon
        ? preservePartiallyRefunded
          ? "partially_refunded"
          : "active"
        : "disputed";
    const nextOrderHold = isWon
      ? preservePartiallyRefunded
        ? "partially_refunded"
        : "none"
      : "disputed";
    const nextServiceHold = isWon
      ? preservePartiallyRefunded
        ? "review_required"
        : "none"
      : "disputed";

    const stmts = [
      env.DB.prepare(`
        UPDATE payment_orders
        SET status = ?, lifecycle_state = ?, refund_hold_state = ?,
            order_revision = COALESCE(order_revision, 1) + 1
        WHERE id = ? AND status IN ('paid', 'partially_refunded', 'disputed')
      `).bind(nextOrderState, nextOrderState, nextOrderHold, order.id)
    ];

    if (isLost) {
      stmts.push(
        env.DB.prepare(`
          UPDATE service_entitlements
          SET state = 'revoked',
              hold_state = 'disputed',
              hold_reason = 'Provider dispute lost; entitlement revoked',
              revision = revision + 1,
              updated_at = datetime('now')
          WHERE order_id = ?
        `).bind(order.id),
        env.DB.prepare(`
          UPDATE capacity_reservations
          SET status = 'released',
              reason = 'DISPUTE_LOST',
              released_at = COALESCE(released_at, datetime('now')),
              updated_at = datetime('now')
          WHERE order_id = ? AND status IN ('held', 'committed', 'blocked_shortfall')
        `).bind(order.id)
      );
    } else {
      stmts.push(
        env.DB.prepare(`
          UPDATE service_entitlements
          SET hold_state = ?,
              hold_reason = ?,
              revision = revision + 1,
              updated_at = datetime('now')
          WHERE order_id = ?
        `).bind(
          nextServiceHold,
          isWon
            ? preservePartiallyRefunded
              ? "Dispute won; partial refund review remains required"
              : null
            : `Provider dispute event: ${eventType}`,
          order.id
        )
      );
    }

    if (order.campaign_id) {
      stmts.push(
        env.DB.prepare(`
          UPDATE campaign_entitlements
          SET status = ?, updated_at = datetime('now')
          WHERE campaign_id = ? AND order_id = ?
        `).bind(nextEntitlementState, order.campaign_id, order.id),
        env.DB.prepare(`
          UPDATE campaigns
          SET payment_status = ?, updated_at = datetime('now')
          WHERE id = ? AND paid_order_id = ?
        `).bind(nextOrderState, order.campaign_id, order.id)
      );
    }

    await env.DB.batch(stmts);
    await markPaymentEventStatus(env, eventRec.rowId, "processed", order.id, disputePaymentId || order.dodo_payment_id);
    await writeRedactedAuditLog(env, {
      userId: order.user_id,
      actorType: source,
      eventType: `payment.${eventType}`,
      targetId: order.id,
      ipAddress: clientIp,
      requestId,
      metadata: {
        campaign_id: order.campaign_id,
        lifecycle_state: nextOrderState,
        entitlement_status: nextEntitlementState,
        dispute_lost: isLost,
        preserved_partial_refund: preservePartiallyRefunded,
        qa_evidence_preserved: true
      },
      outcome: "success"
    });

    return {
      ok: true,
      status: 200,
      order_id: order.id,
      campaign_id: order.campaign_id,
      lifecycle_state: nextOrderState,
      entitlement_status: nextEntitlementState
    };
  }

  // 4. Handle Failed / Canceled / Expired / Late Pending Payment events (PAY-22: NEVER downgrade verified paid!)
  if (
    eventType === "payment.failed" ||
    eventType === "payment.cancelled" ||
    eventType === "payment.canceled" ||
    eventType === "payment.expired" ||
    eventType === "payment.pending" ||
    eventType === "payment.processing"
  ) {
    const isPendingEvt = eventType === "payment.pending" || eventType === "payment.processing";
    const nextState = isPendingEvt
      ? "awaiting_payment"
      : eventType === "payment.failed"
        ? "failed"
        : eventType === "payment.expired"
          ? "expired"
          : "canceled";

    let effectiveState = nextState;
    let downgradedPrevented = false;
    if (initialOrderId) {
      const currentOrder = await env.DB.prepare(
        "SELECT id, status, lifecycle_state FROM payment_orders WHERE id = ? LIMIT 1"
      ).bind(initialOrderId).first();
      const curLifecycle = currentOrder?.lifecycle_state || currentOrder?.status || "";
      if (["paid", "refunded", "partially_refunded", "disputed"].includes(curLifecycle)) {
        effectiveState = curLifecycle;
        downgradedPrevented = true;
      } else if (!isPendingEvt) {
        await env.DB.prepare(`
          UPDATE payment_orders
          SET status = ?, lifecycle_state = ?
          WHERE id = ? AND status NOT IN ('paid', 'refunded', 'partially_refunded', 'disputed')
        `).bind(nextState, nextState, initialOrderId).run();
        await releaseCapacityReservation(env, initialOrderId, nextState.toUpperCase()).catch(() => {});
      }
    }
    await markPaymentEventStatus(
      env,
      eventRec.rowId,
      downgradedPrevented ? "ignored_already_settled" : "processed",
      initialOrderId || null,
      initialPaymentId || null
    );
    return {
      ok: true,
      status: 200,
      settled: effectiveState === "paid",
      downgrade_prevented: downgradedPrevented,
      order_id: initialOrderId || null,
      lifecycle_state: effectiveState
    };
  }

  // 4b. BP-01: Full Dodo Subscription Lifecycle (`subscription.active`, `subscription.renewed`,
  // `subscription.on_hold`, `subscription.cancelled`/`canceled`, `subscription.expired`, `subscription.failed`)
  if (eventType.startsWith("subscription.")) {
    return reconcileDodoSubscriptionEvent(env, {
      eventType,
      eventId,
      eventRec,
      eventEnv,
      source,
      initialData,
      clientIp,
      requestId,
    });
  }

  // 5. Resolve authoritative payment object
  // CRITICAL: `checkout.completed` alone NEVER fulfills without authoritative payment lookup confirming `status === 'succeeded'`!
  let authoritativePayment = null;

  if (eventType === "checkout.completed") {
    const sessionId = typeof initialData?.session_id === "string" ? initialData.session_id.trim() : "";
    const payId = typeof initialData?.payment_id === "string" ? initialData.payment_id.trim() : "";
    const subId = typeof initialData?.subscription_id === "string" ? initialData.subscription_id.trim() : "";
    if (!sessionId && !payId && !subId) {
      await markPaymentEventStatus(env, eventRec.rowId, "processed_pending_settlement", initialOrderId || null, null);
      return {
        ok: true,
        status: 200,
        settled: false,
        lifecycle_state: "awaiting_payment",
        message: "checkout.completed lacks payment settlement reference; awaiting authoritative confirmation."
      };
    }

    const lookup = await fetchAuthoritativeDodoPayment(
      env,
      eventEnv,
      { sessionId, paymentId: payId, subscriptionId: subId },
      fetchFn
    );
    if (!lookup.ok) {
      if (lookup.retryable) {
        await markPaymentEventStatus(env, eventRec.rowId, "retryable_error", initialOrderId || null, payId || null);
        return {
          ok: false,
          status: 503,
          retryable: true,
          code: lookup.code,
          message: "Transient error verifying checkout settlement; webhook may retry."
        };
      }
      await markPaymentEventStatus(env, eventRec.rowId, "processed_pending_settlement", initialOrderId || null, payId || null);
      return {
        ok: true,
        status: 200,
        settled: false,
        lifecycle_state: "awaiting_payment",
        message: "Payment settlement not yet confirmed by provider."
      };
    }

    if (!lookup.settled || !lookup.payment) {
      await markPaymentEventStatus(env, eventRec.rowId, "processed_pending_settlement", initialOrderId || null, payId || null);
      return {
        ok: true,
        status: 200,
        settled: false,
        lifecycle_state: "awaiting_payment",
        message: "Checkout completed but payment is not yet succeeded."
      };
    }

    authoritativePayment = lookup.payment;
  } else if (eventType === "payment.succeeded" || eventType === "verify_lookup") {
    authoritativePayment = initialData;
  } else {
    // Unknown/informational event type — acknowledge without mutating fulfillment state
    await markPaymentEventStatus(env, eventRec.rowId, "ignored", initialOrderId || null, initialPaymentId || null);
    return { ok: true, status: 200, settled: false, ignored: true, event_type: eventType };
  }

  // 6. Strict Authoritative Payment Settlement Validation (P03, P04, P10)
  if (!authoritativePayment || typeof authoritativePayment !== "object") {
    await markPaymentEventStatus(env, eventRec.rowId, "review_required");
    return { ok: false, status: 400, code: "INVALID_PAYMENT_PAYLOAD", message: "Missing payment payload." };
  }

  const dodoPaymentId =
    typeof authoritativePayment.payment_id === "string" && authoritativePayment.payment_id.trim()
      ? authoritativePayment.payment_id.trim()
      : typeof authoritativePayment.id === "string" && authoritativePayment.id.trim()
        ? authoritativePayment.id.trim()
        : "";

  if (!dodoPaymentId) {
    await markPaymentEventStatus(env, eventRec.rowId, "review_required");
    return { ok: false, status: 400, code: "MISSING_PAYMENT_ID", message: "Payment payload lacks payment_id." };
  }

  if (authoritativePayment.status !== "succeeded") {
    await markPaymentEventStatus(env, eventRec.rowId, "processed_pending_settlement", initialOrderId || null, dodoPaymentId);
    return {
      ok: true,
      status: 200,
      settled: false,
      lifecycle_state: "awaiting_payment",
      payment_status: authoritativePayment.status || "unknown"
    };
  }

  // Strictly require metadata linkage — NO permissive absent metadata! (P03, PAY-015)
  const meta = authoritativePayment.metadata || {};
  const metaOrderId = typeof meta.order_id === "string" ? meta.order_id.trim() : "";
  const metaUserId = typeof meta.user_id === "string" ? meta.user_id.trim() : "";
  const metaCampaignId = typeof meta.campaign_id === "string" ? meta.campaign_id.trim() : "";
  const metaOrderFlow = typeof meta.order_flow === "string" ? meta.order_flow.trim().toLowerCase() : "";
  const metaEnvironment = typeof meta.environment === "string" ? meta.environment.trim().toLowerCase() : "";

  const targetOrderId = input?.expectedOrderId || metaOrderId;

  if (!metaOrderId || !metaUserId) {
    if (targetOrderId) {
      await markOrderReviewRequired(env, targetOrderId, "MISSING_REQUIRED_PAYMENT_METADATA", {
        clientIp,
        requestId,
        actorType: source,
        details: {
          has_order_id: Boolean(metaOrderId),
          has_user_id: Boolean(metaUserId),
          has_campaign_id: Boolean(metaCampaignId)
        }
      });
    }
    await markPaymentEventStatus(env, eventRec.rowId, "review_required", targetOrderId || null, dodoPaymentId);
    return {
      ok: false,
      status: 409,
      code: "MISSING_REQUIRED_METADATA",
      lifecycle_state: "review_required",
      message: "Payment metadata is missing mandatory order_id or user_id linkage."
    };
  }

  const order = await env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? LIMIT 1")
    .bind(targetOrderId)
    .first();

  if (!order) {
    await markPaymentEventStatus(env, eventRec.rowId, "unmatched_order", targetOrderId, dodoPaymentId);
    await writeRedactedAuditLog(env, {
      actorType: source,
      eventType: "payment.unmatched_order",
      targetId: targetOrderId,
      ipAddress: clientIp,
      requestId,
      metadata: { dodo_payment_id: dodoPaymentId, environment: eventEnv },
      outcome: "review_required"
    });
    return {
      ok: false,
      status: 404,
      code: "ORDER_NOT_FOUND",
      lifecycle_state: "review_required",
      message: "No matching internal order found for payment."
    };
  }

  // PAY-015: Stored payment_orders.order_flow is authoritative; incoming metadata can NEVER downgrade or switch flow!
  const storedOrderFlow = order.order_flow === "purchase_first_v1" ? "purchase_first_v1" : "legacy_campaign";

  if (storedOrderFlow === "legacy_campaign" && !metaCampaignId) {
    await markOrderReviewRequired(env, order.id, "MISSING_REQUIRED_PAYMENT_METADATA", {
      clientIp,
      requestId,
      actorType: source,
      userId: order.user_id,
      details: { has_order_id: true, has_user_id: true, has_campaign_id: false, order_flow: storedOrderFlow }
    });
    await markPaymentEventStatus(env, eventRec.rowId, "review_required", order.id, dodoPaymentId);
    return {
      ok: false,
      status: 409,
      code: "MISSING_REQUIRED_METADATA",
      lifecycle_state: "review_required",
      message: "Legacy campaign payment metadata is missing mandatory campaign_id linkage."
    };
  }

  // Validate EVERY immutable order snapshot attribute (P03, P04, P10, PAY-011..015)
  const mismatches = [];

  if (metaOrderId !== order.id) mismatches.push("ORDER_ID_MISMATCH");
  if (metaUserId !== order.user_id) mismatches.push("USER_ID_MISMATCH");
  if (metaOrderFlow && metaOrderFlow !== storedOrderFlow) {
    mismatches.push("ORDER_FLOW_MISMATCH");
  }
  if (storedOrderFlow === "legacy_campaign") {
    if (metaCampaignId !== order.campaign_id) mismatches.push("CAMPAIGN_ID_MISMATCH");
  } else if (metaCampaignId && metaCampaignId !== order.campaign_id) {
    mismatches.push("UNEXPECTED_CAMPAIGN_ID_MISMATCH");
  }
  if (typeof meta.plan_tier === "string" && meta.plan_tier.trim() && meta.plan_tier.trim().toLowerCase() !== order.plan_tier) {
    mismatches.push("PLAN_TIER_MISMATCH");
  }

  const expectedAmountCents = Number.isInteger(order.amount_cents)
    ? order.amount_cents
    : Math.round(Number(order.amount_usd || 0) * 100);
  if (meta.expected_amount_cents !== undefined && Number(meta.expected_amount_cents) !== expectedAmountCents) {
    mismatches.push("EXPECTED_AMOUNT_META_MISMATCH");
  }

  const actualAmountCents = extractPaymentAmountCents(authoritativePayment);
  const taxCents = extractPaymentTaxCents(authoritativePayment);
  const expectedCurrency = String(order.currency || "USD").toUpperCase();
  const actualCurrency = String(authoritativePayment.currency || "").trim().toUpperCase();
  const settlementCurrency = String(authoritativePayment.settlement_currency || "").trim().toUpperCase();
  const settlementAmount = Number.isInteger(authoritativePayment.settlement_amount)
    ? authoritativePayment.settlement_amount
    : null;
  const settlementTax =
    Number.isInteger(authoritativePayment.settlement_tax) && authoritativePayment.settlement_tax >= 0
      ? authoritativePayment.settlement_tax
      : 0;

  // Dodo MoR VAT/Tax-Inclusive & Settlement Currency Resilience (P0-1):
  // Accept direct exact match, tax-inclusive subtotal match (`total_amount - tax === expectedAmountCents`),
  // or USD settlement match (`settlement_currency === expectedCurrency` & `settlement_amount - settlement_tax === expectedAmountCents`).
  // Strictly reject any tampered subtotal or unbacked foreign currency mismatch!
  const settlementMatchesOrder =
    Boolean(settlementCurrency) &&
    settlementCurrency === expectedCurrency &&
    settlementAmount !== null &&
    settlementAmount > 0 &&
    (settlementAmount === expectedAmountCents ||
      settlementAmount - settlementTax === expectedAmountCents);

  const directCurrencyMatches = Boolean(actualCurrency) && actualCurrency === expectedCurrency;
  const directAmountMatches =
    actualAmountCents !== null &&
    actualAmountCents > 0 &&
    (actualAmountCents === expectedAmountCents ||
      (taxCents > 0 && actualAmountCents - taxCents === expectedAmountCents));

  if (!settlementMatchesOrder) {
    if (!directAmountMatches) {
      mismatches.push("AMOUNT_MISMATCH");
    }
    if (!directCurrencyMatches) {
      mismatches.push("CURRENCY_MISMATCH");
    }
  }

  const prodCheck = extractPaymentProductAndQuantity(authoritativePayment);
  if (!prodCheck.valid) {
    mismatches.push(prodCheck.reason);
  } else {
    if (!order.dodo_product_id || prodCheck.product_id !== order.dodo_product_id) {
      mismatches.push("PRODUCT_ID_MISMATCH");
    }
    if (prodCheck.quantity !== Number(order.quantity || 1)) {
      mismatches.push("QUANTITY_MISMATCH");
    }
  }

  // Strict test vs live environment isolation (P10, PAY-014)
  const orderEnv = String(order.environment || "live").toLowerCase();
  const effectivePaymentEnv = metaEnvironment || eventEnv;
  if (orderEnv !== runtimeEnv || eventEnv !== orderEnv || effectivePaymentEnv !== orderEnv) {
    mismatches.push("ENVIRONMENT_MISMATCH");
  }

  const isApprovedDiscrepancyOverride = input?.approvedDiscrepancyOverride === true;
  const effectiveMismatches = isApprovedDiscrepancyOverride
    ? mismatches.filter((m) => !OVERRIDABLE_DISCREPANCY_CODES.has(m))
    : mismatches;
  const grantedReviewReason = isApprovedDiscrepancyOverride ? "APPROVED_DISCREPANCY_OVERRIDE" : null;

  if (effectiveMismatches.length > 0) {
    const reasonStr = effectiveMismatches.join(",");
    await markOrderReviewRequired(env, order.id, reasonStr, {
      clientIp,
      requestId,
      actorType: source,
      userId: order.user_id,
      dodoPaymentId,
      details: {
        mismatches: effectiveMismatches,
        order_flow: storedOrderFlow,
        order_env: orderEnv,
        event_env: eventEnv,
        runtime_env: runtimeEnv,
        dodo_payment_id: dodoPaymentId
      }
    });
    await markPaymentEventStatus(env, eventRec.rowId, "review_required", order.id, dodoPaymentId);
    return {
      ok: false,
      status: 409,
      code: "PAYMENT_RECONCILIATION_MISMATCH",
      order_id: order.id,
      campaign_id: order.campaign_id,
      lifecycle_state: "review_required",
      reasons: effectiveMismatches,
      message: "Payment parameters did not match the immutable order snapshot; routed to manual review."
    };
  }

  // 7. Global Cross-Flow Settlement Uniqueness Checks (P05, PAY-018)
  const existingGlobalReceiptByPay = await env.DB.prepare(`
    SELECT id, order_id, order_flow FROM order_settlement_receipts
    WHERE provider = 'dodopayments' AND environment = ? AND provider_payment_id = ?
    LIMIT 1
  `).bind(orderEnv, dodoPaymentId).first();

  if (existingGlobalReceiptByPay && existingGlobalReceiptByPay.order_id !== order.id) {
    await markOrderReviewRequired(env, order.id, "DUPLICATE_PAYMENT_ID_ACROSS_ORDERS", {
      clientIp,
      requestId,
      actorType: source,
      userId: order.user_id,
      details: {
        conflicting_order_id: existingGlobalReceiptByPay.order_id,
        conflicting_order_flow: existingGlobalReceiptByPay.order_flow,
        dodo_payment_id: dodoPaymentId
      }
    });
    await markPaymentEventStatus(env, eventRec.rowId, "review_required", order.id, dodoPaymentId);
    return {
      ok: false,
      status: 409,
      code: "DUPLICATE_PAYMENT_ID",
      order_id: order.id,
      lifecycle_state: "review_required",
      message: "This provider payment ID is already bound to another order."
    };
  }

  // 7b. V12.2 Purchase-First Settlement & Entitlement Grant Path (order_flow === 'purchase_first_v1')
  if (storedOrderFlow === "purchase_first_v1") {
    const plan = PRICING_PLANS_V12[order.plan_tier] || PRICING_PLANS_V12.standard;
    const lateSettlementAfterTerminal = ["expired", "failed", "canceled"].includes(
      String(order.lifecycle_state || order.status || "").toLowerCase()
    );

    const existingOrderReceipt = await env.DB.prepare(
      "SELECT id, provider_payment_id FROM order_settlement_receipts WHERE order_id = ? LIMIT 1"
    ).bind(order.id).first();

    if (existingOrderReceipt && existingOrderReceipt.provider_payment_id && existingOrderReceipt.provider_payment_id !== dodoPaymentId) {
      await markPaymentEventStatus(env, eventRec.rowId, "review_required", order.id, dodoPaymentId);
      await writeRedactedAuditLog(env, {
        userId: order.user_id,
        actorType: source,
        eventType: "payment.second_payment_on_fulfilled_order",
        targetId: order.id,
        ipAddress: clientIp,
        requestId,
        metadata: {
          reason: "SECOND_PAYMENT_ON_FULFILLED_ORDER",
          existing_dodo_payment_id: existingOrderReceipt.provider_payment_id,
          incoming_dodo_payment_id: dodoPaymentId
        },
        outcome: "review_required"
      });
      return {
        ok: false,
        status: 409,
        code: "SECOND_PAYMENT_ON_FULFILLED_ORDER",
        order_id: order.id,
        lifecycle_state: "review_required",
        message: "Order is already settled by a different provider payment ID; flagged for manual review."
      };
    }

    // Check if already fully granted (idempotent replay / 20-way race dedup PAY-016)
    const existingServiceEnt = await env.DB.prepare(
      "SELECT id, state, hold_state FROM service_entitlements WHERE order_id = ? LIMIT 1"
    ).bind(order.id).first();

    if (existingOrderReceipt && existingServiceEnt) {
      await markPaymentEventStatus(env, eventRec.rowId, "processed", order.id, dodoPaymentId);
      return {
        ok: true,
        status: 200,
        already_fulfilled: true,
        order_id: order.id,
        entitlement_id: existingServiceEnt.id,
        campaign_id: order.campaign_id || null,
        lifecycle_state: "paid",
        fulfillment_state: "fulfilled",
        plan_tier: order.plan_tier
      };
    }

    // Step A: Durably persist verified settlement receipt FIRST so downstream grant fault NEVER loses paid money (PAY-022)!
    let receiptId = existingOrderReceipt?.id || `osr_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
    if (!existingOrderReceipt) {
      try {
        await env.DB.prepare(`
          INSERT INTO order_settlement_receipts (
            id, order_id, user_id, order_flow, source_type, provider, environment,
            provider_payment_id, amount_cents, currency, verified_event_id, settled_at
          ) VALUES (?, ?, ?, 'purchase_first_v1', 'dodo_paid', 'dodopayments', ?, ?, ?, ?, ?, datetime('now'))
        `).bind(
          receiptId,
          order.id,
          order.user_id,
          orderEnv,
          dodoPaymentId,
          expectedAmountCents,
          expectedCurrency,
          eventId
        ).run();
      } catch (err) {
        const winnerByOrder = await env.DB.prepare(
          "SELECT id, provider_payment_id FROM order_settlement_receipts WHERE order_id = ? LIMIT 1"
        ).bind(order.id).first();
        if (winnerByOrder && winnerByOrder.provider_payment_id === dodoPaymentId) {
          receiptId = winnerByOrder.id;
        } else if (winnerByOrder && winnerByOrder.provider_payment_id !== dodoPaymentId) {
          await markPaymentEventStatus(env, eventRec.rowId, "review_required", order.id, dodoPaymentId);
          return {
            ok: false,
            status: 409,
            code: "SECOND_PAYMENT_ON_FULFILLED_ORDER",
            order_id: order.id,
            lifecycle_state: "review_required",
            message: "Order was settled concurrently by a different provider payment ID."
          };
        } else {
          const winnerByPay = await env.DB.prepare(
            "SELECT id, order_id FROM order_settlement_receipts WHERE provider = 'dodopayments' AND environment = ? AND provider_payment_id = ? LIMIT 1"
          ).bind(orderEnv, dodoPaymentId).first();
          if (winnerByPay && winnerByPay.order_id !== order.id) {
            await markOrderReviewRequired(env, order.id, "DUPLICATE_PAYMENT_ID_ACROSS_ORDERS", {
              clientIp,
              requestId,
              actorType: source,
              userId: order.user_id,
              details: { conflicting_order_id: winnerByPay.order_id, dodo_payment_id: dodoPaymentId }
            });
            await markPaymentEventStatus(env, eventRec.rowId, "review_required", order.id, dodoPaymentId);
            return {
              ok: false,
              status: 409,
              code: "DUPLICATE_PAYMENT_ID",
              order_id: order.id,
              lifecycle_state: "review_required",
              message: "This provider payment ID is already bound to another order."
            };
          }
          await markPaymentEventStatus(env, eventRec.rowId, "retryable_error", order.id, dodoPaymentId);
          return {
            ok: false,
            status: 503,
            retryable: true,
            code: "SETTLEMENT_RECEIPT_WRITE_FAILED",
            message: "Transient settlement failure; safe to retry."
          };
        }
      }
    }

    // Step B: Atomic single service_entitlement grant + ledger + order update (PAY-016, PAY-020, PAY-022)
    const serviceEntId = `sent_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
    const ledgerReason = `Dodo ${orderEnv} ${plan.name} (${expectedAmountCents} ${expectedCurrency}) purchase-first grant for ${order.id}`;

    try {
      await env.DB.batch([
        env.DB.prepare(`
          INSERT INTO service_entitlements (
            id, order_id, settlement_receipt_id, user_id, source_type, plan_snapshot_id,
            plan_tier, amount_cents, currency, target_testers, service_days, buffer_days,
            terms_version, state, hold_state, revision, granted_at, updated_at
          ) VALUES (?, ?, ?, ?, 'dodo_paid', ?, ?, ?, ?, ?, ?, ?, ?, 'available', 'none', 1, datetime('now'), datetime('now'))
        `).bind(
          serviceEntId,
          order.id,
          receiptId,
          order.user_id,
          order.plan_snapshot_id || null,
          plan.tier,
          expectedAmountCents,
          expectedCurrency,
          order.target_testers_snapshot ?? plan.target_testers,
          order.service_days_snapshot ?? plan.service_days,
          order.buffer_days_snapshot ?? plan.buffer_days,
          order.terms_version || plan.terms_version
        ),
        env.DB.prepare(`
          INSERT INTO credit_ledger (user_id, campaign_id, order_id, plan_tier, delta, balance_after, reason)
          VALUES (
            ?, NULL, ?, ?, 1,
            COALESCE((SELECT SUM(delta) FROM credit_ledger WHERE user_id = ?), 0) + 1,
            ?
          )
        `).bind(order.user_id, order.id, plan.tier, order.user_id, ledgerReason),
        env.DB.prepare(`
          UPDATE payment_orders
          SET status = 'paid',
              lifecycle_state = 'paid',
              fulfillment_state = 'fulfilled',
              review_reason = ?,
              dodo_payment_id = ?,
              webhook_id = COALESCE(webhook_id, ?),
              paid_at = COALESCE(paid_at, datetime('now')),
              order_revision = COALESCE(order_revision, 1) + 1
          WHERE id = ? AND status NOT IN ('refunded', 'partially_refunded', 'disputed')
        `).bind(grantedReviewReason, dodoPaymentId, eventId, order.id)
      ]);
    } catch (err) {
      const winnerEnt = await env.DB.prepare(
        "SELECT id FROM service_entitlements WHERE order_id = ? LIMIT 1"
      ).bind(order.id).first();
      if (winnerEnt) {
        await markPaymentEventStatus(env, eventRec.rowId, "processed", order.id, dodoPaymentId);
        return {
          ok: true,
          status: 200,
          already_fulfilled: true,
          concurrent_dedup: true,
          order_id: order.id,
          entitlement_id: winnerEnt.id,
          campaign_id: null,
          lifecycle_state: "paid",
          fulfillment_state: "fulfilled",
          plan_tier: plan.tier
        };
      }
      // PAY-022: Verified settlement receipt IS durable; mark order paid + grant pending repair so customer never pays twice!
      await env.DB.prepare(`
        UPDATE payment_orders
        SET status = 'paid',
            lifecycle_state = 'paid',
            fulfillment_state = 'review_required',
            review_reason = 'GRANT_PENDING_REPAIR',
            dodo_payment_id = COALESCE(dodo_payment_id, ?),
            paid_at = COALESCE(paid_at, datetime('now'))
        WHERE id = ? AND status NOT IN ('refunded', 'partially_refunded', 'disputed')
      `).bind(dodoPaymentId, order.id).run().catch(() => {});
      await markPaymentEventStatus(env, eventRec.rowId, "retryable_error", order.id, dodoPaymentId);
      return {
        ok: false,
        status: 503,
        retryable: true,
        receipt_recorded: true,
        code: "GRANT_PENDING_REPAIR",
        order_id: order.id,
        receipt_id: receiptId,
        lifecycle_state: "paid",
        fulfillment_state: "review_required",
        message: "Verified payment receipt saved; entitlement grant deferred for idempotent repair."
      };
    }

    let capCommit = { ok: false, fulfillment_state: "fulfilled", reservation_status: null };
    try {
      capCommit = await commitOrBlockCapacityOnPayment(
        env,
        { order_id: order.id, campaign_id: null, plan_tier: plan.tier },
        { actorId: order.user_id, requestId }
      );
    } catch (capErr) {
      await writeRedactedAuditLog(env, {
        userId: order.user_id,
        actorType: source,
        eventType: "payment.capacity_commit_error",
        targetId: order.id,
        ipAddress: clientIp,
        requestId,
        metadata: {
          order_flow: "purchase_first_v1",
          plan_tier: plan.tier,
          error: String(capErr?.message || capErr || "capacity_commit_failed").slice(0, 240)
        },
        outcome: "error"
      });
    }

    await markPaymentEventStatus(env, eventRec.rowId, "processed", order.id, dodoPaymentId);
    await writeRedactedAuditLog(env, {
      userId: order.user_id,
      actorType: source,
      eventType: "payment.purchase_first_fulfilled",
      targetId: order.id,
      ipAddress: clientIp,
      requestId,
      metadata: {
        receipt_id: receiptId,
        entitlement_id: serviceEntId,
        plan_tier: plan.tier,
        amount_cents: expectedAmountCents,
        currency: expectedCurrency,
        environment: orderEnv,
        dodo_payment_id: dodoPaymentId,
        late_settlement_after_terminal: lateSettlementAfterTerminal,
        reservation_status: capCommit?.reservation_status || null
      },
      outcome: "success"
    });

    return {
      ok: true,
      status: 200,
      already_fulfilled: false,
      order_flow: "purchase_first_v1",
      receipt_id: receiptId,
      entitlement_id: serviceEntId,
      order_id: order.id,
      campaign_id: null,
      plan_tier: plan.tier,
      lifecycle_state: "paid",
      fulfillment_state: capCommit?.fulfillment_state || "fulfilled",
      late_settlement_after_terminal: lateSettlementAfterTerminal,
      reservation_status: capCommit?.reservation_status || null
    };
  }

  // 7c. Legacy Campaign-First Checks (order_flow === 'legacy_campaign', P05, P09)
  const existingFulfillmentByPayment = await env.DB.prepare(`
    SELECT id, order_id, campaign_id FROM payment_fulfillments
    WHERE provider = 'dodopayments' AND environment = ? AND dodo_payment_id = ?
    LIMIT 1
  `).bind(orderEnv, dodoPaymentId).first();

  if (existingFulfillmentByPayment) {
    if (existingFulfillmentByPayment.order_id === order.id) {
      await markPaymentEventStatus(env, eventRec.rowId, "processed", order.id, dodoPaymentId);
      return {
        ok: true,
        status: 200,
        already_fulfilled: true,
        order_id: order.id,
        campaign_id: order.campaign_id,
        lifecycle_state: "paid",
        plan_tier: order.plan_tier
      };
    }

    await markOrderReviewRequired(env, order.id, "DUPLICATE_PAYMENT_ID_ACROSS_ORDERS", {
      clientIp,
      requestId,
      actorType: source,
      userId: order.user_id,
      details: { conflicting_order_id: existingFulfillmentByPayment.order_id, dodo_payment_id: dodoPaymentId }
    });
    await markPaymentEventStatus(env, eventRec.rowId, "review_required", order.id, dodoPaymentId);
    return {
      ok: false,
      status: 409,
      code: "DUPLICATE_PAYMENT_ID",
      order_id: order.id,
      lifecycle_state: "review_required",
      message: "This provider payment ID is already bound to another order."
    };
  }

  const existingOrderFulfillment = await env.DB.prepare(
    "SELECT id, dodo_payment_id FROM payment_fulfillments WHERE order_id = ? LIMIT 1"
  ).bind(order.id).first();

  if (existingOrderFulfillment) {
    if (existingOrderFulfillment.dodo_payment_id === dodoPaymentId) {
      await markPaymentEventStatus(env, eventRec.rowId, "processed", order.id, dodoPaymentId);
      return {
        ok: true,
        status: 200,
        already_fulfilled: true,
        order_id: order.id,
        campaign_id: order.campaign_id,
        lifecycle_state: "paid",
        plan_tier: order.plan_tier
      };
    }

    // Second DISTINCT payment ID settled on an already-fulfilled order -> manual refund/review! (P09)
    await markPaymentEventStatus(env, eventRec.rowId, "review_required", order.id, dodoPaymentId);
    await writeRedactedAuditLog(env, {
      userId: order.user_id,
      actorType: source,
      eventType: "payment.second_payment_on_fulfilled_order",
      targetId: order.id,
      ipAddress: clientIp,
      requestId,
      metadata: {
        reason: "SECOND_PAYMENT_ON_FULFILLED_ORDER",
        existing_dodo_payment_id: existingOrderFulfillment.dodo_payment_id,
        incoming_dodo_payment_id: dodoPaymentId,
        campaign_id: order.campaign_id
      },
      outcome: "review_required"
    });
    return {
      ok: false,
      status: 409,
      code: "SECOND_PAYMENT_ON_FULFILLED_ORDER",
      order_id: order.id,
      campaign_id: order.campaign_id,
      lifecycle_state: "review_required",
      message: "Order is already fulfilled by a different provider payment ID; incoming payment flagged for manual refund review."
    };
  }

  const existingCampaignEntitlement = await env.DB.prepare(
    "SELECT id, order_id, source_type, status FROM campaign_entitlements WHERE campaign_id = ? LIMIT 1"
  ).bind(order.campaign_id).first();

  if (existingCampaignEntitlement && existingCampaignEntitlement.order_id !== order.id) {
    // Second paid order for an already-entitled campaign -> review/refund workflow, NO silent overwrite! (P09)
    await markOrderReviewRequired(env, order.id, "CAMPAIGN_ALREADY_ENTITLED_REFUND_REVIEW", {
      clientIp,
      requestId,
      actorType: source,
      userId: order.user_id,
      details: {
        campaign_id: order.campaign_id,
        existing_entitlement_id: existingCampaignEntitlement.id,
        existing_order_id: existingCampaignEntitlement.order_id,
        dodo_payment_id: dodoPaymentId
      }
    });
    await markPaymentEventStatus(env, eventRec.rowId, "review_required", order.id, dodoPaymentId);
    return {
      ok: false,
      status: 409,
      code: "DUPLICATE_CAMPAIGN_ENTITLEMENT",
      order_id: order.id,
      campaign_id: order.campaign_id,
      lifecycle_state: "review_required",
      message: "Campaign already holds an active entitlement; second paid order queued for refund/manual review."
    };
  }

  // 8. Atomic Single Fulfillment Transaction via env.DB.batch (P01, P05, P06)
  // Unique constraints on payment_fulfillments(order_id), payment_fulfillments(provider, environment, dodo_payment_id),
  // and campaign_entitlements(campaign_id) guarantee exactly ONE fulfillment & ledger entry under concurrency!
  const plan = PRICING_PLANS_V12[order.plan_tier] || PRICING_PLANS_V12.standard;
  const fulfillmentId = `ful_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
  const entitlementId = `ent_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
  const globalReceiptId = `osr_leg_${order.id}`;
  const boundServiceEntId = `sent_leg_${order.id}`;
  const boundLinkId = `ebnd_leg_${order.id}`;
  const ledgerReason = `Dodo ${orderEnv} ${plan.name} (${expectedAmountCents} ${expectedCurrency}) reconciled for ${order.campaign_id}`;

  try {
    await env.DB.batch([
      env.DB.prepare(`
        INSERT INTO order_settlement_receipts (
          id, order_id, user_id, order_flow, source_type, provider, environment,
          provider_payment_id, amount_cents, currency, verified_event_id, settled_at
        ) VALUES (?, ?, ?, 'legacy_campaign', 'dodo_paid', 'dodopayments', ?, ?, ?, ?, ?, datetime('now'))
      `).bind(
        globalReceiptId,
        order.id,
        order.user_id,
        orderEnv,
        dodoPaymentId,
        expectedAmountCents,
        expectedCurrency,
        eventId
      ),
      env.DB.prepare(`
        INSERT INTO payment_fulfillments (
          id, order_id, provider, environment, dodo_payment_id,
          campaign_id, user_id, plan_tier, amount_cents, currency, fulfilled_at
        ) VALUES (?, ?, 'dodopayments', ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `).bind(
        fulfillmentId,
        order.id,
        orderEnv,
        dodoPaymentId,
        order.campaign_id,
        order.user_id,
        plan.tier,
        expectedAmountCents,
        expectedCurrency
      ),
      env.DB.prepare(`
        INSERT INTO campaign_entitlements (
          id, campaign_id, user_id, source_type, order_id, plan_tier,
          testers_target, duration_days, buffer_days, terms_version, plan_snapshot_id,
          status, reason, granted_by
        ) VALUES (?, ?, ?, 'dodo_paid', ?, ?, ?, ?, ?, ?, ?, 'active', 'Reconciled Dodo Payments settlement', 'dodopayments')
      `).bind(
        entitlementId,
        order.campaign_id,
        order.user_id,
        order.id,
        plan.tier,
        order.target_testers_snapshot ?? plan.testers_target,
        order.service_days_snapshot ?? plan.duration_days,
        order.buffer_days_snapshot ?? plan.buffer_days,
        order.terms_version || plan.terms_version,
        order.plan_snapshot_id || null
      ),
      env.DB.prepare(`
        INSERT OR IGNORE INTO service_entitlements (
          id, order_id, settlement_receipt_id, user_id, source_type, plan_snapshot_id,
          plan_tier, amount_cents, currency, target_testers, service_days, buffer_days,
          terms_version, state, hold_state, revision, granted_at, updated_at
        ) VALUES (?, ?, ?, ?, 'dodo_paid', ?, ?, ?, ?, ?, ?, ?, ?, 'bound', 'none', 1, datetime('now'), datetime('now'))
      `).bind(
        boundServiceEntId,
        order.id,
        globalReceiptId,
        order.user_id,
        order.plan_snapshot_id || null,
        plan.tier,
        expectedAmountCents,
        expectedCurrency,
        order.target_testers_snapshot ?? plan.testers_target,
        order.service_days_snapshot ?? plan.duration_days,
        order.buffer_days_snapshot ?? plan.buffer_days,
        order.terms_version || plan.terms_version
      ),
      env.DB.prepare(`
        INSERT OR IGNORE INTO entitlement_bindings (
          id, entitlement_id, order_id, campaign_id, application_id, user_id, plan_snapshot_id, bound_at
        ) VALUES (
          ?, ?, ?, ?,
          (SELECT application_id FROM campaigns WHERE id = ? LIMIT 1),
          ?, ?, datetime('now')
        )
      `).bind(
        boundLinkId,
        boundServiceEntId,
        order.id,
        order.campaign_id,
        order.campaign_id,
        order.user_id,
        order.plan_snapshot_id || null
      ),
      env.DB.prepare(`
        INSERT INTO credit_ledger (user_id, campaign_id, order_id, plan_tier, delta, balance_after, reason)
        VALUES (
          ?, ?, ?, ?, 1,
          COALESCE((SELECT SUM(delta) FROM credit_ledger WHERE user_id = ?), 0) + 1,
          ?
        )
      `).bind(order.user_id, order.campaign_id, order.id, plan.tier, order.user_id, ledgerReason),
      env.DB.prepare(`
        UPDATE payment_orders
        SET status = 'paid',
            lifecycle_state = 'paid',
            fulfillment_state = 'fulfilled',
            review_reason = ?,
            dodo_payment_id = ?,
            webhook_id = COALESCE(webhook_id, ?),
            paid_at = COALESCE(paid_at, datetime('now'))
        WHERE id = ? AND status NOT IN ('paid', 'refunded', 'partially_refunded', 'disputed')
      `).bind(grantedReviewReason, dodoPaymentId, eventId, order.id),
      env.DB.prepare(`
        UPDATE campaigns
        SET payment_status = 'paid',
            paid_order_id = ?,
            plan_tier = ?,
            price_usd = ?,
            target_days = ?,
            buffer_days = ?,
            onboarding_step = MAX(onboarding_step, 3),
            status = CASE WHEN status = 'active' THEN 'active' ELSE 'onboarding' END,
            updated_at = datetime('now')
        WHERE id = ?
      `).bind(
        order.id,
        plan.tier,
        plan.price_usd,
        plan.duration_days,
        plan.buffer_days,
        order.campaign_id
      )
    ]);
  } catch (err) {
    // Re-check post-rollback state to distinguish benign concurrent race (P06) from cross-order collision (P05 / P09)
    const winnerByOrder = await env.DB.prepare(
      "SELECT id, order_id, dodo_payment_id, campaign_id FROM payment_fulfillments WHERE order_id = ? LIMIT 1"
    ).bind(order.id).first();

    if (winnerByOrder && winnerByOrder.dodo_payment_id === dodoPaymentId) {
      await markPaymentEventStatus(env, eventRec.rowId, "processed", order.id, dodoPaymentId);
      return {
        ok: true,
        status: 200,
        already_fulfilled: true,
        concurrent_dedup: true,
        order_id: order.id,
        campaign_id: order.campaign_id,
        lifecycle_state: "paid",
        plan_tier: plan.tier
      };
    }

    if (winnerByOrder && winnerByOrder.dodo_payment_id !== dodoPaymentId) {
      await markPaymentEventStatus(env, eventRec.rowId, "review_required", order.id, dodoPaymentId);
      await writeRedactedAuditLog(env, {
        userId: order.user_id,
        actorType: source,
        eventType: "payment.second_payment_on_fulfilled_order",
        targetId: order.id,
        ipAddress: clientIp,
        requestId,
        metadata: {
          reason: "SECOND_PAYMENT_ON_FULFILLED_ORDER",
          existing_dodo_payment_id: winnerByOrder.dodo_payment_id,
          incoming_dodo_payment_id: dodoPaymentId,
          campaign_id: order.campaign_id
        },
        outcome: "review_required"
      });
      return {
        ok: false,
        status: 409,
        code: "SECOND_PAYMENT_ON_FULFILLED_ORDER",
        order_id: order.id,
        campaign_id: order.campaign_id,
        lifecycle_state: "review_required",
        message: "Order was already fulfilled by a different provider payment ID; flagged for manual review."
      };
    }

    const winnerByPayment = await env.DB.prepare(
      "SELECT id, order_id FROM payment_fulfillments WHERE provider = 'dodopayments' AND environment = ? AND dodo_payment_id = ? LIMIT 1"
    ).bind(orderEnv, dodoPaymentId).first();

    if (winnerByPayment && winnerByPayment.order_id !== order.id) {
      await markOrderReviewRequired(env, order.id, "DUPLICATE_PAYMENT_ID_ACROSS_ORDERS", {
        clientIp,
        requestId,
        actorType: source,
        userId: order.user_id,
        details: { conflicting_order_id: winnerByPayment.order_id, dodo_payment_id: dodoPaymentId }
      });
      await markPaymentEventStatus(env, eventRec.rowId, "review_required", order.id, dodoPaymentId);
      return {
        ok: false,
        status: 409,
        code: "DUPLICATE_PAYMENT_ID",
        order_id: order.id,
        lifecycle_state: "review_required",
        message: "This provider payment ID is already bound to another order."
      };
    }

    const winnerByCampaign = await env.DB.prepare(
      "SELECT id, order_id FROM campaign_entitlements WHERE campaign_id = ? LIMIT 1"
    ).bind(order.campaign_id).first();

    if (winnerByCampaign && winnerByCampaign.order_id !== order.id) {
      await markOrderReviewRequired(env, order.id, "CAMPAIGN_ALREADY_ENTITLED_REFUND_REVIEW", {
        clientIp,
        requestId,
        actorType: source,
        userId: order.user_id,
        details: { existing_order_id: winnerByCampaign.order_id, campaign_id: order.campaign_id }
      });
      await markPaymentEventStatus(env, eventRec.rowId, "review_required", order.id, dodoPaymentId);
      return {
        ok: false,
        status: 409,
        code: "DUPLICATE_CAMPAIGN_ENTITLEMENT",
        order_id: order.id,
        campaign_id: order.campaign_id,
        lifecycle_state: "review_required",
        message: "Campaign already holds an active entitlement; second paid order routed to manual review."
      };
    }

    await markPaymentEventStatus(env, eventRec.rowId, "retryable_error", order.id, dodoPaymentId);
    return {
      ok: false,
      status: 503,
      retryable: true,
      code: "FULFILLMENT_TRANSACTION_FAILED",
      message: "Transient fulfillment transaction failure; safe to retry."
    };
  }

  // Commit capacity hold OR cleanly mark fulfillment `blocked_shortfall` if roster disappeared after payment (INV-03/INV-05)
  let capCommit = { ok: false, fulfillment_state: "fulfilled", reservation_status: null };
  try {
    capCommit = await commitOrBlockCapacityOnPayment(
      env,
      {
        order_id: order.id,
        campaign_id: order.campaign_id,
        plan_tier: plan.tier
      },
      { actorId: order.user_id, requestId }
    );
  } catch (capErr) {
    await writeRedactedAuditLog(env, {
      userId: order.user_id,
      actorType: source,
      eventType: "payment.capacity_commit_error",
      targetId: order.id,
      ipAddress: clientIp,
      requestId,
      metadata: {
        order_flow: "legacy_campaign",
        campaign_id: order.campaign_id,
        plan_tier: plan.tier,
        error: String(capErr?.message || capErr || "capacity_commit_failed").slice(0, 240)
      },
      outcome: "error"
    });
  }

  await markPaymentEventStatus(env, eventRec.rowId, "processed", order.id, dodoPaymentId);
  await writeRedactedAuditLog(env, {
    userId: order.user_id,
    actorType: source,
    eventType: "payment.dodo_fulfilled",
    targetId: order.id,
    ipAddress: clientIp,
    requestId,
    metadata: {
      fulfillment_id: fulfillmentId,
      entitlement_id: entitlementId,
      campaign_id: order.campaign_id,
      plan_tier: plan.tier,
      amount_cents: expectedAmountCents,
      currency: expectedCurrency,
      environment: orderEnv,
      dodo_payment_id: dodoPaymentId,
      fulfillment_state: capCommit?.fulfillment_state || "fulfilled",
      reservation_status: capCommit?.reservation_status || null
    },
    outcome: "success"
  });

  return {
    ok: true,
    status: 200,
    already_fulfilled: false,
    fulfillment_id: fulfillmentId,
    entitlement_id: entitlementId,
    order_id: order.id,
    campaign_id: order.campaign_id,
    plan_tier: plan.tier,
    lifecycle_state: "paid",
    fulfillment_state: capCommit?.fulfillment_state || "fulfilled",
    reservation_status: capCommit?.reservation_status || null,
    support_case_id: capCommit?.support_case_id || null
  };
}

// ============================================================================
// Signed Dodo Webhook Entrypoint (P01, P02, P08)
// ============================================================================

export async function handleDodoWebhook(
  env,
  request,
  { fetchFn = fetch, nowSec = Math.floor(Date.now() / 1000), toleranceSec = 300, clientIp = "0.0.0.0", requestId = null } = {}
) {
  const reqId = requestId || generateRequestId();
  const settings = await getDodoSettings(env);
  const environment = resolveDodoEnvironment(env, settings);
  const whsecSecret = getDodoWebhookSecret(env, environment);

  // Read exact raw bytes with bounded size limit
  let rawBytes;
  try {
    const contentLen = Number(request?.headers?.get("Content-Length") || 0);
    if (Number.isFinite(contentLen) && contentLen > MAX_WEBHOOK_BODY_BYTES) {
      return { ok: false, status: 413, code: "WEBHOOK_PAYLOAD_TOO_LARGE", message: "Webhook payload exceeds size limit." };
    }
    const buf = await request.arrayBuffer();
    if (buf.byteLength > MAX_WEBHOOK_BODY_BYTES) {
      return { ok: false, status: 413, code: "WEBHOOK_PAYLOAD_TOO_LARGE", message: "Webhook payload exceeds size limit." };
    }
    rawBytes = new Uint8Array(buf);
  } catch (_) {
    return { ok: false, status: 400, code: "WEBHOOK_BODY_UNREADABLE", message: "Unable to read webhook request body." };
  }

  // Verify Standard Webhooks HMAC-SHA256 signature over EXACT raw bytes BEFORE touching state (P02)
  const sigCheck = await verifyStandardWebhookRaw(request.headers, rawBytes, whsecSecret, nowSec, toleranceSec);
  if (!sigCheck.ok) {
    await writeRedactedAuditLog(env, {
      actorType: "webhook",
      eventType: "payment.webhook_rejected",
      ipAddress: clientIp,
      requestId: reqId,
      metadata: { code: sigCheck.code, environment },
      outcome: "denied"
    });
    return {
      ok: false,
      status: sigCheck.code === "WEBHOOK_SECRET_MISSING" ? 503 : 400,
      code: sigCheck.code,
      message: sigCheck.reason
    };
  }

  let eventObj;
  try {
    eventObj = JSON.parse(decodeUtf8Strict(rawBytes));
  } catch (_) {
    await writeRedactedAuditLog(env, {
      actorType: "webhook",
      eventType: "payment.webhook_malformed_json",
      ipAddress: clientIp,
      requestId: reqId,
      metadata: { webhook_id: sigCheck.webhook_id, environment },
      outcome: "denied"
    });
    return { ok: false, status: 400, code: "MALFORMED_WEBHOOK_PAYLOAD", message: "Webhook body is not valid JSON." };
  }

  if (
    !eventObj ||
    typeof eventObj !== "object" ||
    Array.isArray(eventObj) ||
    typeof eventObj.type !== "string" ||
    !eventObj.type.trim() ||
    !eventObj.data ||
    typeof eventObj.data !== "object"
  ) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_WEBHOOK_SHAPE",
      message: "Webhook JSON must include valid 'type' and 'data' fields."
    };
  }

  return reconcileDodoPayment(
    env,
    {
      source: "dodo_webhook",
      environment,
      runtimeEnvironment: environment,
      eventId: sigCheck.webhook_id,
      eventType: eventObj.type.trim(),
      paymentPayload: eventObj.data,
      rawEvent: eventObj,
      payloadSha256: sigCheck.payload_sha256,
      clientIp,
      requestId: reqId
    },
    fetchFn
  );
}

// ============================================================================
// Idempotent Self-Heal for Durable Paid Orders Awaiting Entitlement Grant (PAY-022)
// ============================================================================

async function repairPaidGrantPendingOrder(
  env,
  order,
  { source = "grant_repair", clientIp = "0.0.0.0", requestId = null } = {}
) {
  const reqId = requestId || generateRequestId();
  if (!order || order.order_flow !== "purchase_first_v1") {
    return { ok: false, repaired: false, noReceipt: true };
  }

  const receipt = await env.DB.prepare(
    "SELECT * FROM order_settlement_receipts WHERE order_id = ? LIMIT 1"
  ).bind(order.id).first();
  if (!receipt) {
    return { ok: false, repaired: false, noReceipt: true };
  }

  const existingEnt = await env.DB.prepare(
    "SELECT id, state, hold_state FROM service_entitlements WHERE order_id = ? LIMIT 1"
  ).bind(order.id).first();
  if (existingEnt) {
    await env.DB.prepare(`
      UPDATE payment_orders
      SET status = 'paid',
          lifecycle_state = 'paid',
          fulfillment_state = 'fulfilled',
          review_reason = NULL,
          order_revision = COALESCE(order_revision, 1) + 1
      WHERE id = ? AND status NOT IN ('refunded', 'partially_refunded', 'disputed')
    `).bind(order.id).run();
    return {
      ok: true,
      status: 200,
      repaired: true,
      already_fulfilled: true,
      order_id: order.id,
      receipt_id: receipt.id,
      entitlement_id: existingEnt.id,
      campaign_id: order.campaign_id || null,
      lifecycle_state: "paid",
      fulfillment_state: "fulfilled",
      plan_tier: order.plan_tier
    };
  }

  const plan = PRICING_PLANS_V12[order.plan_tier] || PRICING_PLANS_V12.standard;
  const serviceEntId = `sent_rep_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
  const existingLedger = await env.DB.prepare(
    "SELECT id FROM credit_ledger WHERE order_id = ? AND delta > 0 LIMIT 1"
  ).bind(order.id).first();

  const stmts = [
    env.DB.prepare(`
      INSERT INTO service_entitlements (
        id, order_id, settlement_receipt_id, user_id, source_type, plan_snapshot_id,
        plan_tier, amount_cents, currency, target_testers, service_days, buffer_days,
        terms_version, state, hold_state, revision, granted_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'available', 'none', 1, datetime('now'), datetime('now'))
    `).bind(
      serviceEntId,
      order.id,
      receipt.id,
      order.user_id,
      receipt.source_type || "dodo_paid",
      order.plan_snapshot_id || null,
      plan.tier,
      Number(receipt.amount_cents ?? order.amount_cents ?? plan.amount_cents),
      receipt.currency || order.currency || "USD",
      order.target_testers_snapshot ?? plan.target_testers,
      order.service_days_snapshot ?? plan.service_days,
      order.buffer_days_snapshot ?? plan.buffer_days,
      order.terms_version || plan.terms_version
    ),
    env.DB.prepare(`
      UPDATE payment_orders
      SET status = 'paid',
          lifecycle_state = 'paid',
          fulfillment_state = 'fulfilled',
          review_reason = NULL,
          paid_at = COALESCE(paid_at, datetime('now')),
          order_revision = COALESCE(order_revision, 1) + 1
      WHERE id = ? AND status NOT IN ('refunded', 'partially_refunded', 'disputed')
    `).bind(order.id)
  ];

  if (!existingLedger) {
    const ledgerReason = `Dodo ${receipt.environment || order.environment} ${plan.name} (${Number(receipt.amount_cents ?? order.amount_cents ?? plan.amount_cents)} ${receipt.currency || "USD"}) grant repair for ${order.id}`;
    stmts.push(
      env.DB.prepare(`
        INSERT INTO credit_ledger (user_id, campaign_id, order_id, plan_tier, delta, balance_after, reason)
        VALUES (
          ?, NULL, ?, ?, 1,
          COALESCE((SELECT SUM(delta) FROM credit_ledger WHERE user_id = ?), 0) + 1,
          ?
        )
      `).bind(order.user_id, order.id, plan.tier, order.user_id, ledgerReason)
    );
  }

  try {
    await env.DB.batch(stmts);
  } catch (err) {
    const winnerEnt = await env.DB.prepare(
      "SELECT id FROM service_entitlements WHERE order_id = ? LIMIT 1"
    ).bind(order.id).first();
    if (winnerEnt) {
      await env.DB.prepare(`
        UPDATE payment_orders
        SET fulfillment_state = 'fulfilled', review_reason = NULL
        WHERE id = ? AND lifecycle_state = 'paid' AND fulfillment_state = 'review_required'
      `).bind(order.id).run().catch(() => {});
      return {
        ok: true,
        status: 200,
        repaired: true,
        already_fulfilled: true,
        concurrent_dedup: true,
        order_id: order.id,
        receipt_id: receipt.id,
        entitlement_id: winnerEnt.id,
        campaign_id: null,
        lifecycle_state: "paid",
        fulfillment_state: "fulfilled",
        plan_tier: plan.tier
      };
    }
    return {
      ok: false,
      repaired: false,
      status: 503,
      code: "GRANT_PENDING_REPAIR",
      message: String(err?.message || "Transient grant repair error.")
    };
  }

  let capCommit = { ok: false, fulfillment_state: "fulfilled", reservation_status: null };
  try {
    capCommit = await commitOrBlockCapacityOnPayment(
      env,
      { order_id: order.id, campaign_id: null, plan_tier: plan.tier },
      { actorId: order.user_id, requestId: reqId }
    );
  } catch (capErr) {
    await writeRedactedAuditLog(env, {
      userId: order.user_id,
      actorType: source,
      eventType: "payment.capacity_commit_error",
      targetId: order.id,
      ipAddress: clientIp,
      requestId: reqId,
      metadata: {
        order_flow: "purchase_first_v1",
        phase: "grant_repair",
        plan_tier: plan.tier,
        error: String(capErr?.message || capErr || "capacity_commit_failed").slice(0, 240)
      },
      outcome: "error"
    });
  }

  await writeRedactedAuditLog(env, {
    userId: order.user_id,
    actorType: source,
    eventType: "payment.grant_pending_repaired",
    targetId: order.id,
    ipAddress: clientIp,
    requestId: reqId,
    metadata: {
      receipt_id: receipt.id,
      entitlement_id: serviceEntId,
      plan_tier: plan.tier,
      reservation_status: capCommit?.reservation_status || null
    },
    outcome: "success"
  });

  return {
    ok: true,
    status: 200,
    repaired: true,
    already_fulfilled: false,
    order_flow: "purchase_first_v1",
    order_id: order.id,
    receipt_id: receipt.id,
    entitlement_id: serviceEntId,
    campaign_id: null,
    plan_tier: plan.tier,
    lifecycle_state: "paid",
    fulfillment_state: capCommit?.fulfillment_state || "fulfilled",
    reservation_status: capCommit?.reservation_status || null
  };
}

// ============================================================================
// Browser Return Verification (P03, P04, P06)
// ============================================================================

/**
 * Browser return ONLY triggers a server-to-server authoritative lookup for the user's OWN order.
 * Client-supplied `payment_id`, `campaign_id`, or `status` are NEVER trusted as fulfillment authority!
 */
export async function verifyDodoCheckoutReturn(
  env,
  user,
  input = {},
  {
    fetchFn = fetch,
    clientIp = "0.0.0.0",
    requestId = null,
    allowReviewRequiredOverride = false,
    forceAuthoritativeRecheck = false
  } = {}
) {
  const reqId = requestId || generateRequestId();
  const verifiedCheck = requireVerifiedCustomer(user);
  if (!verifiedCheck.ok) return verifiedCheck;

  const orderId = typeof input?.order_id === "string" ? input.order_id.trim() : "";
  if (!orderId) {
    return { ok: false, status: 400, code: "ORDER_ID_REQUIRED", message: "order_id is required." };
  }

  // Strict tenant ownership — never expose or verify another tenant's order
  const order = await env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? AND user_id = ? LIMIT 1")
    .bind(orderId, user.id)
    .first();

  if (!order) {
    return { ok: false, status: 404, code: "ORDER_NOT_FOUND", message: "Order not found." };
  }

  // Already settled (except purchase-first orders awaiting grant repair PAY-022)
  if ((order.lifecycle_state === "paid" || order.status === "paid") && order.fulfillment_state !== "review_required") {
    return {
      ok: true,
      status: 200,
      order_id: order.id,
      campaign_id: order.campaign_id,
      lifecycle_state: "paid",
      payment_status: "paid"
    };
  }

  // Self-heal paid purchase-first orders whose durable settlement receipt already exists (P1-2 / PAY-022)
  if (
    (order.lifecycle_state === "paid" || order.status === "paid") &&
    order.fulfillment_state === "review_required" &&
    order.order_flow === "purchase_first_v1"
  ) {
    const repRes = await repairPaidGrantPendingOrder(env, order, {
      source: "browser_return",
      clientIp,
      requestId: reqId
    });
    if (repRes.ok) {
      return repRes;
    }
    if (!repRes.noReceipt) {
      return repRes;
    }
  }

  const allowReviewRecheck = Boolean(allowReviewRequiredOverride || forceAuthoritativeRecheck);
  if ((order.lifecycle_state === "review_required" || order.status === "review_required") && !allowReviewRecheck) {
    return {
      ok: true,
      status: 200,
      order_id: order.id,
      campaign_id: order.campaign_id,
      lifecycle_state: "review_required",
      payment_status: "review_required"
    };
  }

  const settings = await getDodoSettings(env);
  const runtimeEnv = resolveDodoEnvironment(env, settings);

  // Environment isolation check before external lookup (P10)
  if (order.environment !== runtimeEnv) {
    await markOrderReviewRequired(env, order.id, "ENVIRONMENT_MISMATCH", {
      clientIp,
      requestId: reqId,
      actorType: "browser_return",
      userId: user.id,
      details: { order_env: order.environment, runtime_env: runtimeEnv }
    });
    return {
      ok: false,
      status: 409,
      code: "ENVIRONMENT_MISMATCH",
      order_id: order.id,
      lifecycle_state: "review_required",
      message: "Order environment does not match active payment runtime."
    };
  }

  // NEVER trust client-supplied payment_id as standalone proof; only query stored dodo_session_id or already-stored dodo_payment_id!
  const storedSessionId = (order.dodo_session_id || "").trim();
  const storedPaymentId = (order.dodo_payment_id || "").trim();

  if (!storedSessionId && !storedPaymentId) {
    return {
      ok: true,
      status: 200,
      order_id: order.id,
      campaign_id: order.campaign_id,
      lifecycle_state: order.lifecycle_state || "checkout_pending",
      payment_status: "awaiting_payment",
      message: "Order is awaiting provider session linkage or webhook confirmation."
    };
  }

  const lookup = await fetchAuthoritativeDodoPayment(
    env,
    order.environment,
    { sessionId: storedSessionId, paymentId: storedPaymentId },
    fetchFn
  );

  if (!lookup.ok) {
    if (lookup.retryable) {
      return {
        ok: false,
        status: 503,
        code: lookup.code,
        order_id: order.id,
        lifecycle_state: order.lifecycle_state || "awaiting_payment",
        message: "Payment provider verification temporarily unavailable. Please retry."
      };
    }
    return {
      ok: true,
      status: 200,
      order_id: order.id,
      campaign_id: order.campaign_id,
      lifecycle_state: order.lifecycle_state || "awaiting_payment",
      payment_status: "awaiting_payment",
      message: "Payment confirmation is still pending from provider."
    };
  }

  if (!lookup.payment || !lookup.settled) {
    return {
      ok: true,
      status: 200,
      order_id: order.id,
      campaign_id: order.campaign_id,
      lifecycle_state: order.lifecycle_state || "awaiting_payment",
      payment_status: lookup.payment?.status || "awaiting_payment",
      message: "Payment is still awaiting confirmation from Dodo Payments."
    };
  }

  // Run full authoritative reconciliation against stored immutable order snapshot
  return reconcileDodoPayment(
    env,
    {
      source: "browser_return",
      environment: order.environment,
      runtimeEnvironment: runtimeEnv,
      eventId: null, // Browser return is NOT a provider webhook event
      eventType: "verify_lookup",
      expectedOrderId: order.id,
      paymentPayload: lookup.payment,
      clientIp,
      requestId: reqId
    },
    fetchFn
  );
}

// ============================================================================
// Periodic Orphan Order Reconciliation (P07)
// ============================================================================

export async function reconcileOrphanOrders(env, { fetchFn = fetch, limit = 50, expireAfterHours = 2 } = {}) {
  const maxBatch = Math.max(1, Math.min(Number(limit) || 50, 100));
  const settings = await getDodoSettings(env);
  const runtimeEnv = resolveDodoEnvironment(env, settings);

  // Repair sweep for paid orders stuck in GRANT_PENDING_REPAIR (P1-2 / PAY-022)
  const repairCandidatesRes = await env.DB.prepare(`
    SELECT * FROM payment_orders
    WHERE environment = ?
      AND lifecycle_state = 'paid'
      AND fulfillment_state = 'review_required'
      AND review_reason = 'GRANT_PENDING_REPAIR'
    ORDER BY created_at ASC
    LIMIT ?
  `).bind(runtimeEnv, maxBatch).all();

  let repaired = 0;
  let settled = 0;
  let reviewRequired = 0;
  let errors = 0;

  for (const repairOrder of repairCandidatesRes?.results || []) {
    const repRes = await repairPaidGrantPendingOrder(env, repairOrder, { source: "reconciliation_job" });
    if (repRes.ok) {
      repaired++;
      continue;
    }
    if (repRes.noReceipt && (repairOrder.dodo_session_id || repairOrder.dodo_payment_id)) {
      const lookup = await fetchAuthoritativeDodoPayment(
        env,
        repairOrder.environment,
        { sessionId: repairOrder.dodo_session_id || "", paymentId: repairOrder.dodo_payment_id || "" },
        fetchFn
      );
      if (lookup.ok && lookup.payment && lookup.settled) {
        const rec = await reconcileDodoPayment(
          env,
          {
            source: "reconciliation_job",
            environment: repairOrder.environment,
            runtimeEnvironment: runtimeEnv,
            eventId: null,
            eventType: "verify_lookup",
            expectedOrderId: repairOrder.id,
            paymentPayload: lookup.payment
          },
          fetchFn
        );
        if (rec.ok) repaired++;
        else errors++;
      } else {
        errors++;
      }
    } else {
      errors++;
    }
  }

  // Always poll Dodo API for pending orders with a Dodo reference BEFORE expiring >2h orders
  // Order newest first so abandoned old checkouts cannot head-of-line block freshly paid orders.
  const candidatesRes = await env.DB.prepare(`
    SELECT * FROM payment_orders
    WHERE environment = ?
      AND lifecycle_state IN ('checkout_pending', 'awaiting_payment')
      AND (dodo_session_id IS NOT NULL OR dodo_payment_id IS NOT NULL)
    ORDER BY created_at DESC
    LIMIT ?
  `).bind(runtimeEnv, maxBatch).all();

  for (const order of candidatesRes?.results || []) {
    const lookup = await fetchAuthoritativeDodoPayment(
      env,
      order.environment,
      { sessionId: order.dodo_session_id || "", paymentId: order.dodo_payment_id || "" },
      fetchFn
    );
    if (!lookup.ok) {
      errors++;
      continue;
    }
    if (!lookup.payment || !lookup.settled) continue;

    if (lookup.is_subscription && lookup.subscription) {
      const subData = {
        ...lookup.subscription,
        metadata: {
          ...(lookup.subscription.metadata || {}),
          order_id: order.id,
          user_id: order.user_id,
          plan_tier: order.plan_tier,
        },
      };
      const subRec = await reconcileDodoSubscriptionEvent(env, {
        eventType: "subscription.active",
        eventId: null,
        eventRec: null,
        eventEnv: order.environment,
        source: "reconciliation_job",
        initialData: subData,
      });
      if (subRec.ok) settled++;
      else errors++;
      continue;
    }

    const rec = await reconcileDodoPayment(
      env,
      {
        source: "reconciliation_job",
        environment: order.environment,
        runtimeEnvironment: runtimeEnv,
        eventId: null,
        eventType: "verify_lookup",
        expectedOrderId: order.id,
        paymentPayload: lookup.payment
      },
      fetchFn
    );
    if (rec.ok && rec.lifecycle_state === "paid") settled++;
    else if (rec.lifecycle_state === "review_required") reviewRequired++;
    else if (!rec.ok) errors++;
  }

  // Now expire remaining genuinely unpaid orders older than expireAfterHours (default 2h) and release their capacity holds
  const cutoffModifier = `-${Math.max(1, Math.floor(Number(expireAfterHours) || 2))} hours`;
  const expiringCandidates = await env.DB.prepare(`
    SELECT id FROM payment_orders
    WHERE lifecycle_state IN ('created', 'checkout_pending', 'awaiting_payment')
      AND status = 'pending'
      AND julianday(created_at) <= julianday('now', ?)
    LIMIT 500
  `).bind(cutoffModifier).all();
  const expiringIds = (expiringCandidates?.results || []).map((r) => r.id).filter(Boolean);

  let expiredCount = 0;
  let releasedReservations = 0;
  if (expiringIds.length > 0) {
    const expRes = await env.DB.prepare(`
      UPDATE payment_orders
      SET status = 'expired', lifecycle_state = 'expired'
      WHERE lifecycle_state IN ('created', 'checkout_pending', 'awaiting_payment')
        AND status = 'pending'
        AND julianday(created_at) <= julianday('now', ?)
    `).bind(cutoffModifier).run();
    expiredCount = Number(expRes?.meta?.changes || 0);
    for (const expOrderId of expiringIds) {
      const rel = await releaseCapacityReservation(env, expOrderId, "EXPIRED").catch(() => null);
      if (rel?.ok && !rel?.idempotent_replay) releasedReservations++;
    }
  }

  return {
    ok: true,
    checked: (candidatesRes?.results || []).length,
    settled,
    repaired,
    review_required: reviewRequired,
    expired: expiredCount,
    released_reservations: releasedReservations,
    errors
  };
}

// ============================================================================
// Audited Admin Waiver — Separate Non-Payment Entitlement (P10)
// ============================================================================

/**
 * Grants an explicit, step-up verified, audited admin waiver (`source_type = 'admin_waiver'`).
 * Creates ZERO fake `payment_orders`, `payment_fulfillments`, or `credit_ledger` paid rows!
 */
export async function grantAdminWaiver(
  env,
  adminUser,
  campaignId,
  reason,
  { stepUp, clientIp = "0.0.0.0", requestId = null, fetchFn = fetch } = {}
) {
  const reqId = requestId || generateRequestId();
  if (!adminUser || adminUser.role !== "admin" || Number(adminUser.email_verified) !== 1) {
    return { ok: false, status: 403, code: "ADMIN_REQUIRED", message: "Verified administrator privileges required." };
  }

  const stepUpCheck = await verifyAdminStepUp(env, adminUser, stepUp, { consume: true, fetchFn });
  if (!stepUpCheck.ok) {
    return stepUpCheck;
  }

  const cleanReason = typeof reason === "string" ? reason.trim() : "";
  if (cleanReason.length < 5 || cleanReason.length > 500) {
    return {
      ok: false,
      status: 400,
      code: "WAIVER_REASON_REQUIRED",
      message: "A documented audit reason (5-500 characters) is required to grant an admin waiver."
    };
  }

  const cleanCampaignId = typeof campaignId === "string" ? campaignId.trim() : "";
  if (!cleanCampaignId) {
    return { ok: false, status: 400, code: "CAMPAIGN_ID_REQUIRED", message: "campaignId is required." };
  }

  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1")
    .bind(cleanCampaignId)
    .first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", message: "Campaign not found." };
  }

  const existingEnt = await env.DB.prepare(
    "SELECT id, source_type, status FROM campaign_entitlements WHERE campaign_id = ? LIMIT 1"
  ).bind(camp.id).first();
  if (existingEnt) {
    return {
      ok: false,
      status: 409,
      code: "CAMPAIGN_ALREADY_ENTITLED",
      message: `Campaign already has an existing entitlement record (status: ${existingEnt.status}).`
    };
  }

  const plan = PRICING_PLANS_V12[camp.plan_tier] || PRICING_PLANS_V12.standard;
  const snapRes = await createPlanSnapshot(env, plan.tier, { terms_version: plan.terms_version });
  const planSnapshotId = snapRes.ok ? snapRes.snapshot.id : null;
  const entitlementId = `ent_waiver_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;

  await env.DB.batch([
    env.DB.prepare(`
      INSERT INTO campaign_entitlements (
        id, campaign_id, user_id, source_type, order_id, plan_tier,
        testers_target, duration_days, buffer_days, terms_version, plan_snapshot_id,
        status, reason, granted_by
      ) VALUES (?, ?, ?, 'admin_waiver', NULL, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
    `).bind(
      entitlementId,
      camp.id,
      camp.user_id,
      plan.tier,
      plan.testers_target,
      plan.duration_days,
      plan.buffer_days,
      plan.terms_version,
      planSnapshotId,
      cleanReason,
      adminUser.id
    ),
    env.DB.prepare(`
      UPDATE campaigns
      SET payment_status = 'waived_admin',
          onboarding_step = MAX(onboarding_step, 3),
          status = CASE WHEN status = 'active' THEN 'active' ELSE 'onboarding' END,
          updated_at = datetime('now')
      WHERE id = ?
    `).bind(camp.id)
  ]);

  await writeRedactedAuditLog(env, {
    userId: adminUser.id,
    actorType: "admin",
    eventType: "admin.waiver_granted",
    targetId: camp.id,
    ipAddress: clientIp,
    requestId: reqId,
    metadata: {
      entitlement_id: entitlementId,
      source_type: "admin_waiver",
      plan_tier: plan.tier,
      reason: cleanReason,
      stepup_method: stepUpCheck.method
    },
    outcome: "success"
  });

  return {
    ok: true,
    status: 201,
    entitlement_id: entitlementId,
    campaign_id: camp.id,
    source_type: "admin_waiver",
    order_id: null,
    status_label: "active",
    reason: cleanReason,
    granted_by: adminUser.id
  };
}

// ============================================================================
// Read-Only Payment Discrepancy Report
// ============================================================================

export async function getPaymentDiscrepancyReport(env) {
  const [
    countsRow,
    currencyRows,
    reviewOrdersRows,
    unmatchedEventsRows,
    paidWithoutFulfillmentRows,
    fulfillmentWithoutEntitlementRows,
    pendingSummaryRow
  ] = await Promise.all([
    env.DB.prepare(`
      SELECT
        (SELECT COUNT(*) FROM payment_orders WHERE (status = 'paid' OR lifecycle_state = 'paid') AND lifecycle_state NOT IN ('refunded', 'canceled', 'expired', 'failed') AND COALESCE(provider, 'dodopayments') != 'promo_100') AS paid_orders_count,
        (SELECT COUNT(*) FROM payment_orders WHERE lifecycle_state IN ('refunded', 'partially_refunded')) AS refunded_orders_count,
        (SELECT COUNT(*) FROM payment_orders WHERE lifecycle_state = 'disputed') AS disputed_orders_count,
        (
          (SELECT COUNT(*) FROM payment_fulfillments) +
          (SELECT COUNT(*) FROM order_settlement_receipts osr
           INNER JOIN payment_orders po ON po.id = osr.order_id
           WHERE osr.source_type = 'dodo_paid'
             AND osr.amount_cents > 0
             AND po.lifecycle_state NOT IN ('refunded', 'canceled', 'expired', 'failed')
             AND NOT EXISTS (SELECT 1 FROM payment_fulfillments pf WHERE pf.order_id = osr.order_id))
        ) AS fulfillments_count,
        (SELECT COUNT(*) FROM order_settlement_receipts osr
         INNER JOIN payment_orders po ON po.id = osr.order_id
         WHERE osr.source_type = 'dodo_paid'
           AND osr.amount_cents > 0
           AND po.lifecycle_state NOT IN ('refunded', 'canceled', 'expired', 'failed')) AS v122_paid_receipts_count,
        (SELECT COUNT(*) FROM credit_ledger) AS ledger_entries_count,
        (
          (SELECT COUNT(*) FROM campaign_entitlements WHERE source_type = 'dodo_paid' AND status = 'active') +
          (SELECT COUNT(*) FROM service_entitlements se
           WHERE se.source_type = 'dodo_paid'
             AND se.state IN ('available', 'bound', 'in_service', 'completed')
             AND NOT EXISTS (SELECT 1 FROM campaign_entitlements ce WHERE ce.order_id = se.order_id))
        ) AS active_paid_entitlements_count,
        (SELECT COUNT(*) FROM campaign_entitlements WHERE source_type = 'admin_waiver' AND status = 'active') AS active_waiver_entitlements_count
    `).first(),
    env.DB.prepare(`
      SELECT
        COALESCE(currency, 'USD') AS currency,
        COALESCE(environment, 'live') AS environment,
        COUNT(*) AS paid_order_count,
        COALESCE(SUM(COALESCE(amount_cents, amount_usd * 100)), 0) AS total_amount_cents
      FROM payment_orders
      WHERE (status = 'paid' OR lifecycle_state = 'paid')
        AND lifecycle_state NOT IN ('refunded', 'canceled', 'expired', 'failed')
        AND COALESCE(provider, 'dodopayments') != 'promo_100'
      GROUP BY COALESCE(currency, 'USD'), COALESCE(environment, 'live')
      ORDER BY environment, currency
    `).all(),
    env.DB.prepare(`
      SELECT id, campaign_id, environment, plan_tier, amount_cents, currency, lifecycle_state, review_reason, created_at
      FROM payment_orders
      WHERE lifecycle_state = 'review_required' OR status = 'review_required'
      ORDER BY created_at DESC
      LIMIT 100
    `).all(),
    env.DB.prepare(`
      SELECT id, provider, environment, event_id, event_type, order_id, dodo_payment_id, process_status, created_at
      FROM payment_events
      WHERE process_status IN ('unmatched_order', 'review_required', 'retryable_error')
      ORDER BY created_at DESC
      LIMIT 100
    `).all(),
    env.DB.prepare(`
      SELECT po.id, po.campaign_id, po.environment, po.dodo_payment_id, po.amount_cents, po.currency, po.paid_at
      FROM payment_orders po
      LEFT JOIN payment_fulfillments pf ON pf.order_id = po.id
      LEFT JOIN order_settlement_receipts osr ON osr.order_id = po.id
      LEFT JOIN service_entitlements se ON se.order_id = po.id
      WHERE (po.status = 'paid' OR po.lifecycle_state = 'paid')
        AND po.lifecycle_state NOT IN ('refunded', 'canceled', 'expired', 'failed')
        AND COALESCE(po.provider, 'dodopayments') != 'promo_100'
        AND (
          (COALESCE(po.order_flow, 'legacy_campaign') = 'legacy_campaign' AND pf.id IS NULL)
          OR (po.order_flow = 'purchase_first_v1' AND (osr.id IS NULL OR se.id IS NULL))
        )
      ORDER BY po.created_at DESC
      LIMIT 100
    `).all(),
    env.DB.prepare(`
      SELECT pf.id, pf.order_id, pf.campaign_id, pf.environment, pf.dodo_payment_id, pf.fulfilled_at
      FROM payment_fulfillments pf
      LEFT JOIN campaign_entitlements ce ON ce.campaign_id = pf.campaign_id AND ce.order_id = pf.order_id
      WHERE ce.id IS NULL
      ORDER BY pf.fulfilled_at DESC
      LIMIT 100
    `).all(),
    env.DB.prepare(`
      SELECT
        COUNT(*) AS pending_count,
        MIN(created_at) AS oldest_pending_at,
        CAST((julianday('now') - julianday(MIN(created_at))) * 86400 AS INTEGER) AS oldest_age_seconds
      FROM payment_orders
      WHERE lifecycle_state IN ('created', 'checkout_pending', 'awaiting_payment')
    `).first()
  ]);

  const totalsByCurrency = currencyRows?.results || [];
  const liveTotalsByCurrency = totalsByCurrency.filter(
    (r) => String(r.environment || "live").toLowerCase() === "live"
  );
  const testTotalsByCurrency = totalsByCurrency.filter(
    (r) => String(r.environment || "").toLowerCase() === "test"
  );
  const reviewOrders = reviewOrdersRows?.results || [];
  const unmatchedEvents = unmatchedEventsRows?.results || [];
  const paidWithoutFulfillment = paidWithoutFulfillmentRows?.results || [];
  const fulfillmentWithoutEntitlement = fulfillmentWithoutEntitlementRows?.results || [];

  const paidTotalCents = totalsByCurrency.reduce((acc, r) => acc + Number(r.total_amount_cents || 0), 0);
  const livePaidTotalCents = liveTotalsByCurrency.reduce((acc, r) => acc + Number(r.total_amount_cents || 0), 0);
  const testPaidTotalCents = testTotalsByCurrency.reduce((acc, r) => acc + Number(r.total_amount_cents || 0), 0);
  const primaryCurrency = liveTotalsByCurrency[0]?.currency || totalsByCurrency[0]?.currency || "USD";
  const refundedCount = Number(countsRow?.refunded_orders_count || 0);
  const disputedCount = Number(countsRow?.disputed_orders_count || 0);

  const anomalies = [
    ...reviewOrders.map((o) => ({
      code: "ORDER_REVIEW_REQUIRED",
      order_id: o.id,
      campaign_id: o.campaign_id,
      reason: o.review_reason || "manual_review"
    })),
    ...unmatchedEvents.map((e) => ({
      code: "EVENT_ANOMALY",
      event_id: e.event_id,
      order_id: e.order_id || undefined,
      reason: `${e.event_type}:${e.process_status}`
    })),
    ...paidWithoutFulfillment.map((o) => ({
      code: "PAID_WITHOUT_FULFILLMENT",
      order_id: o.id,
      campaign_id: o.campaign_id,
      reason: "Paid order lacks fulfillment or service entitlement record"
    })),
    ...fulfillmentWithoutEntitlement.map((f) => ({
      code: "FULFILLMENT_WITHOUT_ENTITLEMENT",
      order_id: f.order_id,
      campaign_id: f.campaign_id,
      reason: "Fulfillment lacks campaign_entitlements record"
    }))
  ];

  const hasDiscrepancies = anomalies.length > 0;

  return {
    ok: true,
    generated_at: new Date().toISOString(),
    paid_total_cents: paidTotalCents,
    live_paid_total_cents: livePaidTotalCents,
    test_paid_total_cents: testPaidTotalCents,
    currency: primaryCurrency,
    review_required_count: reviewOrders.length,
    unmatched_events_count: unmatchedEvents.length,
    refunded_count: refundedCount,
    disputed_count: disputedCount,
    anomalies,
    counts: {
      paid_orders_count: Number(countsRow?.paid_orders_count || 0),
      refunded_orders_count: refundedCount,
      disputed_orders_count: disputedCount,
      fulfillments_count: Number(countsRow?.fulfillments_count || 0),
      v122_paid_receipts_count: Number(countsRow?.v122_paid_receipts_count || 0),
      ledger_entries_count: Number(countsRow?.ledger_entries_count || 0),
      active_paid_entitlements_count: Number(countsRow?.active_paid_entitlements_count || 0),
      active_waiver_entitlements_count: Number(countsRow?.active_waiver_entitlements_count || 0)
    },
    totals_by_currency: totalsByCurrency,
    live_totals_by_currency: liveTotalsByCurrency,
    test_totals_by_currency: testTotalsByCurrency,
    review_required_orders: reviewOrders,
    unmatched_events: unmatchedEvents,
    paid_without_fulfillment: paidWithoutFulfillment,
    fulfillment_without_entitlement: fulfillmentWithoutEntitlement,
    pending_orders_summary: {
      count: Number(pendingSummaryRow?.pending_count || 0),
      oldest_pending_at: pendingSummaryRow?.oldest_pending_at || null,
      oldest_age_seconds: pendingSummaryRow?.oldest_age_seconds ?? null
    },
    has_discrepancies: hasDiscrepancies
  };
}

// ============================================================================
// Audited Admin Discrepancy Override for Verified Settled Dodo Orders (Wave 2)
// ============================================================================

/**
 * Allows a step-up verified administrator to approve and fulfill an order stuck in
 * `lifecycle_state = 'review_required'` (e.g. `AMOUNT_MISMATCH`, `CURRENCY_MISMATCH`,
 * `PRODUCT_ID_MISMATCH`) ONLY after authoritatively verifying that Dodo actually settled
 * the payment (`status = 'succeeded'`). NEVER grants an unpaid, pending, or failed order!
 */
export async function adminApproveSettledDiscrepancy(
  env,
  adminUser,
  request,
  orderId,
  body = {},
  { fetchFn = fetch, clientIp = "0.0.0.0", requestId = null } = {}
) {
  const reqId = requestId || generateRequestId();
  if (!adminUser || adminUser.role !== "admin" || Number(adminUser.email_verified) !== 1) {
    return { ok: false, status: 403, code: "ADMIN_REQUIRED", message: "Verified administrator privileges required." };
  }

  const stepUpCheck = await verifyAdminStepUp(env, adminUser, request, { consume: true, fetchFn });
  if (!stepUpCheck.ok) {
    return stepUpCheck;
  }

  const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 500) : "";
  if (reason.length < 5) {
    return {
      ok: false,
      status: 400,
      code: "DISCREPANCY_REASON_REQUIRED",
      message: "A documented audit reason (min 5 characters) is required to approve a settled discrepancy."
    };
  }

  const cleanOrderId =
    (typeof orderId === "string" && orderId.trim()) ||
    (typeof body?.order_id === "string" && body.order_id.trim()) ||
    "";
  if (!cleanOrderId) {
    return { ok: false, status: 400, code: "ORDER_ID_REQUIRED", message: "order_id is required." };
  }

  const order = await env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? LIMIT 1")
    .bind(cleanOrderId)
    .first();
  if (!order) {
    return { ok: false, status: 404, code: "ORDER_NOT_FOUND", message: "Payment order not found." };
  }

  if (order.lifecycle_state !== "review_required" && order.status !== "review_required") {
    return {
      ok: false,
      status: 409,
      code: "ORDER_NOT_IN_REVIEW",
      order_id: order.id,
      lifecycle_state: order.lifecycle_state || order.status,
      message: "Only orders in 'review_required' state can be approved via settled discrepancy override."
    };
  }

  const settings = await getDodoSettings(env);
  const runtimeEnv = resolveDodoEnvironment(env, settings);
  const orderEnv = String(order.environment || "live").toLowerCase();
  if (orderEnv !== runtimeEnv) {
    return {
      ok: false,
      status: 409,
      code: "ENVIRONMENT_MISMATCH",
      order_id: order.id,
      message: `Order environment '${orderEnv}' does not match active runtime environment '${runtimeEnv}'.`
    };
  }

  const candidateSessionId = typeof order.dodo_session_id === "string" ? order.dodo_session_id.trim() : "";
  const candidatePaymentId =
    (typeof order.dodo_payment_id === "string" && order.dodo_payment_id.trim()) ||
    (typeof body?.dodo_payment_id === "string" && body.dodo_payment_id.trim()) ||
    "";

  let authoritativePayment = null;
  let proofSource = null;
  let authoritativeLookupAttempted = false;
  let authoritativeLookupRetryable = false;

  if ((candidateSessionId || candidatePaymentId) && getDodoApiKey(env, orderEnv)) {
    authoritativeLookupAttempted = true;
    const lookup = await fetchAuthoritativeDodoPayment(
      env,
      orderEnv,
      { sessionId: candidateSessionId, paymentId: candidatePaymentId },
      fetchFn
    );
    if (lookup.ok) {
      if (!lookup.settled || !lookup.payment || lookup.payment.status !== "succeeded") {
        await writeRedactedAuditLog(env, {
          userId: adminUser.id,
          actorType: "admin",
          eventType: "admin.settled_discrepancy_denied",
          targetId: order.id,
          ipAddress: clientIp,
          requestId: reqId,
          metadata: {
            code: "PAYMENT_NOT_SETTLED",
            payment_status: lookup.payment?.status || "unpaid",
            reason,
            stepup_method: stepUpCheck.method
          },
          outcome: "denied"
        });
        return {
          ok: false,
          status: 409,
          code: "PAYMENT_NOT_SETTLED",
          order_id: order.id,
          payment_status: lookup.payment?.status || "unpaid",
          message: "Authoritative Dodo lookup confirms this payment is NOT settled (status !== 'succeeded'). Unpaid or failed orders cannot be granted."
        };
      }
      authoritativePayment = lookup.payment;
      proofSource = "dodo_api";
    } else if (lookup.retryable) {
      authoritativeLookupRetryable = true;
    }
  }

  // Fallback ONLY to existing durable local settlement proofs (`order_settlement_receipts` or verified `payment_events`)
  // when live Dodo lookup was not configured/available (never overrides an authoritative unpaid response above!).
  if (!authoritativePayment) {
    const existingReceipt = await env.DB.prepare(
      "SELECT * FROM order_settlement_receipts WHERE order_id = ? LIMIT 1"
    )
      .bind(order.id)
      .first()
      .catch(() => null);

    if (existingReceipt && existingReceipt.source_type === "dodo_paid" && existingReceipt.provider_payment_id) {
      authoritativePayment = {
        payment_id: existingReceipt.provider_payment_id,
        status: "succeeded",
        total_amount: Number(existingReceipt.amount_cents || order.amount_cents || 0),
        currency: existingReceipt.currency || order.currency || "USD",
        product_cart: [{ product_id: order.dodo_product_id || "override_verified", quantity: Number(order.quantity || 1) }],
        metadata: {
          order_id: order.id,
          user_id: order.user_id,
          ...(order.campaign_id ? { campaign_id: order.campaign_id } : {}),
          order_flow: order.order_flow === "purchase_first_v1" ? "purchase_first_v1" : "legacy_campaign",
          environment: orderEnv
        }
      };
      proofSource = "order_settlement_receipt";
    }
  }

  if (!authoritativePayment) {
    const settledEvent = await env.DB.prepare(
      `SELECT * FROM payment_events
       WHERE order_id = ? AND provider = 'dodopayments' AND environment = ? AND event_type = 'payment.succeeded'
       ORDER BY created_at DESC LIMIT 1`
    )
      .bind(order.id, orderEnv)
      .first()
      .catch(() => null);

    if (settledEvent) {
      let parsedEv = {};
      try {
        parsedEv = JSON.parse(settledEvent.payload_redacted_json || "{}");
      } catch {
        parsedEv = {};
      }
      const evData = parsedEv?.data && typeof parsedEv.data === "object" ? parsedEv.data : parsedEv;
      const evPayId =
        (typeof settledEvent.dodo_payment_id === "string" && settledEvent.dodo_payment_id.trim()) ||
        (typeof evData?.payment_id === "string" && evData.payment_id.trim()) ||
        candidatePaymentId;
      if (evData?.status === "succeeded" && evPayId) {
        const existingMeta = evData?.metadata && typeof evData.metadata === "object" ? evData.metadata : {};
        authoritativePayment = {
          ...evData,
          payment_id: evPayId,
          status: "succeeded",
          metadata: {
            order_id: existingMeta.order_id || order.id,
            user_id: existingMeta.user_id || order.user_id,
            ...(order.campaign_id ? { campaign_id: existingMeta.campaign_id || order.campaign_id } : {}),
            order_flow:
              existingMeta.order_flow || (order.order_flow === "purchase_first_v1" ? "purchase_first_v1" : "legacy_campaign"),
            environment: existingMeta.environment || orderEnv
          }
        };
        proofSource = "payment_events";
      }
    }
  }

  if (!authoritativePayment || authoritativePayment.status !== "succeeded") {
    await writeRedactedAuditLog(env, {
      userId: adminUser.id,
      actorType: "admin",
      eventType: "admin.settled_discrepancy_denied",
      targetId: order.id,
      ipAddress: clientIp,
      requestId: reqId,
      metadata: {
        code: authoritativeLookupRetryable ? "PROVIDER_LOOKUP_UNAVAILABLE" : "PAYMENT_NOT_SETTLED",
        lookup_attempted: authoritativeLookupAttempted,
        reason,
        stepup_method: stepUpCheck.method
      },
      outcome: "denied"
    });
    if (authoritativeLookupRetryable) {
      return {
        ok: false,
        status: 503,
        retryable: true,
        code: "PROVIDER_LOOKUP_UNAVAILABLE",
        order_id: order.id,
        message: "Payment provider lookup temporarily unavailable and no durable settlement receipt exists; retry shortly."
      };
    }
    return {
      ok: false,
      status: 409,
      code: "PAYMENT_NOT_SETTLED",
      order_id: order.id,
      message: "Cannot approve discrepancy override without verified Dodo settlement proof (status = 'succeeded')."
    };
  }

  const verifiedPaymentId =
    (typeof authoritativePayment.payment_id === "string" && authoritativePayment.payment_id.trim()) ||
    (typeof authoritativePayment.id === "string" && authoritativePayment.id.trim()) ||
    candidatePaymentId;

  const recRes = await reconcileDodoPayment(
    env,
    {
      source: "admin_discrepancy_override",
      environment: orderEnv,
      runtimeEnvironment: runtimeEnv,
      eventId: null,
      eventType: "verify_lookup",
      expectedOrderId: order.id,
      paymentPayload: authoritativePayment,
      approvedDiscrepancyOverride: true,
      clientIp,
      requestId: reqId
    },
    fetchFn
  );

  if (!recRes.ok) {
    await writeRedactedAuditLog(env, {
      userId: adminUser.id,
      actorType: "admin",
      eventType: "admin.settled_discrepancy_failed",
      targetId: order.id,
      ipAddress: clientIp,
      requestId: reqId,
      metadata: {
        code: recRes.code || "RECONCILE_FAILED",
        reasons: recRes.reasons || null,
        proof_source: proofSource,
        reason,
        stepup_method: stepUpCheck.method
      },
      outcome: "denied"
    });
    return recRes;
  }

  // Persist explicit audited marker on payment_orders even if reconcileDodoPayment hit an idempotent replay path
  await env.DB.prepare(
    `UPDATE payment_orders
     SET review_reason = 'APPROVED_DISCREPANCY_OVERRIDE',
         status = 'paid',
         lifecycle_state = 'paid',
         fulfillment_state = CASE WHEN fulfillment_state = 'blocked_shortfall' THEN 'blocked_shortfall' ELSE 'fulfilled' END
     WHERE id = ? AND lifecycle_state NOT IN ('refunded', 'partially_refunded', 'disputed')`
  )
    .bind(order.id)
    .run();

  await writeRedactedAuditLog(env, {
    userId: adminUser.id,
    actorType: "admin",
    eventType: "admin.settled_discrepancy_approved",
    targetId: order.id,
    ipAddress: clientIp,
    requestId: reqId,
    metadata: {
      original_review_reason: order.review_reason || null,
      new_review_reason: "APPROVED_DISCREPANCY_OVERRIDE",
      dodo_payment_id: verifiedPaymentId,
      proof_source: proofSource,
      entitlement_id: recRes.entitlement_id || null,
      campaign_id: order.campaign_id || null,
      reason,
      stepup_method: stepUpCheck.method
    },
    outcome: "success"
  });

  return {
    ok: true,
    status: 200,
    approved_override: true,
    order_id: order.id,
    campaign_id: order.campaign_id || null,
    entitlement_id: recRes.entitlement_id || null,
    dodo_payment_id: verifiedPaymentId,
    lifecycle_state: "paid",
    fulfillment_state: recRes.fulfillment_state || "fulfilled",
    review_reason: "APPROVED_DISCREPANCY_OVERRIDE",
    original_review_reason: order.review_reason || null,
    proof_source: proofSource,
    approved_by: adminUser.id,
    reason
  };
}

// ============================================================================
// BP-01: Full Dodo Subscription Lifecycle & Webhook Diagnostics (Wave V18)
// ============================================================================

async function resolvePlanTierFromSubscription(env, { metaPlanTier = "", productId = "", order = null, existingSub = null } = {}) {
  const candidates = [
    order?.plan_tier,
    existingSub?.plan_tier,
    metaPlanTier,
  ];
  for (const c of candidates) {
    const clean = typeof c === "string" ? c.trim().toLowerCase() : "";
    if (clean && PRICING_PLANS_V12[clean]) return clean;
  }
  const cleanProd = typeof productId === "string" ? productId.trim() : "";
  if (cleanProd) {
    const settings = await getDodoSettings(env).catch(() => ({}));
    if (settings.dodo_product_basic === cleanProd) return "basic";
    if (settings.dodo_product_standard === cleanProd) return "standard";
    if (settings.dodo_product_premium === cleanProd) return "premium";
  }
  return "standard";
}

function addDaysToIso(baseIso, days) {
  const baseMs = Date.parse(baseIso || "");
  const startMs = Number.isFinite(baseMs) ? baseMs : Date.now();
  return new Date(startMs + Math.max(1, Number(days || 14)) * 24 * 60 * 60 * 1000).toISOString();
}

async function reconcileDodoSubscriptionEvent(
  env,
  {
    eventType,
    eventId = null,
    eventRec = null,
    eventEnv = "live",
    source = "webhook",
    initialData = {},
    clientIp = "0.0.0.0",
    requestId = null,
  }
) {
  const cleanEventType = String(eventType || "").trim().toLowerCase();
  const data = initialData && typeof initialData === "object" ? initialData : {};
  const subId =
    (typeof data.subscription_id === "string" && data.subscription_id.trim()) ||
    (typeof data.id === "string" && data.id.trim()) ||
    "";

  if (!subId) {
    await markPaymentEventStatus(env, eventRec?.rowId, "review_required");
    return {
      ok: false,
      status: 400,
      code: "MISSING_SUBSCRIPTION_ID",
      message: "Subscription event payload lacks subscription_id.",
    };
  }

  const meta = data.metadata && typeof data.metadata === "object" ? data.metadata : {};
  const metaOrderId = typeof meta.order_id === "string" ? meta.order_id.trim() : "";
  const metaUserId = typeof meta.user_id === "string" ? meta.user_id.trim() : "";
  const metaCampaignId = typeof meta.campaign_id === "string" ? meta.campaign_id.trim() : "";
  const metaPlanTier = typeof meta.plan_tier === "string" ? meta.plan_tier.trim().toLowerCase() : "";
  const customerEmailRaw =
    (typeof data.customer?.email === "string" && data.customer.email.trim()) ||
    (typeof data.customer_email === "string" && data.customer_email.trim()) ||
    "";
  const customerEmail = customerEmailRaw.toLowerCase();
  const customerId =
    (typeof data.customer?.customer_id === "string" && data.customer.customer_id.trim()) ||
    (typeof data.customer_id === "string" && data.customer_id.trim()) ||
    null;
  const productId = typeof data.product_id === "string" ? data.product_id.trim() : null;
  const paymentId =
    (typeof data.payment_id === "string" && data.payment_id.trim()) ||
    (typeof data.latest_payment_id === "string" && data.latest_payment_id.trim()) ||
    `subpay_${subId}`;
  const currency = String(data.currency || "USD").trim().toUpperCase() || "USD";
  const periodStart =
    (typeof data.previous_billing_date === "string" && data.previous_billing_date.trim()) ||
    (typeof data.current_period_start === "string" && data.current_period_start.trim()) ||
    new Date().toISOString();
  const periodEnd =
    (typeof data.next_billing_date === "string" && data.next_billing_date.trim()) ||
    (typeof data.current_period_end === "string" && data.current_period_end.trim()) ||
    null;

  // Lookup existing subscription, order, and customer user
  const existingSub = await env.DB.prepare("SELECT * FROM dodo_subscriptions WHERE id = ? LIMIT 1")
    .bind(subId)
    .first()
    .catch(() => null);

  let order = null;
  const candidateOrderId = metaOrderId || existingSub?.order_id || "";
  if (candidateOrderId) {
    order = await env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? LIMIT 1")
      .bind(candidateOrderId)
      .first()
      .catch(() => null);
  }

  let user = null;
  const candidateUserId = order?.user_id || existingSub?.user_id || metaUserId || "";
  if (candidateUserId) {
    user = await env.DB.prepare("SELECT id, email, name FROM users WHERE id = ? LIMIT 1")
      .bind(candidateUserId)
      .first()
      .catch(() => null);
  }
  if (!user && customerEmail) {
    user = await env.DB.prepare("SELECT id, email, name FROM users WHERE LOWER(email) = ? LIMIT 1")
      .bind(customerEmail)
      .first()
      .catch(() => null);
  }

  if (!user) {
    await markPaymentEventStatus(env, eventRec?.rowId, "unmatched_order", candidateOrderId || null, paymentId);
    await writeRedactedAuditLog(env, {
      actorType: source,
      eventType: "subscription.unmatched_customer",
      targetId: subId,
      ipAddress: clientIp,
      requestId,
      metadata: {
        event_type: cleanEventType,
        subscription_id: subId,
        order_id: candidateOrderId || null,
        product_id: productId,
        environment: eventEnv,
      },
      outcome: "review_required",
    });
    return {
      ok: false,
      status: 404,
      code: "SUBSCRIPTION_USER_NOT_FOUND",
      lifecycle_state: "review_required",
      subscription_id: subId,
      message: "No matching internal GOOtester user found for this Dodo subscription.",
    };
  }

  const planTier = await resolvePlanTierFromSubscription(env, {
    metaPlanTier,
    productId,
    order,
    existingSub,
  });
  const plan = PRICING_PLANS_V12[planTier] || PRICING_PLANS_V12.standard;
  const rawAmt = Number(data.recurring_pre_tax_amount ?? data.total_amount ?? data.amount ?? plan.amount_cents);
  const amountCents = Number.isFinite(rawAmt) && rawAmt >= 0 ? Math.round(rawAmt) : plan.amount_cents;
  const resolvedCampaignId = metaCampaignId || order?.campaign_id || existingSub?.campaign_id || null;

  // Idempotency guard for exact replayed subscription event
  if (eventId && existingSub?.last_event_id && existingSub.last_event_id === eventId) {
    await markPaymentEventStatus(env, eventRec?.rowId, "processed", existingSub.order_id || null, paymentId);
    return {
      ok: true,
      status: 200,
      duplicate: true,
      subscription_id: subId,
      order_id: existingSub.order_id || null,
      entitlement_id: existingSub.entitlement_id || null,
      campaign_id: existingSub.campaign_id || resolvedCampaignId,
      subscription_status: existingSub.status,
      lifecycle_state: existingSub.status === "active" ? "paid" : existingSub.status,
      fulfillment_state: existingSub.entitlement_id ? "fulfilled" : "pending",
    };
  }

  // A. Activation & Renewal Events (`subscription.active`, `subscription.renewed`, `subscription.plan_changed`)
  if (
    cleanEventType === "subscription.active" ||
    cleanEventType === "subscription.renewed" ||
    cleanEventType === "subscription.plan_changed"
  ) {
    const isRenewal = cleanEventType === "subscription.renewed" && Boolean(existingSub);
    const nextRenewalCount = isRenewal
      ? Number(existingSub?.renewal_count || 0) + 1
      : Number(existingSub?.renewal_count || 0);

    let orderId = order?.id || existingSub?.order_id || null;
    let entitlementId = existingSub?.entitlement_id || null;
    let fulfilledNow = false;
    let renewedWindowId = null;

    // 1. Ensure a paid order + settlement receipt + service_entitlement exists for initial activation
    if (!entitlementId) {
      if (orderId) {
        const existingEnt = await env.DB.prepare(
          "SELECT id FROM service_entitlements WHERE order_id = ? LIMIT 1"
        )
          .bind(orderId)
          .first()
          .catch(() => null);
        if (existingEnt?.id) {
          entitlementId = existingEnt.id;
        }
      }

      if (!entitlementId) {
        if (!orderId) {
          orderId = `ord_sub_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
          const reqKey = `dodo_sub_${subId}`;
          const reqHash = await sha256Hex(`${subId}:${user.id}:${plan.tier}:${amountCents}`);
          await env.DB.prepare(
            `INSERT OR IGNORE INTO payment_orders (
               id, user_id, user_email, campaign_id, plan_tier, amount_usd, credits_granted,
               provider, dodo_payment_id, dodo_product_id, webhook_id, status,
               created_at, paid_at, environment, amount_cents, currency, quantity,
               lifecycle_state, terms_version, target_testers_snapshot, service_days_snapshot,
               buffer_days_snapshot, request_key, request_hash, fulfillment_state,
               discount_cents, order_flow, refund_hold_state, order_revision
             ) VALUES (?, ?, ?, ?, ?, ?, 1, 'dodopayments', ?, ?, ?, 'paid',
                       datetime('now'), datetime('now'), ?, ?, ?, 1,
                       'paid', ?, ?, ?, ?, ?, ?, 'fulfilled', 0, 'purchase_first_v1', 'none', 1)`
          )
            .bind(
              orderId,
              user.id,
              user.email || customerEmail || "unknown@example.test",
              resolvedCampaignId,
              plan.tier,
              Math.round(amountCents / 100),
              paymentId,
              productId,
              eventId,
              eventEnv,
              amountCents,
              currency,
              plan.terms_version,
              plan.target_testers,
              plan.service_days,
              plan.buffer_days,
              reqKey,
              reqHash
            )
            .run();
        }

        const existingReceipt = await env.DB.prepare(
          "SELECT id FROM order_settlement_receipts WHERE order_id = ? LIMIT 1"
        )
          .bind(orderId)
          .first()
          .catch(() => null);
        const receiptId = existingReceipt?.id || `osr_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
        if (!existingReceipt) {
          await env.DB.prepare(
            `INSERT OR IGNORE INTO order_settlement_receipts (
               id, order_id, user_id, order_flow, source_type, provider, environment,
               provider_payment_id, amount_cents, currency, verified_event_id, settled_at
             ) VALUES (?, ?, ?, 'purchase_first_v1', 'dodo_paid', 'dodopayments', ?, ?, ?, ?, ?, datetime('now'))`
          )
            .bind(receiptId, orderId, user.id, eventEnv, paymentId, amountCents, currency, eventId)
            .run();
        }

        entitlementId = `sent_sub_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
        const ledgerReason = `Dodo ${eventEnv} subscription ${subId} (${plan.name}) activation`;
        await env.DB.batch([
          env.DB.prepare(
            `INSERT OR IGNORE INTO service_entitlements (
               id, order_id, settlement_receipt_id, user_id, source_type, plan_snapshot_id,
               plan_tier, amount_cents, currency, target_testers, service_days, buffer_days,
               terms_version, state, hold_state, valid_until, revision, granted_at, updated_at
             ) VALUES (?, ?, ?, ?, 'dodo_paid', ?, ?, ?, ?, ?, ?, ?, ?, 'available', 'none', ?, 1, datetime('now'), datetime('now'))`
          ).bind(
            entitlementId,
            orderId,
            receiptId,
            user.id,
            order?.plan_snapshot_id || null,
            plan.tier,
            amountCents,
            currency,
            order?.target_testers_snapshot ?? plan.target_testers,
            order?.service_days_snapshot ?? plan.service_days,
            order?.buffer_days_snapshot ?? plan.buffer_days,
            order?.terms_version || plan.terms_version,
            periodEnd
          ),
          env.DB.prepare(
            `INSERT INTO credit_ledger (user_id, campaign_id, order_id, plan_tier, delta, balance_after, reason)
             VALUES (?, ?, ?, ?, 1, COALESCE((SELECT SUM(delta) FROM credit_ledger WHERE user_id = ?), 0) + 1, ?)`
          ).bind(user.id, resolvedCampaignId, orderId, plan.tier, user.id, ledgerReason),
          env.DB.prepare(
            `UPDATE payment_orders
             SET status = 'paid',
                 lifecycle_state = 'paid',
                 fulfillment_state = 'fulfilled',
                 dodo_payment_id = COALESCE(dodo_payment_id, ?),
                 webhook_id = COALESCE(webhook_id, ?),
                 paid_at = COALESCE(paid_at, datetime('now')),
                 order_revision = COALESCE(order_revision, 1) + 1
             WHERE id = ? AND status NOT IN ('refunded', 'partially_refunded', 'disputed')`
          ).bind(paymentId, eventId, orderId),
        ]);
        fulfilledNow = true;
      }
    }

    // 2. On renewal (or recovery from on_hold), clear holds and open/extend the active contract window!
    if (entitlementId) {
      await env.DB.prepare(
        `UPDATE service_entitlements
         SET hold_state = 'none',
             hold_reason = NULL,
             state = CASE WHEN state IN ('revoked', 'expired', 'completed') THEN 'in_service' ELSE state END,
             valid_until = COALESCE(?, valid_until),
             revision = revision + 1,
             updated_at = datetime('now')
         WHERE id = ?`
      )
        .bind(periodEnd, entitlementId)
        .run()
        .catch(() => {});
    }

    // Resolve bound campaign via entitlement_bindings if not passed directly
    let boundCampaignId = resolvedCampaignId;
    if (!boundCampaignId && entitlementId) {
      const bindRow = await env.DB.prepare(
        "SELECT campaign_id FROM entitlement_bindings WHERE entitlement_id = ? LIMIT 1"
      )
        .bind(entitlementId)
        .first()
        .catch(() => null);
      if (bindRow?.campaign_id) boundCampaignId = bindRow.campaign_id;
    }

    if (boundCampaignId) {
      await env.DB.prepare(
        `UPDATE campaign_entitlements
         SET status = 'active', updated_at = datetime('now')
         WHERE campaign_id = ? AND status NOT IN ('refunded', 'disputed')`
      )
        .bind(boundCampaignId)
        .run()
        .catch(() => {});

      await env.DB.prepare(
        `UPDATE campaigns
         SET payment_status = 'paid',
             service_state = CASE WHEN service_state = 'review_hold' THEN 'in_service' ELSE service_state END,
             status = CASE WHEN status IN ('paused', 'completed') THEN 'active' ELSE status END,
             updated_at = datetime('now')
         WHERE id = ?`
      )
        .bind(boundCampaignId)
        .run()
        .catch(() => {});

      if (isRenewal) {
        const latestWin = await env.DB.prepare(
          "SELECT * FROM service_windows WHERE campaign_id = ? ORDER BY attempt_no DESC LIMIT 1"
        )
          .bind(boundCampaignId)
          .first()
          .catch(() => null);
        const nowIso = new Date().toISOString();
        const nextEndIso = periodEnd || addDaysToIso(nowIso, plan.service_days + plan.buffer_days);
        if (latestWin && ["active", "pending_start"].includes(String(latestWin.status || ""))) {
          await env.DB.prepare(
            `UPDATE service_windows
             SET service_end_at = ?,
                 service_days = service_days + ?,
                 updated_at = ?
             WHERE id = ?`
          )
            .bind(nextEndIso, plan.service_days, nowIso, latestWin.id)
            .run()
            .catch(() => {});
          renewedWindowId = latestWin.id;
        } else {
          const nextAttempt = Number(latestWin?.attempt_no || 0) + 1;
          renewedWindowId = `swin_${Date.now().toString(36)}_${randomOpaqueToken("", 5)}`;
          const serviceEndIso = addDaysToIso(nowIso, plan.service_days);
          const bufferEndIso = periodEnd || addDaysToIso(nowIso, plan.service_days + plan.buffer_days);
          await env.DB.prepare(
            `INSERT INTO service_windows (
               id, campaign_id, attempt_no, plan_tier, service_days, buffer_days, terms_version,
               status, setup_ready_at, recruitment_started_at, started_at, service_end_at, buffer_end_at,
               started_by, created_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?)`
          )
            .bind(
              renewedWindowId,
              boundCampaignId,
              nextAttempt,
              plan.tier,
              plan.service_days,
              plan.buffer_days,
              plan.terms_version,
              nowIso,
              nowIso,
              nowIso,
              serviceEndIso,
              bufferEndIso,
              "dodo_subscription_renewal",
              nowIso,
              nowIso
            )
            .run()
            .catch(() => {});
        }
      }
    }

    // 3. Upsert authoritative `dodo_subscriptions` row
    await env.DB.prepare(
      `INSERT INTO dodo_subscriptions (
         id, user_id, user_email, order_id, entitlement_id, campaign_id,
         plan_tier, dodo_product_id, dodo_customer_id, environment, status,
         billing_interval, amount_cents, currency, current_period_start, current_period_end,
         renewal_count, last_payment_id, last_event_id, last_event_type, metadata_json,
         created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
       ON CONFLICT(id) DO UPDATE SET
         order_id = COALESCE(excluded.order_id, dodo_subscriptions.order_id),
         entitlement_id = COALESCE(excluded.entitlement_id, dodo_subscriptions.entitlement_id),
         campaign_id = COALESCE(excluded.campaign_id, dodo_subscriptions.campaign_id),
         plan_tier = excluded.plan_tier,
         dodo_product_id = COALESCE(excluded.dodo_product_id, dodo_subscriptions.dodo_product_id),
         dodo_customer_id = COALESCE(excluded.dodo_customer_id, dodo_subscriptions.dodo_customer_id),
         status = 'active',
         amount_cents = excluded.amount_cents,
         currency = excluded.currency,
         current_period_start = COALESCE(excluded.current_period_start, dodo_subscriptions.current_period_start),
         current_period_end = COALESCE(excluded.current_period_end, dodo_subscriptions.current_period_end),
         renewal_count = excluded.renewal_count,
         last_payment_id = COALESCE(excluded.last_payment_id, dodo_subscriptions.last_payment_id),
         last_event_id = COALESCE(excluded.last_event_id, dodo_subscriptions.last_event_id),
         last_event_type = excluded.last_event_type,
         metadata_json = excluded.metadata_json,
         updated_at = datetime('now')`
    )
      .bind(
        subId,
        user.id,
        user.email || customerEmail || null,
        orderId,
        entitlementId,
        boundCampaignId,
        plan.tier,
        productId,
        customerId,
        eventEnv,
        String(data.payment_frequency_interval || data.billing_interval || "monthly").toLowerCase(),
        amountCents,
        currency,
        periodStart,
        periodEnd,
        nextRenewalCount,
        paymentId,
        eventId,
        cleanEventType,
        JSON.stringify(meta)
      )
      .run();

    await markPaymentEventStatus(env, eventRec?.rowId, "processed", orderId, paymentId);
    await writeRedactedAuditLog(env, {
      userId: user.id,
      actorType: source,
      eventType: isRenewal ? "subscription.renewed" : "subscription.activated",
      targetId: subId,
      ipAddress: clientIp,
      requestId,
      metadata: {
        subscription_id: subId,
        order_id: orderId,
        entitlement_id: entitlementId,
        campaign_id: boundCampaignId,
        plan_tier: plan.tier,
        renewal_count: nextRenewalCount,
        renewed_window_id: renewedWindowId,
        environment: eventEnv,
      },
      outcome: "success",
    });

    return {
      ok: true,
      status: 200,
      settled: true,
      fulfilled: fulfilledNow || isRenewal,
      is_subscription: true,
      subscription_id: subId,
      subscription_status: "active",
      renewal_count: nextRenewalCount,
      renewed_window_id: renewedWindowId,
      order_id: orderId,
      entitlement_id: entitlementId,
      campaign_id: boundCampaignId,
      plan_tier: plan.tier,
      lifecycle_state: "paid",
      fulfillment_state: "fulfilled",
    };
  }

  // B. Hold / Failure Events (`subscription.on_hold`, `subscription.failed`)
  if (cleanEventType === "subscription.on_hold" || cleanEventType === "subscription.failed") {
    const nextSubStatus = cleanEventType === "subscription.failed" ? "failed" : "on_hold";
    await env.DB.prepare(
      `INSERT INTO dodo_subscriptions (
         id, user_id, user_email, order_id, entitlement_id, campaign_id,
         plan_tier, dodo_product_id, dodo_customer_id, environment, status,
         amount_cents, currency, current_period_start, current_period_end,
         last_payment_id, last_event_id, last_event_type, metadata_json,
         created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
       ON CONFLICT(id) DO UPDATE SET
         status = excluded.status,
         last_event_id = COALESCE(excluded.last_event_id, dodo_subscriptions.last_event_id),
         last_event_type = excluded.last_event_type,
         updated_at = datetime('now')`
    )
      .bind(
        subId,
        user.id,
        user.email || customerEmail || null,
        existingSub?.order_id || order?.id || null,
        existingSub?.entitlement_id || null,
        resolvedCampaignId,
        plan.tier,
        productId,
        customerId,
        eventEnv,
        nextSubStatus,
        amountCents,
        currency,
        periodStart,
        periodEnd,
        paymentId,
        eventId,
        cleanEventType,
        JSON.stringify(meta)
      )
      .run();

    if (existingSub?.entitlement_id) {
      await env.DB.prepare(
        `UPDATE service_entitlements
         SET hold_state = 'review_required',
             hold_reason = 'SUBSCRIPTION_ON_HOLD',
             updated_at = datetime('now')
         WHERE id = ?`
      )
        .bind(existingSub.entitlement_id)
        .run()
        .catch(() => {});
    }
    if (resolvedCampaignId) {
      await env.DB.prepare(
        `UPDATE campaigns
         SET service_state = 'review_hold', updated_at = datetime('now')
         WHERE id = ?`
      )
        .bind(resolvedCampaignId)
        .run()
        .catch(() => {});
    }

    await markPaymentEventStatus(env, eventRec?.rowId, "processed", existingSub?.order_id || null, paymentId);
    await writeRedactedAuditLog(env, {
      userId: user.id,
      actorType: source,
      eventType: `subscription.${nextSubStatus}`,
      targetId: subId,
      ipAddress: clientIp,
      requestId,
      metadata: {
        subscription_id: subId,
        entitlement_id: existingSub?.entitlement_id || null,
        campaign_id: resolvedCampaignId,
        qa_evidence_preserved: true,
      },
      outcome: "success",
    });

    return {
      ok: true,
      status: 200,
      is_subscription: true,
      subscription_id: subId,
      subscription_status: nextSubStatus,
      campaign_id: resolvedCampaignId,
      lifecycle_state: "review_required",
    };
  }

  // C. Cancellation / Expiration Events (`subscription.cancelled`, `subscription.canceled`, `subscription.expired`)
  if (
    cleanEventType === "subscription.cancelled" ||
    cleanEventType === "subscription.canceled" ||
    cleanEventType === "subscription.expired"
  ) {
    const nextSubStatus = cleanEventType === "subscription.expired" ? "expired" : "cancelled";
    await env.DB.prepare(
      `INSERT INTO dodo_subscriptions (
         id, user_id, user_email, order_id, entitlement_id, campaign_id,
         plan_tier, dodo_product_id, dodo_customer_id, environment, status,
         amount_cents, currency, current_period_start, current_period_end,
         last_payment_id, last_event_id, last_event_type, metadata_json,
         created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
       ON CONFLICT(id) DO UPDATE SET
         status = excluded.status,
         last_event_id = COALESCE(excluded.last_event_id, dodo_subscriptions.last_event_id),
         last_event_type = excluded.last_event_type,
         updated_at = datetime('now')`
    )
      .bind(
        subId,
        user.id,
        user.email || customerEmail || null,
        existingSub?.order_id || order?.id || null,
        existingSub?.entitlement_id || null,
        resolvedCampaignId,
        plan.tier,
        productId,
        customerId,
        eventEnv,
        nextSubStatus,
        amountCents,
        currency,
        periodStart,
        periodEnd,
        paymentId,
        eventId,
        cleanEventType,
        JSON.stringify(meta)
      )
      .run();

    // If explicitly expired (paid period finished), complete entitlement; if cancelled mid-cycle,
    // allow paid service_window to run until its paid service_end_at without cutting off paid days.
    if (nextSubStatus === "expired" && existingSub?.entitlement_id) {
      await env.DB.prepare(
        `UPDATE service_entitlements
         SET state = CASE WHEN state IN ('available', 'bound', 'in_service') THEN 'expired' ELSE state END,
             updated_at = datetime('now')
         WHERE id = ?`
      )
        .bind(existingSub.entitlement_id)
        .run()
        .catch(() => {});
    }

    await markPaymentEventStatus(env, eventRec?.rowId, "processed", existingSub?.order_id || null, paymentId);
    await writeRedactedAuditLog(env, {
      userId: user.id,
      actorType: source,
      eventType: `subscription.${nextSubStatus}`,
      targetId: subId,
      ipAddress: clientIp,
      requestId,
      metadata: {
        subscription_id: subId,
        campaign_id: resolvedCampaignId,
        preserved_paid_window: nextSubStatus === "cancelled",
      },
      outcome: "success",
    });

    return {
      ok: true,
      status: 200,
      is_subscription: true,
      subscription_id: subId,
      subscription_status: nextSubStatus,
      campaign_id: resolvedCampaignId,
    };
  }

  // Other informational subscription events (e.g., subscription.updated) — acknowledge and log
  await markPaymentEventStatus(env, eventRec?.rowId, "processed", existingSub?.order_id || null, paymentId);
  return {
    ok: true,
    status: 200,
    is_subscription: true,
    subscription_id: subId,
    event_type: cleanEventType,
  };
}

/**
 * Authoritatively pull a Dodo subscription by ID from the Dodo REST API and reconcile it locally.
 */
export async function reconcileDodoSubscriptionById(
  env,
  subscriptionId,
  { fetchFn = fetch, clientIp = "0.0.0.0", requestId = null, source = "admin_reconcile" } = {}
) {
  const cleanSubId = typeof subscriptionId === "string" ? subscriptionId.trim() : "";
  if (!cleanSubId) {
    return { ok: false, status: 400, code: "SUBSCRIPTION_ID_REQUIRED", message: "subscription_id is required." };
  }
  const settings = await getDodoSettings(env);
  const environment = resolveDodoEnvironment(env, settings);
  const apiKey = getDodoApiKey(env, environment);
  if (!apiKey) {
    return { ok: false, status: 400, code: "PAYMENT_API_KEY_MISSING", message: "Dodo API key missing." };
  }
  const apiBase = getDodoApiBase(environment);
  let resp;
  try {
    resp = await fetchFn(
      `${apiBase}/subscriptions/${encodeURIComponent(cleanSubId)}`,
      withFetchTimeout({ method: "GET", headers: { Authorization: `Bearer ${apiKey}` } })
    );
  } catch {
    return { ok: false, status: 503, code: "PROVIDER_SUBSCRIPTION_LOOKUP_TIMEOUT", message: "Dodo API timeout." };
  }
  if (!resp.ok) {
    return {
      ok: false,
      status: resp.status === 404 ? 404 : 502,
      code: "PROVIDER_SUBSCRIPTION_LOOKUP_FAILED",
      message: `Dodo API returned HTTP ${resp.status} for subscription ${cleanSubId}.`,
    };
  }
  const subData = await resp.json().catch(() => null);
  if (!subData || typeof subData !== "object") {
    return { ok: false, status: 502, code: "PROVIDER_SUBSCRIPTION_MALFORMED", message: "Malformed Dodo subscription response." };
  }
  const subStatus = String(subData.status || "").trim().toLowerCase();
  const mappedEventType =
    subStatus === "active"
      ? "subscription.active"
      : subStatus === "on_hold"
        ? "subscription.on_hold"
        : subStatus === "cancelled" || subStatus === "canceled"
          ? "subscription.cancelled"
          : subStatus === "expired"
            ? "subscription.expired"
            : "subscription.failed";

  return reconcileDodoSubscriptionEvent(env, {
    eventType: mappedEventType,
    eventId: `admin_sync_${cleanSubId}_${Date.now()}`,
    eventRec: null,
    eventEnv: environment,
    source,
    initialData: { ...subData, subscription_id: subData.subscription_id || cleanSubId },
    clientIp,
    requestId,
  });
}

/**
 * Admin Webhook & Billing Diagnostics Summary (BP-01)
 */
export async function getDodoWebhookDiagnostics(env, publicOrigin = "https://gootester.com") {
  const settings = await getDodoSettings(env);
  const environment = resolveDodoEnvironment(env, settings);
  const webhookKey =
    environment === "test" && env.DODO_PAYMENTS_TEST_WEBHOOK_KEY
      ? env.DODO_PAYMENTS_TEST_WEBHOOK_KEY
      : env.DODO_PAYMENTS_WEBHOOK_KEY;
  const apiKey = getDodoApiKey(env, environment);

  const [eventsStats, subsStats, recentRejections, pendingOrders] = await Promise.all([
    env.DB.prepare(
      `SELECT process_status, COUNT(*) AS cnt, MAX(received_at) AS last_at
       FROM payment_events GROUP BY process_status`
    )
      .all()
      .catch(() => ({ results: [] })),
    env.DB.prepare(
      `SELECT status, COUNT(*) AS cnt, MAX(updated_at) AS last_at
       FROM dodo_subscriptions GROUP BY status`
    )
      .all()
      .catch(() => ({ results: [] })),
    env.DB.prepare(
      `SELECT id, created_at, event_type, metadata_json
       FROM audit_logs
       WHERE event_type IN ('payment.webhook_rejected', 'subscription.unmatched_customer', 'payment.unmatched_order')
       ORDER BY id DESC LIMIT 10`
    )
      .all()
      .catch(() => ({ results: [] })),
    env.DB.prepare(
      `SELECT id, user_email, plan_tier, amount_cents, lifecycle_state, dodo_session_id, dodo_payment_id, created_at
       FROM payment_orders
       WHERE provider = 'dodopayments'
       ORDER BY created_at DESC LIMIT 10`
    )
      .all()
      .catch(() => ({ results: [] })),
  ]);

  return {
    ok: true,
    status: 200,
    environment,
    webhook_endpoint: `${publicOrigin.replace(/\/+$/, "")}/api/webhooks/dodopayments`,
    api_key_configured: Boolean(apiKey),
    webhook_key_configured: Boolean(webhookKey),
    supported_events: [
      "payment.succeeded",
      "checkout.completed",
      "payment.failed",
      "payment.cancelled",
      "payment.expired",
      "refund.succeeded",
      "dispute.opened",
      "dispute.won",
      "dispute.lost",
      "subscription.active",
      "subscription.renewed",
      "subscription.on_hold",
      "subscription.cancelled",
      "subscription.expired",
      "subscription.failed",
    ],
    products: {
      basic: settings.dodo_product_basic || null,
      standard: settings.dodo_product_standard || null,
      premium: settings.dodo_product_premium || null,
    },
    payment_events_summary: eventsStats?.results || [],
    subscriptions_summary: subsStats?.results || [],
    recent_webhook_rejections: recentRejections?.results || [],
    recent_dodo_orders: pendingOrders?.results || [],
  };
}
