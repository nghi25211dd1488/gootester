/**
 * src/lib/agent_api_v12e.js — GOOtester V12-E Scoped Agentic API v2,
 * 1-Click OAuth-Style Device Code Pairing & Plan-Based Daily Trigger Quotas
 * ----------------------------------------------------------------------------
 * Security & Compliance Invariants:
 * - Zero plaintext `device_code` or `gt_live_*` raw keys persisted in D1:
 *   `device_code` is stored ONLY as SHA-256 hex (`device_code_hash`), and approved
 *   one-time raw keys are encrypted with WebCrypto AES-256-GCM using `device_code_hash`
 *   as AAD (split ciphertext + IV + 16-byte auth tag) and atomically wiped on consume.
 * - Zero admin privilege inheritance (`S02`): every API key actor executes strictly as
 *   a tenant-scoped customer (`role: "customer"`, `is_admin: false`).
 * - `C-025` & `INV-01`: Automated P780 QA jobs always report
 *   `counts_toward_human_testers: false` and never fabricate telemetry or human testers.
 */

import {
  base64ToBytes,
  bytesToBase64,
  randomOpaqueToken,
  redactString,
  sha256Hex
} from "./crypto_utils.js";
import {
  ALLOWED_API_KEY_SCOPES,
  createScopedApiKey,
  hasAllApiKeyScopes,
  hasApiKeyScope,
  isLocalOrTestEnv,
  requireVerifiedCustomer,
  revokeApiKeyV12,
  writeRedactedAuditLog
} from "./auth_security.js";
import {
  MAX_VERSION_CODE,
  MAX_VERSION_NAME_LEN,
  PLAN_CATALOG_V12,
  canonicalPlayOptInUrl,
  createOrUpdateCampaignDraft,
  isValidAndroidPackage,
  isValidVersionCode,
  isValidVersionName,
  parseUtcMs,
  randomId,
  runPreflightCheck
} from "./evidence_qa.js";
import {
  createV12cQaJob,
  getOwnerQaJobDetail,
  redactV12cText
} from "./hardware_v12c.js";
import {
  V12D_QUEUE_LANES,
  provisionPoolAccount,
  resolveRotationProfile
} from "./account_pool_v12d.js";
import {
  MAX_BINARY_APK_BYTES,
  R2_EVIDENCE_BUCKET_URI_PREFIX,
  createStreamingSha256,
  deleteR2ObjectQuietly,
  fetchArtifactRawForTenant,
  listCampaignArtifacts,
  resolveR2Bucket,
  sha256BytesHex,
  storeReleaseApkInR2,
  streamUploadApkToR2,
  validateApkHeadTail
} from "./r2_storage_v12d.js";
import {
  computeHumanSummaryDTO,
  computeServiceClockDTO
} from "./human_testers_v12a.js";
import { redeemPromoCode } from "./promo_codes.js";

const TE = new TextEncoder();
const TD = new TextDecoder();

export const PAIRING_TTL_SECONDS = 600;
export const PAIRING_POLL_INTERVAL_SECONDS = 5;
export const PAIRING_MAX_POLL_COUNT = 120;
export const MAX_AGENT_APK_BYTES = 16 * 1024 * 1024; // 16 MiB decoded APK over JSON base64

export const DEFAULT_AGENT_PAIRING_SCOPES = Object.freeze([
  "agent:campaign:read",
  "agent:campaign:write",
  "agent:release:write",
  "agent:qa:trigger",
  "agent:packet:export"
]);

export const AGENT_DAILY_QUOTA_BY_TIER = Object.freeze({
  basic: Object.freeze({
    plan_tier: "basic",
    daily_limit: 5,
    allowed_lanes: Object.freeze(["L0_express"])
  }),
  standard: Object.freeze({
    plan_tier: "standard",
    daily_limit: 15,
    allowed_lanes: Object.freeze(["L0_express", "L1_standard"])
  }),
  premium: Object.freeze({
    plan_tier: "premium",
    daily_limit: 40,
    allowed_lanes: Object.freeze(["L0_express", "L1_standard", "L2_deep"])
  })
});

const USER_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const HEX64_RE = /^[0-9a-f]{64}$/i;
const STACK_REF_RE = /\bat\s+[A-Za-z0-9_.$<>]+\(([A-Za-z0-9_.-]+\.(?:kt|java|dart|tsx?|jsx?):[0-9]+)\)/g;

export function resolvePlanQuotaConfig(planTier = "standard") {
  const key = String(planTier || "standard").trim().toLowerCase();
  return AGENT_DAILY_QUOTA_BY_TIER[key] || AGENT_DAILY_QUOTA_BY_TIER.basic;
}

function utcDateStr(nowMs = Date.now()) {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function generateUserCode() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let chars = "";
  for (let i = 0; i < bytes.length; i++) {
    chars += USER_CODE_ALPHABET[bytes[i] % USER_CODE_ALPHABET.length];
  }
  return `GT-${chars.slice(0, 4)}-${chars.slice(4, 6)}`;
}

function normalizeUserCode(raw) {
  return String(raw || "").trim().toUpperCase();
}

function parseJsonSafe(raw, fallback) {
  if (!raw || typeof raw !== "string") return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/**
 * Derive AES-256-GCM key for one-time device pairing secret delivery.
 * Fail-closed when no server master secret is configured outside local/test environments.
 */
async function derivePairingAesKey(env, deviceCodeHash) {
  const configured = String(
    env?.AGENT_PAIRING_SECRET ||
    env?.QA_VAULT_MASTER_KEY ||
    env?.WORKER_HMAC_SECRET ||
    env?.SESSION_SECRET ||
    ""
  ).trim();

  let master = configured;
  if (master.length < 16) {
    if (isLocalOrTestEnv(env)) {
      master = "local_test_only_gootester_v12e_pairing_key_material";
    } else {
      throw new Error("PAIRING_ENCRYPTION_KEY_UNCONFIGURED: Configure AGENT_PAIRING_SECRET or WORKER_HMAC_SECRET.");
    }
  }

  const keyBytes = await crypto.subtle.digest(
    "SHA-256",
    TE.encode(`gootester:v12e:device_pairing:v1:${master}:${String(deviceCodeHash || "")}`)
  );
  return crypto.subtle.importKey("raw", keyBytes, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

/**
 * Encrypt a one-time API raw key using WebCrypto AES-256-GCM with `deviceCodeHash` as AAD.
 * Splits ciphertext and 16-byte GCM authentication tag into distinct columns so plaintext is NEVER stored.
 */
export async function encryptPairingRawKey(env, rawKey, deviceCodeHash) {
  if (typeof rawKey !== "string" || !rawKey.startsWith("gt_live_")) {
    throw new Error("INVALID_RAW_KEY_FOR_PAIRING");
  }
  if (typeof deviceCodeHash !== "string" || !HEX64_RE.test(deviceCodeHash)) {
    throw new Error("INVALID_DEVICE_CODE_HASH_FOR_AAD");
  }
  const aesKey = await derivePairingAesKey(env, deviceCodeHash);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encryptedBuf = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv,
      additionalData: TE.encode(deviceCodeHash),
      tagLength: 128
    },
    aesKey,
    TE.encode(rawKey)
  );
  const encryptedBytes = new Uint8Array(encryptedBuf);
  if (encryptedBytes.byteLength <= 16) {
    throw new Error("PAIRING_ENCRYPT_SHORT_OUTPUT");
  }
  const cipherOnly = encryptedBytes.subarray(0, encryptedBytes.byteLength - 16);
  const authTag = encryptedBytes.subarray(encryptedBytes.byteLength - 16);
  return {
    issued_key_cipher_b64: bytesToBase64(cipherOnly),
    issued_key_iv_b64: bytesToBase64(iv),
    issued_key_tag_b64: bytesToBase64(authTag)
  };
}

/**
 * Decrypt a one-time API raw key using WebCrypto AES-256-GCM with `deviceCodeHash` as AAD.
 * Fail-closed on any ciphertext, IV, tag, or AAD mismatch.
 */
export async function decryptPairingRawKey(
  env,
  { issued_key_cipher_b64, issued_key_iv_b64, issued_key_tag_b64 },
  deviceCodeHash
) {
  if (!issued_key_cipher_b64 || !issued_key_iv_b64 || !issued_key_tag_b64) {
    throw new Error("MISSING_PAIRING_CIPHERTEXT_FIELDS");
  }
  const aesKey = await derivePairingAesKey(env, deviceCodeHash);
  const cipherOnly = base64ToBytes(issued_key_cipher_b64);
  const iv = base64ToBytes(issued_key_iv_b64);
  const tag = base64ToBytes(issued_key_tag_b64);
  if (tag.byteLength !== 16 || iv.byteLength !== 12) {
    throw new Error("INVALID_PAIRING_GCM_PARAMS");
  }
  const combined = new Uint8Array(cipherOnly.byteLength + tag.byteLength);
  combined.set(cipherOnly, 0);
  combined.set(tag, cipherOnly.byteLength);
  const plainBuf = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv,
      additionalData: TE.encode(String(deviceCodeHash || "")),
      tagLength: 128
    },
    aesKey,
    combined
  );
  return TD.decode(plainBuf);
}

function buildApiKeyCustomerActor(apiKeyCtx, userRow = null) {
  return {
    id: apiKeyCtx.user_id,
    email: userRow?.email || "agent-owner@gootester.test",
    name: userRow?.name || "Developer",
    role: "customer",
    is_admin: false,
    email_verified: 1
  };
}

function validateScopeArray(rawScopes, fallbackScopes = null) {
  if (rawScopes === undefined || rawScopes === null) {
    if (Array.isArray(fallbackScopes) && fallbackScopes.length > 0) {
      return { ok: true, scopes: [...fallbackScopes] };
    }
    return {
      ok: false,
      status: 400,
      code: "INVALID_SCOPES",
      error: "At least one valid API key scope is required."
    };
  }
  if (!Array.isArray(rawScopes) || rawScopes.length === 0) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_SCOPES",
      error: "requested_scopes must be a non-empty array of supported scopes."
    };
  }
  const unique = Array.from(new Set(rawScopes.map((s) => String(s || "").trim()).filter(Boolean)));
  if (unique.length === 0) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_SCOPES",
      error: "At least one valid API key scope is required."
    };
  }
  for (const s of unique) {
    if (!ALLOWED_API_KEY_SCOPES.includes(s)) {
      return {
        ok: false,
        status: 400,
        code: "INVALID_SCOPE",
        error: `Unsupported or prohibited scope '${redactString(s, 64)}'. Allowed scopes: ${ALLOWED_API_KEY_SCOPES.join(", ")}.`
      };
    }
  }
  return { ok: true, scopes: unique };
}

function assertApiKeyScopes(apiKeyCtx, requiredScopes) {
  if (!apiKeyCtx || !apiKeyCtx.user_id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Valid Bearer gt_live_ API key required." };
  }
  const list = Array.isArray(requiredScopes) ? requiredScopes : [requiredScopes];
  for (const req of list) {
    if (req && !hasApiKeyScope(apiKeyCtx.scopes || [], req)) {
      return {
        ok: false,
        status: 403,
        code: "INSUFFICIENT_SCOPE",
        error: `API key lacks required scope '${req}'.`
      };
    }
  }
  return { ok: true };
}

async function resolveScopedCampaignForApiKey(env, apiKeyCtx, requestedCampaignId = "", requestedPackage = "") {
  const reqId = String(requestedCampaignId || "").trim();
  const reqPkg = String(requestedPackage || "").trim();

  if (apiKeyCtx.campaign_id && reqId && apiKeyCtx.campaign_id !== reqId) {
    return {
      ok: false,
      status: 403,
      code: "CAMPAIGN_SCOPE_MISMATCH",
      error: "API key is scoped to a different campaign."
    };
  }

  const targetId = reqId || apiKeyCtx.campaign_id || "";
  let camp = null;
  if (targetId) {
    camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? AND user_id = ? LIMIT 1")
      .bind(targetId, apiKeyCtx.user_id)
      .first();
    if (!camp) {
      return {
        ok: false,
        status: 404,
        code: "CAMPAIGN_NOT_FOUND",
        error: "Campaign not found for this API key owner."
      };
    }
    if (reqPkg && camp.app_package !== reqPkg) {
      return {
        ok: false,
        status: 400,
        code: "PACKAGE_MISMATCH",
        error: `Package '${reqPkg}' does not match campaign package '${camp.app_package}'.`
      };
    }
    return { ok: true, campaign: camp };
  }

  if (reqPkg) {
    camp = await env.DB.prepare(
      "SELECT * FROM campaigns WHERE app_package = ? AND user_id = ? ORDER BY created_at DESC LIMIT 1"
    )
      .bind(reqPkg, apiKeyCtx.user_id)
      .first();
    if (!camp) {
      return {
        ok: false,
        status: 404,
        code: "CAMPAIGN_NOT_FOUND",
        error: "No campaign found for the requested app_package."
      };
    }
    return { ok: true, campaign: camp };
  }

  return {
    ok: false,
    status: 400,
    code: "CAMPAIGN_ID_REQUIRED",
    error: "campaign_id (or app_package) is required."
  };
}

// ============================================================================
// 1. Plan-Based Daily Trigger Quotas (`agent_trigger_quotas`)
// ============================================================================

export async function getCampaignDailyTriggerQuota(env, campaignId, planTier = "standard", nowMs = Date.now()) {
  const cfg = resolvePlanQuotaConfig(planTier);
  const quotaDate = utcDateStr(nowMs);
  const row = await env.DB.prepare(
    `SELECT id, campaign_id, quota_date, plan_tier, daily_limit, used_count, updated_at
     FROM agent_trigger_quotas
     WHERE campaign_id = ? AND quota_date = ?
     LIMIT 1`
  )
    .bind(campaignId, quotaDate)
    .first();

  const used = Number(row?.used_count || 0);
  const limit = cfg.daily_limit;
  return {
    campaign_id: campaignId,
    quota_date: quotaDate,
    plan_tier: cfg.plan_tier,
    daily_limit: limit,
    used_count: used,
    remaining: Math.max(0, limit - used),
    allowed_lanes: [...cfg.allowed_lanes]
  };
}

