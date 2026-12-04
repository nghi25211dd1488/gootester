/**
 * src/lib/human_testers_v12a.js — GOOtester V12-A Revision 2 Authoritative Domain Service
 * ---------------------------------------------------------------------------------------
 * Enforces INV-01, INV-03, INV-04, INV-05, INV-06, INV-11, INV-12 across:
 * - Real consented human tester registry (1 real person = at most 1 count per campaign)
 * - Live verified human capacity calculation & sales gating ($6/12, $12/15, $20/25)
 * - Atomic capacity reservations with expiry & post-payment shortfall protection (`blocked_shortfall`)
 * - Developer-selected target countries & region compatibility (NO forced "all countries")
 * - Contractual service windows (starts ONLY after setup ready + actual recruitment start)
 * - Individual opt-in continuity intervals (opt-out breaks interval; replacements start at day 0; gaps stay unknown)
 * - Independent Google Play outcomes (never derived from service clock or automated QA)
 * - Support cases, operator-reviewed refund/retest cases with idempotency & non-erasure of evidence
 * - Immutable report version snapshots & truthful DTOs matching engineering/08_API_AND_FRONTEND_BRIDGE.md
 *
 * Cloudflare Workers + Node.js compatible (Web Crypto API only, zero Node-only imports).
 */

import {
  canonicalPlayOptInUrl,
  isValidAndroidPackage,
  parsePaginationParams,
  parseUtcMs,
  randomId,
  sha256Hex,
  validatePlayOptInUrl,
} from "./evidence_qa.js";
import { scheduleWebhookDispatch } from "./webhooks_v12f.js";
import { autoOrchestrateOnSetupAccepted } from "./testing_orchestrator.js";

const DAILY_MILESTONE_DAYS = Object.freeze([1, 7, 14]);

export const TERMS_VERSION_CURRENT = "v12-2026-11-25";
export const DEFAULT_CAPACITY_HOLD_TTL_MS = 30 * 60 * 1000; // 30 minutes
export const DEFAULT_MAX_OBSERVATION_GAP_MS = 48 * 60 * 60 * 1000; // 48 hours
export const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const PLAN_TERMS_V12A = Object.freeze({
  basic: Object.freeze({
    tier: "basic",
    name: "Basic",
    amount_minor: 600,
    price_usd: 6,
    currency: "USD",
    target_testers: 12,
    service_days: 14,
    buffer_days: 0,
    terms_version: TERMS_VERSION_CURRENT,
  }),
  standard: Object.freeze({
    tier: "standard",
    name: "Standard",
    amount_minor: 1200,
    price_usd: 12,
    currency: "USD",
    target_testers: 15,
    service_days: 14,
    buffer_days: 2,
    terms_version: TERMS_VERSION_CURRENT,
  }),
  premium: Object.freeze({
    tier: "premium",
    name: "Premium",
    amount_minor: 2000,
    price_usd: 20,
    currency: "USD",
    target_testers: 25,
    service_days: 21,
    buffer_days: 3,
    terms_version: TERMS_VERSION_CURRENT,
  }),
});

export const ACTIVE_ASSIGNMENT_STATES = Object.freeze([
  "invited",
  "accepted",
  "opt_in_reported",
  "active_observed",
  "review_required",
]);

const ACTIVE_ASSIGNMENT_STATE_SET = new Set(ACTIVE_ASSIGNMENT_STATES);
const TERMINAL_OR_REPLACEABLE_ASSIGNMENT_STATES = new Set([
  "declined",
  "opted_out_reported",
  "withdrawn",
  "ended",
]);

export const ALLOWED_TESTER_STATUSES = new Set(["active", "paused", "withdrawn"]);
export const ALLOWED_CONSENT_STATES = new Set(["pending", "consented", "revoked"]);
export const ALLOWED_TESTER_PROVENANCES = new Set([
  "operator_verified",
  "tester_self_enrolled",
  "synthetic_local_test",
]);

export const ALLOWED_OBSERVATION_EVENT_TYPES = new Set([
  "opt_in",
  "opt_out",
  "participation",
  "feedback",
  "accepted",
  "declined",
]);

export const ALLOWED_OBSERVATION_SOURCES = new Set([
  "tester_self_report",
  "operator_observed",
  "play_console_export",
  "customer_console_report",
  "authorized_provider",
]);

export const ALLOWED_VERIFICATION_STATES = new Set([
  "reported",
  "reviewed",
  "verified_source",
  "invalidated",
  "unknown",
]);

export const AUTHORITATIVE_VERIFIED_SOURCES = new Set([
  "play_console_export",
  "authorized_provider",
  "operator_observed",
]);

export const ALLOWED_GOOGLE_OUTCOME_STATES = new Set([
  "not_reported",
  "reported_submitted",
  "reported_approved",
  "reported_rejected",
  "verified_approved",
  "verified_rejected",
  "more_testing_required",
]);

export const CUSTOMER_GOOGLE_OUTCOME_STATES = new Set([
  "reported_submitted",
  "reported_approved",
  "reported_rejected",
  "more_testing_required",
]);

export const ALLOWED_GOOGLE_OUTCOME_SOURCES = new Set([
  "customer_reported",
  "operator_reviewed",
  "play_console_export",
  "google_email_attachment",
]);

export const ALLOWED_SUPPORT_CATEGORIES = new Set([
  "setup_help",
  "capacity_shortfall",
  "evidence_gap",
  "google_rejection",
  "retest_request",
  "refund_request",
  "billing_discrepancy",
  "general",
]);

export const ALLOWED_SUPPORT_PRIORITIES = new Set(["low", "normal", "high", "urgent"]);

export const ALLOWED_REFUND_TRANSITIONS = Object.freeze({
  requested: Object.freeze({
    approve: "approved",
    deny: "denied",
    defer_owner: "awaiting_owner_review",
    cancel: "canceled",
  }),
  awaiting_owner_review: Object.freeze({
    approve: "approved",
    deny: "denied",
    cancel: "canceled",
  }),
  approved: Object.freeze({
    execute: "refund_pending",
    cancel: "canceled",
  }),
  refund_pending: Object.freeze({
    confirm_refunded: "refunded",
    confirm_partial: "partially_refunded",
    deny: "denied",
  }),
  refunded: Object.freeze({}),
  partially_refunded: Object.freeze({
    execute: "refund_pending",
  }),
  denied: Object.freeze({}),
  canceled: Object.freeze({}),
});

export const ALLOWED_RETEST_TRANSITIONS = Object.freeze({
  requested: Object.freeze({
    approve: "approved",
    deny: "denied",
    defer_owner: "awaiting_owner_review",
    cancel: "canceled",
  }),
  awaiting_owner_review: Object.freeze({
    approve: "approved",
    deny: "denied",
    cancel: "canceled",
  }),
  approved: Object.freeze({
    schedule: "scheduled",
    cancel: "canceled",
  }),
  scheduled: Object.freeze({
    start: "ongoing",
    cancel: "canceled",
  }),
  ongoing: Object.freeze({
    complete: "completed",
  }),
  completed: Object.freeze({}),
  denied: Object.freeze({}),
  canceled: Object.freeze({}),
});

const ISO_COUNTRY_RE = /^[A-Z]{2}$/;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const SECRET_FIELD_HINT_RE = /\b(password|passcode|recovery_code|cookie|session_token)\b/i;

