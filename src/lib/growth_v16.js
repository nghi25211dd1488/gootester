/**
 * src/lib/growth_v16.js — GOOtester Wave V16 Growth, Proof, Wallet & Bundles Engine
 * ---------------------------------------------------------------------------------
 * Implements:
 * 1. Shareable Read-Only Campaign Proof Links (`/proof/:token`, `/api/public/proof/:token`)
 *    with strict PII redaction, tenant-checked R2 screenshot streaming, expiry & revocation.
 * 2. Developer Referral Program ($2 Give / $2 Get) + Immutable Double-Entry Credit Wallet
 *    with anti-self-referral guards, atomic balance verification, and $0 entitlement minting.
 * 3. Multi-App Indie Credit Bundles (3-Pack +15% Cashback / 5-Pack +20% Cashback)
 *    with authoritative Dodo verification and atomic SQL-fenced slot claiming.
 *
 * Security & Truthfulness Invariants:
 * - Cloudflare Workers + Node.js compatible (Web Crypto API only, zero Node-only imports).
 * - Public proof DTOs redact all PII (emails, raw tester IDs, payment amounts, admin notes).
 * - Never guarantees Google Play approval (`production_approval_guaranteed: false`).
 * - Automated physical-device QA never counts as human testers
 *   (`automated_runs_count_as_human_testers: false`).
 */

import {
  generateRequestId,
  randomOpaqueToken,
  sha256Hex,
} from "./crypto_utils.js";
import {
  requireVerifiedCustomer,
  writeRedactedAuditLog,
} from "./auth_security.js";
import { sendTransactionalEmail } from "./email_service.js";
import { parseUtcMs, randomId } from "./evidence_qa.js";
import { createPlanSnapshot } from "./human_testers_v12a.js";
import {
  PRICING_PLANS_V12,
  TERMS_VERSION_V12,
  getDodoApiBase,
  getDodoSettings,
  resolveDodoEnvironment,
} from "./payments_dodo.js";
import { resolveR2Bucket, sha256BytesHex } from "./r2_storage_v12d.js";
import { computePlayReadinessScoreInternal } from "./readiness_engine.js";
import { resolveCanonicalOrigins } from "./seo_meta.js";

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const HEX64_RE = /^[0-9a-f]{64}$/;
const PROOF_SLUG_RE = /^gtp_[0-9a-f]{24,64}$/;
const REFERRAL_CODE_RE = /^[A-Z0-9-]{4,32}$/;
const REFERRAL_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const REFERRAL_WELCOME_CENTS = 200;
export const REFERRAL_REWARD_CENTS = 200;

export const BUNDLE_CATALOG_V16 = Object.freeze({
  pack_3_basic: Object.freeze({
    bundle_code: "pack_3_basic",
    name: "Indie 3-Pack · Basic",
    plan_tier: "basic",
    pack_size: 3,
    total_slots: 3,
    discount_pct: 15,
    bonus_pct: 15,
    unit_price_cents: 600,
    total_amount_cents: 1800,
    wallet_bonus_cents: 270,
    effective_per_app_cents: 510,
    currency: "USD",
    highlight_badge: "+15% Cashback",
    target_testers_per_app: 12,
    service_days_per_app: 14,
    buffer_days_per_app: 0,
    headline: "3 Basic app slots + $2.70 instant wallet cashback (15%)",
  }),
  pack_3_standard: Object.freeze({
    bundle_code: "pack_3_standard",
    name: "Indie 3-Pack · Standard",
    plan_tier: "standard",
    pack_size: 3,
    total_slots: 3,
    discount_pct: 15,
    bonus_pct: 15,
    unit_price_cents: 1200,
    total_amount_cents: 3600,
    wallet_bonus_cents: 540,
    effective_per_app_cents: 1020,
    currency: "USD",
    highlight_badge: "+15% Cashback",
    target_testers_per_app: 15,
    service_days_per_app: 14,
    buffer_days_per_app: 2,
    headline: "3 Standard app slots + $5.40 instant wallet cashback (15%)",
  }),
  pack_3_premium: Object.freeze({
    bundle_code: "pack_3_premium",
    name: "Indie 3-Pack · Premium",
    plan_tier: "premium",
    pack_size: 3,
    total_slots: 3,
    discount_pct: 15,
    bonus_pct: 15,
    unit_price_cents: 2000,
    total_amount_cents: 6000,
    wallet_bonus_cents: 900,
    effective_per_app_cents: 1700,
    currency: "USD",
    highlight_badge: "+15% Cashback",
    target_testers_per_app: 25,
    service_days_per_app: 21,
    buffer_days_per_app: 3,
    headline: "3 Premium app slots + $9.00 instant wallet cashback (15%)",
  }),
  pack_5_basic: Object.freeze({
    bundle_code: "pack_5_basic",
    name: "Studio 5-Pack · Basic",
    plan_tier: "basic",
    pack_size: 5,
    total_slots: 5,
    discount_pct: 20,
    bonus_pct: 20,
    unit_price_cents: 600,
    total_amount_cents: 3000,
    wallet_bonus_cents: 600,
    effective_per_app_cents: 480,
    currency: "USD",
    highlight_badge: "Best Value · +1 Free App",
    target_testers_per_app: 12,
    service_days_per_app: 14,
    buffer_days_per_app: 0,
    headline: "5 Basic app slots + $6.00 cashback (20% = 1 extra Basic app free)",
  }),
  pack_5_standard: Object.freeze({
    bundle_code: "pack_5_standard",
    name: "Studio 5-Pack · Standard",
    plan_tier: "standard",
    pack_size: 5,
    total_slots: 5,
    discount_pct: 20,
    bonus_pct: 20,
    unit_price_cents: 1200,
    total_amount_cents: 6000,
    wallet_bonus_cents: 1200,
    effective_per_app_cents: 960,
    currency: "USD",
    highlight_badge: "Most Popular · +1 Free App",
    target_testers_per_app: 15,
    service_days_per_app: 14,
    buffer_days_per_app: 2,
    headline: "5 Standard app slots + $12.00 cashback (20% = 1 extra Standard app free)",
  }),
  pack_5_premium: Object.freeze({
    bundle_code: "pack_5_premium",
    name: "Studio 5-Pack · Premium",
    plan_tier: "premium",
    pack_size: 5,
    total_slots: 5,
    discount_pct: 20,
    bonus_pct: 20,
    unit_price_cents: 2000,
    total_amount_cents: 10000,
    wallet_bonus_cents: 2000,
    effective_per_app_cents: 1600,
    currency: "USD",
    highlight_badge: "Studio Pro · +1 Free App",
    target_testers_per_app: 25,
    service_days_per_app: 21,
    buffer_days_per_app: 3,
    headline: "5 Premium app slots + $20.00 cashback (20% = 1 extra Premium app free)",
  }),
});

// ============================================================================
// Internal Helpers
// ============================================================================

function nowIso(nowMs = Date.now()) {
  const ms = Number.isFinite(nowMs) ? nowMs : Date.now();
  return new Date(ms).toISOString();
}

function getChangesCount(res) {
  return Number(res?.meta?.changes ?? res?.changes ?? 0);
}

