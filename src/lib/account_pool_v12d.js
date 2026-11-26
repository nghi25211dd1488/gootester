/**
 * src/lib/account_pool_v12d.js — GOOtester V12-D Test Account Rotation Pool, AES-256-GCM Vault
 * & Flexible 1 / 3 / 5 / 20 Rotation Profiles (Owner Decision #2)
 * ---------------------------------------------------------------------------------------------
 * - Encrypts/decrypts app-scoped test credentials using WebCrypto AES-256-GCM derived from
 *   `env.QA_VAULT_MASTER_KEY || env.WORKER_HMAC_SECRET`. Zero plaintext secrets stored in D1.
 * - Enforces opaque_id invariant (zero `@` emails or secret tokens in opaque identifiers).
 * - Implements plan-tier rotation profiles (`1 / 3 / 5 / 20`):
 *     * basic: default 1, allowed [1, 3]
 *     * standard: default 3 (for L1_standard patrol), allowed [1, 3, 5]
 *     * premium: default 5 / 20, allowed [1, 3, 5, 20]
 *     * admin override: allowed [1, 3, 5, 20]
 * - Implements LRU + Cooldown atomic lease allocation (`last_used_at ASC NULLS FIRST,
 *   successful_runs DESC, opaque_id ASC`), cooldown release transitions, and
 *   Auto-Quarantine + Standby Account Failover on `ACCOUNT_LOCKED`, `CREDENTIALS_EXPIRED`,
 *   `RATE_LIMITED`, or `security_challenge_blocked`.
 * - Preserves C-025: ZERO writes to human tester tables or `campaigns.testers_opted_in`.
 */

import { randomId } from "./evidence_qa.js";
import { containsDisallowedPii, isValidOpaqueId, redactV12cText } from "./hardware_v12c.js";

export const V12D_VALID_ROTATION_COUNTS = Object.freeze([1, 3, 5, 20]);

export const V12D_QUEUE_LANES = Object.freeze(["L0_express", "L1_standard", "L2_deep"]);
export const V12D_LIFECYCLE_POLICIES = Object.freeze([
  "patrol_hot_cache",
  "one_off_uninstall",
  "resident_no_install",
]);
export const V12D_LOGIN_RECIPE_MODES = Object.freeze([
  "intent_qa_fixture",
  "deeplink_token_auth",
  "ui_credential_form",
  "anonymous_guest_flow",
]);
export const V12D_ACCOUNT_TIERS = Object.freeze(["app_scoped_credential", "device_qa_fixture"]);
export const V12D_QUARANTINE_REASONS = new Set([
  "ACCOUNT_LOCKED",
  "CREDENTIALS_EXPIRED",
  "RATE_LIMITED",
  "security_challenge_blocked",
]);

export const V12D_PLAN_ROTATION_PROFILES = Object.freeze({
  basic: Object.freeze({
    plan_tier: "basic",
    default_count: 1,
    l1_default_count: 1,
    allowed_counts: Object.freeze([1, 3]),
  }),
  standard: Object.freeze({
    plan_tier: "standard",
    default_count: 3,
    l1_default_count: 3,
    allowed_counts: Object.freeze([1, 3, 5]),
  }),
  premium: Object.freeze({
    plan_tier: "premium",
    default_count: 5,
    l1_default_count: 3,
    deep_count: 20,
    allowed_counts: Object.freeze([1, 3, 5, 20]),
  }),
  admin: Object.freeze({
    plan_tier: "admin",
    default_count: 3,
    l1_default_count: 3,
    deep_count: 20,
    allowed_counts: Object.freeze([1, 3, 5, 20]),
  }),
});

export const DEFAULT_ACCOUNT_LEASE_TTL_SEC = 180;
export const DEFAULT_ACCOUNT_COOLDOWN_SEC = 30;
export const RATE_LIMIT_QUARANTINE_COOLDOWN_SEC = 6 * 3600; // 6 hours

const te = new TextEncoder();
const td = new TextDecoder();

function bytesToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const binary = atob(String(b64 || "").trim());
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

/**
 * Resolve & validate flexible rotation profile (`1 / 3 / 5 / 20`) by campaign `plan_tier` + optional admin override.
 */