function nowIso(nowMs = Date.now()) {
  const ms = Number.isFinite(nowMs) ? nowMs : Date.now();
  return new Date(ms).toISOString();
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function safeJsonParse(raw, fallback) {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function getPlanTerms(planTier) {
  if (typeof planTier === "string" && Object.prototype.hasOwnProperty.call(PLAN_TERMS_V12A, planTier)) {
    return PLAN_TERMS_V12A[planTier];
  }
  return null;
}

function isSyntheticRosterAllowed(env) {
  const appEnv = String(env?.APP_ENV || "").trim().toLowerCase();
  return appEnv === "local" || appEnv === "test";
}

function getAllowedTesterProvenances(env) {
  if (isSyntheticRosterAllowed(env)) {
    return ["operator_verified", "tester_self_enrolled", "synthetic_local_test"];
  }
  return ["operator_verified", "tester_self_enrolled"];
}

function isAdminOrOperator(actor) {
  return Boolean(actor && (actor.role === "admin" || actor.role === "operator"));
}

async function writeAuditSafe(env, { userId, actorType, eventType, targetId, ipAddress, metadata, requestId, outcome }) {
  try {
    await env.DB.prepare(
      `INSERT INTO audit_logs (user_id, actor_type, event_type, target_id, ip_address, metadata_json, request_id, outcome)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        userId || null,
        actorType || "system",
        eventType,
        targetId || null,
        ipAddress || "0.0.0.0",
        JSON.stringify(metadata || {}),
        requestId || null,
        outcome || "ok"
      )
      .run();
  } catch {
    try {
      await env.DB.prepare(
        `INSERT INTO audit_logs (user_id, actor_type, event_type, target_id, ip_address, metadata_json)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
        .bind(
          userId || null,
          actorType || "system",
          eventType,
          targetId || null,
          ipAddress || "0.0.0.0",
          JSON.stringify(metadata || {})
        )
        .run();
    } catch {
      // Never mask domain error on audit fallback
    }
  }
}

async function recordCampaignEvent(env, {
  campaignId,
  serviceWindowId = null,
  dimension,
  fromState = null,
  toState,
  actorId = null,
  reason = null,
  requestId = null,
  idempotencyKey = null,
  nowMs = Date.now(),
}) {
  if (!campaignId) return;
  try {
    await env.DB.prepare(
      `INSERT INTO campaign_events (
         id, campaign_id, service_window_id, dimension, from_state, to_state,
         actor_id, reason, request_id, idempotency_key, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        randomId("cev_", 10),
        campaignId,
        serviceWindowId,
        dimension,
        fromState,
        toState,
        actorId,
        reason ? String(reason).slice(0, 300) : null,
        requestId,
        idempotencyKey,
        nowIso(nowMs)
      )
      .run();
  } catch {
    // Do not fail caller if campaign_events is unavailable in pre-0003 tests
  }
}

// ============================================================================
// 1. Country / Region Normalization & Compatibility (NO Forced All-Countries)
// ============================================================================

export function normalizeCountryList(input) {
  if (input === undefined || input === null) {
    return { ok: true, countries: [] };
  }
  const rawList = Array.isArray(input)
    ? input
    : typeof input === "string"
    ? safeJsonParse(input, input.split(","))
    : null;
  if (!Array.isArray(rawList)) {
    return {
      ok: false,
      code: "INVALID_COUNTRY_LIST",
      error: "Countries must be provided as an array of ISO-3166 alpha-2 country codes.",
    };
  }
  const normalized = new Set();
  for (const item of rawList) {
    const code = String(item || "").trim().toUpperCase();
    if (!code) continue;
    if (code === "GLOBAL" || code === "ALL" || ISO_COUNTRY_RE.test(code)) {
      normalized.add(code);
    } else {
      return {
        ok: false,
        code: "INVALID_COUNTRY_CODE",
        error: `Invalid country code '${String(item).slice(0, 24)}'. Expected 2-letter ISO code (e.g. US, GB, KR) or ALL/GLOBAL.`,
      };
    }
  }
  return { ok: true, countries: Array.from(normalized).sort() };
}

/**
 * Checks whether a real tester's eligible regions intersect the developer's chosen countries.
 * Never forces developers to enable "all countries".
 */
export function isTesterRegionCompatible(testerRegionsInput, appAllowedCountriesInput) {
  const tNorm = normalizeCountryList(testerRegionsInput);
  const aNorm = normalizeCountryList(appAllowedCountriesInput);
  const testerRegions = tNorm.ok ? tNorm.countries : [];
  const appCountries = aNorm.ok ? aNorm.countries : [];

  if (appCountries.length === 0) {
    return {
      compatible: true,
      matched_region: testerRegions[0] || null,
      reason: "APP_REGIONS_UNRESTRICTED",
    };
  }
  if (appCountries.includes("GLOBAL") || appCountries.includes("ALL")) {
    return {
      compatible: testerRegions.length > 0,
      matched_region: testerRegions[0] || null,
      reason: testerRegions.length > 0 ? "APP_GLOBAL_SELECTED" : "TESTER_REGION_MISSING",
    };
  }
  if (testerRegions.includes("GLOBAL") || testerRegions.includes("ALL")) {
    return {
      compatible: true,
      matched_region: appCountries[0],
      reason: "TESTER_GLOBAL_CAPABLE",
    };
  }
  const appSet = new Set(appCountries);
  for (const reg of testerRegions) {
    if (appSet.has(reg)) {
      return { compatible: true, matched_region: reg, reason: "REGION_MATCHED" };
    }
  }
  return {
    compatible: false,
    matched_region: null,
    reason: "REGION_INCOMPATIBLE",
  };
}

// ============================================================================
// 2. Owner-Scoped Applications & Immutable Plan Snapshots
// ============================================================================

export async function upsertApplication(env, user, input = {}, ctx = {}) {
  if (!user || !user.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  const packageId = typeof input.package_id === "string"
    ? input.package_id.trim()
    : typeof input.app_package === "string"
    ? input.app_package.trim()
    : "";
  if (!isValidAndroidPackage(packageId)) {
    return { ok: false, status: 422, code: "INVALID_PACKAGE", error: "Valid Android package_id is required." };
  }
  const displayName = String(input.display_name || input.app_name || packageId).trim().slice(0, 120);
  if (!displayName) {
    return { ok: false, status: 422, code: "INVALID_DISPLAY_NAME", error: "display_name is required." };
  }
  const countryNorm = normalizeCountryList(input.allowed_countries ?? input.target_countries ?? []);
  if (!countryNorm.ok) {
    return { ok: false, status: 422, code: countryNorm.code, error: countryNorm.error };
  }

  const ts = nowIso(ctx.nowMs);
  const existing = await env.DB.prepare(
    "SELECT * FROM applications WHERE user_id = ? AND package_id = ? LIMIT 1"
  )
    .bind(user.id, packageId)
    .first();

  if (existing) {
    const nextCountriesJson =
      input.allowed_countries !== undefined || input.target_countries !== undefined
        ? JSON.stringify(countryNorm.countries)
        : existing.allowed_countries_json;

    await env.DB.prepare(
      `UPDATE applications
       SET display_name = ?, allowed_countries_json = ?, all_countries_required = 0, updated_at = ?
       WHERE id = ? AND user_id = ?`
    )
      .bind(displayName, nextCountriesJson, ts, existing.id, user.id)
      .run();

    const updated = await env.DB.prepare("SELECT * FROM applications WHERE id = ? LIMIT 1")
      .bind(existing.id)
      .first();
    return {
      ok: true,
      status: 200,
      created: false,
      application: {
        ...updated,
        allowed_countries: safeJsonParse(updated.allowed_countries_json, []),
        all_countries_required: false,
      },
    };
  }

  const appId = randomId("app_", 10);
  await env.DB.prepare(
    `INSERT INTO applications (
       id, user_id, package_id, display_name, allowed_countries_json,
       all_countries_required, state, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, 0, 'active', ?, ?)`
  )
    .bind(appId, user.id, packageId, displayName, JSON.stringify(countryNorm.countries), ts, ts)
    .run();

  const created = await env.DB.prepare("SELECT * FROM applications WHERE id = ? LIMIT 1")
    .bind(appId)
    .first();
  return {
    ok: true,
    status: 201,
    created: true,
    application: {
      ...created,
      allowed_countries: safeJsonParse(created.allowed_countries_json, []),
      all_countries_required: false,
    },
  };
}

export async function createPlanSnapshot(env, planTier, options = {}) {
  const plan = getPlanTerms(planTier);
  if (!plan) {
    return { ok: false, status: 422, code: "INVALID_PLAN_TIER", error: `Unsupported plan_tier '${planTier}'.` };
  }
  const termsVersion = String(options.terms_version || plan.terms_version).trim();
  const ts = nowIso(options.nowMs);
  const snapId = randomId("ps_", 10);
  await env.DB.prepare(
    `INSERT INTO plan_snapshots (
       id, tier, amount_minor, currency, target_testers, service_days, buffer_days, terms_version, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      snapId,
      plan.tier,
      plan.amount_minor,
      plan.currency,
      plan.target_testers,
      plan.service_days,
      plan.buffer_days,
      termsVersion,
      ts
    )
    .run();

  const snapshot = await env.DB.prepare("SELECT * FROM plan_snapshots WHERE id = ? LIMIT 1")
    .bind(snapId)
    .first();
  return { ok: true, status: 201, snapshot };
}

// ============================================================================
// 3. Consented Real Human Tester Registry (INV-05, INV-11)
// ============================================================================

export async function registerConsentedTester(env, operatorUser, input = {}, ctx = {}) {
  if (!isAdminOrOperator(operatorUser)) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "Operator or admin privileges required." };
  }

  // INV-11 privacy guard: reject any attempt to store passwords, cookies, or raw email in pseudonym_alias
  for (const key of Object.keys(input || {})) {
    if (SECRET_FIELD_HINT_RE.test(key)) {
      return {
        ok: false,
        status: 422,
        code: "PROHIBITED_SENSITIVE_FIELD",
        error: `Storing '${key}' on tester records is prohibited (INV-11).`,
      };
    }
  }

  const pseudonym = typeof input.pseudonym_alias === "string" ? input.pseudonym_alias.trim() : "";
  if (!pseudonym || pseudonym.length > 64 || EMAIL_RE.test(pseudonym)) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_PSEUDONYM_ALIAS",
      error: "pseudonym_alias must be 1..64 characters and must not contain an email address.",
    };
  }

  const status = typeof input.status === "string" ? input.status.trim() : "active";
  if (!ALLOWED_TESTER_STATUSES.has(status)) {
    return { ok: false, status: 422, code: "INVALID_TESTER_STATUS", error: `Invalid tester status '${status}'.` };
  }

  const consentState = typeof input.consent_state === "string" ? input.consent_state.trim() : "consented";
  if (!ALLOWED_CONSENT_STATES.has(consentState)) {
    return { ok: false, status: 422, code: "INVALID_CONSENT_STATE", error: `Invalid consent_state '${consentState}'.` };
  }

  const consentVersion = typeof input.consent_version === "string" ? input.consent_version.trim() : "";
  if (!consentVersion || consentVersion.length > 64) {
    return { ok: false, status: 422, code: "CONSENT_VERSION_REQUIRED", error: "consent_version is required." };
  }

  const ts = nowIso(ctx.nowMs);
  const consentedAt =
    consentState === "consented"
      ? typeof input.consented_at === "string" && Number.isFinite(parseUtcMs(input.consented_at))
        ? new Date(parseUtcMs(input.consented_at)).toISOString()
        : ts
      : null;

  const provenance = typeof input.provenance === "string" ? input.provenance.trim() : "operator_verified";
  if (!ALLOWED_TESTER_PROVENANCES.has(provenance)) {
    return { ok: false, status: 422, code: "INVALID_PROVENANCE", error: `Invalid tester provenance '${provenance}'.` };
  }

  const regionNorm = normalizeCountryList(input.regions ?? input.regions_json ?? []);
  if (!regionNorm.ok || regionNorm.countries.length === 0) {
    return {
      ok: false,
      status: 422,
      code: regionNorm.ok ? "TESTER_REGIONS_REQUIRED" : regionNorm.code,
      error: regionNorm.ok ? "At least one valid tester region code is required." : regionNorm.error,
    };
  }

  const capacityLimit =
    input.capacity_limit !== undefined ? Number(input.capacity_limit) : 3;
  if (!Number.isInteger(capacityLimit) || capacityLimit < 1 || capacityLimit > 20) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_CAPACITY_LIMIT",
      error: "capacity_limit must be an integer between 1 and 20.",
    };
  }

  const identityVerified = input.identity_verified === false || Number(input.identity_verified) === 0 ? 0 : 1;
  const deviceClass =
    typeof input.device_class === "string" && input.device_class.trim()
      ? input.device_class.trim().slice(0, 64)
      : null;

  let fingerprintHash = null;
  if (typeof input.identity_fingerprint_hash === "string" && input.identity_fingerprint_hash.trim()) {
    fingerprintHash = input.identity_fingerprint_hash.trim().toLowerCase();
  } else if (typeof input.identity_dedup_key === "string" && input.identity_dedup_key.trim()) {
    fingerprintHash = await sha256Hex(input.identity_dedup_key.trim().toLowerCase());
  }

  const testerId = typeof input.id === "string" && input.id.trim() ? input.id.trim() : randomId("tes_", 10);

  try {
    await env.DB.prepare(
      `INSERT INTO testers (
         id, pseudonym_alias, status, consent_state, consent_version, consented_at,
         identity_verified, identity_fingerprint_hash, regions_json, device_class,
         capacity_limit, provenance, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        testerId,
        pseudonym,
        status,
        consentState,
        consentVersion,
        consentedAt,
        identityVerified,
        fingerprintHash,
        JSON.stringify(regionNorm.countries),
        deviceClass,
        capacityLimit,
        provenance,
        ts,
        ts
      )
      .run();
  } catch (err) {
    const msg = String(err?.message || err);
    if (msg.includes("UNIQUE") && msg.includes("identity_fingerprint_hash")) {
      return {
        ok: false,
        status: 409,
        code: "DUPLICATE_TESTER_IDENTITY",
        error: "A consented human tester with this verified identity fingerprint already exists (INV-05).",
      };
    }
    throw err;
  }

  await writeAuditSafe(env, {
    userId: operatorUser.id,
    actorType: operatorUser.role,
    eventType: "tester.registered",
    targetId: testerId,
    ipAddress: ctx.clientIp,
    requestId: ctx.requestId,
    metadata: {
      pseudonym_alias: pseudonym,
      status,
      consent_state: consentState,
      consent_version: consentVersion,
      identity_verified: identityVerified === 1,
      regions: regionNorm.countries,
      capacity_limit: capacityLimit,
      provenance,
    },
  });

  const tester = await env.DB.prepare("SELECT * FROM testers WHERE id = ? LIMIT 1").bind(testerId).first();
  return {
    ok: true,
    status: 201,
    tester: formatTesterDTO(tester, 0),
  };
}

export async function updateTesterStatus(env, operatorUser, testerId, input = {}, ctx = {}) {
  if (!isAdminOrOperator(operatorUser)) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "Operator or admin privileges required." };
  }
  const existing = await env.DB.prepare("SELECT * FROM testers WHERE id = ? LIMIT 1").bind(testerId).first();
  if (!existing) {
    return { ok: false, status: 404, code: "TESTER_NOT_FOUND", error: "Tester not found." };
  }

  const nextStatus = input.status !== undefined ? String(input.status).trim() : existing.status;
  if (!ALLOWED_TESTER_STATUSES.has(nextStatus)) {
    return { ok: false, status: 422, code: "INVALID_TESTER_STATUS", error: `Invalid tester status '${nextStatus}'.` };
  }
  const nextConsentState =
    input.consent_state !== undefined ? String(input.consent_state).trim() : existing.consent_state;
  if (!ALLOWED_CONSENT_STATES.has(nextConsentState)) {
    return { ok: false, status: 422, code: "INVALID_CONSENT_STATE", error: `Invalid consent_state '${nextConsentState}'.` };
  }
  const nextIdentityVerified =
    input.identity_verified !== undefined ? (input.identity_verified ? 1 : 0) : existing.identity_verified;

  let nextRegionsJson = existing.regions_json;
  if (input.regions !== undefined) {
    const rNorm = normalizeCountryList(input.regions);
    if (!rNorm.ok || rNorm.countries.length === 0) {
      return { ok: false, status: 422, code: "INVALID_TESTER_REGIONS", error: "regions must contain valid ISO codes." };
    }
    nextRegionsJson = JSON.stringify(rNorm.countries);
  }

  const nextCapLimit =
    input.capacity_limit !== undefined ? Number(input.capacity_limit) : existing.capacity_limit;
  if (!Number.isInteger(nextCapLimit) || nextCapLimit < 1 || nextCapLimit > 20) {
    return { ok: false, status: 422, code: "INVALID_CAPACITY_LIMIT", error: "capacity_limit must be 1..20." };
  }

  const ts = nowIso(ctx.nowMs);
  const nextConsentedAt =
    nextConsentState === "consented" ? existing.consented_at || ts : existing.consented_at;

  await env.DB.prepare(
    `UPDATE testers
     SET status = ?, consent_state = ?, consented_at = ?, identity_verified = ?,
         regions_json = ?, capacity_limit = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(
      nextStatus,
      nextConsentState,
      nextConsentedAt,
      nextIdentityVerified,
      nextRegionsJson,
      nextCapLimit,
      ts,
      testerId
    )
    .run();

  await writeAuditSafe(env, {
    userId: operatorUser.id,
    actorType: operatorUser.role,
    eventType: "tester.updated",
    targetId: testerId,
    ipAddress: ctx.clientIp,
    requestId: ctx.requestId,
    metadata: {
      from_status: existing.status,
      to_status: nextStatus,
      consent_state: nextConsentState,
      reason: typeof input.reason === "string" ? input.reason.slice(0, 200) : null,
    },
  });

  const updated = await env.DB.prepare("SELECT * FROM testers WHERE id = ? LIMIT 1").bind(testerId).first();
  const activeCountRow = await env.DB.prepare(
    `SELECT COUNT(*) AS cnt FROM tester_assignments
     WHERE tester_id = ? AND ended_at IS NULL
       AND state IN ('invited', 'accepted', 'opt_in_reported', 'active_observed', 'review_required')`
  )
    .bind(testerId)
    .first();

  return {
    ok: true,
    status: 200,
    tester: formatTesterDTO(updated, Number(activeCountRow?.cnt || 0)),
  };
}

function formatTesterDTO(row, activeAssignments = 0) {
  return {
    id: row.id,
    pseudonym_alias: row.pseudonym_alias,
    status: row.status,
    consent_state: row.consent_state,
    consent_version: row.consent_version,
    consented_at: row.consented_at || null,
    identity_verified: Number(row.identity_verified) === 1,
    regions: safeJsonParse(row.regions_json, []),
    device_class: row.device_class || null,
    capacity_limit: Number(row.capacity_limit),
    active_assignments: activeAssignments,
    remaining_capacity_slots: Math.max(0, Number(row.capacity_limit) - activeAssignments),
    provenance: row.provenance,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function listConsentedTesters(env, queryParams = {}) {
  const { limit, offset } = parsePaginationParams(queryParams);
  const [rowsRes, countRow] = await Promise.all([
    env.DB.prepare(
      `SELECT t.*,
              COALESCE((
                SELECT COUNT(*) FROM tester_assignments ta
                WHERE ta.tester_id = t.id AND ta.ended_at IS NULL
                  AND ta.state IN ('invited', 'accepted', 'opt_in_reported', 'active_observed', 'review_required')
              ), 0) AS active_assignments
       FROM testers t
       ORDER BY t.created_at DESC, t.id ASC
       LIMIT ? OFFSET ?`
    )
      .bind(limit, offset)
      .all(),
    env.DB.prepare("SELECT COUNT(*) AS cnt FROM testers").first(),
  ]);
  const testers = (rowsRes.results || []).map((r) => formatTesterDTO(r, Number(r.active_assignments || 0)));
  const total = Number(countRow?.cnt || 0);
  return {
    ok: true,
    status: 200,
    testers,
    pagination: {
      limit,
      offset,
      total,
      next_cursor: offset + testers.length < total ? String(offset + testers.length) : null,
    },
  };
}

// ============================================================================
// 4. Capacity Calculation, Sales Gate & Atomic Reservations (INV-03, INV-05)
// ============================================================================

async function isSalesPausedByFlag(env) {
  if (String(env?.SALES_CAPACITY_BLOCKED || "").trim().toLowerCase() === "true") {
    return true;
  }
  try {
    const row = await env.DB.prepare(
      "SELECT value FROM system_settings WHERE key = 'sales_capacity_enabled' LIMIT 1"
    ).first();
    if (row && String(row.value).trim().toLowerCase() === "false") {
      return true;
    }
  } catch {
    // ignore if system_settings unavailable
  }
  return false;
}

export async function getSalesRecruitmentMode(env) {
  try {
    const row = await env.DB.prepare(
      "SELECT value FROM system_settings WHERE key = 'sales_recruitment_mode' LIMIT 1"
    ).first();
    if (row && String(row.value).trim().toLowerCase() === "managed_on_demand") {
      return "managed_on_demand";
    }
  } catch {
    // default fail-closed to strict_pre_enrolled when system_settings unavailable
  }
  return "strict_pre_enrolled";
}

/**
 * Gale-Ryser exact bipartite feasibility check (INV-05 / CAM-09):
 * Given per-tester remaining capacities `remainingSlots[]` (each tester contributes at most 1 slot per campaign)
 * and active campaign demands `demands[]`, returns true iff for every prefix s in 1..M of sorted descending demands:
 *   sum_{j=1..s} D_j <= sum_i min(r_i, s).
 */
export function canFulfillCampaignDemands(remainingSlots, demands) {
  const positiveDemands = (Array.isArray(demands) ? demands : [])
    .map((d) => Number(d))
    .filter((d) => Number.isFinite(d) && d > 0)
    .sort((a, b) => b - a);
  if (positiveDemands.length === 0) return true;

  const positiveSlots = (Array.isArray(remainingSlots) ? remainingSlots : [])
    .map((r) => Number(r))
    .filter((r) => Number.isFinite(r) && r > 0);

  let prefixDemand = 0;
  for (let idx = 0; idx < positiveDemands.length; idx++) {
    const s = idx + 1;
    prefixDemand += positiveDemands[idx];
    let cappedSupply = 0;
    for (const r of positiveSlots) {
      cappedSupply += r < s ? r : s;
    }
    if (prefixDemand > cappedSupply) {
      return false;
    }
  }
  return true;
}

/**
 * Computes the maximum distinct human count K for ONE additional campaign that satisfies
 * the exact Gale-Ryser prefix bound alongside all existing pending unassigned reservations.
 */
function computeMaxAdditionalCampaignCapacity(remainingSlots, pendingDemands) {
  const distinctPositive = remainingSlots.filter((r) => r > 0).length;
  if (distinctPositive === 0) return 0;
  if (!canFulfillCampaignDemands(remainingSlots, pendingDemands)) return 0;

  let lo = 0;
  let hi = distinctPositive;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (canFulfillCampaignDemands(remainingSlots, [...pendingDemands, mid])) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo;
}

/**
 * Computes real available consented human tester supply vs active reservations/assignments
 * for basic (12), standard (15), premium (25).
 * Blocks sales (`purchasable: false, block_reason: 'INSUFFICIENT_VERIFIED_TESTER_CAPACITY'`)
 * whenever verified real human capacity < plan.target_testers (enforcing exact Gale-Ryser bounds).
 */
export async function getPlanAvailability(env, options = {}) {
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const ts = nowIso(nowMs);
  const excludeOrderId = typeof options.excludeOrderId === "string" ? options.excludeOrderId : "";
  const countryNorm = normalizeCountryList(options.target_countries ?? []);
  const targetCountries = countryNorm.ok ? countryNorm.countries : [];

  const allowedProvenances = getAllowedTesterProvenances(env);
  const provPlaceholders = allowedProvenances.map(() => "?").join(", ");

  const [salesPaused, salesRecruitmentMode, testersRes, resRes] = await Promise.all([
    isSalesPausedByFlag(env),
    getSalesRecruitmentMode(env),
    env.DB.prepare(
      `SELECT t.id, t.regions_json, t.capacity_limit, t.provenance,
              COALESCE((
                SELECT COUNT(*) FROM tester_assignments ta
                WHERE ta.tester_id = t.id
                  AND ta.ended_at IS NULL
                  AND ta.state IN ('invited', 'accepted', 'opt_in_reported', 'active_observed', 'review_required')
              ), 0) AS active_assignments
       FROM testers t
       WHERE t.status = 'active'
         AND t.consent_state = 'consented'
         AND t.consented_at IS NOT NULL
         AND t.identity_verified = 1
         AND t.provenance IN (${provPlaceholders})`
    )
      .bind(...allowedProvenances)
      .all(),
    env.DB.prepare(
      `SELECT cr.id, cr.order_id, cr.campaign_id, cr.reserved_humans, cr.status, cr.expires_at,
              COALESCE((
                SELECT COUNT(DISTINCT ta.tester_id)
                FROM tester_assignments ta
                WHERE ta.campaign_id = cr.campaign_id
                  AND ta.ended_at IS NULL
                  AND ta.state IN ('invited', 'accepted', 'opt_in_reported', 'active_observed', 'review_required')
              ), 0) AS assigned_humans
       FROM capacity_reservations cr
       WHERE cr.status IN ('held', 'committed')`
    ).all(),
  ]);

  const rawTesters = testersRes.results || [];
  const eligibleTesters = [];
  for (const t of rawTesters) {
    const regions = safeJsonParse(t.regions_json, []);
    if (targetCountries.length > 0) {
      const compat = isTesterRegionCompatible(regions, targetCountries);
      if (!compat.compatible) continue;
    }
    const remainingSlots = Math.max(0, Number(t.capacity_limit) - Number(t.active_assignments || 0));
    eligibleTesters.push({ id: t.id, remainingSlots, provenance: t.provenance });
  }

  let distinctAvailableHumans = 0;
  let totalRemainingSlots = 0;
  const remainingSlotsList = [];
  for (const t of eligibleTesters) {
    if (t.remainingSlots > 0) {
      distinctAvailableHumans += 1;
      totalRemainingSlots += t.remainingSlots;
      remainingSlotsList.push(t.remainingSlots);
    }
  }

  let activeHeldTotal = 0;
  let committedUnassignedTotal = 0;
  const pendingCampaignDemands = [];
  for (const r of resRes.results || []) {
    if (excludeOrderId && r.order_id === excludeOrderId) continue;
    if (r.status === "held") {
      const expMs = parseUtcMs(r.expires_at);
      if (Number.isFinite(expMs) && expMs > nowMs) {
        const d = Number(r.reserved_humans || 0);
        if (d > 0) {
          activeHeldTotal += d;
          pendingCampaignDemands.push(d);
        }
      }
    } else if (r.status === "committed") {
      const unassigned = Math.max(0, Number(r.reserved_humans || 0) - Number(r.assigned_humans || 0));
      if (unassigned > 0) {
        committedUnassignedTotal += unassigned;
        pendingCampaignDemands.push(unassigned);
      }
    }
  }

  const reservedPendingHumans = activeHeldTotal + committedUnassignedTotal;
  // INV-05 / CAM-09: Exact Gale-Ryser s-campaign prefix bound prevents skewed-capacity inflation!
  const availableHumans = computeMaxAdditionalCampaignCapacity(remainingSlotsList, pendingCampaignDemands);

  const plans = {};
  for (const [tierKey, plan] of Object.entries(PLAN_TERMS_V12A)) {
    let purchasable = true;
    let capacityStatus = "available";
    let blockReason = null;

    if (salesPaused) {
      purchasable = false;
      capacityStatus = "sales_paused";
      blockReason = "SALES_CAPACITY_PAUSED";
    } else if (salesRecruitmentMode === "managed_on_demand") {
      purchasable = true;
      capacityStatus =
        availableHumans >= plan.target_testers ? "available" : "managed_recruitment_open";
      blockReason = null;
    } else if (
      availableHumans < plan.target_testers ||
      !canFulfillCampaignDemands(remainingSlotsList, [...pendingCampaignDemands, plan.target_testers])
    ) {
      purchasable = false;
      capacityStatus = "blocked_insufficient_capacity";
      blockReason = "INSUFFICIENT_VERIFIED_TESTER_CAPACITY";
    }

    plans[tierKey] = {
      ...plan,
      verified_supply: availableHumans,
      purchasable,
      fulfillment_mode: salesRecruitmentMode,
      capacity_status: capacityStatus,
      block_reason: blockReason,
    };
  }

  return {
    ok: true,
    as_of: ts,
    sales_enabled: !salesPaused,
    sales_recruitment_mode: salesRecruitmentMode,
    roster_summary: {
      verified_active_testers: eligibleTesters.length,
      distinct_available_humans: distinctAvailableHumans,
      total_remaining_slots: totalRemainingSlots,
      active_held_reservations: activeHeldTotal,
      committed_unassigned_reservations: committedUnassignedTotal,
      reserved_pending_humans: reservedPendingHumans,
      available_humans: availableHumans,
      target_countries_filter: targetCountries,
      synthetic_roster_included: isSyntheticRosterAllowed(env),
    },
    plans,
  };
}

/**
 * Atomically places a time-bounded capacity hold for a checkout order.
 * Uses a single conditional SQL INSERT...SELECT so concurrent Promise.all requests
 * cannot over-allocate beyond real verified human capacity (CAM-09, INV-05).
 */
export async function reserveCapacityForOrder(env, input = {}, ctx = {}) {
  const orderId = typeof input.order_id === "string" ? input.order_id.trim() : "";
  const campaignId = typeof input.campaign_id === "string" && input.campaign_id.trim() ? input.campaign_id.trim() : null;
  const plan = getPlanTerms(input.plan_tier);
  if (!orderId) {
    return { ok: false, status: 400, code: "ORDER_ID_REQUIRED", error: "order_id is required." };
  }
  if (!plan) {
    return { ok: false, status: 422, code: "INVALID_PLAN_TIER", error: "Valid plan_tier (basic|standard|premium) is required." };
  }

  const countryNorm = normalizeCountryList(input.target_countries ?? []);
  if (!countryNorm.ok) {
    return { ok: false, status: 422, code: countryNorm.code, error: countryNorm.error };
  }
  const targetCountries = countryNorm.countries;
  const nowMs = Number.isFinite(input.nowMs) ? input.nowMs : Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const ts = nowIso(nowMs);
  const ttlMs =
    Number.isFinite(input.ttl_ms) && input.ttl_ms > 0 ? Math.trunc(input.ttl_ms) : DEFAULT_CAPACITY_HOLD_TTL_MS;
  const expiresAt = nowIso(nowMs + ttlMs);

  // Expire stale holds first
  await env.DB.prepare(
    `UPDATE capacity_reservations
     SET status = 'expired', released_at = COALESCE(released_at, ?), updated_at = ?
     WHERE status = 'held' AND expires_at <= ?`
  )
    .bind(ts, ts, ts)
    .run();

  // Check explicit operational sales kill-switch (OPS-02)
  if (await isSalesPausedByFlag(env)) {
    const availability = await getPlanAvailability(env, { target_countries: targetCountries, nowMs });
    return {
      ok: false,
      status: 503,
      code: "SALES_CAPACITY_PAUSED",
      block_reason: "SALES_CAPACITY_PAUSED",
      error: "New sales are temporarily paused while tester capacity is unavailable.",
      availability,
    };
  }

  // Idempotent replay check for same order_id
  const existing = await env.DB.prepare(
    "SELECT * FROM capacity_reservations WHERE order_id = ? LIMIT 1"
  )
    .bind(orderId)
    .first();
  if (existing) {
    if (existing.plan_tier !== plan.tier) {
      return {
        ok: false,
        status: 409,
        code: "RESERVATION_PLAN_MISMATCH",
        error: "Order already holds a reservation for a different plan tier.",
      };
    }
    if (existing.status === "held" || existing.status === "committed") {
      return {
        ok: true,
        status: 200,
        idempotent_replay: true,
        reservation: existing,
      };
    }
    return {
      ok: false,
      status: 409,
      code: "RESERVATION_NOT_ACTIVE",
      error: `Existing capacity reservation for order is in terminal state '${existing.status}'.`,
      reservation: existing,
    };
  }

  const salesRecruitmentMode = await getSalesRecruitmentMode(env);
  if (salesRecruitmentMode === "managed_on_demand") {
    const availability = await getPlanAvailability(env, {
      target_countries: targetCountries,
      excludeOrderId: orderId,
      nowMs,
    });
    const availableHumans = availability.roster_summary.available_humans;
    const holdReason =
      availableHumans >= plan.target_testers ? null : "MANAGED_ON_DEMAND_RECRUITMENT";
    const resId = randomId("cap_", 10);
    try {
      await env.DB.prepare(
        `INSERT INTO capacity_reservations (
           id, order_id, campaign_id, plan_tier, reserved_humans, target_regions_json,
           status, shortfall_count, reason, expires_at, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, 'held', 0, ?, ?, ?, ?)`
      )
        .bind(
          resId,
          orderId,
          campaignId,
          plan.tier,
          plan.target_testers,
          JSON.stringify(targetCountries),
          holdReason,
          expiresAt,
          ts,
          ts
        )
        .run();
    } catch (err) {
      const msg = String(err?.message || err);
      if (msg.includes("UNIQUE") && msg.includes("order_id")) {
        const raced = await env.DB.prepare("SELECT * FROM capacity_reservations WHERE order_id = ? LIMIT 1")
          .bind(orderId)
          .first();
        if (raced && raced.plan_tier === plan.tier && (raced.status === "held" || raced.status === "committed")) {
          return {
            ok: true,
            status: 200,
            idempotent_replay: true,
            fulfillment_mode: "managed_on_demand",
            reservation: raced,
          };
        }
      }
      throw err;
    }

    const reservation = await env.DB.prepare("SELECT * FROM capacity_reservations WHERE id = ? LIMIT 1")
      .bind(resId)
      .first();

    await recordCampaignEvent(env, {
      campaignId,
      dimension: "capacity",
      fromState: "none",
      toState: "held",
      actorId: ctx.actorId || null,
      reason:
        holdReason === "MANAGED_ON_DEMAND_RECRUITMENT"
          ? `Held managed on-demand recruitment slot (${plan.target_testers} target humans) for order ${orderId}`
          : `Reserved ${plan.target_testers} human tester slots for order ${orderId}`,
      requestId: ctx.requestId || null,
      nowMs,
    });

    return {
      ok: true,
      status: 201,
      idempotent_replay: false,
      fulfillment_mode: "managed_on_demand",
      reservation,
    };
  }

  const allowedProvenances = getAllowedTesterProvenances(env);
  const provPlaceholders = allowedProvenances.map(() => "?").join(", ");
  const hasRegionFilter = targetCountries.length > 0 && !targetCountries.includes("GLOBAL");
  const regionPlaceholders = targetCountries.map(() => "?").join(", ");
  const regionClause = hasRegionFilter
    ? `AND json_valid(t.regions_json) AND EXISTS (
         SELECT 1 FROM json_each(t.regions_json) je
         WHERE je.value IN (${regionPlaceholders}) OR je.value = 'GLOBAL'
       )`
    : "";

  const resId = randomId("cap_", 10);
  const sql = `
    INSERT INTO capacity_reservations (
      id, order_id, campaign_id, plan_tier, reserved_humans, target_regions_json,
      status, shortfall_count, reason, expires_at, created_at, updated_at
    )
    WITH eligible_testers AS (
      SELECT t.id,
             (t.capacity_limit - COALESCE((
               SELECT COUNT(*) FROM tester_assignments ta
               WHERE ta.tester_id = t.id
                 AND ta.ended_at IS NULL
                 AND ta.state IN ('invited', 'accepted', 'opt_in_reported', 'active_observed', 'review_required')
             ), 0)) AS rem
      FROM testers t
      WHERE t.status = 'active'
        AND t.consent_state = 'consented'
        AND t.consented_at IS NOT NULL
        AND t.identity_verified = 1
        AND t.provenance IN (${provPlaceholders})
        ${regionClause}
    ),
    positive_testers AS (
      SELECT id, rem FROM eligible_testers WHERE rem > 0
    ),
    pending_demands AS (
      SELECT
        CASE
          WHEN cr.status = 'held' AND cr.expires_at > ? THEN cr.reserved_humans
          WHEN cr.status = 'committed' THEN
            CASE
              WHEN cr.reserved_humans > COALESCE((
                SELECT COUNT(DISTINCT ta2.tester_id) FROM tester_assignments ta2
                WHERE ta2.campaign_id = cr.campaign_id
                  AND ta2.ended_at IS NULL
                  AND ta2.state IN ('invited', 'accepted', 'opt_in_reported', 'active_observed', 'review_required')
              ), 0)
              THEN cr.reserved_humans - COALESCE((
                SELECT COUNT(DISTINCT ta2.tester_id) FROM tester_assignments ta2
                WHERE ta2.campaign_id = cr.campaign_id
                  AND ta2.ended_at IS NULL
                  AND ta2.state IN ('invited', 'accepted', 'opt_in_reported', 'active_observed', 'review_required')
              ), 0)
              ELSE 0
            END
          ELSE 0
        END AS d
      FROM capacity_reservations cr
      WHERE cr.order_id <> ?
        AND cr.status IN ('held', 'committed')
    ),
    all_demands AS (
      SELECT d FROM pending_demands WHERE d > 0
      UNION ALL
      SELECT ? AS d
    ),
    ranked_demands AS (
      SELECT d,
             ROW_NUMBER() OVER (ORDER BY d DESC) AS s,
             SUM(d) OVER (ORDER BY d DESC ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS prefix_demand
      FROM all_demands
    ),
    prefix_checks AS (
      SELECT rd.s,
             rd.prefix_demand,
             COALESCE((
               SELECT SUM(CASE WHEN pt.rem < rd.s THEN pt.rem ELSE rd.s END)
               FROM positive_testers pt
             ), 0) AS capped_supply
      FROM ranked_demands rd
    )
    SELECT ?, ?, ?, ?, ?, ?, 'held', 0, NULL, ?, ?, ?
    FROM (SELECT 1)
    WHERE NOT EXISTS (
      SELECT 1 FROM prefix_checks pc WHERE pc.prefix_demand > pc.capped_supply
    )
  `;

  const bindArgs = [
    ...allowedProvenances,
    ...(hasRegionFilter ? targetCountries : []),
    ts,
    orderId,
    plan.target_testers,
    resId,
    orderId,
    campaignId,
    plan.tier,
    plan.target_testers,
    JSON.stringify(targetCountries),
    expiresAt,
    ts,
    ts,
  ];

  let insertRes;
  try {
    insertRes = await env.DB.prepare(sql).bind(...bindArgs).run();
  } catch (err) {
    const msg = String(err?.message || err);
    if (msg.includes("UNIQUE") && msg.includes("order_id")) {
      const raced = await env.DB.prepare("SELECT * FROM capacity_reservations WHERE order_id = ? LIMIT 1")
        .bind(orderId)
        .first();
      if (raced && raced.plan_tier === plan.tier && (raced.status === "held" || raced.status === "committed")) {
        return { ok: true, status: 200, idempotent_replay: true, reservation: raced };
      }
    }
    throw err;
  }

  const changes = Number(insertRes?.meta?.changes ?? insertRes?.changes ?? 0);
  if (changes === 0) {
    const availability = await getPlanAvailability(env, { target_countries: targetCountries, nowMs });
    return {
      ok: false,
      status: 409,
      code: "INSUFFICIENT_VERIFIED_TESTER_CAPACITY",
      block_reason: "INSUFFICIENT_VERIFIED_TESTER_CAPACITY",
      error: `Verified consented human tester supply (${availability.roster_summary.available_humans}) is below required ${plan.target_testers} for plan '${plan.tier}'.`,
      availability,
    };
  }

  const reservation = await env.DB.prepare("SELECT * FROM capacity_reservations WHERE id = ? LIMIT 1")
    .bind(resId)
    .first();

  await recordCampaignEvent(env, {
    campaignId,
    dimension: "capacity",
    fromState: "none",
    toState: "held",
    actorId: ctx.actorId || null,
    reason: `Reserved ${plan.target_testers} human tester slots for order ${orderId}`,
    requestId: ctx.requestId || null,
    nowMs,
  });

  return {
    ok: true,
    status: 201,
    idempotent_replay: false,
    reservation,
  };
}

/**
 * Commits a capacity reservation when payment settles, OR transitions to `blocked_shortfall`
 * if capacity disappeared after payment — strictly keeping the paid order & entitlement INTACT (INV-03/INV-05).
 */
export async function commitOrBlockCapacityOnPayment(env, input = {}, ctx = {}) {
  const orderId = typeof input.order_id === "string" ? input.order_id.trim() : "";
  if (!orderId) {
    return { ok: false, status: 400, code: "ORDER_ID_REQUIRED", error: "order_id is required." };
  }

  const order = await env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? LIMIT 1")
    .bind(orderId)
    .first();
  if (!order) {
    return { ok: false, status: 404, code: "ORDER_NOT_FOUND", error: "Payment order not found." };
  }

  const campaignId =
    (typeof input.campaign_id === "string" && input.campaign_id.trim()) || order.campaign_id || null;
  const planTier = input.plan_tier || order.plan_tier;
  const plan = getPlanTerms(planTier);
  if (!plan) {
    return { ok: false, status: 422, code: "INVALID_PLAN_TIER", error: `Unsupported plan_tier '${planTier}'.` };
  }

  const nowMs = Number.isFinite(input.nowMs) ? input.nowMs : Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const ts = nowIso(nowMs);

  const existing = await env.DB.prepare("SELECT * FROM capacity_reservations WHERE order_id = ? LIMIT 1")
    .bind(orderId)
    .first();

  if (existing && existing.status === "committed") {
    return {
      ok: true,
      status: 200,
      idempotent_replay: true,
      reservation_status: "committed",
      fulfillment_state: "fulfilled",
      paid_order_intact: true,
      shortfall_count: 0,
      reservation: existing,
    };
  }

  let targetCountries = [];
  if (input.target_countries !== undefined) {
    const norm = normalizeCountryList(input.target_countries);
    targetCountries = norm.ok ? norm.countries : [];
  } else if (existing?.target_regions_json) {
    targetCountries = safeJsonParse(existing.target_regions_json, []);
  } else if (campaignId) {
    const campRow = await env.DB.prepare("SELECT target_countries_json FROM campaigns WHERE id = ? LIMIT 1")
      .bind(campaignId)
      .first();
    targetCountries = safeJsonParse(campRow?.target_countries_json, []);
  }

  // Re-evaluate LIVE verified capacity excluding this order's own prior hold
  const [availability, salesRecruitmentMode] = await Promise.all([
    getPlanAvailability(env, {
      target_countries: targetCountries,
      excludeOrderId: orderId,
      nowMs,
    }),
    getSalesRecruitmentMode(env),
  ]);
  const availableHumans = availability.roster_summary.available_humans;
  const isManagedOnDemand = salesRecruitmentMode === "managed_on_demand";

  // Check if prior hold expired OR live verified supply dropped below target_testers
  const holdExpired =
    existing && existing.status === "held" && Number.isFinite(parseUtcMs(existing.expires_at))
      ? parseUtcMs(existing.expires_at) <= nowMs
      : false;
  const hasSufficientCapacity = availableHumans >= plan.target_testers;

  if (hasSufficientCapacity || isManagedOnDemand) {
    const commitReason = hasSufficientCapacity
      ? holdExpired
        ? "COMMITTED_AFTER_HOLD_EXPIRY_WITH_LIVE_SUPPLY"
        : "COMMITTED_ON_PAYMENT"
      : "COMMITTED_MANAGED_RECRUITMENT_QUEUE";
    const resId = existing ? existing.id : randomId("cap_", 10);
    const stmts = [];
    if (existing) {
      stmts.push(
        env.DB.prepare(
          `UPDATE capacity_reservations
           SET campaign_id = COALESCE(campaign_id, ?),
               status = 'committed',
               shortfall_count = 0,
               reason = ?,
               committed_at = ?,
               updated_at = ?
           WHERE id = ?`
        ).bind(
          campaignId,
          commitReason,
          ts,
          ts,
          existing.id
        )
      );
    } else {
      stmts.push(
        env.DB.prepare(
          `INSERT INTO capacity_reservations (
             id, order_id, campaign_id, plan_tier, reserved_humans, target_regions_json,
             status, shortfall_count, reason, expires_at, committed_at, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, 'committed', 0, ?, ?, ?, ?, ?)`
        ).bind(
          resId,
          orderId,
          campaignId,
          plan.tier,
          plan.target_testers,
          JSON.stringify(targetCountries),
          commitReason,
          ts,
          ts,
          ts,
          ts
        )
      );
    }

    stmts.push(
      env.DB.prepare(
        `UPDATE payment_orders
         SET fulfillment_state = 'fulfilled'
         WHERE id = ?`
      ).bind(orderId)
    );

    if (campaignId) {
      const deliveryCaseSql = isManagedOnDemand
        ? "CASE WHEN delivery_state IN ('draft', 'blocked_capacity') THEN 'recruiting' ELSE delivery_state END"
        : "CASE WHEN delivery_state = 'blocked_capacity' THEN 'recruiting' ELSE delivery_state END";
      stmts.push(
        env.DB.prepare(
          `UPDATE campaigns
           SET delivery_state = ${deliveryCaseSql},
               updated_at = ?
           WHERE id = ?`
        ).bind(ts, campaignId)
      );
    }

    await env.DB.batch(stmts);
    const committed = await env.DB.prepare("SELECT * FROM capacity_reservations WHERE id = ? LIMIT 1")
      .bind(resId)
      .first();

    await recordCampaignEvent(env, {
      campaignId,
      dimension: "capacity",
      fromState: existing?.status || "none",
      toState: "committed",
      actorId: ctx.actorId || null,
      reason: hasSufficientCapacity
        ? "Payment settled and verified human tester capacity committed"
        : "Payment settled and queued for managed on-demand human tester recruitment",
      requestId: ctx.requestId || null,
      nowMs,
    });

    return {
      ok: true,
      status: 200,
      idempotent_replay: false,
      reservation_status: "committed",
      fulfillment_state: "fulfilled",
      fulfillment_mode: salesRecruitmentMode,
      paid_order_intact: true,
      shortfall_count: 0,
      available_humans: availableHumans,
      required_humans: plan.target_testers,
      reservation: committed,
    };
  }

  // SHORTFALL PATH (INV-03 & INV-05):
  // Capacity disappeared after payment! NEVER cancel/delete the paid order or fabricate phantom testers!
  const shortfallCount = Math.max(1, plan.target_testers - availableHumans);
  const reasonCode = holdExpired
    ? "HOLD_EXPIRED_AND_CAPACITY_SHORTFALL_AFTER_PAYMENT"
    : "CAPACITY_DISAPPEARED_AFTER_PAYMENT";
  const resId = existing ? existing.id : randomId("cap_", 10);

  const stmts = [];
  if (existing) {
    stmts.push(
      env.DB.prepare(
        `UPDATE capacity_reservations
         SET campaign_id = COALESCE(campaign_id, ?),
             status = 'blocked_shortfall',
             shortfall_count = ?,
             reason = ?,
             updated_at = ?
         WHERE id = ?`
      ).bind(campaignId, shortfallCount, reasonCode, ts, existing.id)
    );
  } else {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO capacity_reservations (
           id, order_id, campaign_id, plan_tier, reserved_humans, target_regions_json,
           status, shortfall_count, reason, expires_at, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, 'blocked_shortfall', ?, ?, ?, ?, ?)`
      ).bind(
        resId,
        orderId,
        campaignId,
        plan.tier,
        plan.target_testers,
        JSON.stringify(targetCountries),
        shortfallCount,
        reasonCode,
        ts,
        ts,
        ts
      )
    );
  }

  // Paid order stays PAID and intact; ONLY fulfillment_state becomes blocked_shortfall
  stmts.push(
    env.DB.prepare(
      `UPDATE payment_orders
       SET fulfillment_state = 'blocked_shortfall',
           review_reason = COALESCE(review_reason, ?)
       WHERE id = ?`
    ).bind(reasonCode, orderId)
  );

  if (campaignId) {
    stmts.push(
      env.DB.prepare(
        `UPDATE campaigns
         SET delivery_state = 'blocked_capacity',
             revision = revision + 1,
             updated_at = ?
         WHERE id = ?`
      ).bind(ts, campaignId)
    );
  }

  await env.DB.batch(stmts);

  // Idempotently open a linked high-priority support case so customer & operator have a resolution path
  let supportCase = await env.DB.prepare(
    `SELECT * FROM support_cases
     WHERE order_id = ? AND category = 'capacity_shortfall' AND status NOT IN ('resolved', 'closed')
     LIMIT 1`
  )
    .bind(orderId)
    .first();

  if (!supportCase) {
    const caseId = randomId("sup_", 10);
    const msgId = randomId("smsg_", 10);
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO support_cases (
           id, user_id, campaign_id, order_id, category, subject, status, priority, created_at, updated_at
         ) VALUES (?, ?, ?, ?, 'capacity_shortfall', ?, 'open', 'high', ?, ?)`
      ).bind(
        caseId,
        order.user_id,
        campaignId,
        orderId,
        `Capacity shortfall for paid order ${orderId} (${availableHumans}/${plan.target_testers} verified testers available)`,
        ts,
        ts
      ),
      env.DB.prepare(
        `INSERT INTO support_messages (id, case_id, author_id, author_role, body, internal_only, created_at)
         VALUES (?, ?, ?, 'system', ?, 0, ?)`
      ).bind(
        msgId,
        caseId,
        order.user_id,
        `Your paid order (${orderId}) and entitlement remain intact. Currently ${availableHumans} of ${plan.target_testers} required verified human testers are available (shortfall: ${shortfallCount}). Support will coordinate real tester supply or approved refund/retest resolution.`,
        ts
      ),
    ]);
    supportCase = await env.DB.prepare("SELECT * FROM support_cases WHERE id = ? LIMIT 1")
      .bind(caseId)
      .first();

    // Mirror capacity shortfall escalation into v12b_support_tickets so both Customer & Admin Support UIs display it
    try {
      const v12bTicketId = `tkt_${caseId}`;
      const existingTicket = await env.DB.prepare("SELECT id FROM v12b_support_tickets WHERE id = ? LIMIT 1")
        .bind(v12bTicketId)
        .first();
      if (!existingTicket) {
        await env.DB.batch([
          env.DB.prepare(
            `INSERT INTO v12b_support_tickets (
               id, user_id, campaign_id, order_id, category, priority, subject, state, created_at, updated_at
             ) VALUES (?, ?, ?, ?, 'testing', 'high', ?, 'open', ?, ?)`
          ).bind(
            v12bTicketId,
            order.user_id,
            campaignId,
            orderId,
            `Capacity shortfall for paid order ${orderId} (${availableHumans}/${plan.target_testers} verified testers available)`,
            ts,
            ts
          ),
          env.DB.prepare(
            `INSERT INTO v12b_support_messages (
               id, ticket_id, author_user_id, author_role, author_alias, visibility, body, created_at
             ) VALUES (?, ?, ?, 'admin', 'GOOtester Ops', 'customer_visible', ?, ?)`
          ).bind(
            randomId("smsg_", 10),
            v12bTicketId,
            order.user_id,
            `Your paid order (${orderId}) and entitlement remain intact. Currently ${availableHumans} of ${plan.target_testers} required verified human testers are available (shortfall: ${shortfallCount}). Support will coordinate real tester supply or approved refund/retest resolution.`,
            ts
          )
        ]);
      }
    } catch {
      // graceful fallback on minimal pre-0004 fixtures
    }
  }

  const blockedRes = await env.DB.prepare("SELECT * FROM capacity_reservations WHERE id = ? LIMIT 1")
    .bind(resId)
    .first();

  await recordCampaignEvent(env, {
    campaignId,
    dimension: "campaign",
    fromState: "draft",
    toState: "blocked_capacity",
    actorId: ctx.actorId || null,
    reason: reasonCode,
    requestId: ctx.requestId || null,
    nowMs,
  });

  await writeAuditSafe(env, {
    userId: order.user_id,
    actorType: "system",
    eventType: "capacity.blocked_shortfall_after_payment",
    targetId: orderId,
    requestId: ctx.requestId,
    outcome: "blocked",
    metadata: {
      campaign_id: campaignId,
      plan_tier: plan.tier,
      available_humans: availableHumans,
      required_humans: plan.target_testers,
      shortfall_count: shortfallCount,
      support_case_id: supportCase?.id || null,
    },
  });

  return {
    ok: true,
    status: 200,
    idempotent_replay: false,
    reservation_status: "blocked_shortfall",
    fulfillment_state: "blocked_shortfall",
    delivery_state: "blocked_capacity",
    paid_order_intact: true,
    shortfall_count: shortfallCount,
    available_humans: availableHumans,
    required_humans: plan.target_testers,
    support_case_id: supportCase?.id || null,
    reservation: blockedRes,
  };
}