export async function consumeCampaignDailyTriggerQuota(env, campaignId, planTier = "standard", nowMs = Date.now()) {
  const cfg = resolvePlanQuotaConfig(planTier);
  const quotaDate = utcDateStr(nowMs);
  const nowIso = new Date(nowMs).toISOString();
  const quotaId = randomId("atq_", 10);

  await env.DB.prepare(
    `INSERT OR IGNORE INTO agent_trigger_quotas (
       id, campaign_id, quota_date, plan_tier, daily_limit, used_count, updated_at
     ) VALUES (?, ?, ?, ?, ?, 0, ?)`
  )
    .bind(quotaId, campaignId, quotaDate, cfg.plan_tier, cfg.daily_limit, nowIso)
    .run();

  const upd = await env.DB.prepare(
    `UPDATE agent_trigger_quotas
     SET used_count = used_count + 1,
         plan_tier = ?,
         daily_limit = ?,
         updated_at = ?
     WHERE campaign_id = ? AND quota_date = ? AND used_count < ?`
  )
    .bind(cfg.plan_tier, cfg.daily_limit, nowIso, campaignId, quotaDate, cfg.daily_limit)
    .run();

  const current = await getCampaignDailyTriggerQuota(env, campaignId, cfg.plan_tier, nowMs);
  if (Number(upd?.meta?.changes || 0) === 0) {
    return {
      ok: false,
      status: 429,
      code: "AGENT_DAILY_QUOTA_EXCEEDED",
      error: `Daily AI-agent trigger quota exhausted (${current.used_count}/${current.daily_limit} for plan '${cfg.plan_tier}' on ${quotaDate} UTC).`,
      quota: current
    };
  }

  return {
    ok: true,
    status: 200,
    quota: current
  };
}

export async function refundCampaignDailyTriggerQuota(env, campaignId, nowMs = Date.now()) {
  const quotaDate = utcDateStr(nowMs);
  const nowIso = new Date(nowMs).toISOString();
  await env.DB.prepare(
    `UPDATE agent_trigger_quotas
     SET used_count = CASE WHEN used_count > 0 THEN used_count - 1 ELSE 0 END,
         updated_at = ?
     WHERE campaign_id = ? AND quota_date = ?`
  )
    .bind(nowIso, campaignId, quotaDate)
    .run()
    .catch(() => {});
}

// ============================================================================
// 2. 1-Click OAuth-Style Device Code Pairing
// ============================================================================

export async function startAgentDevicePairing(env, input = {}, ctx = {}) {
  const rawName = typeof input.client_name === "string" ? input.client_name.trim() : "";
  const clientName = redactV12cText(rawName || "AI Coding Agent", 80) || "AI Coding Agent";

  const scopeCheck = validateScopeArray(input.requested_scopes, DEFAULT_AGENT_PAIRING_SCOPES);
  if (!scopeCheck.ok) return scopeCheck;

  const nowMs = typeof ctx.nowMs === "number" ? ctx.nowMs : Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + PAIRING_TTL_SECONDS * 1000).toISOString();

  const deviceCode = randomOpaqueToken("gt_dc_", 32);
  const deviceCodeHash = await sha256Hex(deviceCode);
  const pairingId = randomId("pair_", 10);

  let userCode = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = generateUserCode();
    try {
      await env.DB.prepare(
        `INSERT INTO agent_device_pairings (
           id, device_code_hash, user_code, client_name, requested_scopes_json,
           status, poll_count, expires_at, created_at
         ) VALUES (?, ?, ?, ?, ?, 'pending', 0, ?, ?)`
      )
        .bind(
          pairingId,
          deviceCodeHash,
          candidate,
          clientName,
          JSON.stringify(scopeCheck.scopes),
          expiresAt,
          nowIso
        )
        .run();
      userCode = candidate;
      break;
    } catch (err) {
      if (attempt === 4) {
        return {
          ok: false,
          status: 500,
          code: "PAIRING_CREATE_FAILED",
          error: "Could not allocate a unique pairing code. Please retry."
        };
      }
      if (!String(err?.message || "").includes("UNIQUE")) {
        throw err;
      }
    }
  }

  const verificationUri = `/app/integrations?pair_code=${encodeURIComponent(userCode)}`;
  const origin = typeof ctx.origin === "string" && ctx.origin ? ctx.origin.replace(/\/+$/, "") : "";

  await writeRedactedAuditLog(env, {
    userId: null,
    actorType: "agent_client",
    eventType: "agent.pairing.started",
    targetId: pairingId,
    ipAddress: ctx.clientIp || "0.0.0.0",
    requestId: ctx.requestId,
    metadata: { client_name: clientName, requested_scopes: scopeCheck.scopes, user_code: userCode },
    outcome: "success"
  });

  return {
    ok: true,
    http_status: 201,
    pairing_id: pairingId,
    device_code: deviceCode,
    user_code: userCode,
    client_name: clientName,
    requested_scopes: scopeCheck.scopes,
    verification_uri: verificationUri,
    verification_uri_complete: origin ? `${origin}${verificationUri}` : verificationUri,
    expires_in: PAIRING_TTL_SECONDS,
    interval: PAIRING_POLL_INTERVAL_SECONDS,
    expires_at: expiresAt
  };
}

export async function approveAgentDevicePairing(env, user, input = {}, ctx = {}) {
  const verifiedCheck = requireVerifiedCustomer(user);
  if (!verifiedCheck.ok) return verifiedCheck;

  const userCode = normalizeUserCode(input.user_code || input.code || "");
  if (!/^GT-[A-Z0-9]{4}-[A-Z0-9]{2}$/.test(userCode)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_USER_CODE",
      error: "Valid pairing user_code (format GT-XXXX-XX) is required."
    };
  }

  const row = await env.DB.prepare(
    "SELECT * FROM agent_device_pairings WHERE user_code = ? LIMIT 1"
  )
    .bind(userCode)
    .first();

  if (!row) {
    return {
      ok: false,
      status: 404,
      code: "PAIRING_NOT_FOUND",
      error: "Pairing request was not found."
    };
  }

  const nowMs = typeof ctx.nowMs === "number" ? ctx.nowMs : Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresMs = parseUtcMs(row.expires_at);

  if (row.status === "pending" && Number.isFinite(expiresMs) && expiresMs <= nowMs) {
    await env.DB.prepare(
      `UPDATE agent_device_pairings
       SET status = 'expired', issued_key_cipher_b64 = NULL, issued_key_iv_b64 = NULL, issued_key_tag_b64 = NULL
       WHERE id = ? AND status = 'pending'`
    )
      .bind(row.id)
      .run();
    return {
      ok: false,
      status: 410,
      code: "PAIRING_EXPIRED",
      error: "This device pairing code has expired. Start a new pairing request from your IDE or agent."
    };
  }

  if (row.status !== "pending") {
    return {
      ok: false,
      status: 409,
      code: row.status === "consumed" ? "PAIRING_ALREADY_CONSUMED" : "PAIRING_NOT_PENDING",
      error: `Pairing request is already in '${row.status}' state.`
    };
  }

  const action = String(input.action || "approve").trim().toLowerCase();
  if (action === "deny") {
    await env.DB.prepare(
      `UPDATE agent_device_pairings
       SET status = 'denied', user_id = ?, issued_key_cipher_b64 = NULL, issued_key_iv_b64 = NULL, issued_key_tag_b64 = NULL
       WHERE id = ? AND status = 'pending'`
    )
      .bind(user.id, row.id)
      .run();
    await writeRedactedAuditLog(env, {
      userId: user.id,
      actorType: "user",
      eventType: "agent.pairing.denied",
      targetId: row.id,
      ipAddress: ctx.clientIp || "0.0.0.0",
      requestId: ctx.requestId,
      metadata: { user_code: row.user_code, client_name: row.client_name },
      outcome: "denied"
    });
    return {
      ok: true,
      http_status: 200,
      status: "denied",
      pairing_id: row.id,
      user_code: row.user_code,
      client_name: row.client_name
    };
  }

  const requestedScopes = parseJsonSafe(row.requested_scopes_json, DEFAULT_AGENT_PAIRING_SCOPES);
  const scopeCheck = validateScopeArray(input.scopes, requestedScopes);
  if (!scopeCheck.ok) return scopeCheck;

  const campaignId =
    input.campaign_id !== undefined && input.campaign_id !== null && String(input.campaign_id).trim() !== ""
      ? String(input.campaign_id).trim()
      : null;

  if (campaignId) {
    const ownedCamp = await env.DB.prepare("SELECT id FROM campaigns WHERE id = ? AND user_id = ? LIMIT 1")
      .bind(campaignId, user.id)
      .first();
    if (!ownedCamp) {
      return {
        ok: false,
        status: 403,
        code: "CAMPAIGN_OWNERSHIP_REQUIRED",
        error: "Pairing can only be scoped to a campaign owned by your account."
      };
    }
  }

  const expiresInDays = Number.isInteger(Number(input.expires_in_days))
    ? Number(input.expires_in_days)
    : 90;
  const label = String(input.label || `Agent: ${row.client_name}`).trim().slice(0, 60);

  const keyRes = await createScopedApiKey(
    env,
    user,
    {
      label,
      scopes: scopeCheck.scopes,
      campaignId,
      expiresInDays
    },
    { ipAddress: ctx.clientIp || "0.0.0.0", requestId: ctx.requestId }
  );
  if (!keyRes.ok) return keyRes;

  let encrypted;
  try {
    encrypted = await encryptPairingRawKey(env, keyRes.raw_key, row.device_code_hash);
  } catch (err) {
    await revokeApiKeyV12(env, user, keyRes.id, { ipAddress: ctx.clientIp || "0.0.0.0", requestId: ctx.requestId }).catch(() => {});
    return {
      ok: false,
      status: 500,
      code: "PAIRING_ENCRYPTION_FAILED",
      error: "Unable to encrypt paired API key securely."
    };
  }

  const upd = await env.DB.prepare(
    `UPDATE agent_device_pairings
     SET status = 'approved',
         user_id = ?,
         campaign_id = ?,
         issued_key_cipher_b64 = ?,
         issued_key_iv_b64 = ?,
         issued_key_tag_b64 = ?,
         api_key_id = ?,
         approved_at = ?
     WHERE id = ? AND status = 'pending'`
  )
    .bind(
      user.id,
      keyRes.campaign_id,
      encrypted.issued_key_cipher_b64,
      encrypted.issued_key_iv_b64,
      encrypted.issued_key_tag_b64,
      keyRes.id,
      nowIso,
      row.id
    )
    .run();

  if (Number(upd?.meta?.changes || 0) === 0) {
    await revokeApiKeyV12(env, user, keyRes.id, { ipAddress: ctx.clientIp || "0.0.0.0", requestId: ctx.requestId }).catch(() => {});
    return {
      ok: false,
      status: 409,
      code: "PAIRING_NOT_PENDING",
      error: "Pairing request was already processed."
    };
  }

  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "user",
    eventType: "agent.pairing.approved",
    targetId: row.id,
    ipAddress: ctx.clientIp || "0.0.0.0",
    requestId: ctx.requestId,
    metadata: {
      user_code: row.user_code,
      client_name: row.client_name,
      api_key_id: keyRes.id,
      key_prefix: keyRes.key_prefix,
      scopes: keyRes.scopes,
      campaign_id: keyRes.campaign_id
    },
    outcome: "success"
  });

  return {
    ok: true,
    http_status: 200,
    status: "approved",
    pairing_id: row.id,
    user_code: row.user_code,
    client_name: row.client_name,
    api_key_id: keyRes.id,
    key_prefix: keyRes.key_prefix,
    scopes: keyRes.scopes,
    campaign_id: keyRes.campaign_id,
    expires_at: keyRes.expires_at
  };
}

export async function pollAgentDevicePairing(env, input = {}, ctx = {}) {
  const deviceCode = typeof input.device_code === "string" ? input.device_code.trim() : "";
  if (deviceCode.length < 16 || deviceCode.length > 256) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_DEVICE_CODE",
      error: "A valid device_code is required."
    };
  }

  const deviceCodeHash = await sha256Hex(deviceCode);
  const row = await env.DB.prepare(
    "SELECT * FROM agent_device_pairings WHERE device_code_hash = ? LIMIT 1"
  )
    .bind(deviceCodeHash)
    .first();

  if (!row) {
    return {
      ok: false,
      status: 404,
      code: "INVALID_DEVICE_CODE",
      error: "Device pairing code not found."
    };
  }

  const nowMs = typeof ctx.nowMs === "number" ? ctx.nowMs : Date.now();
  const nowIso = new Date(nowMs).toISOString();

  if (Number(row.poll_count || 0) >= PAIRING_MAX_POLL_COUNT) {
    return {
      ok: false,
      status: 429,
      code: "PAIRING_POLL_LIMIT_EXCEEDED",
      error: "Pairing poll limit exceeded. Start a new pairing request."
    };
  }

  if (row.status === "consumed") {
    await env.DB.prepare(
      "UPDATE agent_device_pairings SET poll_count = poll_count + 1, last_polled_at = ? WHERE id = ?"
    )
      .bind(nowIso, row.id)
      .run();
    return {
      ok: false,
      status: 409,
      code: "PAIRING_ALREADY_CONSUMED",
      error: "This device pairing key has already been retrieved and wiped from storage."
    };
  }

  if (row.status === "denied") {
    await env.DB.prepare(
      "UPDATE agent_device_pairings SET poll_count = poll_count + 1, last_polled_at = ? WHERE id = ?"
    )
      .bind(nowIso, row.id)
      .run();
    return {
      ok: false,
      status: 403,
      code: "PAIRING_DENIED",
      error: "The user denied this device pairing request."
    };
  }

  const expiresMs = parseUtcMs(row.expires_at);
  if (row.status === "expired" || (Number.isFinite(expiresMs) && expiresMs <= nowMs)) {
    await env.DB.prepare(
      `UPDATE agent_device_pairings
       SET status = 'expired',
           issued_key_cipher_b64 = NULL,
           issued_key_iv_b64 = NULL,
           issued_key_tag_b64 = NULL,
           poll_count = poll_count + 1,
           last_polled_at = ?
       WHERE id = ?`
    )
      .bind(nowIso, row.id)
      .run();
    return {
      ok: false,
      status: 410,
      code: "PAIRING_EXPIRED",
      error: "This device pairing request has expired."
    };
  }

  if (row.status === "pending") {
    await env.DB.prepare(
      "UPDATE agent_device_pairings SET poll_count = poll_count + 1, last_polled_at = ? WHERE id = ?"
    )
      .bind(nowIso, row.id)
      .run();
    return {
      ok: true,
      http_status: 202,
      status: "pending",
      pairing_id: row.id,
      user_code: row.user_code,
      interval: PAIRING_POLL_INTERVAL_SECONDS,
      expires_at: row.expires_at
    };
  }

  if (row.status !== "approved") {
    return {
      ok: false,
      status: 409,
      code: "PAIRING_INVALID_STATE",
      error: `Unexpected pairing state '${row.status}'.`
    };
  }

  let rawKey;
  try {
    rawKey = await decryptPairingRawKey(env, row, row.device_code_hash);
  } catch {
    return {
      ok: false,
      status: 500,
      code: "PAIRING_DECRYPT_FAILED",
      error: "Could not decrypt approved pairing key (integrity check failed)."
    };
  }

  // Atomically mark consumed & wipe ciphertext/IV/tag so raw key can NEVER be fetched twice
  const consumeRes = await env.DB.prepare(
    `UPDATE agent_device_pairings
     SET status = 'consumed',
         issued_key_cipher_b64 = NULL,
         issued_key_iv_b64 = NULL,
         issued_key_tag_b64 = NULL,
         consumed_at = ?,
         poll_count = poll_count + 1,
         last_polled_at = ?
     WHERE id = ? AND status = 'approved'`
  )
    .bind(nowIso, nowIso, row.id)
    .run();

  if (Number(consumeRes?.meta?.changes || 0) !== 1) {
    return {
      ok: false,
      status: 409,
      code: "PAIRING_ALREADY_CONSUMED",
      error: "This device pairing key has already been consumed."
    };
  }

  const keyRow = row.api_key_id
    ? await env.DB.prepare("SELECT id, key_prefix, scopes_json, campaign_id, expires_at FROM api_keys WHERE id = ? LIMIT 1")
        .bind(row.api_key_id)
        .first()
    : null;
  const scopes = parseJsonSafe(keyRow?.scopes_json, parseJsonSafe(row.requested_scopes_json, []));

  await writeRedactedAuditLog(env, {
    userId: row.user_id || null,
    actorType: "agent_client",
    eventType: "agent.pairing.consumed",
    targetId: row.id,
    ipAddress: ctx.clientIp || "0.0.0.0",
    requestId: ctx.requestId,
    metadata: { api_key_id: row.api_key_id, campaign_id: row.campaign_id || null, scopes },
    outcome: "success"
  });

  return {
    ok: true,
    http_status: 200,
    status: "approved",
    pairing_id: row.id,
    raw_key: rawKey,
    api_key_id: row.api_key_id || null,
    key_prefix: keyRow?.key_prefix || null,
    scopes,
    campaign_id: row.campaign_id || keyRow?.campaign_id || null,
    expires_at: keyRow?.expires_at || null
  };
}