export function resolveRotationProfile({
  planTier = "standard",
  requestedRotationCount = null,
  queueLane = null,
  isAdmin = false,
} = {}) {
  const normalizedTier = String(planTier || "standard").trim().toLowerCase();
  const tierConfig = V12D_PLAN_ROTATION_PROFILES[normalizedTier] || V12D_PLAN_ROTATION_PROFILES.standard;
  const allowedCounts = isAdmin ? V12D_VALID_ROTATION_COUNTS : tierConfig.allowed_counts;

  const lane =
    typeof queueLane === "string" && V12D_QUEUE_LANES.includes(queueLane.trim())
      ? queueLane.trim()
      : null;

  let rotationCount;
  if (requestedRotationCount !== null && requestedRotationCount !== undefined && String(requestedRotationCount).trim() !== "") {
    const parsed = Number(requestedRotationCount);
    if (!Number.isInteger(parsed) || !V12D_VALID_ROTATION_COUNTS.includes(parsed)) {
      return {
        ok: false,
        status: 422,
        code: "INVALID_ROTATION_COUNT",
        error: `rotation_count must be one of ${V12D_VALID_ROTATION_COUNTS.join(", ")}.`,
      };
    }
    if (!allowedCounts.includes(parsed)) {
      return {
        ok: false,
        status: 403,
        code: "ROTATION_COUNT_EXCEEDS_PLAN_TIER",
        error: `Plan tier '${tierConfig.plan_tier}' permits rotation_count in [${allowedCounts.join(", ")}] (requested ${parsed}).`,
        allowed_counts: [...allowedCounts],
      };
    }
    rotationCount = parsed;
  } else if (lane === "L0_express") {
    rotationCount = 1;
  } else if (lane === "L2_deep") {
    if (!allowedCounts.includes(20)) {
      return {
        ok: false,
        status: 403,
        code: "L2_DEEP_REQUIRES_PREMIUM_OR_ADMIN",
        error: `Lane 'L2_deep' (20-account rotation) requires 'premium' tier or admin override (plan tier '${tierConfig.plan_tier}' allows [${allowedCounts.join(", ")}]).`,
        allowed_counts: [...allowedCounts],
      };
    }
    rotationCount = 20;
  } else if (lane === "L1_standard") {
    rotationCount = allowedCounts.includes(3) ? 3 : 1;
  } else {
    rotationCount = tierConfig.default_count;
  }

  const effectiveLane =
    lane ||
    (rotationCount === 1
      ? "L0_express"
      : rotationCount === 20
        ? "L2_deep"
        : "L1_standard");

  return {
    ok: true,
    status: 200,
    plan_tier: tierConfig.plan_tier,
    admin_override: Boolean(isAdmin),
    rotation_count: rotationCount,
    queue_lane: effectiveLane,
    allowed_counts: [...allowedCounts],
  };
}

/**
 * Derive a 256-bit AES-GCM CryptoKey from `env.QA_VAULT_MASTER_KEY || env.WORKER_HMAC_SECRET`.
 * Fail-closed if no master key (>= 16 chars) is configured.
 */