export async function releaseCapacityReservation(env, orderId, reason = "CHECKOUT_CANCELED", ctx = {}) {
  const existing = await env.DB.prepare("SELECT * FROM capacity_reservations WHERE order_id = ? LIMIT 1")
    .bind(orderId)
    .first();
  if (!existing) {
    return { ok: false, status: 404, code: "RESERVATION_NOT_FOUND", error: "Reservation not found." };
  }
  if (existing.status === "committed") {
    return {
      ok: false,
      status: 409,
      code: "CANNOT_RELEASE_COMMITTED_RESERVATION",
      error: "Cannot release a committed paid reservation directly; use refund/cancellation workflow.",
    };
  }
  if (existing.status === "released" || existing.status === "expired") {
    return { ok: true, status: 200, idempotent_replay: true, reservation: existing };
  }
  const ts = nowIso(ctx.nowMs);
  const nextStatus = reason === "EXPIRED" ? "expired" : "released";
  await env.DB.prepare(
    `UPDATE capacity_reservations
     SET status = ?, reason = ?, released_at = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(nextStatus, String(reason).slice(0, 120), ts, ts, existing.id)
    .run();

  const updated = await env.DB.prepare("SELECT * FROM capacity_reservations WHERE id = ? LIMIT 1")
    .bind(existing.id)
    .first();
  return { ok: true, status: 200, idempotent_replay: false, reservation: updated };
}

// ============================================================================
// 5. Setup Attestation, Operator Review & Service Window Lifecycle (INV-04)
// ============================================================================

async function getActiveEntitlement(env, campaignId) {
  return env.DB.prepare(
    `SELECT * FROM campaign_entitlements
     WHERE campaign_id = ? AND status = 'active' AND source_type IN ('dodo_paid', 'admin_waiver')
     LIMIT 1`
  )
    .bind(campaignId)
    .first();
}

export async function saveSetupAttestation(env, user, campaignId, input = {}, ctx = {}) {
  if (!user || !user.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1").bind(campaignId).first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }
  if (camp.user_id !== user.id && !isAdminOrOperator(user)) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "You do not own this campaign." };
  }
  const entitlement = await getActiveEntitlement(env, camp.id);
  if (!entitlement) {
    return {
      ok: false,
      status: 402,
      code: "ENTITLEMENT_REQUIRED",
      error: "Active paid or waived entitlement is required before setup attestation.",
    };
  }

  if (input.group_confirmed !== true) {
    return {
      ok: false,
      status: 422,
      code: "GROUP_CONFIRMATION_REQUIRED",
      error: "Confirm Google Group / tester list setup in Play Console.",
    };
  }

  // Developer selects their own target countries — NEVER force "all countries"!
  const countryNorm = normalizeCountryList(input.target_countries ?? input.allowed_countries ?? []);
  if (!countryNorm.ok || countryNorm.countries.length === 0) {
    return {
      ok: false,
      status: 422,
      code: countryNorm.ok ? "TARGET_COUNTRIES_REQUIRED" : countryNorm.code,
      error: countryNorm.ok
        ? "Select at least one target country/region for your closed track (all countries is NOT required)."
        : countryNorm.error,
    };
  }

  const optinInput =
    typeof input.play_optin_url === "string" && input.play_optin_url.trim()
      ? input.play_optin_url.trim()
      : camp.play_optin_url || canonicalPlayOptInUrl(camp.app_package);
  const optinCheck = validatePlayOptInUrl(optinInput, camp.app_package);
  if (!optinCheck.ok) {
    return { ok: false, status: 422, code: optinCheck.code, error: optinCheck.error };
  }

  const ts = nowIso(ctx.nowMs);
  const checklistVersion = String(input.checklist_version || "v12a-setup-1").slice(0, 48);
  const countriesJson = JSON.stringify(countryNorm.countries);

  // Ensure owner-scoped application exists and carries selected countries (all_countries_required = 0)
  const appRes = await upsertApplication(
    env,
    { id: camp.user_id },
    {
      package_id: camp.app_package,
      display_name: camp.app_name,
      allowed_countries: countryNorm.countries,
    },
    ctx
  );

  await env.DB.batch([
    env.DB.prepare(
      `UPDATE campaigns
       SET application_id = ?,
           play_optin_url = ?,
           group_confirmed = 1,
           countries_confirmed = 1,
           target_countries_json = ?,
           setup_state = 'attested',
           setup_attested_at = ?,
           setup_attested_by = ?,
           setup_checklist_version = ?,
           revision = revision + 1,
           updated_at = ?
       WHERE id = ?`
    ).bind(
      appRes.ok ? appRes.application.id : camp.application_id,
      optinCheck.canonical_url,
      countriesJson,
      ts,
      user.id,
      checklistVersion,
      ts,
      camp.id
    ),
    env.DB.prepare(
      `INSERT INTO setup_observations (
         id, campaign_id, source, kind, http_status, reachability_status, eligibility_status,
         observed_at, received_at, review_state, actor_id, notes
       ) VALUES (?, ?, 'customer_attestation', 'setup_checklist', NULL, 'unknown', 'unknown', ?, ?, 'pending', ?, ?)`
    ).bind(
      randomId("sobs_", 10),
      camp.id,
      ts,
      ts,
      user.id,
      `Countries selected: ${countryNorm.countries.join(",")}; all_countries_required=false`
    ),
  ]);

  await recordCampaignEvent(env, {
    campaignId: camp.id,
    dimension: "setup",
    fromState: camp.setup_state || "missing",
    toState: "attested",
    actorId: user.id,
    reason: "Customer attested Play Console closed-track prerequisites",
    requestId: ctx.requestId,
    nowMs: ctx.nowMs,
  });

  return {
    ok: true,
    status: 200,
    campaign_id: camp.id,
    setup_state: "attested",
    target_countries: countryNorm.countries,
    all_countries_required: false,
    play_optin_url: optinCheck.canonical_url,
    service_window_started: false,
  };
}

export async function reviewCampaignSetup(env, operatorUser, campaignId, input = {}, ctx = {}) {
  if (!isAdminOrOperator(operatorUser)) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "Operator or admin privileges required." };
  }
  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1").bind(campaignId).first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }

  const decision = typeof input.decision === "string" ? input.decision.trim() : "";
  if (decision !== "ready_for_recruitment" && decision !== "review_required") {
    return {
      ok: false,
      status: 422,
      code: "INVALID_SETUP_DECISION",
      error: "decision must be 'ready_for_recruitment' or 'review_required'.",
    };
  }
  if (decision === "ready_for_recruitment" && camp.setup_state !== "attested" && camp.setup_state !== "review_required") {
    return {
      ok: false,
      status: 409,
      code: "SETUP_ATTESTATION_REQUIRED",
      error: "Customer setup attestation is required before marking setup ready_for_recruitment.",
    };
  }

  const ts = nowIso(ctx.nowMs);
  const reason = typeof input.reason === "string" ? input.reason.trim().slice(0, 300) : null;

  await env.DB.batch([
    env.DB.prepare(
      `UPDATE campaigns
       SET setup_state = ?,
           delivery_state = CASE
             WHEN ? = 'ready_for_recruitment' AND delivery_state = 'draft' THEN 'recruiting'
             ELSE delivery_state
           END,
           status = CASE
             WHEN ? = 'ready_for_recruitment' AND status IN ('awaiting_setup', 'onboarding', 'awaiting_device_capacity', 'queued', 'draft') THEN 'active'
             ELSE status
           END,
           revision = revision + 1,
           updated_at = ?
       WHERE id = ?`
    ).bind(decision, decision, decision, ts, camp.id),
    env.DB.prepare(
      `INSERT INTO setup_observations (
         id, campaign_id, source, kind, reachability_status, eligibility_status,
         observed_at, received_at, review_state, actor_id, notes
       ) VALUES (?, ?, 'operator_review', 'setup_review', 'reviewed', 'unknown', ?, ?, ?, ?, ?)`
    ).bind(
      randomId("sobs_", 10),
      camp.id,
      ts,
      ts,
      decision === "ready_for_recruitment" ? "approved" : "rejected",
      operatorUser.id,
      reason
    ),
  ]);

  // Keep V12-B campaign_setup_reviews aligned when table is present
  try {
    const v12bReviewState = decision === "ready_for_recruitment" ? "accepted" : "changes_requested";
    await env.DB.prepare(
      `INSERT INTO campaign_setup_reviews (
         id, campaign_id, group_saved_attested, admin_review_state, admin_review_note, reviewed_by_user_id, reviewed_at, updated_at
       ) VALUES (?, ?, 1, ?, ?, ?, ?, ?)
       ON CONFLICT(campaign_id) DO UPDATE SET
         admin_review_state = excluded.admin_review_state,
         admin_review_note = COALESCE(excluded.admin_review_note, campaign_setup_reviews.admin_review_note),
         reviewed_by_user_id = excluded.reviewed_by_user_id,
         reviewed_at = excluded.reviewed_at,
         updated_at = excluded.updated_at`
    )
      .bind(randomId("srw_", 10), camp.id, v12bReviewState, reason, operatorUser.id, ts, ts)
      .run();
  } catch {
    // graceful fallback on minimal pre-0004 fixtures
  }

  await recordCampaignEvent(env, {
    campaignId: camp.id,
    dimension: "setup",
    fromState: camp.setup_state,
    toState: decision,
    actorId: operatorUser.id,
    reason: reason || `Operator marked setup ${decision}`,
    requestId: ctx.requestId,
    nowMs: ctx.nowMs,
  });

  let orchestration = null;
  if (decision === "ready_for_recruitment" && input.auto_orchestrate !== false) {
    try {
      orchestration = await autoOrchestrateOnSetupAccepted(env, camp.id, operatorUser, ctx);
    } catch (err) {
      orchestration = {
        ok: false,
        skipped: true,
        error: String(err?.message || err).slice(0, 200),
      };
    }
  }

  return {
    ok: true,
    status: 200,
    campaign_id: camp.id,
    setup_state: decision,
    reviewed_at: ts,
    service_window_started: Boolean(orchestration?.service_window_status === "active"),
    ...(orchestration ? { orchestration } : {}),
  };
}

/**
 * Starts a contractual service window ONLY when setup is ready AND actual recruitment start
 * is explicitly recorded (NEVER at checkout!).
 */
export async function startServiceWindow(env, operatorUser, campaignId, input = {}, ctx = {}) {
  if (!isAdminOrOperator(operatorUser)) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "Operator or admin privileges required." };
  }
  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1").bind(campaignId).first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }

  const entitlement = await getActiveEntitlement(env, camp.id);
  if (!entitlement) {
    return {
      ok: false,
      status: 402,
      code: "ENTITLEMENT_REQUIRED",
      error: "Cannot start service window without an active entitlement.",
    };
  }

  if (camp.setup_state !== "ready_for_recruitment") {
    return {
      ok: false,
      status: 409,
      code: "SETUP_NOT_READY",
      error: `Service window cannot start while setup_state is '${camp.setup_state || "missing"}'. Setup must be ready_for_recruitment.`,
    };
  }

  const nowMs = Number.isFinite(input.nowMs) ? input.nowMs : Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const recruitmentStartRaw = input.recruitment_started_at;
  const recruitmentStartMs = parseUtcMs(recruitmentStartRaw);
  if (!Number.isFinite(recruitmentStartMs)) {
    return {
      ok: false,
      status: 422,
      code: "RECRUITMENT_START_REQUIRED",
      error: "Valid UTC timestamp recruitment_started_at is required to start the service window (never starts at checkout).",
    };
  }

  // Require either already-assigned real testers OR verified available supply
  const attemptNo =
    Number.isInteger(input.attempt_no) && input.attempt_no >= 1 ? input.attempt_no : 1;

  const assignedCountRow = await env.DB.prepare(
    `SELECT COUNT(DISTINCT tester_id) AS cnt FROM tester_assignments
     WHERE campaign_id = ? AND attempt_no = ? AND ended_at IS NULL
       AND state IN ('invited', 'accepted', 'opt_in_reported', 'active_observed', 'review_required')`
  )
    .bind(camp.id, attemptNo)
    .first();
  const assignedCount = Number(assignedCountRow?.cnt || 0);
  if (assignedCount === 0 && input.allow_zero_assigned !== true) {
    return {
      ok: false,
      status: 409,
      code: "RECRUITMENT_NOT_STARTED",
      error: "Assign at least one consented real human tester before starting the contractual service window.",
    };
  }

  const plan = getPlanTerms(entitlement.plan_tier || camp.plan_tier) || PLAN_TERMS_V12A.standard;
  const serviceDays = Number(entitlement.duration_days || camp.target_days || plan.service_days);
  const bufferDays = Number(entitlement.buffer_days ?? camp.buffer_days ?? plan.buffer_days);
  const termsVersion = entitlement.terms_version || camp.terms_version || plan.terms_version;

  const ts = nowIso(nowMs);
  const startedMs = Number.isFinite(parseUtcMs(input.started_at))
    ? parseUtcMs(input.started_at)
    : recruitmentStartMs;
  const startedAt = nowIso(startedMs);
  const recruitmentStartedAt = nowIso(recruitmentStartMs);
  const setupReadyAt =
    typeof input.setup_ready_at === "string" && Number.isFinite(parseUtcMs(input.setup_ready_at))
      ? new Date(parseUtcMs(input.setup_ready_at)).toISOString()
      : ts;
  const serviceEndAt = nowIso(startedMs + serviceDays * MS_PER_DAY);
  const bufferEndAt = nowIso(startedMs + (serviceDays + bufferDays) * MS_PER_DAY);

  const existingWin = await env.DB.prepare(
    "SELECT * FROM service_windows WHERE campaign_id = ? AND attempt_no = ? LIMIT 1"
  )
    .bind(camp.id, attemptNo)
    .first();

  let windowId;
  if (existingWin) {
    if (existingWin.status === "active" && existingWin.started_at) {
      return { ok: true, status: 200, idempotent_replay: true, service_window: existingWin };
    }
    if (existingWin.status !== "pending_start") {
      return {
        ok: false,
        status: 409,
        code: "SERVICE_WINDOW_ALREADY_CLOSED",
        error: `Service window attempt ${attemptNo} is in state '${existingWin.status}'.`,
      };
    }
    windowId = existingWin.id;
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE service_windows
         SET status = 'active',
             setup_ready_at = ?,
             recruitment_started_at = ?,
             started_at = ?,
             service_end_at = ?,
             buffer_end_at = ?,
             started_by = ?,
             updated_at = ?
         WHERE id = ?`
      ).bind(setupReadyAt, recruitmentStartedAt, startedAt, serviceEndAt, bufferEndAt, operatorUser.id, ts, windowId),
      env.DB.prepare(
        `UPDATE tester_assignments SET service_window_id = ? WHERE campaign_id = ? AND attempt_no = ? AND service_window_id IS NULL`
      ).bind(windowId, camp.id, attemptNo),
      env.DB.prepare(
        `UPDATE campaigns
         SET delivery_state = 'ongoing',
             status = 'active',
             current_day = MAX(1, COALESCE(current_day, 0)),
             revision = revision + 1,
             updated_at = ?
         WHERE id = ?`
      ).bind(ts, camp.id),
    ]);
  } else {
    windowId = randomId("sw_", 10);
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO service_windows (
           id, campaign_id, attempt_no, retest_case_id, plan_tier, service_days, buffer_days,
           terms_version, status, setup_ready_at, recruitment_started_at, started_at,
           service_end_at, buffer_end_at, extensions_json, started_by, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, '[]', ?, ?, ?)`
      ).bind(
        windowId,
        camp.id,
        attemptNo,
        input.retest_case_id || null,
        plan.tier,
        serviceDays,
        bufferDays,
        termsVersion,
        setupReadyAt,
        recruitmentStartedAt,
        startedAt,
        serviceEndAt,
        bufferEndAt,
        operatorUser.id,
        ts,
        ts
      ),
      env.DB.prepare(
        `UPDATE tester_assignments SET service_window_id = ? WHERE campaign_id = ? AND attempt_no = ? AND service_window_id IS NULL`
      ).bind(windowId, camp.id, attemptNo),
      env.DB.prepare(
        `UPDATE campaigns
         SET delivery_state = 'ongoing',
             status = 'active',
             current_day = MAX(1, COALESCE(current_day, 0)),
             revision = revision + 1,
             updated_at = ?
         WHERE id = ?`
      ).bind(ts, camp.id),
    ]);
  }

  // Transition bound V12.2 service_entitlements -> in_service (graceful on pre-0010 fixtures)
  try {
    await env.DB.prepare(
      `UPDATE service_entitlements
       SET state = 'in_service', revision = revision + 1, updated_at = ?
       WHERE id IN (SELECT entitlement_id FROM entitlement_bindings WHERE campaign_id = ?)
         AND state = 'bound'`
    )
      .bind(ts, camp.id)
      .run();
  } catch {
    // graceful fallback on pre-0010 fixtures
  }

  await syncCampaignProgressCounters(env, camp.id, { nowMs });

  await recordCampaignEvent(env, {
    campaignId: camp.id,
    serviceWindowId: windowId,
    dimension: "campaign",
    fromState: camp.delivery_state || "recruiting",
    toState: "ongoing",
    actorId: operatorUser.id,
    reason: `Service window attempt ${attemptNo} started after setup ready + recruitment start`,
    requestId: ctx.requestId,
    nowMs,
  });

  const win = await env.DB.prepare("SELECT * FROM service_windows WHERE id = ? LIMIT 1").bind(windowId).first();
  return { ok: true, status: 201, idempotent_replay: false, service_window: win };
}

export async function extendServiceWindow(env, operatorUser, serviceWindowId, input = {}, ctx = {}) {
  if (!isAdminOrOperator(operatorUser)) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "Operator or admin privileges required." };
  }
  const win = await env.DB.prepare("SELECT * FROM service_windows WHERE id = ? LIMIT 1")
    .bind(serviceWindowId)
    .first();
  if (!win) {
    return { ok: false, status: 404, code: "SERVICE_WINDOW_NOT_FOUND", error: "Service window not found." };
  }
  if (!win.started_at || !win.service_end_at) {
    return { ok: false, status: 409, code: "SERVICE_WINDOW_NOT_STARTED", error: "Cannot extend an unstarted service window." };
  }
  const addedDays = Number(input.added_days);
  if (!Number.isInteger(addedDays) || addedDays < 1 || addedDays > 30) {
    return { ok: false, status: 422, code: "INVALID_EXTENSION_DAYS", error: "added_days must be an integer between 1 and 30." };
  }
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (!reason) {
    return { ok: false, status: 422, code: "REASON_REQUIRED", error: "Audited extension reason is required." };
  }

  const nowMs = Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const ts = nowIso(nowMs);
  const prevExtensions = safeJsonParse(win.extensions_json, []);
  const nextServiceEndMs = parseUtcMs(win.service_end_at) + addedDays * MS_PER_DAY;
  const nextBufferEndMs = parseUtcMs(win.buffer_end_at || win.service_end_at) + addedDays * MS_PER_DAY;
  const extEntry = {
    id: randomId("ext_", 8),
    added_days: addedDays,
    reason: reason.slice(0, 300),
    support_case_id: input.support_case_id || null,
    approved_by: operatorUser.id,
    approved_at: ts,
  };
  const nextExtensions = [...prevExtensions, extEntry];

  await env.DB.prepare(
    `UPDATE service_windows
     SET service_end_at = ?, buffer_end_at = ?, extensions_json = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(nowIso(nextServiceEndMs), nowIso(nextBufferEndMs), JSON.stringify(nextExtensions), ts, win.id)
    .run();

  await recordCampaignEvent(env, {
    campaignId: win.campaign_id,
    serviceWindowId: win.id,
    dimension: "campaign",
    fromState: win.status,
    toState: win.status,
    actorId: operatorUser.id,
    reason: `Extended service window by +${addedDays}d: ${reason}`,
    requestId: ctx.requestId,
    nowMs,
  });

  const updated = await env.DB.prepare("SELECT * FROM service_windows WHERE id = ? LIMIT 1").bind(win.id).first();
  return { ok: true, status: 200, service_window: updated, extension: extEntry };
}

