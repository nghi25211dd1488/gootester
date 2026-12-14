/**
 * src/lib/commerce_v122.js — GOOtester V12.2 Purchase-First Commerce, Entitlement & Atomic Binding Engine
 * ----------------------------------------------------------------------------
 * Enforces Invariants I01..I14:
 * - I01: Zero app metadata or placeholder campaigns before payment.
 * - I02: Authoritative server quotes, snapshots, terms_version & eligibility; rejects client overrides.
 * - I03: One verified monetary settlement (or authorized $0 promo) -> exactly one service entitlement.
 * - I04: One entitlement binds at most once to one legitimate campaign via atomic SQL fencing.
 * - I05: Bind checks active state, clear hold, capacity revalidation, ownership & immutable snapshot.
 * - I06: Unbound purchases tracked as real liabilities; finite managed backlog cap; zero synthetic testers.
 * - I07: Independent axes (payment, fulfillment, entitlement, binding, setup, service clock, human, QA, Google).
 * - I10: D1-safe concurrency (standalone conditional UPDATE checking changes===1 + UNIQUE constraints + compensation).
 * - I11: Kill-switch stops new purchase-first sales while preserving verify, webhook, bind, refund & support.
 */

import {
  generateRequestId,
  randomOpaqueToken,
  sha256Hex
} from "./crypto_utils.js";
import {
  isLocalOrTestEnv,
  requireVerifiedCustomer,
  verifyAdminStepUp,
  writeRedactedAuditLog
} from "./auth_security.js";
import {
  PRICING_PLANS_V12,
  TERMS_VERSION_V12,
  getDodoApiBase,
  getDodoSettings,
  reconcileDodoPayment,
  resolveDodoEnvironment,
  verifyDodoCheckoutReturn
} from "./payments_dodo.js";
import {
  commitOrBlockCapacityOnPayment,
  computeTesterContinuityIntervals,
  createPlanSnapshot,
  getPlanAvailability,
  getSalesRecruitmentMode,
  normalizeCountryList,
  releaseCapacityReservation,
  reserveCapacityForOrder
} from "./human_testers_v12a.js";
import {
  normalizePromoCode
} from "./promo_codes.js";
import {
  deriveCampaignDimensions,
  getTierMeta
} from "./v12b_routes.js";
import { parseUtcMs } from "./evidence_qa.js";
import { rewardReferrerOnQualifyingPurchase } from "./growth_v16.js";

const VALID_TIERS = ["basic", "standard", "premium"];
const VALID_TIER_SET = new Set(VALID_TIERS);
const ANDROID_PACKAGE_RE = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/;
const DEFAULT_INTENT_TTL_MS = 30 * 60 * 1000; // 30 minutes

function withFetchTimeout(init = {}, ms = 10_000) {
  const base = init && typeof init === "object" ? init : {};
  if (base.signal || typeof AbortSignal === "undefined" || typeof AbortSignal.timeout !== "function") {
    return base;
  }
  return { ...base, signal: AbortSignal.timeout(ms) };
}

const FORBIDDEN_CHECKOUT_OVERRIDE_FIELDS = [
  "amount",
  "amount_cents",
  "amount_usd",
  "price_cents",
  "price_usd",
  "currency",
  "quantity",
  "user_id",
  "owner_id",
  "target_testers",
  "service_days",
  "buffer_days",
  "campaign_id"
];

const FORBIDDEN_BIND_OVERRIDE_FIELDS = [
  "amount",
  "amount_cents",
  "amount_usd",
  "price_cents",
  "price_usd",
  "plan_tier",
  "tier",
  "currency",
  "target_testers",
  "service_days",
  "duration_days",
  "buffer_days",
  "user_id",
  "owner_id",
  "status",
  "delivery_state",
  "payment_status"
];

function nowIso(nowMs = Date.now()) {
  const ms = Number.isFinite(nowMs) ? nowMs : Date.now();
  return new Date(ms).toISOString();
}

async function runSelectBatch(env, statements) {
  if (env?.DB && typeof env.DB.batch === "function") {
    return await env.DB.batch(statements);
  }
  return await Promise.all(statements.map((stmt) => stmt.all()));
}

/**
 * V17 Single-RTT batch with an optional, failure-tolerant tail.
 * Fast path: required + optional statements execute in ONE D1 .batch() RPC.
 * Fallback (DB.batch throws, e.g. pre-0013 databases missing optional tables, or DB.batch absent):
 * required statements run via runSelectBatch (errors propagate as before) and each optional
 * statement runs individually, degrading to an empty result set instead of failing the overview.
 */
export async function runSelectBatchWithOptionalTail(env, requiredStatements, optionalStatements = []) {
  const required = Array.isArray(requiredStatements) ? requiredStatements : [];
  const optional = Array.isArray(optionalStatements) ? optionalStatements : [];
  if (env?.DB && typeof env.DB.batch === "function") {
    try {
      const all = await env.DB.batch([...required, ...optional]);
      const rows = Array.isArray(all) ? all : [];
      return {
        requiredResults: rows.slice(0, required.length),
        optionalResults: rows.slice(required.length)
      };
    } catch (_) {
      // Fall through to the isolated fallback path below.
    }
  }
  const requiredResults = await runSelectBatch(env, required);
  const optionalResults = await Promise.all(
    optional.map((stmt) => {
      try {
        return Promise.resolve(stmt.all()).catch(() => ({ results: [] }));
      } catch (_) {
        return Promise.resolve({ results: [] });
      }
    })
  );
  return { requiredResults, optionalResults };
}

const OVERVIEW_OPTIONAL_TAIL_DEVICE_LAB_SQL = `SELECT COUNT(*) AS online_count, MAX(last_heartbeat_at) AS last_heartbeat_at
     FROM registered_devices
     WHERE status = 'active'
       AND owner_approved = 1
       AND last_heartbeat_at IS NOT NULL
       AND last_heartbeat_at >= datetime('now', '-10 minutes')
       AND (
         capabilities_json IS NULL
         OR TRIM(capabilities_json) = ''
         OR (
           json_valid(capabilities_json) = 1
           AND LOWER(COALESCE(json_extract(capabilities_json, '$.adb_state'), 'ready')) NOT IN ('disconnected', 'offline', 'device_not_found', 'unauthorized', 'adb_missing', 'adb_timeout')
         )
       )`;

/**
 * Builds the 4 indexed optional overview tail SELECTs (O1 wallet, O2 bundles, O3 per-campaign
 * verified QA summary, O4 physical ARM64 lab status). `userIdSql` is either "?" (bound to userId)
 * or a scalar subquery containing exactly one "?" placeholder (bound to sessionHash).
 */
function buildOverviewOptionalTailStatements(env, userIdSql, bindValue) {
  return [
    env.DB.prepare(
      `SELECT COALESCE(SUM(delta_cents), 0) AS balance_cents FROM credit_wallet_ledger WHERE user_id = ${userIdSql}`
    ).bind(bindValue),
    env.DB.prepare(
      `SELECT COALESCE(SUM(remaining_slots), 0) AS remaining_slots, COUNT(*) AS active_bundles
       FROM app_credit_bundles
       WHERE user_id = ${userIdSql} AND status = 'active' AND remaining_slots > 0`
    ).bind(bindValue),
    env.DB.prepare(
      `SELECT r.campaign_id,
              COUNT(*) AS verified_runs,
              SUM(CASE WHEN r.crash_status = 'measured' THEN COALESCE(r.crash_count, 0) ELSE 0 END) AS measured_crashes,
              SUM(CASE WHEN r.anr_status = 'measured' THEN COALESCE(r.anr_count, 0) ELSE 0 END) AS measured_anrs,
              MAX(COALESCE(r.completed_at, r.started_at)) AS last_qa_at
       FROM qa_runs r
       INNER JOIN campaigns c ON c.id = r.campaign_id
       WHERE c.user_id = ${userIdSql}
         AND r.evidence_status = 'verified'
       GROUP BY r.campaign_id`
    ).bind(bindValue),
    env.DB.prepare(OVERVIEW_OPTIONAL_TAIL_DEVICE_LAB_SQL)
  ];
}

function isNonProductionAppEnv(env = {}) {
  const appEnv = String(env?.APP_ENV || "").trim().toLowerCase();
  return appEnv === "local" || appEnv === "test" || appEnv === "staging";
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

/**
 * Validates that provider-returned checkout_url uses HTTPS and an allowlisted Dodo Payments host (PAY-027).
 */
export function isAllowedHostedCheckoutUrl(rawUrl, env = {}) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return false;
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  const host = parsed.hostname.toLowerCase();
  if (host === "dodopayments.com" || host.endsWith(".dodopayments.com")) {
    return true;
  }
  const extraHosts = String(env?.DODO_ALLOWED_CHECKOUT_HOSTS || "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return extraHosts.includes(host);
}

/**
 * Reads runtime commerce flags, terms version, catalog version, and managed backlog limits.
 */
export async function getCommerceGovernance(env) {
  const settingsMap = {};
  try {
    const res = await env.DB.prepare(
      `SELECT key, value FROM system_settings
       WHERE key IN (
         'v122_purchase_first_enabled',
         'sales_capacity_enabled',
         'sales_recruitment_mode',
         'managed_backlog_max',
         'capacity_policy_approved',
         'terms_version_current',
         'policy_refund_version',
         'catalog_version',
         'default_google_group'
       )`
    ).all();
    for (const r of res?.results || []) {
      if (r.key && typeof r.value === "string") {
        settingsMap[r.key] = r.value.trim();
      }
    }
  } catch {
    // fallback to safe defaults
  }

  const dodoSettings = await getDodoSettings(env);
  const environment = resolveDodoEnvironment(env, dodoSettings);
  const nonProd = isNonProductionAppEnv(env);

  const salesEnabledEnv = String(env?.SALES_ENABLED || "").trim().toLowerCase();
  const salesEnabledSetting = String(settingsMap.sales_capacity_enabled || "").trim().toLowerCase();
  const salesEnabled = salesEnabledEnv !== "false" && salesEnabledSetting !== "false";

  const flagEnv = String(env?.V122_PURCHASE_FIRST_ENABLED || "").trim().toLowerCase();
  const flagSetting = String(settingsMap.v122_purchase_first_enabled || "").trim().toLowerCase();
  const purchaseFirstEnabled = flagEnv !== "false" && flagSetting !== "false";

  const capPolicyEnv = String(env?.CAPACITY_POLICY_APPROVED || "").trim().toLowerCase();
  const capPolicySetting = String(settingsMap.capacity_policy_approved || "").trim().toLowerCase();
  // CAP-005: Live production sales fail closed unless capacity policy is explicitly approved.
  const capacityPolicyApproved =
    capPolicyEnv === "false" || capPolicySetting === "false"
      ? false
      : nonProd || environment === "test"
        ? true
        : capPolicyEnv === "true" || capPolicySetting === "true";

  const rawMaxBacklog =
    env?.MANAGED_BACKLOG_MAX !== undefined
      ? Number(env.MANAGED_BACKLOG_MAX)
      : settingsMap.managed_backlog_max !== undefined
        ? Number(settingsMap.managed_backlog_max)
        : null;
  const managedBacklogMax =
    rawMaxBacklog !== null && Number.isInteger(rawMaxBacklog) && rawMaxBacklog >= 0 ? rawMaxBacklog : null;

  const termsVersion =
    (typeof env?.TERMS_VERSION_CURRENT === "string" && env.TERMS_VERSION_CURRENT.trim()) ||
    settingsMap.terms_version_current ||
    TERMS_VERSION_V12;
  const refundPolicyVersion = settingsMap.policy_refund_version || "v12-draft-pending-owner-approval";
  const catalogVersion = settingsMap.catalog_version || "v12.2-2026-11-25";
  const defaultGoogleGroup = settingsMap.default_google_group || "gootester-community@googlegroups.com";

  return {
    environment,
    non_prod: nonProd,
    sales_enabled: salesEnabled,
    purchase_first_enabled: purchaseFirstEnabled,
    capacity_policy_approved: capacityPolicyApproved,
    managed_backlog_max: managedBacklogMax,
    terms_version: termsVersion,
    refund_policy_version: refundPolicyVersion,
    catalog_version: catalogVersion,
    default_google_group: defaultGoogleGroup,
    dodo_settings: dodoSettings
  };
}

/**
 * Counts active unbound and pending operational liabilities (distinct orders) for managed backlog & ops queue.
 */
export async function getOperationalBacklogMetrics(env) {
  const [unboundRes, pendingOrdersRes, grantDelayedRes, boundWaitingRes, heldRes, reviewOrdersRes] = await runSelectBatch(
    env,
    [
      env.DB.prepare(
        `SELECT COUNT(*) AS cnt, MIN(granted_at) AS oldest_at
         FROM service_entitlements
         WHERE state = 'available' AND hold_state = 'none'`
      ),
      env.DB.prepare(
        `SELECT COUNT(*) AS cnt, MIN(created_at) AS oldest_at
         FROM payment_orders
         WHERE order_flow = 'purchase_first_v1'
           AND lifecycle_state IN ('created', 'checkout_pending', 'awaiting_payment')
           AND julianday(created_at) >= julianday('now', '-60 minutes')`
      ),
      env.DB.prepare(
        `SELECT COUNT(*) AS cnt
         FROM order_settlement_receipts osr
         LEFT JOIN service_entitlements se ON se.order_id = osr.order_id
         WHERE se.id IS NULL`
      ),
      env.DB.prepare(
        `SELECT COUNT(*) AS cnt
         FROM campaigns
         WHERE payment_status IN ('paid', 'waived_admin')
           AND (setup_state IN ('missing', 'attested') OR delivery_state IN ('draft', 'blocked_capacity', 'recruiting'))`
      ),
      env.DB.prepare(
        `SELECT COUNT(*) AS cnt
         FROM service_entitlements
         WHERE hold_state IN ('refund_pending', 'disputed', 'review_required')`
      ),
      env.DB.prepare(
        `SELECT COUNT(*) AS cnt
         FROM payment_orders
         WHERE lifecycle_state = 'review_required' OR status = 'review_required'`
      )
    ]
  );

  const unboundRow = unboundRes?.results?.[0] || null;
  const pendingOrdersRow = pendingOrdersRes?.results?.[0] || null;
  const grantDelayedRow = grantDelayedRes?.results?.[0] || null;
  const boundWaitingRow = boundWaitingRes?.results?.[0] || null;
  const heldRow = heldRes?.results?.[0] || null;
  const reviewOrdersRow = reviewOrdersRes?.results?.[0] || null;

  const unboundAvailable = Number(unboundRow?.cnt || 0);
  const pendingPurchaseFirstOrders = Number(pendingOrdersRow?.cnt || 0);
  const grantDelayed = Number(grantDelayedRow?.cnt || 0);
  const boundWaitingSetupOrRecruit = Number(boundWaitingRow?.cnt || 0);
  const heldEntitlements = Number(heldRow?.cnt || 0);
  const reviewRequiredOrders = Number(reviewOrdersRow?.cnt || 0);

  return {
    unbound_available_entitlements: unboundAvailable,
    oldest_unbound_granted_at: unboundRow?.oldest_at || null,
    pending_purchase_first_orders: pendingPurchaseFirstOrders,
    oldest_pending_order_at: pendingOrdersRow?.oldest_at || null,
    verified_without_grant_count: grantDelayed,
    bound_waiting_setup_or_recruit: boundWaitingSetupOrRecruit,
    held_entitlements_count: heldEntitlements,
    review_required_orders_count: reviewRequiredOrders,
    total_managed_backlog: unboundAvailable + pendingPurchaseFirstOrders + boundWaitingSetupOrRecruit
  };
}

function checkNewPurchaseSalesAllowed(gov, backlog, availability, tierKey) {
  if (!gov.sales_enabled) {
    return {
      ok: false,
      status: 503,
      code: "SALES_PAUSED",
      message: "New plan checkout is currently paused by operations. Existing orders, owned plans, and support remain available."
    };
  }
  if (!gov.purchase_first_enabled) {
    return {
      ok: false,
      status: 503,
      code: "PURCHASE_FIRST_SALES_DISABLED",
      message: "Purchase-first plan sales are currently disabled by feature flag. Existing paid plans, verification, binding, refunds, and support remain active."
    };
  }
  if (!gov.capacity_policy_approved) {
    return {
      ok: false,
      status: 503,
      code: "CAPACITY_POLICY_UNAPPROVED",
      message: "Live plan sales require an owner-approved capacity policy. Existing orders and support remain accessible."
    };
  }

  const mode = availability?.sales_recruitment_mode || "strict_pre_enrolled";
  if (mode === "managed_on_demand" && gov.managed_backlog_max !== null && backlog.total_managed_backlog >= gov.managed_backlog_max) {
    return {
      ok: false,
      status: 409,
      code: "MANAGED_BACKLOG_FULL",
      message: `Managed testing intake backlog has reached the configured operational limit (${gov.managed_backlog_max}). Please check back later or contact support.`
    };
  }

  const tierAvail = availability?.plans?.[tierKey];
  if (!tierAvail || tierAvail.purchasable !== true) {
    const blockCode = tierAvail?.block_reason || "INSUFFICIENT_VERIFIED_TESTER_CAPACITY";
    return {
      ok: false,
      status: blockCode === "SALES_CAPACITY_PAUSED" ? 503 : 409,
      code: blockCode,
      message:
        blockCode === "SALES_CAPACITY_PAUSED"
          ? "New plan sales are temporarily paused while capacity is verified."
          : `Verified consented human tester supply (${availability?.roster_summary?.available_humans ?? 0}) is below required ${PRICING_PLANS_V12[tierKey]?.target_testers ?? 12} for the ${tierKey} plan.`
    };
  }

  return { ok: true };
}

function buildPlanQuoteDto(tierKey, gov, availability, backlog, nowMs = Date.now()) {
  const plan = PRICING_PLANS_V12[tierKey];
  const tierAvail = availability?.plans?.[tierKey] || null;
  const mode = availability?.sales_recruitment_mode || "strict_pre_enrolled";
  const salesGate = checkNewPurchaseSalesAllowed(gov, backlog, availability, tierKey);
  const available = salesGate.ok;
  const blockReason = available ? null : salesGate.code;

  let customerDisclosure =
    "One-time payment per Android app. Connect your app after payment. Testing service does not guarantee Google Play Production Access.";
  if (!available) {
    if (blockReason === "MANAGED_BACKLOG_FULL") {
      customerDisclosure = "Testing intake queue is currently full. New orders are paused to protect delivery quality.";
    } else if (blockReason === "INSUFFICIENT_VERIFIED_TESTER_CAPACITY") {
      customerDisclosure = "Verified human tester availability is temporarily below this plan's target. Please try another tier or contact support.";
    } else if (blockReason === "SALES_PAUSED" || blockReason === "PURCHASE_FIRST_SALES_DISABLED" || blockReason === "CAPACITY_POLICY_UNAPPROVED") {
      customerDisclosure = "New plan purchases are currently paused. Existing orders and owned plans remain accessible.";
    }
  } else if (mode === "managed_on_demand" && tierAvail?.capacity_status === "managed_recruitment_open") {
    customerDisclosure =
      "Managed recruitment is open within operational backlog limits. Service clock starts only after Play Console setup is reviewed and real testers begin.";
  }

  const quoteId = `qt_${tierKey}_${plan.amount_cents}_${gov.catalog_version}_${gov.terms_version}`;
  return {
    quote_id: quoteId,
    tier: plan.tier,
    name: plan.name,
    amount_cents: plan.amount_cents,
    price_usd: plan.price_usd,
    currency: plan.currency,
    quantity: 1,
    target_testers: plan.target_testers,
    service_days: plan.service_days,
    buffer_days: plan.buffer_days,
    snapshot_version: gov.catalog_version,
    expires_at: nowIso(nowMs + DEFAULT_INTENT_TTL_MS),
    terms_version: gov.terms_version,
    available,
    availability_mode: mode,
    capacity_status: available ? tierAvail?.capacity_status || "available" : blockReason?.toLowerCase() || "unavailable",
    block_reason: blockReason,
    verified_supply: availability?.roster_summary?.available_humans ?? null,
    customer_disclosure: customerDisclosure
  };
}

function rejectForbiddenOverrides(input, forbiddenFields, code = "INVALID_CHECKOUT_OVERRIDE") {
  const fieldErrors = {};
  for (const field of forbiddenFields) {
    if (Object.prototype.hasOwnProperty.call(input || {}, field) && input[field] !== undefined) {
      fieldErrors[field] = `Client cannot override server-controlled field '${field}'.`;
    }
  }
  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      status: 422,
      code,
      field_errors: fieldErrors,
      message: "Server computes plan price, scope, ownership, and state; client overrides are rejected."
    };
  }
  return null;
}

function makeSupportRef(orderId) {
  const clean = String(orderId || "").replace(/[^A-Za-z0-9_-]/g, "");
  return clean ? `REF-${clean.slice(-10).toUpperCase()}` : "REF-UNKNOWN";
}

function isLegacyActiveEntitlement(order, entitlement, legacyEntitlement) {
  if (entitlement) return false;
  if (!order || order.order_flow === "purchase_first_v1") return false;
  if (String(order.fulfillment_state || "").toLowerCase() === "review_required") return false;
  return Boolean(legacyEntitlement && String(legacyEntitlement.status || "").toLowerCase() === "active");
}

function isLegacyRevokedEntitlement(order, entitlement, legacyEntitlement) {
  if (entitlement) return false;
  if (!order || order.order_flow === "purchase_first_v1") return false;
  const st = String(legacyEntitlement?.status || "").toLowerCase();
  return st === "revoked" || st === "refunded";
}

function matchLegacyCampaignEntitlement(order, legacyByOrder, legacyByCamp) {
  if (!order || order.order_flow === "purchase_first_v1") return null;
  const byOrder = legacyByOrder?.get(order.id) || null;
  if (byOrder) return byOrder;
  const ls = String(order.lifecycle_state || order.status || "").toLowerCase();
  const ful = String(order.fulfillment_state || "").toLowerCase();
  if (ls === "paid" && ful !== "review_required" && order.campaign_id && legacyByCamp) {
    const byCamp = legacyByCamp.get(order.campaign_id) || null;
    if (byCamp && (!byCamp.order_id || byCamp.order_id === order.id)) {
      return byCamp;
    }
  }
  return null;
}

