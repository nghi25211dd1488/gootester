/**
 * src/lib/promo_codes.js — GOOtester V12 100% Promo Code Engine
 * ----------------------------------------------------------------------------
 * Security & Accounting Invariants:
 * - Stores ONLY SHA-256 `code_hash` and masked `code_hint` in D1 (NEVER plaintext at rest).
 * - Atomic conditional SQL claim prevents `max_redemptions` race over-redemption.
 * - Full compensation rollback on downstream failure so failed redemptions never leak counts or entitlements.
 * - Strictly idempotent replay via `(user_id, idempotency_key)` or `(campaign_id, promo_code_id)`.
 * - `$0` promo activations NEVER insert into `payment_fulfillments` so real cash revenue metrics stay 100% accurate (INV-03).
 * - Preserves immutable `plan_snapshots` at original contractual minor-unit price.
 * - Zero fake human `testers` rows; honors `managed_on_demand` or `strict_pre_enrolled` capacity rules truthfully.
 */

import { generateRequestId, randomOpaqueToken, sha256Hex } from "./crypto_utils.js";
import { requireVerifiedCustomer, writeRedactedAuditLog } from "./auth_security.js";
import {
  PRICING_PLANS_V12,
  getDodoSettings,
  resolveDodoEnvironment
} from "./payments_dodo.js";
import {
  commitOrBlockCapacityOnPayment,
  getPlanAvailability
} from "./human_testers_v12a.js";
import { parseUtcMs } from "./evidence_qa.js";
import { maskEmail } from "./v12b_routes.js";

const PROMO_CODE_RE = /^[A-Z0-9][A-Z0-9_-]{3,63}$/;
const VALID_TIERS = ["basic", "standard", "premium"];
const VALID_TIER_SET = new Set(VALID_TIERS);
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function nowIso(nowMs = Date.now()) {
  const ms = Number.isFinite(nowMs) ? nowMs : Date.now();
  return new Date(ms).toISOString();
}

function safeJsonArray(raw, fallback = VALID_TIERS) {
  if (typeof raw !== "string" || !raw.trim()) return [...fallback];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((t) => VALID_TIER_SET.has(String(t).toLowerCase())).map((t) => String(t).toLowerCase());
    }
  } catch {
    // fallback
  }
  return [...fallback];
}

export function normalizePromoCode(raw) {
  if (typeof raw !== "string") return "";
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, "");
  if (!cleaned || cleaned.includes("@") || !PROMO_CODE_RE.test(cleaned)) {
    return "";
  }
  return cleaned;
}

export function maskPromoCodeHint(normalizedCode) {
  const code = String(normalizedCode || "").trim().toUpperCase();
  if (!code) return "***";
  if (code.length <= 6) {
    return `${code.slice(0, 2)}***${code.slice(-1)}`;
  }
  return `${code.slice(0, 4)}***${code.slice(-2)}`;
}

export function generatePromoCode() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let part1 = "";
  let part2 = "";
  for (let i = 0; i < 4; i++) {
    part1 += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    part2 += CODE_ALPHABET[bytes[i + 4] % CODE_ALPHABET.length];
  }
  return `GOO-${part1}-${part2}`;
}