// ============================================================================
// 3. Agentic REST Endpoints (`/api/v1/agent/*`)
// ============================================================================

export async function agentWhoAmI(env, apiKeyCtx, ctx = {}) {
  const scopeCheck = assertApiKeyScopes(apiKeyCtx, "agent:campaign:read");
  if (!scopeCheck.ok) return scopeCheck;

  const nowMs = typeof ctx.nowMs === "number" ? ctx.nowMs : Date.now();
  const userRow = await env.DB.prepare(
    "SELECT id, name, email_verified, created_at FROM users WHERE id = ? LIMIT 1"
  )
    .bind(apiKeyCtx.user_id)
    .first();

  if (!userRow) {
    return { ok: false, status: 404, code: "USER_NOT_FOUND", error: "Developer account not found." };
  }

  const campSql = apiKeyCtx.campaign_id
    ? "SELECT * FROM campaigns WHERE user_id = ? AND id = ? ORDER BY created_at DESC LIMIT 25"
    : "SELECT * FROM campaigns WHERE user_id = ? ORDER BY created_at DESC LIMIT 25";
  const campStmt = apiKeyCtx.campaign_id
    ? env.DB.prepare(campSql).bind(apiKeyCtx.user_id, apiKeyCtx.campaign_id)
    : env.DB.prepare(campSql).bind(apiKeyCtx.user_id);

  const [campRes, devicesRes, queueLaneRes] = await Promise.all([
    campStmt.all(),
    env.DB.prepare(
      `SELECT device_id, label, observed_model, observed_android_ver, status, owner_approved, last_heartbeat_at
       FROM registered_devices
       WHERE status = 'active' AND owner_approved = 1
       ORDER BY last_heartbeat_at DESC`
    ).all(),
    env.DB.prepare(
      `SELECT COALESCE(queue_lane, 'L1_standard') AS lane, COUNT(*) AS cnt
       FROM qa_jobs
       WHERE status IN ('queued', 'leased', 'running')
       GROUP BY COALESCE(queue_lane, 'L1_standard')`
    ).all()
  ]);

  const campaigns = [];
  for (const camp of campRes.results || []) {
    const [quota, ent] = await Promise.all([
      getCampaignDailyTriggerQuota(env, camp.id, camp.plan_tier, nowMs),
      env.DB.prepare(
        `SELECT id, source_type, plan_tier, status
         FROM campaign_entitlements
         WHERE campaign_id = ? AND status = 'active'
         LIMIT 1`
      )
        .bind(camp.id)
        .first()
    ]);
    campaigns.push({
      id: camp.id,
      app_package: camp.app_package,
      app_name: camp.app_name,
      version_name: camp.version_name,
      version_code: camp.version_code,
      plan_tier: camp.plan_tier,
      payment_status: camp.payment_status,
      status: camp.status,
      entitled: Boolean(ent),
      play_optin_url: camp.play_optin_url || canonicalPlayOptInUrl(camp.app_package),
      daily_trigger_quota: quota
    });
  }

  const laneDepth = { L0_express: 0, L1_standard: 0, L2_deep: 0 };
  for (const r of queueLaneRes.results || []) {
    if (Object.prototype.hasOwnProperty.call(laneDepth, r.lane)) {
      laneDepth[r.lane] = Number(r.cnt || 0);
    }
  }

  return {
    ok: true,
    status: 200,
    developer: {
      user_id: userRow.id,
      name: userRow.name,
      email_verified: Number(userRow.email_verified) === 1
    },
    api_key: {
      id: apiKeyCtx.id,
      key_prefix: apiKeyCtx.key_prefix,
      label: apiKeyCtx.label,
      scopes: apiKeyCtx.scopes || [],
      campaign_id: apiKeyCtx.campaign_id || null,
      expires_at: apiKeyCtx.expires_at || null
    },
    campaigns,
    p780_hardware_queue: {
      online_approved_devices: (devicesRes.results || []).length,
      devices: (devicesRes.results || []).map((d) => ({
        device_id: d.device_id,
        label: d.label,
        model: d.observed_model || "TINNO P780",
        android_version: d.observed_android_ver || null,
        status: d.status
      })),
      active_jobs_by_lane: laneDepth,
      counts_toward_human_testers: false
    },
    tier_quotas: AGENT_DAILY_QUOTA_BY_TIER
  };
}

export async function agentBootstrapCampaign(env, apiKeyCtx, input = {}, ctx = {}) {
  const scopeCheck = assertApiKeyScopes(apiKeyCtx, "agent:campaign:write");
  if (!scopeCheck.ok) return scopeCheck;

  const userRow = await env.DB.prepare("SELECT id, email, name, email_verified FROM users WHERE id = ? LIMIT 1")
    .bind(apiKeyCtx.user_id)
    .first();
  if (!userRow || Number(userRow.email_verified) !== 1) {
    return { ok: false, status: 403, code: "EMAIL_VERIFICATION_REQUIRED", error: "Verified account required." };
  }

  const actorUser = buildApiKeyCustomerActor(apiKeyCtx, userRow);

  // If key is pinned to a specific campaign, forbid creating new campaigns and enforce package consistency
  if (apiKeyCtx.campaign_id) {
    if (input.create_new === true) {
      return {
        ok: false,
        status: 403,
        code: "CAMPAIGN_SCOPE_FORBIDDEN",
        error: "Campaign-scoped API keys cannot create new campaigns (create_new: true is forbidden)."
      };
    }
    const pinnedCamp = await env.DB.prepare("SELECT id, app_package FROM campaigns WHERE id = ? AND user_id = ? LIMIT 1")
      .bind(apiKeyCtx.campaign_id, apiKeyCtx.user_id)
      .first();
    if (!pinnedCamp) {
      return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Pinned campaign not found." };
    }
    const reqPkg = typeof input.app_package === "string" ? input.app_package.trim() : "";
    if (reqPkg && reqPkg !== pinnedCamp.app_package) {
      return {
        ok: false,
        status: 403,
        code: "CAMPAIGN_SCOPE_MISMATCH",
        error: "API key is scoped to a different campaign package."
      };
    }
    input = { ...input, app_package: pinnedCamp.app_package };
  }

  const requestedPkgForReuse = typeof input.app_package === "string" ? input.app_package.trim() : "";
  let existingEntitled = null;
  if (!input.create_new && (apiKeyCtx.campaign_id || requestedPkgForReuse)) {
    if (apiKeyCtx.campaign_id) {
      existingEntitled = await env.DB.prepare(
        `SELECT c.* FROM campaigns c
         INNER JOIN campaign_entitlements ce ON ce.campaign_id = c.id AND ce.status = 'active'
         WHERE c.id = ? AND c.user_id = ?
         LIMIT 1`
      )
        .bind(apiKeyCtx.campaign_id, apiKeyCtx.user_id)
        .first();
    } else if (requestedPkgForReuse) {
      existingEntitled = await env.DB.prepare(
        `SELECT c.* FROM campaigns c
         INNER JOIN campaign_entitlements ce ON ce.campaign_id = c.id AND ce.status = 'active'
         WHERE c.user_id = ? AND c.app_package = ?
         ORDER BY c.created_at DESC
         LIMIT 1`
      )
        .bind(apiKeyCtx.user_id, requestedPkgForReuse)
        .first();
    }
  }

  let draftRes = null;
  let campId = null;
  let activated = false;
  let reusedExisting = false;

  if (existingEntitled) {
    campId = existingEntitled.id;
    activated = true;
    reusedExisting = true;
    const reqVCode = input.version_code !== undefined ? Number(input.version_code) : null;
    const reqVName = input.version_name !== undefined ? String(input.version_name).trim() : "";
    if (
      reqVCode &&
      isValidVersionCode(reqVCode) &&
      reqVCode > Number(existingEntitled.version_code || 0)
    ) {
      await env.DB.prepare(
        "UPDATE campaigns SET version_code = ?, version_name = ?, updated_at = ? WHERE id = ?"
      )
        .bind(
          reqVCode,
          isValidVersionName(reqVName) ? reqVName : existingEntitled.version_name,
          new Date(ctx.nowMs || Date.now()).toISOString(),
          campId
        )
        .run();
    }
  } else {
    draftRes = await createOrUpdateCampaignDraft(
      env,
      actorUser,
      {
        raw_input: input.config_raw || input.raw_input || input.app_package || "",
        app_package: input.app_package,
        app_name: input.app_name,
        version_code: input.version_code,
        version_name: input.version_name,
        plan_tier: input.plan_tier || "standard",
        target_countries: input.target_countries,
        source_origin: "agent_api_v12e",
        idempotency_key: input.idempotency_key
      },
      { clientIp: ctx.clientIp, requestId: ctx.requestId }
    );
    if (!draftRes.ok) return draftRes;

    campId = draftRes.campaign?.id || draftRes.campaign_id;
    activated = (draftRes.campaign?.payment_status || draftRes.payment_status) === "paid";
  }

  let promoResult = null;

  if (typeof input.promo_code === "string" && input.promo_code.trim() && !activated) {
    const pRes = await redeemPromoCode(
      env,
      actorUser,
      {
        campaign_id: campId,
        promo_code: input.promo_code.trim(),
        plan_tier: input.plan_tier || draftRes?.plan_tier || "standard",
        accept_terms: true,
        idempotency_key: input.promo_idempotency_key || `agent_promo_${campId}_${Date.now()}`
      },
      { clientIp: ctx.clientIp, requestId: ctx.requestId }
    );
    promoResult = pRes;
    if (pRes.ok && pRes.activated) {
      activated = true;
    }
  }

  const refreshedCamp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1")
    .bind(campId)
    .first();
  const tierKey = refreshedCamp?.plan_tier || draftRes?.plan_tier || "standard";
  const planSpec = PLAN_CATALOG_V12[tierKey] || PLAN_CATALOG_V12.standard;
  const quota = await getCampaignDailyTriggerQuota(env, campId, tierKey, ctx.nowMs || Date.now());
  const resolvedPkg = refreshedCamp?.app_package || draftRes?.app_package;

  return {
    ok: true,
    status: reusedExisting ? 200 : draftRes?.status || 201,
    reused_existing: reusedExisting,
    campaign: {
      id: refreshedCamp?.id || campId,
      app_package: resolvedPkg,
      app_name: refreshedCamp?.app_name || draftRes?.app_name,
      version_name: refreshedCamp?.version_name || draftRes?.version_name,
      version_code: refreshedCamp?.version_code || draftRes?.version_code,
      plan_tier: tierKey,
      price_usd: planSpec.price_usd,
      payment_status: refreshedCamp?.payment_status || draftRes?.payment_status || "unpaid",
      status: refreshedCamp?.status || "awaiting_payment",
      play_optin_url: refreshedCamp?.play_optin_url || canonicalPlayOptInUrl(resolvedPkg)
    },
    activated,
    promo_redemption: promoResult
      ? {
          ok: Boolean(promoResult.ok),
          code: promoResult.code || null,
          error: promoResult.ok ? null : promoResult.error || promoResult.message || null,
          discount_pct: promoResult.discount_pct ?? null,
          final_amount_cents: promoResult.final_amount_cents ?? null
        }
      : null,
    checkout_path: activated ? null : `/app/campaigns/${campId}/checkout`,
    daily_trigger_quota: quota,
    counts_toward_human_testers: false
  };
}