function resolveEffectiveRefundHoldState(order, entitlement) {
  const entHold = typeof entitlement?.hold_state === "string" ? entitlement.hold_state.trim().toLowerCase() : "";
  if (entHold && entHold !== "none") {
    return entHold;
  }
  const orderHold = typeof order?.refund_hold_state === "string" ? order.refund_hold_state.trim().toLowerCase() : "";
  return orderHold || "none";
}

function deriveOrderDisplayState(order, entitlement, binding, legacyEntitlement = null) {
  const ls = String(order?.lifecycle_state || order?.status || "created").toLowerCase();
  const ful = String(order?.fulfillment_state || "pending").toLowerCase();
  const hold = resolveEffectiveRefundHoldState(order, entitlement);
  const entState = String(entitlement?.state || "").toLowerCase();
  const hasActiveLegacy = isLegacyActiveEntitlement(order, entitlement, legacyEntitlement);
  const isLegacyRevoked = isLegacyRevokedEntitlement(order, entitlement, legacyEntitlement);

  if (ls === "refunded" || entState === "revoked" || isLegacyRevoked) return { code: "refunded", label: "Refunded" };
  if (ls === "partially_refunded") return { code: "partially_refunded", label: "Partially refunded — under review" };
  if (ls === "disputed" || hold === "disputed") return { code: "disputed", label: "Payment disputed — under review" };
  if (ls === "review_required" || hold === "review_required") return { code: "review_required", label: "We are reviewing your order" };
  if (hold === "refund_pending") return { code: "refund_pending", label: "Refund requested — plan on hold" };
  if (ls === "failed") return { code: "failed", label: "Payment did not complete" };
  if (ls === "canceled" || ls === "cancelled") return { code: "canceled", label: "Checkout canceled" };
  if (ls === "expired") return { code: "expired", label: "Checkout expired" };
  if (ls === "paid") {
    if (hasActiveLegacy) {
      return { code: "connected", label: "Connected to app" };
    }
    if (!entitlement || ful === "review_required") {
      return { code: "grant_pending", label: "Payment received — preparing your plan" };
    }
    if (entState === "available") return { code: "ready_to_connect", label: "Ready to connect" };
    if (entState === "expired") return { code: "expired", label: "Plan expired" };
    if (binding || order.campaign_id) return { code: "connected", label: "Connected to app" };
    return { code: "granted", label: "Plan active" };
  }
  return { code: "pending", label: "Confirming your payment" };
}

function buildOrderSummaryDto(order, { entitlement = null, legacyEntitlement = null, binding = null, campaign = null } = {}) {
  const amountCents =
    order.amount_cents != null
      ? Number(order.amount_cents)
      : order.amount_usd != null
        ? Math.round(Number(order.amount_usd) * 100)
        : 0;
  const tierMeta = getTierMeta(order.plan_tier);
  const isPromo = String(order.provider || "").toLowerCase() === "promo_100";
  const display = deriveOrderDisplayState(order, entitlement, binding, legacyEntitlement);
  const ls = String(order.lifecycle_state || order.status || "created").toLowerCase();
  const hold = resolveEffectiveRefundHoldState(order, entitlement);
  const rawFul = String(order.fulfillment_state || "").toLowerCase();
  const hasActiveLegacy = isLegacyActiveEntitlement(order, entitlement, legacyEntitlement);
  const isLegacyRevoked = isLegacyRevokedEntitlement(order, entitlement, legacyEntitlement);
  const hasEffectiveGrant = Boolean(entitlement) || hasActiveLegacy;
  const effectiveFulfillmentState =
    rawFul === "review_required"
      ? "review_required"
      : ls === "paid"
        ? hasEffectiveGrant
          ? "fulfilled"
          : rawFul && rawFul !== "pending"
            ? rawFul
            : "review_required"
        : rawFul || "pending";

  const allowedActions = [];
  if (["created", "checkout_pending", "awaiting_payment", "pending"].includes(ls)) {
    allowedActions.push("verify_status");
    if (order.checkout_url) allowedActions.push("resume_checkout");
    if (!entitlement && !hasActiveLegacy) {
      allowedActions.push("cancel_order");
    }
  }
  if (ls === "paid" && entitlement && entitlement.state === "available" && hold === "none") {
    allowedActions.push("connect_app");
  }
  if (ls === "paid" && !hasEffectiveGrant) {
    allowedActions.push("verify_status");
  }
  if (
    ls === "paid" &&
    !isPromo &&
    amountCents > 0 &&
    hold === "none" &&
    (!entitlement || entitlement.state !== "revoked") &&
    !isLegacyRevoked
  ) {
    allowedActions.push("request_refund");
  }
  if (binding?.campaign_id || order.campaign_id) {
    allowedActions.push("view_app");
  }
  allowedActions.push("contact_support");

  const campaignId = binding?.campaign_id || order.campaign_id || null;
  return {
    id: order.id,
    source: isPromo ? "promo_100" : order.provider || "dodopayments",
    flow: order.order_flow === "purchase_first_v1" ? "purchase_first_v1" : "legacy_campaign",
    environment: order.environment === "test" ? "test" : "live",
    purchase_intent_id: order.purchase_intent_id || null,
    plan_snapshot: {
      id: order.plan_snapshot_id || entitlement?.plan_snapshot_id || null,
      tier: tierMeta.tier,
      name: PRICING_PLANS_V12[tierMeta.tier]?.name || tierMeta.tier,
      amount_cents: amountCents,
      currency: String(order.currency || "USD").toUpperCase(),
      target_testers: Number(
        order.target_testers_snapshot ?? entitlement?.target_testers ?? legacyEntitlement?.testers_target ?? tierMeta.testers_target
      ),
      service_days: Number(
        order.service_days_snapshot ?? entitlement?.service_days ?? legacyEntitlement?.duration_days ?? tierMeta.duration_days
      ),
      buffer_days: Number(order.buffer_days_snapshot ?? entitlement?.buffer_days ?? tierMeta.buffer_days),
      terms_version: order.terms_version || entitlement?.terms_version || TERMS_VERSION_V12
    },
    amount_cents: amountCents,
    discount_cents: Number(order.discount_cents || 0),
    currency: String(order.currency || "USD").toUpperCase(),
    payment_state: ls,
    fulfillment_state: effectiveFulfillmentState,
    refund_state: hold,
    entitlement_id: entitlement?.id || null,
    entitlement_state: entitlement?.state || (hasActiveLegacy ? "bound" : isLegacyRevoked ? "revoked" : null),
    app: campaign
      ? { id: campaign.application_id || null, campaign_id: campaign.id, name: campaign.app_name, package_id: campaign.app_package }
      : campaignId
        ? { id: binding?.application_id || null, campaign_id: campaignId, name: order.app_name || null, package_id: order.app_package || null }
        : null,
    campaign_id: campaignId,
    checkout_url: ["created", "checkout_pending", "awaiting_payment", "pending"].includes(ls) ? order.checkout_url || null : null,
    display_state: display.code,
    display_label: display.label,
    allowed_actions: allowedActions,
    support_ref: makeSupportRef(order.id),
    review_reason: order.review_reason || null,
    created_at: order.created_at,
    verified_at: order.paid_at || null
  };
}

function buildEntitlementSummaryDto(ent, binding = null, campaign = null) {
  const tierMeta = getTierMeta(ent.plan_tier);
  const nowMs = Date.now();
  const isExpired = ent.valid_until ? parseUtcMs(ent.valid_until) <= nowMs : false;
  const effectiveState = ent.state === "available" && isExpired ? "expired" : ent.state;
  const canBind = effectiveState === "available" && ent.hold_state === "none";

  const allowedActions = [];
  if (canBind) allowedActions.push("connect_app");
  if (binding?.campaign_id) allowedActions.push("view_app");
  allowedActions.push("view_order", "contact_support");

  return {
    id: ent.id,
    order_id: ent.order_id,
    source_type: ent.source_type,
    plan_snapshot: {
      id: ent.plan_snapshot_id || null,
      tier: tierMeta.tier,
      name: PRICING_PLANS_V12[tierMeta.tier]?.name || tierMeta.tier,
      amount_cents: Number(ent.amount_cents || 0),
      currency: String(ent.currency || "USD").toUpperCase(),
      target_testers: Number(ent.target_testers || tierMeta.testers_target),
      service_days: Number(ent.service_days || tierMeta.duration_days),
      buffer_days: Number(ent.buffer_days ?? tierMeta.buffer_days),
      terms_version: ent.terms_version || TERMS_VERSION_V12
    },
    state: effectiveState,
    hold_state: ent.hold_state || "none",
    hold_reason: ent.hold_reason || null,
    bound_campaign_id: binding?.campaign_id || null,
    bound_app_name: campaign?.app_name || null,
    bound_app_package: campaign?.app_package || null,
    valid_until: ent.valid_until || null,
    revision: Number(ent.revision || 1),
    can_bind: canBind,
    allowed_actions: allowedActions,
    granted_at: ent.granted_at,
    updated_at: ent.updated_at
  };
}

// ============================================================================
// API01: GET /api/app/plans
// ============================================================================

export async function getCustomerPlansV122(env, user, query = {}) {
  const verifiedCheck = requireVerifiedCustomer(user);
  if (!verifiedCheck.ok) return verifiedCheck;

  const nowMs = Date.now();
  const countries = typeof query.country === "string" && query.country.trim() ? [query.country.trim()] : [];
  const [gov, availability, backlog] = await Promise.all([
    getCommerceGovernance(env),
    getPlanAvailability(env, { target_countries: countries, nowMs }),
    getOperationalBacklogMetrics(env)
  ]);

  const plans = VALID_TIERS.map((t) => buildPlanQuoteDto(t, gov, availability, backlog, nowMs));
  return {
    ok: true,
    status: 200,
    plans,
    default_google_group: gov.default_google_group,
    availability_mode: availability.sales_recruitment_mode,
    sales_enabled: gov.sales_enabled,
    purchase_first_enabled: gov.purchase_first_enabled,
    capacity_policy_approved: gov.capacity_policy_approved,
    environment: gov.environment,
    terms_version: gov.terms_version,
    catalog_version: gov.catalog_version,
    as_of: nowIso(nowMs)
  };
}

// ============================================================================
// API02 & API03: Purchase Intents (POST & GET /api/app/purchase-intents)
// ============================================================================

export async function createPurchaseIntentV122(env, user, input = {}, { clientIp = "0.0.0.0", requestId = null, nowMs = Date.now() } = {}) {
  const reqId = requestId || generateRequestId();
  const verifiedCheck = requireVerifiedCustomer(user);
  if (!verifiedCheck.ok) return verifiedCheck;

  const overrideErr = rejectForbiddenOverrides(input, FORBIDDEN_CHECKOUT_OVERRIDE_FIELDS, "INVALID_CHECKOUT_OVERRIDE");
  if (overrideErr) return overrideErr;

  const tierKey = String(input.tier || input.plan_tier || "").trim().toLowerCase();
  if (!VALID_TIER_SET.has(tierKey)) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_PLAN_TIER",
      message: "Choose a valid plan tier: basic, standard, or premium."
    };
  }

  const countryNorm = normalizeCountryList(input.target_countries ?? input.countries ?? []);
  if (!countryNorm.ok) {
    return {
      ok: false,
      status: 422,
      code: countryNorm.code,
      message: countryNorm.error
    };
  }
  const targetCountries = countryNorm.countries;

  const [gov, availability, backlog] = await Promise.all([
    getCommerceGovernance(env),
    getPlanAvailability(env, { target_countries: targetCountries, nowMs }),
    getOperationalBacklogMetrics(env)
  ]);

  const gate = checkNewPurchaseSalesAllowed(gov, backlog, availability, tierKey);
  if (!gate.ok) {
    return { ...gate, availability_mode: availability.sales_recruitment_mode };
  }

  const quote = buildPlanQuoteDto(tierKey, gov, availability, backlog, nowMs);
  if (typeof input.terms_version === "string" && input.terms_version.trim() && input.terms_version.trim() !== gov.terms_version) {
    return {
      ok: false,
      status: 409,
      code: "TERMS_VERSION_MISMATCH",
      current_quote: quote,
      message: "Service terms have been updated. Please review the latest terms before continuing."
    };
  }
  if (typeof input.quote_id === "string" && input.quote_id.trim() && input.quote_id.trim() !== quote.quote_id) {
    return {
      ok: false,
      status: 409,
      code: "STALE_QUOTE",
      current_quote: quote,
      message: "The selected plan quote is outdated. Review the current server quote to proceed."
    };
  }

  const snapRes = await createPlanSnapshot(env, tierKey, { terms_version: gov.terms_version, nowMs });
  if (!snapRes.ok) {
    return { ok: false, status: 500, code: "SNAPSHOT_CREATION_FAILED", message: "Unable to create immutable plan quote snapshot." };
  }

  const intentId = `pint_${Date.now().toString(36)}_${randomOpaqueToken("", 8)}`;
  const ts = nowIso(nowMs);
  const expiresAt = nowIso(nowMs + DEFAULT_INTENT_TTL_MS);

  await env.DB.prepare(
    `INSERT INTO purchase_intents (
       id, user_id, plan_tier, plan_snapshot_id, quote_id, amount_cents, currency,
       target_testers, service_days, buffer_days, terms_version, status, revision, expires_at, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', 1, ?, ?, ?)`
  )
    .bind(
      intentId,
      user.id,
      quote.tier,
      snapRes.snapshot.id,
      quote.quote_id,
      quote.amount_cents,
      quote.currency,
      quote.target_testers,
      quote.service_days,
      quote.buffer_days,
      gov.terms_version,
      expiresAt,
      ts,
      ts
    )
    .run();

  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "user",
    eventType: "commerce.purchase_intent_created",
    targetId: intentId,
    ipAddress: clientIp,
    requestId: reqId,
    metadata: { plan_tier: quote.tier, amount_cents: quote.amount_cents, terms_version: gov.terms_version, target_countries: targetCountries },
    outcome: "success"
  });

  return {
    ok: true,
    status: 201,
    intent: {
      id: intentId,
      status: "open",
      order_id: null,
      revision: 1,
      expires_at: expiresAt,
      stale: false,
      target_countries: targetCountries,
      quote,
      allowed_actions: ["checkout", "apply_promo", "change_plan"]
    }
  };
}

export async function getPurchaseIntentV122(env, user, intentId, { nowMs = Date.now() } = {}) {
  const verifiedCheck = requireVerifiedCustomer(user);
  if (!verifiedCheck.ok) return verifiedCheck;

  const cleanId = String(intentId || "").trim();
  if (!cleanId) return { ok: false, status: 404, code: "INTENT_NOT_FOUND", message: "Purchase intent not found." };

  const row = await env.DB.prepare("SELECT * FROM purchase_intents WHERE id = ? AND user_id = ? LIMIT 1")
    .bind(cleanId, user.id)
    .first();
  if (!row) {
    return { ok: false, status: 404, code: "INTENT_NOT_FOUND", message: "Purchase intent not found." };
  }

  const [gov, availability, backlog] = await Promise.all([
    getCommerceGovernance(env),
    getPlanAvailability(env, { nowMs }),
    getOperationalBacklogMetrics(env)
  ]);

  const currentQuote = buildPlanQuoteDto(row.plan_tier, gov, availability, backlog, nowMs);
  const expired = row.status === "open" && parseUtcMs(row.expires_at) <= nowMs;
  const quoteChanged = row.status === "open" && (row.quote_id !== currentQuote.quote_id || row.terms_version !== gov.terms_version);
  const effectiveStatus = expired ? "expired" : row.status;

  let orderSummary = null;
  if (row.order_id) {
    const order = await env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? AND user_id = ? LIMIT 1")
      .bind(row.order_id, user.id)
      .first();
    if (order) {
      const [ent, binding] = await Promise.all([
        env.DB.prepare("SELECT * FROM service_entitlements WHERE order_id = ? LIMIT 1").bind(order.id).first(),
        env.DB.prepare("SELECT * FROM entitlement_bindings WHERE order_id = ? LIMIT 1").bind(order.id).first()
      ]);
      orderSummary = buildOrderSummaryDto(order, { entitlement: ent, binding });
    }
  }

  const allowedActions = [];
  if (effectiveStatus === "open" && !quoteChanged && currentQuote.available) {
    allowedActions.push("checkout", "apply_promo", "change_plan");
  } else if (effectiveStatus === "open" && (quoteChanged || !currentQuote.available)) {
    allowedActions.push("refresh_quote", "change_plan");
  } else if (effectiveStatus === "expired") {
    allowedActions.push("refresh_quote", "change_plan");
  } else if (orderSummary) {
    allowedActions.push(...orderSummary.allowed_actions);
  }

  return {
    ok: true,
    status: 200,
    intent: {
      id: row.id,
      status: effectiveStatus,
      order_id: row.order_id || null,
      revision: Number(row.revision),
      expires_at: row.expires_at,
      stale: expired || quoteChanged,
      stale_reason: expired ? "QUOTE_EXPIRED" : quoteChanged ? "QUOTE_OR_TERMS_CHANGED" : null,
      quote: {
        quote_id: row.quote_id,
        tier: row.plan_tier,
        name: PRICING_PLANS_V12[row.plan_tier]?.name || row.plan_tier,
        amount_cents: Number(row.amount_cents),
        price_usd: Number(row.amount_cents) / 100,
        currency: row.currency,
        quantity: 1,
        target_testers: Number(row.target_testers),
        service_days: Number(row.service_days),
        buffer_days: Number(row.buffer_days),
        snapshot_version: gov.catalog_version,
        expires_at: row.expires_at,
        terms_version: row.terms_version,
        available: currentQuote.available,
        availability_mode: currentQuote.availability_mode,
        capacity_status: currentQuote.capacity_status,
        block_reason: currentQuote.block_reason,
        customer_disclosure: currentQuote.customer_disclosure
      },
      current_quote: quoteChanged || expired ? currentQuote : undefined,
      allowed_actions: allowedActions
    },
    order: orderSummary
  };
}

// ============================================================================
// API04: POST /api/app/purchases/checkout (Purchase-First, ZERO App Fields!)
// ============================================================================