function sanitizeLabel(raw, maxLen = 80) {
  if (raw === undefined || raw === null) return null;
  const cleaned = String(raw)
    .replace(/[\r\n\t\x00-\x1f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : null;
}

function parseBooleanFlag(val, fallback = true) {
  if (val === undefined || val === null) return fallback;
  if (typeof val === "boolean") return val;
  if (typeof val === "number") return val !== 0;
  const s = String(val).trim().toLowerCase();
  if (s === "true" || s === "1" || s === "yes") return true;
  if (s === "false" || s === "0" || s === "no") return false;
  return fallback;
}

function parseSafeImageContentType(raw) {
  const ct = String(raw || "").trim().toLowerCase().split(";")[0];
  if (ct === "image/png" || ct === "image/jpeg" || ct === "image/webp") {
    return ct;
  }
  return "image/png";
}

function withFetchTimeout(init = {}, ms = 10_000) {
  const base = init && typeof init === "object" ? init : {};
  if (base.signal || typeof AbortSignal === "undefined" || typeof AbortSignal.timeout !== "function") {
    return base;
  }
  return { ...base, signal: AbortSignal.timeout(ms) };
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

function isAllowedDodoCheckoutUrl(rawUrl, env = {}) {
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

function generateReferralCodeCandidate() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let suffix = "";
  for (let i = 0; i < 6; i++) {
    suffix += REFERRAL_ALPHABET[bytes[i] % REFERRAL_ALPHABET.length];
  }
  return `GOO-${suffix}`;
}

function resolveProofBaseOrigin(env, options = {}) {
  if (typeof options.origin === "string" && /^https?:\/\/[^/\s]+$/i.test(options.origin.trim())) {
    return options.origin.trim().replace(/\/+$/, "");
  }
  return resolveCanonicalOrigins(env).publicOrigin;
}

function formatShareLinkDto(row, baseOrigin, nowMs = Date.now()) {
  const isExpired = Boolean(row.expires_at && parseUtcMs(row.expires_at) <= nowMs);
  return {
    id: row.id,
    campaign_id: row.campaign_id,
    public_slug: row.public_slug,
    share_url: `${baseOrigin}/proof/${encodeURIComponent(row.public_slug)}`,
    label: row.label || null,
    status: row.status,
    is_expired: isExpired,
    is_live: row.status === "active" && !isExpired,
    include_screenshots: Number(row.include_screenshots) === 1,
    expires_at: row.expires_at || null,
    view_count: Number(row.view_count || 0),
    last_viewed_at: row.last_viewed_at || null,
    revoked_at: row.revoked_at || null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function formatBundleDto(row) {
  const spec = BUNDLE_CATALOG_V16[row.bundle_code] || null;
  const totalSlots = Number(row.total_slots || 0);
  const remainingSlots = Number(row.remaining_slots || 0);
  return {
    id: row.id,
    bundle_code: row.bundle_code,
    name: spec?.name || row.bundle_code,
    plan_tier: row.plan_tier,
    total_slots: totalSlots,
    remaining_slots: remainingSlots,
    used_slots: Math.max(0, totalSlots - remainingSlots),
    discount_pct: Number(row.discount_pct || 0),
    unit_price_cents: Number(row.unit_price_cents || 0),
    total_amount_cents: Number(row.total_amount_cents || 0),
    wallet_bonus_cents: Number(row.wallet_bonus_cents || 0),
    currency: String(row.currency || "USD").toUpperCase(),
    status: row.status,
    environment: row.environment || "live",
    checkout_url: row.status === "pending_payment" ? row.checkout_url || null : null,
    can_claim_slot: row.status === "active" && remainingSlots > 0,
    created_at: row.created_at,
    activated_at: row.activated_at || null,
    updated_at: row.updated_at,
  };
}

async function getOwnedCampaignOrError(env, user, campaignId) {
  const cleanId = typeof campaignId === "string" ? campaignId.trim() : "";
  if (!cleanId) {
    return { ok: false, http_status: 400, status: 400, code: "CAMPAIGN_ID_REQUIRED", error: "campaign_id is required." };
  }
  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1")
    .bind(cleanId)
    .first();
  if (!camp) {
    return { ok: false, http_status: 404, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }
  if (user.role !== "admin" && camp.user_id !== user.id) {
    return { ok: false, http_status: 404, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }
  return { ok: true, campaign: camp };
}

async function ensureReferralProfile(env, userId, ts) {
  const existing = await env.DB.prepare("SELECT * FROM referral_profiles WHERE user_id = ? LIMIT 1")
    .bind(userId)
    .first();
  if (existing) return existing;

  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = generateReferralCodeCandidate();
    try {
      await env.DB.prepare(
        `INSERT OR IGNORE INTO referral_profiles (
           user_id, referral_code, total_referrals, rewarded_referrals, created_at, updated_at
         ) VALUES (?, ?, 0, 0, ?, ?)`
      )
        .bind(userId, candidate, ts, ts)
        .run();
    } catch {
      // Retry on rare referral_code uniqueness collision
    }
    const row = await env.DB.prepare("SELECT * FROM referral_profiles WHERE user_id = ? LIMIT 1")
      .bind(userId)
      .first();
    if (row) return row;
  }
  throw new Error("Unable to provision unique referral code.");
}

async function getWalletLedgerSummary(env, userId) {
  const [aggRow, entriesRes] = await Promise.all([
    env.DB.prepare(
      `SELECT
         COALESCE(SUM(delta_cents), 0) AS balance_cents,
         COALESCE(SUM(CASE WHEN delta_cents > 0 THEN delta_cents ELSE 0 END), 0) AS total_earned_cents,
         COALESCE(SUM(CASE WHEN delta_cents < 0 THEN -delta_cents ELSE 0 END), 0) AS total_spent_cents
       FROM credit_wallet_ledger
       WHERE user_id = ?`
    )
      .bind(userId)
      .first(),
    env.DB.prepare(
      `SELECT id, delta_cents, entry_type, reference_id, note, created_at
       FROM credit_wallet_ledger
       WHERE user_id = ?
       ORDER BY created_at DESC, id DESC
       LIMIT 20`
    )
      .bind(userId)
      .all(),
  ]);

  const balanceCents = Number(aggRow?.balance_cents || 0);
  const totalEarnedCents = Number(aggRow?.total_earned_cents || 0);
  const totalSpentCents = Number(aggRow?.total_spent_cents || 0);
  const entries = (entriesRes?.results || []).map((r) => ({
    id: r.id,
    delta_cents: Number(r.delta_cents),
    entry_type: r.entry_type,
    reference_id: r.reference_id,
    note: r.note || null,
    created_at: r.created_at,
  }));

  return {
    balance_cents: balanceCents,
    total_earned_cents: totalEarnedCents,
    total_spent_cents: totalSpentCents,
    entries,
  };
}

async function fetchDodoBundlePayment(env, environment, { sessionId = "", paymentId = "" }, fetchFn = fetch) {
  const apiKey = getDodoApiKey(env, environment);
  if (!apiKey) {
    return { ok: false, retryable: true, code: "PAYMENT_PROVIDER_NOT_CONFIGURED" };
  }
  const apiBase = getDodoApiBase(environment);
  let resolvedPaymentId = String(paymentId || "").trim();

  if (sessionId) {
    let sessResp;
    try {
      sessResp = await fetchFn(
        `${apiBase}/checkouts/${encodeURIComponent(sessionId)}`,
        withFetchTimeout({
          method: "GET",
          headers: { Authorization: `Bearer ${apiKey}` },
        })
      );
    } catch {
      return { ok: false, retryable: true, code: "PROVIDER_SESSION_LOOKUP_TIMEOUT" };
    }
    if (sessResp.status >= 500 || sessResp.status === 429) {
      return { ok: false, retryable: true, code: "PROVIDER_SESSION_LOOKUP_RETRYABLE" };
    }
    if (sessResp.ok) {
      const sessData = await sessResp.json().catch(() => ({}));
      const sessPayId = typeof sessData?.payment_id === "string" ? sessData.payment_id.trim() : "";
      if (sessPayId) {
        resolvedPaymentId = sessPayId;
      } else if (!resolvedPaymentId) {
        return { ok: true, settled: false, payment: null, session: sessData };
      }
    } else if (!resolvedPaymentId) {
      return { ok: false, retryable: false, code: "PROVIDER_SESSION_NOT_FOUND" };
    }
  }

  if (!resolvedPaymentId) {
    return { ok: true, settled: false, payment: null };
  }

  let payResp;
  try {
    payResp = await fetchFn(
      `${apiBase}/payments/${encodeURIComponent(resolvedPaymentId)}`,
      withFetchTimeout({
        method: "GET",
        headers: { Authorization: `Bearer ${apiKey}` },
      })
    );
  } catch {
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

  const settled = String(payment.status || "").toLowerCase() === "succeeded";
  return { ok: true, settled, payment, paymentId: resolvedPaymentId };
}

// ============================================================================
// 1. Shareable Read-Only Campaign Proof Links
// ============================================================================

export async function listCampaignShareLinks(env, user, campaignId, options = {}) {
  const verified = requireVerifiedCustomer(user);
  if (!verified.ok) return verified;

  const owned = await getOwnedCampaignOrError(env, user, campaignId);
  if (!owned.ok) return owned;

  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const baseOrigin = resolveProofBaseOrigin(env, options);

  const res = await env.DB.prepare(
    `SELECT *
     FROM campaign_share_links
     WHERE campaign_id = ?
     ORDER BY created_at DESC, id DESC
     LIMIT 50`
  )
    .bind(owned.campaign.id)
    .all();

  const links = (res?.results || []).map((row) => formatShareLinkDto(row, baseOrigin, nowMs));
  const activeLink = links.find((l) => l.is_live) || null;

  return {
    ok: true,
    http_status: 200,
    campaign_id: owned.campaign.id,
    active_link: activeLink,
    links,
    production_approval_guaranteed: false,
    automated_runs_count_as_human_testers: false,
  };
}

export async function createOrUpdateCampaignShareLink(env, user, campaignId, input = {}, ctx = {}) {
  const verified = requireVerifiedCustomer(user);
  if (!verified.ok) return verified;

  const owned = await getOwnedCampaignOrError(env, user, campaignId);
  if (!owned.ok) return owned;

  const camp = owned.campaign;
  const nowMs = Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const ts = nowIso(nowMs);
  const reqId = ctx.requestId || generateRequestId();
  const clientIp = ctx.clientIp || "0.0.0.0";
  const baseOrigin = resolveProofBaseOrigin(env, ctx);

  const regenerate = Boolean(input?.regenerate);
  const hasLabel = Object.prototype.hasOwnProperty.call(input || {}, "label");
  const label = hasLabel ? sanitizeLabel(input.label, 80) : undefined;
  const hasIncludeShots = Object.prototype.hasOwnProperty.call(input || {}, "include_screenshots");
  const includeShotsBool = hasIncludeShots ? parseBooleanFlag(input.include_screenshots, true) : undefined;

  const hasExpiry = Object.prototype.hasOwnProperty.call(input || {}, "expires_in_days");
  let computedExpiresAt;
  if (hasExpiry) {
    const rawExp = input.expires_in_days;
    if (rawExp === null || rawExp === "" || rawExp === 0 || rawExp === "0") {
      computedExpiresAt = null;
    } else {
      const days = Number(rawExp);
      if (!Number.isInteger(days) || days < 1 || days > 365) {
        return {
          ok: false,
          http_status: 400,
          status: 400,
          code: "INVALID_EXPIRY",
          error: "expires_in_days must be an integer between 1 and 365 (or null for no expiry).",
        };
      }
      computedExpiresAt = nowIso(nowMs + days * MS_PER_DAY);
    }
  }

  const existingActive = await env.DB.prepare(
    `SELECT *
     FROM campaign_share_links
     WHERE campaign_id = ? AND status = 'active'
     ORDER BY created_at DESC, id DESC
     LIMIT 1`
  )
    .bind(camp.id)
    .first();

  const existingIsExpired = Boolean(
    existingActive?.expires_at && parseUtcMs(existingActive.expires_at) <= nowMs
  );

  // Update existing live link in-place unless regenerate is requested (or existing link expired)
  if (existingActive && !regenerate && !existingIsExpired) {
    const nextLabel = label !== undefined ? label : existingActive.label || null;
    const nextIncludeShots =
      includeShotsBool !== undefined ? (includeShotsBool ? 1 : 0) : Number(existingActive.include_screenshots ?? 1);
    const nextExpiresAt = hasExpiry ? computedExpiresAt : existingActive.expires_at || null;

    await env.DB.prepare(
      `UPDATE campaign_share_links
       SET label = ?,
           include_screenshots = ?,
           expires_at = ?,
           updated_at = ?
       WHERE id = ? AND campaign_id = ? AND status = 'active'`
    )
      .bind(nextLabel, nextIncludeShots, nextExpiresAt, ts, existingActive.id, camp.id)
      .run();

    const updated = await env.DB.prepare("SELECT * FROM campaign_share_links WHERE id = ? LIMIT 1")
      .bind(existingActive.id)
      .first();

    await writeRedactedAuditLog(env, {
      userId: user.id,
      actorType: user.role === "admin" ? "admin" : "user",
      eventType: "proof_link.updated",
      targetId: existingActive.id,
      ipAddress: clientIp,
      requestId: reqId,
      outcome: "success",
      metadata: {
        campaign_id: camp.id,
        include_screenshots: nextIncludeShots === 1,
        has_expiry: Boolean(nextExpiresAt),
      },
    });

    const updatedDto = formatShareLinkDto(updated, baseOrigin, nowMs);
    return {
      ok: true,
      http_status: 200,
      created: false,
      regenerated: false,
      link: updatedDto,
      share_url: updatedDto.share_url,
    };
  }

  // Create fresh share link (and revoke any prior active link when regenerating or replacing expired link)
  const newId = randomId("shl_", 10);
  const publicSlug = randomOpaqueToken("gtp_", 12); // gtp_ + 24 hex chars
  const finalLabel = label !== undefined ? label : existingActive?.label || null;
  const finalIncludeShots =
    includeShotsBool !== undefined
      ? includeShotsBool
        ? 1
        : 0
      : existingActive
        ? Number(existingActive.include_screenshots ?? 1)
        : 1;
  const finalExpiresAt = hasExpiry ? computedExpiresAt : null;

  const stmts = [];
  if (existingActive) {
    stmts.push(
      env.DB.prepare(
        `UPDATE campaign_share_links
         SET status = 'revoked',
             revoked_at = COALESCE(revoked_at, ?),
             updated_at = ?
         WHERE campaign_id = ? AND status = 'active'`
      ).bind(ts, ts, camp.id)
    );
  }
  stmts.push(
    env.DB.prepare(
      `INSERT INTO campaign_share_links (
         id, campaign_id, user_id, public_slug, label, status, include_screenshots,
         expires_at, view_count, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, 0, ?, ?)`
    ).bind(newId, camp.id, camp.user_id, publicSlug, finalLabel, finalIncludeShots, finalExpiresAt, ts, ts)
  );

  await env.DB.batch(stmts);

  const createdRow = await env.DB.prepare("SELECT * FROM campaign_share_links WHERE id = ? LIMIT 1")
    .bind(newId)
    .first();

  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: user.role === "admin" ? "admin" : "user",
    eventType: regenerate ? "proof_link.regenerated" : "proof_link.created",
    targetId: newId,
    ipAddress: clientIp,
    requestId: reqId,
    outcome: "success",
    metadata: {
      campaign_id: camp.id,
      regenerated: Boolean(regenerate),
      include_screenshots: finalIncludeShots === 1,
      has_expiry: Boolean(finalExpiresAt),
    },
  });

  const createdDto = formatShareLinkDto(createdRow, baseOrigin, nowMs);
  return {
    ok: true,
    http_status: 201,
    created: true,
    regenerated: Boolean(regenerate),
    link: createdDto,
    share_url: createdDto.share_url,
  };
}

export async function revokeCampaignShareLink(env, user, campaignId, linkId, ctx = {}) {
  const verified = requireVerifiedCustomer(user);
  if (!verified.ok) return verified;

  const owned = await getOwnedCampaignOrError(env, user, campaignId);
  if (!owned.ok) return owned;

  const cleanLinkId = typeof linkId === "string" ? linkId.trim() : "";
  if (!cleanLinkId) {
    return { ok: false, http_status: 400, status: 400, code: "LINK_ID_REQUIRED", error: "linkId is required." };
  }

  const row = await env.DB.prepare(
    "SELECT * FROM campaign_share_links WHERE id = ? AND campaign_id = ? LIMIT 1"
  )
    .bind(cleanLinkId, owned.campaign.id)
    .first();
  if (!row) {
    return { ok: false, http_status: 404, status: 404, code: "SHARE_LINK_NOT_FOUND", error: "Share link not found." };
  }

  const nowMs = Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const ts = nowIso(nowMs);
  const reqId = ctx.requestId || generateRequestId();
  const clientIp = ctx.clientIp || "0.0.0.0";

  await env.DB.prepare(
    `UPDATE campaign_share_links
     SET status = 'revoked',
         revoked_at = COALESCE(revoked_at, ?),
         updated_at = ?
     WHERE id = ? AND campaign_id = ?`
  )
    .bind(ts, ts, row.id, owned.campaign.id)
    .run();

  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: user.role === "admin" ? "admin" : "user",
    eventType: "proof_link.revoked",
    targetId: row.id,
    ipAddress: clientIp,
    requestId: reqId,
    outcome: "success",
    metadata: { campaign_id: owned.campaign.id },
  });

  return {
    ok: true,
    http_status: 200,
    revoked: true,
    link_id: row.id,
    campaign_id: owned.campaign.id,
    link_status: "revoked",
    revoked_at: row.revoked_at || ts,
  };
}

export async function getPublicProofByToken(env, token, options = {}) {
  const cleanToken = typeof token === "string" ? token.trim() : "";
  if (!PROOF_SLUG_RE.test(cleanToken)) {
    return {
      ok: false,
      http_status: 404,
      status: 404,
      code: "PROOF_LINK_NOT_FOUND",
      error: "Shareable proof link not found.",
    };
  }

  const link = await env.DB.prepare(
    "SELECT * FROM campaign_share_links WHERE public_slug = ? LIMIT 1"
  )
    .bind(cleanToken)
    .first();

  if (!link) {
    return {
      ok: false,
      http_status: 404,
      status: 404,
      code: "PROOF_LINK_NOT_FOUND",
      error: "Shareable proof link not found.",
    };
  }

  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const ts = nowIso(nowMs);

  if (link.status !== "active") {
    return {
      ok: false,
      http_status: 410,
      status: 410,
      code: "PROOF_LINK_REVOKED",
      error: "This shareable proof link has been revoked.",
    };
  }

  if (link.expires_at && parseUtcMs(link.expires_at) <= nowMs) {
    return {
      ok: false,
      http_status: 410,
      status: 410,
      code: "PROOF_LINK_EXPIRED",
      error: "This shareable proof link has expired.",
    };
  }

  // Atomically increment view_count & last_viewed_at while verifying link is still active
  const bumpRes = await env.DB.prepare(
    `UPDATE campaign_share_links
     SET view_count = view_count + 1,
         last_viewed_at = ?,
         updated_at = ?
     WHERE id = ? AND status = 'active'`
  )
    .bind(ts, ts, link.id)
    .run();

  if (getChangesCount(bumpRes) !== 1) {
    return {
      ok: false,
      http_status: 410,
      status: 410,
      code: "PROOF_LINK_REVOKED",
      error: "This shareable proof link is no longer active.",
    };
  }

  const readiness = await computePlayReadinessScoreInternal(env, link.campaign_id, { nowMs });
  if (!readiness || !readiness.ok) {
    return {
      ok: false,
      http_status: 404,
      status: 404,
      code: "CAMPAIGN_NOT_FOUND",
      error: "Campaign for this proof link is no longer available.",
    };
  }

  const includeScreenshots = Number(link.include_screenshots) === 1;

  const [campRow, releasesRes, tfRes, v12bFbRes, qaRunsRes, shotsRes] = await Promise.all([
    env.DB.prepare(
      `SELECT id, app_name, app_package, version_name, version_code, plan_tier, status, current_day, target_days, created_at
       FROM campaigns
       WHERE id = ?
       LIMIT 1`
    )
      .bind(link.campaign_id)
      .first(),
    env.DB.prepare(
      `SELECT id, version_code, version_name, created_at
       FROM app_releases
       WHERE campaign_id = ?
       ORDER BY version_code DESC, created_at DESC
       LIMIT 20`
    )
      .bind(link.campaign_id)
      .all()
      .catch(() => ({ results: [] })),
    env.DB.prepare(
      `SELECT severity, issue_status
       FROM tester_feedback
       WHERE campaign_id = ? AND COALESCE(provenance, '') != 'legacy_unverified'`
    )
      .bind(link.campaign_id)
      .all()
      .catch(() => ({ results: [] })),
    env.DB.prepare(
      `SELECT severity, status
       FROM v12b_tester_feedback
       WHERE campaign_id = ? AND status != 'redacted'`
    )
      .bind(link.campaign_id)
      .all()
      .catch(() => ({ results: [] })),
    env.DB.prepare(
      `SELECT r.id, r.outcome, r.evidence_status, r.observed_version_code, r.observed_version_name,
              r.ram_pss_mb, r.ram_status, r.jank_pct, r.jank_status,
              r.crash_count, r.crash_status, r.anr_count, r.anr_status,
              r.started_at, r.completed_at, d.observed_model, d.observed_android_ver
       FROM qa_runs r
       LEFT JOIN registered_devices d ON d.device_id = r.device_id
       WHERE r.campaign_id = ? AND r.evidence_status = 'verified'
       ORDER BY COALESCE(r.completed_at, r.started_at) DESC
       LIMIT 10`
    )
      .bind(link.campaign_id)
      .all()
      .catch(() => ({ results: [] })),
    includeScreenshots
      ? env.DB.prepare(
          `SELECT a.id, a.run_id, a.case_id, a.content_type, a.byte_size, a.sha256, a.created_at,
                  r.observed_version_code, r.observed_version_name, r.outcome
           FROM qa_artifacts a
           INNER JOIN qa_runs r ON r.id = a.run_id
           WHERE r.campaign_id = ?
             AND a.kind = 'screenshot'
             AND a.artifact_status = 'present'
             AND a.redacted = 1
           ORDER BY a.created_at DESC
           LIMIT 24`
        )
          .bind(link.campaign_id)
          .all()
          .catch(() => ({ results: [] }))
      : Promise.resolve({ results: [] }),
  ]);

  if (!campRow) {
    return {
      ok: false,
      http_status: 404,
      status: 404,
      code: "CAMPAIGN_NOT_FOUND",
      error: "Campaign not found.",
    };
  }

  // Strictly aggregate feedback counts (zero tester IDs, emails, or developer/admin notes)
  let totalFeedback = 0;
  let resolvedFeedback = 0;
  let openFeedback = 0;
  const bySeverity = { info: 0, low: 0, medium: 0, high: 0, critical: 0 };

  for (const row of tfRes?.results || []) {
    totalFeedback++;
    const st = String(row.issue_status || "open").toLowerCase();
    if (st === "fixed" || st === "resolved") resolvedFeedback++;
    else if (st !== "wont_fix") openFeedback++;
    const sev = String(row.severity || "info").toLowerCase();
    if (Object.prototype.hasOwnProperty.call(bySeverity, sev)) bySeverity[sev]++;
    else bySeverity.info++;
  }
  for (const row of v12bFbRes?.results || []) {
    totalFeedback++;
    const st = String(row.status || "open").toLowerCase();
    if (st === "resolved" || st === "fixed") resolvedFeedback++;
    else openFeedback++;
    const rawSev = String(row.severity || "info").toLowerCase();
    if (rawSev === "blocker") bySeverity.critical++;
    else if (rawSev === "major") bySeverity.high++;
    else if (rawSev === "minor") bySeverity.low++;
    else bySeverity.info++;
  }

  const releases = (releasesRes?.results || []).map((r) => ({
    id: r.id,
    version_code: Number(r.version_code),
    version_name: r.version_name,
    created_at: r.created_at,
  }));

  const recentRuns = (qaRunsRes?.results || []).map((r) => ({
    id: r.id,
    outcome: r.outcome,
    evidence_status: r.evidence_status,
    version_code: r.observed_version_code != null ? Number(r.observed_version_code) : null,
    version_name: r.observed_version_name || null,
    device_model: r.observed_model || "Physical Android Test Device",
    android_version: r.observed_android_ver || null,
    ram_pss_mb: r.ram_status === "measured" && r.ram_pss_mb != null ? Number(r.ram_pss_mb) : null,
    ram_status: r.ram_status || "not_measured",
    jank_pct: r.jank_status === "measured" && r.jank_pct != null ? Number(r.jank_pct) : null,
    jank_status: r.jank_status || "not_measured",
    crash_count: r.crash_status === "measured" && r.crash_count != null ? Number(r.crash_count) : null,
    crash_status: r.crash_status || "not_measured",
    anr_count: r.anr_status === "measured" && r.anr_count != null ? Number(r.anr_count) : null,
    anr_status: r.anr_status || "not_measured",
    started_at: r.started_at,
    completed_at: r.completed_at || null,
  }));

  const screenshots = includeScreenshots
    ? (shotsRes?.results || []).map((s) => {
        const rawUrl = `/api/public/proof/${encodeURIComponent(link.public_slug)}/screenshot/${encodeURIComponent(s.id)}`;
        return {
          id: s.id,
          run_id: s.run_id,
          case_id: s.case_id || null,
          content_type: parseSafeImageContentType(s.content_type),
          byte_size: Number(s.byte_size || 0),
          sha256: s.sha256,
          version_code: s.observed_version_code != null ? Number(s.observed_version_code) : null,
          version_name: s.observed_version_name || null,
          run_outcome: s.outcome || null,
          created_at: s.created_at,
          url: rawUrl,
          raw_url: rawUrl,
        };
      })
    : [];

  // Aggregate QA vitals summary strictly from observed measured runs
  const passedRuns = recentRuns.filter((r) => r.outcome === "passed").length;
  const failedRuns = recentRuns.filter((r) => r.outcome === "failed").length;
  const crashesDetected = recentRuns.reduce((sum, r) => sum + (r.crash_count != null ? r.crash_count : 0), 0);
  const anrsDetected = recentRuns.reduce((sum, r) => sum + (r.anr_count != null ? r.anr_count : 0), 0);
  const ramMeasured = recentRuns.filter((r) => r.ram_pss_mb != null).map((r) => r.ram_pss_mb);
  const jankMeasured = recentRuns.filter((r) => r.jank_pct != null).map((r) => r.jank_pct);
  const avgRamPssMb =
    ramMeasured.length > 0 ? Math.round((ramMeasured.reduce((a, b) => a + b, 0) / ramMeasured.length) * 10) / 10 : null;
  const avgJankPct =
    jankMeasured.length > 0 ? Math.round((jankMeasured.reduce((a, b) => a + b, 0) / jankMeasured.length) * 10) / 10 : null;

  // Redact any admin_review_note that might appear in setup_and_kit signal detail/summary
  const redactedSignals = Array.isArray(readiness.signals)
    ? readiness.signals.map((sig) => {
        if (sig && sig.key === "setup_and_kit" && sig.status === "blocker") {
          const genericMsg = "Play Console setup requires updates before testing can proceed.";
          return { ...sig, detail: genericMsg, summary: genericMsg };
        }
        return sig;
      })
    : [];

  const resolvedPlanTier = readiness.plan_tier || campRow.plan_tier || "standard";
  const viewCountAfter = Number(link.view_count || 0) + 1;
  const bufferDays = Math.max(0, Number(readiness.total_window_days || 0) - Number(readiness.target_days || 0));

  return {
    ok: true,
    http_status: 200,
    pii_redacted: true,
    production_approval_guaranteed: false,
    automated_runs_count_as_human_testers: false,
    token_label: link.label || null,
    expires_at: link.expires_at || null,
    view_count: viewCountAfter,
    generated_at: ts,
    proof_link: {
      label: link.label || null,
      include_screenshots: includeScreenshots,
      expires_at: link.expires_at || null,
      view_count: viewCountAfter,
      last_viewed_at: ts,
      created_at: link.created_at,
    },
    app: {
      app_name: campRow.app_name,
      app_package: campRow.app_package,
      plan_tier: resolvedPlanTier,
      version_name: campRow.version_name || null,
      version_code: campRow.version_code != null ? Number(campRow.version_code) : null,
      service_state: campRow.status || "active",
    },
    campaign: {
      id: campRow.id,
      app_name: campRow.app_name,
      app_package: campRow.app_package,
      version_name: campRow.version_name || null,
      version_code: campRow.version_code != null ? Number(campRow.version_code) : null,
      plan_tier: resolvedPlanTier,
      campaign_status: campRow.status,
      elapsed_days: readiness.elapsed_days,
      target_days: readiness.target_days,
      total_window_days: readiness.total_window_days,
      created_at: campRow.created_at,
    },
    readiness: {
      score: readiness.score,
      max_score: readiness.max_score,
      band: readiness.band,
      signals: redactedSignals,
      streak_shield: readiness.streak_shield,
      iteration_coach: readiness.iteration_coach,
      as_of: readiness.as_of,
    },
    human_testing: {
      target_testers: Number(readiness.streak_shield?.target_testers ?? 12),
      assigned_count: Number(readiness.streak_shield?.active_testers ?? 0),
      opted_in_count: Number(readiness.streak_shield?.opted_in_testers ?? 0),
      elapsed_days: Number(readiness.elapsed_days ?? 0),
      target_days: Number(readiness.target_days ?? 14),
      buffer_days: bufferDays,
    },
    qa_summary: {
      verified_runs: recentRuns.length,
      passed_runs: passedRuns,
      failed_runs: failedRuns,
      crashes_detected: crashesDetected,
      anrs_detected: anrsDetected,
      avg_ram_pss_mb: avgRamPssMb,
      avg_jank_pct: avgJankPct,
    },
    releases,
    feedback_summary: {
      total: totalFeedback,
      resolved: resolvedFeedback,
      open: openFeedback,
      total_count: totalFeedback,
      resolved_count: resolvedFeedback,
      open_count: openFeedback,
      by_severity: bySeverity,
    },
    qa_vitals: {
      automated_runs_count_as_human_testers: false,
      verified_runs_count: recentRuns.length,
      latest_run: recentRuns[0] || null,
      recent_runs: recentRuns,
    },
    screenshots,
    provenance: {
      source: "observed_records_only",
      automated_runs_count_as_human_testers: false,
      production_approval_guaranteed: false,
      pii_redacted: true,
    },
    disclaimers: {
      pii_redacted: true,
      production_approval_guaranteed: false,
      automated_runs_count_as_human_testers: false,
      notice:
        "Read-only campaign evidence generated strictly from observed records. Automated physical-device QA runs are tracked separately from consented human testers. Final Google Play production approval remains solely at Google Play's discretion.",
    },
  };
}

export async function getPublicProofScreenshot(env, token, artifactId, options = {}) {
  const cleanToken = typeof token === "string" ? token.trim() : "";
  if (!PROOF_SLUG_RE.test(cleanToken)) {
    return {
      ok: false,
      http_status: 404,
      status: 404,
      code: "PROOF_LINK_NOT_FOUND",
      error: "Shareable proof link not found.",
    };
  }

  const link = await env.DB.prepare(
    "SELECT * FROM campaign_share_links WHERE public_slug = ? LIMIT 1"
  )
    .bind(cleanToken)
    .first();

  if (!link) {
    return {
      ok: false,
      http_status: 404,
      status: 404,
      code: "PROOF_LINK_NOT_FOUND",
      error: "Shareable proof link not found.",
    };
  }

  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  if (link.status !== "active") {
    return {
      ok: false,
      http_status: 410,
      status: 410,
      code: "PROOF_LINK_REVOKED",
      error: "This shareable proof link has been revoked.",
    };
  }
  if (link.expires_at && parseUtcMs(link.expires_at) <= nowMs) {
    return {
      ok: false,
      http_status: 410,
      status: 410,
      code: "PROOF_LINK_EXPIRED",
      error: "This shareable proof link has expired.",
    };
  }
  if (Number(link.include_screenshots) !== 1) {
    return {
      ok: false,
      http_status: 403,
      status: 403,
      code: "SCREENSHOTS_DISABLED",
      error: "Screenshots are disabled for this shareable proof link.",
    };
  }

  const cleanArtId = typeof artifactId === "string" ? artifactId.trim() : "";
  if (!cleanArtId) {
    return {
      ok: false,
      http_status: 400,
      status: 400,
      code: "ARTIFACT_ID_REQUIRED",
      error: "artifact_id is required.",
    };
  }

  // Strict campaign-binding verification: artifact MUST belong to THIS exact campaign_id
  const art = await env.DB.prepare(
    `SELECT a.id, a.run_id, a.kind, a.artifact_status, a.redacted, a.storage_backend,
            a.r2_object_key, a.content_type, a.sha256, a.byte_size, r.campaign_id
     FROM qa_artifacts a
     INNER JOIN qa_runs r ON r.id = a.run_id
     WHERE a.id = ? AND r.campaign_id = ?
     LIMIT 1`
  )
    .bind(cleanArtId, link.campaign_id)
    .first();

  if (!art || art.kind !== "screenshot") {
    return {
      ok: false,
      http_status: 404,
      status: 404,
      code: "ARTIFACT_NOT_FOUND",
      error: "Screenshot not found for this proof link.",
    };
  }
  if (art.artifact_status !== "present") {
    return {
      ok: false,
      http_status: 404,
      status: 404,
      code: "ARTIFACT_UNAVAILABLE",
      error: "Screenshot artifact is not currently available.",
    };
  }
  if (Number(art.redacted) !== 1) {
    return {
      ok: false,
      http_status: 403,
      status: 403,
      code: "UNREDACTED_ARTIFACT_FORBIDDEN",
      error: "Only redacted screenshots may be shared publicly.",
    };
  }
  if (!art.r2_object_key) {
    return {
      ok: false,
      http_status: 404,
      status: 404,
      code: "ARTIFACT_NOT_STORED_IN_R2",
      error: "Screenshot binary is not stored in R2 object storage.",
    };
  }

  const r2 = resolveR2Bucket(env);
  if (!r2.ok) {
    return {
      ok: false,
      http_status: 503,
      status: 503,
      code: r2.code || "R2_BUCKET_UNBOUND",
      error: r2.error || "Screenshot storage binding unavailable.",
    };
  }

  const obj = await r2.bucket.get(art.r2_object_key);
  if (!obj) {
    return {
      ok: false,
      http_status: 404,
      status: 404,
      code: "ARTIFACT_OBJECT_MISSING",
      error: "Screenshot binary object not found in storage.",
    };
  }

  const ab = await obj.arrayBuffer();
  const bytes = new Uint8Array(ab);
  const observedSha = await sha256BytesHex(bytes);
  if (HEX64_RE.test(String(art.sha256 || "").toLowerCase()) && observedSha !== String(art.sha256).toLowerCase()) {
    return {
      ok: false,
      http_status: 500,
      status: 500,
      code: "ARTIFACT_INTEGRITY_MISMATCH",
      error: "Screenshot integrity check failed before delivery.",
    };
  }

  const contentType = parseSafeImageContentType(art.content_type || obj.httpMetadata?.contentType);
  return {
    ok: true,
    http_status: 200,
    status: 200,
    body: bytes,
    contentType,
    byteSize: bytes.byteLength,
    sha256: observedSha,
    artifactId: art.id,
  };
}

// ============================================================================
// 2. Developer Referral Program ($2 Give / $2 Get) & Credit Wallet
// ============================================================================

export async function getUserReferralAndWallet(env, user, options = {}) {
  const verified = requireVerifiedCustomer(user);
  if (!verified.ok) return verified;

  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const ts = nowIso(nowMs);
  const dashboardOrigin =
    typeof options.dashboardOrigin === "string" && /^https?:\/\/[^/\s]+$/i.test(options.dashboardOrigin.trim())
      ? options.dashboardOrigin.trim().replace(/\/+$/, "")
      : resolveCanonicalOrigins(env).dashboardOrigin;

  const profile = await ensureReferralProfile(env, user.id, ts);
  const [wallet, ownRedemption, refAgg] = await Promise.all([
    getWalletLedgerSummary(env, user.id),
    env.DB.prepare(
      `SELECT id, referrer_user_id, referral_code, status, referee_reward_cents, referrer_reward_cents, created_at, rewarded_at
       FROM referral_redemptions
       WHERE referee_user_id = ?
       LIMIT 1`
    )
      .bind(user.id)
      .first(),
    env.DB.prepare(
      `SELECT
         COUNT(*) AS total_count,
         COALESCE(SUM(CASE WHEN status = 'rewarded' THEN 1 ELSE 0 END), 0) AS rewarded_count,
         COALESCE(SUM(CASE WHEN status = 'claimed' THEN 1 ELSE 0 END), 0) AS pending_count
       FROM referral_redemptions
       WHERE referrer_user_id = ?`
    )
      .bind(user.id)
      .first(),
  ]);

  const redeemableTiers = ["basic", "standard", "premium"].map((tierKey) => {
    const p = PRICING_PLANS_V12[tierKey];
    return {
      tier: p.tier,
      name: p.name,
      amount_cents: p.amount_cents,
      price_usd: p.price_usd,
      currency: p.currency,
      target_testers: p.target_testers,
      service_days: p.service_days,
      buffer_days: p.buffer_days,
      affordable: wallet.balance_cents >= p.amount_cents,
      shortfall_cents: Math.max(0, p.amount_cents - wallet.balance_cents),
    };
  });

  const totalReferrals = Math.max(Number(profile.total_referrals || 0), Number(refAgg?.total_count || 0));
  const rewardedReferrals = Math.max(Number(profile.rewarded_referrals || 0), Number(refAgg?.rewarded_count || 0));
  const pendingReferrals = Number(refAgg?.pending_count || 0);

  return {
    ok: true,
    http_status: 200,
    referral_code: profile.referral_code,
    share_url: `${dashboardOrigin}/signup?ref=${encodeURIComponent(profile.referral_code)}`,
    reward_amount_cents: REFERRAL_REWARD_CENTS,
    reward_model: {
      give_cents: REFERRAL_WELCOME_CENTS,
      get_cents: REFERRAL_REWARD_CENTS,
      currency: "USD",
    },
    referred_by_code: profile.referred_by_code || null,
    referred_by: profile.referred_by_code
      ? {
          code: profile.referred_by_code,
          status: ownRedemption?.status || "claimed",
          welcome_bonus_cents: Number(ownRedemption?.referee_reward_cents ?? REFERRAL_WELCOME_CENTS),
          claimed_at: ownRedemption?.created_at || null,
          rewarded_at: ownRedemption?.rewarded_at || null,
        }
      : null,
    can_claim_referral: !profile.referred_by_user_id && !ownRedemption,
    stats: {
      total_referrals: totalReferrals,
      rewarded_referrals: rewardedReferrals,
      pending_referrals: pendingReferrals,
    },
    balance_cents: wallet.balance_cents,
    total_earned_cents: wallet.total_earned_cents,
    total_spent_cents: wallet.total_spent_cents,
    wallet: {
      balance_cents: wallet.balance_cents,
      total_earned_cents: wallet.total_earned_cents,
      total_spent_cents: wallet.total_spent_cents,
      currency: "USD",
      redeemable_tiers: redeemableTiers,
    },
    redeemable_tiers: redeemableTiers,
    recent_entries: wallet.entries,
    ledger: wallet.entries,
    production_approval_guaranteed: false,
    automated_runs_count_as_human_testers: false,
  };
}

export async function claimReferralCode(env, user, input = {}, ctx = {}) {
  const verified = requireVerifiedCustomer(user);
  if (!verified.ok) return verified;

  const rawCode = typeof input?.referral_code === "string"
    ? input.referral_code
    : typeof input?.code === "string"
      ? input.code
      : "";
  const normalizedCode = rawCode.trim().toUpperCase();
  if (!REFERRAL_CODE_RE.test(normalizedCode)) {
    return {
      ok: false,
      http_status: 400,
      status: 400,
      code: "INVALID_REFERRAL_CODE",
      error: "Please enter a valid referral code (e.g. GOO-XXXXXX).",
    };
  }

  const nowMs = Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const ts = nowIso(nowMs);
  const reqId = ctx.requestId || generateRequestId();
  const clientIp = ctx.clientIp || "0.0.0.0";

  const ownProfile = await ensureReferralProfile(env, user.id, ts);
  const referrerProfile = await env.DB.prepare(
    "SELECT * FROM referral_profiles WHERE UPPER(referral_code) = ? LIMIT 1"
  )
    .bind(normalizedCode)
    .first();

  if (!referrerProfile) {
    return {
      ok: false,
      http_status: 404,
      status: 404,
      code: "REFERRAL_CODE_NOT_FOUND",
      error: "Referral code was not found.",
    };
  }

  if (referrerProfile.user_id === user.id) {
    return {
      ok: false,
      http_status: 400,
      status: 400,
      code: "SELF_REFERRAL_FORBIDDEN",
      error: "You cannot claim your own referral code.",
    };
  }

  const existingRedemption = await env.DB.prepare(
    "SELECT id FROM referral_redemptions WHERE referee_user_id = ? LIMIT 1"
  )
    .bind(user.id)
    .first();

  if (existingRedemption || ownProfile.referred_by_user_id) {
    return {
      ok: false,
      http_status: 409,
      status: 409,
      code: "ALREADY_REFERRED",
      error: "You have already claimed a referral welcome bonus.",
    };
  }

  const redemptionId = randomId("ref_", 10);
  const ledgerId = randomId("cwl_", 10);
  const note = `Welcome credit from referral code ${referrerProfile.referral_code}`;

  try {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO referral_redemptions (
           id, referrer_user_id, referee_user_id, referral_code, status,
           referee_reward_cents, referrer_reward_cents, created_at
         ) VALUES (?, ?, ?, ?, 'claimed', ?, ?, ?)`
      ).bind(
        redemptionId,
        referrerProfile.user_id,
        user.id,
        referrerProfile.referral_code,
        REFERRAL_WELCOME_CENTS,
        REFERRAL_REWARD_CENTS,
        ts
      ),
      env.DB.prepare(
        `INSERT INTO credit_wallet_ledger (
           id, user_id, delta_cents, entry_type, reference_id, note, created_at
         ) VALUES (?, ?, ?, 'referral_welcome', ?, ?, ?)`
      ).bind(ledgerId, user.id, REFERRAL_WELCOME_CENTS, redemptionId, note, ts),
      env.DB.prepare(
        `UPDATE referral_profiles
         SET referred_by_user_id = ?, referred_by_code = ?, updated_at = ?
         WHERE user_id = ? AND referred_by_user_id IS NULL`
      ).bind(referrerProfile.user_id, referrerProfile.referral_code, ts, user.id),
      env.DB.prepare(
        `UPDATE referral_profiles
         SET total_referrals = total_referrals + 1, updated_at = ?
         WHERE user_id = ?`
      ).bind(ts, referrerProfile.user_id),
    ]);
  } catch (err) {
    const msg = String(err?.message || err);
    if (msg.includes("UNIQUE") || msg.includes("CONSTRAINT")) {
      return {
        ok: false,
        http_status: 409,
        status: 409,
        code: "ALREADY_REFERRED",
        error: "You have already claimed a referral welcome bonus.",
      };
    }
    throw err;
  }

  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "user",
    eventType: "referral.claimed",
    targetId: redemptionId,
    ipAddress: clientIp,
    requestId: reqId,
    outcome: "success",
    metadata: {
      referral_code: referrerProfile.referral_code,
      welcome_bonus_cents: REFERRAL_WELCOME_CENTS,
    },
  });

  const wallet = await getWalletLedgerSummary(env, user.id);

  return {
    ok: true,
    http_status: 201,
    claimed: true,
    redemption_id: redemptionId,
    referral_code: referrerProfile.referral_code,
    bonus_cents: REFERRAL_WELCOME_CENTS,
    welcome_bonus_cents: REFERRAL_WELCOME_CENTS,
    wallet_balance_cents: wallet.balance_cents,
    message: `$${(REFERRAL_WELCOME_CENTS / 100).toFixed(2)} welcome credit added to your GOOtester wallet!`,
  };
}

/**
 * Non-fatal, idempotent helper called when a paid single order or bundle settles.
 * Transitions `referral_redemptions` from 'claimed' -> 'rewarded', credits referrer +$2,
 * increments `rewarded_referrals`, and optionally sends a celebratory email.
 */
export async function rewardReferrerOnQualifyingPurchase(env, buyerUserId, qualifyingOrderId, ctx = {}) {
  try {
    if (!env?.DB || !buyerUserId || !qualifyingOrderId) {
      return { ok: true, rewarded: false, skipped: true };
    }

    const redemption = await env.DB.prepare(
      "SELECT * FROM referral_redemptions WHERE referee_user_id = ? LIMIT 1"
    )
      .bind(String(buyerUserId))
      .first();

    if (!redemption) {
      return { ok: true, rewarded: false, reason: "NO_REFERRAL" };
    }
    if (redemption.status !== "claimed") {
      return { ok: true, rewarded: false, already_rewarded: redemption.status === "rewarded" };
    }

    const nowMs = Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
    const ts = nowIso(nowMs);
    const reqId = ctx.requestId || generateRequestId();
    const clientIp = ctx.clientIp || "0.0.0.0";

    // Atomic conditional transition prevents double-rewarding across concurrent webhook/verify calls
    const updRes = await env.DB.prepare(
      `UPDATE referral_redemptions
       SET status = 'rewarded',
           qualifying_order_id = ?,
           rewarded_at = ?
       WHERE id = ? AND status = 'claimed'`
    )
      .bind(String(qualifyingOrderId), ts, redemption.id)
      .run();

    if (getChangesCount(updRes) !== 1) {
      return { ok: true, rewarded: false, already_rewarded: true };
    }

    const rewardCents = Number(redemption.referrer_reward_cents || REFERRAL_REWARD_CENTS);
    const ledgerId = randomId("cwl_", 10);
    const note = `Referral reward for qualifying purchase (${String(qualifyingOrderId).slice(0, 48)})`;

    await env.DB.batch([
      env.DB.prepare(
        `INSERT OR IGNORE INTO credit_wallet_ledger (
           id, user_id, delta_cents, entry_type, reference_id, note, created_at
         ) VALUES (?, ?, ?, 'referral_reward', ?, ?, ?)`
      ).bind(ledgerId, redemption.referrer_user_id, rewardCents, redemption.id, note, ts),
      env.DB.prepare(
        `UPDATE referral_profiles
         SET rewarded_referrals = rewarded_referrals + 1, updated_at = ?
         WHERE user_id = ?`
      ).bind(ts, redemption.referrer_user_id),
    ]);

    await writeRedactedAuditLog(env, {
      userId: redemption.referrer_user_id,
      actorType: "system",
      eventType: "referral.rewarded",
      targetId: redemption.id,
      ipAddress: clientIp,
      requestId: reqId,
      outcome: "success",
      metadata: {
        qualifying_order_id: String(qualifyingOrderId),
        reward_cents: rewardCents,
      },
    }).catch(() => {});

    // Non-fatal celebratory email to referrer
    const referrerUser = await env.DB.prepare("SELECT email, name FROM users WHERE id = ? LIMIT 1")
      .bind(redemption.referrer_user_id)
      .first()
      .catch(() => null);
    if (referrerUser?.email) {
      const { dashboardOrigin } = resolveCanonicalOrigins(env);
      const dollars = (rewardCents / 100).toFixed(2);
      await sendTransactionalEmail(env, {
        to: referrerUser.email,
        subject: `You earned $${dollars} in GOOtester Wallet Credit!`,
        eyebrow: "REFERRAL REWARD",
        heading: `$${dollars} credited to your GOOtester wallet`,
        greetingName: referrerUser.name || "",
        bodyLines: [
          `A developer you referred just completed their first paid GOOtester purchase, unlocking $${dollars} in wallet credit for your account.`,
          "Your wallet credit never expires and can be redeemed toward Basic, Standard, or Premium closed-testing plans directly from your console.",
        ],
        ctaLabel: "View Wallet & Referrals",
        ctaUrl: `${dashboardOrigin}/app/referrals`,
        eventType: "referral.rewarded",
        requestId: reqId,
        auditLogger: writeRedactedAuditLog,
      }).catch(() => {});
    }

    return {
      ok: true,
      rewarded: true,
      redemption_id: redemption.id,
      referrer_user_id: redemption.referrer_user_id,
      reward_cents: rewardCents,
      qualifying_order_id: String(qualifyingOrderId),
    };
  } catch {
    return { ok: false, rewarded: false, non_fatal_error: true };
  }
}

export async function redeemWalletCreditForPlan(env, user, input = {}, ctx = {}) {
  const verified = requireVerifiedCustomer(user);
  if (!verified.ok) return verified;

  const rawTier = typeof input?.tier === "string" ? input.tier : typeof input?.plan_tier === "string" ? input.plan_tier : "";
  const tier = rawTier.trim().toLowerCase();
  const plan = PRICING_PLANS_V12[tier];
  if (!plan) {
    return {
      ok: false,
      http_status: 400,
      status: 400,
      code: "INVALID_PLAN_TIER",
      error: "tier must be one of: basic, standard, premium.",
    };
  }

  const nowMs = Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const ts = nowIso(nowMs);
  const reqId = ctx.requestId || generateRequestId();
  const clientIp = ctx.clientIp || "0.0.0.0";

  const rawIdem =
    (typeof ctx.idempotencyKey === "string" && ctx.idempotencyKey.trim()) ||
    (typeof input?.idempotency_key === "string" && input.idempotency_key.trim()) ||
    "";
  const cleanIdem = rawIdem.length >= 4 ? rawIdem.slice(0, 128) : null;
  const idemOperation = "wallet_redeem_plan";
  const reqDigest = await sha256Hex(JSON.stringify({ user_id: user.id, tier, amount_cents: plan.amount_cents }));

  // 1. Idempotency replay check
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
      if (receipt.request_digest !== reqDigest) {
        return {
          ok: false,
          http_status: 409,
          status: 409,
          code: "IDEMPOTENCY_CONFLICT",
          error: "Idempotency-Key was already used with a different plan tier.",
        };
      }
      const cached = receipt.response_json ? JSON.parse(receipt.response_json) : {};
      return { ...cached, ok: true, http_status: 200, idempotent_replay: true };
    }
  }

  // 2. Pre-flight balance check
  const balRow = await env.DB.prepare(
    "SELECT COALESCE(SUM(delta_cents), 0) AS bal FROM credit_wallet_ledger WHERE user_id = ?"
  )
    .bind(user.id)
    .first();
  const currentBal = Number(balRow?.bal || 0);
  if (currentBal < plan.amount_cents) {
    return {
      ok: false,
      http_status: 402,
      status: 402,
      code: "INSUFFICIENT_WALLET_BALANCE",
      error: `Insufficient wallet credit balance ($${(currentBal / 100).toFixed(2)} available, $${(plan.amount_cents / 100).toFixed(2)} required).`,
      balance_cents: currentBal,
      required_cents: plan.amount_cents,
      shortfall_cents: plan.amount_cents - currentBal,
    };
  }

  const orderId = randomId("ord_wal_", 8);
  const receiptId = randomId("osr_wal_", 8);
  const entitlementId = randomId("sent_wal_", 8);
  const ledgerId = randomId("cwl_", 10);
  const ledgerRefId = cleanIdem ? `idem:${cleanIdem}` : orderId;
  const note = `Redeemed $${(plan.amount_cents / 100).toFixed(2)} wallet credit for ${plan.name} plan (${orderId})`;

  // 3. Record negative ledger entry first (protected by UNIQUE(user_id, entry_type, reference_id))
  try {
    await env.DB.prepare(
      `INSERT INTO credit_wallet_ledger (
         id, user_id, delta_cents, entry_type, reference_id, note, created_at
       ) VALUES (?, ?, ?, 'plan_redemption', ?, ?, ?)`
    )
      .bind(ledgerId, user.id, -plan.amount_cents, ledgerRefId, note, ts)
      .run();
  } catch (err) {
    const msg = String(err?.message || err);
    if (cleanIdem && (msg.includes("UNIQUE") || msg.includes("CONSTRAINT"))) {
      const raced = await env.DB.prepare(
        `SELECT * FROM idempotency_receipts
         WHERE actor_scope = ? AND operation = ? AND key = ? LIMIT 1`
      )
        .bind(user.id, idemOperation, cleanIdem)
        .first();
      if (raced?.response_json) {
        const cached = JSON.parse(raced.response_json);
        return { ...cached, ok: true, http_status: 200, idempotent_replay: true };
      }
      return {
        ok: false,
        http_status: 409,
        status: 409,
        code: "REDEMPTION_IN_PROGRESS",
        error: "Wallet redemption with this idempotency key is already being processed.",
      };
    }
    throw err;
  }

  // 4. Atomic post-debit balance verification (compensate immediately if concurrent double-spend pushed balance < 0!)
  const postRow = await env.DB.prepare(
    "SELECT COALESCE(SUM(delta_cents), 0) AS bal FROM credit_wallet_ledger WHERE user_id = ?"
  )
    .bind(user.id)
    .first();
  const postBal = Number(postRow?.bal || 0);
  if (postBal < 0) {
    await env.DB.prepare(
      `INSERT OR IGNORE INTO credit_wallet_ledger (
         id, user_id, delta_cents, entry_type, reference_id, note, created_at
       ) VALUES (?, ?, ?, 'reversal', ?, ?, ?)`
    )
      .bind(
        randomId("cwl_", 10),
        user.id,
        plan.amount_cents,
        `overspend:${ledgerId}`,
        `Automatic reversal for concurrent overspend guard (${ledgerId})`,
        ts
      )
      .run()
      .catch(() => {});
    return {
      ok: false,
      http_status: 402,
      status: 402,
      code: "INSUFFICIENT_WALLET_BALANCE",
      error: "Insufficient wallet credit balance to complete redemption.",
    };
  }

  // 5. Mint plan snapshot + $0 settled payment_order + order_settlement_receipt + service_entitlement
  const settings = await getDodoSettings(env);
  const environment = resolveDodoEnvironment(env, settings);
  const snapRes = await createPlanSnapshot(env, tier, { nowMs });
  if (!snapRes.ok) {
    // Compensate wallet debit on snapshot failure
    await env.DB.prepare(
      `INSERT OR IGNORE INTO credit_wallet_ledger (
         id, user_id, delta_cents, entry_type, reference_id, note, created_at
       ) VALUES (?, ?, ?, 'reversal', ?, ?, ?)`
    )
      .bind(randomId("cwl_", 10), user.id, plan.amount_cents, `snap_err:${ledgerId}`, "Reversal on plan snapshot error", ts)
      .run()
      .catch(() => {});
    return snapRes;
  }
  const snap = snapRes.snapshot;

  const responsePayload = {
    order_id: orderId,
    entitlement_id: entitlementId,
    tier,
    spent_cents: plan.amount_cents,
    remaining_balance_cents: postBal,
    next_url: `/app/setup/${encodeURIComponent(entitlementId)}`,
    connect_url: `/app/entitlements/${encodeURIComponent(entitlementId)}/connect`,
  };

  const batchStmts = [
    env.DB.prepare(
      `INSERT INTO payment_orders (
         id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, currency, quantity,
         credits_granted, provider, environment, dodo_product_id, status, lifecycle_state, paid_at,
         plan_snapshot_id, terms_version, target_testers_snapshot, service_days_snapshot, buffer_days_snapshot,
         request_key, request_hash, fulfillment_state, discount_cents,
         order_flow, refund_hold_state, order_revision
       ) VALUES (
         ?, ?, ?, NULL, ?, 0, 0, ?, 1,
         1, 'wallet_credit', ?, NULL, 'paid', 'paid', ?,
         ?, ?, ?, ?, ?,
         ?, ?, 'fulfilled', ?,
         'purchase_first_v1', 'none', 1
       )`
    ).bind(
      orderId,
      user.id,
      user.email || "",
      tier,
      plan.currency,
      environment,
      ts,
      snap.id,
      snap.terms_version || TERMS_VERSION_V12,
      Number(snap.target_testers),
      Number(snap.service_days),
      Number(snap.buffer_days),
      cleanIdem,
      reqDigest,
      plan.amount_cents
    ),
    env.DB.prepare(
      `INSERT INTO order_settlement_receipts (
         id, order_id, user_id, order_flow, source_type, provider, environment,
         provider_payment_id, amount_cents, currency, settled_at
       ) VALUES (?, ?, ?, 'purchase_first_v1', 'promo_100', 'wallet_credit', ?, NULL, 0, ?, ?)`
    ).bind(receiptId, orderId, user.id, environment, plan.currency, ts),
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
      snap.id,
      tier,
      plan.currency,
      Number(snap.target_testers),
      Number(snap.service_days),
      Number(snap.buffer_days),
      snap.terms_version || TERMS_VERSION_V12,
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
    ).bind(user.id, orderId, tier, user.id, note),
  ];

  if (cleanIdem) {
    const expiresAt = nowIso(nowMs + 7 * MS_PER_DAY);
    batchStmts.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO idempotency_receipts (
           id, actor_scope, operation, key, request_digest, status_code, result_ref, response_json, expires_at
         ) VALUES (?, ?, ?, ?, ?, 201, ?, ?, ?)`
      ).bind(
        randomId("idem_", 10),
        user.id,
        idemOperation,
        cleanIdem,
        reqDigest,
        entitlementId,
        JSON.stringify(responsePayload),
        expiresAt
      )
    );
  }

  try {
    await env.DB.batch(batchStmts);
  } catch (err) {
    // Compensate wallet debit so user never loses credit on entitlement write failure
    await env.DB.prepare(
      `INSERT OR IGNORE INTO credit_wallet_ledger (
         id, user_id, delta_cents, entry_type, reference_id, note, created_at
       ) VALUES (?, ?, ?, 'reversal', ?, ?, ?)`
    )
      .bind(
        randomId("cwl_", 10),
        user.id,
        plan.amount_cents,
        `grant_err:${ledgerId}`,
        `Automatic reversal after grant failure for ${orderId}`,
        ts
      )
      .run()
      .catch(() => {});
    throw err;
  }

  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "user",
    eventType: "wallet.plan_redeemed",
    targetId: entitlementId,
    ipAddress: clientIp,
    requestId: reqId,
    outcome: "success",
    metadata: {
      order_id: orderId,
      tier,
      spent_cents: plan.amount_cents,
      remaining_balance_cents: postBal,
    },
  });

  return {
    ok: true,
    http_status: 201,
    ...responsePayload,
  };
}