// ============================================================================
// 6. Real Human Tester Assignments & Replacement (INV-05, INV-06)
// ============================================================================

async function resolveCampaignAllowedCountries(env, camp) {
  let countries = safeJsonParse(camp.target_countries_json, []);
  if ((!Array.isArray(countries) || countries.length === 0) && camp.application_id) {
    const app = await env.DB.prepare("SELECT allowed_countries_json FROM applications WHERE id = ? LIMIT 1")
      .bind(camp.application_id)
      .first();
    countries = safeJsonParse(app?.allowed_countries_json, []);
  }
  return Array.isArray(countries) ? countries : [];
}

/**
 * Assigns real consented human testers to a campaign attempt.
 * Enforces:
 * - Active entitlement (INV-04)
 * - 1 real human = at most 1 assignment per campaign attempt (INV-05, CAM-08)
 * - Region compatibility with developer's selected countries (no forced all-countries)
 * - Workload capacity_limit per tester
 * - Replacement testers start fresh with zero inherited days (INV-06, CAM-12)
 */
export async function assignConsentedTesters(env, operatorUser, campaignId, input = {}, ctx = {}) {
  if (!isAdminOrOperator(operatorUser)) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "Operator or admin privileges required." };
  }
  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1").bind(campaignId).first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }

  const entitlement = await getActiveEntitlement(env, camp.id);
  if (!entitlement) {
    return {
      ok: false,
      status: 402,
      code: "ENTITLEMENT_REQUIRED",
      error: "Cannot assign testers without an active campaign entitlement (INV-04).",
    };
  }

  const attemptNo = Number.isInteger(input.attempt_no) && input.attempt_no >= 1 ? input.attempt_no : 1;
  const serviceWindow = await env.DB.prepare(
    "SELECT * FROM service_windows WHERE campaign_id = ? AND attempt_no = ? LIMIT 1"
  )
    .bind(camp.id, attemptNo)
    .first();

  const replacedAssignmentId =
    typeof input.replaced_assignment_id === "string" && input.replaced_assignment_id.trim()
      ? input.replaced_assignment_id.trim()
      : null;

  let replacedAssignment = null;
  if (replacedAssignmentId) {
    replacedAssignment = await env.DB.prepare(
      "SELECT * FROM tester_assignments WHERE id = ? AND campaign_id = ? LIMIT 1"
    )
      .bind(replacedAssignmentId, camp.id)
      .first();
    if (!replacedAssignment) {
      return {
        ok: false,
        status: 404,
        code: "REPLACED_ASSIGNMENT_NOT_FOUND",
        error: "Replaced assignment not found in this campaign.",
      };
    }
    if (!TERMINAL_OR_REPLACEABLE_ASSIGNMENT_STATES.has(replacedAssignment.state)) {
      return {
        ok: false,
        status: 409,
        code: "ASSIGNMENT_NOT_REPLACEABLE",
        error: `Assignment in state '${replacedAssignment.state}' must opt out, decline, withdraw, or end before replacement.`,
      };
    }
  }

  const appCountries = await resolveCampaignAllowedCountries(env, camp);
  const allowedProvenances = new Set(getAllowedTesterProvenances(env));
  const nowMs = Number.isFinite(input.nowMs) ? input.nowMs : Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const ts = nowIso(nowMs);

  let candidates = [];
  const provList = Array.from(allowedProvenances);
  const provPlaceholders = provList.map(() => "?").join(", ");
  const isExplicitMode = Array.isArray(input.tester_ids) && input.tester_ids.length > 0;
  let targetCount = 0;

  if (isExplicitMode) {
    // Deduplicate caller input cleanly while flagging if caller tried to pass the same tester twice
    const uniqueRequested = [];
    const seen = new Set();
    for (const tid of input.tester_ids) {
      const id = String(tid || "").trim();
      if (!id) continue;
      if (seen.has(id)) {
        return {
          ok: false,
          status: 409,
          code: "DUPLICATE_TESTER_IN_REQUEST",
          error: `Tester '${id}' cannot be assigned more than once to the same campaign (INV-05).`,
        };
      }
      seen.add(id);
      uniqueRequested.push(id);
    }

    for (const tid of uniqueRequested) {
      if (replacedAssignment && replacedAssignment.tester_id === tid) {
        return {
          ok: false,
          status: 422,
          code: "REPLACEMENT_MUST_BE_DIFFERENT_PERSON",
          error: "Replacement tester must be a different person from the replaced assignment.",
        };
      }
      const tester = await env.DB.prepare(
        `SELECT t.*,
                COALESCE((
                  SELECT COUNT(*) FROM tester_assignments ta
                  WHERE ta.tester_id = t.id AND ta.ended_at IS NULL
                    AND ta.state IN ('invited', 'accepted', 'opt_in_reported', 'active_observed', 'review_required')
                ), 0) AS active_assignments
         FROM testers t WHERE t.id = ? LIMIT 1`
      )
        .bind(tid)
        .first();
      if (!tester) {
        return { ok: false, status: 404, code: "TESTER_NOT_FOUND", error: `Tester '${tid}' not found.` };
      }
      if (
        tester.status !== "active" ||
        tester.consent_state !== "consented" ||
        !tester.consented_at ||
        Number(tester.identity_verified) !== 1 ||
        !allowedProvenances.has(tester.provenance)
      ) {
        return {
          ok: false,
          status: 422,
          code: "TESTER_NOT_ELIGIBLE",
          error: `Tester '${tid}' is not an active, identity-verified, consented human tester.`,
        };
      }
      if (Number(tester.active_assignments) >= Number(tester.capacity_limit)) {
        return {
          ok: false,
          status: 409,
          code: "TESTER_CAPACITY_EXHAUSTED",
          error: `Tester '${tid}' has reached maximum simultaneous campaign capacity (${tester.capacity_limit}).`,
        };
      }
      const regions = safeJsonParse(tester.regions_json, []);
      const compat = isTesterRegionCompatible(regions, appCountries);
      if (!compat.compatible) {
        return {
          ok: false,
          status: 422,
          code: "TESTER_REGION_INCOMPATIBLE",
          error: `Tester '${tid}' regions (${regions.join(",")}) are incompatible with app target countries (${appCountries.join(",")}).`,
        };
      }
      candidates.push({ tester, matched_region: compat.matched_region });
    }
    targetCount = candidates.length;
  } else {
    const requestedCount = Number(input.count || 1);
    if (!Number.isInteger(requestedCount) || requestedCount < 1 || requestedCount > 50) {
      return { ok: false, status: 422, code: "INVALID_ASSIGNMENT_COUNT", error: "count must be 1..50." };
    }
    targetCount = requestedCount;
    const poolRes = await env.DB.prepare(
      `SELECT t.*,
              COALESCE((
                SELECT COUNT(*) FROM tester_assignments ta
                WHERE ta.tester_id = t.id AND ta.ended_at IS NULL
                  AND ta.state IN ('invited', 'accepted', 'opt_in_reported', 'active_observed', 'review_required')
              ), 0) AS active_assignments
       FROM testers t
       WHERE t.status = 'active'
         AND t.consent_state = 'consented'
         AND t.consented_at IS NOT NULL
         AND t.identity_verified = 1
         AND t.provenance IN (${provPlaceholders})
         AND NOT EXISTS (
           SELECT 1 FROM tester_assignments existing
           WHERE existing.campaign_id = ? AND existing.attempt_no = ? AND existing.tester_id = t.id
         )
       ORDER BY active_assignments ASC, t.created_at ASC, t.id ASC`
    )
      .bind(...provList, camp.id, attemptNo)
      .all();

    for (const t of poolRes.results || []) {
      if (replacedAssignment && replacedAssignment.tester_id === t.id) continue;
      if (Number(t.active_assignments) >= Number(t.capacity_limit)) continue;
      const regions = safeJsonParse(t.regions_json, []);
      const compat = isTesterRegionCompatible(regions, appCountries);
      if (!compat.compatible) continue;
      candidates.push({ tester: t, matched_region: compat.matched_region });
    }

    if (candidates.length < requestedCount) {
      return {
        ok: false,
        status: 409,
        code: "INSUFFICIENT_COMPATIBLE_TESTERS",
        error: `Only ${candidates.length} region-compatible consented human tester(s) available; requested ${requestedCount}.`,
        available_compatible: candidates.length,
        requested_count: requestedCount,
      };
    }
  }

  // Atomic conditional INSERT...SELECT prevents cross-campaign capacity_limit TOCTOU races (INV-05 / CAM-08 / CAM-09)
  const atomicAssignSql = `
    INSERT INTO tester_assignments (
      id, campaign_id, service_window_id, attempt_no, tester_id, pseudonym_alias,
      matched_region, state, replaced_assignment_id, assigned_by, assigned_at, updated_at
    )
    SELECT ?, ?, ?, ?, t.id, t.pseudonym_alias, ?, 'invited', ?, ?, ?, ?
    FROM testers t
    WHERE t.id = ?
      AND t.status = 'active'
      AND t.consent_state = 'consented'
      AND t.consented_at IS NOT NULL
      AND t.identity_verified = 1
      AND t.provenance IN (${provPlaceholders})
      AND (
        SELECT COUNT(*)
        FROM tester_assignments ta
        WHERE ta.tester_id = t.id
          AND ta.ended_at IS NULL
          AND ta.state IN ('invited', 'accepted', 'opt_in_reported', 'active_observed', 'review_required')
      ) < t.capacity_limit
      AND NOT EXISTS (
        SELECT 1
        FROM tester_assignments existing
        WHERE existing.campaign_id = ?
          AND existing.attempt_no = ?
          AND existing.tester_id = t.id
      )
  `;

  const createdAssignments = [];
  const rollbackInserted = async () => {
    for (const a of createdAssignments) {
      await env.DB.prepare("DELETE FROM tester_assignments WHERE id = ?").bind(a.id).run();
    }
  };

  for (const { tester, matched_region } of candidates) {
    if (!isExplicitMode && createdAssignments.length >= targetCount) break;

    const assignId = randomId("asg_", 10);
    let insRes;
    try {
      insRes = await env.DB.prepare(atomicAssignSql)
        .bind(
          assignId,
          camp.id,
          serviceWindow?.id || null,
          attemptNo,
          matched_region,
          replacedAssignmentId,
          operatorUser.id,
          ts,
          ts,
          tester.id,
          ...provList,
          camp.id,
          attemptNo
        )
        .run();
    } catch (err) {
      const msg = String(err?.message || err);
      if (msg.includes("UNIQUE")) {
        if (!isExplicitMode) continue;
        await rollbackInserted();
        return {
          ok: false,
          status: 409,
          code: "DUPLICATE_TESTER_ASSIGNMENT",
          error: `Tester '${tester.id}' is already assigned to campaign '${camp.id}' attempt ${attemptNo} (INV-05).`,
        };
      }
      await rollbackInserted();
      throw err;
    }

    const changes = Number(insRes?.meta?.changes ?? insRes?.changes ?? 0);
    if (changes !== 1) {
      if (!isExplicitMode) continue;
      await rollbackInserted();
      const dupCheck = await env.DB.prepare(
        "SELECT id FROM tester_assignments WHERE campaign_id = ? AND attempt_no = ? AND tester_id = ? LIMIT 1"
      )
        .bind(camp.id, attemptNo, tester.id)
        .first();
      if (dupCheck) {
        return {
          ok: false,
          status: 409,
          code: "DUPLICATE_TESTER_ASSIGNMENT",
          error: `Tester '${tester.id}' is already assigned to campaign '${camp.id}' attempt ${attemptNo} (INV-05).`,
        };
      }
      return {
        ok: false,
        status: 409,
        code: "TESTER_CAPACITY_EXHAUSTED",
        error: `Tester '${tester.id}' reached maximum simultaneous campaign capacity (${tester.capacity_limit}) during concurrent assignment.`,
      };
    }

    const row = await env.DB.prepare("SELECT * FROM tester_assignments WHERE id = ? LIMIT 1")
      .bind(assignId)
      .first();
    createdAssignments.push(row);
  }

  if (!isExplicitMode && createdAssignments.length < targetCount) {
    await rollbackInserted();
    return {
      ok: false,
      status: 409,
      code: "INSUFFICIENT_COMPATIBLE_TESTERS",
      error: `Concurrent capacity exhaustion: only ${createdAssignments.length} of ${targetCount} requested testers could be atomically assigned.`,
      available_compatible: createdAssignments.length,
      requested_count: targetCount,
    };
  }

  await syncCampaignProgressCounters(env, camp.id, { nowMs });

  for (const row of createdAssignments) {
    await recordCampaignEvent(env, {
      campaignId: camp.id,
      serviceWindowId: serviceWindow?.id || null,
      dimension: "assignment",
      fromState: "none",
      toState: "invited",
      actorId: operatorUser.id,
      reason: replacedAssignmentId
        ? `Assigned replacement tester ${row.pseudonym_alias} (fresh day 0, replacing ${replacedAssignmentId})`
        : `Assigned consented tester ${row.pseudonym_alias}`,
      requestId: ctx.requestId,
      nowMs,
    });
  }

  return {
    ok: true,
    status: 201,
    campaign_id: camp.id,
    attempt_no: attemptNo,
    assignments: createdAssignments,
    // Assignment NEVER implies opt-in or inherited continuity days
    inherited_continuity_days: 0,
  };
}

/**
 * Synchronizes campaigns.testers_assigned, campaigns.testers_opted_in, and campaigns.current_day
 * strictly from authoritative tester_assignments, tester_optin_events, human_tester_enrollments,
 * and active/completed service_windows.
 */