export async function createPurchaseCheckoutV122(
  env,
  user,
  input = {},
  { origin = "", fetchFn = fetch, clientIp = "0.0.0.0", requestId = null, idempotencyKey = "", nowMs = Date.now() } = {}
) {
  const reqId = requestId || generateRequestId();
  const verifiedCheck = requireVerifiedCustomer(user);
  if (!verifiedCheck.ok) return verifiedCheck;

  const overrideErr = rejectForbiddenOverrides(input, FORBIDDEN_CHECKOUT_OVERRIDE_FIELDS, "INVALID_CHECKOUT_OVERRIDE");
  if (overrideErr) return overrideErr;

  const intentId = typeof input.intent_id === "string" ? input.intent_id.trim() : "";
  if (!intentId) {
    return { ok: false, status: 400, code: "INTENT_ID_REQUIRED", message: "intent_id is required." };
  }

  const intent = await env.DB.prepare("SELECT * FROM purchase_intents WHERE id = ? AND user_id = ? LIMIT 1")
    .bind(intentId, user.id)
    .first();
  if (!intent) {
    return { ok: false, status: 404, code: "INTENT_NOT_FOUND", message: "Purchase intent not found." };
  }

  // Optional tier sanity check (reject tampering tier on checkout PAY-002)
  if (typeof input.tier === "string" && input.tier.trim() && input.tier.trim().toLowerCase() !== intent.plan_tier) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_CHECKOUT_OVERRIDE",
      message: "Checkout plan tier does not match the selected purchase intent."
    };
  }

  if (input.accepted_terms !== true) {
    return {
      ok: false,
      status: 422,
      code: "TERMS_ACCEPTANCE_REQUIRED",
      message: "You must confirm the current service terms and refund policy before continuing."
    };
  }

  const rawIdemKey =
    (typeof idempotencyKey === "string" && idempotencyKey.trim()) ||
    (typeof input.idempotency_key === "string" && input.idempotency_key.trim()) ||
    "";
  const explicitRequestKey = rawIdemKey.length >= 8 ? rawIdemKey.slice(0, 128) : `pfchk_${intent.id}_r${intent.revision}`;

  const submittedTerms = typeof input.terms_version === "string" ? input.terms_version.trim() : "";
  const requestHash = await sha256Hex(
    JSON.stringify({
      flow: "purchase_first_v1",
      user_id: user.id,
      intent_id: intent.id,
      plan_tier: intent.plan_tier,
      amount_cents: Number(intent.amount_cents)
    })
  );

  // 1. Explicit Idempotency-Key pre-check (PAY-003, PAY-005, PAY-006, PAY-007)
  const existingByKey = await env.DB.prepare(
    "SELECT * FROM payment_orders WHERE user_id = ? AND request_key = ? LIMIT 1"
  )
    .bind(user.id, explicitRequestKey)
    .first();

  if (existingByKey) {
    if (existingByKey.request_hash !== requestHash) {
      return {
        ok: false,
        status: 409,
        code: "IDEMPOTENCY_CONFLICT",
        order_id: existingByKey.id,
        message: "Idempotency-Key was already used for a different plan or purchase intent."
      };
    }

    // If order already has hosted URL or is settled, return deterministic idempotent replay (PAY-003, PAY-007)
    if (existingByKey.checkout_url || ["paid", "refunded", "partially_refunded", "disputed"].includes(existingByKey.lifecycle_state)) {
      const [ent, binding] = await Promise.all([
        env.DB.prepare("SELECT * FROM service_entitlements WHERE order_id = ? LIMIT 1").bind(existingByKey.id).first(),
        env.DB.prepare("SELECT * FROM entitlement_bindings WHERE order_id = ? LIMIT 1").bind(existingByKey.id).first()
      ]);
      const dto = buildOrderSummaryDto(existingByKey, { entitlement: ent, binding });
      return {
        ok: true,
        status: 200,
        idempotent_replay: true,
        order_id: existingByKey.id,
        order: dto,
        checkout_url: dto.checkout_url,
        session_id: existingByKey.dodo_session_id || "",
        lifecycle_state: existingByKey.lifecycle_state
      };
    }

    // PAY-006: Previous provider call timed out (`created` with no `checkout_url`) -> atomically re-claim lease & REUSE same order + provider Idempotency-Key!
    if (existingByKey.lifecycle_state === "created") {
      return await initializeDodoSessionForOrder(env, user, existingByKey, intent, {
        origin,
        fetchFn,
        clientIp,
        requestId: reqId,
        isRetry: true
      });
    }

    // PAY-003: Another concurrent request with the same Idempotency-Key is actively initializing Dodo right now -> NEVER fire a duplicate provider call!
    if (existingByKey.lifecycle_state === "checkout_pending") {
      return {
        ok: false,
        status: 409,
        code: "CHECKOUT_IN_PROGRESS",
        order_id: existingByKey.id,
        lifecycle_state: existingByKey.lifecycle_state,
        message: "Checkout session is already being initialized for this order. Please wait a moment and check status."
      };
    }
  }

  // 2. Governance, Terms Version, Quote Expiry & Capacity Gate
  const countryNorm = normalizeCountryList(input.target_countries ?? input.countries ?? []);
  if (!countryNorm.ok) {
    return {
      ok: false,
      status: 422,
      code: countryNorm.code,
      message: countryNorm.error
    };
  }
  const targetCountries = countryNorm.countries;

  const [gov, availability, backlog] = await Promise.all([
    getCommerceGovernance(env),
    getPlanAvailability(env, { target_countries: targetCountries, nowMs }),
    getOperationalBacklogMetrics(env)
  ]);

  const currentQuote = buildPlanQuoteDto(intent.plan_tier, gov, availability, backlog, nowMs);

  // PAY-009: Terms version must match current server terms version AND intent's terms version
  if (!submittedTerms || submittedTerms !== gov.terms_version || intent.terms_version !== gov.terms_version) {
    return {
      ok: false,
      status: 409,
      code: "TERMS_VERSION_MISMATCH",
      current_terms_version: gov.terms_version,
      current_quote: currentQuote,
      message: "Service terms have changed since this quote was created. Please review and reconfirm the latest terms."
    };
  }

  // PAY-008: Quote expiry or catalog price change requires fresh quote and explicit reconfirmation
  if (parseUtcMs(intent.expires_at) <= nowMs || intent.quote_id !== currentQuote.quote_id) {
    return {
      ok: false,
      status: 409,
      code: "QUOTE_EXPIRED",
      current_quote: currentQuote,
      message: "Your plan quote has expired or changed. Please review the current quote before paying."
    };
  }

  const gate = checkNewPurchaseSalesAllowed(gov, backlog, availability, intent.plan_tier);
  if (!gate.ok) {
    return gate;
  }

  // Validate Dodo configuration before consuming intent
  const environment = gov.environment;
  const dodoApiKey = getDodoApiKey(env, environment);
  if (!dodoApiKey) {
    return {
      ok: false,
      status: 503,
      code: "PAYMENT_PROVIDER_NOT_CONFIGURED",
      message: "Payment provider credentials are not configured for this environment."
    };
  }
  const productId = resolveProductIdForTier(intent.plan_tier, gov.dodo_settings, env);
  if (!productId) {
    return {
      ok: false,
      status: 503,
      code: "PAYMENT_PRODUCT_NOT_CONFIGURED",
      message: `Payment product is not configured for plan tier '${intent.plan_tier}'.`
    };
  }

  const expectedRevision = input.revision !== undefined ? Number(input.revision) : Number(intent.revision);
  if (!Number.isInteger(expectedRevision) || expectedRevision < 1) {
    return { ok: false, status: 422, code: "INVALID_REVISION", message: "Valid intent revision is required." };
  }

  // 3. Atomic Intent Claim (D1-safe fencing: standalone conditional UPDATE checking changes === 1)
  //    Serializes 20-way concurrent checkouts (PAY-003/PAY-004) AND checkout-vs-promo races (PROMO-006)!
  const ts = nowIso(nowMs);
  const claimRes = await env.DB.prepare(
    `UPDATE purchase_intents
     SET status = 'consuming', revision = revision + 1, updated_at = ?
     WHERE id = ? AND user_id = ? AND status = 'open' AND revision = ? AND expires_at > ?`
  )
    .bind(ts, intent.id, user.id, expectedRevision, ts)
    .run();

  const claimedChanges = Number(claimRes?.meta?.changes ?? claimRes?.changes ?? 0);
  if (claimedChanges !== 1) {
    const latestIntent = await env.DB.prepare("SELECT * FROM purchase_intents WHERE id = ? AND user_id = ? LIMIT 1")
      .bind(intent.id, user.id)
      .first();

    if (latestIntent?.order_id) {
      const existingOrder = await env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? LIMIT 1")
        .bind(latestIntent.order_id)
        .first();
      if (existingOrder && existingOrder.request_key === explicitRequestKey && existingOrder.request_hash === requestHash) {
        if (existingOrder.lifecycle_state === "created" && !existingOrder.checkout_url) {
          return await initializeDodoSessionForOrder(env, user, existingOrder, latestIntent, {
            origin,
            fetchFn,
            clientIp,
            requestId: reqId,
            isRetry: true
          });
        }
        if (existingOrder.lifecycle_state === "checkout_pending" && !existingOrder.checkout_url) {
          return {
            ok: false,
            status: 409,
            code: "CHECKOUT_IN_PROGRESS",
            order_id: existingOrder.id,
            lifecycle_state: existingOrder.lifecycle_state,
            message: "Checkout session is already being initialized for this order."
          };
        }
        const [ent, binding] = await Promise.all([
          env.DB.prepare("SELECT * FROM service_entitlements WHERE order_id = ? LIMIT 1").bind(existingOrder.id).first(),
          env.DB.prepare("SELECT * FROM entitlement_bindings WHERE order_id = ? LIMIT 1").bind(existingOrder.id).first()
        ]);
        const dto = buildOrderSummaryDto(existingOrder, { entitlement: ent, binding });
        return {
          ok: true,
          status: 200,
          idempotent_replay: true,
          order_id: existingOrder.id,
          order: dto,
          checkout_url: dto.checkout_url,
          session_id: existingOrder.dodo_session_id || "",
          lifecycle_state: existingOrder.lifecycle_state
        };
      }
      return {
        ok: false,
        status: 409,
        code: "INTENT_ALREADY_CONSUMED",
        order_id: latestIntent.order_id,
        message: "This purchase intent already created an order. Resume that order or start a new plan selection."
      };
    }

    if (latestIntent?.status === "consuming") {
      return {
        ok: false,
        status: 409,
        code: "INTENT_CHECKOUT_IN_PROGRESS",
        message: "Checkout is already in progress for this plan selection. Please check order status."
      };
    }

    if (latestIntent && parseUtcMs(latestIntent.expires_at) <= nowMs) {
      return {
        ok: false,
        status: 409,
        code: "QUOTE_EXPIRED",
        current_quote: currentQuote,
        message: "Your plan quote has expired. Please refresh and confirm."
      };
    }

    return {
      ok: false,
      status: 409,
      code: "STALE_INTENT_REVISION",
      current_revision: latestIntent?.revision ?? null,
      message: "This plan selection changed in another tab. Refresh to review the latest state."
    };
  }

  // 4. Persist Durable Purchase-First Order (campaign_id = NULL!) BEFORE External Provider Call
  const orderId = `ord_pf_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
  const amountUsd = Math.round(Number(intent.amount_cents) / 100);

  try {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO payment_orders (
           id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, currency, quantity,
           credits_granted, provider, environment, dodo_product_id, status, lifecycle_state,
           plan_snapshot_id, terms_version, target_testers_snapshot, service_days_snapshot, buffer_days_snapshot,
           request_key, request_hash, fulfillment_state, order_flow, purchase_intent_id, refund_hold_state, order_revision
         ) VALUES (
           ?, ?, ?, NULL, ?, ?, ?, ?, 1,
           1, 'dodopayments', ?, ?, 'pending', 'checkout_pending',
           ?, ?, ?, ?, ?,
           ?, ?, 'pending', 'purchase_first_v1', ?, 'none', 1
         )`
      ).bind(
        orderId,
        user.id,
        user.email,
        intent.plan_tier,
        amountUsd,
        Number(intent.amount_cents),
        intent.currency,
        environment,
        productId,
        intent.plan_snapshot_id,
        intent.terms_version,
        Number(intent.target_testers),
        Number(intent.service_days),
        Number(intent.buffer_days),
        explicitRequestKey,
        requestHash,
        intent.id
      ),
      env.DB.prepare(
        `UPDATE purchase_intents
         SET status = 'consumed', order_id = ?, updated_at = ?
         WHERE id = ?`
      ).bind(orderId, ts, intent.id)
    ]);
  } catch (err) {
    // Compensate intent back to open if durable insert failed
    await env.DB.prepare(
      `UPDATE purchase_intents SET status = 'open', updated_at = datetime('now')
       WHERE id = ? AND status = 'consuming' AND order_id IS NULL`
    )
      .bind(intent.id)
      .run()
      .catch(() => {});

    if (String(err?.message || err).includes("UNIQUE")) {
      const raced = await env.DB.prepare(
        "SELECT * FROM payment_orders WHERE user_id = ? AND request_key = ? LIMIT 1"
      )
        .bind(user.id, explicitRequestKey)
        .first();
      if (raced && raced.request_hash === requestHash) {
        const dto = buildOrderSummaryDto(raced);
        return {
          ok: true,
          status: 200,
          idempotent_replay: true,
          order_id: raced.id,
          order: dto,
          checkout_url: dto.checkout_url,
          session_id: raced.dodo_session_id || "",
          lifecycle_state: raced.lifecycle_state
        };
      }
      return {
        ok: false,
        status: 409,
        code: "IDEMPOTENCY_CONFLICT",
        message: "Idempotency-Key conflict on concurrent purchase."
      };
    }
    throw err;
  }

  // 5. Atomic Capacity Hold BEFORE Calling External Dodo API (CAP-001, CAP-002)
  const capHold = await reserveCapacityForOrder(
    env,
    {
      order_id: orderId,
      campaign_id: null,
      plan_tier: intent.plan_tier,
      target_countries: targetCountries,
      nowMs
    },
    { actorId: user.id, requestId: reqId, nowMs }
  );

  if (!capHold.ok) {
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE payment_orders
         SET status = 'canceled', lifecycle_state = 'canceled', review_reason = ?
         WHERE id = ? AND lifecycle_state = 'checkout_pending'`
      ).bind(capHold.code || "INSUFFICIENT_VERIFIED_TESTER_CAPACITY", orderId),
      env.DB.prepare(
        `UPDATE purchase_intents SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?`
      ).bind(intent.id)
    ]).catch(() => {});

    return {
      ok: false,
      status: capHold.status || 409,
      code: capHold.code || "INSUFFICIENT_VERIFIED_TESTER_CAPACITY",
      availability: capHold.availability,
      message: capHold.error || "Insufficient verified human tester capacity for this plan."
    };
  }

  const persistedOrder = await env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? LIMIT 1").bind(orderId).first();
  return await initializeDodoSessionForOrder(env, user, persistedOrder, intent, {
    origin,
    fetchFn,
    clientIp,
    requestId: reqId,
    isRetry: false
  });
}

async function initializeDodoSessionForOrder(
  env,
  user,
  order,
  intent,
  { origin = "", fetchFn = fetch, clientIp = "0.0.0.0", requestId = null, isRetry = false } = {}
) {
  const reqId = requestId || generateRequestId();
  const environment = order.environment === "test" ? "test" : "live";
  const dodoApiKey = getDodoApiKey(env, environment);
  if (!dodoApiKey) {
    return {
      ok: false,
      status: 503,
      code: "PAYMENT_PROVIDER_NOT_CONFIGURED",
      order_id: order.id,
      message: "Payment provider credentials are not configured."
    };
  }

  const rawReturnOrigin = String(
    origin || env?.DASHBOARD_ORIGIN || env?.PUBLIC_ORIGIN || "https://dashboard.gootester.com"
  ).replace(/\/+$/, "");
  const returnOrigin =
    rawReturnOrigin === "https://gootester.com" || rawReturnOrigin === "https://www.gootester.com"
      ? String(env?.DASHBOARD_ORIGIN || "https://dashboard.gootester.com").replace(/\/+$/, "")
      : rawReturnOrigin;
  const returnUrl = `${returnOrigin}/app/checkout/return?order_id=${encodeURIComponent(order.id)}`;
  const apiBase = getDodoApiBase(environment);
  // Stable provider idempotency key per canonical order so retries NEVER create a duplicate provider session (PAY-006)!
  const providerIdempotencyKey = `pfirst_${order.id}`;

  // On explicit retry after provider timeout (PAY-006), atomically acquire the single-flight lease
  // so 20 concurrent retries can NEVER fire more than 1 provider call (PAY-003)!
  if (isRetry) {
    const leaseRes = await env.DB.prepare(
      `UPDATE payment_orders
       SET lifecycle_state = 'checkout_pending', order_revision = order_revision + 1
       WHERE id = ? AND lifecycle_state = 'created' AND checkout_url IS NULL`
    )
      .bind(order.id)
      .run();
    const leased = Number(leaseRes?.meta?.changes ?? leaseRes?.changes ?? 0);
    if (leased !== 1) {
      const freshOrder = await env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? LIMIT 1").bind(order.id).first();
      if (freshOrder?.checkout_url) {
        const dto = buildOrderSummaryDto(freshOrder);
        return {
          ok: true,
          status: 200,
          idempotent_replay: true,
          order_id: freshOrder.id,
          order: dto,
          checkout_url: dto.checkout_url,
          session_id: freshOrder.dodo_session_id || "",
          lifecycle_state: freshOrder.lifecycle_state
        };
      }
      return {
        ok: false,
        status: 409,
        code: "CHECKOUT_IN_PROGRESS",
        order_id: order.id,
        lifecycle_state: freshOrder?.lifecycle_state || "checkout_pending",
        message: "Checkout session is already being initialized for this order."
      };
    }
  }

  let dodoResp;
  try {
    dodoResp = await fetchFn(`${apiBase}/checkouts`, withFetchTimeout({
      method: "POST",
      headers: {
        Authorization: `Bearer ${dodoApiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": providerIdempotencyKey
      },
      body: JSON.stringify({
        product_cart: [{ product_id: order.dodo_product_id, quantity: 1 }],
        billing_currency: String(order.currency || "USD").toUpperCase(),
        customer: { email: user.email, name: user.name },
        return_url: returnUrl,
        metadata: {
          order_id: order.id,
          user_id: user.id,
          order_flow: "purchase_first_v1",
          purchase_intent_id: order.purchase_intent_id || intent?.id || "",
          plan_tier: order.plan_tier,
          terms_version: order.terms_version || TERMS_VERSION_V12,
          target_testers: String(order.target_testers_snapshot),
          service_days: String(order.service_days_snapshot),
          buffer_days: String(order.buffer_days_snapshot),
          expected_amount_cents: String(order.amount_cents),
          currency: order.currency || "USD",
          environment
        }
      })
    }));
  } catch {
    // Release single-flight lease back to 'created' so an explicit subsequent retry can safely recover with the same order & provider key (PAY-006).
    await env.DB.prepare(
      `UPDATE payment_orders
       SET lifecycle_state = 'created'
       WHERE id = ? AND lifecycle_state = 'checkout_pending' AND checkout_url IS NULL`
    )
      .bind(order.id)
      .run()
      .catch(() => {});
    await writeRedactedAuditLog(env, {
      userId: user.id,
      actorType: "user",
      eventType: "commerce.checkout_provider_timeout",
      targetId: order.id,
      ipAddress: clientIp,
      requestId: reqId,
      metadata: { order_flow: "purchase_first_v1", environment, is_retry: isRetry },
      outcome: "error"
    });
    return {
      ok: false,
      status: 504,
      code: "CHECKOUT_PROVIDER_TIMEOUT",
      order_id: order.id,
      order: buildOrderSummaryDto({ ...order, lifecycle_state: "created" }),
      lifecycle_state: "created",
      message: "Payment provider timed out. Your order is safely saved — retry to resume with the same order reference."
    };
  }

  const dodoJson = await dodoResp.json().catch(() => ({}));
  if (!dodoResp.ok || typeof dodoJson?.checkout_url !== "string") {
    await env.DB.prepare(
      `UPDATE payment_orders SET status = 'failed', lifecycle_state = 'failed'
       WHERE id = ? AND lifecycle_state = 'checkout_pending'`
    )
      .bind(order.id)
      .run();
    await releaseCapacityReservation(env, order.id, "CHECKOUT_PROVIDER_ERROR").catch(() => {});
    return {
      ok: false,
      status: 502,
      code: "CHECKOUT_PROVIDER_ERROR",
      order_id: order.id,
      lifecycle_state: "failed",
      message: "Unable to initialize hosted checkout session with payment provider."
    };
  }

  // PAY-027: Strictly validate hosted checkout URL against approved Dodo HTTPS host allowlist!
  if (!isAllowedHostedCheckoutUrl(dodoJson.checkout_url, env)) {
    await env.DB.prepare(
      `UPDATE payment_orders
       SET status = 'review_required', lifecycle_state = 'review_required', review_reason = 'UNAUTHORIZED_CHECKOUT_HOST'
       WHERE id = ? AND lifecycle_state = 'checkout_pending'`
    )
      .bind(order.id)
      .run();
    await releaseCapacityReservation(env, order.id, "UNAUTHORIZED_CHECKOUT_HOST").catch(() => {});
    await writeRedactedAuditLog(env, {
      userId: user.id,
      actorType: "system",
      eventType: "commerce.unauthorized_checkout_url_rejected",
      targetId: order.id,
      ipAddress: clientIp,
      requestId: reqId,
      metadata: { environment },
      outcome: "denied"
    });
    return {
      ok: false,
      status: 502,
      code: "UNAUTHORIZED_CHECKOUT_HOST",
      order_id: order.id,
      lifecycle_state: "review_required",
      message: "Provider returned an unapproved checkout host. Redirect was blocked for your security."
    };
  }

  const sessionId = typeof dodoJson.session_id === "string" ? dodoJson.session_id.trim() : "";

  // Never downgrade if webhook already settled mid-flight!
  await env.DB.prepare(
    `UPDATE payment_orders
     SET dodo_session_id = COALESCE(NULLIF(?, ''), dodo_session_id),
         checkout_url = ?,
         lifecycle_state = CASE WHEN lifecycle_state = 'checkout_pending' THEN 'awaiting_payment' ELSE lifecycle_state END
     WHERE id = ?`
  )
    .bind(sessionId, dodoJson.checkout_url, order.id)
    .run();

  const updatedOrder = await env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? LIMIT 1").bind(order.id).first();
  const [ent, binding] = await Promise.all([
    env.DB.prepare("SELECT * FROM service_entitlements WHERE order_id = ? LIMIT 1").bind(order.id).first(),
    env.DB.prepare("SELECT * FROM entitlement_bindings WHERE order_id = ? LIMIT 1").bind(order.id).first()
  ]);

  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "user",
    eventType: "commerce.checkout_session_ready",
    targetId: order.id,
    ipAddress: clientIp,
    requestId: reqId,
    metadata: {
      order_flow: "purchase_first_v1",
      plan_tier: order.plan_tier,
      amount_cents: Number(order.amount_cents),
      environment,
      is_retry: isRetry
    },
    outcome: "success"
  });

  const dto = buildOrderSummaryDto(updatedOrder, { entitlement: ent, binding });
  return {
    ok: true,
    status: isRetry ? 200 : 201,
    idempotent_replay: isRetry,
    order_id: updatedOrder.id,
    order: dto,
    checkout_url: dto.checkout_url || dodoJson.checkout_url,
    session_id: sessionId,
    lifecycle_state: updatedOrder.lifecycle_state
  };
}

// ============================================================================
// API05: POST /api/app/purchases/:id/verify (Authoritative Verification Only)
// ============================================================================

export async function verifyPurchaseV122(env, user, orderId, { fetchFn = fetch, clientIp = "0.0.0.0", requestId = null } = {}) {
  const verifiedCheck = requireVerifiedCustomer(user);
  if (!verifiedCheck.ok) return verifiedCheck;

  const cleanOrderId = String(orderId || "").trim();
  if (!cleanOrderId) {
    return { ok: false, status: 400, code: "ORDER_ID_REQUIRED", message: "order_id is required." };
  }

  const order = await env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? AND user_id = ? LIMIT 1")
    .bind(cleanOrderId, user.id)
    .first();
  if (!order) {
    return { ok: false, status: 404, code: "ORDER_NOT_FOUND", message: "Order not found." };
  }

  // Run server-to-server authoritative Dodo verification (never trusts browser query params!)
  // Also self-heals paid purchase-first orders awaiting grant repair (`fulfillment_state === 'review_required'`)!
  let verifyRes = { ok: true, status: 200, lifecycle_state: order.lifecycle_state || order.status };
  const needsGrantRepair =
    order.lifecycle_state === "paid" && order.fulfillment_state === "review_required";
  if (
    order.provider !== "promo_100" &&
    (needsGrantRepair || !["paid", "refunded", "partially_refunded", "disputed"].includes(order.lifecycle_state))
  ) {
    verifyRes = await verifyDodoCheckoutReturn(
      env,
      user,
      { order_id: order.id },
      { fetchFn, clientIp, requestId }
    );
    if (!verifyRes.ok && verifyRes.status === 503) {
      return verifyRes;
    }
  }

  const [freshOrder, entitlement, binding, legacyEntByOrder] = await Promise.all([
    env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? LIMIT 1").bind(order.id).first(),
    env.DB.prepare("SELECT * FROM service_entitlements WHERE order_id = ? LIMIT 1").bind(order.id).first(),
    env.DB.prepare("SELECT * FROM entitlement_bindings WHERE order_id = ? LIMIT 1").bind(order.id).first(),
    env.DB.prepare("SELECT * FROM campaign_entitlements WHERE order_id = ? AND user_id = ? LIMIT 1")
      .bind(order.id, user.id)
      .first()
  ]);

  let legacyEntitlement = legacyEntByOrder || null;
  if (!entitlement && !legacyEntitlement && freshOrder?.order_flow !== "purchase_first_v1" && freshOrder?.campaign_id) {
    const byCamp = await env.DB.prepare(
      "SELECT * FROM campaign_entitlements WHERE campaign_id = ? AND user_id = ? AND order_id IS NULL LIMIT 1"
    )
      .bind(freshOrder.campaign_id, user.id)
      .first();
    if (byCamp) legacyEntitlement = byCamp;
  }

  let campaign = null;
  const campId = binding?.campaign_id || freshOrder?.campaign_id || null;
  if (campId) {
    campaign = await env.DB.prepare("SELECT id, application_id, app_name, app_package FROM campaigns WHERE id = ? LIMIT 1")
      .bind(campId)
      .first();
  }

  const hasActiveLegacy = isLegacyActiveEntitlement(freshOrder, entitlement, legacyEntitlement);
  const orderDto = buildOrderSummaryDto(freshOrder, { entitlement, legacyEntitlement, binding, campaign });
  const entDto = entitlement ? buildEntitlementSummaryDto(entitlement, binding, campaign) : null;

  if (
    orderDto.payment_state === "paid" &&
    Number(freshOrder?.amount_cents || 0) > 0 &&
    String(freshOrder?.provider || "").toLowerCase() !== "promo_100" &&
    (Boolean(entitlement) || hasActiveLegacy)
  ) {
    await rewardReferrerOnQualifyingPurchase(env, user.id, freshOrder.id, {
      clientIp,
      requestId
    }).catch(() => {});
  }

  let nextAction = { kind: "wait", label: "Check status again", href: `/app/checkout/return?order_id=${encodeURIComponent(order.id)}`, enabled: true };
  if (orderDto.display_state === "ready_to_connect" && entDto) {
    nextAction = {
      kind: "connect_app",
      label: "Connect my Android app",
      href: `/app/entitlements/${encodeURIComponent(entDto.id)}/connect`,
      enabled: true
    };
  } else if (orderDto.display_state === "connected" && campId) {
    nextAction = {
      kind: "setup_app",
      label: "Continue app setup",
      href: `/app/campaigns/${encodeURIComponent(campId)}/setup`,
      enabled: true
    };
  } else if (["review_required", "disputed", "refund_pending", "partially_refunded"].includes(orderDto.display_state)) {
    nextAction = { kind: "contact_support", label: "Contact support", href: `/app/support?order_id=${encodeURIComponent(order.id)}`, enabled: true };
  } else if (["failed", "canceled", "expired"].includes(orderDto.display_state)) {
    nextAction = { kind: "choose_plan", label: "Choose a plan", href: "/app/plans", enabled: true };
  }

  return {
    ok: true,
    status: 200,
    verified: orderDto.payment_state === "paid" && (Boolean(entitlement) || hasActiveLegacy),
    payment_verified: orderDto.payment_state === "paid",
    grant_ready: Boolean(entitlement && entitlement.state === "available" && entitlement.hold_state === "none"),
    fulfillment_state: orderDto.fulfillment_state,
    order: orderDto,
    entitlement: entDto,
    next_action: nextAction,
    verify_detail_code: verifyRes?.code || null
  };
}