function formatPromoDTO(row) {
  if (!row) return null;
  const maxRed = Number(row.max_redemptions || 0);
  const used = Number(row.redeemed_count || 0);
  return {
    id: row.id,
    code_hint: row.code_hint,
    discount_pct: Number(row.discount_pct || 100),
    allowed_tiers: safeJsonArray(row.allowed_tiers_json),
    max_redemptions: maxRed,
    redeemed_count: used,
    remaining_redemptions: Math.max(0, maxRed - used),
    status: row.status,
    expires_at: row.expires_at || null,
    note: row.note || null,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function formatRedemptionReceipt(redemption, codeHint, { idempotentReplay = false, status = 200 } = {}) {
  return {
    ok: true,
    status,
    idempotent_replay: idempotentReplay,
    redemption_id: redemption.id,
    promo_code_id: redemption.promo_code_id,
    code_hint: codeHint || null,
    order_id: redemption.order_id,
    campaign_id: redemption.campaign_id,
    plan_tier: redemption.plan_tier,
    original_amount_cents: Number(redemption.original_amount_cents),
    discount_pct: Number(redemption.discount_pct),
    discount_cents: Number(redemption.discount_cents),
    final_amount_cents: Number(redemption.final_amount_cents),
    currency: "USD",
    entitlement_source: "admin_waiver",
    campaign_status: "awaiting_setup",
    redeemed_at: redemption.redeemed_at,
    next_url: `/app/campaigns/${encodeURIComponent(redemption.campaign_id)}/setup`
  };
}

function parseCampaignCountries(camp) {
  if (typeof camp?.target_countries_json !== "string" || !camp.target_countries_json.trim()) {
    return [];
  }
  try {
    const parsed = JSON.parse(camp.target_countries_json);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function evaluatePromoEligibility(promo, tierKey, nowMs) {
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
  const allowedTiers = safeJsonArray(promo.allowed_tiers_json);
  if (!allowedTiers.includes(tierKey)) {
    return {
      ok: false,
      status: 422,
      code: "PROMO_TIER_NOT_ALLOWED",
      message: `This promo code does not apply to the '${tierKey}' plan tier.`
    };
  }
  return { ok: true, allowedTiers };
}

async function compensatePromoClaim(env, promoId) {
  try {
    await env.DB.prepare(
      `UPDATE promo_codes
       SET redeemed_count = CASE WHEN redeemed_count > 0 THEN redeemed_count - 1 ELSE 0 END,
           status = CASE WHEN status = 'exhausted' AND (CASE WHEN redeemed_count > 0 THEN redeemed_count - 1 ELSE 0 END) < max_redemptions THEN 'active' ELSE status END,
           updated_at = datetime('now')
       WHERE id = ?`
    )
      .bind(promoId)
      .run();
  } catch {
    // best-effort compensation; caller still fails closed
  }
}

// ============================================================================
// Customer: Preview Promo Code (POST /api/app/promo/preview)
// ============================================================================

export async function previewPromoCode(env, user, input = {}, ctx = {}) {
  const verifiedCheck = requireVerifiedCustomer(user);
  if (!verifiedCheck.ok) return verifiedCheck;

  if (String(env?.SALES_ENABLED || "").trim().toLowerCase() === "false") {
    return {
      ok: false,
      status: 503,
      code: "SALES_PAUSED",
      message: "New campaign activations are currently paused by operations."
    };
  }

  const campaignId = typeof input.campaign_id === "string" ? input.campaign_id.trim() : "";
  if (!campaignId) {
    return { ok: false, status: 400, code: "CAMPAIGN_ID_REQUIRED", message: "campaign_id is required." };
  }

  const normalizedCode = normalizePromoCode(input.promo_code ?? input.code);
  if (!normalizedCode) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_PROMO_CODE",
      message: "Enter a valid promo code (letters, numbers, hyphens, or underscores)."
    };
  }

  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? AND user_id = ? LIMIT 1")
    .bind(campaignId, user.id)
    .first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", message: "Campaign not found for this account." };
  }

  const activeEntitlement = await env.DB.prepare(
    "SELECT id FROM campaign_entitlements WHERE campaign_id = ? AND status = 'active' LIMIT 1"
  )
    .bind(camp.id)
    .first();
  if (activeEntitlement || camp.payment_status === "paid" || camp.payment_status === "waived_admin") {
    return {
      ok: false,
      status: 409,
      code: "CAMPAIGN_ALREADY_ENTITLED",
      message: "This campaign already has an active entitlement."
    };
  }

  const requestedTier = typeof input.plan_tier === "string" ? input.plan_tier.trim().toLowerCase() : "";
  const tierKey = PRICING_PLANS_V12[requestedTier]
    ? requestedTier
    : PRICING_PLANS_V12[camp.plan_tier]
      ? camp.plan_tier
      : "standard";
  const plan = PRICING_PLANS_V12[tierKey];

  const nowMs = Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const targetCountries = parseCampaignCountries(camp);
  const availability = await getPlanAvailability(env, { target_countries: targetCountries, nowMs });
  const tierAvailability = availability?.plans?.[plan.tier];
  if (!tierAvailability || tierAvailability.purchasable !== true) {
    const blockCode = tierAvailability?.block_reason || "INSUFFICIENT_VERIFIED_TESTER_CAPACITY";
    return {
      ok: false,
      status: blockCode === "SALES_CAPACITY_PAUSED" ? 503 : 409,
      code: blockCode,
      message:
        blockCode === "SALES_CAPACITY_PAUSED"
          ? "New plan activations are temporarily paused while capacity is verified."
          : `Verified consented human tester supply is currently below required ${plan.target_testers} for plan '${plan.tier}'.`
    };
  }

  const codeHash = await sha256Hex(normalizedCode);
  const promo = await env.DB.prepare("SELECT * FROM promo_codes WHERE code_hash = ? LIMIT 1")
    .bind(codeHash)
    .first();

  const elig = evaluatePromoEligibility(promo, plan.tier, nowMs);
  if (!elig.ok) return elig;

  const originalAmountCents = plan.amount_cents;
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
    promo_code_id: promo.id,
    code_hint: promo.code_hint,
    plan_tier: plan.tier,
    currency: plan.currency,
    original_amount_cents: originalAmountCents,
    discount_pct: discountPct,
    discount_cents: discountCents,
    final_amount_cents: finalAmountCents,
    grants_instant_activation: discountPct === 100 && finalAmountCents === 0,
    remaining_redemptions: Math.max(0, Number(promo.max_redemptions) - Number(promo.redeemed_count)),
    expires_at: promo.expires_at || null
  };
}