export async function agentUpsertTestAccounts(env, apiKeyCtx, input = {}, ctx = {}) {
  const scopeCheck = assertApiKeyScopes(apiKeyCtx, "agent:release:write");
  if (!scopeCheck.ok) return scopeCheck;

  const campRes = await resolveScopedCampaignForApiKey(
    env,
    apiKeyCtx,
    input.campaign_id,
    input.app_package
  );
  if (!campRes.ok) return campRes;
  const camp = campRes.campaign;

  if (!Array.isArray(input.accounts) || input.accounts.length === 0) {
    return {
      ok: false,
      status: 400,
      code: "ACCOUNTS_ARRAY_REQUIRED",
      error: "accounts must be a non-empty array (1..20 items)."
    };
  }
  if (input.accounts.length > 20) {
    return {
      ok: false,
      status: 422,
      code: "TOO_MANY_ACCOUNTS",
      error: "At most 20 test accounts may be upserted in a single request."
    };
  }

  const actorUser = buildApiKeyCustomerActor(apiKeyCtx);
  const defaultRecipe =
    typeof input.login_recipe_mode === "string" && input.login_recipe_mode.trim()
      ? input.login_recipe_mode.trim()
      : "ui_credential_form";
  const defaultTier =
    typeof input.account_tier === "string" && input.account_tier.trim()
      ? input.account_tier.trim()
      : "app_scoped_credential";

  const upserted = [];
  for (let i = 0; i < input.accounts.length; i++) {
    const item = input.accounts[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return {
        ok: false,
        status: 422,
        code: "INVALID_ACCOUNT_ITEM",
        error: `accounts[${i}] must be a JSON object.`
      };
    }

    const credentialsObj =
      item.credentials && typeof item.credentials === "object" && !Array.isArray(item.credentials)
        ? { ...item.credentials }
        : {};
    if (typeof item.username === "string" && item.username.trim()) credentialsObj.username = item.username.trim();
    if (typeof item.password === "string" && item.password.length > 0) credentialsObj.password = item.password;
    if (typeof item.auth_token === "string" && item.auth_token.trim()) credentialsObj.auth_token = item.auth_token.trim();
    const rawDeeplink =
      (typeof item.deeplink_uri === "string" && item.deeplink_uri.trim()) ||
      (typeof item.deeplink_url === "string" && item.deeplink_url.trim()) ||
      (typeof credentialsObj.deeplink_uri === "string" && credentialsObj.deeplink_uri.trim()) ||
      (typeof credentialsObj.deeplink_url === "string" && credentialsObj.deeplink_url.trim()) ||
      "";
    if (rawDeeplink) {
      credentialsObj.deeplink_uri = rawDeeplink;
      credentialsObj.deeplink_url = rawDeeplink;
    }

    const recipeMode =
      typeof item.login_recipe_mode === "string" && item.login_recipe_mode.trim()
        ? item.login_recipe_mode.trim()
        : defaultRecipe;

    const prov = await provisionPoolAccount(
      env,
      actorUser,
      {
        campaign_id: camp.id,
        opaque_id: item.opaque_id,
        display_label: item.display_label || item.opaque_id,
        account_tier: item.account_tier || defaultTier,
        login_recipe_mode: recipeMode,
        credentials: Object.keys(credentialsObj).length > 0 ? credentialsObj : undefined
      },
      { clientIp: ctx.clientIp, requestId: ctx.requestId, nowMs: ctx.nowMs }
    );
    if (!prov.ok) {
      return {
        ...prov,
        failed_index: i,
        failed_opaque_id: redactV12cText(String(item.opaque_id || ""), 64)
      };
    }
    upserted.push(prov.account);
  }

  return {
    ok: true,
    status: 201,
    campaign_id: camp.id,
    app_package: camp.app_package,
    upserted_count: upserted.length,
    accounts: upserted,
    counts_toward_human_testers: false
  };
}

export async function agentUploadReleaseAndRun(env, apiKeyCtx, input = {}, ctx = {}) {
  const scopeCheck = assertApiKeyScopes(apiKeyCtx, ["agent:release:write", "agent:qa:trigger"]);
  if (!scopeCheck.ok) return scopeCheck;

  const campRes = await resolveScopedCampaignForApiKey(
    env,
    apiKeyCtx,
    input.campaign_id,
    input.app_package
  );
  if (!campRes.ok) return campRes;
  const camp = campRes.campaign;

  // Verify active paid or admin-waived entitlement BEFORE consuming quota
  const entitlement = await env.DB.prepare(
    `SELECT id, plan_tier, source_type
     FROM campaign_entitlements
     WHERE campaign_id = ? AND status = 'active' AND source_type IN ('dodo_paid', 'admin_waiver')
     LIMIT 1`
  )
    .bind(camp.id)
    .first();

  if (!entitlement) {
    return {
      ok: false,
      status: 402,
      code: "ENTITLEMENT_REQUIRED",
      error: "Active paid or admin-waived campaign entitlement is required before uploading and triggering P780 hardware QA."
    };
  }

  const effectiveTier = entitlement.plan_tier || camp.plan_tier || "standard";
  const tierQuotaCfg = resolvePlanQuotaConfig(effectiveTier);

  const requestedLane =
    typeof input.queue_lane === "string" && input.queue_lane.trim()
      ? input.queue_lane.trim()
      : "L0_express";
  if (!V12D_QUEUE_LANES.includes(requestedLane)) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_QUEUE_LANE",
      error: `queue_lane must be one of: ${V12D_QUEUE_LANES.join(", ")}.`
    };
  }
  if (!tierQuotaCfg.allowed_lanes.includes(requestedLane)) {
    return {
      ok: false,
      status: 403,
      code: "AGENT_LANE_EXCEEDS_PLAN_TIER",
      error: `Plan tier '${tierQuotaCfg.plan_tier}' permits agent lanes [${tierQuotaCfg.allowed_lanes.join(", ")}] (requested '${requestedLane}').`,
      allowed_lanes: [...tierQuotaCfg.allowed_lanes]
    };
  }

  const rotCheck = resolveRotationProfile({
    planTier: effectiveTier,
    requestedRotationCount: input.rotation_count ?? null,
    queueLane: requestedLane,
    isAdmin: false
  });
  if (!rotCheck.ok) return rotCheck;

  const appPackage =
    typeof input.app_package === "string" && input.app_package.trim()
      ? input.app_package.trim()
      : camp.app_package;
  if (!isValidAndroidPackage(appPackage) || appPackage !== camp.app_package) {
    return {
      ok: false,
      status: 400,
      code: "PACKAGE_MISMATCH",
      error: `app_package '${appPackage}' does not match campaign package '${camp.app_package}'.`
    };
  }

  const vCode = input.version_code !== undefined ? Number(input.version_code) : Number(camp.version_code);
  const vName =
    typeof input.version_name === "string" && input.version_name.trim()
      ? input.version_name.trim()
      : String(camp.version_name || "");

  if (!isValidVersionCode(vCode)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_VERSION_CODE",
      error: `version_code must be a positive integer <= ${MAX_VERSION_CODE}.`
    };
  }
  if (!isValidVersionName(vName)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_VERSION_NAME",
      error: `version_name must be a non-empty string up to ${MAX_VERSION_NAME_LEN} chars.`
    };
  }

  // Decode & verify optional APK binary payload BEFORE mutating DB or consuming quota
  let apkBytes = null;
  let declaredSha =
    typeof input.apk_sha256 === "string" && input.apk_sha256.trim()
      ? input.apk_sha256.trim().toLowerCase()
      : null;

  if (declaredSha && !HEX64_RE.test(declaredSha)) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_APK_SHA256",
      error: "apk_sha256 must be a valid 64-character hex SHA-256 digest."
    };
  }

  if (typeof input.apk_base64 === "string" && input.apk_base64.trim().length > 0) {
    try {
      apkBytes = base64ToBytes(input.apk_base64.trim());
    } catch {
      return {
        ok: false,
        status: 422,
        code: "INVALID_APK_BASE64",
        error: "apk_base64 could not be decoded as valid base64."
      };
    }
    if (apkBytes.byteLength === 0) {
      return { ok: false, status: 400, code: "EMPTY_APK_BYTES", error: "APK binary payload cannot be empty." };
    }
    if (apkBytes.byteLength > MAX_AGENT_APK_BYTES) {
      return {
        ok: false,
        status: 413,
        code: "APK_TOO_LARGE",
        error: `APK payload exceeds limit of ${MAX_AGENT_APK_BYTES} bytes.`
      };
    }
    const observedSha = await sha256BytesHex(apkBytes);
    if (declaredSha && declaredSha !== observedSha) {
      return {
        ok: false,
        status: 422,
        code: "APK_SHA256_MISMATCH",
        error: `APK SHA-256 mismatch: expected ${declaredSha}, computed ${observedSha}.`,
        expected_sha256: declaredSha,
        observed_sha256: observedSha
      };
    }
    declaredSha = observedSha;
  }

  const nowMs = typeof ctx.nowMs === "number" ? ctx.nowMs : Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const cleanIdemKey =
    typeof input.idempotency_key === "string" && input.idempotency_key.trim()
      ? input.idempotency_key.trim().slice(0, 128)
      : null;

  // Check existing release immutability BEFORE consuming daily trigger quota
  let release = await env.DB.prepare(
    `SELECT * FROM app_releases
     WHERE campaign_id = ? AND version_code = ? AND version_name = ?
     LIMIT 1`
  )
    .bind(camp.id, vCode, vName)
    .first();

  if (
    release &&
    release.apk_sha256 &&
    declaredSha &&
    String(release.apk_sha256).trim().toLowerCase() !== declaredSha.toLowerCase()
  ) {
    return {
      ok: false,
      status: 409,
      code: "RELEASE_BINARY_IMMUTABLE",
      error: `Release (${vCode} / ${vName}) already has immutable APK digest ${release.apk_sha256}; bump version_code to upload a different binary.`,
      existing_sha256: release.apk_sha256,
      incoming_sha256: declaredSha
    };
  }

  // Detect idempotent replay BEFORE consuming daily trigger quota so retries never burn quota or hit 429
  let isKnownIdempotentReplay = false;
  if (cleanIdemKey) {
    const existingJob = await env.DB.prepare("SELECT id, campaign_id, release_id FROM qa_jobs WHERE idempotency_key = ? LIMIT 1")
      .bind(cleanIdemKey)
      .first();
    if (existingJob) {
      if (existingJob.campaign_id !== camp.id || (release && existingJob.release_id !== release.id)) {
        return {
          ok: false,
          status: 409,
          code: "IDEMPOTENCY_CONFLICT",
          error: "idempotency_key was already used for a different campaign or release."
        };
      }
      if (release && existingJob.release_id === release.id) {
        isKnownIdempotentReplay = true;
      }
    }
  }

  // Atomically check & consume campaign daily trigger quota (`429 AGENT_DAILY_QUOTA_EXCEEDED` when exhausted)
  let quotaConsumed = false;
  let quotaState;
  if (isKnownIdempotentReplay) {
    quotaState = await getCampaignDailyTriggerQuota(env, camp.id, effectiveTier, nowMs);
  } else {
    const quotaRes = await consumeCampaignDailyTriggerQuota(env, camp.id, effectiveTier, nowMs);
    if (!quotaRes.ok) return quotaRes;
    quotaConsumed = true;
    quotaState = quotaRes.quota;
  }

  if (!release) {
    const releaseId = randomId("rel_", 10);
    // P0-12: NEVER persist arbitrary caller-supplied `apk_r2_key`
    await env.DB.prepare(
      `INSERT INTO app_releases (
         id, campaign_id, app_package, version_name, version_code,
         source_origin, idempotency_key, payload_sha256, created_by,
         apk_r2_key, apk_sha256, apk_size_bytes, created_at
       ) VALUES (?, ?, ?, ?, ?, 'agent_api_v12e', ?, ?, ?, NULL, ?, ?, ?)`
    )
      .bind(
        releaseId,
        camp.id,
        appPackage,
        vName,
        vCode,
        cleanIdemKey,
        declaredSha,
        apiKeyCtx.user_id,
        declaredSha,
        apkBytes ? apkBytes.byteLength : null,
        nowIso
      )
      .run();

    release = await env.DB.prepare("SELECT * FROM app_releases WHERE id = ? LIMIT 1")
      .bind(releaseId)
      .first();

    if (vCode > Number(camp.version_code || 0)) {
      await env.DB.prepare(
        "UPDATE campaigns SET version_code = ?, version_name = ?, updated_at = ? WHERE id = ?"
      )
        .bind(vCode, vName, nowIso, camp.id)
        .run();
    }
  }

  // Store APK bytes in Cloudflare R2 via `r2_storage_v12d.js` using canonical server-scoped key ONLY
  let r2Storage = null;
  if (apkBytes) {
    const r2Res = await storeReleaseApkInR2(env, {
      releaseId: release.id,
      bytes: apkBytes
    });
    if (!r2Res.ok) {
      if (quotaConsumed) await refundCampaignDailyTriggerQuota(env, camp.id, nowMs);
      return r2Res;
    }
    r2Storage = r2Res;
    release = await env.DB.prepare("SELECT * FROM app_releases WHERE id = ? LIMIT 1")
      .bind(release.id)
      .first();
  }

  // Smart default identity selection: prefer campaign `qa_account_pool` (available) before falling back to static `qa_approved_identities`
  let selectionMode = input.selection_mode;
  let requestedIdentities = input.requested_identities;
  let effectiveLoginRecipeMode = input.login_recipe_mode || null;
  if (!selectionMode && !Array.isArray(requestedIdentities)) {
    const pickedPool = await pickDefaultIdentitiesForCampaign(env, camp.id, rotCheck.rotation_count);
    selectionMode = pickedPool.selectionMode;
    requestedIdentities = pickedPool.requestedIdentities;
    if (!effectiveLoginRecipeMode && pickedPool.defaultLoginRecipeMode) {
      effectiveLoginRecipeMode = pickedPool.defaultLoginRecipeMode;
    }
  }

  const actorUser = buildApiKeyCustomerActor(apiKeyCtx);
  const jobRes = await createV12cQaJob(
    env,
    actorUser,
    {
      campaign_id: camp.id,
      release_id: release.id,
      app_package: appPackage,
      device_id: input.device_id,
      selection_mode: selectionMode,
      requested_identities: requestedIdentities,
      identity_id: input.identity_id,
      queue_lane: rotCheck.queue_lane,
      rotation_count: rotCheck.rotation_count,
      lifecycle_policy: input.lifecycle_policy || "patrol_hot_cache",
      login_recipe_mode: effectiveLoginRecipeMode || "intent_qa_fixture",
      allow_anonymous_smoke: input.allow_anonymous_smoke === true,
      idempotency_key: cleanIdemKey || undefined
    },
    { clientIp: ctx.clientIp, requestId: ctx.requestId, nowMs }
  );

  if (!jobRes.ok) {
    if (quotaConsumed) await refundCampaignDailyTriggerQuota(env, camp.id, nowMs);
    return jobRes;
  }

  // Do not burn daily trigger quota on idempotent replays or blocked (`EMPTY_IDENTITY_INVENTORY`) results
  if (quotaConsumed && (jobRes.idempotent_replay || jobRes.blocked)) {
    await refundCampaignDailyTriggerQuota(env, camp.id, nowMs);
    quotaState = await getCampaignDailyTriggerQuota(env, camp.id, effectiveTier, nowMs);
  }

  return {
    ok: true,
    status: jobRes.idempotent_replay ? 200 : 201,
    idempotent_replay: Boolean(jobRes.idempotent_replay),
    blocked: Boolean(jobRes.blocked),
    campaign_id: camp.id,
    app_package: appPackage,
    release: {
      id: release.id,
      version_code: release.version_code,
      version_name: release.version_name,
      apk_r2_key: release.apk_r2_key || null,
      apk_sha256: release.apk_sha256 || null,
      apk_size_bytes: release.apk_size_bytes ?? null
    },
    r2_storage: r2Storage,
    job: jobRes.job,
    counts: jobRes.counts,
    quota: quotaState,
    qa_category: "automated_device_qa",
    counts_toward_human_testers: false,
    counts_toward_google_play_eligibility: false
  };
}