export async function syncCampaignProgressCounters(env, campaignId, { nowMs = Date.now() } = {}) {
  const cleanId = typeof campaignId === "string" ? campaignId.trim() : "";
  if (!cleanId) return { ok: false, synced: false };

  const camp = await env.DB.prepare("SELECT id, current_day, target_days, status FROM campaigns WHERE id = ? LIMIT 1")
    .bind(cleanId)
    .first();
  if (!camp) return { ok: false, synced: false };

  const ts = nowIso(nowMs);

  const rev2AssignCheck = await env.DB.prepare(
    "SELECT COUNT(*) AS total_cnt FROM tester_assignments WHERE campaign_id = ?"
  )
    .bind(cleanId)
    .first()
    .catch(() => ({ total_cnt: 0 }));
  const hasRev2Assignments = Number(rev2AssignCheck?.total_cnt || 0) > 0;

  let testersAssigned = 0;
  let testersOptedIn = 0;

  if (hasRev2Assignments) {
    const humanSummary = await computeHumanSummaryDTO(env, cleanId, { nowMs }).catch(() => null);
    if (humanSummary && humanSummary.ok) {
      testersAssigned = Number(humanSummary.assigned_count ?? 0);
      testersOptedIn = Math.max(
        Number(humanSummary.reported_opt_in_count ?? 0),
        Number(humanSummary.verified_source_count ?? 0)
      );
    } else {
      const fallbackAssign = await env.DB.prepare(
        `SELECT COUNT(DISTINCT ta.tester_id) AS cnt
         FROM tester_assignments ta
         WHERE ta.campaign_id = ?
           AND ta.attempt_no = COALESCE(
             (SELECT MAX(ta2.attempt_no) FROM tester_assignments ta2 WHERE ta2.campaign_id = ?),
             1
           )
           AND ta.ended_at IS NULL
           AND ta.state IN ('invited', 'accepted', 'opt_in_reported', 'active_observed', 'review_required')`
      )
        .bind(cleanId, cleanId)
        .first()
        .catch(() => ({ cnt: 0 }));
      testersAssigned = Number(fallbackAssign?.cnt || 0);
    }
  } else {
    const enrollCounts = await env.DB.prepare(
      `SELECT
         SUM(CASE WHEN enrollment_status IN ('assigned', 'opted_in_reported', 'opted_in_verified') THEN 1 ELSE 0 END) AS assigned_cnt,
         SUM(CASE WHEN enrollment_status IN ('opted_in_reported', 'opted_in_verified') THEN 1 ELSE 0 END) AS opted_in_cnt
       FROM human_tester_enrollments
       WHERE campaign_id = ? AND provenance <> 'legacy_unverified'`
    )
      .bind(cleanId)
      .first()
      .catch(() => null);
    testersAssigned = Number(enrollCounts?.assigned_cnt || 0);
    testersOptedIn = Number(enrollCounts?.opted_in_cnt || 0);
  }

  const latestWin = await env.DB.prepare(
    "SELECT status, service_days, started_at, ended_at FROM service_windows WHERE campaign_id = ? ORDER BY attempt_no DESC LIMIT 1"
  )
    .bind(cleanId)
    .first()
    .catch(() => null);

  let nextCurrentDay = Number(camp.current_day || 0);
  if (
    latestWin &&
    latestWin.started_at &&
    latestWin.status !== "pending_start" &&
    latestWin.status !== "canceled"
  ) {
    const startMs = parseUtcMs(latestWin.started_at);
    const targetDays = Math.max(1, Number(latestWin.service_days || camp.target_days || 14));
    const endedMs = latestWin.ended_at ? parseUtcMs(latestWin.ended_at) : NaN;
    const refMs = Number.isFinite(endedMs) ? Math.min(nowMs, endedMs) : nowMs;
    if (Number.isFinite(startMs) && refMs >= startMs) {
      const elapsedDays = Math.floor((refMs - startMs) / MS_PER_DAY);
      nextCurrentDay = Math.min(targetDays, Math.max(1, elapsedDays));
    }
  }

  await env.DB.prepare(
    `UPDATE campaigns
     SET testers_assigned = ?,
         testers_opted_in = ?,
         current_day = ?,
         updated_at = ?
     WHERE id = ?`
  )
    .bind(testersAssigned, testersOptedIn, nextCurrentDay, ts, cleanId)
    .run();

  return {
    ok: true,
    synced: true,
    campaign_id: cleanId,
    testers_assigned: testersAssigned,
    testers_opted_in: testersOptedIn,
    current_day: nextCurrentDay,
  };
}

export async function withdrawTesterAssignment(env, operatorUser, assignmentId, input = {}, ctx = {}) {
  if (!isAdminOrOperator(operatorUser)) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "Operator or admin privileges required." };
  }
  const assignment = await env.DB.prepare("SELECT * FROM tester_assignments WHERE id = ? LIMIT 1")
    .bind(assignmentId)
    .first();
  if (!assignment) {
    return { ok: false, status: 404, code: "ASSIGNMENT_NOT_FOUND", error: "Tester assignment not found." };
  }
  const nowMs = Number.isFinite(input.nowMs) ? input.nowMs : Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const ts = nowIso(nowMs);
  const reason = typeof input.reason === "string" ? input.reason.trim().slice(0, 240) : "Tester withdrawn";

  const stmts = [
    env.DB.prepare(
      `UPDATE tester_assignments SET state = 'withdrawn', ended_at = ?, updated_at = ? WHERE id = ?`
    ).bind(ts, ts, assignment.id),
  ];

  // If currently opted in, append an explicit opt_out event so continuity interval closes permanently!
  if (assignment.state === "opt_in_reported" || assignment.state === "active_observed") {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO tester_optin_events (
           id, campaign_id, assignment_id, tester_id, event_type, observed_at, received_at,
           source, verification_state, provenance, actor_id, notes, created_at
         ) VALUES (?, ?, ?, ?, 'opt_out', ?, ?, 'operator_observed', 'reviewed', 'operator_verified', ?, ?, ?)`
      ).bind(
        randomId("tev_", 10),
        assignment.campaign_id,
        assignment.id,
        assignment.tester_id,
        ts,
        ts,
        operatorUser.id,
        reason,
        ts
      )
    );
  }

  await env.DB.batch(stmts);
  await syncCampaignProgressCounters(env, assignment.campaign_id, { nowMs });
  await recordCampaignEvent(env, {
    campaignId: assignment.campaign_id,
    serviceWindowId: assignment.service_window_id,
    dimension: "assignment",
    fromState: assignment.state,
    toState: "withdrawn",
    actorId: operatorUser.id,
    reason,
    requestId: ctx.requestId,
    nowMs,
  });

  const updated = await env.DB.prepare("SELECT * FROM tester_assignments WHERE id = ? LIMIT 1")
    .bind(assignment.id)
    .first();
  return { ok: true, status: 200, assignment: updated };
}

// ============================================================================
// 7. Tester Observations, Continuity Intervals (INV-06) & Feedback
// ============================================================================

export async function recordTesterObservation(env, actor, input = {}, ctx = {}) {
  if (!actor || !actor.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  const assignmentId = typeof input.assignment_id === "string" ? input.assignment_id.trim() : "";
  if (!assignmentId) {
    return { ok: false, status: 400, code: "ASSIGNMENT_ID_REQUIRED", error: "assignment_id is required." };
  }

  const assignment = await env.DB.prepare("SELECT * FROM tester_assignments WHERE id = ? LIMIT 1")
    .bind(assignmentId)
    .first();
  if (!assignment) {
    return { ok: false, status: 404, code: "ASSIGNMENT_NOT_FOUND", error: "Tester assignment not found." };
  }

  if (input.campaign_id && input.campaign_id !== assignment.campaign_id) {
    return { ok: false, status: 422, code: "CAMPAIGN_MISMATCH", error: "campaign_id does not match assignment." };
  }
  if (input.tester_id && input.tester_id !== assignment.tester_id) {
    return { ok: false, status: 422, code: "TESTER_MISMATCH", error: "tester_id does not match assignment." };
  }

  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1")
    .bind(assignment.campaign_id)
    .first();

  // Tenant/role authorization: operator/admin, assigned tester actor, or campaign owner for customer_console_report
  const source = typeof input.source === "string" ? input.source.trim() : "operator_observed";
  if (!ALLOWED_OBSERVATION_SOURCES.has(source)) {
    return { ok: false, status: 422, code: "INVALID_OBSERVATION_SOURCE", error: `Invalid observation source '${source}'.` };
  }

  if (!isAdminOrOperator(actor)) {
    const isCampaignOwnerReportingConsole =
      camp && camp.user_id === actor.id && source === "customer_console_report";
    const isAssignedTesterSelf =
      actor.tester_id === assignment.tester_id && source === "tester_self_report";
    if (!isCampaignOwnerReportingConsole && !isAssignedTesterSelf) {
      return {
        ok: false,
        status: 403,
        code: "FORBIDDEN",
        error: "Actor is not authorized to record this tester observation.",
      };
    }
  }

  const eventType = typeof input.event_type === "string" ? input.event_type.trim() : "";
  if (!ALLOWED_OBSERVATION_EVENT_TYPES.has(eventType)) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_EVENT_TYPE",
      error: "event_type must be one of opt_in, opt_out, participation, feedback, accepted, declined.",
    };
  }

  const nowMs = Number.isFinite(input.nowMs) ? input.nowMs : Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const ts = nowIso(nowMs);
  const observedMs = parseUtcMs(input.observed_at);
  if (!Number.isFinite(observedMs)) {
    return { ok: false, status: 422, code: "INVALID_OBSERVED_AT", error: "Valid UTC observed_at timestamp is required." };
  }
  if (observedMs > nowMs + 5 * 60 * 1000) {
    return {
      ok: false,
      status: 422,
      code: "FUTURE_OBSERVATION_REJECTED",
      error: "observed_at cannot be in the future.",
    };
  }
  const observedAt = nowIso(observedMs);

  let verificationState =
    typeof input.verification_state === "string" ? input.verification_state.trim() : "reported";
  if (!ALLOWED_VERIFICATION_STATES.has(verificationState)) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_VERIFICATION_STATE",
      error: `Invalid verification_state '${verificationState}'.`,
    };
  }
  // Never allow unverified self-reports to claim verified_source!
  if (verificationState === "verified_source") {
    const hasAuthoritativeSource = AUTHORITATIVE_VERIFIED_SOURCES.has(source);
    const hasEvidenceOrOperator = Boolean(input.evidence_ref || isAdminOrOperator(actor));
    if (!hasAuthoritativeSource || !hasEvidenceOrOperator) {
      return {
        ok: false,
        status: 422,
        code: "UNSUPPORTED_VERIFIED_SOURCE",
        error: "verification_state='verified_source' requires an authoritative source (play_console_export, authorized_provider, or operator_observed with evidence).",
      };
    }
  }

  const provenance =
    typeof input.provenance === "string" && input.provenance.trim()
      ? input.provenance.trim()
      : source === "play_console_export"
      ? "play_console_export"
      : source === "operator_observed"
      ? "operator_verified"
      : source === "customer_console_report"
      ? "customer_reported"
      : "tester_attested";

  if (
    !new Set([
      "tester_attested",
      "operator_verified",
      "play_console_export",
      "customer_reported",
      "synthetic_local_test",
    ]).has(provenance)
  ) {
    return { ok: false, status: 422, code: "INVALID_PROVENANCE", error: `Invalid provenance '${provenance}'.` };
  }

  const idempotencyKey =
    typeof input.idempotency_key === "string" && input.idempotency_key.trim()
      ? input.idempotency_key.trim().slice(0, 128)
      : null;

  if (idempotencyKey) {
    const dup = await env.DB.prepare(
      "SELECT * FROM tester_optin_events WHERE assignment_id = ? AND idempotency_key = ? LIMIT 1"
    )
      .bind(assignment.id, idempotencyKey)
      .first();
    if (dup) {
      return { ok: true, status: 200, idempotent_replay: true, event: dup };
    }
  }

  let releaseId = null;
  if (typeof input.release_id === "string" && input.release_id.trim()) {
    const rel = await env.DB.prepare("SELECT id FROM app_releases WHERE id = ? AND campaign_id = ? LIMIT 1")
      .bind(input.release_id.trim(), assignment.campaign_id)
      .first();
    if (!rel) {
      return { ok: false, status: 422, code: "RELEASE_NOT_FOUND", error: "release_id does not belong to this campaign." };
    }
    releaseId = rel.id;
  }

  // Validate feedback payload if event_type === 'feedback'
  const feedbackInput = input.feedback && typeof input.feedback === "object" ? input.feedback : null;
  const feedbackContent =
    typeof feedbackInput?.content === "string" && feedbackInput.content.trim()
      ? feedbackInput.content.trim().slice(0, 4000)
      : typeof input.notes === "string" && eventType === "feedback" && input.notes.trim()
      ? input.notes.trim().slice(0, 4000)
      : null;

  if (eventType === "feedback" && !feedbackContent) {
    return {
      ok: false,
      status: 422,
      code: "FEEDBACK_CONTENT_REQUIRED",
      error: "Actual feedback content is required for feedback observations.",
    };
  }

  const supersedesEventId =
    typeof input.supersedes_event_id === "string" && input.supersedes_event_id.trim()
      ? input.supersedes_event_id.trim()
      : null;
  if (supersedesEventId) {
    const targetEv = await env.DB.prepare(
      "SELECT id FROM tester_optin_events WHERE id = ? AND assignment_id = ? LIMIT 1"
    )
      .bind(supersedesEventId, assignment.id)
      .first();
    if (!targetEv) {
      return {
        ok: false,
        status: 422,
        code: "SUPERSEDED_EVENT_NOT_FOUND",
        error: "supersedes_event_id does not belong to this assignment.",
      };
    }
  }

  // Block recording new opt_in on terminal withdrawn/declined/ended assignments
  if (
    eventType === "opt_in" &&
    (assignment.state === "withdrawn" || assignment.state === "declined" || assignment.state === "ended")
  ) {
    return {
      ok: false,
      status: 409,
      code: "ASSIGNMENT_ENDED",
      error: `Cannot record opt_in for assignment in terminal state '${assignment.state}'.`,
    };
  }

  const eventId = randomId("tev_", 10);
  const stmts = [
    env.DB.prepare(
      `INSERT INTO tester_optin_events (
         id, campaign_id, assignment_id, tester_id, release_id, event_type,
         observed_at, received_at, source, verification_state, provenance,
         actor_id, evidence_ref, evidence_digest, notes, feedback_json,
         supersedes_event_id, idempotency_key, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      eventId,
      assignment.campaign_id,
      assignment.id,
      assignment.tester_id,
      releaseId,
      eventType,
      observedAt,
      ts,
      source,
      verificationState,
      provenance,
      actor.id,
      typeof input.evidence_ref === "string" ? input.evidence_ref.slice(0, 256) : null,
      typeof input.evidence_digest === "string" ? input.evidence_digest.slice(0, 128) : null,
      typeof input.notes === "string" ? input.notes.slice(0, 1000) : null,
      feedbackInput ? JSON.stringify(feedbackInput) : null,
      supersedesEventId,
      idempotencyKey,
      ts
    ),
  ];

  let feedbackId = null;
  if (eventType === "feedback" && feedbackContent) {
    feedbackId = randomId("tfb_", 10);
    const severity =
      typeof feedbackInput?.severity === "string" &&
      ["info", "low", "medium", "high", "critical"].includes(feedbackInput.severity)
        ? feedbackInput.severity
        : null;
    const fbProv =
      provenance === "synthetic_local_test"
        ? "synthetic_local_test"
        : provenance === "operator_verified"
        ? "operator_verified"
        : "tester_attested";
    stmts.push(
      env.DB.prepare(
        `INSERT INTO tester_feedback (
           id, campaign_id, assignment_id, tester_id, pseudonym_alias, release_id, optin_event_id,
           task_attempted, observed_behavior, severity, expected_vs_actual, reproduction_notes,
           suggestion, content, issue_status, provenance, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)`
      ).bind(
        feedbackId,
        assignment.campaign_id,
        assignment.id,
        assignment.tester_id,
        assignment.pseudonym_alias,
        releaseId,
        eventId,
        typeof feedbackInput?.task_attempted === "string" ? feedbackInput.task_attempted.slice(0, 400) : null,
        typeof feedbackInput?.observed_behavior === "string" ? feedbackInput.observed_behavior.slice(0, 1000) : null,
        severity,
        typeof feedbackInput?.expected_vs_actual === "string" ? feedbackInput.expected_vs_actual.slice(0, 1000) : null,
        typeof feedbackInput?.reproduction_notes === "string" ? feedbackInput.reproduction_notes.slice(0, 1000) : null,
        typeof feedbackInput?.suggestion === "string" ? feedbackInput.suggestion.slice(0, 1000) : null,
        feedbackContent,
        fbProv,
        ts,
        ts
      )
    );
  }

  await env.DB.batch(stmts);

  // Derive authoritative assignment state chronologically from ALL valid non-superseded events
  // so backfilling an older observation never overwrites a later opt_out (INV-06 / INV-08)!
  const allAssignmentEventsRes = await env.DB.prepare(
    `SELECT * FROM tester_optin_events
     WHERE assignment_id = ?
     ORDER BY observed_at ASC, received_at ASC, id ASC`
  )
    .bind(assignment.id)
    .all();

  const derived = deriveAssignmentStateFromEvents(
    assignment.state,
    assignment.ended_at,
    allAssignmentEventsRes.results || [],
    nowMs
  );
  const nextAssignmentState = derived.state;
  const nextEndedAt = derived.ended_at;

  if (nextAssignmentState !== assignment.state || nextEndedAt !== assignment.ended_at) {
    await env.DB.prepare(
      `UPDATE tester_assignments SET state = ?, ended_at = ?, updated_at = ? WHERE id = ?`
    )
      .bind(nextAssignmentState, nextEndedAt, ts, assignment.id)
      .run();
  }
  await syncCampaignProgressCounters(env, assignment.campaign_id, { nowMs });

  if (nextAssignmentState !== assignment.state) {
    await recordCampaignEvent(env, {
      campaignId: assignment.campaign_id,
      serviceWindowId: assignment.service_window_id,
      dimension: "assignment",
      fromState: assignment.state,
      toState: nextAssignmentState,
      actorId: actor.id,
      reason: `Recorded ${eventType} observation (${source})`,
      requestId: ctx.requestId,
      nowMs,
    });
  }

  const eventRow = await env.DB.prepare("SELECT * FROM tester_optin_events WHERE id = ? LIMIT 1")
    .bind(eventId)
    .first();
  const feedbackRow = feedbackId
    ? await env.DB.prepare("SELECT * FROM tester_feedback WHERE id = ? LIMIT 1").bind(feedbackId).first()
    : null;

  return {
    ok: true,
    status: 201,
    idempotent_replay: false,
    event: eventRow,
    feedback: feedbackRow,
    assignment_state: nextAssignmentState,
  };
}

/**
 * Filters valid, non-legacy, non-invalidated, non-superseded events observed up to asOfMs,
 * sorted strictly chronologically by (observed_at, received_at, id).
 */
function getActiveChronologicalEvents(events, asOfMs) {
  const inWindow = (Array.isArray(events) ? events : []).filter((e) => {
    if (!e) return false;
    if (e.verification_state === "invalidated" || e.verification_state === "legacy_unverified") return false;
    if (e.provenance === "legacy_unverified") return false;
    const obsMs = parseUtcMs(e.observed_at);
    return Number.isFinite(obsMs) && obsMs <= asOfMs;
  });

  // Honor supersedes_event_id: any event referenced by another valid event's supersedes_event_id is excluded!
  const supersededIds = new Set();
  for (const e of inWindow) {
    if (typeof e.supersedes_event_id === "string" && e.supersedes_event_id.trim()) {
      supersededIds.add(e.supersedes_event_id.trim());
    }
  }

  return inWindow
    .filter((e) => !supersededIds.has(String(e.id || "")))
    .sort((a, b) => {
      const am = parseUtcMs(a.observed_at);
      const bm = parseUtcMs(b.observed_at);
      if (am !== bm) return am - bm;
      const ar = parseUtcMs(a.received_at || a.created_at || a.observed_at);
      const br = parseUtcMs(b.received_at || b.created_at || b.observed_at);
      if (ar !== br) return ar - br;
      return String(a.id || "").localeCompare(String(b.id || ""));
    });
}

function deriveAssignmentStateFromEvents(currentState, currentEndedAt, events, asOfMs) {
  // Always preserve explicit terminal withdrawn / ended states
  if (currentState === "withdrawn" || currentState === "ended") {
    return { state: currentState, ended_at: currentEndedAt };
  }
  const activeEvents = getActiveChronologicalEvents(events, asOfMs);
  if (activeEvents.length === 0) {
    return { state: currentState, ended_at: currentEndedAt };
  }

  let state = "invited";
  let endedAt = null;
  for (const ev of activeEvents) {
    if (ev.event_type === "accepted") {
      if (state === "invited") state = "accepted";
    } else if (ev.event_type === "declined") {
      state = "declined";
      endedAt = ev.observed_at;
    } else if (ev.event_type === "opt_in") {
      if (state !== "declined") {
        state = "opt_in_reported";
        endedAt = null;
      }
    } else if (ev.event_type === "opt_out") {
      if (state !== "declined") {
        state = "opted_out_reported";
      }
    } else if (ev.event_type === "participation" || ev.event_type === "feedback") {
      // Participation/feedback never promotes opted_out_reported or declined back to opted-in
      if (state === "opt_in_reported") {
        state = "active_observed";
      }
    }
  }
  return { state, ended_at: state === "declined" ? endedAt || currentEndedAt : currentEndedAt };
}