// ============================================================================
// Customer: Atomic 100% Promo Redemption (POST /api/app/promo/redeem)
// ============================================================================

export async function redeemPromoCode(env, user, input = {}, ctx = {}) {
  const reqId = ctx.requestId || generateRequestId();
  const clientIp = ctx.clientIp || "0.0.0.0";
  const nowMs = Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const ts = nowIso(nowMs);

  const verifiedCheck = requireVerifiedCustomer(user);
  if (!verifiedCheck.ok) return verifiedCheck;

  if (String(env?.SALES_ENABLED || "").trim().toLowerCase() === "false") {
    return {
      ok: false,
      status: 503,
      code: "SALES_PAUSED",
      message: "New campaign activations are currently paused by operations."
    };
  }

  const campaignId = typeof input.campaign_id === "string" ? input.campaign_id.trim() : "";
  if (!campaignId) {
    return { ok: false, status: 400, code: "CAMPAIGN_ID_REQUIRED", message: "campaign_id is required." };
  }

  const normalizedCode = normalizePromoCode(input.promo_code ?? input.code);
  if (!normalizedCode) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_PROMO_CODE",
      message: "Enter a valid promo code (letters, numbers, hyphens, or underscores)."
    };
  }

  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? AND user_id = ? LIMIT 1")
    .bind(campaignId, user.id)
    .first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", message: "Campaign not found for this account." };
  }

  const codeHash = await sha256Hex(normalizedCode);
  const promo = await env.DB.prepare("SELECT * FROM promo_codes WHERE code_hash = ? LIMIT 1")
    .bind(codeHash)
    .first();

  const rawIdemKey =
    (typeof input.idempotency_key === "string" && input.idempotency_key.trim()) ||
    (typeof ctx.idempotencyKey === "string" && ctx.idempotencyKey.trim()) ||
    "";
  const explicitIdemKey = rawIdemKey.length >= 4 ? rawIdemKey.slice(0, 128) : null;
  const scopedIdemKey = explicitIdemKey ? `${user.id}:${explicitIdemKey}` : null;

  // 1. Idempotent replay check on explicit idempotency_key BEFORE claiming count
  if (scopedIdemKey) {
    const existingByIdem = await env.DB.prepare(
      "SELECT * FROM promo_redemptions WHERE idempotency_key = ? LIMIT 1"
    )
      .bind(scopedIdemKey)
      .first();
    if (existingByIdem) {
      if (
        existingByIdem.user_id === user.id &&
        existingByIdem.campaign_id === camp.id &&
        (!promo || existingByIdem.promo_code_id === promo.id)
      ) {
        const hintRow =
          promo ||
          (await env.DB.prepare("SELECT code_hint FROM promo_codes WHERE id = ? LIMIT 1")
            .bind(existingByIdem.promo_code_id)
            .first());
        return formatRedemptionReceipt(existingByIdem, hintRow?.code_hint, {
          idempotentReplay: true,
          status: 200
        });
      }
      return {
        ok: false,
        status: 409,
        code: "IDEMPOTENCY_CONFLICT",
        message: "Idempotency-Key was already used for a different campaign or promo code."
      };
    }
  }

  // 2. Idempotent replay check on (campaign_id, promo_code_id) BEFORE entitlement conflict
  const existingByCampaign = await env.DB.prepare(
    "SELECT * FROM promo_redemptions WHERE campaign_id = ? LIMIT 1"
  )
    .bind(camp.id)
    .first();
  if (existingByCampaign) {
    if (promo && existingByCampaign.promo_code_id === promo.id && existingByCampaign.user_id === user.id) {
      return formatRedemptionReceipt(existingByCampaign, promo.code_hint, {
        idempotentReplay: true,
        status: 200
      });
    }
    return {
      ok: false,
      status: 409,
      code: "CAMPAIGN_ALREADY_ENTITLED",
      message: "This campaign already redeemed a promo code."
    };
  }

  // 3. Reject if campaign already has an active entitlement
  const activeEntitlement = await env.DB.prepare(
    "SELECT id FROM campaign_entitlements WHERE campaign_id = ? AND status = 'active' LIMIT 1"
  )
    .bind(camp.id)
    .first();
  if (activeEntitlement || camp.payment_status === "paid" || camp.payment_status === "waived_admin") {
    return {
      ok: false,
      status: 409,
      code: "CAMPAIGN_ALREADY_ENTITLED",
      message: "This campaign already has an active entitlement."
    };
  }

  const requestedTier = typeof input.plan_tier === "string" ? input.plan_tier.trim().toLowerCase() : "";
  const tierKey = PRICING_PLANS_V12[requestedTier]
    ? requestedTier
    : PRICING_PLANS_V12[camp.plan_tier]
      ? camp.plan_tier
      : "standard";
  const plan = PRICING_PLANS_V12[tierKey];

  const elig = evaluatePromoEligibility(promo, plan.tier, nowMs);
  if (!elig.ok) return elig;

  const discountPct = Number(promo.discount_pct);
  if (discountPct !== 100) {
    return {
      ok: false,
      status: 422,
      code: "PROMO_PARTIAL_DISCOUNT_NOT_SUPPORTED",
      message: "Only 100% promo codes can activate a campaign directly without card checkout."
    };
  }

  // 4. Verify plan availability (managed_on_demand or sufficient pre-enrolled humans) BEFORE atomic claim
  const targetCountries = parseCampaignCountries(camp);
  const availability = await getPlanAvailability(env, { target_countries: targetCountries, nowMs });
  const tierAvailability = availability?.plans?.[plan.tier];
  if (!tierAvailability || tierAvailability.purchasable !== true) {
    const blockCode = tierAvailability?.block_reason || "INSUFFICIENT_VERIFIED_TESTER_CAPACITY";
    return {
      ok: false,
      status: blockCode === "SALES_CAPACITY_PAUSED" ? 503 : 409,
      code: blockCode,
      message:
        blockCode === "SALES_CAPACITY_PAUSED"
          ? "New plan activations are temporarily paused while capacity is verified."
          : `Verified consented human tester supply is below required ${plan.target_testers} for plan '${plan.tier}'.`
    };
  }

  // 5. Atomic conditional claim on promo_codes (guarantees max_redemptions under concurrent requests)
  const claimRes = await env.DB.prepare(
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

  const claimedChanges = Number(claimRes?.meta?.changes ?? claimRes?.changes ?? 0);
  if (claimedChanges !== 1) {
    const latestPromo = await env.DB.prepare("SELECT * FROM promo_codes WHERE id = ? LIMIT 1")
      .bind(promo.id)
      .first();
    const recheck = evaluatePromoEligibility(latestPromo, plan.tier, nowMs);
    if (!recheck.ok) return recheck;
    return {
      ok: false,
      status: 409,
      code: "PROMO_EXHAUSTED",
      message: "This promo code has run out. Please come back for the next batch."
    };
  }

  // 6. Commit $0 order, immutable plan_snapshot, promo_redemptions, campaign_entitlements, credit_ledger, campaign update
  //    NEVER inserts into payment_fulfillments (preserves real cash revenue metrics per INV-03!).
  const settings = await getDodoSettings(env);
  const environment = resolveDodoEnvironment(env, settings);
  const originalAmountCents = plan.amount_cents;
  const planSnapshotId = `ps_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
  const orderId = `ord_promo_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
  const redemptionId = `pred_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
  const entitlementId = `ent_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
  const storedIdemKey = scopedIdemKey || `${user.id}:auto_${redemptionId}`;
  const requestHash = await sha256Hex(
    JSON.stringify({ user_id: user.id, campaign_id: camp.id, plan_tier: plan.tier, promo_code_id: promo.id })
  );
  const entitlementReason = `PROMO_100_REDEEMED:${promo.code_hint}`;
  const ledgerReason = `100% promo ${promo.code_hint} (${originalAmountCents} USD cents discounted) for ${camp.id}`;

  try {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO plan_snapshots (
           id, tier, amount_minor, currency, target_testers, service_days, buffer_days, terms_version, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        planSnapshotId,
        plan.tier,
        originalAmountCents,
        plan.currency,
        plan.target_testers,
        plan.service_days,
        plan.buffer_days,
        plan.terms_version,
        ts
      ),
      env.DB.prepare(
        `INSERT INTO payment_orders (
           id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, currency, quantity,
           credits_granted, provider, environment, dodo_product_id, status, lifecycle_state, paid_at,
           plan_snapshot_id, terms_version, target_testers_snapshot, service_days_snapshot, buffer_days_snapshot,
           request_key, request_hash, fulfillment_state, promo_code_id, discount_cents
         ) VALUES (?, ?, ?, ?, ?, 0, 0, ?, 1, 1, 'promo_100', ?, NULL, 'paid', 'paid', ?, ?, ?, ?, ?, ?, ?, ?, 'fulfilled', ?, ?)`
      ).bind(
        orderId,
        user.id,
        user.email,
        camp.id,
        plan.tier,
        plan.currency,
        environment,
        ts,
        planSnapshotId,
        plan.terms_version,
        plan.target_testers,
        plan.service_days,
        plan.buffer_days,
        explicitIdemKey,
        requestHash,
        promo.id,
        originalAmountCents
      ),
      env.DB.prepare(
        `INSERT INTO promo_redemptions (
           id, promo_code_id, user_id, campaign_id, order_id, plan_tier,
           original_amount_cents, discount_pct, discount_cents, final_amount_cents,
           idempotency_key, redeemed_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 100, ?, 0, ?, ?)`
      ).bind(
        redemptionId,
        promo.id,
        user.id,
        camp.id,
        orderId,
        plan.tier,
        originalAmountCents,
        originalAmountCents,
        storedIdemKey,
        ts
      ),
      env.DB.prepare(
        `INSERT INTO campaign_entitlements (
           id, campaign_id, user_id, source_type, order_id, plan_tier,
           testers_target, duration_days, buffer_days, terms_version, plan_snapshot_id,
           status, reason, granted_by
         ) VALUES (?, ?, ?, 'admin_waiver', ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
      ).bind(
        entitlementId,
        camp.id,
        user.id,
        orderId,
        plan.tier,
        plan.target_testers,
        plan.service_days,
        plan.buffer_days,
        plan.terms_version,
        planSnapshotId,
        entitlementReason,
        `promo:${promo.id}`
      ),
      env.DB.prepare(
        `INSERT OR IGNORE INTO order_settlement_receipts (
           id, order_id, user_id, order_flow, source_type, provider, environment,
           provider_payment_id, amount_cents, currency, settled_at
         ) VALUES (?, ?, ?, 'legacy_campaign', 'promo_100', 'promo_100', ?, NULL, 0, ?, ?)`
      ).bind(`osr_leg_${orderId}`, orderId, user.id, environment, plan.currency, ts),
      env.DB.prepare(
        `INSERT OR IGNORE INTO service_entitlements (
           id, order_id, settlement_receipt_id, user_id, source_type, plan_snapshot_id,
           plan_tier, amount_cents, currency, target_testers, service_days, buffer_days,
           terms_version, state, hold_state, revision, granted_at, updated_at
         ) VALUES (?, ?, ?, ?, 'promo_100', ?, ?, 0, ?, ?, ?, ?, ?, 'bound', 'none', 1, ?, ?)`
      ).bind(
        `sent_leg_${orderId}`,
        orderId,
        `osr_leg_${orderId}`,
        user.id,
        planSnapshotId,
        plan.tier,
        plan.currency,
        plan.target_testers,
        plan.service_days,
        plan.buffer_days,
        plan.terms_version,
        ts,
        ts
      ),
      env.DB.prepare(
        `INSERT OR IGNORE INTO entitlement_bindings (
           id, entitlement_id, order_id, campaign_id, application_id, user_id, plan_snapshot_id, bound_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        `ebnd_leg_${orderId}`,
        `sent_leg_${orderId}`,
        orderId,
        camp.id,
        camp.application_id || null,
        user.id,
        planSnapshotId,
        ts
      ),
      env.DB.prepare(
        `INSERT INTO credit_ledger (user_id, campaign_id, order_id, plan_tier, delta, balance_after, reason)
         VALUES (
           ?, ?, ?, ?, 1,
           COALESCE((SELECT SUM(delta) FROM credit_ledger WHERE user_id = ?), 0) + 1,
           ?
         )`
      ).bind(user.id, camp.id, orderId, plan.tier, user.id, ledgerReason),
      env.DB.prepare(
        `UPDATE campaigns
         SET plan_tier = ?,
             price_usd = 0,
             payment_status = 'waived_admin',
             paid_order_id = ?,
             status = 'awaiting_setup',
             onboarding_step = CASE WHEN onboarding_step < 3 THEN 3 ELSE onboarding_step END,
             target_days = ?,
             buffer_days = ?,
             plan_snapshot_id = ?,
             terms_version = ?,
             updated_at = ?
         WHERE id = ? AND user_id = ?`
      ).bind(
        plan.tier,
        orderId,
        plan.service_days,
        plan.buffer_days,
        planSnapshotId,
        plan.terms_version,
        ts,
        camp.id,
        user.id
      )
    ]);
  } catch (err) {
    // Compensate claimed promo count immediately so failed batch never leaks redemption quota!
    await compensatePromoClaim(env, promo.id);

    const errMsg = String(err?.message || err);
    if (errMsg.includes("UNIQUE") || errMsg.includes("CONSTRAINT")) {
      // Check if concurrent duplicate request already committed for the same campaign & promo
      const raced = await env.DB.prepare(
        "SELECT * FROM promo_redemptions WHERE campaign_id = ? LIMIT 1"
      )
        .bind(camp.id)
        .first();
      if (raced && raced.promo_code_id === promo.id && raced.user_id === user.id) {
        return formatRedemptionReceipt(raced, promo.code_hint, { idempotentReplay: true, status: 200 });
      }
      return {
        ok: false,
        status: 409,
        code: "CAMPAIGN_ALREADY_ENTITLED",
        message: "Campaign already holds an entitlement or conflicting redemption."
      };
    }
    throw err;
  }

  // 7. Reserve/commit capacity truthfully (managed_on_demand -> recruiting queue; zero fake testers!)
  const capCommit = await commitOrBlockCapacityOnPayment(
    env,
    {
      order_id: orderId,
      campaign_id: camp.id,
      plan_tier: plan.tier,
      target_countries: targetCountries,
      nowMs
    },
    { actorId: user.id, requestId: reqId }
  );

  // 8. Redacted audit entry (NEVER logs plaintext promo code)
  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "customer",
    eventType: "customer.promo_100_redeemed",
    targetId: camp.id,
    ipAddress: clientIp,
    requestId: reqId,
    metadata: {
      promo_code_id: promo.id,
      code_hint: promo.code_hint,
      order_id: orderId,
      redemption_id: redemptionId,
      plan_tier: plan.tier,
      original_amount_cents: originalAmountCents,
      discount_cents: originalAmountCents,
      final_amount_cents: 0,
      capacity_status: capCommit?.reservation_status || null
    },
    outcome: "success"
  });

  return {
    ok: true,
    status: 201,
    idempotent_replay: false,
    redemption_id: redemptionId,
    promo_code_id: promo.id,
    code_hint: promo.code_hint,
    order_id: orderId,
    campaign_id: camp.id,
    plan_tier: plan.tier,
    plan_snapshot_id: planSnapshotId,
    original_amount_cents: originalAmountCents,
    discount_pct: 100,
    discount_cents: originalAmountCents,
    final_amount_cents: 0,
    currency: plan.currency,
    entitlement_source: "admin_waiver",
    campaign_status: "awaiting_setup",
    capacity_status: capCommit?.reservation_status || "committed",
    redeemed_at: ts,
    next_url: `/app/campaigns/${encodeURIComponent(camp.id)}/setup`
  };
}