// ============================================================================
// API05B: POST /api/app/purchases/:id/cancel (Cancel Customer's Own Unpaid Checkout Order)
// ============================================================================

const CANCEL_SETTLED_STATES = new Set(["paid", "refunded", "partially_refunded", "disputed"]);
const CANCEL_CLOSED_STATES = new Set(["canceled", "cancelled", "failed", "expired"]);
const CANCELABLE_ORDER_STATUSES = new Set([
  "created",
  "pending",
  "checkout_pending",
  "requires_payment_method",
  "awaiting_payment"
]);
const CANCELABLE_LIFECYCLE_STATES = new Set([
  "",
  "created",
  "pending",
  "checkout_pending",
  "requires_payment_method",
  "awaiting_payment"
]);

export async function cancelUnpaidPurchaseOrderV122(
  env,
  user,
  orderId,
  { clientIp = "0.0.0.0", requestId = null } = {}
) {
  const reqId = requestId || generateRequestId();
  const verifiedCheck = requireVerifiedCustomer(user);
  if (!verifiedCheck.ok) return verifiedCheck;

  const cleanOrderId = String(orderId || "").trim();
  if (!cleanOrderId) {
    return { ok: false, status: 400, code: "ORDER_ID_REQUIRED", message: "order_id is required." };
  }

  const order = await env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? AND user_id = ? LIMIT 1")
    .bind(cleanOrderId, user.id)
    .first();
  if (!order) {
    return { ok: false, status: 404, code: "ORDER_NOT_FOUND", message: "Order not found." };
  }

  const [ent, receipt, legacyFul, legacyEnt] = await Promise.all([
    env.DB.prepare("SELECT id, state FROM service_entitlements WHERE order_id = ? LIMIT 1").bind(order.id).first(),
    env.DB.prepare("SELECT id FROM order_settlement_receipts WHERE order_id = ? LIMIT 1").bind(order.id).first(),
    env.DB.prepare("SELECT id FROM payment_fulfillments WHERE order_id = ? LIMIT 1").bind(order.id).first(),
    env.DB.prepare("SELECT id, status FROM campaign_entitlements WHERE order_id = ? AND status = 'active' LIMIT 1")
      .bind(order.id)
      .first()
  ]);

  const rawStatus = String(order.status || "").trim().toLowerCase();
  const rawLifecycle = String(order.lifecycle_state || "").trim().toLowerCase();

  if (
    ent ||
    receipt ||
    legacyFul ||
    legacyEnt ||
    order.paid_at ||
    CANCEL_SETTLED_STATES.has(rawLifecycle) ||
    CANCEL_SETTLED_STATES.has(rawStatus)
  ) {
    return {
      ok: false,
      status: 409,
      code: "ORDER_ALREADY_PAID",
      order_id: order.id,
      lifecycle_state: rawLifecycle || rawStatus || "paid",
      message: "This order has already been paid or granted and cannot be canceled directly."
    };
  }

  if (CANCEL_CLOSED_STATES.has(rawLifecycle) || CANCEL_CLOSED_STATES.has(rawStatus)) {
    const closedStatus = CANCEL_CLOSED_STATES.has(rawStatus) ? order.status : order.lifecycle_state || "canceled";
    return {
      ok: true,
      http_status: 200,
      order_id: order.id,
      status: closedStatus,
      lifecycle_state: rawLifecycle || closedStatus,
      already_closed: true
    };
  }

  if (!CANCELABLE_ORDER_STATUSES.has(rawStatus) || !CANCELABLE_LIFECYCLE_STATES.has(rawLifecycle)) {
    return {
      ok: false,
      status: 409,
      code: "ORDER_NOT_CANCELABLE",
      order_id: order.id,
      lifecycle_state: rawLifecycle || rawStatus,
      message: `Orders in state '${rawLifecycle || rawStatus}' cannot be canceled directly. Contact support for assistance.`
    };
  }

  // Atomic D1-safe conditional update preventing cancel-vs-webhook-settlement races
  const cancelRes = await env.DB.prepare(
    `UPDATE payment_orders
     SET status = 'canceled',
         lifecycle_state = 'canceled',
         review_reason = 'customer_canceled_unpaid',
         order_revision = order_revision + 1
     WHERE id = ?
       AND user_id = ?
       AND (lifecycle_state IS NULL OR lifecycle_state IN ('created', 'checkout_pending', 'awaiting_payment'))
       AND status IN ('created', 'pending', 'checkout_pending', 'requires_payment_method', 'awaiting_payment')
       AND paid_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM service_entitlements WHERE order_id = payment_orders.id)
       AND NOT EXISTS (SELECT 1 FROM order_settlement_receipts WHERE order_id = payment_orders.id)
       AND NOT EXISTS (SELECT 1 FROM payment_fulfillments WHERE order_id = payment_orders.id)
       AND NOT EXISTS (SELECT 1 FROM campaign_entitlements WHERE order_id = payment_orders.id AND status = 'active')`
  )
    .bind(order.id, user.id)
    .run();

  const updatedChanges = Number(cancelRes?.meta?.changes ?? cancelRes?.changes ?? 0);
  if (updatedChanges !== 1) {
    const [freshOrder, freshEnt] = await Promise.all([
      env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? AND user_id = ? LIMIT 1")
        .bind(order.id, user.id)
        .first(),
      env.DB.prepare("SELECT id FROM service_entitlements WHERE order_id = ? LIMIT 1").bind(order.id).first()
    ]);
    const freshStatus = String(freshOrder?.status || "").trim().toLowerCase();
    const freshLifecycle = String(freshOrder?.lifecycle_state || "").trim().toLowerCase();
    if (freshEnt || freshOrder?.paid_at || CANCEL_SETTLED_STATES.has(freshLifecycle) || CANCEL_SETTLED_STATES.has(freshStatus)) {
      return {
        ok: false,
        status: 409,
        code: "ORDER_ALREADY_PAID",
        order_id: order.id,
        lifecycle_state: freshLifecycle || freshStatus || "paid",
        message: "This order was just paid and cannot be canceled."
      };
    }
    if (CANCEL_CLOSED_STATES.has(freshLifecycle) || CANCEL_CLOSED_STATES.has(freshStatus)) {
      const closedStatus = CANCEL_CLOSED_STATES.has(freshStatus)
        ? freshOrder.status
        : freshOrder?.lifecycle_state || "canceled";
      return {
        ok: true,
        http_status: 200,
        order_id: order.id,
        status: closedStatus,
        lifecycle_state: freshLifecycle || closedStatus,
        already_closed: true
      };
    }
    return {
      ok: false,
      status: 409,
      code: "ORDER_NOT_CANCELABLE",
      order_id: order.id,
      lifecycle_state: freshLifecycle || freshStatus || rawLifecycle,
      message: "Order state changed concurrently and could not be canceled."
    };
  }

  // Cancel any linked purchase intent & release any pending capacity hold
  await Promise.all([
    env.DB.prepare(
      `UPDATE purchase_intents
       SET status = 'cancelled', updated_at = datetime('now')
       WHERE (order_id = ? OR id = ?)
         AND user_id = ?
         AND status NOT IN ('cancelled', 'expired')`
    )
      .bind(order.id, order.purchase_intent_id || "", user.id)
      .run()
      .catch(() => {}),
    releaseCapacityReservation(env, order.id, "CUSTOMER_CANCELED_UNPAID").catch(() => {})
  ]);

  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "user",
    eventType: "commerce.order_canceled_unpaid",
    targetId: order.id,
    ipAddress: clientIp,
    requestId: reqId,
    metadata: {
      previous_status: rawStatus,
      previous_lifecycle_state: rawLifecycle || null,
      purchase_intent_id: order.purchase_intent_id || null,
      reason: "customer_canceled_unpaid"
    },
    outcome: "success"
  });

  return {
    ok: true,
    http_status: 200,
    order_id: order.id,
    status: "canceled",
    lifecycle_state: "canceled",
    already_closed: false
  };
}

// ============================================================================
// API06 & API07: Purchases List & Order Detail
// ============================================================================

export async function listCustomerPurchasesV122(env, user, query = {}) {
  const verifiedCheck = requireVerifiedCustomer(user);
  if (!verifiedCheck.ok) return verifiedCheck;

  const limit = Math.max(1, Math.min(50, Number(query.limit) || 25));
  const offset = Math.max(0, Number(query.offset || query.cursor) || 0);
  const statusFilter = String(query.status || "").trim().toLowerCase();
  const flowFilter = String(query.flow || "").trim().toLowerCase();

  const [ordersRes, entRes, bindRes, campEntRes] = await Promise.all([
    env.DB.prepare(
      `SELECT o.*, c.app_name, c.app_package, c.application_id
       FROM payment_orders o
       LEFT JOIN campaigns c ON c.id = o.campaign_id
       WHERE o.user_id = ?
       ORDER BY o.created_at DESC, o.id DESC
       LIMIT 300`
    )
      .bind(user.id)
      .all(),
    env.DB.prepare("SELECT * FROM service_entitlements WHERE user_id = ? ORDER BY granted_at DESC")
      .bind(user.id)
      .all(),
    env.DB.prepare(
      `SELECT b.*, c.app_name, c.app_package
       FROM entitlement_bindings b
       LEFT JOIN campaigns c ON c.id = b.campaign_id
       WHERE b.user_id = ?`
    )
      .bind(user.id)
      .all(),
    env.DB.prepare("SELECT * FROM campaign_entitlements WHERE user_id = ?")
      .bind(user.id)
      .all()
  ]);

  const entByOrder = new Map((entRes.results || []).map((e) => [e.order_id, e]));
  const bindByOrder = new Map((bindRes.results || []).map((b) => [b.order_id, b]));
  const bindByEnt = new Map((bindRes.results || []).map((b) => [b.entitlement_id, b]));
  const legacyByOrder = new Map();
  const legacyByCamp = new Map();
  for (const ce of campEntRes.results || []) {
    if (ce.order_id) legacyByOrder.set(ce.order_id, ce);
    if (ce.campaign_id && !legacyByCamp.has(ce.campaign_id)) legacyByCamp.set(ce.campaign_id, ce);
  }

  const allOrders = (ordersRes.results || [])
    .map((o) => {
      const ent = entByOrder.get(o.id) || null;
      const legacyEntitlement = ent ? null : matchLegacyCampaignEntitlement(o, legacyByOrder, legacyByCamp);
      const binding = bindByOrder.get(o.id) || null;
      const camp =
        o.campaign_id || binding?.campaign_id
          ? {
              id: binding?.campaign_id || o.campaign_id,
              application_id: binding?.application_id || o.application_id || null,
              app_name: binding?.app_name || o.app_name || null,
              app_package: binding?.app_package || o.app_package || null
            }
          : null;
      return buildOrderSummaryDto(o, { entitlement: ent, legacyEntitlement, binding, campaign: camp });
    })
    .filter((dto) => {
      if (statusFilter && statusFilter !== "all" && dto.payment_state !== statusFilter && dto.display_state !== statusFilter) {
        return false;
      }
      if (flowFilter && flowFilter !== "all" && dto.flow !== flowFilter) {
        return false;
      }
      return true;
    });

  const availableEntitlements = (entRes.results || [])
    .filter((e) => e.state === "available")
    .map((e) => {
      const b = bindByEnt.get(e.id) || null;
      return buildEntitlementSummaryDto(e, b, null);
    });

  return {
    ok: true,
    status: 200,
    items: allOrders.slice(offset, offset + limit),
    available_entitlements: availableEntitlements,
    pagination: {
      limit,
      offset,
      total: allOrders.length,
      next_cursor: offset + limit < allOrders.length ? String(offset + limit) : null
    },
    as_of: nowIso()
  };
}

export async function getCustomerPurchaseDetailV122(env, user, orderId) {
  const verifiedCheck = requireVerifiedCustomer(user);
  if (!verifiedCheck.ok) return verifiedCheck;

  const cleanId = String(orderId || "").trim();
  const order = await env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? AND user_id = ? LIMIT 1")
    .bind(cleanId, user.id)
    .first();
  if (!order) {
    return { ok: false, status: 404, code: "ORDER_NOT_FOUND", message: "Order not found." };
  }

  const [ent, binding, refundsRes, receipt, legacyEntByOrder] = await Promise.all([
    env.DB.prepare("SELECT * FROM service_entitlements WHERE order_id = ? LIMIT 1").bind(order.id).first(),
    env.DB.prepare("SELECT * FROM entitlement_bindings WHERE order_id = ? LIMIT 1").bind(order.id).first(),
    env.DB.prepare(
      `SELECT id, order_id, entitlement_id, campaign_id, status, requested_amount_cents, approved_amount_cents,
              currency, policy_version, reason, decision_reason, decided_at, created_at, updated_at
       FROM order_refund_requests
       WHERE order_id = ? AND user_id = ?
       ORDER BY created_at DESC LIMIT 20`
    )
      .bind(order.id, user.id)
      .all(),
    env.DB.prepare(
      "SELECT id, source_type, provider, environment, amount_cents, currency, settled_at FROM order_settlement_receipts WHERE order_id = ? LIMIT 1"
    )
      .bind(order.id)
      .first(),
    env.DB.prepare("SELECT * FROM campaign_entitlements WHERE order_id = ? AND user_id = ? LIMIT 1")
      .bind(order.id, user.id)
      .first()
  ]);

  let legacyEntitlement = legacyEntByOrder || null;
  if (!ent && !legacyEntitlement && order.order_flow !== "purchase_first_v1" && order.campaign_id) {
    const byCamp = await env.DB.prepare(
      "SELECT * FROM campaign_entitlements WHERE campaign_id = ? AND user_id = ? AND order_id IS NULL LIMIT 1"
    )
      .bind(order.campaign_id, user.id)
      .first();
    if (byCamp) legacyEntitlement = byCamp;
  }

  let campaign = null;
  const campId = binding?.campaign_id || order.campaign_id || null;
  if (campId) {
    campaign = await env.DB.prepare("SELECT id, application_id, app_name, app_package, status, setup_state FROM campaigns WHERE id = ? LIMIT 1")
      .bind(campId)
      .first();
  }

  const orderDto = buildOrderSummaryDto(order, { entitlement: ent, legacyEntitlement, binding, campaign });
  return {
    ok: true,
    status: 200,
    order: orderDto,
    entitlement: ent ? buildEntitlementSummaryDto(ent, binding, campaign) : null,
    binding: binding
      ? {
          id: binding.id,
          entitlement_id: binding.entitlement_id,
          campaign_id: binding.campaign_id,
          application_id: binding.application_id,
          bound_at: binding.bound_at
        }
      : null,
    settlement_receipt: receipt || null,
    refund_requests: refundsRes.results || [],
    allowed_actions: orderDto.allowed_actions,
    as_of: nowIso()
  };
}

// ============================================================================
// API08 & API09: Entitlements List & Detail
// ============================================================================

export async function listCustomerEntitlementsV122(env, user, query = {}) {
  const verifiedCheck = requireVerifiedCustomer(user);
  if (!verifiedCheck.ok) return verifiedCheck;

  const limit = Math.max(1, Math.min(50, Number(query.limit) || 25));
  const offset = Math.max(0, Number(query.offset || query.cursor) || 0);
  const stateFilter = String(query.state || "").trim().toLowerCase();

  const [entRes, bindRes] = await Promise.all([
    env.DB.prepare("SELECT * FROM service_entitlements WHERE user_id = ? ORDER BY granted_at DESC, id DESC LIMIT 200")
      .bind(user.id)
      .all(),
    env.DB.prepare(
      `SELECT b.*, c.app_name, c.app_package
       FROM entitlement_bindings b
       LEFT JOIN campaigns c ON c.id = b.campaign_id
       WHERE b.user_id = ?`
    )
      .bind(user.id)
      .all()
  ]);

  const bindByEnt = new Map((bindRes.results || []).map((b) => [b.entitlement_id, b]));
  const allDtos = (entRes.results || []).map((e) => {
    const b = bindByEnt.get(e.id) || null;
    const camp = b ? { app_name: b.app_name, app_package: b.app_package } : null;
    return buildEntitlementSummaryDto(e, b, camp);
  });

  const counts = {
    available: allDtos.filter((e) => e.can_bind).length,
    held: allDtos.filter((e) => e.hold_state !== "none").length,
    bound: allDtos.filter((e) => e.state === "bound" || e.state === "in_service" || e.state === "completed").length,
    closed: allDtos.filter((e) => e.state === "revoked" || e.state === "expired").length
  };

  const filtered = allDtos.filter((e) => {
    if (!stateFilter || stateFilter === "all") return true;
    if (stateFilter === "held") return e.hold_state !== "none";
    return e.state === stateFilter;
  });

  return {
    ok: true,
    status: 200,
    items: filtered.slice(offset, offset + limit),
    counts,
    pagination: {
      limit,
      offset,
      total: filtered.length,
      next_cursor: offset + limit < filtered.length ? String(offset + limit) : null
    },
    as_of: nowIso()
  };
}

export async function getCustomerEntitlementDetailV122(env, user, entitlementId) {
  const verifiedCheck = requireVerifiedCustomer(user);
  if (!verifiedCheck.ok) return verifiedCheck;

  const cleanId = String(entitlementId || "").trim();
  const ent = await env.DB.prepare("SELECT * FROM service_entitlements WHERE id = ? AND user_id = ? LIMIT 1")
    .bind(cleanId, user.id)
    .first();
  if (!ent) {
    return { ok: false, status: 404, code: "ENTITLEMENT_NOT_FOUND", message: "Purchased plan not found." };
  }

  const [order, binding, appsRes, draftsRes] = await Promise.all([
    env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? AND user_id = ? LIMIT 1").bind(ent.order_id, user.id).first(),
    env.DB.prepare("SELECT * FROM entitlement_bindings WHERE entitlement_id = ? LIMIT 1").bind(ent.id).first(),
    env.DB.prepare(
      "SELECT id, package_id, display_name, state, created_at FROM applications WHERE user_id = ? AND state = 'active' ORDER BY updated_at DESC LIMIT 50"
    )
      .bind(user.id)
      .all(),
    env.DB.prepare(
      `SELECT c.id, c.application_id, c.app_name, c.app_package, c.version_name, c.version_code, c.plan_tier, c.created_at
       FROM campaigns c
       LEFT JOIN campaign_entitlements ce ON ce.campaign_id = c.id
       LEFT JOIN entitlement_bindings eb ON eb.campaign_id = c.id
       WHERE c.user_id = ?
         AND ce.id IS NULL
         AND eb.id IS NULL
         AND c.payment_status NOT IN ('paid', 'waived_admin')
         AND c.status != 'archived'
       ORDER BY c.updated_at DESC
       LIMIT 50`
    )
      .bind(user.id)
      .all()
  ]);

  let boundCampaign = null;
  if (binding?.campaign_id) {
    boundCampaign = await env.DB.prepare("SELECT id, app_name, app_package FROM campaigns WHERE id = ? LIMIT 1")
      .bind(binding.campaign_id)
      .first();
  }

  return {
    ok: true,
    status: 200,
    entitlement: buildEntitlementSummaryDto(ent, binding, boundCampaign),
    order: order ? buildOrderSummaryDto(order, { entitlement: ent, binding, campaign: boundCampaign }) : null,
    eligible_apps: appsRes.results || [],
    eligible_drafts: draftsRes.results || [],
    binding_policy_notice:
      "Connecting this plan permanently links it to the selected Android app campaign. To correct a mistaken package ID after binding, contact support.",
    as_of: nowIso()
  };
}

// ============================================================================
// API10: POST /api/app/entitlements/:id/bind (Atomic Ownership + Capacity + D1 Fence)
// ============================================================================