export async function acknowledgeOrResolveFeedback(env, user, feedbackId, input = {}, ctx = {}) {
  if (!user || !user.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  const fb = await env.DB.prepare("SELECT * FROM tester_feedback WHERE id = ? LIMIT 1").bind(feedbackId).first();
  if (!fb) {
    return { ok: false, status: 404, code: "FEEDBACK_NOT_FOUND", error: "Tester feedback not found." };
  }
  const camp = await env.DB.prepare("SELECT user_id FROM campaigns WHERE id = ? LIMIT 1")
    .bind(fb.campaign_id)
    .first();
  if (!camp || (camp.user_id !== user.id && !isAdminOrOperator(user))) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "Not authorized to update this feedback issue." };
  }
  const issueStatus = typeof input.issue_status === "string" ? input.issue_status.trim() : "";
  if (!["open", "acknowledged", "fixed", "wont_fix"].includes(issueStatus)) {
    return { ok: false, status: 422, code: "INVALID_ISSUE_STATUS", error: "Invalid issue_status." };
  }

  let fixReleaseId = fb.fix_release_id;
  if (typeof input.fix_release_id === "string" && input.fix_release_id.trim()) {
    const rel = await env.DB.prepare("SELECT id FROM app_releases WHERE id = ? AND campaign_id = ? LIMIT 1")
      .bind(input.fix_release_id.trim(), fb.campaign_id)
      .first();
    if (!rel) {
      return { ok: false, status: 422, code: "RELEASE_NOT_FOUND", error: "fix_release_id does not belong to this campaign." };
    }
    fixReleaseId = rel.id;
  }

  const ts = nowIso(ctx.nowMs);
  // Developer NEVER alters tester's original `content`!
  await env.DB.prepare(
    `UPDATE tester_feedback
     SET issue_status = ?, fix_release_id = ?, developer_note = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(
      issueStatus,
      fixReleaseId,
      typeof input.developer_note === "string" ? input.developer_note.trim().slice(0, 1000) : fb.developer_note,
      ts,
      fb.id
    )
    .run();

  const updated = await env.DB.prepare("SELECT * FROM tester_feedback WHERE id = ? LIMIT 1").bind(fb.id).first();
  return { ok: true, status: 200, feedback: updated };
}

/**
 * Pure INV-06 continuity engine for a SINGLE real tester's observations.
 * - Opt-out permanently closes and breaks the prior interval (cannot be combined with later rejoin!).
 * - Missing observations exceeding maxObservationGapMs mark an unobserved evidence gap (never extrapolated!).
 * - Never carries over days from another tester or replaced_assignment_id.
 */
export function computeTesterContinuityIntervals(events, asOfMs = Date.now(), options = {}) {
  const maxGapMs =
    Number.isFinite(options.maxObservationGapMs) && options.maxObservationGapMs > 0
      ? options.maxObservationGapMs
      : DEFAULT_MAX_OBSERVATION_GAP_MS;

  const valid = getActiveChronologicalEvents(events, asOfMs);

  const closedIntervals = [];
  let current = null;
  let optOutCount = 0;
  let participated = false;
  let lastObservedMs = null;
  let hasAnyVerifiedSourceEvent = false;

  for (const ev of valid) {
    const obsMs = parseUtcMs(ev.observed_at);
    if (lastObservedMs === null || obsMs > lastObservedMs) lastObservedMs = obsMs;
    const isVerifiedSource = ev.verification_state === "verified_source";
    if (isVerifiedSource) hasAnyVerifiedSourceEvent = true;

    if (ev.event_type === "participation" || ev.event_type === "feedback") {
      participated = true;
      if (current) {
        if (obsMs - current.last_confirmed_ms > maxGapMs) {
          current.internal_gap_detected = true;
        }
        if (obsMs > current.last_confirmed_ms) {
          current.last_confirmed_ms = obsMs;
          current.last_confirmed_at = ev.observed_at;
        }
        if (isVerifiedSource) {
          current.has_verified_source = true;
          if (current.verified_start_ms === null) {
            current.verified_start_ms = obsMs;
            current.verified_end_ms = obsMs;
            current.verified_internal_gap_detected = false;
            current.verified_observation_count = 1;
          } else {
            if (obsMs - current.verified_end_ms > maxGapMs) {
              current.verified_internal_gap_detected = true;
            }
            if (obsMs > current.verified_end_ms) {
              current.verified_end_ms = obsMs;
            }
            current.verified_observation_count += 1;
          }
        }
        current.observation_count += 1;
      }
      continue;
    }

    if (ev.event_type === "opt_in") {
      if (!current) {
        current = {
          start_ms: obsMs,
          start_at: ev.observed_at,
          last_confirmed_ms: obsMs,
          last_confirmed_at: ev.observed_at,
          end_ms: null,
          end_at: null,
          closed_by_opt_out: false,
          all_verified_source: isVerifiedSource,
          has_verified_source: isVerifiedSource,
          verified_start_ms: isVerifiedSource ? obsMs : null,
          verified_end_ms: isVerifiedSource ? obsMs : null,
          verified_internal_gap_detected: false,
          verified_observation_count: isVerifiedSource ? 1 : 0,
          internal_gap_detected: false,
          observation_count: 1,
        };
      } else {
        if (obsMs - current.last_confirmed_ms > maxGapMs) {
          current.internal_gap_detected = true;
        }
        if (obsMs > current.last_confirmed_ms) {
          current.last_confirmed_ms = obsMs;
          current.last_confirmed_at = ev.observed_at;
        }
        current.all_verified_source = current.all_verified_source && isVerifiedSource;
        current.has_verified_source = current.has_verified_source || isVerifiedSource;
        if (isVerifiedSource) {
          if (current.verified_start_ms === null) {
            current.verified_start_ms = obsMs;
            current.verified_end_ms = obsMs;
            current.verified_internal_gap_detected = false;
            current.verified_observation_count = 1;
          } else {
            if (obsMs - current.verified_end_ms > maxGapMs) {
              current.verified_internal_gap_detected = true;
            }
            if (obsMs > current.verified_end_ms) {
              current.verified_end_ms = obsMs;
            }
            current.verified_observation_count += 1;
          }
        }
        current.observation_count += 1;
      }
      continue;
    }

    if (ev.event_type === "opt_out") {
      optOutCount += 1;
      if (current) {
        const closedDurationDays = round2(Math.max(0, (obsMs - current.start_ms) / MS_PER_DAY));
        closedIntervals.push({
          start_at: current.start_at,
          end_at: ev.observed_at,
          duration_days: closedDurationDays,
          closed_by_opt_out: true,
          observation_count: current.observation_count,
        });
        current = null;
      }
    }
  }

  const priorIntervalBroken = closedIntervals.some((ci) => ci.closed_by_opt_out);
  if (!current) {
    return {
      currently_opted_in: false,
      currently_verified_source: false,
      participated,
      prior_interval_broken: priorIntervalBroken,
      opt_out_count: optOutCount,
      closed_intervals: closedIntervals,
      current_interval_started_at: null,
      last_observed_at: lastObservedMs !== null ? nowIso(lastObservedMs) : null,
      current_interval_observed_days: 0,
      current_interval_elapsed_days: 0,
      continuous_verified_days: null,
      evidence_gap_detected: false,
      unobserved_gap_hours: null,
      continuity_state: optOutCount > 0 ? "opted_out_broken" : "not_opted_in",
      has_any_verified_source_event: hasAnyVerifiedSourceEvent,
    };
  }

  const trailingGapMs = Math.max(0, asOfMs - current.last_confirmed_ms);
  const trailingGapDetected = trailingGapMs > maxGapMs;

  // Track verified_source continuity independently of any earlier self-reported opt_in event,
  // while still strictly breaking on opt_out and failing closed on verified observation gaps.
  const hasVerifiedSpan = current.verified_start_ms !== null && current.verified_end_ms !== null;
  const verifiedTrailingGapMs = hasVerifiedSpan ? Math.max(0, asOfMs - current.verified_end_ms) : Infinity;
  const verifiedGapDetected =
    !hasVerifiedSpan || current.verified_internal_gap_detected || verifiedTrailingGapMs > maxGapMs;

  const evidenceGapDetected = hasVerifiedSpan
    ? verifiedGapDetected
    : current.internal_gap_detected || trailingGapDetected;
  const unobservedGapHours = evidenceGapDetected
    ? round2((hasVerifiedSpan ? verifiedTrailingGapMs : trailingGapMs) / (60 * 60 * 1000))
    : 0;

  // Observed days strictly within THIS single unbroken interval up to last_confirmed_ms (NEVER sums closed intervals!)
  const observedDays = round2(Math.max(0, (current.last_confirmed_ms - current.start_ms) / MS_PER_DAY));
  const elapsedSinceStartDays = round2(Math.max(0, (asOfMs - current.start_ms) / MS_PER_DAY));

  // Continuous verified days is ONLY populated from verified_source span with zero verified observation gaps
  const continuousVerifiedDays =
    hasVerifiedSpan && !verifiedGapDetected
      ? round2(Math.max(0, (current.verified_end_ms - current.verified_start_ms) / MS_PER_DAY))
      : null;

  const continuityState = evidenceGapDetected
    ? "gap_unknown"
    : continuousVerifiedDays !== null
    ? "verified_interval_observed"
    : "reported_unbroken_observed";

  return {
    currently_opted_in: true,
    currently_verified_source: hasVerifiedSpan && !verifiedGapDetected,
    participated,
    prior_interval_broken: priorIntervalBroken,
    opt_out_count: optOutCount,
    closed_intervals: closedIntervals,
    current_interval_started_at: current.start_at,
    last_observed_at: lastObservedMs !== null ? nowIso(lastObservedMs) : null,
    current_interval_observed_days: observedDays,
    current_interval_elapsed_days: elapsedSinceStartDays,
    continuous_verified_days: continuousVerifiedDays,
    evidence_gap_detected: evidenceGapDetected,
    unobserved_gap_hours: unobservedGapHours,
    continuity_state: continuityState,
    has_any_verified_source_event: hasAnyVerifiedSourceEvent,
  };
}

// ============================================================================
// 8. Authoritative HumanSummary & ServiceClock DTOs (engineering/08)
// ============================================================================

export async function computeHumanSummaryDTO(env, campaignId, options = {}) {
  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1").bind(campaignId).first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }

  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const asOf = nowIso(nowMs);
  const maxObservationGapMs = options.maxObservationGapMs || DEFAULT_MAX_OBSERVATION_GAP_MS;

  const [entitlement, latestWin, assignmentsRes, eventsRes, feedbackRes] = await Promise.all([
    env.DB.prepare("SELECT * FROM campaign_entitlements WHERE campaign_id = ? LIMIT 1").bind(campaignId).first(),
    env.DB.prepare(
      "SELECT * FROM service_windows WHERE campaign_id = ? ORDER BY attempt_no DESC LIMIT 1"
    )
      .bind(campaignId)
      .first(),
    env.DB.prepare(
      `SELECT ta.*, t.consent_state, t.consented_at, t.status AS tester_status, t.provenance AS tester_provenance
       FROM tester_assignments ta
       JOIN testers t ON t.id = ta.tester_id
       WHERE ta.campaign_id = ?
       ORDER BY ta.attempt_no DESC, ta.assigned_at ASC, ta.id ASC`
    )
      .bind(campaignId)
      .all(),
    env.DB.prepare(
      `SELECT * FROM tester_optin_events
       WHERE campaign_id = ?
       ORDER BY observed_at ASC, received_at ASC, id ASC`
    )
      .bind(campaignId)
      .all(),
    env.DB.prepare(
      `SELECT id, assignment_id, release_id, pseudonym_alias, severity, issue_status, provenance, created_at
       FROM tester_feedback
       WHERE campaign_id = ? AND provenance <> 'legacy_unverified'
       ORDER BY created_at DESC`
    )
      .bind(campaignId)
      .all(),
  ]);

  const plan = getPlanTerms(entitlement?.plan_tier || camp.plan_tier) || PLAN_TERMS_V12A.standard;
  const targetCount = Number(entitlement?.testers_target || plan.target_testers);

  const allAssignments = assignmentsRes.results || [];
  const targetAttempt =
    Number.isInteger(options.attempt_no) && options.attempt_no >= 1
      ? options.attempt_no
      : latestWin?.attempt_no || (allAssignments.length > 0 ? Number(allAssignments[0].attempt_no) : 1);

  const attemptAssignments = allAssignments.filter((a) => Number(a.attempt_no) === targetAttempt);
  const allEvents = (eventsRes.results || []).filter(
    (e) => e.provenance !== "legacy_unverified" && e.verification_state !== "legacy_unverified"
  );
  const feedbackRows = feedbackRes.results || [];

  // Legacy-only campaign with zero V12 assignments -> return truthful nullable unknowns!
  if (camp.provenance === "legacy_unverified" && attemptAssignments.length === 0) {
    return {
      ok: true,
      campaign_id: camp.id,
      attempt_no: targetAttempt,
      target_count: targetCount,
      assigned_count: null,
      consented_count: null,
      reported_opt_in_count: null,
      verified_source_count: null,
      participated_count: null,
      feedback_count: 0,
      opted_out_or_withdrawn_count: 0,
      participation_window: { first_observed_at: null, last_observed_at: null, as_of: asOf },
      last_observed_at: null,
      coverage: "legacy_unverified",
      missing_evidence_reason: "LEGACY_DATA_UNVERIFIED",
      continuity_gaps_count: 0,
      google_eligibility_inferred: false,
      tester_intervals: [],
    };
  }

  // Group active (non-legacy, non-invalidated, non-superseded) events strictly by assignment_id
  // so replacement testers NEVER inherit prior tester's events!
  const activeEvents = getActiveChronologicalEvents(allEvents, nowMs);
  const eventsByAssignment = new Map();
  let firstObsMs = null;
  let lastObsMs = null;
  let anyVerifiedSourceObserved = false;

  for (const ev of activeEvents) {
    const obsMs = parseUtcMs(ev.observed_at);
    if (Number.isFinite(obsMs) && obsMs <= nowMs) {
      if (firstObsMs === null || obsMs < firstObsMs) firstObsMs = obsMs;
      if (lastObsMs === null || obsMs > lastObsMs) lastObsMs = obsMs;
      if (ev.verification_state === "verified_source") anyVerifiedSourceObserved = true;
    }
    if (!eventsByAssignment.has(ev.assignment_id)) eventsByAssignment.set(ev.assignment_id, []);
    eventsByAssignment.get(ev.assignment_id).push(ev);
  }

  // Deduplicate by tester_id strictly (INV-05: 1 person = at most 1 count per campaign!)
  const distinctAssignedSet = new Set();
  const distinctConsentedSet = new Set();
  const distinctReportedOptInSet = new Set();
  const distinctVerifiedSourceSet = new Set();
  const distinctParticipatedSet = new Set();
  const distinctDroppedSet = new Set();
  let continuityGapsCount = 0;

  const testerIntervals = [];

  for (const a of attemptAssignments) {
    const aEvents = eventsByAssignment.get(a.id) || [];
    const continuity = computeTesterContinuityIntervals(aEvents, nowMs, { maxObservationGapMs });

    const isDroppedOrEnded =
      a.state === "declined" || a.state === "withdrawn" || a.state === "opted_out_reported" || a.state === "ended";

    if (ACTIVE_ASSIGNMENT_STATE_SET.has(a.state) && !a.ended_at) {
      distinctAssignedSet.add(a.tester_id);
      if (a.consent_state === "consented" && a.consented_at) {
        distinctConsentedSet.add(a.tester_id);
      }
    }
    if (isDroppedOrEnded || !continuity.currently_opted_in && continuity.opt_out_count > 0) {
      distinctDroppedSet.add(a.tester_id);
    }
    if (continuity.currently_opted_in && a.state !== "withdrawn" && a.state !== "declined" && !a.ended_at) {
      distinctReportedOptInSet.add(a.tester_id);
      if (continuity.currently_verified_source) {
        distinctVerifiedSourceSet.add(a.tester_id);
      }
      if (continuity.evidence_gap_detected) {
        continuityGapsCount += 1;
      }
    }
    if (continuity.participated) {
      distinctParticipatedSet.add(a.tester_id);
    }

    // Pseudonym-only customer-safe interval projection (zero PII!)
    testerIntervals.push({
      assignment_id: a.id,
      pseudonym_alias: a.pseudonym_alias,
      state: a.state,
      matched_region: a.matched_region || null,
      replaced_assignment_id: a.replaced_assignment_id || null,
      prior_interval_broken: continuity.prior_interval_broken,
      opt_out_count: continuity.opt_out_count,
      closed_intervals_count: continuity.closed_intervals.length,
      closed_intervals: continuity.closed_intervals,
      current_interval_started_at: continuity.current_interval_started_at,
      last_observed_at: continuity.last_observed_at,
      current_interval_observed_days: continuity.current_interval_observed_days,
      current_interval_elapsed_days: continuity.current_interval_elapsed_days,
      continuous_verified_days: continuity.continuous_verified_days,
      evidence_gap_detected: continuity.evidence_gap_detected,
      unobserved_gap_hours: continuity.unobserved_gap_hours,
      continuity_state: continuity.continuity_state,
    });
  }

  const assignedCount = distinctAssignedSet.size;
  const consentedCount = distinctConsentedSet.size;
  const reportedOptInCount = distinctReportedOptInSet.size;
  // INV-05: Unknown verified_source_count stays null until an authoritative verified source exists!
  const verifiedSourceCount = anyVerifiedSourceObserved ? distinctVerifiedSourceSet.size : null;
  const participatedCount = distinctParticipatedSet.size;

  let coverage = "none";
  let missingEvidenceReason = null;
  if (assignedCount === 0) {
    coverage = "none";
    missingEvidenceReason = "NO_ASSIGNED_TESTERS";
  } else if (allEvents.length === 0) {
    coverage = "none";
    missingEvidenceReason = "NO_OPT_IN_OBSERVATIONS";
  } else if (continuityGapsCount > 0) {
    coverage = "partial";
    missingEvidenceReason = "OBSERVATION_GAP_DETECTED";
  } else if (!anyVerifiedSourceObserved) {
    coverage = "reported_only";
    missingEvidenceReason = "NO_VERIFIED_AUTHORITATIVE_SOURCE";
  } else if (verifiedSourceCount < targetCount) {
    coverage = "partial";
    missingEvidenceReason = "INSUFFICIENT_VERIFIED_OPT_INS";
  } else {
    coverage = "verified_source";
    missingEvidenceReason = null;
  }

  return {
    ok: true,
    campaign_id: camp.id,
    attempt_no: targetAttempt,
    target_count: targetCount,
    assigned_count: assignedCount,
    consented_count: consentedCount,
    reported_opt_in_count: reportedOptInCount,
    verified_source_count: verifiedSourceCount,
    participated_count: participatedCount,
    feedback_count: feedbackRows.length,
    opted_out_or_withdrawn_count: distinctDroppedSet.size,
    participation_window: {
      first_observed_at: firstObsMs !== null ? nowIso(firstObsMs) : null,
      last_observed_at: lastObsMs !== null ? nowIso(lastObsMs) : null,
      as_of: asOf,
    },
    last_observed_at: lastObsMs !== null ? nowIso(lastObsMs) : null,
    coverage,
    missing_evidence_reason: missingEvidenceReason,
    continuity_gaps_count: continuityGapsCount,
    google_eligibility_inferred: false,
    tester_intervals: testerIntervals,
  };
}

/**
 * Separates contractual `service_clock` (starts ONLY after setup ready + actual recruitment start)
 * from independent `google_clock` (customer/operator reported or verified Play Console outcome).
 */
export async function computeServiceClockDTO(env, campaignId, options = {}) {
  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1").bind(campaignId).first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }

  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const asOf = nowIso(nowMs);

  const [entitlement, win, latestOutcome, humanSummary] = await Promise.all([
    env.DB.prepare("SELECT * FROM campaign_entitlements WHERE campaign_id = ? LIMIT 1").bind(campaignId).first(),
    env.DB.prepare(
      "SELECT * FROM service_windows WHERE campaign_id = ? ORDER BY attempt_no DESC LIMIT 1"
    )
      .bind(campaignId)
      .first(),
    env.DB.prepare(
      "SELECT * FROM google_outcomes WHERE campaign_id = ? ORDER BY observed_at DESC, received_at DESC, id DESC LIMIT 1"
    )
      .bind(campaignId)
      .first(),
    computeHumanSummaryDTO(env, campaignId, { nowMs, maxObservationGapMs: options.maxObservationGapMs }),
  ]);

  const plan = getPlanTerms(entitlement?.plan_tier || camp.plan_tier) || PLAN_TERMS_V12A.standard;
  const extensions = win ? safeJsonParse(win.extensions_json, []) : [];

  let elapsedDays = null;
  let remainingServiceDays = null;
  let windowElapsed = false;

  if (win && win.started_at && win.service_end_at) {
    const startMs = parseUtcMs(win.started_at);
    const endMs = parseUtcMs(win.service_end_at);
    if (Number.isFinite(startMs) && Number.isFinite(endMs)) {
      elapsedDays = round2(Math.max(0, (nowMs - startMs) / MS_PER_DAY));
      remainingServiceDays = round2(Math.max(0, (endMs - nowMs) / MS_PER_DAY));
      windowElapsed = nowMs >= endMs;
    }
  }

  const requiredServiceDays = win
    ? Number(win.service_days)
    : Number(entitlement?.duration_days || plan.service_days);

  const testersMeetingVerifiedContinuousWindow = humanSummary.ok
    ? humanSummary.tester_intervals.filter(
        (ti) =>
          ACTIVE_ASSIGNMENT_STATE_SET.has(ti.state) &&
          !ti.evidence_gap_detected &&
          ti.continuous_verified_days !== null &&
          ti.continuous_verified_days >= requiredServiceDays
      ).length
    : 0;

  // INV-06 / CAM-14: Require authoritative verified_source_count >= target_count, zero continuity gaps,
  // AND at least target_count testers meeting full unbroken continuous_verified_days >= service_days.
  const hasSufficientEvidence =
    humanSummary.ok &&
    humanSummary.verified_source_count !== null &&
    humanSummary.verified_source_count >= humanSummary.target_count &&
    humanSummary.continuity_gaps_count === 0 &&
    testersMeetingVerifiedContinuousWindow >= humanSummary.target_count;

  const deliveryReviewRequired = Boolean(windowElapsed && !hasSufficientEvidence);

  return {
    ok: true,
    campaign_id: camp.id,
    as_of: asOf,
    service_clock: {
      service_window_id: win?.id || null,
      attempt_no: win?.attempt_no || null,
      status: win?.status || "not_started",
      setup_ready_at: win?.setup_ready_at || null,
      recruitment_started_at: win?.recruitment_started_at || null,
      started_at: win?.started_at || null,
      service_end_at: win?.service_end_at || null,
      buffer_end_at: win?.buffer_end_at || null,
      service_days: win ? Number(win.service_days) : Number(entitlement?.duration_days || plan.service_days),
      buffer_days: win ? Number(win.buffer_days) : Number(entitlement?.buffer_days ?? plan.buffer_days),
      extensions,
      elapsed_days: elapsedDays,
      remaining_service_days: remainingServiceDays,
      window_elapsed: windowElapsed,
      delivery_review_required: deliveryReviewRequired,
      as_of: asOf,
    },
    google_clock: {
      state: latestOutcome?.state || "not_reported",
      reported_consecutive_days:
        latestOutcome && latestOutcome.reported_consecutive_days !== null
          ? Number(latestOutcome.reported_consecutive_days)
          : null,
      source: latestOutcome?.source || null,
      provenance: latestOutcome?.provenance || null,
      observed_at: latestOutcome?.observed_at || null,
      evidence_ref: latestOutcome?.evidence_ref || null,
      derived_from_service_clock: false,
      guidance: latestOutcome
        ? null
        : "Check Google Play Console directly; GOOtester does not infer Google eligibility from the contractual service timer.",
    },
  };
}

/**
 * Evaluates an elapsed service window (CAM-14): transitions to `service_window_ended`
 * or `review_required` — NEVER auto-approves Google outcome or auto-completes without review!
 */
export async function evaluateServiceWindowExpiry(env, campaignId, ctx = {}) {
  const nowMs = Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const clockRes = await computeServiceClockDTO(env, campaignId, { nowMs });
  if (!clockRes.ok) return clockRes;

  const sc = clockRes.service_clock;
  if (!sc.service_window_id || !sc.window_elapsed || sc.status !== "active") {
    return {
      ok: true,
      status: 200,
      transitioned: false,
      service_clock: sc,
      google_clock: clockRes.google_clock,
    };
  }

  const ts = nowIso(nowMs);
  const nextWinStatus = sc.delivery_review_required ? "review_required" : "ended";
  const nextDeliveryState = sc.delivery_review_required ? "review_required" : "service_window_ended";
  const isCleanCompletion = nextWinStatus === "ended" || nextWinStatus === "completed";
  const targetDays = Math.max(1, Number(sc.service_days || 14));
  const finalCurrentDay = Math.min(targetDays, Math.max(1, Math.floor(Number(sc.elapsed_days ?? targetDays))));

  await env.DB.batch([
    env.DB.prepare(
      `UPDATE service_windows SET status = ?, ended_at = ?, updated_at = ? WHERE id = ? AND status = 'active'`
    ).bind(nextWinStatus, ts, ts, sc.service_window_id),
    env.DB.prepare(
      `UPDATE campaigns
       SET delivery_state = ?,
           status = CASE WHEN ? = 1 THEN 'completed' ELSE status END,
           current_day = ?,
           revision = revision + 1,
           updated_at = ?
       WHERE id = ?`
    ).bind(nextDeliveryState, isCleanCompletion ? 1 : 0, finalCurrentDay, ts, campaignId),
  ]);

  if (isCleanCompletion) {
    try {
      await env.DB.prepare(
        `UPDATE service_entitlements
         SET state = 'completed', revision = revision + 1, updated_at = ?
         WHERE id IN (SELECT entitlement_id FROM entitlement_bindings WHERE campaign_id = ?)
           AND state IN ('bound', 'in_service')`
      )
        .bind(ts, campaignId)
        .run();
    } catch {
      // graceful fallback on pre-0010 fixtures
    }
  }

  await syncCampaignProgressCounters(env, campaignId, { nowMs });

  await recordCampaignEvent(env, {
    campaignId,
    serviceWindowId: sc.service_window_id,
    dimension: "campaign",
    fromState: "ongoing",
    toState: nextDeliveryState,
    actorId: ctx.actorId || null,
    reason: sc.delivery_review_required
      ? "Contractual service window elapsed with insufficient or gapped human evidence; operator review required"
      : "Contractual service window elapsed; report draft ready for developer review (not Google approval)",
    requestId: ctx.requestId,
    nowMs,
  });

  if (isCleanCompletion) {
    // BP-07: Automatically persist Final Evidence Report snapshot in `report_versions` upon contract completion
    try {
      await generateVersionedEvidenceReport(
        env,
        { id: ctx.actorId || "system_autonomous_v18", role: "admin" },
        campaignId,
        { nowMs },
        ctx
      );
    } catch {
      // Non-fatal report auto-generation
    }

    try {
      const campRow = await env.DB.prepare("SELECT user_id, app_package FROM campaigns WHERE id = ? LIMIT 1")
        .bind(campaignId)
        .first();
      if (campRow?.user_id) {
        await scheduleWebhookDispatch(
          env,
          {
            userId: campRow.user_id,
            campaignId,
            eventType: "campaign.production_packet.ready",
            payload: {
              service_window_id: sc.service_window_id,
              app_package: campRow.app_package || null,
              service_days: targetDays,
              completed_day: finalCurrentDay,
              delivery_state: nextDeliveryState,
              campaign_status: "completed",
            },
            fetchFn: typeof ctx.fetchFn === "function" ? ctx.fetchFn : globalThis.fetch,
            allowLocalhost: Boolean(ctx.allowLocalhostWebhooks),
            nowMs,
          },
          { ctx: ctx.ctx || ctx, waitUntil: ctx.waitUntil }
        );
      }
    } catch {
      // Non-fatal webhook dispatch
    }
  }

  const refreshed = await computeServiceClockDTO(env, campaignId, { nowMs });
  return {
    ok: true,
    status: 200,
    transitioned: true,
    delivery_state: nextDeliveryState,
    service_clock: refreshed.service_clock,
    google_clock: refreshed.google_clock,
  };
}

/**
 * Scheduled / cron evaluator for ALL active contractual service windows:
 * - Updates campaigns.current_day, testers_assigned, testers_opted_in truthfully from elapsed window & observations
 * - Emits `testing.daily_milestone` webhook when `current_day` advances across milestones (1, 7, 14)
 * - Calls evaluateServiceWindowExpiry for windows whose service_end_at or buffer_end_at has elapsed
 *   (emitting `campaign.production_packet.ready` on clean completion)
 */
export async function evaluateAllActiveServiceWindows(
  env,
  {
    nowMs = Date.now(),
    actorId = null,
    requestId = null,
    ctx = null,
    waitUntil = null,
    fetchFn = globalThis.fetch,
    allowLocalhostWebhooks = false,
  } = {}
) {
  const activeRes = await env.DB.prepare(
    `SELECT id, campaign_id, attempt_no, service_days, buffer_days, started_at, service_end_at, buffer_end_at
     FROM service_windows
     WHERE status = 'active'
     ORDER BY started_at ASC
     LIMIT 200`
  )
    .all()
    .catch(() => ({ results: [] }));

  const activeWindows = activeRes.results || [];
  let evaluated = 0;
  let transitioned = 0;
  let completed = 0;
  let reviewRequired = 0;
  const results = [];

  for (const w of activeWindows) {
    evaluated += 1;
    const prevCamp = await env.DB.prepare(
      "SELECT user_id, app_package, current_day, target_days FROM campaigns WHERE id = ? LIMIT 1"
    )
      .bind(w.campaign_id)
      .first()
      .catch(() => null);
    const prevDay = Number(prevCamp?.current_day || 0);

    const syncRes = await syncCampaignProgressCounters(env, w.campaign_id, { nowMs });

    const serviceEndMs = parseUtcMs(w.service_end_at);
    const bufferEndMs = parseUtcMs(w.buffer_end_at);
    const isExpired =
      (Number.isFinite(serviceEndMs) && serviceEndMs <= nowMs) ||
      (Number.isFinite(bufferEndMs) && bufferEndMs <= nowMs);

    let expiryRes = null;
    if (isExpired) {
      expiryRes = await evaluateServiceWindowExpiry(env, w.campaign_id, {
        nowMs,
        actorId,
        requestId,
        ctx,
        waitUntil,
        fetchFn,
        allowLocalhostWebhooks,
      });
      if (expiryRes?.ok && expiryRes.transitioned) {
        transitioned += 1;
        if (expiryRes.delivery_state === "service_window_ended") {
          completed += 1;
        } else if (expiryRes.delivery_state === "review_required") {
          reviewRequired += 1;
        }
      }
    }

    const targetDays = Math.max(1, Number(w.service_days || prevCamp?.target_days || 14));
    const finalDay = expiryRes?.ok && expiryRes.transitioned
      ? Math.max(
          Number(syncRes?.current_day ?? prevDay),
          Math.min(targetDays, Math.max(1, Math.floor(Number(expiryRes.service_clock?.elapsed_days ?? targetDays))))
        )
      : Number(syncRes?.current_day ?? prevDay);

    if (prevCamp?.user_id && finalDay > prevDay) {
      for (const milestoneDay of DAILY_MILESTONE_DAYS) {
        if (prevDay < milestoneDay && finalDay >= milestoneDay) {
          try {
            await scheduleWebhookDispatch(
              env,
              {
                userId: prevCamp.user_id,
                campaignId: w.campaign_id,
                eventType: "testing.daily_milestone",
                payload: {
                  service_window_id: w.id,
                  app_package: prevCamp.app_package || null,
                  milestone_day: milestoneDay,
                  current_day: finalDay,
                  target_days: targetDays,
                  testers_assigned: syncRes?.testers_assigned ?? 0,
                  testers_opted_in: syncRes?.testers_opted_in ?? 0,
                },
                fetchFn,
                allowLocalhost: Boolean(allowLocalhostWebhooks),
                nowMs,
              },
              { ctx, waitUntil }
            );
          } catch {
            // Non-fatal milestone webhook dispatch
          }
        }
      }
    }

    results.push({
      service_window_id: w.id,
      campaign_id: w.campaign_id,
      current_day: finalDay,
      testers_assigned: syncRes?.testers_assigned ?? null,
      testers_opted_in: syncRes?.testers_opted_in ?? null,
      expired: isExpired,
      transitioned: Boolean(expiryRes?.transitioned),
      delivery_state: expiryRes?.delivery_state || null,
    });
  }

  return {
    ok: true,
    as_of: nowIso(nowMs),
    evaluated,
    transitioned,
    completed,
    review_required: reviewRequired,
    results,
  };
}

// ============================================================================
// 9. Independent Google Outcomes (INV-06, INV-12, CAM-19)
// ============================================================================

export async function recordGoogleOutcome(env, actor, campaignId, input = {}, ctx = {}) {
  if (!actor || !actor.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1").bind(campaignId).first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }
  const isOp = isAdminOrOperator(actor);
  if (camp.user_id !== actor.id && !isOp) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "You do not own this campaign." };
  }

  const state = typeof input.state === "string" ? input.state.trim() : "";
  if (!ALLOWED_GOOGLE_OUTCOME_STATES.has(state) || state === "not_reported") {
    return { ok: false, status: 422, code: "INVALID_GOOGLE_OUTCOME_STATE", error: `Invalid Google outcome state '${state}'.` };
  }
  if (!isOp && !CUSTOMER_GOOGLE_OUTCOME_STATES.has(state)) {
    return {
      ok: false,
      status: 403,
      code: "VERIFIED_OUTCOME_OPERATOR_ONLY",
      error: "Customers may only record reported_* or more_testing_required Google outcomes.",
    };
  }

  const source =
    typeof input.source === "string" && input.source.trim()
      ? input.source.trim()
      : isOp
      ? "operator_reviewed"
      : "customer_reported";
  if (!ALLOWED_GOOGLE_OUTCOME_SOURCES.has(source)) {
    return { ok: false, status: 422, code: "INVALID_OUTCOME_SOURCE", error: `Invalid source '${source}'.` };
  }

  const nowMs = Number.isFinite(input.nowMs) ? input.nowMs : Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const ts = nowIso(nowMs);
  const observedMs = parseUtcMs(input.observed_at || ts);
  if (!Number.isFinite(observedMs)) {
    return { ok: false, status: 422, code: "INVALID_OBSERVED_AT", error: "Valid UTC observed_at timestamp is required." };
  }
  const observedAt = nowIso(observedMs);

  let reportedConsecutiveDays = null;
  if (input.reported_consecutive_days !== undefined && input.reported_consecutive_days !== null) {
    const d = Number(input.reported_consecutive_days);
    if (!Number.isInteger(d) || d < 0 || d > 365) {
      return {
        ok: false,
        status: 422,
        code: "INVALID_CONSECUTIVE_DAYS",
        error: "reported_consecutive_days must be an integer between 0 and 365.",
      };
    }
    reportedConsecutiveDays = d;
  }

  const provenance =
    typeof input.provenance === "string" && input.provenance.trim()
      ? input.provenance.trim()
      : source === "play_console_export"
      ? "play_console_export"
      : source === "operator_reviewed"
      ? "operator_verified"
      : "customer_reported";

  const latestWin = await env.DB.prepare(
    "SELECT id FROM service_windows WHERE campaign_id = ? ORDER BY attempt_no DESC LIMIT 1"
  )
    .bind(camp.id)
    .first();

  const prevOutcome = await env.DB.prepare(
    "SELECT state FROM google_outcomes WHERE campaign_id = ? ORDER BY observed_at DESC, received_at DESC, id DESC LIMIT 1"
  )
    .bind(camp.id)
    .first();

  const outcomeId = randomId("gout_", 10);
  await env.DB.prepare(
    `INSERT INTO google_outcomes (
       id, campaign_id, service_window_id, state, reported_consecutive_days,
       source, provenance, observed_at, received_at, recorded_by,
       evidence_ref, evidence_digest, notes, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      outcomeId,
      camp.id,
      input.service_window_id || latestWin?.id || null,
      state,
      reportedConsecutiveDays,
      source,
      provenance,
      observedAt,
      ts,
      actor.id,
      typeof input.evidence_ref === "string" ? input.evidence_ref.slice(0, 256) : null,
      typeof input.evidence_digest === "string" ? input.evidence_digest.slice(0, 128) : null,
      typeof input.notes === "string" ? input.notes.slice(0, 1000) : null,
      ts
    )
    .run();

  await recordCampaignEvent(env, {
    campaignId: camp.id,
    serviceWindowId: latestWin?.id || null,
    dimension: "google",
    fromState: prevOutcome?.state || "not_reported",
    toState: state,
    actorId: actor.id,
    reason: typeof input.notes === "string" ? input.notes.slice(0, 240) : `Google outcome recorded (${source})`,
    requestId: ctx.requestId,
    nowMs,
  });

  // CAM-19: On Google rejection or more_testing_required, automatically open a linked support case!
  let supportCase = null;
  if (
    (state === "reported_rejected" || state === "verified_rejected" || state === "more_testing_required") &&
    input.open_support_case !== false
  ) {
    const supRes = await openSupportCase(
      env,
      { id: camp.user_id, role: "customer" },
      {
        campaign_id: camp.id,
        order_id: camp.paid_order_id || null,
        category: "google_rejection",
        priority: "high",
        subject: `Google Play outcome (${state}) for ${camp.app_package}`,
        body:
          typeof input.notes === "string" && input.notes.trim()
            ? `Recorded Google outcome '${state}' (${source}): ${input.notes.trim()}`
            : `Recorded Google outcome '${state}' (${source}). Support review opened for diagnosis, retest, or refund under approved terms.`,
      },
      { ...ctx, nowMs }
    );
    if (supRes.ok) supportCase = supRes.support_case;
  }

  const outcome = await env.DB.prepare("SELECT * FROM google_outcomes WHERE id = ? LIMIT 1")
    .bind(outcomeId)
    .first();

  return {
    ok: true,
    status: 201,
    google_outcome: outcome,
    support_case: supportCase,
  };
}