// ============================================================================
// Admin: Promo Code Management (GET/POST /api/admin/promos, POST /api/admin/promos/:id/action)
// ============================================================================

export async function listAdminPromos(env) {
  const promosPromise = env.DB.prepare("SELECT * FROM promo_codes ORDER BY created_at DESC LIMIT 200").all();
  const redemptionsPromise = env.DB.prepare(
    `SELECT * FROM (
       SELECT
         pr.id,
         pr.promo_code_id,
         pr.user_id,
         pr.campaign_id,
         pr.order_id,
         pr.plan_tier,
         pr.original_amount_cents,
         pr.discount_pct,
         pr.discount_cents,
         pr.final_amount_cents,
         pr.redeemed_at,
         'legacy_campaign' AS flow,
         pc.code_hint,
         c.app_name,
         c.app_package,
         u.email AS user_email
       FROM promo_redemptions pr
       LEFT JOIN promo_codes pc ON pc.id = pr.promo_code_id
       LEFT JOIN campaigns c ON c.id = pr.campaign_id
       LEFT JOIN users u ON u.id = pr.user_id
       UNION ALL
       SELECT
         opc.id,
         opc.promo_code_id,
         opc.user_id,
         COALESCE(eb.campaign_id, po.campaign_id) AS campaign_id,
         opc.order_id,
         opc.plan_tier,
         opc.original_amount_cents,
         opc.discount_pct,
         opc.discount_cents,
         opc.final_amount_cents,
         opc.redeemed_at,
         'purchase_first_v1' AS flow,
         pc.code_hint,
         c.app_name,
         c.app_package,
         u.email AS user_email
       FROM order_promo_claims opc
       LEFT JOIN promo_codes pc ON pc.id = opc.promo_code_id
       LEFT JOIN payment_orders po ON po.id = opc.order_id
       LEFT JOIN entitlement_bindings eb ON eb.order_id = opc.order_id
       LEFT JOIN campaigns c ON c.id = COALESCE(eb.campaign_id, po.campaign_id)
       LEFT JOIN users u ON u.id = opc.user_id
     )
     ORDER BY redeemed_at DESC
     LIMIT 100`
  )
    .all()
    .catch(() =>
      env.DB.prepare(
        `SELECT pr.*, 'legacy_campaign' AS flow, pc.code_hint, c.app_name, c.app_package, u.email AS user_email
         FROM promo_redemptions pr
         LEFT JOIN promo_codes pc ON pc.id = pr.promo_code_id
         LEFT JOIN campaigns c ON c.id = pr.campaign_id
         LEFT JOIN users u ON u.id = pr.user_id
         ORDER BY pr.redeemed_at DESC
         LIMIT 100`
      ).all()
    );

  const [promosRes, redemptionsRes] = await Promise.all([promosPromise, redemptionsPromise]);

  const promos = (promosRes?.results || []).map(formatPromoDTO);
  const recentRedemptions = (redemptionsRes?.results || []).map((r) => ({
    id: r.id,
    promo_code_id: r.promo_code_id,
    code_hint: r.code_hint || "***",
    flow: r.flow || "legacy_campaign",
    user_id: r.user_id,
    user_email_masked: r.user_email ? maskEmail(r.user_email) : "redacted",
    campaign_id: r.campaign_id || null,
    app_name: r.app_name || null,
    app_package: r.app_package || null,
    order_id: r.order_id,
    plan_tier: r.plan_tier,
    original_amount_cents: Number(r.original_amount_cents || 0),
    discount_pct: Number(r.discount_pct || 100),
    discount_cents: Number(r.discount_cents || 0),
    final_amount_cents: Number(r.final_amount_cents || 0),
    redeemed_at: r.redeemed_at
  }));

  const activeCount = promos.filter((p) => p.status === "active").length;
  const exhaustedCount = promos.filter((p) => p.status === "exhausted").length;
  const totalRedemptions = promos.reduce((acc, p) => acc + p.redeemed_count, 0);

  return {
    ok: true,
    status: 200,
    promos,
    recent_redemptions: recentRedemptions,
    summary: {
      total_codes: promos.length,
      active_count: activeCount,
      exhausted_count: exhaustedCount,
      total_redemptions: totalRedemptions
    },
    as_of: nowIso()
  };
}