export async function bindEntitlementToAppV122(
  env,
  user,
  entitlementId,
  input = {},
  { idempotencyKey = "", clientIp = "0.0.0.0", requestId = null, nowMs = Date.now() } = {}
) {
  const reqId = requestId || generateRequestId();
  const verifiedCheck = requireVerifiedCustomer(user);
  if (!verifiedCheck.ok) return verifiedCheck;

  const overrideErr = rejectForbiddenOverrides(input, FORBIDDEN_BIND_OVERRIDE_FIELDS, "INVALID_BIND_OVERRIDE");
  if (overrideErr) return overrideErr;

  const cleanEntId = String(entitlementId || "").trim();
  const ent = await env.DB.prepare("SELECT * FROM service_entitlements WHERE id = ? AND user_id = ? LIMIT 1")
    .bind(cleanEntId, user.id)
    .first();
  if (!ent) {
    return { ok: false, status: 404, code: "ENTITLEMENT_NOT_FOUND", message: "Purchased plan not found." };
  }

  const existingCampaignId = typeof input.existing_campaign_id === "string" ? input.existing_campaign_id.trim() : "";
  const existingAppId = typeof input.existing_app_id === "string" ? input.existing_app_id.trim() : "";
  const rawAppName = typeof input.app_name === "string" ? input.app_name.trim() : "";
  const rawAppPackage = typeof input.app_package === "string" ? input.app_package.trim() : "";
  const versionName = typeof input.version_name === "string" && input.version_name.trim() ? input.version_name.trim().slice(0, 48) : "1.0.0";
  const versionCode = Number.isInteger(Number(input.version_code)) && Number(input.version_code) > 0 ? Number(input.version_code) : 1;

  const rawIdem =
    (typeof idempotencyKey === "string" && idempotencyKey.trim()) ||
    (typeof input.idempotency_key === "string" && input.idempotency_key.trim()) ||
    "";
  const cleanIdem = rawIdem.length >= 6 ? rawIdem.slice(0, 128) : null;
  const idemOperation = `entitlement_bind:${ent.id}`;
  const requestDigest = await sha256Hex(
    JSON.stringify({
      entitlement_id: ent.id,
      existing_campaign_id: existingCampaignId || null,
      existing_app_id: existingAppId || null,
      app_name: rawAppName || null,
      app_package: rawAppPackage ? rawAppPackage.toLowerCase() : null
    })
  );

  // 1. Check persisted idempotency receipt BEFORE state/conflict checks (BIND-006)
  if (cleanIdem) {
    const receipt = await env.DB.prepare(
      `SELECT * FROM idempotency_receipts
       WHERE actor_scope = ? AND operation = ? AND key = ?
         AND julianday(expires_at) > julianday('now')
       LIMIT 1`
    )
      .bind(user.id, idemOperation, cleanIdem)
      .first();
    if (receipt) {
      if (receipt.request_digest !== requestDigest) {
        return {
          ok: false,
          status: 409,
          code: "IDEMPOTENCY_CONFLICT",
          message: "Idempotency-Key was already used with a different app target."
        };
      }
      const cached = receipt.response_json ? JSON.parse(receipt.response_json) : {};
      return { ...cached, ok: true, status: 200, idempotent_replay: true };
    }
  }

  // 2. Check existing binding / hold / expiration / state (BIND-007, BIND-008)
  const existingBinding = await env.DB.prepare("SELECT * FROM entitlement_bindings WHERE entitlement_id = ? LIMIT 1")
    .bind(ent.id)
    .first();
  if (existingBinding || ent.state === "bound" || ent.state === "in_service" || ent.state === "completed") {
    return {
      ok: false,
      status: 409,
      code: "ALREADY_BOUND",
      campaign_id: existingBinding?.campaign_id || null,
      setup_route: existingBinding?.campaign_id ? `/app/campaigns/${encodeURIComponent(existingBinding.campaign_id)}/setup` : null,
      message: "This purchased plan is already connected to an app. Contact support if you need help."
    };
  }
  if (ent.hold_state !== "none") {
    return {
      ok: false,
      status: 409,
      code: "ENTITLEMENT_HELD",
      hold_state: ent.hold_state,
      hold_reason: ent.hold_reason || null,
      message: "This plan is currently on hold pending billing or refund review and cannot be connected."
    };
  }
  if (ent.state === "revoked" || ent.state === "expired" || (ent.valid_until && parseUtcMs(ent.valid_until) <= nowMs)) {
    return {
      ok: false,
      status: 409,
      code: "ENTITLEMENT_NOT_AVAILABLE",
      state: ent.state,
      message: "This plan is no longer available for connection."
    };
  }

  // 3. Validate target app / draft ownership & format (BIND-001, BIND-002, BIND-004, BIND-009, UX-013)
  let targetDraft = null;
  let targetApp = null;
  let resolvedAppName = rawAppName;
  let resolvedPackage = rawAppPackage;

  if (existingCampaignId) {
    targetDraft = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? AND user_id = ? LIMIT 1")
      .bind(existingCampaignId, user.id)
      .first();
    if (!targetDraft) {
      return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", message: "Selected draft campaign was not found for your account." };
    }
    const [existingCampEnt, existingCampBind] = await Promise.all([
      env.DB.prepare("SELECT id FROM campaign_entitlements WHERE campaign_id = ? LIMIT 1").bind(targetDraft.id).first(),
      env.DB.prepare("SELECT id FROM entitlement_bindings WHERE campaign_id = ? LIMIT 1").bind(targetDraft.id).first()
    ]);
    if (existingCampEnt || existingCampBind || targetDraft.payment_status === "paid" || targetDraft.payment_status === "waived_admin") {
      return {
        ok: false,
        status: 409,
        code: "CAMPAIGN_ALREADY_ENTITLED",
        campaign_id: targetDraft.id,
        message: "This app campaign already has an active plan. Choose another app or create a new campaign."
      };
    }
    resolvedAppName = targetDraft.app_name;
    resolvedPackage = targetDraft.app_package;
    if (targetDraft.application_id) {
      targetApp = await env.DB.prepare("SELECT * FROM applications WHERE id = ? AND user_id = ? LIMIT 1")
        .bind(targetDraft.application_id, user.id)
        .first();
    }
    if (!targetApp && resolvedPackage) {
      targetApp = await env.DB.prepare("SELECT * FROM applications WHERE user_id = ? AND package_id = ? LIMIT 1")
        .bind(user.id, resolvedPackage)
        .first();
    }
  } else if (existingAppId) {
    targetApp = await env.DB.prepare("SELECT * FROM applications WHERE id = ? AND user_id = ? LIMIT 1")
      .bind(existingAppId, user.id)
      .first();
    if (!targetApp) {
      return { ok: false, status: 404, code: "APPLICATION_NOT_FOUND", message: "Selected application was not found for your account." };
    }
    resolvedAppName = rawAppName || targetApp.display_name;
    resolvedPackage = targetApp.package_id;
  } else {
    const fieldErrors = {};
    if (!resolvedAppName || resolvedAppName.length < 2 || resolvedAppName.length > 100) {
      fieldErrors.app_name = "Enter an app display name (2 to 100 characters).";
    }
    if (!resolvedPackage || resolvedPackage.length > 160 || !ANDROID_PACKAGE_RE.test(resolvedPackage)) {
      fieldErrors.app_package = "Enter a valid Android package ID (for example: com.example.myapp).";
    }
    if (Object.keys(fieldErrors).length > 0) {
      return {
        ok: false,
        status: 422,
        code: "INVALID_APP_METADATA",
        field_errors: fieldErrors,
        message: "Please provide a valid app name and Android package ID."
      };
    }
    // Check if owner already has an application with this package_id
    targetApp = await env.DB.prepare("SELECT * FROM applications WHERE user_id = ? AND package_id = ? LIMIT 1")
      .bind(user.id, resolvedPackage)
      .first();
  }

  // 4. Capacity Revalidation at Bind Time (CAP-003):
  //    If prior reservation expired/released and strict mode supply dropped, bind succeeds safely in 'blocked_capacity'
  //    wait state rather than silently starting service without real humans!
  let targetCountries = [];
  if (typeof targetDraft?.target_countries_json === "string" && targetDraft.target_countries_json.trim()) {
    try {
      const parsedCountries = JSON.parse(targetDraft.target_countries_json);
      if (Array.isArray(parsedCountries)) targetCountries = parsedCountries;
    } catch {
      targetCountries = [];
    }
  }
  const [capResRow, salesMode, availability, defaultGroupRow] = await Promise.all([
    env.DB.prepare("SELECT * FROM capacity_reservations WHERE order_id = ? LIMIT 1").bind(ent.order_id).first(),
    getSalesRecruitmentMode(env),
    getPlanAvailability(env, { target_countries: targetCountries, excludeOrderId: ent.order_id, nowMs }),
    env.DB.prepare("SELECT value FROM system_settings WHERE key = 'default_google_group' LIMIT 1")
      .first()
      .catch(() => null)
  ]);
  const defaultGoogleGroup =
    typeof defaultGroupRow?.value === "string" && defaultGroupRow.value.trim()
      ? defaultGroupRow.value.trim()
      : "gootester-community@googlegroups.com";
  const holdExpiredOrReleased =
    capResRow && (capResRow.status === "expired" || capResRow.status === "released")
      ? true
      : capResRow && capResRow.status === "held" && parseUtcMs(capResRow.expires_at) <= nowMs;
  const capacityShortfallOnBind =
    salesMode === "strict_pre_enrolled" &&
    (holdExpiredOrReleased || !capResRow || capResRow.status === "blocked_shortfall") &&
    (availability?.roster_summary?.available_humans ?? 0) < Number(ent.target_testers);
  const bindDeliveryState = capacityShortfallOnBind ? "blocked_capacity" : "draft";

  // 5. D1-Safe Atomic Entitlement Claim Fence (BIND-005, BIND-013)
  const expectedRevision = input.revision !== undefined ? Number(input.revision) : Number(ent.revision);
  if (!Number.isInteger(expectedRevision) || expectedRevision < 1) {
    return { ok: false, status: 422, code: "INVALID_REVISION", message: "Valid entitlement revision is required." };
  }

  const ts = nowIso(nowMs);
  const claimRes = await env.DB.prepare(
    `UPDATE service_entitlements
     SET state = 'bound', revision = revision + 1, updated_at = ?
     WHERE id = ? AND user_id = ? AND state = 'available' AND hold_state = 'none' AND revision = ?
       AND (valid_until IS NULL OR valid_until > ?)`
  )
    .bind(ts, ent.id, user.id, expectedRevision, ts)
    .run();

  const claimedChanges = Number(claimRes?.meta?.changes ?? claimRes?.changes ?? 0);
  if (claimedChanges !== 1) {
    // Re-check persisted idempotency receipt in case an identical concurrent bind just committed
    if (cleanIdem) {
      const concurrentReceipt = await env.DB.prepare(
        `SELECT * FROM idempotency_receipts
         WHERE actor_scope = ? AND operation = ? AND key = ?
           AND julianday(expires_at) > julianday('now')
         LIMIT 1`
      )
        .bind(user.id, idemOperation, cleanIdem)
        .first();
      if (concurrentReceipt) {
        if (concurrentReceipt.request_digest !== requestDigest) {
          return {
            ok: false,
            status: 409,
            code: "IDEMPOTENCY_CONFLICT",
            message: "Idempotency-Key was already used with a different app target."
          };
        }
        const cached = concurrentReceipt.response_json ? JSON.parse(concurrentReceipt.response_json) : {};
        return { ...cached, ok: true, status: 200, idempotent_replay: true };
      }
    }

    const latestEnt = await env.DB.prepare("SELECT * FROM service_entitlements WHERE id = ? LIMIT 1").bind(ent.id).first();
    const latestBind = await env.DB.prepare("SELECT * FROM entitlement_bindings WHERE entitlement_id = ? LIMIT 1").bind(ent.id).first();
    if (latestBind || latestEnt?.state === "bound") {
      return {
        ok: false,
        status: 409,
        code: "ALREADY_BOUND",
        campaign_id: latestBind?.campaign_id || null,
        message: "This purchased plan was already connected in another request."
      };
    }
    if (latestEnt && latestEnt.hold_state !== "none") {
      return {
        ok: false,
        status: 409,
        code: "ENTITLEMENT_HELD",
        hold_state: latestEnt.hold_state,
        message: "This plan was placed on hold (e.g., refund or dispute review) and cannot be connected."
      };
    }
    return {
      ok: false,
      status: 409,
      code: "REVISION_MISMATCH",
      current_revision: latestEnt?.revision ?? null,
      message: "Plan state changed concurrently. Refresh and try again."
    };
  }

  // 6. All-or-Nothing Atomic Binding Batch with Compensation on Failure (BIND-001, BIND-005, BIND-010, BIND-012)
  const applicationId = targetApp ? targetApp.id : `app_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
  const campaignId = targetDraft ? targetDraft.id : `camp_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
  const bindingId = `ebnd_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
  const legacyProjEntId = `ent_proj_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
  const isPromo = ent.source_type === "promo_100";
  const paymentStatusLabel = isPromo ? "waived_admin" : "paid";
  const legacySourceType = isPromo ? "admin_waiver" : "dodo_paid";
  const priceUsd = Math.round(Number(ent.amount_cents || 0) / 100);
  const setupRoute = `/app/campaigns/${encodeURIComponent(campaignId)}/setup`;

  const responsePayload = {
    ok: true,
    status: 201,
    idempotent_replay: false,
    binding: {
      id: bindingId,
      entitlement_id: ent.id,
      order_id: ent.order_id,
      campaign_id: campaignId,
      application_id: applicationId,
      bound_at: ts
    },
    campaign_id: campaignId,
    application_id: applicationId,
    app_name: resolvedAppName,
    app_package: resolvedPackage,
    plan_snapshot_id: ent.plan_snapshot_id || null,
    delivery_state: bindDeliveryState,
    capacity_shortfall: capacityShortfallOnBind,
    setup_route: setupRoute
  };

  const batchStmts = [];
  if (!targetApp) {
    batchStmts.push(
      env.DB.prepare(
        `INSERT INTO applications (id, user_id, package_id, display_name, allowed_countries_json, all_countries_required, state, created_at, updated_at)
         VALUES (?, ?, ?, ?, '[]', 0, 'active', ?, ?)`
      ).bind(applicationId, user.id, resolvedPackage, resolvedAppName, ts, ts)
    );
  }

  if (targetDraft) {
    batchStmts.push(
      env.DB.prepare(
        `UPDATE campaigns
         SET application_id = COALESCE(application_id, ?),
             google_group = COALESCE(NULLIF(TRIM(google_group), ''), ?),
             plan_tier = ?,
             price_usd = ?,
             payment_status = ?,
             paid_order_id = ?,
             plan_snapshot_id = ?,
             terms_version = ?,
             target_days = ?,
             buffer_days = ?,
             setup_state = COALESCE(setup_state, 'missing'),
             delivery_state = ?,
             status = 'awaiting_setup',
             onboarding_step = CASE WHEN onboarding_step < 3 THEN 3 ELSE onboarding_step END,
             revision = revision + 1,
             updated_at = ?
         WHERE id = ? AND user_id = ?`
      ).bind(
        applicationId,
        defaultGoogleGroup,
        ent.plan_tier,
        priceUsd,
        paymentStatusLabel,
        ent.order_id,
        ent.plan_snapshot_id || null,
        ent.terms_version,
        Number(ent.service_days),
        Number(ent.buffer_days),
        bindDeliveryState,
        ts,
        campaignId,
        user.id
      )
    );
  } else {
    // BIND-012: Zero service clock start, zero assigned testers, zero QA jobs on bind!
    batchStmts.push(
      env.DB.prepare(
        `INSERT INTO campaigns (
           id, user_id, application_id, app_package, app_name, version_name, version_code,
           source_origin, plan_tier, price_usd, payment_status, paid_order_id, google_group,
           plan_snapshot_id, terms_version, setup_state, delivery_state,
           onboarding_step, status, current_day, target_days, buffer_days,
           testers_assigned, testers_opted_in, provenance, created_at, updated_at
         ) VALUES (
           ?, ?, ?, ?, ?, ?, ?,
           'purchase_first_v1', ?, ?, ?, ?, ?,
           ?, ?, 'missing', ?,
           3, 'awaiting_setup', 0, ?, ?,
           0, 0, 'v12_verified', ?, ?
         )`
      ).bind(
        campaignId,
        user.id,
        applicationId,
        resolvedPackage,
        resolvedAppName,
        versionName,
        versionCode,
        ent.plan_tier,
        priceUsd,
        paymentStatusLabel,
        ent.order_id,
        defaultGoogleGroup,
        ent.plan_snapshot_id || null,
        ent.terms_version,
        bindDeliveryState,
        Number(ent.service_days),
        Number(ent.buffer_days),
        ts,
        ts
      )
    );
  }

  // Immutable 1-to-1 binding row
  batchStmts.push(
    env.DB.prepare(
      `INSERT INTO entitlement_bindings (
         id, entitlement_id, order_id, campaign_id, application_id, user_id, plan_snapshot_id, idempotency_key, bound_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      bindingId,
      ent.id,
      ent.order_id,
      campaignId,
      applicationId,
      user.id,
      ent.plan_snapshot_id || null,
      cleanIdem ? `${user.id}:${cleanIdem}` : null,
      ts
    )
  );

  // Non-spendable legacy campaign_entitlements projection for setup/QA/report compatibility (NEVER payment_fulfillments!)
  batchStmts.push(
    env.DB.prepare(
      `INSERT INTO campaign_entitlements (
         id, campaign_id, user_id, source_type, order_id, plan_tier,
         testers_target, duration_days, buffer_days, terms_version, plan_snapshot_id,
         status, reason, granted_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
    ).bind(
      legacyProjEntId,
      campaignId,
      user.id,
      legacySourceType,
      ent.order_id,
      ent.plan_tier,
      Number(ent.target_testers),
      Number(ent.service_days),
      Number(ent.buffer_days),
      ent.terms_version,
      ent.plan_snapshot_id || null,
      `Projected from service_entitlement:${ent.id}`,
      isPromo ? "promo_100" : "commerce_v122_bind"
    )
  );

  // Link canonical order & capacity reservation to bound campaign
  batchStmts.push(
    env.DB.prepare(
      `UPDATE payment_orders
       SET campaign_id = COALESCE(campaign_id, ?), order_revision = order_revision + 1
       WHERE id = ?`
    ).bind(campaignId, ent.order_id)
  );

  batchStmts.push(
    env.DB.prepare(
      `UPDATE capacity_reservations
       SET campaign_id = COALESCE(campaign_id, ?),
           status = CASE
             WHEN ? = 1 AND status != 'committed' THEN 'blocked_shortfall'
             WHEN ? = 0 AND status IN ('expired', 'held', 'released') THEN 'committed'
             ELSE status
           END,
           committed_at = CASE
             WHEN ? = 0 AND status IN ('expired', 'held', 'released') THEN COALESCE(committed_at, ?)
             ELSE committed_at
           END,
           updated_at = ?
       WHERE order_id = ?`
    ).bind(
      campaignId,
      capacityShortfallOnBind ? 1 : 0,
      capacityShortfallOnBind ? 1 : 0,
      capacityShortfallOnBind ? 1 : 0,
      ts,
      ts,
      ent.order_id
    )
  );

  if (cleanIdem) {
    batchStmts.push(
      env.DB.prepare(
        `INSERT INTO idempotency_receipts (
           id, actor_scope, operation, key, request_digest, status_code, result_ref, response_json, expires_at, created_at
         ) VALUES (?, ?, ?, ?, ?, 201, ?, ?, datetime('now', '+7 days'), ?)`
      ).bind(
        `idr_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`,
        user.id,
        idemOperation,
        cleanIdem,
        requestDigest,
        bindingId,
        JSON.stringify(responsePayload),
        ts
      )
    );
  }

  try {
    await env.DB.batch(batchStmts);
  } catch (err) {
    // BIND-010: Compensate entitlement claim back to 'available' so mid-bind failures are 100% atomic & retry-safe!
    await env.DB.prepare(
      `UPDATE service_entitlements
       SET state = 'available', revision = revision + 1, updated_at = datetime('now')
       WHERE id = ? AND state = 'bound'
         AND NOT EXISTS (SELECT 1 FROM entitlement_bindings WHERE entitlement_id = ?)`
    )
      .bind(ent.id, ent.id)
      .run()
      .catch(() => {});

    const errMsg = String(err?.message || err);
    if (errMsg.includes("UNIQUE") || errMsg.includes("CONSTRAINT")) {
      return {
        ok: false,
        status: 409,
        code: "BIND_CONFLICT",
        message: "Binding conflicted with an existing app or plan claim. Refresh and retry."
      };
    }
    throw err;
  }

  await env.DB.prepare(
    `UPDATE dodo_subscriptions
     SET campaign_id = ?, updated_at = datetime('now')
     WHERE entitlement_id = ? AND (campaign_id IS NULL OR campaign_id = '')`
  )
    .bind(campaignId, ent.id)
    .run()
    .catch(() => {});

  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "user",
    eventType: "commerce.entitlement_bound",
    targetId: ent.id,
    ipAddress: clientIp,
    requestId: reqId,
    metadata: {
      binding_id: bindingId,
      order_id: ent.order_id,
      campaign_id: campaignId,
      application_id: applicationId,
      reused_draft: Boolean(targetDraft),
      delivery_state: bindDeliveryState
    },
    outcome: "success"
  });

  return responsePayload;
}

// ============================================================================
// API11 & API12: Unbound 100% Promo Preview & Atomic Redeem (Shared Global Quota)
// ============================================================================

function parseAllowedTiers(raw) {
  if (typeof raw !== "string" || !raw.trim()) return [...VALID_TIERS];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed
        .map((t) => String(t || "").trim().toLowerCase())
        .filter((t) => VALID_TIER_SET.has(t));
    }
  } catch {
    return [];
  }
  return [];
}

function evaluatePromoRow(promo, tierKey, nowMs) {
  if (!promo) {
    return { ok: false, status: 404, code: "PROMO_NOT_FOUND", message: "Promo code not found." };
  }
  if (promo.status === "paused") {
    return { ok: false, status: 409, code: "PROMO_PAUSED", message: "This promo code is currently paused." };
  }
  if (promo.status === "revoked") {
    return { ok: false, status: 409, code: "PROMO_REVOKED", message: "This promo code has been revoked." };
  }
  if (promo.status === "exhausted" || Number(promo.redeemed_count || 0) >= Number(promo.max_redemptions || 0)) {
    return {
      ok: false,
      status: 409,
      code: "PROMO_EXHAUSTED",
      message: "This promo code has run out. Please come back for the next batch."
    };
  }
  if (promo.status !== "active") {
    return { ok: false, status: 409, code: "PROMO_UNAVAILABLE", message: "This promo code is not active." };
  }
  if (promo.expires_at) {
    const expMs = parseUtcMs(promo.expires_at);
    if (Number.isFinite(expMs) && expMs <= nowMs) {
      return { ok: false, status: 410, code: "PROMO_EXPIRED", message: "This promo code has expired." };
    }
  }
  const allowedTiers = parseAllowedTiers(promo.allowed_tiers_json);
  if (!allowedTiers.includes(tierKey)) {
    return {
      ok: false,
      status: 422,
      code: "PROMO_TIER_NOT_ALLOWED",
      message: `This promo code does not apply to the '${tierKey}' plan tier.`
    };
  }
  return { ok: true };
}