// ============================================================================
// 10. Support Cases & Threaded Replies (INV-01, INV-12)
// ============================================================================

export async function openSupportCase(env, actor, input = {}, ctx = {}) {
  if (!actor || !actor.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  const category = typeof input.category === "string" ? input.category.trim() : "general";
  if (!ALLOWED_SUPPORT_CATEGORIES.has(category)) {
    return { ok: false, status: 422, code: "INVALID_SUPPORT_CATEGORY", error: `Invalid support category '${category}'.` };
  }
  const priority = typeof input.priority === "string" ? input.priority.trim() : "normal";
  if (!ALLOWED_SUPPORT_PRIORITIES.has(priority)) {
    return { ok: false, status: 422, code: "INVALID_SUPPORT_PRIORITY", error: `Invalid priority '${priority}'.` };
  }
  const subject = typeof input.subject === "string" ? input.subject.trim().slice(0, 200) : "";
  const body = typeof input.body === "string" ? input.body.trim().slice(0, 4000) : "";
  if (!subject || !body) {
    return { ok: false, status: 422, code: "SUBJECT_AND_BODY_REQUIRED", error: "subject and body are required." };
  }

  const isOp = isAdminOrOperator(actor);
  let targetUserId = actor.id;
  const campaignId = typeof input.campaign_id === "string" && input.campaign_id.trim() ? input.campaign_id.trim() : null;
  const orderId = typeof input.order_id === "string" && input.order_id.trim() ? input.order_id.trim() : null;

  if (campaignId) {
    const camp = await env.DB.prepare("SELECT id, user_id FROM campaigns WHERE id = ? LIMIT 1")
      .bind(campaignId)
      .first();
    if (!camp) {
      return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
    }
    if (!isOp && camp.user_id !== actor.id) {
      return { ok: false, status: 403, code: "FORBIDDEN", error: "Cannot open support case for foreign campaign." };
    }
    targetUserId = camp.user_id;
  }

  if (orderId) {
    const ord = await env.DB.prepare("SELECT id, user_id FROM payment_orders WHERE id = ? LIMIT 1")
      .bind(orderId)
      .first();
    if (!ord) {
      return { ok: false, status: 404, code: "ORDER_NOT_FOUND", error: "Order not found." };
    }
    if (!isOp && ord.user_id !== actor.id) {
      return { ok: false, status: 403, code: "FORBIDDEN", error: "Cannot open support case for foreign order." };
    }
    targetUserId = ord.user_id;
  }

  const nowMs = Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const ts = nowIso(nowMs);
  const caseId = randomId("sup_", 10);
  const msgId = randomId("smsg_", 10);
  const authorRole = isOp ? (actor.role === "admin" ? "admin" : "operator") : "customer";

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO support_cases (
         id, user_id, campaign_id, order_id, category, subject, status, priority, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)`
    ).bind(caseId, targetUserId, campaignId, orderId, category, subject, priority, ts, ts),
    env.DB.prepare(
      `INSERT INTO support_messages (id, case_id, author_id, author_role, body, internal_only, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?)`
    ).bind(msgId, caseId, actor.id, authorRole, body, ts),
  ]);

  await writeAuditSafe(env, {
    userId: actor.id,
    actorType: authorRole,
    eventType: "support.case_opened",
    targetId: caseId,
    ipAddress: ctx.clientIp,
    requestId: ctx.requestId,
    metadata: { category, campaign_id: campaignId, order_id: orderId, priority },
  });

  const supportCase = await env.DB.prepare("SELECT * FROM support_cases WHERE id = ? LIMIT 1").bind(caseId).first();
  const message = await env.DB.prepare("SELECT * FROM support_messages WHERE id = ? LIMIT 1").bind(msgId).first();

  return { ok: true, status: 201, support_case: supportCase, message };
}

export async function replySupportCase(env, actor, caseId, input = {}, ctx = {}) {
  if (!actor || !actor.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  const supCase = await env.DB.prepare("SELECT * FROM support_cases WHERE id = ? LIMIT 1").bind(caseId).first();
  if (!supCase) {
    return { ok: false, status: 404, code: "SUPPORT_CASE_NOT_FOUND", error: "Support case not found." };
  }
  const isOp = isAdminOrOperator(actor);
  if (!isOp && supCase.user_id !== actor.id) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "Cannot access foreign support case." };
  }
  if (supCase.status === "closed" && !isOp) {
    return { ok: false, status: 409, code: "SUPPORT_CASE_CLOSED", error: "Closed support case cannot receive replies." };
  }

  const body = typeof input.body === "string" ? input.body.trim().slice(0, 4000) : "";
  if (!body) {
    return { ok: false, status: 422, code: "MESSAGE_BODY_REQUIRED", error: "Reply body is required." };
  }
  const internalOnly = isOp && input.internal_only === true ? 1 : 0;

  let nextStatus = supCase.status;
  if (isOp && typeof input.status === "string" && input.status.trim()) {
    const allowedStatuses = new Set([
      "open",
      "in_review",
      "awaiting_customer",
      "awaiting_owner_review",
      "resolved",
      "closed",
    ]);
    if (!allowedStatuses.has(input.status.trim())) {
      return { ok: false, status: 422, code: "INVALID_CASE_STATUS", error: "Invalid support case status." };
    }
    nextStatus = input.status.trim();
  } else if (isOp && !internalOnly && supCase.status === "open") {
    nextStatus = "awaiting_customer";
  } else if (!isOp && supCase.status === "awaiting_customer") {
    nextStatus = "in_review";
  }

  const nowMs = Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const ts = nowIso(nowMs);
  const msgId = randomId("smsg_", 10);
  const authorRole = isOp ? (actor.role === "admin" ? "admin" : "operator") : "customer";
  const resolvedAt = nextStatus === "resolved" || nextStatus === "closed" ? supCase.resolved_at || ts : supCase.resolved_at;
  const resolutionSummary =
    isOp && typeof input.resolution_summary === "string"
      ? input.resolution_summary.trim().slice(0, 1000)
      : supCase.resolution_summary;

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO support_messages (id, case_id, author_id, author_role, body, internal_only, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).bind(msgId, supCase.id, actor.id, authorRole, body, internalOnly, ts),
    env.DB.prepare(
      `UPDATE support_cases
       SET status = ?, assigned_operator_id = COALESCE(assigned_operator_id, ?),
           resolution_summary = ?, resolved_at = ?, updated_at = ?
       WHERE id = ?`
    ).bind(nextStatus, isOp ? actor.id : null, resolutionSummary, resolvedAt, ts, supCase.id),
  ]);

  const updatedCase = await env.DB.prepare("SELECT * FROM support_cases WHERE id = ? LIMIT 1")
    .bind(supCase.id)
    .first();
  const message = await env.DB.prepare("SELECT * FROM support_messages WHERE id = ? LIMIT 1").bind(msgId).first();

  return { ok: true, status: 201, support_case: updatedCase, message };
}

// ============================================================================
// 11. Refund & Retest Workflows (INV-03, INV-12, CAM-20, PAY-24..26)
// ============================================================================

export async function requestRetestOrRefund(env, actor, input = {}, ctx = {}) {
  if (!actor || !actor.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  const caseType = typeof input.case_type === "string" ? input.case_type.trim() : "";
  if (caseType !== "refund" && caseType !== "retest") {
    return { ok: false, status: 422, code: "INVALID_CASE_TYPE", error: "case_type must be 'refund' or 'retest'." };
  }
  const orderId = typeof input.order_id === "string" ? input.order_id.trim() : "";
  const campaignId = typeof input.campaign_id === "string" ? input.campaign_id.trim() : "";
  const reason = typeof input.reason === "string" ? input.reason.trim().slice(0, 1000) : "";
  if (!orderId || !campaignId || !reason) {
    return {
      ok: false,
      status: 422,
      code: "MISSING_REQUIRED_FIELDS",
      error: "order_id, campaign_id, and reason are required.",
    };
  }

  const [order, camp] = await Promise.all([
    env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? LIMIT 1").bind(orderId).first(),
    env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1").bind(campaignId).first(),
  ]);
  if (!order) return { ok: false, status: 404, code: "ORDER_NOT_FOUND", error: "Order not found." };
  if (!camp) return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };

  const isOp = isAdminOrOperator(actor);
  if (!isOp && (order.user_id !== actor.id || camp.user_id !== actor.id)) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "You do not own this order/campaign." };
  }
  if (order.campaign_id && order.campaign_id !== camp.id) {
    return { ok: false, status: 422, code: "ORDER_CAMPAIGN_MISMATCH", error: "order_id is not linked to campaign_id." };
  }

  const orderPaid =
    order.status === "paid" ||
    order.lifecycle_state === "paid" ||
    order.lifecycle_state === "partially_refunded";
  if (!orderPaid) {
    return {
      ok: false,
      status: 409,
      code: "ORDER_NOT_SETTLED",
      error: `Cannot request ${caseType} for order in non-settled state '${order.lifecycle_state || order.status}'.`,
    };
  }

  const maxOrderMinor = Number(order.amount_cents || order.amount_usd * 100 || 0);
  let requestedAmountMinor = null;
  if (caseType === "refund") {
    requestedAmountMinor =
      input.requested_amount_minor !== undefined && input.requested_amount_minor !== null
        ? Number(input.requested_amount_minor)
        : maxOrderMinor;
    if (!Number.isInteger(requestedAmountMinor) || requestedAmountMinor <= 0 || requestedAmountMinor > maxOrderMinor) {
      return {
        ok: false,
        status: 422,
        code: "INVALID_REFUND_AMOUNT",
        error: `requested_amount_minor must be an integer between 1 and ${maxOrderMinor}.`,
      };
    }
  }

  const idempotencyKey =
    typeof input.idempotency_key === "string" && input.idempotency_key.trim()
      ? input.idempotency_key.trim().slice(0, 128)
      : null;

  if (idempotencyKey) {
    const existing = await env.DB.prepare(
      "SELECT * FROM refund_retest_cases WHERE idempotency_key = ? LIMIT 1"
    )
      .bind(idempotencyKey)
      .first();
    if (existing) {
      if (
        existing.order_id === order.id &&
        existing.campaign_id === camp.id &&
        existing.case_type === caseType &&
        existing.requested_amount_minor === requestedAmountMinor
      ) {
        return { ok: true, status: 200, idempotent_replay: true, case: existing };
      }
      return {
        ok: false,
        status: 409,
        code: "IDEMPOTENCY_CONFLICT",
        error: "idempotency_key was already used with a different refund/retest payload.",
      };
    }
  }

  const nowMs = Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const ts = nowIso(nowMs);
  const termsVersion = order.terms_version || camp.terms_version || TERMS_VERSION_CURRENT;
  const currency = String(order.currency || "USD").toUpperCase();

  let supportCaseId = typeof input.support_case_id === "string" ? input.support_case_id.trim() : null;
  if (!supportCaseId) {
    const supRes = await openSupportCase(
      env,
      actor,
      {
        campaign_id: camp.id,
        order_id: order.id,
        category: caseType === "refund" ? "refund_request" : "retest_request",
        priority: "high",
        subject: `${caseType === "refund" ? "Refund" : "Retest"} request for order ${order.id}`,
        body: reason,
      },
      { ...ctx, nowMs }
    );
    if (supRes.ok) supportCaseId = supRes.support_case.id;
  }

  const rrId = randomId(caseType === "refund" ? "ref_" : "ret_", 10);
  await env.DB.prepare(
    `INSERT INTO refund_retest_cases (
       id, support_case_id, order_id, campaign_id, user_id, case_type, status,
       terms_version, requested_amount_minor, approved_amount_minor, currency,
       reason, idempotency_key, evidence_preserved, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, 'requested', ?, ?, NULL, ?, ?, ?, 1, ?, ?)`
  )
    .bind(
      rrId,
      supportCaseId,
      order.id,
      camp.id,
      order.user_id,
      caseType,
      termsVersion,
      requestedAmountMinor,
      currency,
      reason,
      idempotencyKey,
      ts,
      ts
    )
    .run();

  await recordCampaignEvent(env, {
    campaignId: camp.id,
    dimension: caseType,
    fromState: "none",
    toState: "requested",
    actorId: actor.id,
    reason,
    requestId: ctx.requestId,
    nowMs,
  });

  const created = await env.DB.prepare("SELECT * FROM refund_retest_cases WHERE id = ? LIMIT 1")
    .bind(rrId)
    .first();
  return { ok: true, status: 201, idempotent_replay: false, case: created };
}

/**
 * Operator / Finance review and state transition for refund or retest cases.
 * Strictly enforces contracts/state_transitions.csv, idempotent provider_refund_id uniqueness,
 * and NEVER erases historical QA runs, tester observations, or Google outcomes!
 */
export async function reviewRetestOrRefund(env, operatorUser, caseId, input = {}, ctx = {}) {
  if (!isAdminOrOperator(operatorUser)) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "Operator or admin privileges required." };
  }
  const rrCase = await env.DB.prepare("SELECT * FROM refund_retest_cases WHERE id = ? LIMIT 1")
    .bind(caseId)
    .first();
  if (!rrCase) {
    return { ok: false, status: 404, code: "CASE_NOT_FOUND", error: "Refund/retest case not found." };
  }

  const action = typeof input.action === "string" ? input.action.trim() : "";
  const transitions =
    rrCase.case_type === "refund"
      ? ALLOWED_REFUND_TRANSITIONS[rrCase.status] || {}
      : ALLOWED_RETEST_TRANSITIONS[rrCase.status] || {};
  const nextStatus = transitions[action];
  if (!nextStatus) {
    return {
      ok: false,
      status: 409,
      code: "INVALID_STATE_TRANSITION",
      error: `Action '${action}' is not permitted for ${rrCase.case_type} case in status '${rrCase.status}'.`,
    };
  }

  if (
    rrCase.case_type === "refund" &&
    (action === "approve" || action === "execute") &&
    ctx.requireStepUp === true &&
    !operatorUser.step_up_verified
  ) {
    return {
      ok: false,
      status: 403,
      code: "ADMIN_STEP_UP_REQUIRED",
      error: "Recent finance/admin step-up verification is required for refund approval/execution.",
    };
  }

  const nowMs = Number.isFinite(input.nowMs) ? input.nowMs : Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const ts = nowIso(nowMs);
  const decisionNote =
    typeof input.decision_note === "string" ? input.decision_note.trim().slice(0, 1000) : rrCase.review_decision_note;

  let approvedAmountMinor = rrCase.approved_amount_minor;
  let providerRefundId = rrCase.provider_refund_id;
  let linkedServiceWindowId = rrCase.linked_service_window_id;
  const stmts = [];

  if (rrCase.case_type === "refund") {
    const order = await env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? LIMIT 1")
      .bind(rrCase.order_id)
      .first();
    const maxOrderMinor = Number(order?.amount_cents || order?.amount_usd * 100 || 0);

    if (action === "approve") {
      approvedAmountMinor =
        input.approved_amount_minor !== undefined && input.approved_amount_minor !== null
          ? Number(input.approved_amount_minor)
          : rrCase.requested_amount_minor;
      if (!Number.isInteger(approvedAmountMinor) || approvedAmountMinor <= 0 || approvedAmountMinor > maxOrderMinor) {
        return {
          ok: false,
          status: 422,
          code: "INVALID_APPROVED_AMOUNT",
          error: `approved_amount_minor must be an integer between 1 and ${maxOrderMinor}.`,
        };
      }
    }

    if (action === "confirm_refunded" || action === "confirm_partial") {
      providerRefundId =
        typeof input.provider_refund_id === "string" && input.provider_refund_id.trim()
          ? input.provider_refund_id.trim().slice(0, 128)
          : null;
      if (!providerRefundId) {
        return {
          ok: false,
          status: 422,
          code: "PROVIDER_REFUND_ID_REQUIRED",
          error: "Authoritative provider_refund_id is required to confirm a refund.",
        };
      }
      const isFullRefund = action === "confirm_refunded";
      const orderNextLifecycle = isFullRefund ? "refunded" : "partially_refunded";
      const ledgerDelta = isFullRefund ? -1 : 0;
      const ledgerReason = isFullRefund
        ? `Confirmed full refund (${providerRefundId}) on order ${rrCase.order_id}; historical QA & testing evidence preserved`
        : `Confirmed partial refund (${providerRefundId}, ${approvedAmountMinor ?? 0} ${rrCase.currency}) on order ${rrCase.order_id}; historical QA & testing evidence preserved`;

      stmts.push(
        env.DB.prepare(
          `UPDATE payment_orders
           SET status = ?, lifecycle_state = ?, fulfillment_state = ?
           WHERE id = ?`
        ).bind(orderNextLifecycle, orderNextLifecycle, orderNextLifecycle, rrCase.order_id),
        env.DB.prepare(
          `UPDATE campaign_entitlements
           SET status = ?, updated_at = ?
           WHERE campaign_id = ? AND order_id = ?`
        ).bind(orderNextLifecycle, ts, rrCase.campaign_id, rrCase.order_id),
        env.DB.prepare(
          `UPDATE campaigns
           SET payment_status = ?, revision = revision + 1, updated_at = ?
           WHERE id = ?`
        ).bind(orderNextLifecycle, ts, rrCase.campaign_id)
      );

      // Idempotent credit_ledger refund entry guarded against duplicate insertion if reconcileDodoPayment also runs
      if (isFullRefund) {
        stmts.push(
          env.DB.prepare(
            `INSERT INTO credit_ledger (user_id, campaign_id, order_id, plan_tier, delta, balance_after, reason)
             SELECT ?, ?, ?, ?, -1,
                    COALESCE((SELECT SUM(delta) FROM credit_ledger WHERE user_id = ?), 0) - 1,
                    ?
             FROM (SELECT 1)
             WHERE NOT EXISTS (
               SELECT 1 FROM credit_ledger
               WHERE order_id = ? AND (delta < 0 OR lower(reason) LIKE '%full refund%')
             )`
          ).bind(
            rrCase.user_id,
            rrCase.campaign_id,
            rrCase.order_id,
            order?.plan_tier || null,
            rrCase.user_id,
            ledgerReason,
            rrCase.order_id
          ),
          // Release unfulfilled capacity reservations on full refund (held / blocked_shortfall / unassigned committed)
          env.DB.prepare(
            `UPDATE capacity_reservations
             SET status = 'released',
                 reason = 'ORDER_REFUNDED',
                 released_at = COALESCE(released_at, ?),
                 updated_at = ?
             WHERE order_id = ?
               AND (
                 status IN ('held', 'blocked_shortfall')
                 OR (
                   status = 'committed'
                   AND NOT EXISTS (
                     SELECT 1 FROM tester_assignments ta
                     WHERE ta.campaign_id = capacity_reservations.campaign_id
                       AND ta.ended_at IS NULL
                       AND ta.state IN ('invited', 'accepted', 'opt_in_reported', 'active_observed', 'review_required')
                   )
                 )
               )`
          ).bind(ts, ts, rrCase.order_id)
        );
      } else {
        stmts.push(
          env.DB.prepare(
            `INSERT INTO credit_ledger (user_id, campaign_id, order_id, plan_tier, delta, balance_after, reason)
             SELECT ?, ?, ?, ?, 0,
                    COALESCE((SELECT SUM(delta) FROM credit_ledger WHERE user_id = ?), 0),
                    ?
             FROM (SELECT 1)
             WHERE NOT EXISTS (
               SELECT 1 FROM credit_ledger
               WHERE order_id = ? AND (reason LIKE ? OR lower(reason) LIKE '%partial refund%')
             )`
          ).bind(
            rrCase.user_id,
            rrCase.campaign_id,
            rrCase.order_id,
            order?.plan_tier || null,
            rrCase.user_id,
            ledgerReason,
            rrCase.order_id,
            `%${providerRefundId}%`
          )
        );
      }
      // Historical qa_runs, tester_optin_events, tester_feedback, google_outcomes are STRICTLY PRESERVED!
    }
  } else if (rrCase.case_type === "retest") {
    if (action === "schedule") {
      // CAM-20: Linked new service_windows attempt with NO second fake payment order and NO deletion of attempt 1!
      const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1")
        .bind(rrCase.campaign_id)
        .first();
      const maxWin = await env.DB.prepare(
        "SELECT COALESCE(MAX(attempt_no), 0) AS max_attempt FROM service_windows WHERE campaign_id = ?"
      )
        .bind(rrCase.campaign_id)
        .first();
      const nextAttemptNo = Number(maxWin?.max_attempt || 0) + 1;
      const plan = getPlanTerms(camp?.plan_tier) || PLAN_TERMS_V12A.standard;

      // Verify real human tester supply unless caller explicitly defers assignment or managed_on_demand is active
      const salesMode = await getSalesRecruitmentMode(env).catch(() => "strict_pre_enrolled");
      if (input.check_capacity !== false && salesMode !== "managed_on_demand") {
        const availability = await getPlanAvailability(env, { nowMs });
        if (availability.roster_summary.available_humans < plan.target_testers) {
          return {
            ok: false,
            status: 409,
            code: "INSUFFICIENT_VERIFIED_TESTER_CAPACITY",
            error: `Cannot schedule retest: only ${availability.roster_summary.available_humans}/${plan.target_testers} verified testers available.`,
            availability,
          };
        }
      }

      linkedServiceWindowId = randomId("sw_", 10);
      stmts.push(
        env.DB.prepare(
          `INSERT INTO service_windows (
             id, campaign_id, attempt_no, retest_case_id, plan_tier, service_days, buffer_days,
             terms_version, status, extensions_json, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending_start', '[]', ?, ?)`
        ).bind(
          linkedServiceWindowId,
          rrCase.campaign_id,
          nextAttemptNo,
          rrCase.id,
          plan.tier,
          plan.service_days,
          plan.buffer_days,
          rrCase.terms_version,
          ts,
          ts
        ),
        env.DB.prepare(
          `UPDATE campaigns SET delivery_state = 'recruiting', status = 'active', revision = revision + 1, updated_at = ? WHERE id = ?`
        ).bind(ts, rrCase.campaign_id)
      );
    } else if (action === "start") {
      if (!rrCase.linked_service_window_id) {
        return {
          ok: false,
          status: 409,
          code: "RETEST_WINDOW_NOT_SCHEDULED",
          error: "Retest must have a scheduled service window before starting.",
        };
      }
      const linkedWin = await env.DB.prepare("SELECT * FROM service_windows WHERE id = ? LIMIT 1")
        .bind(rrCase.linked_service_window_id)
        .first();
      if (!linkedWin || linkedWin.status !== "active" || !linkedWin.started_at) {
        return {
          ok: false,
          status: 409,
          code: "SERVICE_WINDOW_NOT_STARTED",
          error: "Start the linked retest service window (with setup ready + recruitment start) before transitioning retest to ongoing.",
        };
      }
    }
  }

  stmts.push(
    env.DB.prepare(
      `UPDATE refund_retest_cases
       SET status = ?, approved_amount_minor = ?, provider_refund_id = ?,
           reviewed_by = ?, review_decision_note = ?, reviewed_at = ?,
           linked_service_window_id = ?, updated_at = ?
       WHERE id = ? AND status = ?`
    ).bind(
      nextStatus,
      approvedAmountMinor,
      providerRefundId,
      operatorUser.id,
      decisionNote,
      ts,
      linkedServiceWindowId,
      ts,
      rrCase.id,
      rrCase.status
    )
  );

  try {
    await env.DB.batch(stmts);
  } catch (err) {
    const msg = String(err?.message || err);
    if (msg.includes("UNIQUE") && msg.includes("provider_refund_id")) {
      return {
        ok: false,
        status: 409,
        code: "DUPLICATE_PROVIDER_REFUND_ID",
        error: "provider_refund_id has already been recorded on another refund case.",
      };
    }
    throw err;
  }

  // Sync V12.2 payment_orders.refund_hold_state & service_entitlements hold/state (graceful on pre-0010 fixtures)
  if (rrCase.case_type === "refund") {
    const orderForSync = await env.DB.prepare("SELECT amount_cents, amount_usd FROM payment_orders WHERE id = ? LIMIT 1")
      .bind(rrCase.order_id)
      .first()
      .catch(() => null);
    const maxMinor = Number(orderForSync?.amount_cents ?? Number(orderForSync?.amount_usd || 0) * 100);
    const isFullApproved =
      approvedAmountMinor === null ||
      approvedAmountMinor === undefined ||
      maxMinor <= 0 ||
      Number(approvedAmountMinor) >= maxMinor;

    if ((action === "approve" && isFullApproved) || action === "execute") {
      try {
        await env.DB.prepare(
          `UPDATE payment_orders
           SET refund_hold_state = 'refund_pending', order_revision = order_revision + 1
           WHERE id = ? AND refund_hold_state IN ('none', 'review_required')`
        )
          .bind(rrCase.order_id)
          .run();
      } catch {
        // pre-0010 fixture
      }
      try {
        await env.DB.prepare(
          `UPDATE service_entitlements
           SET hold_state = 'refund_pending',
               hold_reason = COALESCE(?, hold_reason),
               revision = revision + 1,
               updated_at = ?
           WHERE (order_id = ? OR id IN (SELECT entitlement_id FROM entitlement_bindings WHERE campaign_id = ?))
             AND state NOT IN ('revoked', 'expired')`
        )
          .bind(decisionNote || "Refund approved", ts, rrCase.order_id, rrCase.campaign_id)
          .run();
      } catch {
        // pre-0010 fixture
      }
    } else if (action === "confirm_refunded" || action === "confirm_partial") {
      const nextHoldOnOrder = action === "confirm_refunded" ? "refunded" : "partially_refunded";
      try {
        await env.DB.prepare(
          `UPDATE payment_orders
           SET refund_hold_state = ?, order_revision = order_revision + 1
           WHERE id = ?`
        )
          .bind(nextHoldOnOrder, rrCase.order_id)
          .run();
      } catch {
        // pre-0010 fixture
      }
      if (action === "confirm_refunded") {
        try {
          await env.DB.prepare(
            `UPDATE service_entitlements
             SET state = 'revoked', hold_state = 'none', revision = revision + 1, updated_at = ?
             WHERE order_id = ? OR id IN (SELECT entitlement_id FROM entitlement_bindings WHERE campaign_id = ?)`
          )
            .bind(ts, rrCase.order_id, rrCase.campaign_id)
            .run();
        } catch {
          // pre-0010 fixture
        }
      }
    } else if (action === "deny" || action === "cancel") {
      try {
        await env.DB.prepare(
          `UPDATE payment_orders
           SET refund_hold_state = 'none', order_revision = order_revision + 1
           WHERE id = ? AND refund_hold_state = 'refund_pending'`
        )
          .bind(rrCase.order_id)
          .run();
      } catch {
        // pre-0010 fixture
      }
      try {
        await env.DB.prepare(
          `UPDATE service_entitlements
           SET hold_state = 'none', revision = revision + 1, updated_at = ?
           WHERE (order_id = ? OR id IN (SELECT entitlement_id FROM entitlement_bindings WHERE campaign_id = ?))
             AND hold_state = 'refund_pending'`
        )
          .bind(ts, rrCase.order_id, rrCase.campaign_id)
          .run();
      } catch {
        // pre-0010 fixture
      }
    }
  }

  await recordCampaignEvent(env, {
    campaignId: rrCase.campaign_id,
    serviceWindowId: linkedServiceWindowId,
    dimension: rrCase.case_type,
    fromState: rrCase.status,
    toState: nextStatus,
    actorId: operatorUser.id,
    reason: decisionNote || `${rrCase.case_type} transitioned via ${action}`,
    requestId: ctx.requestId,
    nowMs,
  });

  await writeAuditSafe(env, {
    userId: operatorUser.id,
    actorType: operatorUser.role,
    eventType: `${rrCase.case_type}.reviewed`,
    targetId: rrCase.id,
    ipAddress: ctx.clientIp,
    requestId: ctx.requestId,
    metadata: {
      action,
      from_status: rrCase.status,
      to_status: nextStatus,
      order_id: rrCase.order_id,
      campaign_id: rrCase.campaign_id,
      approved_amount_minor: approvedAmountMinor,
      provider_refund_id: providerRefundId,
      linked_service_window_id: linkedServiceWindowId,
      evidence_preserved: true,
    },
  });

  const updated = await env.DB.prepare("SELECT * FROM refund_retest_cases WHERE id = ? LIMIT 1")
    .bind(rrCase.id)
    .first();

  return {
    ok: true,
    status: 200,
    case: updated,
    evidence_preserved: true,
  };
}