async function pickDefaultIdentitiesForCampaign(env, campaignId, rotationCount) {
  const limit = Math.max(1, Math.min(20, Number(rotationCount) || 1));
  try {
    const poolRes = await env.DB.prepare(
      `SELECT opaque_id, login_recipe_mode
       FROM qa_account_pool
       WHERE campaign_id = ? AND status = 'available'
       ORDER BY (last_used_at IS NOT NULL) ASC, last_used_at ASC, successful_runs DESC, opaque_id ASC
       LIMIT ?`
    )
      .bind(campaignId, limit)
      .all();
    const poolRows = poolRes.results || [];
    if (poolRows.length > 0) {
      return {
        selectionMode: "explicit_list",
        requestedIdentities: poolRows.map((r) => r.opaque_id),
        defaultLoginRecipeMode: poolRows[0]?.login_recipe_mode || null
      };
    }
  } catch {
    // fallback if qa_account_pool is unavailable
  }

  const enabledIdents = await env.DB.prepare(
    `SELECT DISTINCT q.opaque_id
     FROM qa_approved_identities q
     JOIN registered_devices d ON d.device_id = q.device_id
     WHERE d.status = 'active' AND d.owner_approved = 1 AND q.status = 'enabled'
     ORDER BY q.opaque_id ASC
     LIMIT ?`
  )
    .bind(limit)
    .all();
  const picked = (enabledIdents.results || []).map((r) => r.opaque_id);
  if (picked.length > 0) {
    return {
      selectionMode: "explicit_list",
      requestedIdentities: picked,
      defaultLoginRecipeMode: null
    };
  }
  return { selectionMode: "all_approved", requestedIdentities: undefined, defaultLoginRecipeMode: null };
}

/**
 * V12-F (F-04): Streaming Binary APK Upload (`PUT /api/v1/agent/releases/upload-binary`, <= 150 MiB).
 * Zero Base64 / JSON wrapping; verifies optional `X-Apk-Sha256`, stores directly into Cloudflare R2,
 * registers/updates `app_releases`, and optionally triggers V12-D P780 QA when `?run_qa=1`.
 */
function sanitizeR2CampaignSegment(campaignId) {
  return String(campaignId || "camp")
    .trim()
    .replace(/[^A-Za-z0-9._-]/g, "_")
    .slice(0, 96) || "camp";
}