async function compensatePromoQuota(env, promoId) {
  await env.DB.prepare(
    `UPDATE promo_codes
     SET redeemed_count = CASE WHEN redeemed_count > 0 THEN redeemed_count - 1 ELSE 0 END,
         status = CASE WHEN status = 'exhausted' AND (CASE WHEN redeemed_count > 0 THEN redeemed_count - 1 ELSE 0 END) < max_redemptions THEN 'active' ELSE status END,
         updated_at = datetime('now')
     WHERE id = ?`
  )
    .bind(promoId)
    .run()
    .catch(() => {});
}

export async function previewUnboundPromoV122(env, user, input = {}, { nowMs = Date.now() } = {}) {
  const verifiedCheck = requireVerifiedCustomer(user);
  if (!verifiedCheck.ok) return verifiedCheck;

  const intentId = typeof input.intent_id === "string" ? input.intent_id.trim() : "";
  if (!intentId) {
    return { ok: false, status: 400, code: "INTENT_ID_REQUIRED", message: "intent_id is required." };
  }

  const normalizedCode = normalizePromoCode(input.code ?? input.promo_code);
  if (!normalizedCode) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_PROMO_CODE",
      message: "Enter a valid promo code (letters, numbers, hyphens, or underscores)."
    };
  }

  const intent = await env.DB.prepare("SELECT * FROM purchase_intents WHERE id = ? AND user_id = ? LIMIT 1")
    .bind(intentId, user.id)
    .first();
  if (!intent) {
    return { ok: false, status: 404, code: "INTENT_NOT_FOUND", message: "Purchase intent not found." };
  }

  const countryNorm = normalizeCountryList(input.target_countries ?? input.countries ?? []);
  if (!countryNorm.ok) {
    return {
      ok: false,
      status: 422,
      code: countryNorm.code,
      message: countryNorm.error
    };
  }
  const targetCountries = countryNorm.countries;

  const [gov, availability, backlog] = await Promise.all([
    getCommerceGovernance(env),
    getPlanAvailability(env, { target_countries: targetCountries, nowMs }),
    getOperationalBacklogMetrics(env)
  ]);
  const gate = checkNewPurchaseSalesAllowed(gov, backlog, availability, intent.plan_tier);
  if (!gate.ok) return gate;

  const codeHash = await sha256Hex(normalizedCode);
  const promo = await env.DB.prepare("SELECT * FROM promo_codes WHERE code_hash = ? LIMIT 1").bind(codeHash).first();
  const elig = evaluatePromoRow(promo, intent.plan_tier, nowMs);
  if (!elig.ok) return elig;

  const originalAmountCents = Number(intent.amount_cents);
  const discountPct = Number(promo.discount_pct);
  const discountCents =
    discountPct === 100
      ? originalAmountCents
      : Math.min(originalAmountCents, Math.round((originalAmountCents * discountPct) / 100));
  const finalAmountCents = Math.max(0, originalAmountCents - discountCents);

  return {
    ok: true,
    status: 200,
    valid: true,
    intent_id: intent.id,
    promo_code_id: promo.id,
    code_hint: promo.code_hint,
    plan_tier: intent.plan_tier,
    currency: intent.currency,
    original_amount_cents: originalAmountCents,
    discount_pct: discountPct,
    discount_cents: discountCents,
    final_amount_cents: finalAmountCents,
    grants_instant_entitlement: discountPct === 100 && finalAmountCents === 0,
    terms_version: gov.terms_version,
    remaining_redemptions: Math.max(0, Number(promo.max_redemptions) - Number(promo.redeemed_count)),
    expires_at: promo.expires_at || null
  };
}