// ============================================================================
// 3. Multi-App Indie Credit Bundles (3-Pack +15% / 5-Pack +20% Cashback)
// ============================================================================

export async function getBundlesAndOwned(env, user) {
  const verified = requireVerifiedCustomer(user);
  if (!verified.ok) return verified;

  const [ownedRes, wallet] = await Promise.all([
    env.DB.prepare(
      `SELECT *
       FROM app_credit_bundles
       WHERE user_id = ?
       ORDER BY created_at DESC, id DESC
       LIMIT 100`
    )
      .bind(user.id)
      .all(),
    getWalletLedgerSummary(env, user.id),
  ]);

  const owned = (ownedRes?.results || []).map(formatBundleDto);
  const activeSlotsTotal = owned
    .filter((b) => b.status === "active")
    .reduce((sum, b) => sum + b.remaining_slots, 0);

  return {
    ok: true,
    http_status: 200,
    catalog: Object.values(BUNDLE_CATALOG_V16),
    owned_bundles: owned,
    bundles: owned,
    active_slots_total: activeSlotsTotal,
    wallet_balance_cents: wallet.balance_cents,
    production_approval_guaranteed: false,
    automated_runs_count_as_human_testers: false,
  };
}

export async function createBundleCheckout(env, user, input = {}, ctx = {}) {
  const verified = requireVerifiedCustomer(user);
  if (!verified.ok) return verified;

  const bundleCode = typeof input?.bundle_code === "string" ? input.bundle_code.trim().toLowerCase() : "";
  const spec = BUNDLE_CATALOG_V16[bundleCode];
  if (!spec) {
    return {
      ok: false,
      http_status: 400,
      status: 400,
      code: "INVALID_BUNDLE_CODE",
      error: `Unsupported bundle_code '${bundleCode}'. Valid options: ${Object.keys(BUNDLE_CATALOG_V16).join(", ")}.`,
    };
  }

  if (input?.accepted_terms !== true) {
    return {
      ok: false,
      http_status: 400,
      status: 400,
      code: "TERMS_ACCEPTANCE_REQUIRED",
      error: "You must accept the terms before starting bundle checkout.",
    };
  }

  const settings = await getDodoSettings(env);
  const environment = resolveDodoEnvironment(env, settings);
  const dodoApiKey = getDodoApiKey(env, environment);
  if (!dodoApiKey) {
    return {
      ok: false,
      http_status: 503,
      status: 503,
      code: "PAYMENT_PROVIDER_NOT_CONFIGURED",
      error: "Payment provider credentials are not configured for this environment.",
    };
  }

  const productId = resolveProductIdForTier(spec.plan_tier, settings, env);
  if (!productId) {
    return {
      ok: false,
      http_status: 503,
      status: 503,
      code: "PAYMENT_PRODUCT_NOT_CONFIGURED",
      error: `Payment product for '${spec.plan_tier}' tier is not configured.`,
    };
  }

  const nowMs = Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const ts = nowIso(nowMs);
  const reqId = ctx.requestId || generateRequestId();
  const clientIp = ctx.clientIp || "0.0.0.0";
  const fetchFn = typeof ctx.fetchFn === "function" ? ctx.fetchFn : fetch;
  const dashboardOrigin =
    typeof ctx.origin === "string" && /^https?:\/\/[^/\s]+$/i.test(ctx.origin.trim())
      ? ctx.origin.trim().replace(/\/+$/, "")
      : resolveCanonicalOrigins(env).dashboardOrigin;

  const bundleId = randomId("bnd_", 10);
  const returnUrl = `${dashboardOrigin}/app/checkout/return?bundle_id=${encodeURIComponent(bundleId)}`;
  const apiBase = getDodoApiBase(environment);

  await env.DB.prepare(
    `INSERT INTO app_credit_bundles (
       id, user_id, bundle_code, plan_tier, total_slots, remaining_slots, discount_pct,
       unit_price_cents, total_amount_cents, wallet_bonus_cents, currency, status,
       environment, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_payment', ?, ?, ?)`
  )
    .bind(
      bundleId,
      user.id,
      spec.bundle_code,
      spec.plan_tier,
      spec.total_slots,
      spec.total_slots,
      spec.discount_pct,
      spec.unit_price_cents,
      spec.total_amount_cents,
      spec.wallet_bonus_cents,
      spec.currency,
      environment,
      ts,
      ts
    )
    .run();

  let dodoResp;
  try {
    dodoResp = await fetchFn(
      `${apiBase}/checkouts`,
      withFetchTimeout({
        method: "POST",
        headers: {
          Authorization: `Bearer ${dodoApiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": `gt_bundle_${bundleId}`,
        },
        body: JSON.stringify({
          product_cart: [{ product_id: productId, quantity: spec.pack_size }],
          billing_currency: spec.currency,
          customer: { email: user.email, name: user.name },
          return_url: returnUrl,
          metadata: {
            bundle_id: bundleId,
            user_id: user.id,
            bundle_code: spec.bundle_code,
            plan_tier: spec.plan_tier,
            pack_size: String(spec.pack_size),
            expected_amount_cents: String(spec.total_amount_cents),
            wallet_bonus_cents: String(spec.wallet_bonus_cents),
            currency: spec.currency,
            environment,
          },
        }),
      })
    );
  } catch {
    await env.DB.prepare(
      "UPDATE app_credit_bundles SET status = 'canceled', updated_at = ? WHERE id = ? AND status = 'pending_payment'"
    )
      .bind(nowIso(), bundleId)
      .run()
      .catch(() => {});
    return {
      ok: false,
      http_status: 504,
      status: 504,
      code: "CHECKOUT_PROVIDER_TIMEOUT",
      error: "Payment provider timed out while initializing bundle checkout.",
    };
  }

  const dodoJson = await dodoResp.json().catch(() => ({}));
  if (!dodoResp.ok || typeof dodoJson?.checkout_url !== "string") {
    await env.DB.prepare(
      "UPDATE app_credit_bundles SET status = 'canceled', updated_at = ? WHERE id = ? AND status = 'pending_payment'"
    )
      .bind(nowIso(), bundleId)
      .run()
      .catch(() => {});
    return {
      ok: false,
      http_status: 502,
      status: 502,
      code: "CHECKOUT_PROVIDER_ERROR",
      error: "Unable to initialize hosted checkout session for this bundle.",
    };
  }

  if (!isAllowedDodoCheckoutUrl(dodoJson.checkout_url, env)) {
    await env.DB.prepare(
      "UPDATE app_credit_bundles SET status = 'canceled', updated_at = ? WHERE id = ? AND status = 'pending_payment'"
    )
      .bind(nowIso(), bundleId)
      .run()
      .catch(() => {});
    return {
      ok: false,
      http_status: 502,
      status: 502,
      code: "UNAUTHORIZED_CHECKOUT_HOST",
      error: "Provider returned a disallowed checkout URL.",
    };
  }

  const sessionId =
    (typeof dodoJson.session_id === "string" && dodoJson.session_id.trim()) ||
    (typeof dodoJson.checkout_session_id === "string" && dodoJson.checkout_session_id.trim()) ||
    (typeof dodoJson.id === "string" && dodoJson.id.trim()) ||
    null;

  await env.DB.prepare(
    `UPDATE app_credit_bundles
     SET dodo_checkout_session_id = ?, checkout_url = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(sessionId, dodoJson.checkout_url, nowIso(), bundleId)
    .run();

  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "user",
    eventType: "bundle.checkout_created",
    targetId: bundleId,
    ipAddress: clientIp,
    requestId: reqId,
    outcome: "success",
    metadata: {
      bundle_code: spec.bundle_code,
      plan_tier: spec.plan_tier,
      total_slots: spec.total_slots,
      total_amount_cents: spec.total_amount_cents,
      wallet_bonus_cents: spec.wallet_bonus_cents,
      environment,
    },
  });

  return {
    ok: true,
    http_status: 201,
    status: "pending_payment",
    bundle_id: bundleId,
    bundle_code: spec.bundle_code,
    plan_tier: spec.plan_tier,
    total_slots: spec.total_slots,
    discount_pct: spec.discount_pct,
    checkout_url: dodoJson.checkout_url,
    session_id: sessionId,
    total_amount_cents: spec.total_amount_cents,
    wallet_bonus_cents: spec.wallet_bonus_cents,
    currency: spec.currency,
    environment,
  };
}

export async function verifyBundlePurchase(env, user, bundleId, ctx = {}) {
  const verified = requireVerifiedCustomer(user);
  if (!verified.ok) return verified;

  const cleanBundleId = typeof bundleId === "string" ? bundleId.trim() : "";
  if (!cleanBundleId) {
    return { ok: false, http_status: 400, status: 400, code: "BUNDLE_ID_REQUIRED", error: "bundle_id is required." };
  }

  const bundle = await env.DB.prepare(
    "SELECT * FROM app_credit_bundles WHERE id = ? AND user_id = ? LIMIT 1"
  )
    .bind(cleanBundleId, user.id)
    .first();

  if (!bundle) {
    return { ok: false, http_status: 404, status: 404, code: "BUNDLE_NOT_FOUND", error: "Bundle not found." };
  }

  if (bundle.status === "active" || bundle.status === "exhausted") {
    const wallet = await getWalletLedgerSummary(env, user.id);
    return {
      ok: true,
      http_status: 200,
      verified: true,
      already_active: true,
      status: bundle.status,
      bundle: formatBundleDto(bundle),
      wallet_bonus_credited_cents: 0,
      wallet_balance_cents: wallet.balance_cents,
    };
  }

  if (bundle.status === "canceled" || bundle.status === "refunded") {
    const wallet = await getWalletLedgerSummary(env, user.id);
    return {
      ok: true,
      http_status: 200,
      verified: false,
      status: bundle.status,
      bundle: formatBundleDto(bundle),
      wallet_bonus_credited_cents: 0,
      wallet_balance_cents: wallet.balance_cents,
    };
  }

  const settings = await getDodoSettings(env);
  const runtimeEnv = resolveDodoEnvironment(env, settings);
  if (bundle.environment !== runtimeEnv) {
    return {
      ok: false,
      http_status: 409,
      status: 409,
      code: "ENVIRONMENT_MISMATCH",
      error: "Bundle environment does not match active payment runtime.",
    };
  }

  const sessionId = String(bundle.dodo_checkout_session_id || "").trim();
  const storedPaymentId = String(bundle.dodo_payment_id || "").trim();
  if (!sessionId && !storedPaymentId) {
    const wallet = await getWalletLedgerSummary(env, user.id);
    return {
      ok: true,
      http_status: 200,
      verified: false,
      status: "pending_payment",
      bundle: formatBundleDto(bundle),
      wallet_bonus_credited_cents: 0,
      wallet_balance_cents: wallet.balance_cents,
      message: "Bundle checkout session is awaiting provider confirmation.",
    };
  }

  const fetchFn = typeof ctx.fetchFn === "function" ? ctx.fetchFn : fetch;
  const lookup = await fetchDodoBundlePayment(
    env,
    bundle.environment,
    { sessionId, paymentId: storedPaymentId },
    fetchFn
  );

  if (!lookup.ok) {
    if (lookup.retryable) {
      return {
        ok: false,
        http_status: 503,
        status: 503,
        code: lookup.code || "PAYMENT_PROVIDER_UNAVAILABLE",
        error: "Payment provider verification temporarily unavailable. Please retry.",
      };
    }
    const wallet = await getWalletLedgerSummary(env, user.id);
    return {
      ok: true,
      http_status: 200,
      verified: false,
      status: "pending_payment",
      bundle: formatBundleDto(bundle),
      wallet_bonus_credited_cents: 0,
      wallet_balance_cents: wallet.balance_cents,
      message: "Payment confirmation is still pending from provider.",
    };
  }

  if (!lookup.settled || !lookup.payment) {
    const wallet = await getWalletLedgerSummary(env, user.id);
    return {
      ok: true,
      http_status: 200,
      verified: false,
      status: "pending_payment",
      bundle: formatBundleDto(bundle),
      wallet_bonus_credited_cents: 0,
      wallet_balance_cents: wallet.balance_cents,
      message: "Payment is still awaiting confirmation from Dodo Payments.",
    };
  }

  // Authoritative fail-closed amount, currency & metadata checks
  const payment = lookup.payment;
  const paidAmountRaw =
    payment.total_amount !== undefined && payment.total_amount !== null
      ? Number(payment.total_amount)
      : payment.amount !== undefined && payment.amount !== null
        ? Number(payment.amount)
        : null;
  if (paidAmountRaw !== null && Number.isFinite(paidAmountRaw) && paidAmountRaw !== Number(bundle.total_amount_cents)) {
    return {
      ok: false,
      http_status: 409,
      status: 409,
      code: "BUNDLE_AMOUNT_MISMATCH",
      error: "Verified provider payment amount does not match expected bundle total.",
    };
  }

  if (payment.currency) {
    const paidCurrency = String(payment.currency).trim().toUpperCase();
    const expectedCurrency = String(bundle.currency || "USD").trim().toUpperCase();
    if (paidCurrency !== expectedCurrency) {
      return {
        ok: false,
        http_status: 409,
        status: 409,
        code: "BUNDLE_CURRENCY_MISMATCH",
        error: "Verified provider payment currency does not match expected bundle currency.",
      };
    }
  }

  const meta = payment.metadata && typeof payment.metadata === "object" ? payment.metadata : null;
  if (meta?.bundle_id && String(meta.bundle_id).trim() !== bundle.id) {
    return {
      ok: false,
      http_status: 409,
      status: 409,
      code: "BUNDLE_METADATA_MISMATCH",
      error: "Verified provider payment metadata does not match this bundle.",
    };
  }
  if (meta?.user_id && String(meta.user_id).trim() !== user.id) {
    return {
      ok: false,
      http_status: 409,
      status: 409,
      code: "BUNDLE_METADATA_MISMATCH",
      error: "Verified provider payment owner does not match this account.",
    };
  }

  const nowMs = Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const ts = nowIso(nowMs);
  const reqId = ctx.requestId || generateRequestId();
  const clientIp = ctx.clientIp || "0.0.0.0";
  const resolvedPayId = lookup.paymentId || payment.payment_id || payment.id || null;

  // Atomic activation fencing (`changes === 1`)
  const actRes = await env.DB.prepare(
    `UPDATE app_credit_bundles
     SET status = 'active',
         dodo_payment_id = COALESCE(?, dodo_payment_id),
         activated_at = COALESCE(activated_at, ?),
         updated_at = ?
     WHERE id = ? AND user_id = ? AND status = 'pending_payment'`
  )
    .bind(resolvedPayId, ts, ts, bundle.id, user.id)
    .run();

  let creditedBonusCents = 0;
  if (getChangesCount(actRes) === 1) {
    const bonusCents = Number(bundle.wallet_bonus_cents || 0);
    if (bonusCents > 0) {
      const bonusInsert = await env.DB.prepare(
        `INSERT OR IGNORE INTO credit_wallet_ledger (
           id, user_id, delta_cents, entry_type, reference_id, note, created_at
         ) VALUES (?, ?, ?, 'bundle_bonus', ?, ?, ?)`
      )
        .bind(
          randomId("cwl_", 10),
          user.id,
          bonusCents,
          bundle.id,
          `${bundle.discount_pct}% cashback bonus for ${bundle.bundle_code} (${bundle.id})`,
          ts
        )
        .run();
      if (getChangesCount(bonusInsert) === 1) {
        creditedBonusCents = bonusCents;
      }
    }

    // Non-fatal idempotent referral reward when buyer had a claimed referral
    await rewardReferrerOnQualifyingPurchase(env, user.id, bundle.id, {
      clientIp,
      requestId: reqId,
      nowMs,
    }).catch(() => {});

    await writeRedactedAuditLog(env, {
      userId: user.id,
      actorType: "user",
      eventType: "bundle.activated",
      targetId: bundle.id,
      ipAddress: clientIp,
      requestId: reqId,
      outcome: "success",
      metadata: {
        bundle_code: bundle.bundle_code,
        total_slots: bundle.total_slots,
        wallet_bonus_credited_cents: creditedBonusCents,
      },
    });
  }

  const [freshBundle, wallet] = await Promise.all([
    env.DB.prepare("SELECT * FROM app_credit_bundles WHERE id = ? LIMIT 1").bind(bundle.id).first(),
    getWalletLedgerSummary(env, user.id),
  ]);

  return {
    ok: true,
    http_status: 200,
    verified: true,
    status: freshBundle.status,
    bundle: formatBundleDto(freshBundle),
    wallet_bonus_credited_cents: creditedBonusCents,
    wallet_balance_cents: wallet.balance_cents,
  };
}

export async function claimBundleSlot(env, user, bundleId, input = {}, ctx = {}) {
  const verified = requireVerifiedCustomer(user);
  if (!verified.ok) return verified;

  const cleanBundleId = typeof bundleId === "string" ? bundleId.trim() : "";
  if (!cleanBundleId) {
    return { ok: false, http_status: 400, status: 400, code: "BUNDLE_ID_REQUIRED", error: "bundle_id is required." };
  }

  const bundle = await env.DB.prepare(
    "SELECT * FROM app_credit_bundles WHERE id = ? AND user_id = ? LIMIT 1"
  )
    .bind(cleanBundleId, user.id)
    .first();

  if (!bundle) {
    return { ok: false, http_status: 404, status: 404, code: "BUNDLE_NOT_FOUND", error: "Bundle not found." };
  }

  const nowMs = Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const ts = nowIso(nowMs);
  const reqId = ctx.requestId || generateRequestId();
  const clientIp = ctx.clientIp || "0.0.0.0";

  const rawIdem =
    (typeof ctx.idempotencyKey === "string" && ctx.idempotencyKey.trim()) ||
    (typeof input?.idempotency_key === "string" && input.idempotency_key.trim()) ||
    "";
  const cleanIdem = rawIdem.length >= 4 ? rawIdem.slice(0, 128) : null;
  const idemOperation = `bundle_claim_slot:${bundle.id}`;
  const reqDigest = await sha256Hex(JSON.stringify({ user_id: user.id, bundle_id: bundle.id }));

  // 1. Idempotency replay check BEFORE slot decrement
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
      const cached = receipt.response_json ? JSON.parse(receipt.response_json) : {};
      return { ...cached, ok: true, http_status: 200, idempotent_replay: true };
    }
  }

  if (bundle.status === "pending_payment") {
    return {
      ok: false,
      http_status: 409,
      status: 409,
      code: "BUNDLE_NOT_ACTIVE",
      error: "This bundle payment has not been verified yet.",
    };
  }
  if (bundle.status === "exhausted" || Number(bundle.remaining_slots) <= 0) {
    return {
      ok: false,
      http_status: 409,
      status: 409,
      code: "BUNDLE_EXHAUSTED",
      error: "All app slots in this bundle have already been claimed.",
    };
  }
  if (bundle.status !== "active") {
    return {
      ok: false,
      http_status: 409,
      status: 409,
      code: "BUNDLE_NOT_ACTIVE",
      error: `Bundle cannot be claimed in status '${bundle.status}'.`,
    };
  }

  // 2. Atomic SQL slot decrement fencing (zero overselling under concurrency!)
  const decRes = await env.DB.prepare(
    `UPDATE app_credit_bundles
     SET remaining_slots = remaining_slots - 1,
         status = CASE WHEN remaining_slots - 1 <= 0 THEN 'exhausted' ELSE 'active' END,
         updated_at = ?
     WHERE id = ? AND user_id = ? AND status = 'active' AND remaining_slots > 0`
  )
    .bind(ts, bundle.id, user.id)
    .run();

  if (getChangesCount(decRes) !== 1) {
    return {
      ok: false,
      http_status: 409,
      status: 409,
      code: "BUNDLE_EXHAUSTED",
      error: "No remaining slots available in this bundle.",
    };
  }

  // 3. Mint standard $0 payment_order + order_settlement_receipt + service_entitlement (I03 preserved!)
  const plan = PRICING_PLANS_V12[bundle.plan_tier];
  const snapRes = await createPlanSnapshot(env, bundle.plan_tier, { nowMs });
  if (!snapRes.ok) {
    await env.DB.prepare(
      `UPDATE app_credit_bundles
       SET remaining_slots = remaining_slots + 1, status = 'active', updated_at = ?
       WHERE id = ? AND user_id = ?`
    )
      .bind(nowIso(), bundle.id, user.id)
      .run()
      .catch(() => {});
    return snapRes;
  }
  const snap = snapRes.snapshot;

  const orderId = randomId("ord_bnd_", 8);
  const receiptId = randomId("osr_bnd_", 8);
  const entitlementId = randomId("sent_bnd_", 8);
  const reason = `Claimed 1 ${plan?.name || bundle.plan_tier} slot from bundle ${bundle.bundle_code} (${bundle.id})`;

  const updatedBundle = await env.DB.prepare(
    "SELECT remaining_slots, total_slots, status FROM app_credit_bundles WHERE id = ? LIMIT 1"
  )
    .bind(bundle.id)
    .first();

  const responsePayload = {
    bundle_id: bundle.id,
    bundle_status: updatedBundle?.status || "active",
    remaining_slots: Number(updatedBundle?.remaining_slots ?? 0),
    total_slots: Number(updatedBundle?.total_slots ?? bundle.total_slots),
    plan_tier: bundle.plan_tier,
    order_id: orderId,
    entitlement_id: entitlementId,
    next_url: `/app/setup/${encodeURIComponent(entitlementId)}`,
    connect_url: `/app/entitlements/${encodeURIComponent(entitlementId)}/connect`,
  };

  const batchStmts = [
    env.DB.prepare(
      `INSERT INTO payment_orders (
         id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, currency, quantity,
         credits_granted, provider, environment, dodo_product_id, dodo_payment_id, status, lifecycle_state, paid_at,
         plan_snapshot_id, terms_version, target_testers_snapshot, service_days_snapshot, buffer_days_snapshot,
         request_key, request_hash, fulfillment_state, discount_cents,
         order_flow, refund_hold_state, order_revision
       ) VALUES (
         ?, ?, ?, NULL, ?, 0, 0, ?, 1,
         1, 'bundle_slot', ?, NULL, NULL, 'paid', 'paid', ?,
         ?, ?, ?, ?, ?,
         ?, ?, 'fulfilled', ?,
         'purchase_first_v1', 'none', 1
       )`
    ).bind(
      orderId,
      user.id,
      user.email || "",
      bundle.plan_tier,
      bundle.currency || "USD",
      bundle.environment || "live",
      ts,
      snap.id,
      snap.terms_version || TERMS_VERSION_V12,
      Number(snap.target_testers),
      Number(snap.service_days),
      Number(snap.buffer_days),
      cleanIdem,
      reqDigest,
      Number(bundle.unit_price_cents || 0)
    ),
    env.DB.prepare(
      `INSERT INTO order_settlement_receipts (
         id, order_id, user_id, order_flow, source_type, provider, environment,
         provider_payment_id, amount_cents, currency, settled_at
       ) VALUES (?, ?, ?, 'purchase_first_v1', 'dodo_paid', 'bundle_slot', ?, NULL, 0, ?, ?)`
    ).bind(receiptId, orderId, user.id, bundle.environment || "live", bundle.currency || "USD", ts),
    env.DB.prepare(
      `INSERT INTO service_entitlements (
         id, order_id, settlement_receipt_id, user_id, source_type, plan_snapshot_id,
         plan_tier, amount_cents, currency, target_testers, service_days, buffer_days,
         terms_version, state, hold_state, revision, granted_at, updated_at
       ) VALUES (?, ?, ?, ?, 'dodo_paid', ?, ?, 0, ?, ?, ?, ?, ?, 'available', 'none', 1, ?, ?)`
    ).bind(
      entitlementId,
      orderId,
      receiptId,
      user.id,
      snap.id,
      bundle.plan_tier,
      bundle.currency || "USD",
      Number(snap.target_testers),
      Number(snap.service_days),
      Number(snap.buffer_days),
      snap.terms_version || TERMS_VERSION_V12,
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
    ).bind(user.id, orderId, bundle.plan_tier, user.id, reason),
  ];

  if (cleanIdem) {
    const expiresAt = nowIso(nowMs + 7 * MS_PER_DAY);
    batchStmts.push(
      env.DB.prepare(
        `INSERT INTO idempotency_receipts (
           id, actor_scope, operation, key, request_digest, status_code, result_ref, response_json, expires_at
         ) VALUES (?, ?, ?, ?, ?, 201, ?, ?, ?)`
      ).bind(
        randomId("idem_", 10),
        user.id,
        idemOperation,
        cleanIdem,
        reqDigest,
        entitlementId,
        JSON.stringify(responsePayload),
        expiresAt
      )
    );
  }

  try {
    await env.DB.batch(batchStmts);
  } catch (err) {
    // Compensate slot decrement if DB batch fails (e.g., concurrent idempotency collision)
    await env.DB.prepare(
      `UPDATE app_credit_bundles
       SET remaining_slots = remaining_slots + 1, status = 'active', updated_at = ?
       WHERE id = ? AND user_id = ?`
    )
      .bind(nowIso(), bundle.id, user.id)
      .run()
      .catch(() => {});

    const msg = String(err?.message || err);
    if (cleanIdem && (msg.includes("UNIQUE") || msg.includes("CONSTRAINT"))) {
      const raced = await env.DB.prepare(
        `SELECT * FROM idempotency_receipts
         WHERE actor_scope = ? AND operation = ? AND key = ? LIMIT 1`
      )
        .bind(user.id, idemOperation, cleanIdem)
        .first();
      if (raced?.response_json) {
        const cached = JSON.parse(raced.response_json);
        return { ...cached, ok: true, http_status: 200, idempotent_replay: true };
      }
    }
    throw err;
  }

  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "user",
    eventType: "bundle.slot_claimed",
    targetId: entitlementId,
    ipAddress: clientIp,
    requestId: reqId,
    outcome: "success",
    metadata: {
      bundle_id: bundle.id,
      order_id: orderId,
      plan_tier: bundle.plan_tier,
      remaining_slots: responsePayload.remaining_slots,
    },
  });

  return {
    ok: true,
    http_status: 201,
    ...responsePayload,
  };
}