async function deriveVaultAesKey(env, keyVersion = 1) {
  const rawMaster = String(env?.QA_VAULT_MASTER_KEY || env?.WORKER_HMAC_SECRET || "").trim();
  if (rawMaster.length < 16) {
    throw new Error("VAULT_MASTER_KEY_UNCONFIGURED: QA_VAULT_MASTER_KEY (or WORKER_HMAC_SECRET >= 16 chars) is required.");
  }
  const digest = await crypto.subtle.digest(
    "SHA-256",
    te.encode(`gootester:v12d:credential_vault:v${Number(keyVersion) || 1}:${rawMaster}`)
  );
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

/**
 * Encrypt app-scoped test credentials with AES-256-GCM (12-byte random IV + optional AAD).
 * Returns `{ ciphertext_b64, iv_b64, key_version }` — ZERO plaintext returned or stored.
 */
export async function encryptCredentialPayload(env, credentialObj, { keyVersion = 1, aad = "" } = {}) {
  if (!credentialObj || typeof credentialObj !== "object" || Array.isArray(credentialObj)) {
    throw new Error("INVALID_CREDENTIAL_PAYLOAD: credentialObj must be a plain JSON object.");
  }
  const key = await deriveVaultAesKey(env, keyVersion);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = te.encode(JSON.stringify(credentialObj));
  const algo = aad
    ? { name: "AES-GCM", iv, additionalData: te.encode(String(aad)), tagLength: 128 }
    : { name: "AES-GCM", iv, tagLength: 128 };
  const cipherBuf = await crypto.subtle.encrypt(algo, key, plaintext);
  return {
    ciphertext_b64: bytesToBase64(new Uint8Array(cipherBuf)),
    iv_b64: bytesToBase64(iv),
    key_version: Number(keyVersion) || 1,
  };
}

/**
 * Decrypt AES-256-GCM credential payload fail-closed (verifies GCM authentication tag).
 */
export async function decryptCredentialPayload(env, { ciphertext_b64, iv_b64, key_version = 1 }, { aad = "" } = {}) {
  if (!ciphertext_b64 || !iv_b64) {
    throw new Error("MISSING_ENCRYPTED_CREDENTIAL_FIELDS");
  }
  const key = await deriveVaultAesKey(env, key_version);
  const iv = base64ToBytes(iv_b64);
  const cipherBytes = base64ToBytes(ciphertext_b64);
  const algo = aad
    ? { name: "AES-GCM", iv, additionalData: te.encode(String(aad)), tagLength: 128 }
    : { name: "AES-GCM", iv, tagLength: 128 };
  const plainBuf = await crypto.subtle.decrypt(algo, key, cipherBytes);
  return JSON.parse(td.decode(plainBuf));
}

function buildVaultAad(campaignId, opaqueId) {
  return `camp:${campaignId}|acct:${opaqueId}`;
}

function normalizeDeeplinkAlias(creds) {
  if (!creds || typeof creds !== "object" || Array.isArray(creds)) return creds;
  const out = { ...creds };
  const rawUri = typeof out.deeplink_uri === "string" && out.deeplink_uri.trim() ? out.deeplink_uri.trim() : "";
  const rawUrl = typeof out.deeplink_url === "string" && out.deeplink_url.trim() ? out.deeplink_url.trim() : "";
  const resolved = rawUri || rawUrl;
  if (resolved) {
    out.deeplink_uri = resolved;
    out.deeplink_url = resolved;
  }
  return out;
}

export function formatPublicPoolAccount(row) {
  if (!row) return null;
  return {
    id: row.id,
    campaign_id: row.campaign_id,
    opaque_id: row.opaque_id,
    display_label: row.display_label,
    account_tier: row.account_tier,
    login_recipe_mode: row.login_recipe_mode,
    key_version: Number(row.key_version || 1),
    has_encrypted_credentials: Boolean(row.ciphertext_b64 && row.iv_b64),
    status: row.status,
    quarantine_reason: row.quarantine_reason || null,
    cooldown_until: row.cooldown_until || null,
    last_used_at: row.last_used_at || null,
    consecutive_failures: Number(row.consecutive_failures || 0),
    successful_runs: Number(row.successful_runs || 0),
    failed_runs: Number(row.failed_runs || 0),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/**
 * Provision (or rotate credentials for) an app-scoped test account in `qa_account_pool`.
 * - Enforces strict zero `@` emails in `opaque_id` & `display_label`.
 * - Encrypts `credentials` with AES-256-GCM before persisting to D1.
 */
export async function provisionPoolAccount(env, actorUser, input = {}, ctx = {}) {
  if (!actorUser || !actorUser.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }

  const campaignId = typeof input.campaign_id === "string" ? input.campaign_id.trim() : "";
  if (!campaignId) {
    return { ok: false, status: 400, code: "CAMPAIGN_ID_REQUIRED", error: "campaign_id is required." };
  }

  const camp = await env.DB.prepare("SELECT id, user_id, app_package, plan_tier FROM campaigns WHERE id = ? LIMIT 1")
    .bind(campaignId)
    .first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }
  if (actorUser.role !== "admin" && camp.user_id !== actorUser.id) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "You do not own this campaign." };
  }

  const opaqueId = typeof input.opaque_id === "string" ? input.opaque_id.trim() : "";
  if (!isValidOpaqueId(opaqueId)) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_OPAQUE_ID",
      error: "opaque_id must be 2..64 alphanumeric/._- characters and MUST NOT contain '@' email addresses.",
    };
  }

  const displayLabel =
    typeof input.display_label === "string" && input.display_label.trim()
      ? input.display_label.trim().slice(0, 64)
      : opaqueId;
  if (containsDisallowedPii(displayLabel)) {
    return {
      ok: false,
      status: 422,
      code: "PII_DISALLOWED_IN_LABEL",
      error: "display_label must not contain email addresses or secret tokens.",
    };
  }

  const accountTier =
    typeof input.account_tier === "string" && V12D_ACCOUNT_TIERS.includes(input.account_tier.trim())
      ? input.account_tier.trim()
      : "app_scoped_credential";

  const loginRecipeMode =
    typeof input.login_recipe_mode === "string" && V12D_LOGIN_RECIPE_MODES.includes(input.login_recipe_mode.trim())
      ? input.login_recipe_mode.trim()
      : accountTier === "device_qa_fixture"
        ? "intent_qa_fixture"
        : "ui_credential_form";

  let ciphertextB64 = null;
  let ivB64 = null;
  let keyVersion = 1;
  if (input.credentials !== undefined && input.credentials !== null) {
    if (typeof input.credentials !== "object" || Array.isArray(input.credentials)) {
      return { ok: false, status: 422, code: "INVALID_CREDENTIALS_OBJECT", error: "credentials must be a JSON object." };
    }
    try {
      const normalizedCreds = normalizeDeeplinkAlias(input.credentials);
      const enc = await encryptCredentialPayload(env, normalizedCreds, {
        keyVersion: Number(input.key_version) || 1,
        aad: buildVaultAad(camp.id, opaqueId),
      });
      ciphertextB64 = enc.ciphertext_b64;
      ivB64 = enc.iv_b64;
      keyVersion = enc.key_version;
    } catch (err) {
      return {
        ok: false,
        status: 500,
        code: "VAULT_ENCRYPTION_ERROR",
        error: redactV12cText(err?.message || "Failed to encrypt test credentials.", 200),
      };
    }
  }

  const nowIso = new Date(typeof ctx.nowMs === "number" ? ctx.nowMs : Date.now()).toISOString();
  const existing = await env.DB.prepare(
    "SELECT id FROM qa_account_pool WHERE campaign_id = ? AND opaque_id = ? LIMIT 1"
  )
    .bind(camp.id, opaqueId)
    .first();

  let accountId;
  if (existing) {
    accountId = existing.id;
    await env.DB.prepare(
      `UPDATE qa_account_pool
       SET display_label = ?,
           account_tier = ?,
           login_recipe_mode = ?,
           ciphertext_b64 = COALESCE(?, ciphertext_b64),
           iv_b64 = COALESCE(?, iv_b64),
           key_version = ?,
           status = 'available',
           quarantine_reason = NULL,
           cooldown_until = NULL,
           consecutive_failures = 0,
           updated_at = ?
       WHERE id = ?`
    )
      .bind(
        displayLabel,
        accountTier,
        loginRecipeMode,
        ciphertextB64,
        ivB64,
        keyVersion,
        nowIso,
        accountId
      )
      .run();
  } else {
    accountId = randomId("qap_", 10);
    await env.DB.prepare(
      `INSERT INTO qa_account_pool (
         id, campaign_id, opaque_id, display_label, account_tier, login_recipe_mode,
         ciphertext_b64, iv_b64, key_version, status, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'available', ?, ?)`
    )
      .bind(
        accountId,
        camp.id,
        opaqueId,
        displayLabel,
        accountTier,
        loginRecipeMode,
        ciphertextB64,
        ivB64,
        keyVersion,
        nowIso,
        nowIso
      )
      .run();
  }

  const saved = await env.DB.prepare("SELECT * FROM qa_account_pool WHERE id = ? LIMIT 1")
    .bind(accountId)
    .first();

  return {
    ok: true,
    status: existing ? 200 : 201,
    rotated: Boolean(existing),
    account: formatPublicPoolAccount(saved),
  };
}