function arrayBufferToHex(buf) {
  if (!buf) return null;
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (bytes.byteLength === 0) return null;
  let hex = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

export async function agentUploadReleaseBinary(env, apiKeyCtx, request, ctx = {}) {
  const url = new URL(request.url);
  const runQaParam = (url.searchParams.get("run_qa") || url.searchParams.get("auto_run") || "").trim().toLowerCase();
  const shouldRunQa = runQaParam === "1" || runQaParam === "true";

  const reqScopes = shouldRunQa ? ["agent:release:write", "agent:qa:trigger"] : ["agent:release:write"];
  const scopeCheck = assertApiKeyScopes(apiKeyCtx, reqScopes);
  if (!scopeCheck.ok) return scopeCheck;

  const campaignIdParam = (url.searchParams.get("campaign_id") || request.headers.get("X-Campaign-Id") || "").trim();
  const appPackageParam = (url.searchParams.get("app_package") || request.headers.get("X-App-Package") || "").trim();

  const resolved = await resolveScopedCampaignForApiKey(env, apiKeyCtx, campaignIdParam, appPackageParam);
  if (!resolved.ok) return resolved;
  const camp = resolved.campaign;

  const appPackage = appPackageParam || camp.app_package;
  if (!isValidAndroidPackage(appPackage) || appPackage !== camp.app_package) {
    return {
      ok: false,
      status: 400,
      code: "PACKAGE_MISMATCH",
      error: `app_package '${appPackage}' does not match campaign package '${camp.app_package}'.`
    };
  }

  const rawVCode = url.searchParams.get("version_code") || request.headers.get("X-Version-Code");
  const rawVName = url.searchParams.get("version_name") || request.headers.get("X-Version-Name");
  const vCode = rawVCode !== null && String(rawVCode).trim() !== "" ? Number(rawVCode) : Number(camp.version_code || 1);
  const vName =
    rawVName !== null && String(rawVName).trim() !== ""
      ? String(rawVName).trim()
      : String(camp.version_name || "1.0.0");

  if (!isValidVersionCode(vCode)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_VERSION_CODE",
      error: `version_code must be a positive integer <= ${MAX_VERSION_CODE}.`
    };
  }
  if (!isValidVersionName(vName)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_VERSION_NAME",
      error: `version_name must be a non-empty string up to ${MAX_VERSION_NAME_LEN} chars.`
    };
  }

  let declaredSha = (request.headers.get("X-Apk-Sha256") || url.searchParams.get("apk_sha256") || "")
    .trim()
    .toLowerCase();
  if (declaredSha && !HEX64_RE.test(declaredSha)) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_APK_SHA256",
      error: "X-Apk-Sha256 must be a valid 64-character hex SHA-256 digest."
    };
  }

  // Validate entitlement & lane BEFORE reading binary body when run_qa=1
  let entitlement = null;
  let effectiveTier = camp.plan_tier || "standard";
  let rotCheck = null;
  if (shouldRunQa) {
    entitlement = await env.DB.prepare(
      `SELECT id, plan_tier, source_type
       FROM campaign_entitlements
       WHERE campaign_id = ? AND status = 'active' AND source_type IN ('dodo_paid', 'admin_waiver')
       LIMIT 1`
    )
      .bind(camp.id)
      .first();
    if (!entitlement) {
      return {
        ok: false,
        status: 402,
        code: "ENTITLEMENT_REQUIRED",
        error: "Active paid or admin-waived campaign entitlement is required before triggering P780 hardware QA."
      };
    }
    effectiveTier = entitlement.plan_tier || camp.plan_tier || "standard";
    const tierQuotaCfg = resolvePlanQuotaConfig(effectiveTier);
    const requestedLane = (url.searchParams.get("queue_lane") || "L0_express").trim();
    if (!V12D_QUEUE_LANES.includes(requestedLane)) {
      return {
        ok: false,
        status: 422,
        code: "INVALID_QUEUE_LANE",
        error: `queue_lane must be one of: ${V12D_QUEUE_LANES.join(", ")}.`
      };
    }
    if (!tierQuotaCfg.allowed_lanes.includes(requestedLane)) {
      return {
        ok: false,
        status: 403,
        code: "AGENT_LANE_EXCEEDS_PLAN_TIER",
        error: `Plan tier '${tierQuotaCfg.plan_tier}' permits agent lanes [${tierQuotaCfg.allowed_lanes.join(", ")}] (requested '${requestedLane}').`,
        allowed_lanes: [...tierQuotaCfg.allowed_lanes]
      };
    }
    const rawRot = url.searchParams.get("rotation_count");
    rotCheck = resolveRotationProfile({
      planTier: effectiveTier,
      requestedRotationCount: rawRot !== null && rawRot.trim() !== "" ? Number(rawRot) : null,
      queueLane: requestedLane,
      isAdmin: false
    });
    if (!rotCheck.ok) return rotCheck;
  }

  const ctRaw = String(request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  if (
    ctRaw &&
    ctRaw !== "application/vnd.android.package-archive" &&
    ctRaw !== "application/octet-stream" &&
    ctRaw !== "application/zip"
  ) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_APK_CONTENT_TYPE",
      error: `Unsupported Content-Type '${ctRaw}' for APK binary upload.`
    };
  }

  // Fast-path immutability check before streaming when X-Apk-Sha256 is declared
  let release = await env.DB.prepare(
    `SELECT * FROM app_releases
     WHERE campaign_id = ? AND version_code = ? AND version_name = ?
     LIMIT 1`
  )
    .bind(camp.id, vCode, vName)
    .first();

  if (
    release &&
    release.apk_sha256 &&
    declaredSha &&
    String(release.apk_sha256).trim().toLowerCase() !== declaredSha.toLowerCase()
  ) {
    return {
      ok: false,
      status: 409,
      code: "RELEASE_BINARY_IMMUTABLE",
      error: `Release (${vCode} / ${vName}) already has immutable APK digest ${release.apk_sha256}; bump version_code to upload a different binary.`,
      existing_sha256: release.apk_sha256,
      incoming_sha256: declaredSha
    };
  }

  // Zero-OOM bounded-RAM stream upload directly into campaign-scoped R2 key
  const maxBytes = typeof ctx.maxBinaryApkBytes === "number" ? ctx.maxBinaryApkBytes : MAX_BINARY_APK_BYTES;
  const safeCampSeg = sanitizeR2CampaignSegment(camp.id);
  const streamRes = await streamUploadApkToR2(env, request, {
    maxBytes,
    declaredSha: declaredSha || null,
    stagingKeyPrefix: `apks/${safeCampSeg}/v${vCode}_`,
    contentType: "application/vnd.android.package-archive",
    customMetadata: {
      campaign_id: camp.id,
      app_package: appPackage,
      version_code: String(vCode)
    }
  });
  if (!streamRes.ok) return streamRes;

  const stagedKey = streamRes.r2_object_key;
  const observedSha = streamRes.sha256;
  const byteSize = streamRes.byte_size;
  declaredSha = observedSha;

  const nowMs = typeof ctx.nowMs === "number" ? ctx.nowMs : Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const headerIdem = (request.headers.get("Idempotency-Key") || url.searchParams.get("idempotency_key") || "").trim().slice(0, 128);

  // Re-check release immutability against computed SHA-256; delete staged R2 object on any rejection
  release = await env.DB.prepare(
    `SELECT * FROM app_releases
     WHERE campaign_id = ? AND version_code = ? AND version_name = ?
     LIMIT 1`
  )
    .bind(camp.id, vCode, vName)
    .first();

  if (
    release &&
    release.apk_sha256 &&
    String(release.apk_sha256).trim().toLowerCase() !== declaredSha.toLowerCase()
  ) {
    await deleteR2ObjectQuietly(env, stagedKey);
    return {
      ok: false,
      status: 409,
      code: "RELEASE_BINARY_IMMUTABLE",
      error: `Release (${vCode} / ${vName}) already has immutable APK digest ${release.apk_sha256}; bump version_code to upload a different binary.`,
      existing_sha256: release.apk_sha256,
      incoming_sha256: declaredSha
    };
  }

  let isKnownIdempotentReplay = false;
  if (shouldRunQa && headerIdem) {
    const existingJob = await env.DB.prepare("SELECT id, campaign_id, release_id FROM qa_jobs WHERE idempotency_key = ? LIMIT 1")
      .bind(headerIdem)
      .first();
    if (existingJob) {
      if (existingJob.campaign_id !== camp.id || (release && existingJob.release_id !== release.id)) {
        await deleteR2ObjectQuietly(env, stagedKey);
        return {
          ok: false,
          status: 409,
          code: "IDEMPOTENCY_CONFLICT",
          error: "idempotency_key was already used for a different campaign or release."
        };
      }
      if (release && existingJob.release_id === release.id) {
        isKnownIdempotentReplay = true;
      }
    }
  }

  let quotaConsumed = false;
  let quotaState = null;
  if (shouldRunQa) {
    if (isKnownIdempotentReplay) {
      quotaState = await getCampaignDailyTriggerQuota(env, camp.id, effectiveTier, nowMs);
    } else {
      const quotaRes = await consumeCampaignDailyTriggerQuota(env, camp.id, effectiveTier, nowMs);
      if (!quotaRes.ok) {
        await deleteR2ObjectQuietly(env, stagedKey);
        return quotaRes;
      }
      quotaConsumed = true;
      quotaState = quotaRes.quota;
    }
  }

  let finalR2Key = stagedKey;
  try {
    if (!release) {
      const releaseId = randomId("rel_", 10);
      await env.DB.prepare(
        `INSERT INTO app_releases (
           id, campaign_id, app_package, version_name, version_code,
           source_origin, idempotency_key, payload_sha256, created_by,
           apk_r2_key, apk_sha256, apk_size_bytes, created_at
         ) VALUES (?, ?, ?, ?, ?, 'agent_binary_upload_v12f', ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          releaseId,
          camp.id,
          appPackage,
          vName,
          vCode,
          headerIdem || null,
          declaredSha,
          apiKeyCtx.user_id,
          stagedKey,
          declaredSha,
          byteSize,
          nowIso
        )
        .run();

      release = await env.DB.prepare("SELECT * FROM app_releases WHERE id = ? LIMIT 1").bind(releaseId).first();
      if (vCode > Number(camp.version_code || 0)) {
        await env.DB.prepare(
          "UPDATE campaigns SET version_code = ?, version_name = ?, updated_at = ? WHERE id = ?"
        )
          .bind(vCode, vName, nowIso, camp.id)
          .run();
      }
    } else {
      let reuseExistingKey = false;
      if (
        release.apk_r2_key &&
        release.apk_sha256 &&
        String(release.apk_sha256).trim().toLowerCase() === declaredSha.toLowerCase()
      ) {
        const r2Check = resolveR2Bucket(env);
        if (r2Check.ok && typeof r2Check.bucket?.head === "function") {
          const existingHead = await r2Check.bucket.head(release.apk_r2_key).catch(() => null);
          if (existingHead) {
            reuseExistingKey = true;
          }
        }
      }
      if (reuseExistingKey) {
        finalR2Key = release.apk_r2_key;
        if (stagedKey !== finalR2Key) {
          await deleteR2ObjectQuietly(env, stagedKey);
        }
      } else {
        await env.DB.prepare(
          `UPDATE app_releases
           SET apk_r2_key = ?, apk_sha256 = ?, apk_size_bytes = ?
           WHERE id = ?`
        )
          .bind(stagedKey, declaredSha, byteSize, release.id)
          .run();
        release = await env.DB.prepare("SELECT * FROM app_releases WHERE id = ? LIMIT 1").bind(release.id).first();
      }
    }
  } catch (err) {
    await deleteR2ObjectQuietly(env, stagedKey);
    if (quotaConsumed) await refundCampaignDailyTriggerQuota(env, camp.id, nowMs);
    throw err;
  }

  const r2Res = {
    ok: true,
    status: 201,
    release_id: release.id,
    apk_r2_key: finalR2Key,
    apk_sha256: declaredSha,
    apk_size_bytes: byteSize,
    storage_ref: `${R2_EVIDENCE_BUCKET_URI_PREFIX}${finalR2Key}`,
    bucket_mode: streamRes.bucket_mode,
    upload_mode: streamRes.upload_mode,
    parts_count: streamRes.parts_count
  };

  if (!shouldRunQa) {
    return {
      ok: true,
      status: 201,
      campaign_id: camp.id,
      app_package: appPackage,
      qa_triggered: false,
      release: {
        id: release.id,
        version_code: release.version_code,
        version_name: release.version_name,
        apk_r2_key: release.apk_r2_key || null,
        apk_sha256: release.apk_sha256 || null,
        apk_size_bytes: release.apk_size_bytes ?? null
      },
      r2_storage: r2Res,
      qa_category: "automated_device_qa",
      counts_toward_human_testers: false,
      counts_toward_google_play_eligibility: false
    };
  }

  const pickedPool = await pickDefaultIdentitiesForCampaign(env, camp.id, rotCheck.rotation_count);
  const explicitRecipe = (url.searchParams.get("login_recipe_mode") || "").trim() || null;
  const actorUser = buildApiKeyCustomerActor(apiKeyCtx);
  const jobRes = await createV12cQaJob(
    env,
    actorUser,
    {
      campaign_id: camp.id,
      release_id: release.id,
      app_package: appPackage,
      device_id: (url.searchParams.get("device_id") || "").trim() || undefined,
      selection_mode: pickedPool.selectionMode,
      requested_identities: pickedPool.requestedIdentities,
      queue_lane: rotCheck.queue_lane,
      rotation_count: rotCheck.rotation_count,
      lifecycle_policy: (url.searchParams.get("lifecycle_policy") || "patrol_hot_cache").trim(),
      login_recipe_mode: explicitRecipe || pickedPool.defaultLoginRecipeMode || "intent_qa_fixture",
      allow_anonymous_smoke: (url.searchParams.get("allow_anonymous_smoke") || "").trim() === "1",
      idempotency_key: headerIdem || undefined
    },
    { clientIp: ctx.clientIp, requestId: ctx.requestId, nowMs }
  );

  if (!jobRes.ok) {
    if (quotaConsumed) await refundCampaignDailyTriggerQuota(env, camp.id, nowMs);
    return jobRes;
  }

  if (quotaConsumed && (jobRes.idempotent_replay || jobRes.blocked)) {
    await refundCampaignDailyTriggerQuota(env, camp.id, nowMs);
    quotaState = await getCampaignDailyTriggerQuota(env, camp.id, effectiveTier, nowMs);
  }

  return {
    ok: true,
    status: jobRes.idempotent_replay ? 200 : 201,
    idempotent_replay: Boolean(jobRes.idempotent_replay),
    blocked: Boolean(jobRes.blocked),
    qa_triggered: true,
    campaign_id: camp.id,
    app_package: appPackage,
    release: {
      id: release.id,
      version_code: release.version_code,
      version_name: release.version_name,
      apk_r2_key: release.apk_r2_key || null,
      apk_sha256: release.apk_sha256 || null,
      apk_size_bytes: release.apk_size_bytes ?? null
    },
    r2_storage: r2Res,
    job: jobRes.job,
    counts: jobRes.counts,
    quota: quotaState,
    qa_category: "automated_device_qa",
    counts_toward_human_testers: false,
    counts_toward_google_play_eligibility: false
  };
}

/**
 * V12-F (F-04/F-05): Customer Web Console Streaming Binary APK Upload
 * (`PUT /api/app/campaigns/:id/releases/upload-binary`, <= 150 MiB).
 */
export async function customerUploadReleaseBinary(env, user, campaignId, request, ctx = {}) {
  if (!user || !user.id) {
    return { ok: false, status: 401, code: "AUTHENTICATION_REQUIRED", error: "Authentication required." };
  }
  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1").bind(campaignId).first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }
  if (user.role !== "admin" && camp.user_id !== user.id) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "You do not own this campaign." };
  }

  const url = new URL(request.url);
  const autoRunParam = (
    url.searchParams.get("auto_run") ||
    url.searchParams.get("run_qa") ||
    request.headers.get("X-Auto-Run") ||
    ""
  ).trim().toLowerCase();
  const shouldAutoRun = ctx.auto_run === true || autoRunParam === "1" || autoRunParam === "true";

  const rawVCode = url.searchParams.get("version_code") || request.headers.get("X-Version-Code");
  const rawVName = url.searchParams.get("version_name") || request.headers.get("X-Version-Name");
  const vCode = rawVCode !== null && String(rawVCode).trim() !== "" ? Number(rawVCode) : Number(camp.version_code || 1);
  const vName =
    rawVName !== null && String(rawVName).trim() !== ""
      ? String(rawVName).trim()
      : String(camp.version_name || "1.0.0");

  if (!isValidVersionCode(vCode)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_VERSION_CODE",
      error: `version_code must be a positive integer <= ${MAX_VERSION_CODE}.`
    };
  }
  if (!isValidVersionName(vName)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_VERSION_NAME",
      error: `version_name must be a non-empty string up to ${MAX_VERSION_NAME_LEN} chars.`
    };
  }

  let declaredSha = (request.headers.get("X-Apk-Sha256") || url.searchParams.get("apk_sha256") || "")
    .trim()
    .toLowerCase();
  if (declaredSha && !HEX64_RE.test(declaredSha)) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_APK_SHA256",
      error: "X-Apk-Sha256 must be a valid 64-character hex SHA-256 digest."
    };
  }

  const ctRaw = String(request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  if (
    ctRaw &&
    ctRaw !== "application/vnd.android.package-archive" &&
    ctRaw !== "application/octet-stream" &&
    ctRaw !== "application/zip"
  ) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_APK_CONTENT_TYPE",
      error: `Unsupported Content-Type '${ctRaw}' for APK binary upload.`
    };
  }

  let rotCheck = null;
  if (shouldAutoRun) {
    const entitlement = await env.DB.prepare(
      `SELECT id, plan_tier, source_type
       FROM campaign_entitlements
       WHERE campaign_id = ? AND status = 'active' AND source_type IN ('dodo_paid', 'admin_waiver')
       LIMIT 1`
    )
      .bind(camp.id)
      .first();
    if (!entitlement) {
      return {
        ok: false,
        status: 402,
        code: "ENTITLEMENT_REQUIRED",
        error: "Active paid or admin-waived campaign entitlement is required before triggering P780 hardware QA."
      };
    }
    const effectiveTier = entitlement.plan_tier || camp.plan_tier || "standard";
    const requestedLane = (url.searchParams.get("queue_lane") || "L0_express").trim();
    if (!V12D_QUEUE_LANES.includes(requestedLane)) {
      return {
        ok: false,
        status: 422,
        code: "INVALID_QUEUE_LANE",
        error: `queue_lane must be one of: ${V12D_QUEUE_LANES.join(", ")}.`
      };
    }
    const rawRot = url.searchParams.get("rotation_count");
    rotCheck = resolveRotationProfile({
      planTier: effectiveTier,
      requestedRotationCount: rawRot !== null && rawRot.trim() !== "" ? Number(rawRot) : null,
      queueLane: requestedLane,
      isAdmin: user.role === "admin"
    });
    if (!rotCheck.ok) return rotCheck;
  }

  // Fast-path immutability check before streaming when X-Apk-Sha256 is declared
  let release = await env.DB.prepare(
    `SELECT * FROM app_releases
     WHERE campaign_id = ? AND version_code = ? AND version_name = ?
     LIMIT 1`
  )
    .bind(camp.id, vCode, vName)
    .first();

  if (
    release &&
    release.apk_sha256 &&
    declaredSha &&
    String(release.apk_sha256).trim().toLowerCase() !== declaredSha.toLowerCase()
  ) {
    return {
      ok: false,
      status: 409,
      code: "RELEASE_BINARY_IMMUTABLE",
      error: `Release (${vCode} / ${vName}) already has immutable APK digest ${release.apk_sha256}; bump version_code to upload a different binary.`,
      existing_sha256: release.apk_sha256,
      incoming_sha256: declaredSha
    };
  }

  const maxBytes = typeof ctx.maxBinaryApkBytes === "number" ? ctx.maxBinaryApkBytes : MAX_BINARY_APK_BYTES;
  const safeCampSeg = sanitizeR2CampaignSegment(camp.id);
  const streamRes = await streamUploadApkToR2(env, request, {
    maxBytes,
    declaredSha: declaredSha || null,
    stagingKeyPrefix: `apks/${safeCampSeg}/v${vCode}_`,
    contentType: "application/vnd.android.package-archive",
    customMetadata: {
      campaign_id: camp.id,
      app_package: camp.app_package,
      version_code: String(vCode)
    }
  });
  if (!streamRes.ok) return streamRes;

  const stagedKey = streamRes.r2_object_key;
  const observedSha = streamRes.sha256;
  const byteSize = streamRes.byte_size;
  declaredSha = observedSha;

  const nowMs = typeof ctx.nowMs === "number" ? ctx.nowMs : Date.now();
  const nowIso = new Date(nowMs).toISOString();
  release = await env.DB.prepare(
    `SELECT * FROM app_releases
     WHERE campaign_id = ? AND version_code = ? AND version_name = ?
     LIMIT 1`
  )
    .bind(camp.id, vCode, vName)
    .first();

  if (
    release &&
    release.apk_sha256 &&
    String(release.apk_sha256).trim().toLowerCase() !== declaredSha.toLowerCase()
  ) {
    await deleteR2ObjectQuietly(env, stagedKey);
    return {
      ok: false,
      status: 409,
      code: "RELEASE_BINARY_IMMUTABLE",
      error: `Release (${vCode} / ${vName}) already has immutable APK digest ${release.apk_sha256}; bump version_code to upload a different binary.`,
      existing_sha256: release.apk_sha256,
      incoming_sha256: declaredSha
    };
  }

  let finalR2Key = stagedKey;
  try {
    if (!release) {
      const releaseId = randomId("rel_", 10);
      await env.DB.prepare(
        `INSERT INTO app_releases (
           id, campaign_id, app_package, version_name, version_code,
           source_origin, payload_sha256, created_by,
           apk_r2_key, apk_sha256, apk_size_bytes, created_at
         ) VALUES (?, ?, ?, ?, ?, 'customer_web_binary_v12f', ?, ?, ?, ?, ?, ?)`
      )
        .bind(releaseId, camp.id, camp.app_package, vName, vCode, declaredSha, user.id, stagedKey, declaredSha, byteSize, nowIso)
        .run();
      release = await env.DB.prepare("SELECT * FROM app_releases WHERE id = ? LIMIT 1").bind(releaseId).first();
      if (vCode > Number(camp.version_code || 0)) {
        await env.DB.prepare(
          "UPDATE campaigns SET version_code = ?, version_name = ?, updated_at = ? WHERE id = ?"
        )
          .bind(vCode, vName, nowIso, camp.id)
          .run();
      }
    } else {
      let reuseExistingKey = false;
      if (
        release.apk_r2_key &&
        release.apk_sha256 &&
        String(release.apk_sha256).trim().toLowerCase() === declaredSha.toLowerCase()
      ) {
        const r2Check = resolveR2Bucket(env);
        if (r2Check.ok && typeof r2Check.bucket?.head === "function") {
          const existingHead = await r2Check.bucket.head(release.apk_r2_key).catch(() => null);
          if (existingHead) {
            reuseExistingKey = true;
          }
        }
      }
      if (reuseExistingKey) {
        finalR2Key = release.apk_r2_key;
        if (stagedKey !== finalR2Key) {
          await deleteR2ObjectQuietly(env, stagedKey);
        }
      } else {
        await env.DB.prepare(
          `UPDATE app_releases
           SET apk_r2_key = ?, apk_sha256 = ?, apk_size_bytes = ?
           WHERE id = ?`
        )
          .bind(stagedKey, declaredSha, byteSize, release.id)
          .run();
        release = await env.DB.prepare("SELECT * FROM app_releases WHERE id = ? LIMIT 1").bind(release.id).first();
      }
    }
  } catch (err) {
    await deleteR2ObjectQuietly(env, stagedKey);
    throw err;
  }

  const r2Res = {
    ok: true,
    status: 201,
    release_id: release.id,
    apk_r2_key: finalR2Key,
    apk_sha256: declaredSha,
    apk_size_bytes: byteSize,
    storage_ref: `${R2_EVIDENCE_BUCKET_URI_PREFIX}${finalR2Key}`,
    bucket_mode: streamRes.bucket_mode,
    upload_mode: streamRes.upload_mode,
    parts_count: streamRes.parts_count
  };

  if (!shouldAutoRun) {
    return {
      ok: true,
      status: 201,
      campaign_id: camp.id,
      app_package: camp.app_package,
      release: {
        id: release.id,
        version_code: release.version_code,
        version_name: release.version_name,
        apk_r2_key: release.apk_r2_key || null,
        apk_sha256: release.apk_sha256 || null,
        apk_size_bytes: release.apk_size_bytes ?? null
      },
      r2_storage: r2Res
    };
  }

  const pickedPool = await pickDefaultIdentitiesForCampaign(env, camp.id, rotCheck.rotation_count);
  const explicitRecipe = (url.searchParams.get("login_recipe_mode") || "").trim() || null;
  const headerIdem = (request.headers.get("Idempotency-Key") || url.searchParams.get("idempotency_key") || "").trim().slice(0, 128);
  const jobRes = await createV12cQaJob(
    env,
    user,
    {
      campaign_id: camp.id,
      release_id: release.id,
      app_package: camp.app_package,
      device_id: (url.searchParams.get("device_id") || "").trim() || undefined,
      selection_mode: pickedPool.selectionMode,
      requested_identities: pickedPool.requestedIdentities,
      queue_lane: rotCheck.queue_lane,
      rotation_count: rotCheck.rotation_count,
      lifecycle_policy: (url.searchParams.get("lifecycle_policy") || "patrol_hot_cache").trim(),
      login_recipe_mode: explicitRecipe || pickedPool.defaultLoginRecipeMode || "intent_qa_fixture",
      allow_anonymous_smoke: (url.searchParams.get("allow_anonymous_smoke") || "").trim() === "1",
      idempotency_key: headerIdem || undefined
    },
    { clientIp: ctx.clientIp, requestId: ctx.requestId, nowMs }
  );
  if (!jobRes.ok) return jobRes;

  return {
    ok: true,
    status: jobRes.idempotent_replay ? 200 : 201,
    idempotent_replay: Boolean(jobRes.idempotent_replay),
    blocked: Boolean(jobRes.blocked),
    qa_triggered: true,
    campaign_id: camp.id,
    app_package: camp.app_package,
    release: {
      id: release.id,
      version_code: release.version_code,
      version_name: release.version_name,
      apk_r2_key: release.apk_r2_key || null,
      apk_sha256: release.apk_sha256 || null,
      apk_size_bytes: release.apk_size_bytes ?? null
    },
    r2_storage: r2Res,
    job: jobRes.job,
    counts: jobRes.counts,
    qa_category: "automated_device_qa",
    counts_toward_human_testers: false,
    counts_toward_google_play_eligibility: false
  };
}

/**
 * Wave 2 Hardening: Finalize a direct-to-R2 presigned PUT release APK upload via `bucket.head(key)`.
 * Enforces campaign-prefix scoping (P0-12), bounded 64 KiB head/tail ZIP & `.aab` verification,
 * O(1)-RAM SHA-256 verification, release immutability, and deletes invalid staged objects fail-closed.
 */
export async function finalizeUploadedReleaseApk(env, user, campaignId, payload = {}, ctx = {}) {
  if (!user || !user.id) {
    return { ok: false, status: 401, code: "AUTHENTICATION_REQUIRED", error: "Authentication required." };
  }
  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1").bind(campaignId).first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }
  if (user.role !== "admin" && camp.user_id !== user.id) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "You do not own this campaign." };
  }

  const vCode =
    payload.version_code !== undefined && payload.version_code !== null && String(payload.version_code).trim() !== ""
      ? Number(payload.version_code)
      : Number(camp.version_code || 1);
  const vName =
    typeof payload.version_name === "string" && payload.version_name.trim()
      ? payload.version_name.trim()
      : String(camp.version_name || "1.0.0");

  if (!isValidVersionCode(vCode)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_VERSION_CODE",
      error: `version_code must be a positive integer <= ${MAX_VERSION_CODE}.`
    };
  }
  if (!isValidVersionName(vName)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_VERSION_NAME",
      error: `version_name must be a non-empty string up to ${MAX_VERSION_NAME_LEN} chars.`
    };
  }

  const rawKey = String(payload.object_key || payload.r2_object_key || payload.apk_r2_key || "").trim();
  if (!rawKey) {
    return { ok: false, status: 400, code: "OBJECT_KEY_REQUIRED", error: "object_key is required." };
  }
  const cleanKey = rawKey.replace(/^\/+/, "");
  const expectedPrefix = `apks/${sanitizeR2CampaignSegment(camp.id)}/`;
  if (
    !cleanKey.startsWith(expectedPrefix) ||
    !cleanKey.endsWith(".apk") ||
    cleanKey.includes("..") ||
    cleanKey.includes("\\") ||
    !/^[A-Za-z0-9/._-]{1,256}$/.test(cleanKey)
  ) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN_OBJECT_KEY",
      error: "Uploaded object_key must be scoped strictly under this campaign's R2 APK prefix."
    };
  }

  const declaredSha = String(payload.apk_sha256 || payload.sha256 || "").trim().toLowerCase();
  if (declaredSha && !HEX64_RE.test(declaredSha)) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_APK_SHA256",
      error: "apk_sha256 must be a valid 64-character hex SHA-256 digest."
    };
  }

  const r2 = resolveR2Bucket(env);
  if (!r2.ok) return r2;
  const { bucket, mode } = r2;

  const head = typeof bucket.head === "function" ? await bucket.head(cleanKey) : await bucket.get(cleanKey);
  if (!head) {
    return {
      ok: false,
      status: 404,
      code: "APK_OBJECT_MISSING_IN_R2",
      error: "Uploaded APK object was not found in R2 storage."
    };
  }

  const byteSize = Number(head.size ?? 0);
  if (!Number.isFinite(byteSize) || byteSize <= 0) {
    await deleteR2ObjectQuietly(env, cleanKey);
    return { ok: false, status: 400, code: "EMPTY_APK_BYTES", error: "Uploaded APK object cannot be empty." };
  }
  const maxBytes = typeof ctx.maxBinaryApkBytes === "number" ? ctx.maxBinaryApkBytes : MAX_BINARY_APK_BYTES;
  if (byteSize > maxBytes) {
    await deleteR2ObjectQuietly(env, cleanKey);
    return {
      ok: false,
      status: 413,
      code: "APK_TOO_LARGE",
      error: `Uploaded APK exceeds limit of ${maxBytes} bytes.`
    };
  }

  // Bounded 64 KiB head + 64 KiB tail ZIP & `.aab` verification when bucket.get is available
  if (typeof bucket.get === "function") {
    const headObj = await bucket.get(cleanKey, { range: { offset: 0, length: Math.min(byteSize, 65536) } });
    if (headObj) {
      const headBytes = new Uint8Array(await headObj.arrayBuffer());
      let tailBytes = null;
      if (byteSize > 65536) {
        if (headBytes.byteLength === byteSize) {
          tailBytes = headBytes.subarray(byteSize - 65536);
        } else {
          const tailObj = await bucket.get(cleanKey, { range: { suffix: 65536 } });
          if (tailObj) {
            tailBytes = new Uint8Array(await tailObj.arrayBuffer());
          }
        }
      }
      const apkCheck = validateApkHeadTail(headBytes, tailBytes, byteSize);
      if (!apkCheck.ok) {
        await deleteR2ObjectQuietly(env, cleanKey);
        return apkCheck;
      }
    }
  }

  let r2Sha = null;
  if (head.checksums?.sha256) {
    const csHex = arrayBufferToHex(head.checksums.sha256);
    if (csHex && HEX64_RE.test(csHex)) r2Sha = csHex.toLowerCase();
  }
  if (!r2Sha && typeof head.customMetadata?.sha256 === "string" && HEX64_RE.test(head.customMetadata.sha256.trim())) {
    r2Sha = head.customMetadata.sha256.trim().toLowerCase();
  }

  if (r2Sha && declaredSha && r2Sha !== declaredSha) {
    await deleteR2ObjectQuietly(env, cleanKey);
    return {
      ok: false,
      status: 422,
      code: "APK_SHA256_MISMATCH",
      error: `APK SHA-256 mismatch: expected ${declaredSha}, observed ${r2Sha}.`,
      expected_sha256: declaredSha,
      observed_sha256: r2Sha
    };
  }

  let resolvedSha = r2Sha || null;
  if (!resolvedSha && typeof bucket.get === "function") {
    const fullObj = await bucket.get(cleanKey);
    if (fullObj) {
      if (fullObj.body && typeof fullObj.body.getReader === "function") {
        const hasher = createStreamingSha256();
        const reader = fullObj.body.getReader();
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
            await hasher.update(chunk);
          }
          resolvedSha = await hasher.digestHex();
        } catch (err) {
          await hasher.abort();
          throw err;
        } finally {
          try {
            reader.releaseLock();
          } catch {
            // ignore
          }
        }
      } else {
        resolvedSha = await sha256BytesHex(new Uint8Array(await fullObj.arrayBuffer()));
      }
    }
  }

  if (!resolvedSha && declaredSha) {
    resolvedSha = declaredSha;
  }
  if (declaredSha && resolvedSha && declaredSha !== resolvedSha) {
    await deleteR2ObjectQuietly(env, cleanKey);
    return {
      ok: false,
      status: 422,
      code: "APK_SHA256_MISMATCH",
      error: `APK SHA-256 mismatch: expected ${declaredSha}, computed ${resolvedSha}.`,
      expected_sha256: declaredSha,
      observed_sha256: resolvedSha
    };
  }

  const nowMs = typeof ctx.nowMs === "number" ? ctx.nowMs : Date.now();
  const nowIso = new Date(nowMs).toISOString();

  let release = await env.DB.prepare(
    `SELECT * FROM app_releases
     WHERE campaign_id = ? AND version_code = ? AND version_name = ?
     LIMIT 1`
  )
    .bind(camp.id, vCode, vName)
    .first();

  if (
    release &&
    release.apk_sha256 &&
    resolvedSha &&
    String(release.apk_sha256).trim().toLowerCase() !== resolvedSha.toLowerCase()
  ) {
    if (cleanKey !== release.apk_r2_key) {
      await deleteR2ObjectQuietly(env, cleanKey);
    }
    return {
      ok: false,
      status: 409,
      code: "RELEASE_BINARY_IMMUTABLE",
      error: `Release (${vCode} / ${vName}) already has immutable APK digest ${release.apk_sha256}; bump version_code to upload a different binary.`,
      existing_sha256: release.apk_sha256,
      incoming_sha256: resolvedSha
    };
  }

  if (!release) {
    const releaseId = randomId("rel_", 10);
    await env.DB.prepare(
      `INSERT INTO app_releases (
         id, campaign_id, app_package, version_name, version_code,
         source_origin, payload_sha256, created_by,
         apk_r2_key, apk_sha256, apk_size_bytes, created_at
       ) VALUES (?, ?, ?, ?, ?, 'direct_r2_presigned_v12w2', ?, ?, ?, ?, ?, ?)`
    )
      .bind(releaseId, camp.id, camp.app_package, vName, vCode, resolvedSha, user.id, cleanKey, resolvedSha, byteSize, nowIso)
      .run();
    release = await env.DB.prepare("SELECT * FROM app_releases WHERE id = ? LIMIT 1").bind(releaseId).first();
    if (vCode > Number(camp.version_code || 0)) {
      await env.DB.prepare(
        "UPDATE campaigns SET version_code = ?, version_name = ?, updated_at = ? WHERE id = ?"
      )
        .bind(vCode, vName, nowIso, camp.id)
        .run();
    }
  } else {
    await env.DB.prepare(
      `UPDATE app_releases
       SET apk_r2_key = ?, apk_sha256 = COALESCE(?, apk_sha256), apk_size_bytes = ?
       WHERE id = ?`
    )
      .bind(cleanKey, resolvedSha, byteSize, release.id)
      .run();
    release = await env.DB.prepare("SELECT * FROM app_releases WHERE id = ? LIMIT 1").bind(release.id).first();
  }

  return {
    ok: true,
    status: 201,
    campaign_id: camp.id,
    app_package: camp.app_package,
    release: {
      id: release.id,
      version_code: release.version_code,
      version_name: release.version_name,
      apk_r2_key: release.apk_r2_key || null,
      apk_sha256: release.apk_sha256 || null,
      apk_size_bytes: release.apk_size_bytes ?? null
    },
    r2_storage: {
      ok: true,
      status: 201,
      release_id: release.id,
      apk_r2_key: cleanKey,
      apk_sha256: release.apk_sha256 || resolvedSha,
      apk_size_bytes: byteSize,
      storage_ref: `${R2_EVIDENCE_BUCKET_URI_PREFIX}${cleanKey}`,
      bucket_mode: mode,
      upload_mode: "r2_presigned_direct"
    }
  };
}

function extractStackLinesAndRefs(text) {
  const clean = redactV12cText(String(text || ""), 4000);
  if (!clean) return { lines: [], refs: [] };
  const lines = [];
  const refs = new Set();
  for (const rawLine of clean.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (
      /Exception|Error:|FATAL EXCEPTION|ANR in|Caused by:|^\s*at\s+[A-Za-z0-9_.$]+|SIGSEGV|SIGABRT|NullPointer|IllegalState|OutOfMemory/i.test(
        line
      )
    ) {
      lines.push(redactString(line, 260));
      let m;
      STACK_REF_RE.lastIndex = 0;
      while ((m = STACK_REF_RE.exec(line)) !== null) {
        if (m[1]) refs.add(m[1]);
      }
    }
  }
  return { lines: lines.slice(0, 60), refs: Array.from(refs) };
}

export async function agentGetQaJobDiagnostics(env, apiKeyCtx, jobId, ctx = {}) {
  const scopeCheck = assertApiKeyScopes(apiKeyCtx, "agent:campaign:read");
  if (!scopeCheck.ok) return scopeCheck;

  const actorUser = buildApiKeyCustomerActor(apiKeyCtx);
  const detail = await getOwnerQaJobDetail(env, actorUser, jobId);
  if (!detail.ok) return detail;

  // Enforce campaign-scoped API key restriction
  if (apiKeyCtx.campaign_id && detail.job?.campaign_id !== apiKeyCtx.campaign_id) {
    return {
      ok: false,
      status: 403,
      code: "CAMPAIGN_SCOPE_MISMATCH",
      error: "API key is not authorized for the campaign owning this QA job."
    };
  }

  // Enrich artifact rows with R2 backend info from D1
  const artRowsRes = await env.DB.prepare(
    `SELECT a.id, a.run_id, a.kind, a.storage_ref, a.sha256, a.byte_size, a.redacted,
            a.artifact_status, a.case_id, a.opaque_id, a.r2_object_key, a.content_type,
            a.storage_backend, a.created_at
     FROM qa_artifacts a
     JOIN qa_runs r ON r.id = a.run_id
     WHERE r.job_id = ?
     ORDER BY a.created_at DESC`
  )
    .bind(detail.job.id)
    .all();
  const cleanOrigin = typeof ctx.origin === "string" ? ctx.origin.replace(/\/+$/, "") : "";
  const artifacts = (artRowsRes.results || []).map((a) => {
    const isR2Present = a.storage_backend === "r2_object" && Boolean(a.r2_object_key) && Number(a.redacted) === 1 && a.artifact_status === "present";
    const rawPath = isR2Present ? `/api/v1/agent/artifacts/${encodeURIComponent(a.id)}/raw` : null;
    const downloadUrl = rawPath ? (cleanOrigin ? `${cleanOrigin}${rawPath}` : rawPath) : null;
    return {
      id: a.id,
      run_id: a.run_id,
      kind: a.kind,
      sha256: a.sha256,
      byte_size: Number(a.byte_size || 0),
      redacted: Number(a.redacted) === 1,
      artifact_status: a.artifact_status,
      case_id: a.case_id || null,
      opaque_id: a.opaque_id || null,
      storage_backend: a.storage_backend || "local_ref",
      r2_object_key: a.r2_object_key || null,
      content_type: a.content_type || null,
      raw_path: rawPath,
      download_url: downloadUrl,
      created_at: a.created_at
    };
  });
  const screenshots = artifacts
    .filter((a) => a.kind === "screenshot" && a.artifact_status === "present" && Boolean(a.download_url))
    .map((a) => ({
      artifact_id: a.id,
      run_id: a.run_id,
      opaque_id: a.opaque_id,
      case_id: a.case_id,
      sha256: a.sha256,
      byte_size: a.byte_size,
      content_type: a.content_type || "image/png",
      raw_path: a.raw_path,
      download_url: a.download_url,
      created_at: a.created_at
    }));

  // Compute honest vitals strictly from measured DB observations (NEVER fabricate values — INV-01)
  const latestRun = (detail.runs || [])[0] || null;
  let sessionLeakDeltaMb = null;
  let coldStartMs = null;
  let observedRamPssMb = latestRun?.ram_pss_mb ?? null;
  let observedJankPct = latestRun?.jank_pct ?? null;

  const crashLines = [];
  const fileRefs = new Set();

  const collectText = (txt) => {
    const { lines, refs } = extractStackLinesAndRefs(txt);
    for (const l of lines) {
      if (crashLines.length < 80 && !crashLines.includes(l)) crashLines.push(l);
    }
    for (const r of refs) fileRefs.add(r);
  };

  if (detail.job?.last_error_message) {
    collectText(detail.job.last_error_message);
  }

  for (const c of detail.case_results || []) {
    if (c.actual_summary) collectText(c.actual_summary);
    if (c.metrics && typeof c.metrics === "object") {
      if (Number.isFinite(Number(c.metrics.session_leak_delta_mb)) && sessionLeakDeltaMb === null) {
        sessionLeakDeltaMb = Number(c.metrics.session_leak_delta_mb);
      }
      if (Number.isFinite(Number(c.metrics.cold_start_ms)) && coldStartMs === null) {
        coldStartMs = Number(c.metrics.cold_start_ms);
      }
      if (Number.isFinite(Number(c.metrics.ram_pss_mb)) && observedRamPssMb === null) {
        observedRamPssMb = Number(c.metrics.ram_pss_mb);
      }
      if (Number.isFinite(Number(c.metrics.jank_pct)) && observedJankPct === null) {
        observedJankPct = Number(c.metrics.jank_pct);
      }
      if (typeof c.metrics.crash_stacktrace === "string") {
        collectText(c.metrics.crash_stacktrace);
      }
    }
  }

  // Pull redacted crash/logcat snippets from R2 when present (including P780 `scoped_logcat`)
  const r2 = resolveR2Bucket(env);
  const bucket = r2.ok ? r2.bucket : null;
  let uiXmlExcerpt = null;
  for (const art of artifacts) {
    if (!bucket || !art.redacted || art.storage_backend !== "r2_object" || !art.r2_object_key) continue;
    const isLogKind = ["logcat", "scoped_logcat", "crash_log", "anr_trace", "stacktrace", "log"].includes(art.kind);
    const isUiKind = art.kind === "ui_xml";
    if (!isLogKind && !isUiKind) continue;
    try {
      const obj = await bucket.get(art.r2_object_key);
      if (!obj) continue;
      const text = await obj.text();
      if (isLogKind) {
        collectText(text);
      } else if (isUiKind && !uiXmlExcerpt) {
        uiXmlExcerpt = redactV12cText(text, 2000);
      }
    } catch {
      // Non-fatal: artifact metadata + sha256 remain intact
    }
  }

  const aiFixHints = [];
  if (Number(latestRun?.crash_count || 0) > 0 || crashLines.length > 0) {
    aiFixHints.push(
      fileRefs.size > 0
        ? `Inspect failing call sites referenced in crash stacktrace: ${Array.from(fileRefs).join(", ")}.`
        : "Inspect the redacted crash_stacktraces lines and verify null-safety and lifecycle state handling on cold launch."
    );
  }
  if (Number(latestRun?.anr_count || 0) > 0) {
    aiFixHints.push("ANR observed on physical TINNO P780: move blocking disk/network calls off the main UI thread.");
  }
  if (sessionLeakDeltaMb !== null && sessionLeakDeltaMb > 30) {
    aiFixHints.push(`Memory growth delta (${sessionLeakDeltaMb} MB) observed across account switches: clear caches/listeners on logout.`);
  }
  if (observedJankPct !== null && observedJankPct > 5) {
    aiFixHints.push(`Elevated janky frames (${observedJankPct}%) observed on P780: reduce main-thread layout/recomposition work.`);
  }

  return {
    ok: true,
    status: 200,
    job_id: detail.job.id,
    campaign_id: detail.job.campaign_id,
    app_package: detail.job.app_package,
    job_status: detail.job.status,
    aggregate_outcome: detail.job.aggregate_outcome,
    queue_lane: detail.job.queue_lane,
    rotation_count: detail.job.rotation_count,
    qa_category: "automated_device_qa",
    counts_toward_human_testers: false,
    counts_toward_google_play_eligibility: false,
    ram_pss_mb: observedRamPssMb,
    session_leak_delta_mb: sessionLeakDeltaMb,
    jank_pct: observedJankPct,
    crash_count: latestRun?.crash_count ?? null,
    anr_count: latestRun?.anr_count ?? null,
    cold_start_ms: coldStartMs,
    vitals: {
      ram_pss_mb: observedRamPssMb,
      ram_status: latestRun?.ram_status || "not_measured",
      session_leak_delta_mb: sessionLeakDeltaMb,
      jank_pct: observedJankPct,
      jank_status: latestRun?.jank_status || "not_measured",
      crash_count: latestRun?.crash_count ?? null,
      crash_status: latestRun?.crash_status || "not_measured",
      anr_count: latestRun?.anr_count ?? null,
      anr_status: latestRun?.anr_status || "not_measured",
      cold_start_ms: coldStartMs
    },
    crash_stacktraces: crashLines,
    file_references: Array.from(fileRefs),
    ui_xml_excerpt: uiXmlExcerpt,
    ai_fix_hints: aiFixHints,
    identity_counts: detail.identity_counts,
    identities: detail.identities,
    cases: detail.case_results,
    runs: detail.runs,
    screenshots,
    artifacts
  };
}

export async function agentListCampaignArtifacts(env, apiKeyCtx, campaignId, opts = {}) {
  const scopeCheck = assertApiKeyScopes(apiKeyCtx, "agent:campaign:read");
  if (!scopeCheck.ok) return scopeCheck;
  const actorUser = buildApiKeyCustomerActor(apiKeyCtx);
  return listCampaignArtifacts(env, actorUser, campaignId, {
    kind: opts.kind || null,
    limit: opts.limit || 100,
    origin: opts.origin || "",
    routePrefix: "/api/v1/agent/artifacts",
    scopedCampaignId: apiKeyCtx.campaign_id || null
  });
}

export async function agentFetchArtifactRaw(env, apiKeyCtx, artifactId) {
  const scopeCheck = assertApiKeyScopes(apiKeyCtx, "agent:campaign:read");
  if (!scopeCheck.ok) return scopeCheck;
  const actorUser = buildApiKeyCustomerActor(apiKeyCtx);
  return fetchArtifactRawForTenant(env, actorUser, artifactId, {
    scopedCampaignId: apiKeyCtx.campaign_id || null
  });
}

// ============================================================================
// 4. Shared Agent Helpers (Used by MCP Server WP-E2 & Production Flow)
// ============================================================================

export async function agentCheckPlaySetup(env, apiKeyCtx, input = {}, fetchFn = globalThis.fetch, ctx = {}) {
  const scopeCheck = assertApiKeyScopes(apiKeyCtx, "agent:campaign:write");
  if (!scopeCheck.ok) return scopeCheck;

  const campRes = await resolveScopedCampaignForApiKey(
    env,
    apiKeyCtx,
    input.campaign_id,
    input.app_package
  );
  if (!campRes.ok) return campRes;
  const camp = campRes.campaign;
  const actorUser = buildApiKeyCustomerActor(apiKeyCtx);
  const optInUrl =
    typeof input.play_optin_url === "string" && input.play_optin_url.trim()
      ? input.play_optin_url.trim()
      : camp.play_optin_url || canonicalPlayOptInUrl(camp.app_package);

  const preflight = await runPreflightCheck(
    env,
    actorUser,
    {
      campaign_id: camp.id,
      app_package: camp.app_package,
      play_optin_url: optInUrl
    },
    fetchFn
  );
  if (!preflight.ok) return preflight;

  return {
    ok: true,
    status: 200,
    campaign_id: camp.id,
    app_package: camp.app_package,
    google_group_to_add: camp.google_group || "gootester-community@googlegroups.com",
    play_optin_url: optInUrl,
    preflight
  };
}

export async function agentListFeedbackAndBugs(env, apiKeyCtx, input = {}, ctx = {}) {
  const scopeCheck = assertApiKeyScopes(apiKeyCtx, "agent:campaign:read");
  if (!scopeCheck.ok) return scopeCheck;

  const campRes = await resolveScopedCampaignForApiKey(
    env,
    apiKeyCtx,
    input.campaign_id,
    input.app_package
  );
  if (!campRes.ok) return campRes;
  const camp = campRes.campaign;
  const unresolvedOnly = input.unresolved_only === true;

  const [v12bFbRes, v12aFbRes, failedCasesRes] = await Promise.all([
    env.DB.prepare(
      `SELECT id, release_id, participant_alias, severity, category, body, provenance, status, customer_note, observed_at, created_at
       FROM v12b_tester_feedback
       WHERE campaign_id = ? AND status != 'redacted'
       ORDER BY observed_at DESC
       LIMIT 50`
    )
      .bind(camp.id)
      .all()
      .catch(() => ({ results: [] })),
    env.DB.prepare(
      `SELECT id, pseudonym_alias, release_id, task_attempted, observed_behavior, severity, content, issue_status, fix_release_id, developer_note, provenance, created_at
       FROM tester_feedback
       WHERE campaign_id = ? AND provenance != 'legacy_unverified'
       ORDER BY created_at DESC
       LIMIT 50`
    )
      .bind(camp.id)
      .all()
      .catch(() => ({ results: [] })),
    env.DB.prepare(
      `SELECT c.id, c.job_id, c.case_id, c.severity, c.outcome, c.expected_summary, c.actual_summary, c.created_at
       FROM qa_case_results c
       JOIN qa_jobs j ON j.id = c.job_id
       WHERE j.campaign_id = ? AND c.outcome IN ('assertion_failed', 'app_crash', 'anr', 'infra_failure', 'timeout', 'blocked')
       ORDER BY c.created_at DESC
       LIMIT 50`
    )
      .bind(camp.id)
      .all()
      .catch(() => ({ results: [] }))
  ]);

  const humanFeedback = [];
  for (const r of v12bFbRes.results || []) {
    const st = String(r.status || "open").toLowerCase();
    if (unresolvedOnly && st === "resolved") continue;
    humanFeedback.push({
      id: r.id,
      source: "human_tester_v12b",
      tester_alias: r.participant_alias || "Consented Tester",
      severity: r.severity || "minor",
      category: r.category || "general",
      summary: redactString(r.body || "", 300),
      detail: redactString(r.body || "", 800),
      release_id: r.release_id || null,
      status: st,
      developer_note: r.customer_note ? redactString(r.customer_note, 400) : null,
      provenance: r.provenance || "human_attested",
      observed_at: r.observed_at || r.created_at
    });
  }
  for (const r of v12aFbRes.results || []) {
    const st = String(r.issue_status || "open").toLowerCase();
    if (unresolvedOnly && ["fixed", "wont_fix"].includes(st)) continue;
    humanFeedback.push({
      id: r.id,
      source: "human_tester_v12a",
      tester_alias: r.pseudonym_alias || "Consented Tester",
      severity: r.severity || "medium",
      category: r.task_attempted || "functional",
      summary: redactString(r.observed_behavior || r.content || "", 300),
      detail: redactString(r.content || "", 800),
      release_id: r.release_id || null,
      fix_release_id: r.fix_release_id || null,
      status: st,
      developer_note: r.developer_note ? redactString(r.developer_note, 400) : null,
      provenance: r.provenance || "tester_attested",
      observed_at: r.created_at
    });
  }

  const p780HardwareBugs = (failedCasesRes.results || []).map((c) => ({
    id: c.id,
    job_id: c.job_id,
    case_id: c.case_id,
    severity: c.severity,
    outcome: c.outcome,
    expected_summary: redactV12cText(c.expected_summary || "", 240),
    actual_summary: redactV12cText(c.actual_summary || "", 400),
    created_at: c.created_at,
    counts_toward_human_testers: false
  }));

  return {
    ok: true,
    status: 200,
    campaign_id: camp.id,
    app_package: camp.app_package,
    unresolved_only: unresolvedOnly,
    human_tester_feedback: humanFeedback,
    p780_hardware_bugs: p780HardwareBugs,
    counts: {
      human_feedback_count: humanFeedback.length,
      p780_bug_count: p780HardwareBugs.length
    }
  };
}

export async function agentGet14DayProgress(env, apiKeyCtx, input = {}, ctx = {}) {
  const scopeCheck = assertApiKeyScopes(apiKeyCtx, "agent:campaign:read");
  if (!scopeCheck.ok) return scopeCheck;

  const campRes = await resolveScopedCampaignForApiKey(
    env,
    apiKeyCtx,
    input.campaign_id,
    input.app_package
  );
  if (!campRes.ok) return campRes;
  const camp = campRes.campaign;

  const [humanSummary, serviceClock, activeEntitlement] = await Promise.all([
    computeHumanSummaryDTO(env, camp.id).catch(() => null),
    computeServiceClockDTO(env, camp.id).catch(() => null),
    env.DB.prepare(
      `SELECT id, source_type, plan_tier
       FROM campaign_entitlements
       WHERE campaign_id = ? AND status = 'active' AND source_type IN ('dodo_paid', 'admin_waiver')
       LIMIT 1`
    )
      .bind(camp.id)
      .first()
      .catch(() => null)
  ]);

  const missingPrerequisites = [];
  const isEntitled =
    camp.payment_status === "paid" ||
    camp.payment_status === "waived_admin" ||
    Boolean(activeEntitlement);
  if (!isEntitled) {
    missingPrerequisites.push("campaign_payment_or_promo_activation");
  }
  const isSetupReady =
    camp.setup_state === "ready_for_recruitment" ||
    Number(camp.group_confirmed) === 1;
  if (Number(camp.group_confirmed) !== 1 && camp.setup_state !== "ready_for_recruitment") {
    missingPrerequisites.push("play_console_google_group_confirmation");
  }
  if (!isSetupReady && camp.preflight_status !== "reachable") {
    missingPrerequisites.push("play_optin_url_reachability_check");
  }

  const observedHumanOptIns =
    humanSummary?.ok
      ? (humanSummary.verified_source_count ?? humanSummary.reported_opt_in_count ?? camp.testers_opted_in ?? 0)
      : (camp.testers_opted_in ?? 0);
  const optedIn = Number(observedHumanOptIns || 0);
  const targetTesters = Number(
    humanSummary?.target_count ??
    humanSummary?.target_testers ??
    (PLAN_CATALOG_V12[camp.plan_tier]?.target_testers || 12)
  );
  if (optedIn < targetTesters) {
    missingPrerequisites.push(`human_tester_optins (${optedIn}/${targetTesters})`);
  }

  return {
    ok: true,
    status: 200,
    campaign_id: camp.id,
    app_package: camp.app_package,
    plan_tier: camp.plan_tier,
    status_label: camp.status,
    payment_status: camp.payment_status,
    entitled: isEntitled,
    service_clock: serviceClock?.service_clock || null,
    google_clock: serviceClock?.google_clock || null,
    human_tester_summary: humanSummary?.ok ? humanSummary : {
      target_count: targetTesters,
      reported_opt_in_count: optedIn,
      opted_in_count: optedIn,
      target_testers: targetTesters
    },
    missing_prerequisites: missingPrerequisites,
    production_approval_guaranteed: false,
    automated_runs_count_as_human_testers: false
  };
}