export async function redeemUnboundPromoV122(
  env,
  user,
  input = {},
  { idempotencyKey = "", clientIp = "0.0.0.0", requestId = null, nowMs = Date.now() } = {}
) {
  const reqId = requestId || generateRequestId();
  const ts = nowIso(nowMs);
  const verifiedCheck = requireVerifiedCustomer(user);
  if (!verifiedCheck.ok) return verifiedCheck;

  const overrideErr = rejectForbiddenOverrides(input, FORBIDDEN_CHECKOUT_OVERRIDE_FIELDS, "INVALID_CHECKOUT_OVERRIDE");
  if (overrideErr) return overrideErr;

  const intentId = typeof input.intent_id === "string" ? input.intent_id.trim() : "";
  if (!intentId) {
    return { ok: false, status: 400, code: "INTENT_ID_REQUIRED", message: "intent_id is required." };
  }
  const normalizedCode = normalizePromoCode(input.code ?? input.promo_code);
  if (!normalizedCode) {
    return { ok: false, status: 400, code: "INVALID_PROMO_CODE", message: "Enter a valid promo code." };
  }
  if (input.accepted_terms !== true) {
    return { ok: false, status: 422, code: "TERMS_ACCEPTANCE_REQUIRED", message: "Please confirm service terms before redeeming." };
  }

  const intent = await env.DB.prepare("SELECT * FROM purchase_intents WHERE id = ? AND user_id = ? LIMIT 1")
    .bind(intentId, user.id)
    .first();
  if (!intent) {
    return { ok: false, status: 404, code: "INTENT_NOT_FOUND", message: "Purchase intent not found." };
  }

  const codeHash = await sha256Hex(normalizedCode);
  const promo = await env.DB.prepare("SELECT * FROM promo_codes WHERE code_hash = ? LIMIT 1").bind(codeHash).first();

  const rawIdem =
    (typeof idempotencyKey === "string" && idempotencyKey.trim()) ||
    (typeof input.idempotency_key === "string" && input.idempotency_key.trim()) ||
    "";
  const explicitIdemKey = rawIdem.length >= 4 ? rawIdem.slice(0, 128) : null;
  const scopedIdemKey = explicitIdemKey ? `${user.id}:${explicitIdemKey}` : null;

  // 1. Idempotent replay check on order_promo_claims (PROMO-005)
  if (scopedIdemKey) {
    const existingClaim = await env.DB.prepare("SELECT * FROM order_promo_claims WHERE idempotency_key = ? LIMIT 1")
      .bind(scopedIdemKey)
      .first();
    if (existingClaim) {
      if (existingClaim.user_id === user.id && existingClaim.purchase_intent_id === intent.id && (!promo || existingClaim.promo_code_id === promo.id)) {
        const [ord, ent] = await Promise.all([
          env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? LIMIT 1").bind(existingClaim.order_id).first(),
          env.DB.prepare("SELECT * FROM service_entitlements WHERE order_id = ? LIMIT 1").bind(existingClaim.order_id).first()
        ]);
        return {
          ok: true,
          status: 200,
          idempotent_replay: true,
          order_id: existingClaim.order_id,
          entitlement_id: ent?.id || null,
          code_hint: promo?.code_hint || null,
          order: ord ? buildOrderSummaryDto(ord, { entitlement: ent }) : null,
          entitlement: ent ? buildEntitlementSummaryDto(ent) : null,
          next_url: ent ? `/app/entitlements/${encodeURIComponent(ent.id)}/connect` : "/app/plans/owned"
        };
      }
      return { ok: false, status: 409, code: "IDEMPOTENCY_CONFLICT", message: "Idempotency-Key was already used for another redemption." };
    }
  }

  // Also check if this exact intent already redeemed the same promo
  const existingIntentClaim = await env.DB.prepare("SELECT * FROM order_promo_claims WHERE purchase_intent_id = ? LIMIT 1")
    .bind(intent.id)
    .first();
  if (existingIntentClaim) {
    if (promo && existingIntentClaim.promo_code_id === promo.id && existingIntentClaim.user_id === user.id) {
      const [ord, ent] = await Promise.all([
        env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? LIMIT 1").bind(existingIntentClaim.order_id).first(),
        env.DB.prepare("SELECT * FROM service_entitlements WHERE order_id = ? LIMIT 1").bind(existingIntentClaim.order_id).first()
      ]);
      return {
        ok: true,
        status: 200,
        idempotent_replay: true,
        order_id: existingIntentClaim.order_id,
        entitlement_id: ent?.id || null,
        code_hint: promo.code_hint,
        order: ord ? buildOrderSummaryDto(ord, { entitlement: ent }) : null,
        entitlement: ent ? buildEntitlementSummaryDto(ent) : null,
        next_url: ent ? `/app/entitlements/${encodeURIComponent(ent.id)}/connect` : "/app/plans/owned"
      };
    }
    return { ok: false, status: 409, code: "INTENT_ALREADY_CONSUMED", message: "This purchase intent was already redeemed." };
  }

  // 2. Governance, Terms, Quote & Promo Eligibility Checks
  const countryNorm = normalizeCountryList(input.target_countries ?? input.countries ?? []);
  if (!countryNorm.ok) {
    return {
      ok: false,
      status: 422,
      code: countryNorm.code,
      message: countryNorm.error
    };
  }
  const targetCountries = countryNorm.countries;

  const [gov, availability, backlog] = await Promise.all([
    getCommerceGovernance(env),
    getPlanAvailability(env, { target_countries: targetCountries, nowMs }),
    getOperationalBacklogMetrics(env)
  ]);

  const submittedTerms = typeof input.terms_version === "string" ? input.terms_version.trim() : gov.terms_version;
  if (submittedTerms !== gov.terms_version || intent.terms_version !== gov.terms_version) {
    return {
      ok: false,
      status: 409,
      code: "TERMS_VERSION_MISMATCH",
      current_terms_version: gov.terms_version,
      message: "Service terms changed. Refresh and reconfirm before redeeming."
    };
  }
  if (parseUtcMs(intent.expires_at) <= nowMs) {
    return { ok: false, status: 409, code: "QUOTE_EXPIRED", message: "Purchase intent expired. Please select a plan again." };
  }

  const gate = checkNewPurchaseSalesAllowed(gov, backlog, availability, intent.plan_tier);
  if (!gate.ok) return gate;

  const elig = evaluatePromoRow(promo, intent.plan_tier, nowMs);
  if (!elig.ok) return elig;
  if (Number(promo.discount_pct) !== 100) {
    return {
      ok: false,
      status: 422,
      code: "PROMO_PARTIAL_DISCOUNT_NOT_SUPPORTED",
      message: "Only 100% promo codes can redeem directly without hosted card checkout."
    };
  }

  const expectedRevision = input.revision !== undefined ? Number(input.revision) : Number(intent.revision);
  // 3. Atomic Intent Claim (prevents checkout vs promo race on same intent PROMO-006!)
  const intentClaimRes = await env.DB.prepare(
    `UPDATE purchase_intents
     SET status = 'consuming', revision = revision + 1, updated_at = ?
     WHERE id = ? AND user_id = ? AND status = 'open' AND revision = ? AND expires_at > ?`
  )
    .bind(ts, intent.id, user.id, expectedRevision, ts)
    .run();

  if (Number(intentClaimRes?.meta?.changes ?? intentClaimRes?.changes ?? 0) !== 1) {
    return {
      ok: false,
      status: 409,
      code: "INTENT_ALREADY_CONSUMED",
      message: "This purchase intent was already consumed by another checkout or promo attempt."
    };
  }

  // 4. Atomic Global Promo Quota Claim (shared with legacy promo_redemptions PROMO-004!)
  const promoClaimRes = await env.DB.prepare(
    `UPDATE promo_codes
     SET redeemed_count = redeemed_count + 1,
         status = CASE WHEN redeemed_count + 1 >= max_redemptions THEN 'exhausted' ELSE status END,
         updated_at = datetime('now')
     WHERE id = ?
       AND status = 'active'
       AND redeemed_count < max_redemptions
       AND (expires_at IS NULL OR julianday(expires_at) > julianday(?))`
  )
    .bind(promo.id, ts)
    .run();

  if (Number(promoClaimRes?.meta?.changes ?? promoClaimRes?.changes ?? 0) !== 1) {
    // Compensate intent back to open!
    await env.DB.prepare(
      `UPDATE purchase_intents SET status = 'open', updated_at = datetime('now')
       WHERE id = ? AND status = 'consuming' AND order_id IS NULL`
    )
      .bind(intent.id)
      .run()
      .catch(() => {});
    const latestPromo = await env.DB.prepare("SELECT * FROM promo_codes WHERE id = ? LIMIT 1").bind(promo.id).first();
    const recheck = evaluatePromoRow(latestPromo, intent.plan_tier, nowMs);
    if (!recheck.ok) return recheck;
    return {
      ok: false,
      status: 409,
      code: "PROMO_EXHAUSTED",
      message: "This promo code has run out. Please come back for the next batch."
    };
  }

  // 5. Commit $0 Order, Global Settlement Receipt (source=promo_100), Unbound Entitlement & Promo Claim
  //    ZERO Dodo calls, ZERO payment_fulfillments rows (preserves cash revenue integrity!)
  const orderId = `ord_pfp_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
  const claimId = `opc_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
  const receiptId = `osr_p_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
  const entitlementId = `sent_p_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
  const storedIdemKey = scopedIdemKey || `${user.id}:auto_${claimId}`;
  const originalAmountCents = Number(intent.amount_cents);
  const requestHash = await sha256Hex(
    JSON.stringify({ flow: "purchase_first_v1_promo", user_id: user.id, intent_id: intent.id, promo_code_id: promo.id })
  );
  const ledgerReason = `Unbound 100% promo ${promo.code_hint} (${originalAmountCents} USD cents discounted) for order ${orderId}`;

  try {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO payment_orders (
           id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, currency, quantity,
           credits_granted, provider, environment, dodo_product_id, status, lifecycle_state, paid_at,
           plan_snapshot_id, terms_version, target_testers_snapshot, service_days_snapshot, buffer_days_snapshot,
           request_key, request_hash, fulfillment_state, promo_code_id, discount_cents,
           order_flow, purchase_intent_id, refund_hold_state, order_revision
         ) VALUES (
           ?, ?, ?, NULL, ?, 0, 0, ?, 1,
           1, 'promo_100', ?, NULL, 'paid', 'paid', ?,
           ?, ?, ?, ?, ?,
           ?, ?, 'fulfilled', ?, ?,
           'purchase_first_v1', ?, 'none', 1
         )`
      ).bind(
        orderId,
        user.id,
        user.email,
        intent.plan_tier,
        intent.currency,
        gov.environment,
        ts,
        intent.plan_snapshot_id,
        intent.terms_version,
        Number(intent.target_testers),
        Number(intent.service_days),
        Number(intent.buffer_days),
        explicitIdemKey,
        requestHash,
        promo.id,
        originalAmountCents,
        intent.id
      ),
      env.DB.prepare(
        `INSERT INTO order_promo_claims (
           id, promo_code_id, user_id, purchase_intent_id, order_id, plan_tier,
           original_amount_cents, discount_pct, discount_cents, final_amount_cents, idempotency_key, redeemed_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 100, ?, 0, ?, ?)`
      ).bind(
        claimId,
        promo.id,
        user.id,
        intent.id,
        orderId,
        intent.plan_tier,
        originalAmountCents,
        originalAmountCents,
        storedIdemKey,
        ts
      ),
      env.DB.prepare(
        `INSERT INTO order_settlement_receipts (
           id, order_id, user_id, order_flow, source_type, provider, environment,
           provider_payment_id, amount_cents, currency, settled_at
         ) VALUES (?, ?, ?, 'purchase_first_v1', 'promo_100', 'promo_100', ?, NULL, 0, ?, ?)`
      ).bind(receiptId, orderId, user.id, gov.environment, intent.currency, ts),
      env.DB.prepare(
        `INSERT INTO service_entitlements (
           id, order_id, settlement_receipt_id, user_id, source_type, plan_snapshot_id,
           plan_tier, amount_cents, currency, target_testers, service_days, buffer_days,
           terms_version, state, hold_state, revision, granted_at, updated_at
         ) VALUES (?, ?, ?, ?, 'promo_100', ?, ?, 0, ?, ?, ?, ?, ?, 'available', 'none', 1, ?, ?)`
      ).bind(
        entitlementId,
        orderId,
        receiptId,
        user.id,
        intent.plan_snapshot_id,
        intent.plan_tier,
        intent.currency,
        Number(intent.target_testers),
        Number(intent.service_days),
        Number(intent.buffer_days),
        intent.terms_version,
        ts,
        ts
      ),
      env.DB.prepare(
        `INSERT INTO credit_ledger (user_id, campaign_id, order_id, plan_tier, delta, balance_after, reason)
         VALUES (
           ?, NULL, ?, ?, 1,
           COALESCE((SELECT SUM(delta) FROM credit_ledger WHERE user_id = ?), 0) + 1,
           ?
         )`
      ).bind(user.id, orderId, intent.plan_tier, user.id, ledgerReason),
      env.DB.prepare(
        `UPDATE purchase_intents SET status = 'consumed', order_id = ?, updated_at = ? WHERE id = ?`
      ).bind(orderId, ts, intent.id)
    ]);
  } catch (err) {
    await compensatePromoQuota(env, promo.id);
    await env.DB.prepare(
      `UPDATE purchase_intents SET status = 'open', updated_at = datetime('now')
       WHERE id = ? AND status = 'consuming' AND order_id IS NULL`
    )
      .bind(intent.id)
      .run()
      .catch(() => {});

    const errMsg = String(err?.message || err);
    if (errMsg.includes("UNIQUE") || errMsg.includes("CONSTRAINT")) {
      if (scopedIdemKey) {
        const racedClaim = await env.DB.prepare("SELECT * FROM order_promo_claims WHERE idempotency_key = ? LIMIT 1")
          .bind(scopedIdemKey)
          .first();
        if (racedClaim) {
          if (
            racedClaim.user_id === user.id &&
            racedClaim.purchase_intent_id === intent.id &&
            racedClaim.promo_code_id === promo.id
          ) {
            const [ord, ent] = await Promise.all([
              env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? LIMIT 1").bind(racedClaim.order_id).first(),
              env.DB.prepare("SELECT * FROM service_entitlements WHERE order_id = ? LIMIT 1").bind(racedClaim.order_id).first()
            ]);
            return {
              ok: true,
              status: 200,
              idempotent_replay: true,
              order_id: racedClaim.order_id,
              entitlement_id: ent?.id || null,
              code_hint: promo.code_hint,
              order: ord ? buildOrderSummaryDto(ord, { entitlement: ent }) : null,
              entitlement: ent ? buildEntitlementSummaryDto(ent) : null,
              next_url: ent ? `/app/entitlements/${encodeURIComponent(ent.id)}/connect` : "/app/plans/owned"
            };
          }
          return {
            ok: false,
            status: 409,
            code: "IDEMPOTENCY_CONFLICT",
            message: "Idempotency-Key was already used for another redemption."
          };
        }
      }
      if (explicitIdemKey) {
        const racedOrder = await env.DB.prepare(
          "SELECT * FROM payment_orders WHERE user_id = ? AND request_key = ? LIMIT 1"
        )
          .bind(user.id, explicitIdemKey)
          .first();
        if (racedOrder) {
          if (racedOrder.request_hash === requestHash) {
            const ent = await env.DB.prepare("SELECT * FROM service_entitlements WHERE order_id = ? LIMIT 1")
              .bind(racedOrder.id)
              .first();
            return {
              ok: true,
              status: 200,
              idempotent_replay: true,
              order_id: racedOrder.id,
              entitlement_id: ent?.id || null,
              code_hint: promo.code_hint,
              order: buildOrderSummaryDto(racedOrder, { entitlement: ent }),
              entitlement: ent ? buildEntitlementSummaryDto(ent) : null,
              next_url: ent ? `/app/entitlements/${encodeURIComponent(ent.id)}/connect` : "/app/plans/owned"
            };
          }
          return {
            ok: false,
            status: 409,
            code: "IDEMPOTENCY_CONFLICT",
            order_id: racedOrder.id,
            message: "Idempotency-Key was already used for a different checkout or order."
          };
        }
      }
      return {
        ok: false,
        status: 409,
        code: "IDEMPOTENCY_CONFLICT",
        message: "Concurrent promo redemption conflict. Please refresh and check your orders."
      };
    }
    throw err;
  }

  await commitOrBlockCapacityOnPayment(
    env,
    { order_id: orderId, campaign_id: null, plan_tier: intent.plan_tier, nowMs },
    { actorId: user.id, requestId: reqId, nowMs }
  ).catch(() => {});

  // Never log raw promo code! Only masked hint + promo ID (PROMO-008)
  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "user",
    eventType: "commerce.promo_100_redeemed_unbound",
    targetId: orderId,
    ipAddress: clientIp,
    requestId: reqId,
    metadata: {
      promo_code_id: promo.id,
      code_hint: promo.code_hint,
      entitlement_id: entitlementId,
      plan_tier: intent.plan_tier,
      original_amount_cents: originalAmountCents,
      final_amount_cents: 0
    },
    outcome: "success"
  });

  const [ord, ent] = await Promise.all([
    env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? LIMIT 1").bind(orderId).first(),
    env.DB.prepare("SELECT * FROM service_entitlements WHERE id = ? LIMIT 1").bind(entitlementId).first()
  ]);

  return {
    ok: true,
    status: 201,
    idempotent_replay: false,
    order_id: orderId,
    entitlement_id: entitlementId,
    code_hint: promo.code_hint,
    order: buildOrderSummaryDto(ord, { entitlement: ent }),
    entitlement: buildEntitlementSummaryDto(ent),
    next_url: `/app/entitlements/${encodeURIComponent(entitlementId)}/connect`
  };
}

// ============================================================================
// API13: GET /api/app/overview (Calm Overview DTO: Real Counts, Prioritized Action, Recent Apps <= 5)
// ============================================================================

function assembleCustomerOverviewFromBatchResults(
  [
    campsRes,
    campEntRes,
    ordersRes,
    serviceEntRes,
    bindRes,
    setupRes,
    humanRes,
    decRes,
    windowsRes,
    assignmentsRes,
    optInEventsRes
  ],
  nowMs = Date.now(),
  optionalTailResults = []
) {
  const [walletRes, bundlesRes, qaSummaryRes, deviceLabRes] = Array.isArray(optionalTailResults)
    ? optionalTailResults
    : [];
  const qaSummaryByCamp = new Map();
  for (const q of qaSummaryRes?.results || []) {
    if (!q || !q.campaign_id) continue;
    qaSummaryByCamp.set(q.campaign_id, {
      verified_runs: Math.max(0, Number(q.verified_runs || 0)),
      measured_crashes: Math.max(0, Number(q.measured_crashes || 0)),
      measured_anrs: Math.max(0, Number(q.measured_anrs || 0)),
      last_qa_at: q.last_qa_at || null
    });
  }
  const campEntByCamp = new Map((campEntRes?.results || []).map((e) => [e.campaign_id, e]));
  const latestOrderByCamp = new Map();
  for (const o of ordersRes?.results || []) {
    if (o.campaign_id && !latestOrderByCamp.has(o.campaign_id)) latestOrderByCamp.set(o.campaign_id, o);
  }
  const setupByCamp = new Map((setupRes?.results || []).map((s) => [s.campaign_id, s]));
  const humanByCamp = new Map();
  for (const h of humanRes?.results || []) {
    if (!humanByCamp.has(h.campaign_id)) humanByCamp.set(h.campaign_id, []);
    humanByCamp.get(h.campaign_id).push(h);
  }
  const decByCamp = new Map();
  for (const d of decRes?.results || []) {
    if (!decByCamp.has(d.campaign_id)) decByCamp.set(d.campaign_id, d);
  }
  const winByCamp = new Map();
  for (const w of windowsRes?.results || []) {
    if (!winByCamp.has(w.campaign_id)) winByCamp.set(w.campaign_id, w);
  }
  const assignByCamp = new Map();
  for (const a of assignmentsRes?.results || []) {
    if (!assignByCamp.has(a.campaign_id)) assignByCamp.set(a.campaign_id, []);
    assignByCamp.get(a.campaign_id).push(a);
  }
  const eventsByCamp = new Map();
  const eventsByAssign = new Map();
  for (const ev of optInEventsRes?.results || []) {
    if (!eventsByCamp.has(ev.campaign_id)) eventsByCamp.set(ev.campaign_id, []);
    eventsByCamp.get(ev.campaign_id).push(ev);
    if (ev.assignment_id) {
      if (!eventsByAssign.has(ev.assignment_id)) eventsByAssign.set(ev.assignment_id, []);
      eventsByAssign.get(ev.assignment_id).push(ev);
    }
  }
  const entByOrder = new Map((serviceEntRes?.results || []).map((e) => [e.order_id, e]));
  const bindByOrder = new Map((bindRes?.results || []).map((b) => [b.order_id, b]));
  const bindByEnt = new Map((bindRes?.results || []).map((b) => [b.entitlement_id, b]));
  const campById = new Map((campsRes?.results || []).map((c) => [c.id, c]));

  const appSummaries = [];
  const activeAppKeys = new Set();
  let activeVerifiedHumanTesters = 0;
  let totalQaRuns = 0;
  let totalMeasuredCrashes = 0;

  for (const c of campsRes?.results || []) {
    const ce = campEntByCamp.get(c.id) || null;
    const lo = latestOrderByCamp.get(c.id) || null;
    const sr = setupByCamp.get(c.id) || null;
    const legacyHums = humanByCamp.get(c.id) || [];
    const dec = decByCamp.get(c.id) || null;
    const win = winByCamp.get(c.id) || null;
    const campAssignments = assignByCamp.get(c.id) || [];
    const campEvents = eventsByCamp.get(c.id) || [];

    // Unified Rev 2 + legacy human projection matching getCampaignDetailInternal + computeTesterContinuityIntervals (never fabricating verified evidence!)
    const targetAttempt =
      win?.attempt_no || (campAssignments.length > 0 ? Number(campAssignments[0].attempt_no) : 1);
    const rev2Projected = campAssignments
      .filter((a) => a.tester_provenance !== "legacy_unverified")
      .map((a) => {
        const aEvents = eventsByAssign.get(a.id) || [];
        const continuity = computeTesterContinuityIntervals(aEvents, nowMs);
        let status = "assigned";
        if (["withdrawn", "declined", "opted_out_reported", "ended"].includes(a.state)) {
          status = "dropped";
        } else if (
          Number(a.attempt_no) === targetAttempt &&
          (continuity.continuity_state === "verified_interval_observed" ||
            continuity.continuous_verified_days !== null)
        ) {
          status = "opted_in_verified";
        } else if (
          a.state === "opt_in_reported" ||
          a.state === "active_observed" ||
          continuity.current_interval_started_at
        ) {
          status = "opted_in_reported";
        }
        return {
          id: a.id,
          campaign_id: a.campaign_id,
          participant_ref: a.pseudonym_alias || a.tester_id,
          consent_recorded_at: a.consented_at || a.assigned_at,
          enrollment_status: status,
          provenance: status === "opted_in_verified" ? "play_console_export" : "human_attested",
          recorded_at: continuity.last_observed_at || a.updated_at || a.assigned_at
        };
      });
    const seenRefs = new Set(rev2Projected.map((h) => String(h.participant_ref || "")));
    const unifiedHums = [
      ...rev2Projected,
      ...legacyHums.filter((h) => !seenRefs.has(String(h.participant_ref || "")))
    ];

    const dim = deriveCampaignDimensions(c, {
      entitlement: ce,
      latestOrder: lo,
      setupReview: sr,
      humanEnrollments: unifiedHums,
      latestDecision: dec,
      serviceWindow: win,
      testerAssignments: campAssignments
    });

    const targetDays = Number(win?.service_days || ce?.duration_days || c.target_days || getTierMeta(c.plan_tier).duration_days);
    const bufferDays = Number(win?.buffer_days ?? ce?.buffer_days ?? c.buffer_days ?? 0);

    // Truthful observed_days matching getCampaignDetailInternal (never fabricating elapsed days without an active window or verified evidence)
    const distinctObservedDates = new Set();
    for (const ev of campEvents) {
      if (ev.event_type === "opt_in" || ev.event_type === "participation" || ev.event_type === "feedback") {
        const d = String(ev.observed_at || "").slice(0, 10);
        if (d) distinctObservedDates.add(d);
      }
    }
    const verifiedEnrollTimestamps = [];
    for (const h of unifiedHums) {
      if (h.provenance !== "legacy_unverified" && h.enrollment_status === "opted_in_verified") {
        const d = String(h.recorded_at || "").slice(0, 10);
        if (d) distinctObservedDates.add(d);
        const ms = Date.parse(String(h.recorded_at || ""));
        if (Number.isFinite(ms)) verifiedEnrollTimestamps.push(ms);
      }
    }

    const activeOrEndedWin =
      win && win.started_at && win.status !== "pending_start" && win.status !== "canceled"
        ? win
        : null;
    let observedDays = null;
    if (activeOrEndedWin) {
      let scElapsed = null;
      if (activeOrEndedWin.started_at && activeOrEndedWin.service_end_at) {
        const startMs = parseUtcMs(activeOrEndedWin.started_at);
        const endMs = parseUtcMs(activeOrEndedWin.service_end_at);
        if (Number.isFinite(startMs) && Number.isFinite(endMs)) {
          scElapsed = Math.max(0, (nowMs - startMs) / 86400_000);
        }
      }
      const elapsedFloor =
        scElapsed !== null && Number.isFinite(scElapsed)
          ? Math.min(targetDays, Math.max(1, Math.floor(scElapsed)))
          : null;
      observedDays =
        elapsedFloor !== null
          ? Math.min(targetDays, Math.max(elapsedFloor, distinctObservedDates.size))
          : distinctObservedDates.size > 0
            ? Math.min(targetDays, distinctObservedDates.size)
            : null;
    } else if (distinctObservedDates.size > 0) {
      let spanDays = distinctObservedDates.size;
      if (verifiedEnrollTimestamps.length >= 2) {
        const minMs = Math.min(...verifiedEnrollTimestamps);
        const maxMs = Math.max(...verifiedEnrollTimestamps);
        if (maxMs > minMs) {
          spanDays = Math.max(spanDays, Math.floor((maxMs - minMs) / 86400_000) + 1);
        }
      }
      observedDays = Math.min(targetDays, spanDays);
    }

    const serviceStartedAt =
      activeOrEndedWin?.started_at ||
      (sr?.admin_review_state === "accepted" && unifiedHums.length > 0
        ? unifiedHums[unifiedHums.length - 1]?.recorded_at || null
        : null);

    const nonLegacyHums = unifiedHums.filter((h) => h.provenance !== "legacy_unverified");
    const observedOptIns = nonLegacyHums.filter((h) => h.enrollment_status === "opted_in_verified").length;
    const activeParticipation = nonLegacyHums.filter(
      (h) => h.enrollment_status === "opted_in_verified" || h.enrollment_status === "opted_in_reported"
    ).length;

    const isActiveApp =
      ["setup_incomplete", "recruiting", "active_testing", "paused", "review_hold"].includes(dim.service_state) &&
      (dim.payment_state === "paid_verified" || dim.payment_state === "waived_admin");
    if (isActiveApp) {
      activeAppKeys.add(c.application_id || c.app_package || c.id);
      activeVerifiedHumanTesters += observedOptIns;
    }

    const qaSummary = qaSummaryByCamp.get(c.id) || {
      verified_runs: 0,
      measured_crashes: 0,
      measured_anrs: 0,
      last_qa_at: null
    };
    totalQaRuns += qaSummary.verified_runs;
    totalMeasuredCrashes += qaSummary.measured_crashes;

    appSummaries.push({
      id: c.application_id || c.id,
      campaign_id: c.id,
      name: c.app_name || c.app_package,
      package_id: c.app_package,
      plan_snapshot: {
        tier: dim.tier,
        name: PRICING_PLANS_V12[dim.tier]?.name || dim.tier,
        service_days: targetDays,
        buffer_days: bufferDays,
        target_testers: Number(ce?.testers_target || getTierMeta(c.plan_tier).testers_target)
      },
      service_state: dim.service_state,
      payment_state: dim.payment_state,
      setup_state: dim.setup_state,
      delivery_state: c.delivery_state || "draft",
      observed_days: observedDays,
      observed_opt_ins: observedOptIns,
      assigned_testers: nonLegacyHums.length,
      active_participation_count: activeParticipation,
      service_clock: serviceStartedAt
        ? {
            elapsed_days: observedDays,
            target_days: targetDays,
            started_at: serviceStartedAt,
            service_end_at: activeOrEndedWin?.service_end_at || null,
            buffer_end_at: activeOrEndedWin?.buffer_end_at || null
          }
        : null,
      google_outcome: dec ? { state: dec.decision_state, consecutive_days: dec.google_reported_consecutive_days ?? null } : null,
      next_action: dim.next_action,
      qa_summary: qaSummary,
      updated_at: c.updated_at || c.created_at
    });
  }

  const availableEntitlements = (serviceEntRes.results || [])
    .map((e) => buildEntitlementSummaryDto(e, bindByEnt.get(e.id) || null, null))
    .filter((e) => e.can_bind);

  const legacyByOrder = new Map();
  for (const ce of campEntRes.results || []) {
    if (ce.order_id) legacyByOrder.set(ce.order_id, ce);
  }
  const pendingOrders = (ordersRes.results || [])
    .filter((o) => {
      const ls = String(o.lifecycle_state || o.status || "").toLowerCase();
      return ["created", "checkout_pending", "awaiting_payment", "pending", "review_required", "disputed"].includes(ls) ||
        (ls === "paid" && !entByOrder.has(o.id) && o.order_flow === "purchase_first_v1");
    })
    .map((o) => {
      const ent = entByOrder.get(o.id) || null;
      const legacyEntitlement = ent ? null : matchLegacyCampaignEntitlement(o, legacyByOrder, campEntByCamp);
      const binding = bindByOrder.get(o.id) || null;
      const camp = binding?.campaign_id ? campById.get(binding.campaign_id) || null : o.campaign_id ? campById.get(o.campaign_id) || null : null;
      return buildOrderSummaryDto(o, { entitlement: ent, legacyEntitlement, binding, campaign: camp });
    });

  // Deduplicated actionable items prioritized strictly per spec (financial review/pending > available plan > incomplete setup)
  const actionableItems = [];
  const seenActionKeys = new Set();

  for (const o of pendingOrders) {
    const key = o.campaign_id ? `entity:camp:${o.campaign_id}` : `entity:ord:${o.id}`;
    if (seenActionKeys.has(key)) continue;
    seenActionKeys.add(key);
    const isReview = ["review_required", "disputed", "grant_pending"].includes(o.display_state);
    actionableItems.push({
      key,
      priority: isReview ? 1 : 2,
      kind: isReview ? "order_review" : "payment_pending",
      entity_id: o.id,
      title: o.display_label,
      description:
        o.display_state === "grant_pending"
          ? "Your payment was received and your plan is being prepared."
          : isReview
            ? "Our team is reviewing this order. Contact support if you need help."
            : "Check the latest confirmation status for your checkout.",
      action: {
        label: isReview ? "View order" : "Check payment status",
        href: isReview ? `/app/billing/orders/${encodeURIComponent(o.id)}` : `/app/checkout/return?order_id=${encodeURIComponent(o.id)}`
      }
    });
  }

  for (const ent of availableEntitlements) {
    const key = `entity:ent:${ent.id}`;
    if (seenActionKeys.has(key)) continue;
    seenActionKeys.add(key);
    actionableItems.push({
      key,
      priority: 3,
      kind: "connect_plan",
      entity_id: ent.id,
      title: `You have a ${ent.plan_snapshot.name} plan ready to use`,
      description: "Connect an Android app whenever you're ready.",
      action: {
        label: "Connect app",
        href: `/app/entitlements/${encodeURIComponent(ent.id)}/connect`
      }
    });
  }

  for (const app of appSummaries) {
    const key = `entity:camp:${app.campaign_id}`;
    if (seenActionKeys.has(key)) continue;
    if (app.service_state === "setup_incomplete" || app.setup_state === "review_required") {
      seenActionKeys.add(key);
      actionableItems.push({
        key,
        priority: 4,
        kind: "finish_setup",
        entity_id: app.campaign_id,
        title: `Finish Google Play setup for ${app.name}`,
        description: "Add the testing group and submit your closed testing opt-in link.",
        action: {
          label: "Finish setup",
          href: `/app/campaigns/${encodeURIComponent(app.campaign_id)}/setup`
        }
      });
    }
  }

  actionableItems.sort((a, b) => a.priority - b.priority);

  const primaryAction =
    actionableItems[0] || {
      key: "default:buy_plan",
      priority: 99,
      kind: "buy_plan",
      entity_id: null,
      title: "Start testing your Android app",
      description: "Choose a plan first, then connect your app whenever you are ready.",
      action: { label: "Choose a plan", href: "/app/plans" }
    };

  const walletRow = walletRes?.results?.[0] || null;
  const bundlesRow = bundlesRes?.results?.[0] || null;
  const deviceRow = deviceLabRes?.results?.[0] || null;
  const deviceOnlineCount = Math.max(0, Number(deviceRow?.online_count || 0));
  const portfolioSummary = {
    // Consented human closed testers only (automated ARM64 QA runs never count as human testers).
    total_verified_human_testers: activeVerifiedHumanTesters,
    wallet_balance_cents: Math.max(0, Number(walletRow?.balance_cents || 0)),
    wallet_currency: "USD",
    active_bundle_slots: Math.max(0, Number(bundlesRow?.remaining_slots || 0)),
    active_bundles_count: Math.max(0, Number(bundlesRow?.active_bundles || 0)),
    total_qa_runs: totalQaRuns,
    total_measured_crashes: totalMeasuredCrashes,
    device_lab_online: deviceOnlineCount > 0,
    device_last_heartbeat_at: deviceRow?.last_heartbeat_at || null,
    automated_runs_count_as_human_testers: false
  };

  return {
    ok: true,
    status: 200,
    counts: {
      active_apps: activeAppKeys.size,
      action_required: actionableItems.length,
      available_plans: availableEntitlements.length
    },
    primary_action: primaryAction,
    actionable_items: actionableItems,
    available_entitlements: availableEntitlements,
    ready_entitlements: availableEntitlements,
    pending_orders: pendingOrders,
    recent_apps: appSummaries.slice(0, 25),
    total_apps: appSummaries.length,
    portfolio_summary: portfolioSummary,
    as_of: nowIso()
  };
}

export async function getCustomerOverviewV122(env, user) {
  const verifiedCheck = requireVerifiedCustomer(user);
  if (!verifiedCheck.ok) return verifiedCheck;

  const nowMs = Date.now();
  const { requiredResults: batchResults, optionalResults } = await runSelectBatchWithOptionalTail(env, [
    env.DB.prepare("SELECT * FROM campaigns WHERE user_id = ? AND status != 'archived' ORDER BY updated_at DESC LIMIT 100")
      .bind(user.id),
    env.DB.prepare("SELECT * FROM campaign_entitlements WHERE user_id = ?").bind(user.id),
    env.DB.prepare("SELECT * FROM payment_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 100").bind(user.id),
    env.DB.prepare("SELECT * FROM service_entitlements WHERE user_id = ? ORDER BY granted_at DESC LIMIT 100").bind(user.id),
    env.DB.prepare("SELECT * FROM entitlement_bindings WHERE user_id = ?").bind(user.id),
    env.DB.prepare(
      `SELECT sr.* FROM campaign_setup_reviews sr
       INNER JOIN campaigns c ON c.id = sr.campaign_id
       WHERE c.user_id = ?`
    ).bind(user.id),
    env.DB.prepare(
      `SELECT h.* FROM human_tester_enrollments h
       INNER JOIN campaigns c ON c.id = h.campaign_id
       WHERE c.user_id = ?
       ORDER BY h.recorded_at DESC`
    ).bind(user.id),
    env.DB.prepare(
      `SELECT d.* FROM google_play_decisions d
       INNER JOIN campaigns c ON c.id = d.campaign_id
       WHERE c.user_id = ?
       ORDER BY d.recorded_at DESC`
    ).bind(user.id),
    env.DB.prepare(
      `SELECT sw.* FROM service_windows sw
       INNER JOIN campaigns c ON c.id = sw.campaign_id
       WHERE c.user_id = ?
       ORDER BY sw.attempt_no DESC`
    ).bind(user.id),
    env.DB.prepare(
      `SELECT ta.*, t.consent_state, t.consented_at, t.provenance AS tester_provenance
       FROM tester_assignments ta
       INNER JOIN campaigns c ON c.id = ta.campaign_id
       LEFT JOIN testers t ON t.id = ta.tester_id
       WHERE c.user_id = ?
       ORDER BY ta.attempt_no DESC, ta.assigned_at DESC`
    ).bind(user.id),
    env.DB.prepare(
      `SELECT toe.id, toe.campaign_id, toe.assignment_id, toe.tester_id, toe.event_type,
              toe.observed_at, toe.received_at, toe.verification_state, toe.provenance, toe.supersedes_event_id
       FROM tester_optin_events toe
       INNER JOIN campaigns c ON c.id = toe.campaign_id
       WHERE c.user_id = ?
         AND toe.provenance != 'legacy_unverified'
         AND toe.verification_state NOT IN ('invalidated', 'legacy_unverified')
       ORDER BY toe.observed_at ASC`
    ).bind(user.id)
  ], buildOverviewOptionalTailStatements(env, "?", user.id));

  return assembleCustomerOverviewFromBatchResults(batchResults, nowMs, optionalResults);
}

/**
 * Single-RTT Console HTML Boot: executes session authentication + identities +
 * default_google_group + all 11 customer overview queries in ONE single D1 .batch() RPC.
 * Cuts cross-ocean Worker->D1 latency in half (1 RTT instead of 2 sequential RTTs).
 */
export async function getConsoleHtmlBootSingleBatch(env, sessionHash) {
  if (!env?.DB || !sessionHash) {
    return { user: null, boot: null };
  }
  const activeSessionUserSubquery =
    "(SELECT s2.user_id FROM sessions s2 JOIN users u2 ON u2.id = s2.user_id WHERE s2.session_hash = ? AND s2.revoked_at IS NULL AND s2.expires_at > datetime('now') AND (s2.idle_expires_at IS NULL OR s2.idle_expires_at > datetime('now')) AND (u2.account_state IS NULL OR LOWER(TRIM(u2.account_state)) = 'active') AND u2.email_verified = 1 LIMIT 1)";

  const nowMs = Date.now();
  const { requiredResults: bootRequiredResults, optionalResults: bootOptionalResults } =
    await runSelectBatchWithOptionalTail(env, [
    env.DB.prepare(
      `SELECT s.session_hash,
              (s.step_up_at IS NOT NULL AND s.step_up_at >= datetime('now', '-300 seconds')) AS fresh_idp_stepup_int,
              (u.password_hash IS NOT NULL AND u.password_hash != '') AS has_password_int,
              u.id, u.email, u.name, u.avatar_url, u.auth_provider, u.email_verified, u.credits, u.role, u.account_state
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.session_hash = ?
         AND s.revoked_at IS NULL
         AND s.expires_at > datetime('now')
         AND (s.idle_expires_at IS NULL OR s.idle_expires_at > datetime('now'))
       LIMIT 1`
    ).bind(sessionHash),
    env.DB.prepare(
      `SELECT id, provider, provider_email, email_verified, created_at
       FROM user_identities
       WHERE user_id = ${activeSessionUserSubquery} AND revoked_at IS NULL
       ORDER BY created_at ASC`
    ).bind(sessionHash),
    env.DB.prepare(
      "SELECT value FROM system_settings WHERE key = 'default_google_group' LIMIT 1"
    ),
    env.DB.prepare(
      `SELECT * FROM campaigns WHERE user_id = ${activeSessionUserSubquery} AND status != 'archived' ORDER BY updated_at DESC LIMIT 100`
    ).bind(sessionHash),
    env.DB.prepare(
      `SELECT * FROM campaign_entitlements WHERE user_id = ${activeSessionUserSubquery}`
    ).bind(sessionHash),
    env.DB.prepare(
      `SELECT * FROM payment_orders WHERE user_id = ${activeSessionUserSubquery} ORDER BY created_at DESC LIMIT 100`
    ).bind(sessionHash),
    env.DB.prepare(
      `SELECT * FROM service_entitlements WHERE user_id = ${activeSessionUserSubquery} ORDER BY granted_at DESC LIMIT 100`
    ).bind(sessionHash),
    env.DB.prepare(
      `SELECT * FROM entitlement_bindings WHERE user_id = ${activeSessionUserSubquery}`
    ).bind(sessionHash),
    env.DB.prepare(
      `SELECT sr.* FROM campaign_setup_reviews sr
       INNER JOIN campaigns c ON c.id = sr.campaign_id
       WHERE c.user_id = ${activeSessionUserSubquery}`
    ).bind(sessionHash),
    env.DB.prepare(
      `SELECT h.* FROM human_tester_enrollments h
       INNER JOIN campaigns c ON c.id = h.campaign_id
       WHERE c.user_id = ${activeSessionUserSubquery}
       ORDER BY h.recorded_at DESC`
    ).bind(sessionHash),
    env.DB.prepare(
      `SELECT d.* FROM google_play_decisions d
       INNER JOIN campaigns c ON c.id = d.campaign_id
       WHERE c.user_id = ${activeSessionUserSubquery}
       ORDER BY d.recorded_at DESC`
    ).bind(sessionHash),
    env.DB.prepare(
      `SELECT sw.* FROM service_windows sw
       INNER JOIN campaigns c ON c.id = sw.campaign_id
       WHERE c.user_id = ${activeSessionUserSubquery}
       ORDER BY sw.attempt_no DESC`
    ).bind(sessionHash),
    env.DB.prepare(
      `SELECT ta.*, t.consent_state, t.consented_at, t.provenance AS tester_provenance
       FROM tester_assignments ta
       INNER JOIN campaigns c ON c.id = ta.campaign_id
       LEFT JOIN testers t ON t.id = ta.tester_id
       WHERE c.user_id = ${activeSessionUserSubquery}
       ORDER BY ta.attempt_no DESC, ta.assigned_at DESC`
    ).bind(sessionHash),
    env.DB.prepare(
      `SELECT toe.id, toe.campaign_id, toe.assignment_id, toe.tester_id, toe.event_type,
              toe.observed_at, toe.received_at, toe.verification_state, toe.provenance, toe.supersedes_event_id
       FROM tester_optin_events toe
       INNER JOIN campaigns c ON c.id = toe.campaign_id
       WHERE c.user_id = ${activeSessionUserSubquery}
         AND toe.provenance != 'legacy_unverified'
         AND toe.verification_state NOT IN ('invalidated', 'legacy_unverified')
       ORDER BY toe.observed_at ASC`
    ).bind(sessionHash)
  ], buildOverviewOptionalTailStatements(env, activeSessionUserSubquery, sessionHash));
  const [sessionRes, identitiesRes, groupRes, ...overviewBatchResults] = bootRequiredResults;

  const row = sessionRes?.results?.[0] || null;
  if (!row) {
    return { user: null, boot: null };
  }
  const acctState = typeof row.account_state === "string" ? row.account_state.trim().toLowerCase() : "";
  if (acctState && acctState !== "active") {
    return { user: null, boot: null };
  }

  const user = {
    id: row.id,
    email: row.email,
    name: row.name,
    avatar_url: row.avatar_url || null,
    auth_provider: row.auth_provider,
    email_verified: Number(row.email_verified || 0),
    credits: Number(row.credits || 0),
    role: row.role,
    account_state: row.account_state || "active",
    has_password: Boolean(Number(row.has_password_int || 0)),
    fresh_idp_stepup_available: Boolean(Number(row.fresh_idp_stepup_int || 0)),
    session_hash_prefix: sessionHash.slice(0, 12)
  };

  if (Number(user.email_verified) !== 1) {
    return { user, boot: null };
  }

  const identities = (identitiesRes?.results || []).map((idRow) => ({
    id: idRow.id,
    provider: idRow.provider,
    provider_email: idRow.provider_email || null,
    email_verified: Number(idRow.email_verified) === 1,
    created_at: idRow.created_at
  }));

  const rawGroup = String(groupRes?.results?.[0]?.value || "").trim();
  const defaultGoogleGroup = rawGroup || "gootester-community@googlegroups.com";
  const overviewRes = assembleCustomerOverviewFromBatchResults(overviewBatchResults, nowMs, bootOptionalResults);

  return {
    user,
    boot: {
      ok: true,
      authenticated: true,
      email_verified: true,
      user: { ...user, stepup_verified: false, identities },
      overview: {
        counts: overviewRes.counts,
        primary_action: overviewRes.primary_action,
        actionable_items: overviewRes.actionable_items,
        available_entitlements: overviewRes.available_entitlements,
        ready_entitlements: overviewRes.ready_entitlements,
        pending_orders: overviewRes.pending_orders,
        recent_apps: overviewRes.recent_apps,
        total_apps: overviewRes.total_apps,
        portfolio_summary: overviewRes.portfolio_summary || null,
        as_of: overviewRes.as_of
      },
      default_google_group: defaultGoogleGroup
    }
  };
}

// ============================================================================
// API14: POST /api/app/purchases/:id/refund-request (Atomic Hold Serialized vs Bind!)
// ============================================================================

export async function requestOrderRefundV122(
  env,
  user,
  orderId,
  input = {},
  { idempotencyKey = "", clientIp = "0.0.0.0", requestId = null, nowMs = Date.now() } = {}
) {
  const reqId = requestId || generateRequestId();
  const ts = nowIso(nowMs);
  const verifiedCheck = requireVerifiedCustomer(user);
  if (!verifiedCheck.ok) return verifiedCheck;

  const cleanOrderId = String(orderId || "").trim();
  const reason = typeof input.reason === "string" ? input.reason.trim().slice(0, 2000) : "";
  if (reason.length < 10) {
    return { ok: false, status: 400, code: "REASON_TOO_SHORT", message: "Provide a clear refund reason (at least 10 characters)." };
  }

  const order = await env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? AND user_id = ? LIMIT 1")
    .bind(cleanOrderId, user.id)
    .first();
  if (!order) {
    return { ok: false, status: 404, code: "ORDER_NOT_FOUND", message: "Order not found." };
  }

  // PROMO-007: Zero-price promo orders have NO monetary refund!
  const amountCents = Number(order.amount_cents ?? Math.round(Number(order.amount_usd || 0) * 100));
  if (String(order.provider || "").toLowerCase() === "promo_100" || amountCents === 0) {
    return {
      ok: false,
      status: 422,
      code: "PROMO_NO_CASH_REFUND",
      message: "Zero-price promo redemptions have no cash payment to refund. Contact support if you need assistance cancelling an unused plan."
    };
  }

  const ls = String(order.lifecycle_state || order.status || "").toLowerCase();
  if (!["paid", "partially_refunded"].includes(ls)) {
    return {
      ok: false,
      status: 409,
      code: "ORDER_NOT_REFUNDABLE",
      message: `Orders in state '${ls}' are not eligible for a refund request.`
    };
  }

  const rawIdem =
    (typeof idempotencyKey === "string" && idempotencyKey.trim()) ||
    (typeof input.idempotency_key === "string" && input.idempotency_key.trim()) ||
    "";
  const scopedIdem = rawIdem.length >= 6 ? `${user.id}:${order.id}:${rawIdem.slice(0, 80)}` : null;

  // REF-003: Idempotent replay check
  if (scopedIdem) {
    const existingByIdem = await env.DB.prepare("SELECT * FROM order_refund_requests WHERE idempotency_key = ? LIMIT 1")
      .bind(scopedIdem)
      .first();
    if (existingByIdem) {
      return {
        ok: true,
        status: 200,
        idempotent_replay: true,
        refund_request: existingByIdem,
        entitlement_hold_state: "refund_pending"
      };
    }
  }

  const openReq = await env.DB.prepare(
    "SELECT * FROM order_refund_requests WHERE order_id = ? AND status IN ('requested', 'reviewing', 'approved', 'refund_pending') LIMIT 1"
  )
    .bind(order.id)
    .first();
  if (openReq) {
    return {
      ok: false,
      status: 409,
      code: "REFUND_REQUEST_ALREADY_OPEN",
      refund_request: openReq,
      message: "A refund request is already open for this order."
    };
  }

  const gov = await getCommerceGovernance(env);
  let ent = await env.DB.prepare("SELECT * FROM service_entitlements WHERE order_id = ? AND user_id = ? LIMIT 1")
    .bind(order.id, user.id)
    .first();

  // BIND-013 / REF-001: Atomically fence hold_state on service_entitlements using revision!
  // If bind won concurrently on an available entitlement, retry once on the new bound revision so
  // the outcome is strictly coherent (either unbound-held blocking bind OR bound-held preserving history).
  let heldEntitlementId = null;
  let finalEntitlementState = null;
  if (ent) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (ent.hold_state !== "none") {
        return {
          ok: false,
          status: 409,
          code: "ENTITLEMENT_ALREADY_HELD",
          hold_state: ent.hold_state,
          message: `This plan is already on hold (${ent.hold_state}).`
        };
      }
      if (ent.state === "revoked") {
        return { ok: false, status: 409, code: "ENTITLEMENT_REVOKED", message: "This plan has already been revoked." };
      }

      const holdClaim = await env.DB.prepare(
        `UPDATE service_entitlements
         SET hold_state = 'refund_pending', hold_reason = 'Customer refund request under review',
             revision = revision + 1, updated_at = ?
         WHERE id = ? AND user_id = ? AND state IN ('available', 'bound', 'in_service', 'completed')
           AND hold_state = 'none' AND revision = ?`
      )
        .bind(ts, ent.id, user.id, Number(ent.revision))
        .run();

      if (Number(holdClaim?.meta?.changes ?? holdClaim?.changes ?? 0) === 1) {
        heldEntitlementId = ent.id;
        finalEntitlementState = ent.state;
        break;
      }
      // Reload after concurrent mutation (e.g., bind won race)
      ent = await env.DB.prepare("SELECT * FROM service_entitlements WHERE order_id = ? AND user_id = ? LIMIT 1")
        .bind(order.id, user.id)
        .first();
      if (!ent) break;
    }
    if (!heldEntitlementId) {
      return {
        ok: false,
        status: 409,
        code: "REFUND_RACE_CONFLICT",
        message: "Order state changed concurrently. Please refresh and check status."
      };
    }
  }

  const binding = await env.DB.prepare("SELECT campaign_id FROM entitlement_bindings WHERE order_id = ? LIMIT 1")
    .bind(order.id)
    .first();
  const linkedCampaignId = binding?.campaign_id || order.campaign_id || null;
  const refundReqId = `orr_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;

  try {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO order_refund_requests (
           id, order_id, entitlement_id, campaign_id, user_id, status,
           requested_amount_cents, currency, policy_version, reason, idempotency_key, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, 'requested', ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        refundReqId,
        order.id,
        heldEntitlementId,
        linkedCampaignId,
        user.id,
        amountCents,
        order.currency || "USD",
        gov.refund_policy_version,
        reason,
        scopedIdem,
        ts,
        ts
      ),
      env.DB.prepare(
        `UPDATE payment_orders
         SET refund_hold_state = 'refund_pending', order_revision = order_revision + 1
         WHERE id = ?`
      ).bind(order.id)
    ]);
  } catch (err) {
    // Compensate entitlement hold on insert failure
    if (heldEntitlementId) {
      await env.DB.prepare(
        `UPDATE service_entitlements
         SET hold_state = 'none', hold_reason = NULL, revision = revision + 1, updated_at = datetime('now')
         WHERE id = ? AND hold_state = 'refund_pending'
           AND NOT EXISTS (SELECT 1 FROM order_refund_requests WHERE order_id = ? AND status IN ('requested', 'reviewing', 'approved', 'refund_pending'))`
      )
        .bind(heldEntitlementId, order.id)
        .run()
        .catch(() => {});
    }
    throw err;
  }

  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "user",
    eventType: "commerce.refund_requested",
    targetId: refundReqId,
    ipAddress: clientIp,
    requestId: reqId,
    metadata: {
      order_id: order.id,
      entitlement_id: heldEntitlementId,
      entitlement_state: finalEntitlementState,
      campaign_id: linkedCampaignId,
      policy_version: gov.refund_policy_version
    },
    outcome: "success"
  });

  const created = await env.DB.prepare("SELECT * FROM order_refund_requests WHERE id = ? LIMIT 1").bind(refundReqId).first();
  return {
    ok: true,
    status: 201,
    idempotent_replay: false,
    refund_request: created,
    entitlement_state: finalEntitlementState,
    entitlement_hold_state: "refund_pending",
    message: "Refund request submitted for manual review. Your plan is placed on hold pending a decision."
  };
}