/**
 * List sanitized test accounts in `qa_account_pool` (NEVER exposes ciphertext or plaintext secrets).
 */
export async function listPoolAccounts(env, actorUser, { campaignId = null, status = null } = {}) {
  if (!actorUser || !actorUser.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  const where = [];
  const binds = [];

  if (campaignId) {
    const camp = await env.DB.prepare("SELECT id, user_id FROM campaigns WHERE id = ? LIMIT 1")
      .bind(campaignId)
      .first();
    if (!camp) {
      return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
    }
    if (actorUser.role !== "admin" && camp.user_id !== actorUser.id) {
      return { ok: false, status: 403, code: "FORBIDDEN", error: "You do not own this campaign." };
    }
    where.push("campaign_id = ?");
    binds.push(campaignId);
  } else if (actorUser.role !== "admin") {
    where.push("campaign_id IN (SELECT id FROM campaigns WHERE user_id = ?)");
    binds.push(actorUser.id);
  }

  if (status) {
    where.push("status = ?");
    binds.push(String(status).trim());
  }

  const clause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const rows = await env.DB.prepare(
    `SELECT * FROM qa_account_pool ${clause} ORDER BY campaign_id ASC, opaque_id ASC`
  )
    .bind(...binds)
    .all();

  return {
    ok: true,
    status: 200,
    accounts: (rows.results || []).map(formatPublicPoolAccount),
  };
}

/**
 * Release expired leases and expired cooldown windows so accounts return cleanly to `available`.
 * Accepts either a numeric epoch millisecond timestamp or an ISO-8601 UTC string.
 */
export async function sweepExpiredAccountLeasesAndCooldowns(env, nowMsOrIso = Date.now()) {
  const parsedMs =
    typeof nowMsOrIso === "string"
      ? Date.parse(nowMsOrIso)
      : Number(nowMsOrIso);
  const effectiveNowMs = Number.isFinite(parsedMs) ? parsedMs : Date.now();
  const nowIso = new Date(effectiveNowMs).toISOString();
  const expiredRes = await env.DB.prepare(
    `SELECT id, account_id FROM qa_account_leases
     WHERE status IN ('leased', 'active_verified') AND julianday(expires_at) <= julianday(?)`
  )
    .bind(nowIso)
    .all();

  const expiredLeases = expiredRes.results || [];
  const stmts = [];
  for (const row of expiredLeases) {
    stmts.push(
      env.DB.prepare(
        `UPDATE qa_account_leases
         SET status = 'expired', released_at = ?, release_reason = 'lease_ttl_expired'
         WHERE id = ? AND status IN ('leased', 'active_verified')`
      ).bind(nowIso, row.id)
    );
    stmts.push(
      env.DB.prepare(
        `UPDATE qa_account_pool
         SET status = 'available', updated_at = ?
         WHERE id = ? AND status = 'leased'`
      ).bind(nowIso, row.account_id)
    );
  }

  stmts.push(
    env.DB.prepare(
      `UPDATE qa_account_pool
       SET status = 'available', cooldown_until = NULL, updated_at = ?
       WHERE status = 'cooldown' AND cooldown_until IS NOT NULL AND julianday(cooldown_until) <= julianday(?)`
    ).bind(nowIso, nowIso)
  );
  stmts.push(
    env.DB.prepare(
      `UPDATE qa_account_pool
       SET status = 'available', quarantine_reason = NULL, cooldown_until = NULL, consecutive_failures = 0, updated_at = ?
       WHERE status = 'quarantined' AND quarantine_reason = 'RATE_LIMITED'
         AND cooldown_until IS NOT NULL AND julianday(cooldown_until) <= julianday(?)`
    ).bind(nowIso, nowIso)
  );

  if (stmts.length > 0) {
    await env.DB.batch(stmts);
  }
  return { expired_leases_released: expiredLeases.length, swept_at: nowIso };
}

/**
 * Monotonically extend active account leases for a job when its worker lease is renewed.
 * Never shrinks `expires_at`.
 */
export async function extendAccountLeasesForJob(env, jobId, newExpiresAtIso) {
  const cleanJobId = typeof jobId === "string" ? jobId.trim() : "";
  const cleanExp = typeof newExpiresAtIso === "string" ? newExpiresAtIso.trim() : "";
  if (!cleanJobId || !cleanExp) {
    return { ok: false, extended_count: 0 };
  }
  const res = await env.DB.prepare(
    `UPDATE qa_account_leases
     SET expires_at = ?
     WHERE job_id = ?
       AND status IN ('leased', 'active_verified')
       AND julianday(expires_at) < julianday(?)`
  )
    .bind(cleanExp, cleanJobId, cleanExp)
    .run();
  return {
    ok: true,
    job_id: cleanJobId,
    expires_at: cleanExp,
    extended_count: Number(res?.meta?.changes ?? res?.changes ?? 0),
  };
}

/**
 * Release all active account leases for a job (on yield, cancel, pause, kill-switch, or watchdog reclaim)
 * and return leased `qa_account_pool` rows to `available`.
 */
export async function releaseAccountLeasesForJob(env, jobId, reason = "job_released", options = {}) {
  const cleanJobId = typeof jobId === "string" ? jobId.trim() : "";
  if (!cleanJobId) {
    return { ok: false, released_count: 0 };
  }
  const parsedMs =
    typeof options.nowIso === "string"
      ? Date.parse(options.nowIso)
      : typeof options.nowMs === "number"
        ? options.nowMs
        : Date.now();
  const nowIso = new Date(Number.isFinite(parsedMs) ? parsedMs : Date.now()).toISOString();
  const cleanReason = redactV12cText(String(reason || "job_released"), 120) || "job_released";

  const activeRes = await env.DB.prepare(
    `SELECT id, account_id
     FROM qa_account_leases
     WHERE job_id = ? AND status IN ('leased', 'active_verified')`
  )
    .bind(cleanJobId)
    .all();

  const activeLeases = activeRes.results || [];
  if (activeLeases.length === 0) {
    return { ok: true, job_id: cleanJobId, released_count: 0, reason: cleanReason, released_at: nowIso };
  }

  const stmts = [];
  for (const row of activeLeases) {
    stmts.push(
      env.DB.prepare(
        `UPDATE qa_account_leases
         SET status = 'released', released_at = ?, release_reason = ?
         WHERE id = ? AND status IN ('leased', 'active_verified')`
      ).bind(nowIso, cleanReason, row.id)
    );
    stmts.push(
      env.DB.prepare(
        `UPDATE qa_account_pool
         SET status = 'available', updated_at = ?
         WHERE id = ? AND status = 'leased'`
      ).bind(nowIso, row.account_id)
    );
  }
  await env.DB.batch(stmts);

  return {
    ok: true,
    job_id: cleanJobId,
    released_count: activeLeases.length,
    reason: cleanReason,
    released_at: nowIso,
  };
}

/**
 * Atomic LRU + Cooldown Account Lease Allocator:
 * Selects `rotationCount` primary accounts + up to `standbyCount` standby failover accounts ordered by:
 *   `last_used_at ASC NULLS FIRST, successful_runs DESC, opaque_id ASC`.
 */
export async function allocateAccountLeasesForJob(
  env,
  {
    campaignId,
    jobId,
    deviceId,
    fencingToken = 1,
    rotationCount = 3,
    standbyCount = 2,
    leaseTtlSec = DEFAULT_ACCOUNT_LEASE_TTL_SEC,
    includeDecryptedForWorker = false,
    nowMs = Date.now(),
  }
) {
  await sweepExpiredAccountLeasesAndCooldowns(env, nowMs);

  const nowIso = new Date(nowMs).toISOString();
  const expiresAtIso = new Date(nowMs + Math.max(30, Number(leaseTtlSec) || DEFAULT_ACCOUNT_LEASE_TTL_SEC) * 1000).toISOString();
  const wantPrimary = Math.max(1, Math.min(20, Number(rotationCount) || 3));
  const wantStandby = Math.max(0, Math.min(5, Number(standbyCount) || 0));
  const totalLimit = wantPrimary + wantStandby;

  // SQLite-universal NULLS FIRST ordering: `(last_used_at IS NOT NULL) ASC, last_used_at ASC`
  const candidateLimit = Math.min(50, totalLimit + 10);
  const eligibleRes = await env.DB.prepare(
    `SELECT * FROM qa_account_pool
     WHERE campaign_id = ?
       AND status = 'available'
       AND (cooldown_until IS NULL OR julianday(cooldown_until) <= julianday(?))
       AND consecutive_failures < 3
     ORDER BY (last_used_at IS NOT NULL) ASC, last_used_at ASC, successful_runs DESC, opaque_id ASC
     LIMIT ?`
  )
    .bind(campaignId, nowIso, candidateLimit)
    .all();

  const eligible = eligibleRes.results || [];
  if (eligible.length === 0) {
    return {
      ok: false,
      status: 409,
      code: "NO_AVAILABLE_POOL_ACCOUNTS",
      error: "No eligible non-quarantined accounts available in qa_account_pool for this campaign.",
      primary_accounts: [],
      standby_accounts: [],
    };
  }

  // Strictly atomic conditional claim: UPDATE qa_account_pool WHERE status = 'available' FIRST,
  // verify changes === 1, and ONLY THEN insert the qa_account_leases row!
  const leasePlan = [];
  let claimedPrimary = 0;
  let claimedStandby = 0;

  for (const acct of eligible) {
    if (claimedPrimary >= wantPrimary && claimedStandby >= wantStandby) break;
    const upd = await env.DB.prepare(
      `UPDATE qa_account_pool
       SET status = 'leased',
           last_used_at = ?,
           updated_at = ?
       WHERE id = ?
         AND status = 'available'
         AND (cooldown_until IS NULL OR julianday(cooldown_until) <= julianday(?))
         AND consecutive_failures < 3`
    )
      .bind(nowIso, nowIso, acct.id, nowIso)
      .run();

    if (Number(upd?.meta?.changes ?? upd?.changes ?? 0) !== 1) {
      continue;
    }

    const role = claimedPrimary < wantPrimary ? "primary" : "standby";
    const leaseId = randomId("qal_", 10);
    try {
      await env.DB.prepare(
        `INSERT INTO qa_account_leases (
           id, account_id, campaign_id, job_id, device_id, fencing_token,
           lease_role, status, leased_at, expires_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 'leased', ?, ?)`
      )
        .bind(
          leaseId,
          acct.id,
          campaignId,
          jobId,
          deviceId,
          Number(fencingToken) || 0,
          role,
          nowIso,
          expiresAtIso
        )
        .run();
    } catch {
      // Roll back claimed account cleanly if lease insertion fails
      await env.DB.prepare(
        `UPDATE qa_account_pool SET status = 'available', updated_at = ? WHERE id = ? AND status = 'leased'`
      )
        .bind(nowIso, acct.id)
        .run()
        .catch(() => {});
      continue;
    }

    if (role === "primary") claimedPrimary += 1;
    else claimedStandby += 1;
    leasePlan.push({ leaseId, role, acct });
  }

  if (leasePlan.length === 0) {
    return {
      ok: false,
      status: 409,
      code: "NO_AVAILABLE_POOL_ACCOUNTS",
      error: "No eligible non-quarantined accounts available in qa_account_pool for this campaign.",
      primary_accounts: [],
      standby_accounts: [],
    };
  }

  const serializeLease = async ({ leaseId, role, acct }) => {
    const item = {
      lease_id: leaseId,
      account_id: acct.id,
      opaque_id: acct.opaque_id,
      display_label: acct.display_label,
      account_tier: acct.account_tier,
      login_recipe_mode: acct.login_recipe_mode,
      lease_role: role,
      expires_at: expiresAtIso,
    };
    if (includeDecryptedForWorker && acct.ciphertext_b64 && acct.iv_b64) {
      const decrypted = await decryptCredentialPayload(
        env,
        {
          ciphertext_b64: acct.ciphertext_b64,
          iv_b64: acct.iv_b64,
          key_version: acct.key_version,
        },
        { aad: buildVaultAad(campaignId, acct.opaque_id) }
      );
      item.credentials = normalizeDeeplinkAlias(decrypted);
    }
    return item;
  };

  const primaryAccounts = [];
  const standbyAccounts = [];
  for (const entry of leasePlan) {
    const out = await serializeLease(entry);
    if (entry.role === "primary") primaryAccounts.push(out);
    else standbyAccounts.push(out);
  }

  return {
    ok: true,
    status: 200,
    requested_primary_count: wantPrimary,
    allocated_primary_count: primaryAccounts.length,
    allocated_standby_count: standbyAccounts.length,
    shortfall_count: Math.max(0, wantPrimary - primaryAccounts.length),
    primary_accounts: primaryAccounts,
    standby_accounts: standbyAccounts,
    expires_at: expiresAtIso,
  };
}

export const leaseAccountsForJob = allocateAccountLeasesForJob;

/**
 * Release an account lease on completion and transition account into anti-rate-limit cooldown.
 */
export async function releaseAccountLease(
  env,
  {
    jobId,
    opaqueId,
    fencingToken = null,
    outcome = "completed",
    cooldownSec = DEFAULT_ACCOUNT_COOLDOWN_SEC,
    releaseReason = "completed",
    nowMs = Date.now(),
  }
) {
  const nowIso = new Date(nowMs).toISOString();
  const cooldownUntilIso = new Date(nowMs + Math.max(0, Number(cooldownSec) || 0) * 1000).toISOString();

  const leaseRow = await env.DB.prepare(
    `SELECT l.id AS lease_id, l.account_id, p.opaque_id
     FROM qa_account_leases l
     JOIN qa_account_pool p ON p.id = l.account_id
     WHERE l.job_id = ? AND p.opaque_id = ?
       AND (? IS NULL OR l.fencing_token = ?)
       AND l.status IN ('leased', 'active_verified')
     ORDER BY l.leased_at DESC
     LIMIT 1`
  )
    .bind(jobId, opaqueId, fencingToken, fencingToken)
    .first();

  if (!leaseRow) {
    return { ok: false, status: 404, code: "ACCOUNT_LEASE_NOT_FOUND", error: "Active account lease not found." };
  }

  const nextStatus = Number(cooldownSec) > 0 ? "cooldown" : "available";
  const nextCooldown = Number(cooldownSec) > 0 ? cooldownUntilIso : null;
  const isSuccess = outcome === "completed" || outcome === "passed";

  await env.DB.batch([
    env.DB.prepare(
      `UPDATE qa_account_leases
       SET status = 'released', released_at = ?, release_reason = ?
       WHERE id = ?`
    ).bind(nowIso, redactV12cText(releaseReason, 120), leaseRow.lease_id),
    env.DB.prepare(
      `UPDATE qa_account_pool
       SET status = ?,
           cooldown_until = ?,
           successful_runs = successful_runs + ?,
           consecutive_failures = CASE WHEN ? = 1 THEN 0 ELSE consecutive_failures END,
           updated_at = ?
       WHERE id = ?`
    ).bind(nextStatus, nextCooldown, isSuccess ? 1 : 0, isSuccess ? 1 : 0, nowIso, leaseRow.account_id),
  ]);

  return {
    ok: true,
    status: 200,
    opaque_id: opaqueId,
    account_status: nextStatus,
    cooldown_until: nextCooldown,
  };
}

/**
 * Auto-Quarantine & Standby Account Failover:
 * Immediately quarantines an account that hits `ACCOUNT_LOCKED`, `CREDENTIALS_EXPIRED`,
 * `RATE_LIMITED`, or `security_challenge_blocked` and promotes an unused standby account
 * (or leases a fresh available spare from `qa_account_pool`) within the same job attempt.
 */
export async function quarantineAccountAndFailover(
  env,
  {
    jobId,
    opaqueId,
    reasonCode,
    deviceId = null,
    fencingToken = null,
    includeDecryptedForWorker = false,
    promoteStandby = true,
    nowMs = Date.now(),
  }
) {
  const normalizedReason = V12D_QUARANTINE_REASONS.has(reasonCode)
    ? reasonCode
    : "ACCOUNT_LOCKED";
  const nowIso = new Date(nowMs).toISOString();
  const quarantineCooldownUntil =
    normalizedReason === "RATE_LIMITED"
      ? new Date(nowMs + RATE_LIMIT_QUARANTINE_COOLDOWN_SEC * 1000).toISOString()
      : null;

  const leaseRow = await env.DB.prepare(
    `SELECT l.id AS lease_id, l.account_id, l.campaign_id, l.device_id, l.fencing_token, p.opaque_id
     FROM qa_account_leases l
     JOIN qa_account_pool p ON p.id = l.account_id
     WHERE l.job_id = ? AND p.opaque_id = ?
       AND (? IS NULL OR l.fencing_token = ?)
     ORDER BY l.leased_at DESC
     LIMIT 1`
  )
    .bind(jobId, opaqueId, fencingToken, fencingToken)
    .first();

  if (!leaseRow) {
    return { ok: false, status: 404, code: "ACCOUNT_LEASE_NOT_FOUND", error: "Account lease not found for quarantine." };
  }

  const effDeviceId = deviceId || leaseRow.device_id;
  const effFence = fencingToken !== null && fencingToken !== undefined ? Number(fencingToken) : Number(leaseRow.fencing_token || 0);

  // 1. Quarantine failing account atomically
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE qa_account_leases
       SET status = 'quarantined', released_at = ?, release_reason = ?
       WHERE id = ?`
    ).bind(nowIso, normalizedReason, leaseRow.lease_id),
    env.DB.prepare(
      `UPDATE qa_account_pool
       SET status = 'quarantined',
           quarantine_reason = ?,
           cooldown_until = ?,
           consecutive_failures = consecutive_failures + 1,
           failed_runs = failed_runs + 1,
           updated_at = ?
       WHERE id = ?`
    ).bind(normalizedReason, quarantineCooldownUntil, nowIso, leaseRow.account_id),
  ]);

  // 2. Promote an already-reserved standby lease for this (job_id, fencing_token) first (unless disabled on completion teardown)
  let promotedRow = null;
  let failoverSource = null;

  if (promoteStandby) {
    promotedRow = await env.DB.prepare(
      `SELECT l.id AS lease_id, l.expires_at, p.*
       FROM qa_account_leases l
       JOIN qa_account_pool p ON p.id = l.account_id
       WHERE l.job_id = ?
         AND l.fencing_token = ?
         AND l.lease_role = 'standby'
         AND l.status = 'leased'
       ORDER BY l.leased_at ASC
       LIMIT 1`
    )
      .bind(jobId, effFence)
      .first();

    if (promotedRow) {
      const promRes = await env.DB.prepare(
        `UPDATE qa_account_leases SET lease_role = 'primary'
         WHERE id = ? AND lease_role = 'standby' AND status = 'leased'`
      )
        .bind(promotedRow.lease_id)
        .run();
      if (Number(promRes?.meta?.changes ?? promRes?.changes ?? 0) === 1) {
        failoverSource = "reserved_standby_lease";
      } else {
        promotedRow = null;
      }
    }
    if (!promotedRow) {
      // Fallback: atomically claim a fresh spare account directly from campaign pool
      const sparesRes = await env.DB.prepare(
        `SELECT * FROM qa_account_pool
         WHERE campaign_id = ?
           AND status = 'available'
           AND (cooldown_until IS NULL OR julianday(cooldown_until) <= julianday(?))
           AND consecutive_failures < 3
           AND id != ?
         ORDER BY (last_used_at IS NOT NULL) ASC, last_used_at ASC, successful_runs DESC, opaque_id ASC
         LIMIT 5`
      )
        .bind(leaseRow.campaign_id, nowIso, leaseRow.account_id)
        .all();

      for (const spare of sparesRes.results || []) {
        const upd = await env.DB.prepare(
          `UPDATE qa_account_pool
           SET status = 'leased', last_used_at = ?, updated_at = ?
           WHERE id = ?
             AND status = 'available'
             AND (cooldown_until IS NULL OR julianday(cooldown_until) <= julianday(?))
             AND consecutive_failures < 3`
        )
          .bind(nowIso, nowIso, spare.id, nowIso)
          .run();
        if (Number(upd?.meta?.changes ?? upd?.changes ?? 0) !== 1) {
          continue;
        }
        const newLeaseId = randomId("qal_", 10);
        const expiresAtIso = new Date(nowMs + DEFAULT_ACCOUNT_LEASE_TTL_SEC * 1000).toISOString();
        try {
          await env.DB.prepare(
            `INSERT INTO qa_account_leases (
               id, account_id, campaign_id, job_id, device_id, fencing_token,
               lease_role, status, leased_at, expires_at
             ) VALUES (?, ?, ?, ?, ?, ?, 'primary', 'leased', ?, ?)`
          )
            .bind(newLeaseId, spare.id, leaseRow.campaign_id, jobId, effDeviceId, effFence, nowIso, expiresAtIso)
            .run();
          promotedRow = { ...spare, lease_id: newLeaseId, expires_at: expiresAtIso };
          failoverSource = "pool_spare_allocated";
          break;
        } catch {
          await env.DB.prepare(
            `UPDATE qa_account_pool SET status = 'available', updated_at = ? WHERE id = ? AND status = 'leased'`
          )
            .bind(nowIso, spare.id)
            .run()
            .catch(() => {});
        }
      }
    }
  }

  let failoverAccount = null;
  if (promotedRow) {
    failoverAccount = {
      lease_id: promotedRow.lease_id,
      account_id: promotedRow.id,
      opaque_id: promotedRow.opaque_id,
      display_label: promotedRow.display_label,
      account_tier: promotedRow.account_tier,
      login_recipe_mode: promotedRow.login_recipe_mode,
      lease_role: "primary",
      expires_at: promotedRow.expires_at,
    };
    if (includeDecryptedForWorker && promotedRow.ciphertext_b64 && promotedRow.iv_b64) {
      const decrypted = await decryptCredentialPayload(
        env,
        {
          ciphertext_b64: promotedRow.ciphertext_b64,
          iv_b64: promotedRow.iv_b64,
          key_version: promotedRow.key_version,
        },
        { aad: buildVaultAad(leaseRow.campaign_id, promotedRow.opaque_id) }
      );
      failoverAccount.credentials = normalizeDeeplinkAlias(decrypted);
    }
  }

  return {
    ok: true,
    status: 200,
    quarantined_opaque_id: opaqueId,
    quarantine_reason: normalizedReason,
    quarantine_cooldown_until: quarantineCooldownUntil,
    failover_available: Boolean(failoverAccount),
    failover_source: failoverSource,
    failover_account: failoverAccount,
  };
}

/**
 * Aggregate account pool health metrics for Admin V12-D Overview (zero PII/secrets).
 */
export async function getAccountPoolHealthSummary(env, { campaignId = null } = {}) {
  const counts = {
    total: 0,
    available: 0,
    leased: 0,
    cooldown: 0,
    quarantined: 0,
    revoked: 0,
    active_leases: 0,
  };

  try {
    const where = campaignId ? "WHERE campaign_id = ?" : "";
    const binds = campaignId ? [campaignId] : [];
    const grouped = await env.DB.prepare(
      `SELECT status, COUNT(*) AS cnt FROM qa_account_pool ${where} GROUP BY status`
    )
      .bind(...binds)
      .all();

    for (const r of grouped.results || []) {
      const cnt = Number(r.cnt || 0);
      counts.total += cnt;
      if (Object.prototype.hasOwnProperty.call(counts, r.status)) {
        counts[r.status] = cnt;
      }
    }

    const leaseRow = await env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM qa_account_leases
       WHERE status IN ('leased', 'active_verified') ${campaignId ? "AND campaign_id = ?" : ""}`
    )
      .bind(...binds)
      .first();
    counts.active_leases = Number(leaseRow?.cnt || 0);
  } catch {
    // Graceful degradation if migration 0007 hasn't run in legacy fixture
  }

  return {
    ...counts,
    rotation_profiles: V12D_PLAN_ROTATION_PROFILES,
    valid_rotation_counts: [...V12D_VALID_ROTATION_COUNTS],
    vault_encryption: "AES-256-GCM",
    zero_plaintext_d1: true,
  };
}