export async function createAdminPromo(env, adminUser, input = {}, ctx = {}) {
  const reqId = ctx.requestId || generateRequestId();
  const clientIp = ctx.clientIp || "0.0.0.0";
  const nowMs = Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const ts = nowIso(nowMs);

  const rawCodeInput = typeof input.code === "string" && input.code.trim() ? input.code : null;
  const issuedCode = rawCodeInput ? normalizePromoCode(rawCodeInput) : generatePromoCode();
  if (!issuedCode) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_PROMO_CODE",
      message: "Promo code must be 4..64 uppercase alphanumeric, hyphen, or underscore characters (no emails)."
    };
  }

  const discountPct = input.discount_pct !== undefined ? Number(input.discount_pct) : 100;
  if (!Number.isInteger(discountPct) || discountPct !== 100) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_DISCOUNT_PCT",
      message: "Only 100% promo codes (discount_pct = 100) are supported; partial discounts cannot be redeemed."
    };
  }

  const maxRedemptions = input.max_redemptions !== undefined ? Number(input.max_redemptions) : 1;
  if (!Number.isInteger(maxRedemptions) || maxRedemptions < 1 || maxRedemptions > 10000) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_MAX_REDEMPTIONS",
      message: "max_redemptions must be an integer between 1 and 10000."
    };
  }

  let allowedTiers = [...VALID_TIERS];
  if (input.allowed_tiers !== undefined) {
    if (!Array.isArray(input.allowed_tiers) || input.allowed_tiers.length === 0) {
      return {
        ok: false,
        status: 422,
        code: "INVALID_ALLOWED_TIERS",
        message: "allowed_tiers must be a non-empty array of basic, standard, or premium."
      };
    }
    const dedup = [];
    for (const t of input.allowed_tiers) {
      const norm = String(t || "").trim().toLowerCase();
      if (!VALID_TIER_SET.has(norm)) {
        return {
          ok: false,
          status: 422,
          code: "INVALID_ALLOWED_TIERS",
          message: `Unsupported tier '${String(t).slice(0, 24)}' in allowed_tiers.`
        };
      }
      if (!dedup.includes(norm)) dedup.push(norm);
    }
    allowedTiers = dedup;
  }

  let expiresAt = null;
  if (typeof input.expires_at === "string" && input.expires_at.trim()) {
    const expMs = parseUtcMs(input.expires_at.trim());
    if (!Number.isFinite(expMs)) {
      return {
        ok: false,
        status: 422,
        code: "INVALID_EXPIRES_AT",
        message: "expires_at must be a valid ISO-8601 UTC timestamp."
      };
    }
    if (expMs <= nowMs) {
      return {
        ok: false,
        status: 422,
        code: "EXPIRES_AT_IN_PAST",
        message: "expires_at must be in the future."
      };
    }
    expiresAt = new Date(expMs).toISOString();
  }

  const note = typeof input.note === "string" && input.note.trim() ? input.note.trim().slice(0, 240) : null;
  const reason = typeof input.reason === "string" && input.reason.trim() ? input.reason.trim().slice(0, 240) : null;
  const codeHash = await sha256Hex(issuedCode);
  const codeHint = maskPromoCodeHint(issuedCode);
  const promoId = `prm_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;

  try {
    await env.DB.prepare(
      `INSERT INTO promo_codes (
         id, code_hash, code_hint, discount_pct, allowed_tiers_json,
         max_redemptions, redeemed_count, status, expires_at, note,
         created_by, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, 0, 'active', ?, ?, ?, ?, ?)`
    )
      .bind(
        promoId,
        codeHash,
        codeHint,
        discountPct,
        JSON.stringify(allowedTiers),
        maxRedemptions,
        expiresAt,
        note,
        adminUser.id,
        ts,
        ts
      )
      .run();
  } catch (err) {
    if (String(err?.message || err).includes("UNIQUE")) {
      return {
        ok: false,
        status: 409,
        code: "PROMO_CODE_ALREADY_EXISTS",
        message: "A promo code with that exact code already exists."
      };
    }
    throw err;
  }

  const created = await env.DB.prepare("SELECT * FROM promo_codes WHERE id = ? LIMIT 1")
    .bind(promoId)
    .first();

  await writeRedactedAuditLog(env, {
    userId: adminUser.id,
    actorType: "admin",
    eventType: "admin.promo_created",
    targetId: promoId,
    ipAddress: clientIp,
    requestId: reqId,
    metadata: {
      code_hint: codeHint,
      discount_pct: discountPct,
      allowed_tiers: allowedTiers,
      max_redemptions: maxRedemptions,
      expires_at: expiresAt,
      reason: reason || undefined
    },
    outcome: "success"
  });

  return {
    ok: true,
    status: 201,
    promo: formatPromoDTO(created),
    issued_code: issuedCode
  };
}

export async function handleAdminPromoAction(env, adminUser, promoId, input = {}, ctx = {}) {
  const reqId = ctx.requestId || generateRequestId();
  const clientIp = ctx.clientIp || "0.0.0.0";
  const ts = nowIso(ctx.nowMs);

  const action = typeof input.action === "string" ? input.action.trim().toLowerCase() : "";
  if (action !== "pause" && action !== "activate" && action !== "revoke") {
    return {
      ok: false,
      status: 400,
      code: "INVALID_PROMO_ACTION",
      message: "action must be 'pause', 'activate', or 'revoke'."
    };
  }

  const reason = typeof input.reason === "string" ? input.reason.trim().slice(0, 240) : "";
  if (reason.length < 3) {
    return {
      ok: false,
      status: 400,
      code: "REASON_REQUIRED",
      message: "A clear audit reason (min 3 characters) is required."
    };
  }

  const existing = await env.DB.prepare("SELECT * FROM promo_codes WHERE id = ? LIMIT 1")
    .bind(promoId)
    .first();
  if (!existing) {
    return { ok: false, status: 404, code: "PROMO_NOT_FOUND", message: "Promo code not found." };
  }

  if (action === "activate") {
    if (existing.status === "revoked") {
      return {
        ok: false,
        status: 409,
        code: "PROMO_REVOKED_IMMUTABLE",
        message: "Revoked promo codes cannot be reactivated."
      };
    }
    if (existing.status === "exhausted" || Number(existing.redeemed_count) >= Number(existing.max_redemptions)) {
      return {
        ok: false,
        status: 409,
        code: "PROMO_EXHAUSTED",
        message: "Exhausted promo codes cannot be reactivated."
      };
    }
  }

  const nextStatus = action === "pause" ? "paused" : action === "revoke" ? "revoked" : "active";

  await env.DB.prepare("UPDATE promo_codes SET status = ?, updated_at = ? WHERE id = ?")
    .bind(nextStatus, ts, promoId)
    .run();

  const updated = await env.DB.prepare("SELECT * FROM promo_codes WHERE id = ? LIMIT 1")
    .bind(promoId)
    .first();

  await writeRedactedAuditLog(env, {
    userId: adminUser.id,
    actorType: "admin",
    eventType: `admin.promo_${action}`,
    targetId: promoId,
    ipAddress: clientIp,
    requestId: reqId,
    metadata: {
      code_hint: existing.code_hint,
      from_status: existing.status,
      to_status: nextStatus,
      reason
    },
    outcome: "success"
  });

  return {
    ok: true,
    status: 200,
    promo: formatPromoDTO(updated)
  };
}