// ============================================================================
// API20: Admin Order Reconciliation Repair & Authoritative Refund Decision (Step-Up!)
// ============================================================================

export async function adminReconcileOrderV122(
  env,
  adminUser,
  request,
  body = {},
  { fetchFn = fetch, clientIp = "0.0.0.0", requestId = null } = {}
) {
  const reqId = requestId || generateRequestId();
  if (!adminUser || adminUser.role !== "admin" || Number(adminUser.email_verified) !== 1) {
    return { ok: false, status: 403, code: "ADMIN_REQUIRED", message: "Verified administrator privileges required." };
  }

  const stepUp = await verifyAdminStepUp(env, adminUser, request, { consume: true, fetchFn });
  if (!stepUp.ok) return stepUp;

  const orderId = typeof body.order_id === "string" ? body.order_id.trim() : "";
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
  if (!orderId || reason.length < 5) {
    return { ok: false, status: 400, code: "INVALID_RECONCILE_REQUEST", message: "order_id and audit reason (min 5 chars) are required." };
  }

  const order = await env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? LIMIT 1").bind(orderId).first();
  if (!order) {
    return { ok: false, status: 404, code: "ORDER_NOT_FOUND", message: "Order not found." };
  }

  // Case A (PAY-022): Durable verified order_settlement_receipt exists, but service_entitlements row is missing -> idempotent repair!
  const receipt = await env.DB.prepare("SELECT * FROM order_settlement_receipts WHERE order_id = ? LIMIT 1")
    .bind(order.id)
    .first();

  if (receipt) {
    const existingEnt = await env.DB.prepare("SELECT * FROM service_entitlements WHERE order_id = ? LIMIT 1")
      .bind(order.id)
      .first();
    if (existingEnt) {
      await env.DB.prepare(
        `UPDATE payment_orders SET fulfillment_state = 'fulfilled', review_reason = NULL
         WHERE id = ? AND lifecycle_state = 'paid' AND fulfillment_state = 'review_required'`
      )
        .bind(order.id)
        .run();
      await writeRedactedAuditLog(env, {
        userId: adminUser.id,
        actorType: "admin",
        eventType: "admin.order_reconcile_verified_existing",
        targetId: order.id,
        ipAddress: clientIp,
        requestId: reqId,
        metadata: { receipt_id: receipt.id, entitlement_id: existingEnt.id, reason, stepup_method: stepUp.method },
        outcome: "success"
      });
      return {
        ok: true,
        status: 200,
        repaired: false,
        already_granted: true,
        order_id: order.id,
        entitlement_id: existingEnt.id,
        lifecycle_state: order.lifecycle_state || order.status || "paid",
        provider_status: order.status || "paid"
      };
    }

    const tierMeta = getTierMeta(order.plan_tier);
    const entId = `sent_rep_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
    const ts = nowIso();
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO service_entitlements (
           id, order_id, settlement_receipt_id, user_id, source_type, plan_snapshot_id,
           plan_tier, amount_cents, currency, target_testers, service_days, buffer_days,
           terms_version, state, hold_state, revision, granted_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'available', 'none', 1, ?, ?)`
      ).bind(
        entId,
        order.id,
        receipt.id,
        order.user_id,
        receipt.source_type,
        order.plan_snapshot_id || null,
        tierMeta.tier,
        Number(receipt.amount_cents),
        receipt.currency || "USD",
        Number(order.target_testers_snapshot ?? tierMeta.testers_target),
        Number(order.service_days_snapshot ?? tierMeta.duration_days),
        Number(order.buffer_days_snapshot ?? tierMeta.buffer_days),
        order.terms_version || TERMS_VERSION_V12,
        ts,
        ts
      ),
      env.DB.prepare(
        `UPDATE payment_orders
         SET status = 'paid', lifecycle_state = 'paid', fulfillment_state = 'fulfilled', review_reason = NULL,
             paid_at = COALESCE(paid_at, ?)
         WHERE id = ?`
      ).bind(ts, order.id)
    ]);

    await writeRedactedAuditLog(env, {
      userId: adminUser.id,
      actorType: "admin",
      eventType: "admin.order_grant_repaired",
      targetId: order.id,
      ipAddress: clientIp,
      requestId: reqId,
      metadata: { receipt_id: receipt.id, entitlement_id: entId, reason, stepup_method: stepUp.method },
      outcome: "success"
    });

    return {
      ok: true,
      status: 200,
      repaired: true,
      order_id: order.id,
      receipt_id: receipt.id,
      entitlement_id: entId,
      lifecycle_state: "paid",
      provider_status: "paid"
    };
  }

  // Case B: No verified receipt yet -> NEVER allow generic mark-paid! Only allow authoritative provider lookup if session/payment exists.
  if (!order.dodo_session_id && !order.dodo_payment_id) {
    return {
      ok: false,
      status: 409,
      code: "NO_VERIFIED_PROVIDER_PROOF",
      message: "Cannot mark an order paid without a verified settlement receipt or authoritative provider transaction."
    };
  }

  const orderOwner = await env.DB.prepare("SELECT * FROM users WHERE id = ? LIMIT 1").bind(order.user_id).first();
  if (!orderOwner) {
    return { ok: false, status: 404, code: "ORDER_OWNER_NOT_FOUND", message: "Order owner account not found." };
  }
  const verifyRes = await verifyDodoCheckoutReturn(
    env,
    orderOwner,
    { order_id: order.id },
    {
      fetchFn,
      clientIp,
      requestId: reqId,
      forceAuthoritativeRecheck: true,
      allowReviewRequiredOverride: true
    }
  );
  await writeRedactedAuditLog(env, {
    userId: adminUser.id,
    actorType: "admin",
    eventType: "admin.order_provider_reconciled",
    targetId: order.id,
    ipAddress: clientIp,
    requestId: reqId,
    metadata: { reason, result_state: verifyRes.lifecycle_state || null, stepup_method: stepUp.method },
    outcome: verifyRes.ok ? "success" : "error"
  });
  return verifyRes;
}

export async function adminDecideRefundRequestV122(
  env,
  adminUser,
  request,
  body = {},
  { fetchFn = fetch, clientIp = "0.0.0.0", requestId = null } = {}
) {
  const reqId = requestId || generateRequestId();
  if (!adminUser || adminUser.role !== "admin" || Number(adminUser.email_verified) !== 1) {
    return { ok: false, status: 403, code: "ADMIN_REQUIRED", message: "Verified administrator privileges required." };
  }

  const stepUp = await verifyAdminStepUp(env, adminUser, request, { consume: true, fetchFn });
  if (!stepUp.ok) return stepUp;

  const refundReqId = typeof body.refund_request_id === "string" ? body.refund_request_id.trim() : "";
  const decision = String(body.decision || "").trim().toLowerCase();
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 1000) : "";

  if (!refundReqId || !["approved", "denied"].includes(decision) || reason.length < 5) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_REFUND_DECISION",
      message: "refund_request_id, decision ('approved'|'denied'), and reason (min 5 chars) are required."
    };
  }

  const reqRow = await env.DB.prepare("SELECT * FROM order_refund_requests WHERE id = ? LIMIT 1").bind(refundReqId).first();
  if (!reqRow) {
    return { ok: false, status: 404, code: "REFUND_REQUEST_NOT_FOUND", message: "Refund request not found." };
  }
  if (!["requested", "reviewing"].includes(reqRow.status)) {
    return { ok: false, status: 409, code: "REFUND_REQUEST_ALREADY_DECIDED", message: `Refund request is already in state '${reqRow.status}'.` };
  }

  const ts = nowIso();
  const stmts = [];

  if (decision === "denied") {
    // REF-004: Authoritative denial releases hold with audit trail (never on timeout alone!)
    stmts.push(
      env.DB.prepare(
        `UPDATE order_refund_requests
         SET status = 'denied', decision_reason = ?, decided_by = ?, decided_at = ?, updated_at = ?
         WHERE id = ?`
      ).bind(reason, adminUser.id, ts, ts, reqRow.id),
      env.DB.prepare(
        `UPDATE payment_orders
         SET refund_hold_state = 'none', order_revision = order_revision + 1
         WHERE id = ? AND refund_hold_state = 'refund_pending'`
      ).bind(reqRow.order_id)
    );
    if (reqRow.entitlement_id) {
      stmts.push(
        env.DB.prepare(
          `UPDATE service_entitlements
           SET hold_state = 'none', hold_reason = NULL, revision = revision + 1, updated_at = ?
           WHERE id = ? AND hold_state = 'refund_pending'`
        ).bind(ts, reqRow.entitlement_id)
      );
    }
  } else {
    // Approved -> moves to 'refund_pending' awaiting provider refund webhook confirmation (keeps hold active, preserves campaign & QA evidence REF-006!)
    const approvedAmount =
      Number.isInteger(Number(body.approved_amount_cents)) && Number(body.approved_amount_cents) >= 0
        ? Number(body.approved_amount_cents)
        : reqRow.requested_amount_cents;
    stmts.push(
      env.DB.prepare(
        `UPDATE order_refund_requests
         SET status = 'refund_pending', approved_amount_cents = ?, decision_reason = ?, decided_by = ?, decided_at = ?, updated_at = ?
         WHERE id = ?`
      ).bind(approvedAmount, reason, adminUser.id, ts, ts, reqRow.id)
    );
  }

  await env.DB.batch(stmts);
  await writeRedactedAuditLog(env, {
    userId: adminUser.id,
    actorType: "admin",
    eventType: `admin.order_refund_${decision}`,
    targetId: reqRow.id,
    ipAddress: clientIp,
    requestId: reqId,
    metadata: {
      order_id: reqRow.order_id,
      entitlement_id: reqRow.entitlement_id,
      campaign_id: reqRow.campaign_id,
      decision,
      reason,
      stepup_method: stepUp.method
    },
    outcome: "success"
  });

  const updated = await env.DB.prepare("SELECT * FROM order_refund_requests WHERE id = ? LIMIT 1").bind(reqRow.id).first();
  return { ok: true, status: 200, refund_request: updated };
}