// ============================================================================
// 12. Immutable Report Version Snapshots (CAM-15, CAM-16, CAM-17)
// ============================================================================

export async function generateReportVersionSnapshot(env, actor, campaignId, options = {}, ctx = {}) {
  if (!actor || !actor.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1").bind(campaignId).first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }
  if (camp.user_id !== actor.id && !isAdminOrOperator(actor)) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "Not authorized to generate report for this campaign." };
  }

  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const asOf = nowIso(nowMs);

  const [humanSummary, clockDto, feedbackRes, qaRunsRes, versionRow] = await Promise.all([
    computeHumanSummaryDTO(env, campaignId, { nowMs }),
    computeServiceClockDTO(env, campaignId, { nowMs }),
    env.DB.prepare(
      `SELECT tf.id, tf.pseudonym_alias, tf.release_id, tf.fix_release_id, tf.severity,
              tf.content, tf.issue_status, tf.developer_note, tf.created_at,
              r1.version_name AS reported_version_name, r1.version_code AS reported_version_code,
              r2.version_name AS fixed_version_name, r2.version_code AS fixed_version_code
       FROM tester_feedback tf
       LEFT JOIN app_releases r1 ON r1.id = tf.release_id
       LEFT JOIN app_releases r2 ON r2.id = tf.fix_release_id
       WHERE tf.campaign_id = ? AND tf.provenance <> 'legacy_unverified'
       ORDER BY tf.created_at ASC`
    )
      .bind(campaignId)
      .all(),
    env.DB.prepare(
      `SELECT id, release_id, device_id, outcome, evidence_status,
              ram_pss_mb, ram_status, jank_pct, jank_status,
              crash_count, crash_status, anr_count, anr_status, completed_at
       FROM qa_runs
       WHERE campaign_id = ? AND evidence_status = 'verified'
       ORDER BY started_at ASC`
    )
      .bind(campaignId)
      .all(),
    env.DB.prepare("SELECT COALESCE(MAX(version), 0) AS max_ver FROM report_versions WHERE campaign_id = ?")
      .bind(campaignId)
      .first(),
  ]);

  const feedbacks = feedbackRes.results || [];
  const qaRuns = qaRunsRes.results || [];
  const nextVersion = Number(versionRow?.max_ver || 0) + 1;

  const dataGaps = [];
  if (humanSummary.missing_evidence_reason) {
    dataGaps.push(humanSummary.missing_evidence_reason);
  }
  if (clockDto.service_clock.started_at === null) {
    dataGaps.push("SERVICE_WINDOW_NOT_STARTED");
  }
  if (clockDto.google_clock.state === "not_reported") {
    dataGaps.push("GOOGLE_OUTCOME_NOT_REPORTED");
  }
  if (feedbacks.length === 0) {
    dataGaps.push("NO_TESTER_FEEDBACK_RECORDED");
  }
  if (qaRuns.length === 0) {
    dataGaps.push("NO_VERIFIED_AUTOMATED_QA_RUNS");
  }

  const structuredSections = {
    recruitment: {
      target_count: humanSummary.target_count,
      assigned_count: humanSummary.assigned_count,
      consented_count: humanSummary.consented_count,
      reported_opt_in_count: humanSummary.reported_opt_in_count,
      verified_source_count: humanSummary.verified_source_count,
      coverage: humanSummary.coverage,
      missing_evidence_reason: humanSummary.missing_evidence_reason,
    },
    testing_engagement: {
      participated_count: humanSummary.participated_count,
      continuity_gaps_count: humanSummary.continuity_gaps_count,
      participation_window: humanSummary.participation_window,
      service_clock: clockDto.service_clock,
    },
    issues_and_developer_changes: feedbacks.map((f) => ({
      feedback_id: f.id,
      tester_alias: f.pseudonym_alias,
      reported_release_id: f.release_id,
      reported_version: f.reported_version_name ? `${f.reported_version_name} (${f.reported_version_code})` : null,
      severity: f.severity,
      content: f.content,
      issue_status: f.issue_status,
      fix_release_id: f.fix_release_id,
      fixed_version: f.fixed_version_name ? `${f.fixed_version_name} (${f.fixed_version_code})` : null,
      developer_note: f.developer_note,
      created_at: f.created_at,
    })),
    automated_qa_results: {
      separate_from_human_testing: true,
      verified_runs: qaRuns.length,
      passed_runs: qaRuns.filter((r) => r.outcome === "passed").length,
      failed_runs: qaRuns.filter((r) => r.outcome === "failed").length,
      inconclusive_runs: qaRuns.filter((r) => r.outcome === "inconclusive").length,
    },
    data_gaps: dataGaps,
    google_outcome: clockDto.google_clock,
  };

  const sourceRefs = {
    feedback_ids: feedbacks.map((f) => f.id),
    qa_run_ids: qaRuns.map((r) => r.id),
    service_window_id: clockDto.service_clock.service_window_id,
    as_of: asOf,
  };

  const markdown = [
    `# Evidence Report v${nextVersion} — ${camp.app_name} (${camp.app_package})`,
    `As of (UTC): ${asOf}`,
    `Notice: Developer must verify truthfulness before submitting to Google Play. Google determines production access independently.`,
    ``,
    `## 1. Human Recruitment & Opt-In Coverage`,
    `Target: ${humanSummary.target_count} | Assigned: ${humanSummary.assigned_count ?? "Unknown"} | Reported opt-in: ${humanSummary.reported_opt_in_count ?? "Unknown"} | Verified source: ${humanSummary.verified_source_count ?? "Not measured"} | Coverage: ${humanSummary.coverage}`,
    ``,
    `## 2. Human Feedback & Developer Fixes`,
    feedbacks.length > 0
      ? feedbacks
          .map(
            (f) =>
              `- [${f.pseudonym_alias}] (release: ${f.reported_version_name || "unlinked"}) ${f.content} — status: ${f.issue_status}${f.fixed_version_name ? ` (fix release: ${f.fixed_version_name})` : ""}`
          )
          .join("\n")
      : "No verified data available.",
    ``,
    `## 3. Optional Automated QA (Separate from Human Closed Testing)`,
    qaRuns.length > 0
      ? `${qaRuns.length} verified automated QA run(s) (${structuredSections.automated_qa_results.passed_runs} passed, ${structuredSections.automated_qa_results.failed_runs} failed, ${structuredSections.automated_qa_results.inconclusive_runs} inconclusive).`
      : "Not measured.",
    ``,
    `## 4. Data Gaps & Google Outcome`,
    `Data gaps: ${dataGaps.length > 0 ? dataGaps.join(", ") : "None"}`,
    `Google outcome: ${clockDto.google_clock.state} (source: ${clockDto.google_clock.source || "none"})`,
  ].join("\n");

  const repId = randomId("repv_", 10);
  await env.DB.prepare(
    `INSERT INTO report_versions (
       id, campaign_id, version, as_of, source_refs_json,
       structured_sections_json, markdown, generated_by, generated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      repId,
      camp.id,
      nextVersion,
      asOf,
      JSON.stringify(sourceRefs),
      JSON.stringify(structuredSections),
      markdown,
      actor.id,
      asOf
    )
    .run();

  return {
    ok: true,
    status: 201,
    report: {
      id: repId,
      campaign_id: camp.id,
      version: nextVersion,
      as_of: asOf,
      source_refs: sourceRefs,
      sections: structuredSections,
      markdown,
      generated_by: actor.id,
      generated_at: asOf,
    },
  };
}
