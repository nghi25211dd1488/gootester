/**
 * src/lib/hardware_queue.js — GOOtester V12 Worker Protocol v2, Device Trust & Atomic Lease Queue
 * -----------------------------------------------------------------------------------------------
 * Enforces WP5 + Q01–Q09 invariants:
 * - Versioned Worker Signed Protocol v2 (shared byte-for-byte with Python `agent/cloud_daemon.py`).
 * - Per-device credentials verified against `registered_devices.secret_hash` + `WORKER_DEVICE_KEYS_JSON`
 *   (ZERO shared fallback secret; legacy v1 endpoints refused with HTTP 426 LEGACY_PROTOCOL_DISABLED).
 * - Anti-replay: 60s timestamp skew limit + atomic `(device_id, nonce)` insert in `worker_nonces`.
 * - Atomic single-claim lease via conditional UPDATE (`changes === 1`).
 * - Bounded lease renewal (default max runtime 15 minutes from `lease_started_at`).
 * - Bound completion validation (`job_id`, `device_id`, `campaign_id`, `release_id`, `attempt_no`, `lease_token`, non-expired).
 * - Idempotent duplicate completion vs `409 STALE_OR_CONFLICTING_COMPLETION`.
 * - Watchdog bounded exponential backoff + honest `dead_letter` on `MAX_ATTEMPTS_EXHAUSTED` (zero fake hot-spare failover).
 */

import {
  evaluateRunEvidence,
  isValidAndroidPackage,
  parseUtcMs,
  randomId,
  sha256Hex,
  MAX_CONCURRENT_CAMPAIGN_JOBS,
} from "./evidence_qa.js";
import {
  V12D_PROTECTED_RESIDENT_PACKAGES,
  computeJobIdentityAggregation,
  getCompletedIdentitiesForJob,
  getV12cEngineConfig,
  persistAttemptIdentityCheckpoint,
  recordDeviceHealthEvent,
  verifyV12cArtifacts,
} from "./hardware_v12c.js";
import {
  DEFAULT_ACCOUNT_COOLDOWN_SEC,
  V12D_QUARANTINE_REASONS,
  extendAccountLeasesForJob,
  leaseAccountsForJob,
  quarantineAccountAndFailover,
  releaseAccountLease,
  releaseAccountLeasesForJob,
  sweepExpiredAccountLeasesAndCooldowns,
} from "./account_pool_v12d.js";
import { logStructured } from "./crypto_utils.js";
import {
  MAX_R2_ARTIFACT_BYTES,
  downloadVerifiedApkFromR2,
  fetchApkMetadataForWorker,
  uploadRedactedArtifactToR2,
} from "./r2_storage_v12d.js";
import { dispatchWebhookEvent } from "./webhooks_v12f.js";
import {
  enforcePlanAutoStopSweep,
  resolveCampaignPlanRules,
} from "./testing_orchestrator.js";

export const V12D_WFQ_LANE_QUOTAS = Object.freeze({
  L0_express: Object.freeze({ weight: 0.50, base_score: 300, target_accounts: 1 }),
  L1_standard: Object.freeze({ weight: 0.35, base_score: 200, target_accounts: 3 }),
  L2_deep: Object.freeze({ weight: 0.15, base_score: 100, target_accounts: 20 }),
});

const VALID_HOT_CACHE_POLICIES = new Set(["patrol_hot_cache", "one_off_uninstall", "resident_no_install"]);
const VALID_HOT_CACHE_STATUSES = new Set(["cached", "evicted", "uninstalled"]);
const HOT_CACHE_SHA256_RE = /^[0-9a-f]{64}$/;

/**
 * Returns `true` if `packageName` matches an inviolable protected resident package or prefix.
 */
export function isProtectedResidentPackage(packageName) {
  const pkg = typeof packageName === "string" ? packageName.trim() : "";
  if (!pkg) return false;
  for (const rule of V12D_PROTECTED_RESIDENT_PACKAGES) {
    if (rule.endsWith(".*")) {
      const prefix = rule.slice(0, -1);
      if (pkg.startsWith(prefix)) return true;
    } else if (pkg === rule) {
      return true;
    }
  }
  return false;
}

/**
 * V12-D — Mirror on-device 15-app hybrid hot-cache snapshot into D1 `qa_hot_cache_packages`.
 * - Accepts an array of entries (`body.hot_cache_packages`) or `{ entries: [...] }`
 *   (matching `DeviceHotCacheManager.get_hot_cache_summary()`).
 * - Strictly ignores any package in `V12D_PROTECTED_RESIDENT_PACKAGES` (never tracked as evictable).
 * - Upserts reported entries and transitions previously `cached` rows missing from the reported
 *   snapshot to `status = 'evicted'` with `evicted_at = nowIso`.
 * - Non-fatal on pre-0007 databases where `qa_hot_cache_packages` does not yet exist.
 */
export async function syncDeviceHotCachePackages(env, deviceId, rawHotCacheInput, nowIso) {
  if (!rawHotCacheInput) return null;
  let entries = null;
  if (Array.isArray(rawHotCacheInput)) {
    entries = rawHotCacheInput;
  } else if (typeof rawHotCacheInput === "object" && Array.isArray(rawHotCacheInput.entries)) {
    entries = rawHotCacheInput.entries;
  }
  if (!entries) return null;

  const MAX_SYNC_ENTRIES = 30;
  const bounded = entries.slice(0, MAX_SYNC_ENTRIES);
  const normalizedByPkg = new Map();
  let skippedProtected = 0;
  let skippedInvalid = 0;

  for (const raw of bounded) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      skippedInvalid += 1;
      continue;
    }
    const rawPkg =
      typeof raw.app_package === "string"
        ? raw.app_package.trim()
        : typeof raw.package_name === "string"
          ? raw.package_name.trim()
          : "";
    if (!rawPkg || rawPkg.length > 160 || !isValidAndroidPackage(rawPkg)) {
      skippedInvalid += 1;
      continue;
    }
    if (isProtectedResidentPackage(rawPkg)) {
      skippedProtected += 1;
      continue;
    }

    const vCodeNum = Number(raw.version_code);
    const versionCode = Number.isInteger(vCodeNum) && vCodeNum > 0 ? vCodeNum : null;

    const rawSha = typeof raw.apk_sha256 === "string" ? raw.apk_sha256.trim().toLowerCase() : "";
    const apkSha256 = HOT_CACHE_SHA256_RE.test(rawSha) ? rawSha : null;

    const installedByDaemon = raw.installed_by_daemon === false || raw.installed_by_daemon === 0 ? 0 : 1;

    const policyRaw = typeof raw.lifecycle_policy === "string" ? raw.lifecycle_policy.trim() : "";
    const lifecyclePolicy = VALID_HOT_CACHE_POLICIES.has(policyRaw) ? policyRaw : "patrol_hot_cache";

    const statusRaw = typeof raw.status === "string" ? raw.status.trim() : "";
    const status = VALID_HOT_CACHE_STATUSES.has(statusRaw) ? statusRaw : "cached";

    const hitNum = Number(raw.hit_count);
    const hitCount = Number.isInteger(hitNum) && hitNum >= 0 ? hitNum : 0;

    const installedAt =
      typeof raw.installed_at === "string" && raw.installed_at.trim()
        ? raw.installed_at.trim().slice(0, 64)
        : nowIso;
    const lastUsedAt =
      typeof raw.last_used_at === "string" && raw.last_used_at.trim()
        ? raw.last_used_at.trim().slice(0, 64)
        : nowIso;
    const evictedAt =
      status === "cached"
        ? null
        : typeof raw.evicted_at === "string" && raw.evicted_at.trim()
          ? raw.evicted_at.trim().slice(0, 64)
          : nowIso;

    normalizedByPkg.set(rawPkg, {
      app_package: rawPkg,
      version_code: versionCode,
      apk_sha256: apkSha256,
      installed_by_daemon: installedByDaemon,
      lifecycle_policy: lifecyclePolicy,
      status,
      hit_count: hitCount,
      installed_at: installedAt,
      last_used_at: lastUsedAt,
      evicted_at: evictedAt,
    });
  }

  try {
    const existingRes = await env.DB.prepare(
      `SELECT app_package, status
       FROM qa_hot_cache_packages
       WHERE device_id = ?`
    )
      .bind(deviceId)
      .all();
    const existingRows = existingRes.results || [];

    const stmts = [];
    for (const entry of normalizedByPkg.values()) {
      stmts.push(
        env.DB.prepare(
          `INSERT INTO qa_hot_cache_packages (
             id, device_id, app_package, version_code, apk_sha256,
             installed_by_daemon, lifecycle_policy, status, hit_count,
             installed_at, last_used_at, evicted_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(device_id, app_package) DO UPDATE SET
             version_code = COALESCE(excluded.version_code, qa_hot_cache_packages.version_code),
             apk_sha256 = COALESCE(excluded.apk_sha256, qa_hot_cache_packages.apk_sha256),
             installed_by_daemon = excluded.installed_by_daemon,
             lifecycle_policy = excluded.lifecycle_policy,
             status = excluded.status,
             hit_count = excluded.hit_count,
             last_used_at = excluded.last_used_at,
             evicted_at = excluded.evicted_at`
        ).bind(
          randomId("hcp_", 10),
          deviceId,
          entry.app_package,
          entry.version_code,
          entry.apk_sha256,
          entry.installed_by_daemon,
          entry.lifecycle_policy,
          entry.status,
          entry.hit_count,
          entry.installed_at,
          entry.last_used_at,
          entry.evicted_at
        )
      );
    }

    let markedEvictedCount = 0;
    for (const prev of existingRows) {
      if (prev.status === "cached" && !normalizedByPkg.has(prev.app_package)) {
        markedEvictedCount += 1;
        stmts.push(
          env.DB.prepare(
            `UPDATE qa_hot_cache_packages
             SET status = 'evicted',
                 evicted_at = COALESCE(evicted_at, ?)
             WHERE device_id = ? AND app_package = ? AND status = 'cached'`
          ).bind(nowIso, deviceId, prev.app_package)
        );
      }
    }

    if (stmts.length > 0) {
      await env.DB.batch(stmts);
    }

    let activeCachedCount = 0;
    for (const entry of normalizedByPkg.values()) {
      if (entry.status === "cached") activeCachedCount += 1;
    }

    return {
      synced_count: normalizedByPkg.size,
      active_cached_count: activeCachedCount,
      marked_evicted_count: markedEvictedCount,
      skipped_protected_count: skippedProtected,
      skipped_invalid_count: skippedInvalid,
    };
  } catch {
    // Non-fatal on pre-0007 schemas without qa_hot_cache_packages
    return null;
  }
}

/**
 * V12-D 3-Lane Weighted Fair Queuing (WDRR / Deficit + Anti-Starvation Aging):
 * - Target bandwidth quotas: `L0_express` 50%, `L1_standard` 35%, `L2_deep` 15%.
 * - Computes deficit bonus `(targetWeight - observedShare) * 200` + anti-starvation aging bonus
 *   `min(250, waitAgeSec * 0.25)` so Express jumps ahead of fresh Deep jobs while Deep jobs
 *   never starve indefinitely.
 * - Deterministic tiebreak: `created_at ASC, id ASC` (preserving exact FIFO within a lane).
 */
export function rankCandidatesWithWfq(candidates = [], recentLaneCounts = {}, nowMs = Date.now()) {
  const counts = {
    L0_express: Number(recentLaneCounts.L0_express || 0),
    L1_standard: Number(recentLaneCounts.L1_standard || 0),
    L2_deep: Number(recentLaneCounts.L2_deep || 0),
  };
  const totalRecent = counts.L0_express + counts.L1_standard + counts.L2_deep;

  return [...(candidates || [])]
    .map((cand) => {
      const lane =
        cand.queue_lane && Object.prototype.hasOwnProperty.call(V12D_WFQ_LANE_QUOTAS, cand.queue_lane)
          ? cand.queue_lane
          : "L1_standard";
      const cfg = V12D_WFQ_LANE_QUOTAS[lane];
      const actualShare = totalRecent > 0 ? counts[lane] / totalRecent : 0;
      const deficitBonus = totalRecent > 0 ? (cfg.weight - actualShare) * 200 : 0;

      const createdMs = parseUtcMs(cand.created_at);
      const waitAgeSec = Number.isFinite(createdMs) ? Math.max(0, (nowMs - createdMs) / 1000) : 0;
      // Anti-starvation aging bonus (caps at +250 after ~1000s wait so long-waiting L2_deep can overtake fresh L0/L1)
      const agingBonus = Math.min(250, waitAgeSec * 0.25);

      const explicitPrio = Number.isFinite(Number(cand.priority_score)) ? Number(cand.priority_score) : 100.0;
      const priorityDelta = Math.max(-50, Math.min(100, (explicitPrio - 100.0) * 0.25));

      const wfqScore = cfg.base_score + deficitBonus + agingBonus + priorityDelta;
      return { cand, lane, wfqScore, createdKey: String(cand.created_at || "") };
    })
    .sort((a, b) => {
      if (Math.abs(b.wfqScore - a.wfqScore) > 0.001) {
        return b.wfqScore - a.wfqScore;
      }
      if (a.createdKey !== b.createdKey) {
        return a.createdKey < b.createdKey ? -1 : 1;
      }
      const seqA = Number(a.cand._insert_seq);
      const seqB = Number(b.cand._insert_seq);
      if (Number.isFinite(seqA) && Number.isFinite(seqB) && seqA !== seqB) {
        return seqA - seqB;
      }
      return String(a.cand.id || "").localeCompare(String(b.cand.id || ""));
    })
    .map((item) => item.cand);
}

/**
 * Check whether any eligible `L0_express` job is waiting for dispatch on `deviceId`.
 */
export async function hasWaitingExpressJob(env, deviceId, nowIso) {
  try {
    const row = await env.DB.prepare(
      `SELECT COUNT(*) AS cnt
       FROM qa_jobs j
       JOIN campaign_entitlements ce ON ce.campaign_id = j.campaign_id AND ce.status = 'active'
       WHERE j.status = 'queued'
         AND j.paused_at IS NULL
         AND j.queue_lane = 'L0_express'
         AND j.attempt_no < j.max_attempts
         AND (j.next_retry_at IS NULL OR julianday(j.next_retry_at) <= julianday(?))
         AND (j.deadline_at IS NULL OR julianday(j.deadline_at) > julianday(?))
         AND (j.assigned_device_id IS NULL OR j.assigned_device_id = ?)`
    )
      .bind(nowIso, nowIso, deviceId)
      .first();
    return Number(row?.cnt || 0);
  } catch {
    return 0;
  }
}

export const WORKER_PROTOCOL_VERSION = "v2";
export const WORKER_MAX_CLOCK_SKEW_SEC = 60;
export const WORKER_MAX_BODY_BYTES = 262144; // 256 KiB
export const WORKER_ARTIFACT_UPLOAD_MAX_BODY_BYTES = Math.ceil(MAX_R2_ARTIFACT_BYTES * 1.35) + 32768;
export const WORKER_COMPLETE_MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MiB
export const WORKER_DEFAULT_LEASE_SEC = 300; // 5 minutes
export const WORKER_DEFAULT_RENEW_SEC = 180; // 3 minutes
export const WORKER_MAX_RUNTIME_SEC = 900; // 15 minutes
export const WORKER_DEFAULT_BACKOFF_BASE_SEC = 30;
export const WORKER_MAX_BACKOFF_SEC = 900;
export const WORKER_NONCE_TTL_SEC = 300;
export const WORKER_MAX_CONCURRENT_PER_DEVICE = 1;

const DEVICE_ID_RE = /^[a-zA-Z0-9_-]{3,64}$/;
const NONCE_RE = /^[a-zA-Z0-9_-]{8,128}$/;
const HEX64_RE = /^[0-9a-f]{64}$/;

const DISALLOWED_HEARTBEAT_PII_FIELDS = [
  "accounts",
  "google_accounts",
  "emails",
  "account_emails",
  "user_emails",
  "google_credentials",
  "passwords",
  "cookies",
  "tokens",
  "raw_accounts",
  "device_accounts",
  "serial_raw",
];

function bytesToHex(bytes) {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function timingSafeEqualStr(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * RFC 3986 percent-encoding matching Python `urllib.parse.quote(s, safe="-_.~")` byte-for-byte.
 */
export function rfc3986Encode(str) {
  return encodeURIComponent(String(str)).replace(/[!'()*]/g, (c) =>
    "%" + c.charCodeAt(0).toString(16).toUpperCase()
  );
}

function compareUtf8(a, b) {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  const len = Math.min(ab.length, bb.length);
  for (let i = 0; i < len; i++) {
    if (ab[i] !== bb[i]) return ab[i] - bb[i];
  }
  return ab.length - bb.length;
}

/**
 * Canonicalize query string by sorting decoded (key, value) pairs in UTF-8 byte order
 * and RFC 3986 percent-encoding keys and values.
 */
export function canonicalizeQuery(searchOrParams) {
  let params;
  if (searchOrParams instanceof URLSearchParams) {
    params = searchOrParams;
  } else if (typeof searchOrParams === "string") {
    const clean = searchOrParams.startsWith("?") ? searchOrParams.slice(1) : searchOrParams;
    if (!clean) return "";
    params = new URLSearchParams(clean);
  } else {
    return "";
  }

  const pairs = [];
  for (const [k, v] of params.entries()) {
    pairs.push([k, v]);
  }
  if (pairs.length === 0) return "";
  pairs.sort((a, b) => compareUtf8(a[0], b[0]) || compareUtf8(a[1], b[1]));
  return pairs.map(([k, v]) => `${rfc3986Encode(k)}=${rfc3986Encode(v)}`).join("&");
}

/**
 * Shared v2 canonical string (byte-for-byte identical to Python `build_canonical_string_v2`):
 * v2\n${deviceId}\n${timestampSec}\n${nonce}\n${method.toUpperCase()}\n${pathname}\n${canonicalQueryString}\n${bodySha256Hex}
 */
export function buildCanonicalStringV2({
  deviceId,
  timestampSec,
  nonce,
  method,
  pathname,
  queryString = "",
  bodySha256Hex,
}) {
  const canonicalQuery = canonicalizeQuery(queryString);
  return [
    WORKER_PROTOCOL_VERSION,
    String(deviceId),
    String(timestampSec),
    String(nonce),
    String(method).toUpperCase(),
    String(pathname),
    canonicalQuery,
    String(bodySha256Hex).toLowerCase(),
  ].join("\n");
}

export async function computeWorkerV2Signature(secret, canonicalString) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(String(secret)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign("HMAC", key, enc.encode(canonicalString));
  return bytesToHex(new Uint8Array(sigBuf));
}

/**
 * Helper to sign an outgoing v2 worker request (used by tests & shared vector verification).
 */
export async function signWorkerV2Request({
  deviceId,
  secret,
  method,
  urlOrPath,
  rawBody = "",
  timestampSec = Math.floor(Date.now() / 1000),
  nonce = randomId("nc_", 12),
}) {
  const parsedUrl = urlOrPath.startsWith("http://") || urlOrPath.startsWith("https://")
    ? new URL(urlOrPath)
    : new URL(urlOrPath, "https://worker.local");
  const bodyStr = typeof rawBody === "string" ? rawBody : JSON.stringify(rawBody);
  const bodySha256Hex = await sha256Hex(bodyStr);
  const canonical = buildCanonicalStringV2({
    deviceId,
    timestampSec,
    nonce,
    method,
    pathname: parsedUrl.pathname,
    queryString: parsedUrl.search,
    bodySha256Hex,
  });
  const signature = await computeWorkerV2Signature(secret, canonical);
  return {
    canonical,
    bodySha256Hex,
    signature,
    headers: {
      "Content-Type": "application/json",
      "X-Worker-Protocol": WORKER_PROTOCOL_VERSION,
      "X-Worker-Device-Id": String(deviceId),
      "X-Worker-Timestamp": String(timestampSec),
      "X-Worker-Nonce": String(nonce),
      "X-Worker-Signature": signature,
    },
  };
}

/**
 * Hash a per-device secret with optional salt for storage/verification against `registered_devices.secret_hash`.
 */
export async function hashDeviceSecret(secret, salt = "") {
  const cleanSalt = typeof salt === "string" ? salt : "";
  return cleanSalt ? sha256Hex(`${cleanSalt}:${secret}`) : sha256Hex(String(secret));
}

/**
 * Provision or rotate a device in `registered_devices` storing ONLY the salted hash (never raw secret).
 */
export async function registerDevice(
  env,
  { device_id, label = "Registered Device", secret, owner_approved = 0, status = "active", key_version = 1 }
) {
  if (!DEVICE_ID_RE.test(String(device_id || ""))) {
    return { ok: false, status: 400, code: "INVALID_DEVICE_ID", error: "Invalid device_id format." };
  }
  if (typeof secret !== "string" || secret.length < 16) {
    return { ok: false, status: 400, code: "WEAK_DEVICE_SECRET", error: "Device secret must be at least 16 chars." };
  }
  const salt = randomId("dsalt_", 12);
  const secretHash = await hashDeviceSecret(secret, salt);
  const ts = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO registered_devices (
       device_id, label, secret_hash, secret_salt, key_version, status, owner_approved, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(device_id) DO UPDATE SET
       label = excluded.label,
       secret_hash = excluded.secret_hash,
       secret_salt = excluded.secret_salt,
       key_version = excluded.key_version,
       status = excluded.status,
       owner_approved = excluded.owner_approved`
  )
    .bind(device_id, String(label).slice(0, 120), secretHash, salt, key_version, status, owner_approved ? 1 : 0, ts)
    .run();

  return { ok: true, device_id, key_version, status, owner_approved: Boolean(owner_approved) };
}

export async function revokeDevice(env, deviceId, reason = "operator_revoked") {
  const res = await env.DB.prepare(
    `UPDATE registered_devices
     SET status = 'revoked', key_version = key_version + 1
     WHERE device_id = ?`
  )
    .bind(deviceId)
    .run();
  await writeWorkerAuditSafe(env, {
    eventType: "worker.device_revoked",
    targetId: deviceId,
    outcome: "ok",
    metadata: { reason },
  });
  return { ok: true, changes: Number(res?.meta?.changes ?? res?.changes ?? 0) };
}

function parseDeviceKeysMap(env) {
  const raw = env?.WORKER_DEVICE_KEYS_JSON;
  if (!raw) return null;
  if (typeof raw === "object" && !Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed;
      }
    } catch {
      return null;
    }
  }
  return null;
}

async function writeWorkerAuditSafe(env, { eventType, targetId, ipAddress = "0.0.0.0", metadata = {}, outcome = "ok" }) {
  try {
    await env.DB.prepare(
      `INSERT INTO audit_logs (user_id, actor_type, event_type, target_id, ip_address, metadata_json, request_id, outcome)
       VALUES (NULL, 'hardware_worker', ?, ?, ?, ?, NULL, ?)`
    )
      .bind(eventType, targetId || null, ipAddress, JSON.stringify(metadata), outcome)
      .run();
  } catch {
    try {
      await env.DB.prepare(
        `INSERT INTO audit_logs (user_id, actor_type, event_type, target_id, ip_address, metadata_json)
         VALUES (NULL, 'hardware_worker', ?, ?, ?, ?)`
      )
        .bind(eventType, targetId || null, ipAddress, JSON.stringify(metadata))
        .run();
    } catch {
      // non-fatal
    }
  }
}

/**
 * Q04, Q09 — Authenticate Worker Protocol v2 request.
 * - Refuses legacy v1 protocol/endpoints with 426 LEGACY_PROTOCOL_DISABLED.
 * - Zero fallback to shared WORKER_HMAC_SECRET.
 * - Verifies registered active + approved device, per-device secret hash, HMAC-SHA256 canonical signature,
 *   60s clock skew, and atomic nonce uniqueness in `worker_nonces`.
 */
export async function verifyWorkerV2Request(request, rawBodyText, env, options = {}) {
  const nowMs = typeof options.nowMs === "number" ? options.nowMs : Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  const url = new URL(request.url);

  // Q09: Refuse legacy v1 endpoints explicitly (426 Upgrade Required)
  if (
    url.pathname === "/api/worker/poll" ||
    url.pathname === "/api/worker/complete" ||
    url.pathname === "/api/worker/heartbeat"
  ) {
    return {
      ok: false,
      status: 426,
      code: "LEGACY_PROTOCOL_DISABLED",
      error: "Legacy worker v1 protocol is disabled. Upgrade daemon to signed /api/worker/v2/* endpoints.",
    };
  }

  // Enforce TLS in non-local/non-test environments (production AND staging)
  const appEnv = String(env?.APP_ENV || "").toLowerCase();
  if ((appEnv === "production" || appEnv === "staging") && url.protocol !== "https:") {
    return {
      ok: false,
      status: 403,
      code: "TLS_REQUIRED",
      error: "HTTPS is required for worker protocol v2 requests in staging and production.",
    };
  }

  const maxBodyBytes =
    typeof options.maxBodyBytes === "number" && options.maxBodyBytes > 0
      ? options.maxBodyBytes
      : WORKER_MAX_BODY_BYTES;
  const bodyBytesLen = new TextEncoder().encode(rawBodyText || "").byteLength;
  if (bodyBytesLen > maxBodyBytes) {
    return {
      ok: false,
      status: 413,
      code: "PAYLOAD_TOO_LARGE",
      error: `Worker request body exceeds ${maxBodyBytes} bytes.`,
    };
  }

  const proto = (request.headers.get("X-Worker-Protocol") || "").trim();
  if (proto !== WORKER_PROTOCOL_VERSION) {
    return {
      ok: false,
      status: 426,
      code: "LEGACY_PROTOCOL_DISABLED",
      error: "X-Worker-Protocol: v2 header is required.",
    };
  }

  const deviceId = (request.headers.get("X-Worker-Device-Id") || "").trim();
  const tsHeader = (request.headers.get("X-Worker-Timestamp") || "").trim();
  const nonce = (request.headers.get("X-Worker-Nonce") || "").trim();
  const sigHeader = (request.headers.get("X-Worker-Signature") || "").trim().toLowerCase();

  if (!deviceId || !tsHeader || !nonce || !sigHeader) {
    return {
      ok: false,
      status: 401,
      code: "MISSING_AUTH_HEADERS",
      error: "Missing required X-Worker-* v2 authentication headers.",
    };
  }

  if (!DEVICE_ID_RE.test(deviceId)) {
    return { ok: false, status: 400, code: "INVALID_DEVICE_ID", error: "Malformed X-Worker-Device-Id." };
  }
  if (!NONCE_RE.test(nonce)) {
    return { ok: false, status: 400, code: "INVALID_NONCE", error: "Malformed X-Worker-Nonce." };
  }
  if (!HEX64_RE.test(sigHeader)) {
    return { ok: false, status: 403, code: "INVALID_SIGNATURE", error: "Malformed HMAC-SHA256 signature." };
  }

  const tsSec = Number(tsHeader);
  if (!Number.isInteger(tsSec) || Math.abs(nowSec - tsSec) > WORKER_MAX_CLOCK_SKEW_SEC) {
    return {
      ok: false,
      status: 401,
      code: "TIMESTAMP_OUT_OF_WINDOW",
      error: `Request timestamp outside ${WORKER_MAX_CLOCK_SKEW_SEC}-second anti-replay window.`,
    };
  }

  // Load registered device from D1 (must be active & owner-approved)
  const device = await env.DB.prepare("SELECT * FROM registered_devices WHERE device_id = ? LIMIT 1")
    .bind(deviceId)
    .first();

  if (!device) {
    return { ok: false, status: 403, code: "DEVICE_NOT_REGISTERED", error: "Device is not registered." };
  }
  if (device.status !== "active") {
    return {
      ok: false,
      status: 403,
      code: "DEVICE_NOT_ACTIVE",
      error: `Device status '${device.status}' is not authorized to access worker endpoints.`,
    };
  }
  if (Number(device.owner_approved) !== 1) {
    return {
      ok: false,
      status: 403,
      code: "DEVICE_NOT_APPROVED",
      error: "Device has not been approved by the owner.",
    };
  }

  // Per-device key lookup from WORKER_DEVICE_KEYS_JSON ONLY (NEVER fallback to WORKER_HMAC_SECRET!)
  const keysMap = parseDeviceKeysMap(env);
  if (!keysMap || !Object.prototype.hasOwnProperty.call(keysMap, deviceId)) {
    return {
      ok: false,
      status: 403,
      code: "DEVICE_KEY_NOT_PROVISIONED",
      error: "Per-device signing secret is not provisioned in WORKER_DEVICE_KEYS_JSON.",
    };
  }
  const deviceSecret = keysMap[deviceId];
  if (typeof deviceSecret !== "string" || deviceSecret.length < 16) {
    return {
      ok: false,
      status: 403,
      code: "DEVICE_KEY_INVALID",
      error: "Per-device signing secret is invalid.",
    };
  }

  // Verify provisioned secret matches D1 registered_devices.secret_hash (supports rotation/revocation)
  const expectedSecretHash = await hashDeviceSecret(deviceSecret, device.secret_salt || "");
  if (!device.secret_hash || !timingSafeEqualStr(expectedSecretHash, String(device.secret_hash).toLowerCase())) {
    return {
      ok: false,
      status: 403,
      code: "DEVICE_KEY_MISMATCH",
      error: "Device key hash mismatch (credential may have been rotated or revoked).",
    };
  }

  // Verify HMAC-SHA256 over canonical v2 string
  const bodySha256Hex = await sha256Hex(rawBodyText || "");
  const canonical = buildCanonicalStringV2({
    deviceId,
    timestampSec: tsSec,
    nonce,
    method: request.method,
    pathname: url.pathname,
    queryString: url.search,
    bodySha256Hex,
  });
  const expectedSig = await computeWorkerV2Signature(deviceSecret, canonical);
  if (!timingSafeEqualStr(sigHeader, expectedSig)) {
    return { ok: false, status: 403, code: "INVALID_SIGNATURE", error: "Invalid HMAC-SHA256 signature." };
  }

  // Atomic nonce replay check (INSERT ... ON CONFLICT DO NOTHING checking changes === 1)
  const createdAtIso = new Date(nowMs).toISOString();
  const expiresAtIso = new Date(nowMs + WORKER_NONCE_TTL_SEC * 1000).toISOString();
  const nonceRes = await env.DB.prepare(
    `INSERT INTO worker_nonces (device_id, nonce, expires_at, created_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(device_id, nonce) DO NOTHING`
  )
    .bind(deviceId, nonce, expiresAtIso, createdAtIso)
    .run();

  const inserted = Number(nonceRes?.meta?.changes ?? nonceRes?.changes ?? 0);
  if (inserted !== 1) {
    await writeWorkerAuditSafe(env, {
      eventType: "worker.nonce_replay_blocked",
      targetId: deviceId,
      outcome: "denied",
      metadata: { pathname: url.pathname },
    });
    return {
      ok: false,
      status: 409,
      code: "NONCE_REPLAY",
      error: "Nonce has already been used for this device.",
    };
  }

  return {
    ok: true,
    device_id: deviceId,
    device,
    timestamp_sec: tsSec,
    nonce,
    nowMs,
  };
}

function parseJsonBodySafe(rawBodyText) {
  if (!rawBodyText || !rawBodyText.trim()) return { ok: true, data: {} };
  try {
    const parsed = JSON.parse(rawBodyText);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, status: 400, code: "INVALID_JSON", error: "Request body must be a JSON object." };
    }
    return { ok: true, data: parsed };
  } catch {
    return { ok: false, status: 400, code: "INVALID_JSON", error: "Malformed JSON body." };
  }
}

/**
 * POST /api/worker/v2/heartbeat
 * Records observed model, Android version, and capabilities (null/unknown for failed probes).
 * Explicitly rejects any Google account email lists!
 */
export async function handleWorkerV2Heartbeat(request, rawBodyText, env, options = {}) {
  if (request.method.toUpperCase() !== "POST") {
    return { ok: false, status: 405, code: "METHOD_NOT_ALLOWED", error: "Use POST for /api/worker/v2/heartbeat." };
  }

  const auth = await verifyWorkerV2Request(request, rawBodyText, env, options);
  if (!auth.ok) return auth;

  const parsed = parseJsonBodySafe(rawBodyText);
  if (!parsed.ok) return parsed;
  const body = parsed.data;

  // Reject any Google account email list fields!
  for (const forbidden of DISALLOWED_HEARTBEAT_PII_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(body, forbidden)) {
      return {
        ok: false,
        status: 400,
        code: "DISALLOWED_PII_FIELD",
        error: `Field '${forbidden}' is disallowed in worker heartbeats; never upload device account email lists.`,
      };
    }
  }

  if (body.device_id && body.device_id !== auth.device_id) {
    return { ok: false, status: 403, code: "DEVICE_MISMATCH", error: "Body device_id does not match signed header." };
  }

  const observedModel =
    typeof body.model === "string" && body.model.trim() ? body.model.trim().slice(0, 120) : null;
  const observedAndroidVer =
    typeof body.android_ver === "string" && body.android_ver.trim()
      ? body.android_ver.trim().slice(0, 64)
      : null;

  const rawCaps = body.capabilities && typeof body.capabilities === "object" && !Array.isArray(body.capabilities)
    ? body.capabilities
    : {};

  // Strip any disallowed PII nested inside capabilities as defense-in-depth
  const safeCaps = {};
  for (const [k, v] of Object.entries(rawCaps)) {
    if (DISALLOWED_HEARTBEAT_PII_FIELDS.includes(k.toLowerCase())) {
      return {
        ok: false,
        status: 400,
        code: "DISALLOWED_PII_FIELD",
        error: `Capabilities field '${k}' is disallowed.`,
      };
    }
    safeCaps[k.slice(0, 64)] = v === undefined ? null : v;
  }

  const rawHealth =
    body.health && typeof body.health === "object" && !Array.isArray(body.health)
      ? body.health
      : body.device_health && typeof body.device_health === "object" && !Array.isArray(body.device_health)
        ? body.device_health
        : body.connection_state !== undefined ||
            body.battery_pct !== undefined ||
            body.thermal_c !== undefined ||
            body.free_storage_mb !== undefined ||
            body.unsafe_halt_reason !== undefined
          ? body
          : null;
  const reportedConnState = String(rawHealth?.connection_state || safeCaps.adb_state || "ready")
    .trim()
    .toLowerCase();

  const hbAt = new Date(auth.nowMs).toISOString();
  await env.DB.prepare(
    `UPDATE registered_devices
     SET observed_model = ?,
         observed_android_ver = ?,
         capabilities_json = ?,
         last_heartbeat_at = ?
     WHERE device_id = ?`
  )
    .bind(observedModel, observedAndroidVer, JSON.stringify(safeCaps), hbAt, auth.device_id)
    .run();

  // Only auto-resolve stale/offline device alerts when the physical USB device is connected (`ready` or `ready_locked`);
  // when connection_state is offline/disconnected/unauthorized, open or reopen a critical offline alert!
  let offlineAlertTransition = null;
  try {
    if (reportedConnState === "ready" || reportedConnState === "ready_locked") {
      await env.DB.prepare(
        `UPDATE ops_alerts
         SET state = 'resolved',
             resolution_reason = 'Device resumed live heartbeats',
             updated_at = ?
         WHERE dedup_key IN (?, ?) AND state = 'open'`
      )
        .bind(hbAt, `device_stale:${auth.device_id}`, `device_offline:${auth.device_id}`)
        .run();
    } else {
      const prevAlert = await env.DB.prepare(
        `SELECT state FROM ops_alerts WHERE dedup_key = ? LIMIT 1`
      )
        .bind(`device_offline:${auth.device_id}`)
        .first()
        .catch(() => null);
      const isNewDisconnect = !prevAlert || prevAlert.state === "resolved";
      await env.DB.prepare(
        `INSERT INTO ops_alerts (id, dedup_key, severity, category, title, detail, related_entity_type, related_entity_id, href, state, updated_at)
         VALUES (?, ?, 'critical', 'device_offline', ?, ?, 'device', ?, '/admin/devices', 'open', ?)
         ON CONFLICT(dedup_key) DO UPDATE SET
           state = CASE WHEN ops_alerts.state = 'resolved' THEN 'open' ELSE ops_alerts.state END,
           severity = 'critical',
           title = excluded.title,
           detail = excluded.detail,
           updated_at = excluded.updated_at`
      )
        .bind(
          randomId("alt_", 8),
          `device_offline:${auth.device_id}`,
          `Approved device ${auth.device.label || auth.device_id} is ${reportedConnState}`,
          `Host daemon reported physical USB connection_state='${reportedConnState}' at ${hbAt}.`,
          auth.device_id,
          hbAt
        )
        .run();
      if (isNewDisconnect) {
        offlineAlertTransition = {
          opened: true,
          device_id: auth.device_id,
          label: auth.device.label || auth.device_id,
          connection_state: reportedConnState,
          observed_at: hbAt,
        };
      }
    }
  } catch {
    // Non-fatal on pre-0004 DBs without ops_alerts
  }

  // V12-C: Record optional physical device preflight / health telemetry (nullable measurements, never zeroed)
  let healthEvent = null;
  if (rawHealth) {
    try {
      healthEvent = await recordDeviceHealthEvent(
        env,
        auth.device_id,
        {
          ...rawHealth,
          model: rawHealth.model ?? observedModel,
          os_version: rawHealth.os_version ?? observedAndroidVer,
        },
        hbAt
      );
    } catch {
      // Non-fatal on pre-0005 DBs
    }
  }

  // V12-D: Optional on-device 15-app hot-cache state sync -> qa_hot_cache_packages
  let hotCacheSync = null;
  const rawHotCache =
    body.hot_cache_packages !== undefined
      ? body.hot_cache_packages
      : body.hot_cache_summary !== undefined
        ? body.hot_cache_summary
        : null;
  if (rawHotCache !== null) {
    hotCacheSync = await syncDeviceHotCachePackages(env, auth.device_id, rawHotCache, hbAt);
  }

  const engineCfg = await getV12cEngineConfig(env);

  return {
    ok: true,
    offline_alert_transition: offlineAlertTransition,
    status: 200,
    device_id: auth.device_id,
    device_status: auth.device.status,
    observed_model: observedModel,
    observed_android_ver: observedAndroidVer,
    capabilities: safeCaps,
    health_event: healthEvent,
    ...(hotCacheSync ? { hot_cache_sync: hotCacheSync } : {}),
    engine_enabled: engineCfg.qa_v12c_engine_enabled,
    qa_max_identities_limit: engineCfg.qa_max_identities_limit,
    last_heartbeat_at: hbAt,
  };
}

/**
 * Q01, Q09 — POST /api/worker/v2/poll
 * Atomic single-claim lease via conditional UPDATE checking changes === 1.
 * Returns opaque `lease_token` once and persists ONLY `sha256(lease_token)` as `active_lease_hash`.
 */
export async function handleWorkerV2Poll(request, rawBodyText, env, options = {}) {
  if (request.method.toUpperCase() !== "POST") {
    return { ok: false, status: 405, code: "METHOD_NOT_ALLOWED", error: "Use POST for /api/worker/v2/poll." };
  }

  const auth = await verifyWorkerV2Request(request, rawBodyText, env, options);
  if (!auth.ok) return auth;

  const parsed = parseJsonBodySafe(rawBodyText);
  if (!parsed.ok) return parsed;
  const body = parsed.data;

  if (body.device_id && body.device_id !== auth.device_id) {
    return { ok: false, status: 403, code: "DEVICE_MISMATCH", error: "Body device_id does not match signed header." };
  }

  const nowIso = new Date(auth.nowMs).toISOString();

  // V12-C (C-030): Respect engine rollback feature flag before dispatching any new leases
  const engineCfg = await getV12cEngineConfig(env);
  if (!engineCfg.qa_v12c_engine_enabled) {
    return { ok: true, status: 200, job: null, reason: "v12c_engine_disabled" };
  }

  const leaseDurationSec =
    typeof options.leaseDurationSec === "number" && options.leaseDurationSec > 0
      ? options.leaseDurationSec
      : WORKER_DEFAULT_LEASE_SEC;
  const maxConcurrentPerDevice =
    typeof options.maxConcurrentPerDevice === "number" && options.maxConcurrentPerDevice > 0
      ? options.maxConcurrentPerDevice
      : WORKER_MAX_CONCURRENT_PER_DEVICE;

  // Per-device active lease concurrency check (C-010)
  const activeForDevice = await env.DB.prepare(
    `SELECT COUNT(*) AS cnt FROM qa_jobs
     WHERE assigned_device_id = ?
       AND status IN ('leased', 'running', 'evidence_validation')
       AND julianday(leased_until) > julianday(?)`
  )
    .bind(auth.device_id, nowIso)
    .first();

  if (Number(activeForDevice?.cnt || 0) >= maxConcurrentPerDevice) {
    return { ok: true, status: 200, job: null, reason: "device_at_capacity" };
  }

  // Select candidate queued jobs belonging to campaigns with active entitlement (exclude paused & expired-deadline jobs)
  const candidatesRes = await env.DB.prepare(
    `SELECT j.rowid AS _insert_seq, j.*
     FROM qa_jobs j
     JOIN campaign_entitlements ce ON ce.campaign_id = j.campaign_id AND ce.status = 'active'
     WHERE j.status = 'queued'
       AND j.paused_at IS NULL
       AND j.attempt_no < j.max_attempts
       AND (j.next_retry_at IS NULL OR julianday(j.next_retry_at) <= julianday(?))
       AND (j.deadline_at IS NULL OR julianday(j.deadline_at) > julianday(?))
       AND (j.assigned_device_id IS NULL OR j.assigned_device_id = ?)
     ORDER BY j.created_at ASC, j.rowid ASC
     LIMIT 50`
  )
    .bind(nowIso, nowIso, auth.device_id)
    .all();

  // Compute recent lane dispatch window (last 20 dispatched jobs) for 3-Lane WFQ deficit balancing
  const recentLaneCounts = { L0_express: 0, L1_standard: 0, L2_deep: 0 };
  try {
    const recentRes = await env.DB.prepare(
      `SELECT COALESCE(queue_lane, 'L1_standard') AS lane
       FROM qa_jobs
       WHERE lease_started_at IS NOT NULL
       ORDER BY lease_started_at DESC
       LIMIT 20`
    ).all();
    for (const r of recentRes.results || []) {
      if (Object.prototype.hasOwnProperty.call(recentLaneCounts, r.lane)) {
        recentLaneCounts[r.lane] += 1;
      }
    }
  } catch {
    // fallback if column unavailable on legacy test DB
  }

  // Parse device capabilities to enforce JOB-02 compatibility before leasing
  let deviceCaps = {};
  try {
    const parsedCaps = JSON.parse(auth.device.capabilities_json || "{}");
    if (parsedCaps && typeof parsedCaps === "object" && !Array.isArray(parsedCaps)) {
      deviceCaps = parsedCaps;
    }
  } catch {
    deviceCaps = {};
  }
  if (deviceCaps.adb_available === false) {
    return { ok: true, status: 200, job: null, reason: "device_incompatible_adb_unavailable" };
  }
  const pollingAdbState = String(deviceCaps.adb_state || "").trim().toLowerCase();
  if (pollingAdbState === "ready_locked" || deviceCaps.keyguard_locked === true) {
    return { ok: true, status: 200, job: null, reason: "device_keyguard_locked" };
  }
  const pollingDeviceClass = String(body.device_class || deviceCaps.device_class || "physical_handset")
    .trim()
    .toLowerCase();
  const isCloudContainerWorker = pollingDeviceClass === "cloud_android_container";
  const physicalGraceMs =
    typeof options.physicalGraceMs === "number" && options.physicalGraceMs >= 0
      ? options.physicalGraceMs
      : 45_000;

  // V18.2 Physical-First Parallel Routing:
  // When a 24/7 Cloud Android container polls, check whether an unlocked, idle physical handset is currently
  // online (fresh heartbeat <= 3 min). If yes, give fresh jobs (<45s old) a short window for the physical
  // handset to claim first; if the physical handset is offline (MacBook OFF), locked (`ready_locked`),
  // busy with another job, or the job has waited >=45s, the Cloud worker claims it immediately in parallel!
  let idlePhysicalHandsetAvailable = false;
  if (isCloudContainerWorker && physicalGraceMs > 0) {
    try {
      const peerRes = await env.DB.prepare(
        `SELECT device_id, last_heartbeat_at, capabilities_json
         FROM registered_devices
         WHERE status = 'active' AND owner_approved = 1 AND device_id != ?`
      )
        .bind(auth.device_id)
        .all();
      const freshCutoffMs = auth.nowMs - 3 * 60 * 1000;
      const busyRes = await env.DB.prepare(
        `SELECT DISTINCT assigned_device_id
         FROM qa_jobs
         WHERE assigned_device_id IS NOT NULL
           AND status IN ('leased', 'running', 'evidence_validation')
           AND julianday(leased_until) > julianday(?)`
      )
        .bind(nowIso)
        .all();
      const busySet = new Set((busyRes.results || []).map((r) => r.assigned_device_id));
      for (const peer of peerRes.results || []) {
        if (busySet.has(peer.device_id)) continue;
        const hbMs = peer.last_heartbeat_at ? parseUtcMs(peer.last_heartbeat_at) : NaN;
        if (!Number.isFinite(hbMs) || hbMs < freshCutoffMs) continue;
        let pCaps = {};
        try {
          pCaps = JSON.parse(peer.capabilities_json || "{}") || {};
        } catch {
          pCaps = {};
        }
        const pClass = String(pCaps.device_class || "physical_handset").trim().toLowerCase();
        if (pClass === "cloud_android_container") continue;
        const pState = String(pCaps.adb_state || "ready").trim().toLowerCase();
        if (pState !== "ready" || pCaps.keyguard_locked === true) continue;
        idlePhysicalHandsetAvailable = true;
        break;
      }
    } catch {
      idlePhysicalHandsetAvailable = false;
    }
  }
  const allowedOps = Array.isArray(body.supported_operations)
    ? body.supported_operations.map((v) => String(v))
    : Array.isArray(deviceCaps.supported_operations)
    ? deviceCaps.supported_operations.map((v) => String(v))
    : null;
  const blockedOps = Array.isArray(deviceCaps.unsupported_operations)
    ? new Set(deviceCaps.unsupported_operations.map((v) => String(v)))
    : null;
  const allowedLanes = Array.isArray(body.allowed_lanes) && body.allowed_lanes.length > 0
    ? new Set(body.allowed_lanes.map((v) => String(v)))
    : null;
  const deviceDisablesV12c =
    deviceCaps.v12c_capable === false ||
    body.v12c_capable === false ||
    (body.capabilities && typeof body.capabilities === "object" && body.capabilities.v12c_capable === false);

  const rankedCandidates = rankCandidatesWithWfq(candidatesRes.results || [], recentLaneCounts, auth.nowMs);
  let deferredToPhysicalCount = 0;
  for (const cand of rankedCandidates) {
    if (idlePhysicalHandsetAvailable && !cand.assigned_device_id) {
      const createdMs = parseUtcMs(cand.created_at);
      if (Number.isFinite(createdMs) && auth.nowMs - createdMs < physicalGraceMs) {
        deferredToPhysicalCount += 1;
        continue;
      }
    }
    const candLane = cand.queue_lane || "L1_standard";
    if (allowedLanes && !allowedLanes.has(candLane)) {
      continue;
    }
    if (allowedOps && !allowedOps.includes(String(cand.operation_type || ""))) {
      continue;
    }
    if (blockedOps && blockedOps.has(String(cand.operation_type || ""))) {
      continue;
    }
    if (deviceDisablesV12c) {
      let hasRequestedIds = false;
      try {
        const parsedCandIds = JSON.parse(cand.requested_identities_json || "[]");
        hasRequestedIds = Array.isArray(parsedCandIds) && parsedCandIds.length > 0;
      } catch {
        hasRequestedIds = false;
      }
      const hasApkR2Key = typeof cand.apk_r2_key === "string" && cand.apk_r2_key.trim().length > 0;
      if (hasRequestedIds || hasApkR2Key) {
        continue;
      }
    }
    const leaseToken = randomId("lease_", 24);
    const leaseHash = await sha256Hex(leaseToken);
    const leasedUntilIso = new Date(auth.nowMs + leaseDurationSec * 1000).toISOString();
    const nextFencingToken = Number(cand.fencing_token || 0) + 1;

    // Atomic conditional single-claim UPDATE with monotonic fencing_token & per-device single-lease guard (Q01 / C-010)
    const claimRes = await env.DB.prepare(
      `UPDATE qa_jobs
       SET status = 'leased',
           assigned_device_id = ?,
           attempt_no = attempt_no + 1,
           fencing_token = COALESCE(fencing_token, 0) + 1,
           active_lease_hash = ?,
           leased_until = ?,
           lease_started_at = ?,
           updated_at = ?
       WHERE id = ?
         AND status = 'queued'
         AND paused_at IS NULL
         AND attempt_no = ?
         AND (next_retry_at IS NULL OR julianday(next_retry_at) <= julianday(?))
         AND (deadline_at IS NULL OR julianday(deadline_at) > julianday(?))
         AND (
           SELECT COUNT(*) FROM qa_jobs active_j
           WHERE active_j.assigned_device_id = ?
             AND active_j.id <> qa_jobs.id
             AND active_j.status IN ('leased', 'running', 'evidence_validation')
             AND julianday(active_j.leased_until) > julianday(?)
         ) < ?`
    )
      .bind(
        auth.device_id,
        leaseHash,
        leasedUntilIso,
        nowIso,
        nowIso,
        cand.id,
        cand.attempt_no,
        nowIso,
        nowIso,
        auth.device_id,
        nowIso,
        maxConcurrentPerDevice
      )
      .run();

    const changes = Number(claimRes?.meta?.changes ?? claimRes?.changes ?? 0);
    if (changes === 1) {
      const release = cand.release_id
        ? await env.DB.prepare("SELECT version_code, version_name, apk_r2_key, apk_sha256, apk_size_bytes FROM app_releases WHERE id = ? LIMIT 1")
            .bind(cand.release_id)
            .first()
        : null;

      let requestedIdentities = [];
      try {
        const parsedIds = JSON.parse(cand.requested_identities_json || "[]");
        if (Array.isArray(parsedIds)) requestedIdentities = parsedIds;
      } catch {
        requestedIdentities = [];
      }
      const alreadyCompleted = await getCompletedIdentitiesForJob(env, cand.id);
      const completedSet = new Set(alreadyCompleted);
      const remainingIdentities = requestedIdentities.filter((id) => !completedSet.has(id));

      let qaConfig = null;
      try {
        qaConfig = await env.DB.prepare("SELECT * FROM campaign_qa_config WHERE campaign_id = ? LIMIT 1")
          .bind(cand.campaign_id)
          .first();
      } catch {
        qaConfig = null;
      }

      // V12-F (F-03) + P1-11: Sweep expired account leases & cooldowns BEFORE checking pool availability
      // so expired leased/quarantined accounts never cause permanent pool starvation deadlock.
      let leasedAccountRecipes = null;
      let poolRowCount = 0;
      try {
        await sweepExpiredAccountLeasesAndCooldowns(env, nowIso);
        const poolCountRow = await env.DB.prepare(
          `SELECT COUNT(*) AS cnt FROM qa_account_pool
           WHERE campaign_id = ? AND status IN ('available', 'cooldown')`
        )
          .bind(cand.campaign_id)
          .first();
        poolRowCount = Number(poolCountRow?.cnt || 0);
        if (poolRowCount > 0) {
          const wantPrimary = Math.max(
            1,
            Math.min(
              25,
              Number(
                qaConfig?.target_accounts_per_day ||
                  cand.rotation_count ||
                  remainingIdentities.length ||
                  requestedIdentities.length ||
                  poolRowCount
              )
            )
          );
          const leaseRes = await leaseAccountsForJob(env, {
            campaignId: cand.campaign_id,
            jobId: cand.id,
            deviceId: auth.device_id,
            fencingToken: nextFencingToken,
            rotationCount: wantPrimary,
            standbyCount: 2,
            leaseTtlSec: leaseDurationSec,
            includeDecryptedForWorker: true,
            nowMs: auth.nowMs,
          });
          if (leaseRes.ok && (leaseRes.primary_accounts.length > 0 || leaseRes.standby_accounts.length > 0)) {
            leasedAccountRecipes = {
              primary: leaseRes.primary_accounts,
              standby: leaseRes.standby_accounts,
              expires_at: leaseRes.expires_at,
            };
          }
        }
      } catch (err) {
        if (poolRowCount > 0) {
          logStructured("warn", "worker.v2_poll.account_vault_decrypt_failed", {
            job_id: cand.id,
            campaign_id: cand.campaign_id,
            device_id: auth.device_id,
            pool_row_count: poolRowCount,
            error_message: err?.message || "account_pool_decrypt_failed",
          });
        }
        // Non-fatal on pre-0007 DBs or environments without vault master key configured
        leasedAccountRecipes = null;
      }

      return {
        ok: true,
        status: 200,
        job: {
          job_id: cand.id,
          id: cand.id,
          campaign_id: cand.campaign_id,
          release_id: cand.release_id,
          app_package: cand.app_package,
          operation_type: cand.operation_type,
          queue_lane: cand.queue_lane || "L1_standard",
          priority_score: Number(cand.priority_score ?? 100.0),
          rotation_count: cand.rotation_count !== null && cand.rotation_count !== undefined ? Number(cand.rotation_count) : null,
          lifecycle_policy: cand.lifecycle_policy || "patrol_hot_cache",
          login_recipe_mode: cand.login_recipe_mode || "intent_qa_fixture",
          ...(leasedAccountRecipes ? { leased_account_recipes: leasedAccountRecipes } : {}),
          ...(qaConfig
            ? {
                qa_config: {
                  login_recipe_mode: qaConfig.login_recipe_mode || "auto",
                  target_accounts_per_day: Number(qaConfig.target_accounts_per_day || 12),
                  android_user_id:
                    qaConfig.android_user_id !== null && qaConfig.android_user_id !== undefined
                      ? Number(qaConfig.android_user_id)
                      : null,
                  allow_session_clear: Number(qaConfig.allow_session_clear ?? 1) === 1,
                },
              }
            : {}),
          apk_r2_key: cand.apk_r2_key || release?.apk_r2_key || null,
          apk_sha256: cand.apk_sha256 || release?.apk_sha256 || null,
          apk_size_bytes: release?.apk_size_bytes ?? null,
          attempt_no: Number(cand.attempt_no) + 1,
          max_attempts: cand.max_attempts,
          fencing_token: nextFencingToken,
          selection_mode: cand.selection_mode || null,
          requested_identities: requestedIdentities,
          already_completed_identities: alreadyCompleted,
          remaining_identities: remainingIdentities,
          max_identities_limit: Number(cand.max_identities_limit || engineCfg.qa_max_identities_limit),
          test_suite_version: cand.test_suite_version || "v12c.1",
          deadline_at: cand.deadline_at || null,
          allow_anonymous_smoke: Number(cand.allow_anonymous_smoke) === 1,
          require_fresh_verification: true,
          expected_version_code: release?.version_code ?? null,
          expected_version_name: release?.version_name ?? null,
          lease_token: leaseToken,
          leased_until: leasedUntilIso,
          lease_started_at: nowIso,
          max_runtime_sec: WORKER_MAX_RUNTIME_SEC,
        },
      };
    }
  }

  if (deferredToPhysicalCount > 0) {
    return { ok: true, status: 200, job: null, reason: "deferring_to_physical_handset" };
  }
  return { ok: true, status: 200, job: null };
}

/**
 * Q05 — POST /api/worker/v2/renew
 * Renews lease ONLY for matching device_id + active_lease_hash + attempt_no,
 * strictly enforcing max total runtime from `lease_started_at`.
 */
export async function handleWorkerV2Renew(request, rawBodyText, env, options = {}) {
  if (request.method.toUpperCase() !== "POST") {
    return { ok: false, status: 405, code: "METHOD_NOT_ALLOWED", error: "Use POST for /api/worker/v2/renew." };
  }

  const auth = await verifyWorkerV2Request(request, rawBodyText, env, options);
  if (!auth.ok) return auth;

  const parsed = parseJsonBodySafe(rawBodyText);
  if (!parsed.ok) return parsed;
  const body = parsed.data;

  const jobId = typeof body.job_id === "string" ? body.job_id.trim() : "";
  const leaseToken = typeof body.lease_token === "string" ? body.lease_token.trim() : "";
  const attemptNo = Number(body.attempt_no);

  if (!jobId || !leaseToken || !Number.isInteger(attemptNo) || attemptNo < 1) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_RENEW_PAYLOAD",
      error: "job_id, lease_token, and positive integer attempt_no are required.",
    };
  }

  const job = await env.DB.prepare("SELECT * FROM qa_jobs WHERE id = ? LIMIT 1").bind(jobId).first();
  if (!job) {
    return { ok: false, status: 404, code: "JOB_NOT_FOUND", error: "Job not found." };
  }
  if (job.assigned_device_id !== auth.device_id) {
    return { ok: false, status: 403, code: "WRONG_DEVICE_FOR_JOB", error: "Job is leased to another device." };
  }
  const hasFencingToken = body.fencing_token !== undefined && body.fencing_token !== null;
  const fencingToken = hasFencingToken ? Number(body.fencing_token) : null;
  if (hasFencingToken && (!Number.isInteger(fencingToken) || fencingToken < 1)) {
    return { ok: false, status: 400, code: "INVALID_FENCING_TOKEN", error: "fencing_token must be a positive integer." };
  }
  if (hasFencingToken && Number(job.fencing_token || 0) !== fencingToken) {
    return { ok: false, status: 409, code: "STALE_FENCING_TOKEN", error: "Stale fencing_token; lease was superseded, paused, or cancelled." };
  }
  if (job.paused_at) {
    return { ok: false, status: 409, code: "STALE_FENCING_TOKEN", error: "Job is paused and active lease was revoked." };
  }
  if (Number(job.attempt_no) !== attemptNo) {
    return {
      ok: false,
      status: 409,
      code: hasFencingToken ? "STALE_FENCING_TOKEN" : "ATTEMPT_MISMATCH",
      error: "Lease attempt_no does not match.",
    };
  }
  if (job.status !== "leased" && job.status !== "running") {
    return {
      ok: false,
      status: 409,
      code: hasFencingToken ? "STALE_FENCING_TOKEN" : "JOB_NOT_ACTIVE",
      error: `Job status '${job.status}' cannot be renewed.`,
    };
  }

  const providedHash = await sha256Hex(leaseToken);
  if (!job.active_lease_hash || !timingSafeEqualStr(providedHash, job.active_lease_hash)) {
    return { ok: false, status: 403, code: "INVALID_LEASE_TOKEN", error: "Invalid lease_token." };
  }

  const nowIso = new Date(auth.nowMs).toISOString();
  const leaseUntilMs = parseUtcMs(job.leased_until);
  if (!Number.isFinite(leaseUntilMs) || leaseUntilMs <= auth.nowMs) {
    return {
      ok: false,
      status: 409,
      code: hasFencingToken ? "STALE_FENCING_TOKEN" : "LEASE_EXPIRED",
      error: "Lease has already expired.",
    };
  }

  const maxRuntimeSec =
    typeof options.maxRuntimeSec === "number" && options.maxRuntimeSec > 0
      ? options.maxRuntimeSec
      : WORKER_MAX_RUNTIME_SEC;
  const leaseStartedMs = parseUtcMs(job.lease_started_at || nowIso);
  const maxRuntimeAtMs = leaseStartedMs + maxRuntimeSec * 1000;

  if (auth.nowMs >= maxRuntimeAtMs) {
    return {
      ok: false,
      status: 409,
      code: "MAX_RUNTIME_EXCEEDED",
      error: `Job has reached maximum allowed runtime of ${maxRuntimeSec}s.`,
    };
  }

  const requestedExtendSec = Number(body.extend_sec);
  const extendSec = Number.isFinite(requestedExtendSec)
    ? Math.max(30, Math.min(300, Math.trunc(requestedExtendSec)))
    : WORKER_DEFAULT_RENEW_SEC;

  // Never shrink an existing lease window on early renewal, while still enforcing strict maxRuntimeAtMs ceiling
  const candidateLeasedUntilMs = Math.min(auth.nowMs + extendSec * 1000, maxRuntimeAtMs);
  const newLeasedUntilMs = Math.min(Math.max(leaseUntilMs, candidateLeasedUntilMs), maxRuntimeAtMs);
  if (newLeasedUntilMs <= auth.nowMs) {
    return {
      ok: false,
      status: 409,
      code: "MAX_RUNTIME_EXCEEDED",
      error: `Job has reached maximum allowed runtime of ${maxRuntimeSec}s.`,
    };
  }

  const newLeasedUntilIso = new Date(newLeasedUntilMs).toISOString();
  const nextStatus = body.status === "running" ? "running" : job.status;
  const expectedFencing = Number(job.fencing_token || 0);

  const updRes = await env.DB.prepare(
    `UPDATE qa_jobs
     SET status = ?, leased_until = ?, updated_at = ?
     WHERE id = ?
       AND assigned_device_id = ?
       AND attempt_no = ?
       AND COALESCE(fencing_token, 0) = ?
       AND active_lease_hash = ?
       AND paused_at IS NULL
       AND status IN ('leased', 'running')
       AND julianday(leased_until) > julianday(?)`
  )
    .bind(nextStatus, newLeasedUntilIso, nowIso, job.id, auth.device_id, attemptNo, expectedFencing, job.active_lease_hash, nowIso)
    .run();

  if (Number(updRes?.meta?.changes ?? updRes?.changes ?? 0) !== 1) {
    return {
      ok: false,
      status: 409,
      code: hasFencingToken ? "STALE_FENCING_TOKEN" : "LEASE_CONFLICT",
      error: "Lease state changed concurrently.",
    };
  }

  // Extend active qa_account_leases in lockstep so leased accounts never expire mid-run
  try {
    await extendAccountLeasesForJob(env, job.id, newLeasedUntilIso);
  } catch {
    // Non-fatal on pre-0007 DBs without qa_account_leases
  }

  const waitingExpressCount =
    job.queue_lane === "L2_deep" ? await hasWaitingExpressJob(env, auth.device_id, nowIso) : 0;

  return {
    ok: true,
    status: 200,
    job_id: job.id,
    attempt_no: attemptNo,
    fencing_token: expectedFencing,
    job_status: nextStatus,
    leased_until: newLeasedUntilIso,
    max_runtime_at: new Date(maxRuntimeAtMs).toISOString(),
    yield_for_express: waitingExpressCount > 0,
    waiting_express_count: waitingExpressCount,
  };
}

/**
 * V12-C (C-018, C-019) — POST /api/worker/v2/checkpoint
 * Persists durable per-identity lifecycle + case checkpoints with strict monotonic `fencing_token`
 * validation so crash recovery resumes only uncompleted identities with fresh verification.
 */
export async function handleWorkerV2Checkpoint(request, rawBodyText, env, options = {}) {
  if (request.method.toUpperCase() !== "POST") {
    return { ok: false, status: 405, code: "METHOD_NOT_ALLOWED", error: "Use POST for /api/worker/v2/checkpoint." };
  }

  const auth = await verifyWorkerV2Request(request, rawBodyText, env, options);
  if (!auth.ok) return auth;

  const parsed = parseJsonBodySafe(rawBodyText);
  if (!parsed.ok) return parsed;
  const body = parsed.data;

  const jobId = typeof body.job_id === "string" ? body.job_id.trim() : "";
  const leaseToken = typeof body.lease_token === "string" ? body.lease_token.trim() : "";
  const attemptNo = Number(body.attempt_no);
  const fencingToken = Number(body.fencing_token);

  if (
    !jobId ||
    !leaseToken ||
    !Number.isInteger(attemptNo) ||
    attemptNo < 1 ||
    !Number.isInteger(fencingToken) ||
    fencingToken < 1
  ) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_CHECKPOINT_PAYLOAD",
      error: "job_id, lease_token, positive integer attempt_no, and positive integer fencing_token are required.",
    };
  }

  const job = await env.DB.prepare("SELECT * FROM qa_jobs WHERE id = ? LIMIT 1").bind(jobId).first();
  if (!job) {
    return { ok: false, status: 404, code: "JOB_NOT_FOUND", error: "QA job not found." };
  }

  // Check stale fencing / cancelled / paused / attempt mismatch FIRST before lease hash check
  if (
    Number(job.fencing_token || 0) !== fencingToken ||
    Number(job.attempt_no) !== attemptNo ||
    job.paused_at ||
    (job.status !== "leased" && job.status !== "running")
  ) {
    await writeWorkerAuditSafe(env, {
      eventType: "worker.stale_checkpoint_rejected",
      targetId: job.id,
      outcome: "denied",
      metadata: {
        device_id: auth.device_id,
        provided_fencing_token: fencingToken,
        current_fencing_token: Number(job.fencing_token || 0),
        provided_attempt_no: attemptNo,
        current_attempt_no: Number(job.attempt_no),
        job_status: job.status,
      },
    });
    return {
      ok: false,
      status: 409,
      code: "STALE_FENCING_TOKEN",
      error: "Stale fencing_token or inactive lease; checkpoint rejected.",
    };
  }

  if (job.assigned_device_id !== auth.device_id) {
    return { ok: false, status: 403, code: "WRONG_DEVICE_FOR_JOB", error: "Job is leased to another device." };
  }

  const providedHash = await sha256Hex(leaseToken);
  if (!job.active_lease_hash || !timingSafeEqualStr(providedHash, job.active_lease_hash)) {
    return { ok: false, status: 403, code: "INVALID_LEASE_TOKEN", error: "Invalid lease_token." };
  }

  const nowIso = new Date(auth.nowMs).toISOString();
  const leaseUntilMs = parseUtcMs(job.leased_until);
  if (!Number.isFinite(leaseUntilMs) || leaseUntilMs <= auth.nowMs) {
    return {
      ok: false,
      status: 409,
      code: "STALE_FENCING_TOKEN",
      error: "Lease has expired; stale checkpoint rejected.",
    };
  }

  const entries = Array.isArray(body.identities)
    ? body.identities
    : body.opaque_id
      ? [body]
      : [];
  if (entries.length === 0) {
    return {
      ok: false,
      status: 422,
      code: "CHECKPOINT_IDENTITY_REQUIRED",
      error: "Provide opaque_id + lifecycle_state (or non-empty identities array).",
    };
  }

  const checkpointed = [];
  for (const entry of entries) {
    const res = await persistAttemptIdentityCheckpoint(env, job, attemptNo, entry, nowIso);
    if (!res.ok) return res;
    checkpointed.push(res);
  }

  if (body.device_health && typeof body.device_health === "object") {
    try {
      await recordDeviceHealthEvent(env, auth.device_id, body.device_health, nowIso);
    } catch {
      // non-fatal
    }
  }

  const agg = await computeJobIdentityAggregation(env, job);
  const touchRes = await env.DB.prepare(
    `UPDATE qa_jobs
     SET status = 'running',
         identity_counts_json = ?,
         updated_at = ?
     WHERE id = ?
       AND assigned_device_id = ?
       AND attempt_no = ?
       AND COALESCE(fencing_token, 0) = ?
       AND active_lease_hash = ?
       AND paused_at IS NULL
       AND status IN ('leased', 'running')
       AND julianday(leased_until) > julianday(?)`
  )
    .bind(
      JSON.stringify(agg.counts),
      nowIso,
      job.id,
      auth.device_id,
      attemptNo,
      fencingToken,
      job.active_lease_hash,
      nowIso
    )
    .run();

  if (Number(touchRes?.meta?.changes ?? touchRes?.changes ?? 0) !== 1) {
    return {
      ok: false,
      status: 409,
      code: "STALE_FENCING_TOKEN",
      error: "Lease or fencing_token changed concurrently during checkpoint.",
    };
  }

  // Plan quota hard stop: signal daemon to stop identity switches once job reaches max_identities_limit
  const stopQuotaReached =
    Number(job.max_identities_limit || 0) > 0 && agg.counts.completed >= Number(job.max_identities_limit);

  // V12-D: Express Preemption check on L2_deep jobs (+ optional inline yield right after checkpoint)
  const waitingExpressCount =
    job.queue_lane === "L2_deep" ? await hasWaitingExpressJob(env, auth.device_id, nowIso) : 0;
  const yieldForExpress = waitingExpressCount > 0;

  if (body.yield_for_express === true) {
    const nextFence = fencingToken + 1;
    await env.DB.prepare(
      `UPDATE qa_jobs
       SET status = 'queued',
           active_lease_hash = NULL,
           leased_until = NULL,
           next_retry_at = NULL,
           max_attempts = max_attempts + 1,
           fencing_token = ?,
           updated_at = ?
       WHERE id = ?
         AND assigned_device_id = ?
         AND attempt_no = ?
         AND COALESCE(fencing_token, 0) = ?`
    )
      .bind(nextFence, nowIso, job.id, auth.device_id, attemptNo, fencingToken)
      .run();

    try {
      await releaseAccountLeasesForJob(env, job.id, "checkpoint_yield_for_express", { nowIso });
    } catch {
      // Non-fatal on pre-0007 DBs
    }

    await writeWorkerAuditSafe(env, {
      eventType: "worker.v12d_yielded_for_express",
      targetId: job.id,
      outcome: "yielded",
      metadata: {
        device_id: auth.device_id,
        attempt_no: attemptNo,
        completed_identities: agg.counts.completed,
        waiting_express_count: waitingExpressCount,
      },
    });

    return {
      ok: true,
      status: 200,
      job_id: job.id,
      attempt_no: attemptNo,
      fencing_token: nextFence,
      job_status: "queued",
      yielded: true,
      yield_for_express: true,
      waiting_express_count: waitingExpressCount,
      stop_quota_reached: stopQuotaReached,
      checkpointed,
      identity_counts: agg.counts,
    };
  }

  return {
    ok: true,
    status: 200,
    job_id: job.id,
    attempt_no: attemptNo,
    fencing_token: fencingToken,
    checkpointed,
    identity_counts: agg.counts,
    yield_for_express: yieldForExpress,
    waiting_express_count: waitingExpressCount,
    stop_quota_reached: stopQuotaReached,
  };
}

/**
 * V12-D — POST /api/worker/v2/yield
 * Cleanly yields an active `L2_deep` (or preempted) job back to `queued` without penalty or
 * attempt exhaustion (increments `max_attempts` + 1 while keeping `attempt_no` monotonic) and
 * preserves 100% of completed identities `1..k` in `qa_attempt_identities` so the next poll can
 * serve waiting `L0_express` jobs immediately and later resume `L2_deep` from identity `k+1`.
 */
export async function handleWorkerV2Yield(request, rawBodyText, env, options = {}) {
  if (request.method.toUpperCase() !== "POST") {
    return { ok: false, status: 405, code: "METHOD_NOT_ALLOWED", error: "Use POST for /api/worker/v2/yield." };
  }

  const auth = await verifyWorkerV2Request(request, rawBodyText, env, options);
  if (!auth.ok) return auth;

  const parsed = parseJsonBodySafe(rawBodyText);
  if (!parsed.ok) return parsed;
  const body = parsed.data;

  const jobId = typeof body.job_id === "string" ? body.job_id.trim() : "";
  const leaseToken = typeof body.lease_token === "string" ? body.lease_token.trim() : "";
  const attemptNo = Number(body.attempt_no);
  const fencingToken = Number(body.fencing_token);

  if (
    !jobId ||
    !leaseToken ||
    !Number.isInteger(attemptNo) ||
    attemptNo < 1 ||
    !Number.isInteger(fencingToken) ||
    fencingToken < 1
  ) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_YIELD_PAYLOAD",
      error: "job_id, lease_token, positive integer attempt_no, and positive integer fencing_token are required.",
    };
  }

  const job = await env.DB.prepare("SELECT * FROM qa_jobs WHERE id = ? LIMIT 1").bind(jobId).first();
  if (!job) {
    return { ok: false, status: 404, code: "JOB_NOT_FOUND", error: "QA job not found." };
  }
  if (job.assigned_device_id !== auth.device_id) {
    return { ok: false, status: 403, code: "WRONG_DEVICE_FOR_JOB", error: "Job is leased to another device." };
  }
  if (
    Number(job.fencing_token || 0) !== fencingToken ||
    Number(job.attempt_no) !== attemptNo ||
    job.paused_at ||
    (job.status !== "leased" && job.status !== "running")
  ) {
    return {
      ok: false,
      status: 409,
      code: "STALE_FENCING_TOKEN",
      error: "Stale fencing_token or inactive lease; yield rejected.",
    };
  }

  const providedHash = await sha256Hex(leaseToken);
  if (!job.active_lease_hash || !timingSafeEqualStr(providedHash, job.active_lease_hash)) {
    return { ok: false, status: 403, code: "INVALID_LEASE_TOKEN", error: "Invalid lease_token." };
  }

  const nowIso = new Date(auth.nowMs).toISOString();
  const nextFence = fencingToken + 1;
  const completedIds = await getCompletedIdentitiesForJob(env, job.id);

  // Return cleanly to `queued` with ZERO retry penalty (max_attempts += 1) while keeping attempt_no monotonic
  const updRes = await env.DB.prepare(
    `UPDATE qa_jobs
     SET status = 'queued',
         active_lease_hash = NULL,
         leased_until = NULL,
         next_retry_at = NULL,
         max_attempts = max_attempts + 1,
         fencing_token = ?,
         updated_at = ?
     WHERE id = ?
       AND assigned_device_id = ?
       AND attempt_no = ?
       AND COALESCE(fencing_token, 0) = ?
       AND active_lease_hash = ?
       AND status IN ('leased', 'running')`
  )
    .bind(nextFence, nowIso, job.id, auth.device_id, attemptNo, fencingToken, job.active_lease_hash)
    .run();

  if (Number(updRes?.meta?.changes ?? updRes?.changes ?? 0) !== 1) {
    return { ok: false, status: 409, code: "STALE_FENCING_TOKEN", error: "Lease state changed concurrently." };
  }

  try {
    await releaseAccountLeasesForJob(env, job.id, "job_yielded", { nowIso });
  } catch {
    // Non-fatal on pre-0007 DBs
  }

  await writeWorkerAuditSafe(env, {
    eventType: "worker.v12d_yielded_for_express",
    targetId: job.id,
    outcome: "yielded",
    metadata: {
      device_id: auth.device_id,
      attempt_no: attemptNo,
      preserved_completed_count: completedIds.length,
      reason: typeof body.reason === "string" ? body.reason.slice(0, 120) : "yield_for_express",
    },
  });

  return {
    ok: true,
    status: 200,
    job_id: job.id,
    job_status: "queued",
    yielded: true,
    preserved_completed_identities: completedIds,
    attempt_no: attemptNo,
    max_attempts: Number(job.max_attempts || 3) + 1,
    fencing_token: nextFence,
  };
}

/**
 * V12-D — POST /api/worker/v2/artifacts/upload
 * Signed upload of redacted evidence artifact binary into Cloudflare R2 (`QA_ARTIFACTS_BUCKET`),
 * verifying exact SHA-256 and `redacted = 1` before recording metadata-only row in D1 `qa_artifacts`.
 */
export async function handleWorkerV2ArtifactUpload(request, rawBodyText, env, options = {}) {
  if (request.method.toUpperCase() !== "POST") {
    return { ok: false, status: 405, code: "METHOD_NOT_ALLOWED", error: "Use POST for /api/worker/v2/artifacts/upload." };
  }
  const auth = await verifyWorkerV2Request(request, rawBodyText, env, {
    ...options,
    maxBodyBytes: options.maxBodyBytes ?? WORKER_ARTIFACT_UPLOAD_MAX_BODY_BYTES,
  });
  if (!auth.ok) return auth;

  const parsed = parseJsonBodySafe(rawBodyText);
  if (!parsed.ok) return parsed;
  const body = parsed.data;

  const jobId = typeof body.job_id === "string" ? body.job_id.trim() : "";
  const leaseToken = typeof body.lease_token === "string" ? body.lease_token.trim() : "";
  const attemptNo = Number(body.attempt_no);
  const fencingToken = Number(body.fencing_token);

  if (!jobId || !leaseToken || !Number.isInteger(attemptNo) || attemptNo < 1 || !Number.isInteger(fencingToken) || fencingToken < 1) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_ARTIFACT_UPLOAD_PAYLOAD",
      error: "job_id, lease_token, positive integer attempt_no, and positive integer fencing_token are required.",
    };
  }

  const nowIso = new Date(auth.nowMs).toISOString();
  const job = await env.DB.prepare(
    `SELECT *, (leased_until IS NOT NULL AND julianday(leased_until) > julianday(?)) AS lease_valid
     FROM qa_jobs WHERE id = ? LIMIT 1`
  )
    .bind(nowIso, jobId)
    .first();
  if (!job) return { ok: false, status: 404, code: "JOB_NOT_FOUND", error: "QA job not found." };
  if (job.assigned_device_id !== auth.device_id) {
    return { ok: false, status: 403, code: "WRONG_DEVICE_FOR_JOB", error: "Job is leased to another device." };
  }
  if (
    Number(job.fencing_token || 0) !== fencingToken ||
    Number(job.attempt_no) !== attemptNo ||
    job.paused_at ||
    (job.status !== "leased" && job.status !== "running")
  ) {
    return { ok: false, status: 409, code: "STALE_FENCING_TOKEN", error: "Stale fencing_token or inactive lease." };
  }

  const providedHash = await sha256Hex(leaseToken);
  if (!job.active_lease_hash || !timingSafeEqualStr(providedHash, job.active_lease_hash)) {
    return { ok: false, status: 403, code: "INVALID_LEASE_TOKEN", error: "Invalid lease_token." };
  }

  if (Number(job.lease_valid) !== 1) {
    return {
      ok: false,
      status: 409,
      code: "LEASE_EXPIRED",
      error: "Lease has expired; artifact upload rejected.",
    };
  }

  return uploadRedactedArtifactToR2(env, job, auth, body, nowIso);
}

/**
 * P0-12: Enforce strict device-lease authorization before serving APK metadata or bytes to a worker.
 * Requires a valid `job_id` actively leased to `auth.device_id` (`status IN ('leased', 'running')`
 * and `julianday(leased_until) > julianday(nowIso)`). Rejects raw untrusted `apk_r2_key` lookups.
 */
async function verifyDeviceLeaseForApkAccess(env, auth, jobId, releaseId = null) {
  const cleanJobId = typeof jobId === "string" ? jobId.trim() : "";
  if (!cleanJobId) {
    return {
      ok: false,
      status: 400,
      code: "JOB_ID_REQUIRED",
      error: "An authorized leased job_id is required to access release APKs.",
    };
  }
  const nowIso = new Date(auth.nowMs).toISOString();
  const job = await env.DB.prepare(
    `SELECT *, (leased_until IS NOT NULL AND julianday(leased_until) > julianday(?)) AS lease_valid
     FROM qa_jobs WHERE id = ? LIMIT 1`
  )
    .bind(nowIso, cleanJobId)
    .first();

  if (!job) {
    return { ok: false, status: 404, code: "JOB_NOT_FOUND", error: "QA job not found." };
  }
  if (job.assigned_device_id !== auth.device_id) {
    return { ok: false, status: 403, code: "WRONG_DEVICE_FOR_JOB", error: "Job is not leased to this device." };
  }
  if (job.paused_at || (job.status !== "leased" && job.status !== "running")) {
    return { ok: false, status: 409, code: "JOB_NOT_ACTIVE", error: `Job status '${job.status}' is not actively leased.` };
  }
  if (Number(job.lease_valid) !== 1) {
    return { ok: false, status: 409, code: "LEASE_EXPIRED", error: "Job lease has expired." };
  }
  const cleanRelId = typeof releaseId === "string" ? releaseId.trim() : "";
  if (cleanRelId && job.release_id && cleanRelId !== job.release_id) {
    return { ok: false, status: 403, code: "RELEASE_MISMATCH", error: "release_id does not match leased job." };
  }
  return { ok: true, job };
}

/**
 * V12-D — POST /api/worker/v2/apk/fetch-meta
 */
export async function handleWorkerV2ApkFetchMeta(request, rawBodyText, env, options = {}) {
  if (request.method.toUpperCase() !== "POST") {
    return { ok: false, status: 405, code: "METHOD_NOT_ALLOWED", error: "Use POST for /api/worker/v2/apk/fetch-meta." };
  }
  const auth = await verifyWorkerV2Request(request, rawBodyText, env, options);
  if (!auth.ok) return auth;

  const parsed = parseJsonBodySafe(rawBodyText);
  if (!parsed.ok) return parsed;
  const body = parsed.data;

  const leaseCheck = await verifyDeviceLeaseForApkAccess(
    env,
    auth,
    typeof body.job_id === "string" ? body.job_id.trim() : "",
    typeof body.release_id === "string" ? body.release_id.trim() : null
  );
  if (!leaseCheck.ok) return leaseCheck;

  return fetchApkMetadataForWorker(env, {
    jobId: leaseCheck.job.id,
  });
}

/**
 * V12-D — GET /api/worker/v2/apk/download
 */
export async function handleWorkerV2ApkDownload(request, rawBodyText, env, options = {}) {
  if (request.method.toUpperCase() !== "GET") {
    return { ok: false, status: 405, code: "METHOD_NOT_ALLOWED", error: "Use GET for /api/worker/v2/apk/download." };
  }
  const auth = await verifyWorkerV2Request(request, rawBodyText, env, options);
  if (!auth.ok) return auth;

  const url = new URL(request.url);
  const leaseCheck = await verifyDeviceLeaseForApkAccess(
    env,
    auth,
    url.searchParams.get("job_id") || "",
    url.searchParams.get("release_id") || null
  );
  if (!leaseCheck.ok) return leaseCheck;

  return downloadVerifiedApkFromR2(env, {
    jobId: leaseCheck.job.id,
    returnStream: Boolean(options.returnStream),
  });
}

/**
 * Q02, Q03, Q06, E09 — POST /api/worker/v2/complete
 * - Validates full job/device/campaign/release/attempt/lease binding & non-expiry.
 * - Identical duplicate completion for (job_id, attempt_no) returns idempotent 200.
 * - Conflicting payload or expired/reclaimed lease rejected with 409 STALE_OR_CONFLICTING_COMPLETION.
 * - Atomically writes `qa_runs` + `qa_artifacts` + updates `qa_jobs`.
 */
export async function handleWorkerV2Complete(request, rawBodyText, env, options = {}) {
  if (request.method.toUpperCase() !== "POST") {
    return { ok: false, status: 405, code: "METHOD_NOT_ALLOWED", error: "Use POST for /api/worker/v2/complete." };
  }

  const auth = await verifyWorkerV2Request(request, rawBodyText, env, {
    ...options,
    maxBodyBytes: options.maxBodyBytes ?? WORKER_COMPLETE_MAX_BODY_BYTES,
  });
  if (!auth.ok) return auth;

  const parsed = parseJsonBodySafe(rawBodyText);
  if (!parsed.ok) return parsed;
  const body = parsed.data;

  const jobId = typeof body.job_id === "string" ? body.job_id.trim() : "";
  const campaignId = typeof body.campaign_id === "string" ? body.campaign_id.trim() : "";
  const releaseId = typeof body.release_id === "string" ? body.release_id.trim() : "";
  const leaseToken = typeof body.lease_token === "string" ? body.lease_token.trim() : "";
  const attemptNo = Number(body.attempt_no);

  if (!jobId || !campaignId || !releaseId || !leaseToken || !Number.isInteger(attemptNo) || attemptNo < 1) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_COMPLETION_PAYLOAD",
      error: "job_id, campaign_id, release_id, lease_token, and positive integer attempt_no are required.",
    };
  }

  if (body.device_id && body.device_id !== auth.device_id) {
    return { ok: false, status: 403, code: "DEVICE_MISMATCH", error: "Body device_id does not match signed header." };
  }

  const job = await env.DB.prepare("SELECT * FROM qa_jobs WHERE id = ? LIMIT 1").bind(jobId).first();
  if (!job) {
    return { ok: false, status: 404, code: "JOB_NOT_FOUND", error: "QA job not found." };
  }

  // Q03: Strict cross-entity binding checks before any mutation
  if (job.campaign_id !== campaignId) {
    return { ok: false, status: 403, code: "CAMPAIGN_MISMATCH", error: "campaign_id does not match job." };
  }
  if (job.release_id !== releaseId) {
    return { ok: false, status: 403, code: "RELEASE_MISMATCH", error: "release_id does not match job." };
  }

  // Q06: Check for duplicate/idempotent completion vs conflicting completion on (job_id, attempt_no)
  const existingRun = await env.DB.prepare(
    `SELECT * FROM qa_runs WHERE job_id = ? AND attempt_no = ? LIMIT 1`
  )
    .bind(job.id, attemptNo)
    .first();

  if (existingRun && existingRun.outcome !== "running") {
    if (existingRun.device_id !== auth.device_id) {
      return {
        ok: false,
        status: 403,
        code: "WRONG_DEVICE_FOR_JOB",
        error: "This attempt was completed by a different device.",
      };
    }

    if (Number(job.attempt_no) === attemptNo && job.active_lease_hash) {
      const providedHash = await sha256Hex(leaseToken);
      if (!timingSafeEqualStr(providedHash, job.active_lease_hash)) {
        return {
          ok: false,
          status: 403,
          code: "INVALID_LEASE_TOKEN",
          error: "Invalid lease_token for completed attempt.",
        };
      }
    }

    const incomingManifest =
      typeof body.manifest_sha256 === "string" ? body.manifest_sha256.trim().toLowerCase() : "";
    const incomingOutcome = typeof body.outcome === "string" ? body.outcome.trim() : "";

    const metricsObj = body.metrics && typeof body.metrics === "object" ? body.metrics : body;
    const sameMetrics =
      (metricsObj.ram_pss_mb ?? null) === (existingRun.ram_pss_mb ?? null) &&
      (metricsObj.ram_status || "not_measured") === existingRun.ram_status &&
      (metricsObj.jank_pct ?? null) === (existingRun.jank_pct ?? null) &&
      (metricsObj.jank_status || "not_measured") === existingRun.jank_status &&
      (metricsObj.crash_count ?? null) === (existingRun.crash_count ?? null) &&
      (metricsObj.crash_status || "not_measured") === existingRun.crash_status &&
      (metricsObj.anr_count ?? null) === (existingRun.anr_count ?? null) &&
      (metricsObj.anr_status || "not_measured") === existingRun.anr_status &&
      (body.observed_package ?? null) === (existingRun.observed_package ?? null) &&
      (body.observed_version_code ?? null) === (existingRun.observed_version_code ?? null);

    if (
      incomingManifest &&
      existingRun.manifest_sha256 === incomingManifest &&
      existingRun.outcome === incomingOutcome &&
      sameMetrics
    ) {
      let replayIdentityCounts = null;
      if (job.identity_counts_json) {
        try {
          replayIdentityCounts = JSON.parse(job.identity_counts_json);
        } catch {
          replayIdentityCounts = null;
        }
      }
      return {
        ok: true,
        status: 200,
        idempotent_replay: true,
        run_id: existingRun.id,
        job_id: job.id,
        attempt_no: attemptNo,
        fencing_token: Number(job.fencing_token || 0),
        outcome: existingRun.outcome,
        evidence_status: existingRun.evidence_status,
        rejection_reason: existingRun.rejection_reason,
        job_status: job.status,
        aggregate_outcome: job.aggregate_outcome || null,
        identity_counts: replayIdentityCounts,
        manifest_sha256: existingRun.manifest_sha256,
      };
    }

    await writeWorkerAuditSafe(env, {
      eventType: "worker.conflicting_completion_rejected",
      targetId: job.id,
      outcome: "denied",
      metadata: { device_id: auth.device_id, attempt_no: attemptNo },
    });
    return {
      ok: false,
      status: 409,
      code: "STALE_OR_CONFLICTING_COMPLETION",
      error: "A conflicting completion payload was submitted for an already-completed job attempt.",
    };
  }

  // Q02 & Q03 & C-018: Check fencing_token, active attempt, device ownership, lease token hash, and non-expiry
  const hasFencingToken = body.fencing_token !== undefined && body.fencing_token !== null;
  const fencingToken = hasFencingToken ? Number(body.fencing_token) : null;
  if (hasFencingToken && (!Number.isInteger(fencingToken) || fencingToken < 1)) {
    return { ok: false, status: 400, code: "INVALID_FENCING_TOKEN", error: "fencing_token must be a positive integer." };
  }

  if (hasFencingToken && Number(job.fencing_token || 0) !== fencingToken) {
    await writeWorkerAuditSafe(env, {
      eventType: "worker.stale_fencing_token_rejected",
      targetId: job.id,
      outcome: "denied",
      metadata: {
        device_id: auth.device_id,
        provided_fencing_token: fencingToken,
        current_fencing_token: Number(job.fencing_token || 0),
        attempt_no: attemptNo,
      },
    });
    return {
      ok: false,
      status: 409,
      code: "STALE_FENCING_TOKEN",
      error: `Fencing token ${fencingToken} is stale (current ${Number(job.fencing_token || 0)}).`,
    };
  }
  if (job.paused_at) {
    return {
      ok: false,
      status: 409,
      code: hasFencingToken ? "STALE_FENCING_TOKEN" : "STALE_OR_CONFLICTING_COMPLETION",
      error: "Job is paused and active lease was revoked.",
    };
  }
  if (Number(job.attempt_no) !== attemptNo) {
    return {
      ok: false,
      status: 409,
      code: hasFencingToken ? "STALE_FENCING_TOKEN" : "STALE_OR_CONFLICTING_COMPLETION",
      error: `Attempt ${attemptNo} is stale or does not match active attempt ${job.attempt_no}.`,
    };
  }
  if (job.assigned_device_id !== auth.device_id) {
    return {
      ok: false,
      status: 403,
      code: "WRONG_DEVICE_FOR_JOB",
      error: "Job is not currently leased to this device.",
    };
  }
  if (job.status !== "leased" && job.status !== "running") {
    return {
      ok: false,
      status: 409,
      code: hasFencingToken ? "STALE_FENCING_TOKEN" : "STALE_OR_CONFLICTING_COMPLETION",
      error: `Job status '${job.status}' cannot accept completion.`,
    };
  }

  const providedLeaseHash = await sha256Hex(leaseToken);
  if (!job.active_lease_hash || !timingSafeEqualStr(providedLeaseHash, job.active_lease_hash)) {
    return { ok: false, status: 403, code: "INVALID_LEASE_TOKEN", error: "Invalid lease_token for active lease." };
  }

  const nowIso = new Date(auth.nowMs).toISOString();
  const leaseUntilMs = parseUtcMs(job.leased_until);
  if (!Number.isFinite(leaseUntilMs) || leaseUntilMs <= auth.nowMs) {
    return {
      ok: false,
      status: 409,
      code: hasFencingToken ? "STALE_FENCING_TOKEN" : "STALE_OR_CONFLICTING_COMPLETION",
      error: "Lease has expired; stale completion rejected.",
    };
  }

  // Evaluate evidence & V12-C artifact integrity (C-022 redacted_excluded, C-023 missing, C-024 hash mismatch, QA-08)
  const release = await env.DB.prepare("SELECT * FROM app_releases WHERE id = ? LIMIT 1")
    .bind(job.release_id)
    .first();
  const evalRes = evaluateRunEvidence(job, release, auth.device, { ...body, artifacts: [] });
  if (!evalRes.ok) return evalRes;

  const v12cArtCheck = await verifyV12cArtifacts(body.artifacts);
  let finalEvidenceStatus = evalRes.evidence_status;
  let finalRejectionReason = evalRes.rejection_reason;
  if (v12cArtCheck.has_missing || v12cArtCheck.has_hash_mismatch) {
    finalEvidenceStatus = "rejected";
    finalRejectionReason = finalRejectionReason || v12cArtCheck.rejection_code;
  }

  // Persist any inline V12-C identity_results before locking/aggregating (validates 422 cleanly before lock)
  if (Array.isArray(body.identity_results) && body.identity_results.length > 0) {
    for (const idEntry of body.identity_results) {
      const cpRes = await persistAttemptIdentityCheckpoint(env, job, attemptNo, idEntry, nowIso);
      if (!cpRes.ok) return cpRes;
    }
  }

  if (body.device_health && typeof body.device_health === "object") {
    try {
      await recordDeviceHealthEvent(env, auth.device_id, body.device_health, nowIso);
    } catch {
      // non-fatal
    }
  }

  const expectedFencing = Number(job.fencing_token || 0);

  // Atomically lock job into 'evidence_validation' before inserting run + artifacts (prevents race with watchdog/duplicate)
  const lockRes = await env.DB.prepare(
    `UPDATE qa_jobs
     SET status = 'evidence_validation', updated_at = ?
     WHERE id = ?
       AND assigned_device_id = ?
       AND attempt_no = ?
       AND COALESCE(fencing_token, 0) = ?
       AND active_lease_hash = ?
       AND paused_at IS NULL
       AND status IN ('leased', 'running')
       AND julianday(leased_until) > julianday(?)`
  )
    .bind(nowIso, job.id, auth.device_id, attemptNo, expectedFencing, job.active_lease_hash, nowIso)
    .run();

  if (Number(lockRes?.meta?.changes ?? lockRes?.changes ?? 0) !== 1) {
    return {
      ok: false,
      status: 409,
      code: hasFencingToken ? "STALE_FENCING_TOKEN" : "STALE_OR_CONFLICTING_COMPLETION",
      error: "Lease expired or changed concurrently before completion lock.",
    };
  }

  // Compute V12-C per-identity aggregate outcome if job has identity scope or attempt identities (C-025, C-026)
  let requestedIdentities = [];
  try {
    const parsedIds = JSON.parse(job.requested_identities_json || "[]");
    if (Array.isArray(parsedIds)) requestedIdentities = parsedIds;
  } catch {
    requestedIdentities = [];
  }
  const hasAttemptIdentitiesRow = await env.DB.prepare(
    "SELECT COUNT(*) AS cnt FROM qa_attempt_identities WHERE job_id = ?"
  )
    .bind(job.id)
    .first()
    .catch(() => ({ cnt: 0 }));

  const isV12cIdentityJob =
    requestedIdentities.length > 0 || Number(hasAttemptIdentitiesRow?.cnt || 0) > 0;

  let finalJobStatus =
    finalEvidenceStatus === "rejected"
      ? "failed"
      : evalRes.outcome === "passed"
        ? "succeeded"
        : evalRes.outcome === "failed"
          ? "failed"
          : "inconclusive";
  let aggregateOutcome =
    finalJobStatus === "succeeded"
      ? "complete"
      : finalJobStatus === "failed"
        ? "failed"
        : "partial";
  let identityCounts = null;
  let smokePassedClean = false;
  let resolvedSessionMode = "anonymous_smoke";

  if (isV12cIdentityJob) {
    const agg = await computeJobIdentityAggregation(env, job, {
      evidenceRejected: finalEvidenceStatus === "rejected",
    });
    identityCounts = agg.counts;
    aggregateOutcome = agg.aggregate_outcome;
    finalJobStatus = agg.mapped_job_status;
    smokePassedClean = Boolean(agg.smoke_passed);
    resolvedSessionMode = agg.session_mode || "anonymous_smoke";
  }

  const runId = existingRun && existingRun.outcome === "running" ? existingRun.id : randomId("run_", 10);
  const rawStartedAt =
    typeof body.started_at === "string" && body.started_at.trim()
      ? body.started_at.trim()
      : job.lease_started_at || nowIso;
  const rawCompletedAt =
    typeof body.completed_at === "string" && body.completed_at.trim()
      ? body.completed_at.trim()
      : nowIso;
  const startedMs = Date.parse(rawStartedAt);
  const completedMs = Date.parse(rawCompletedAt);
  const startedAt =
    Number.isFinite(startedMs) && Number.isFinite(completedMs) && startedMs > completedMs
      ? rawCompletedAt
      : rawStartedAt;
  const completedAt = rawCompletedAt;

  const stmts = [
    env.DB.prepare(
      `INSERT INTO qa_runs (
         id, job_id, attempt_no, campaign_id, release_id, device_id,
         observed_package, observed_version_code, observed_version_name,
         outcome, evidence_status, rejection_reason,
         ram_pss_mb, ram_status, jank_pct, jank_status,
         crash_count, crash_status, anr_count, anr_status,
         steps_json, manifest_sha256, started_at, completed_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(job_id, attempt_no) DO UPDATE SET
         observed_package = excluded.observed_package,
         observed_version_code = excluded.observed_version_code,
         observed_version_name = excluded.observed_version_name,
         outcome = excluded.outcome,
         evidence_status = excluded.evidence_status,
         rejection_reason = excluded.rejection_reason,
         ram_pss_mb = excluded.ram_pss_mb,
         ram_status = excluded.ram_status,
         jank_pct = excluded.jank_pct,
         jank_status = excluded.jank_status,
         crash_count = excluded.crash_count,
         crash_status = excluded.crash_status,
         anr_count = excluded.anr_count,
         anr_status = excluded.anr_status,
         steps_json = excluded.steps_json,
         manifest_sha256 = excluded.manifest_sha256,
         started_at = CASE
           WHEN excluded.started_at IS NOT NULL AND (qa_runs.started_at IS NULL OR excluded.started_at < qa_runs.started_at)
             THEN excluded.started_at
           ELSE qa_runs.started_at
         END,
         completed_at = excluded.completed_at`
    ).bind(
      runId,
      job.id,
      attemptNo,
      job.campaign_id,
      job.release_id,
      auth.device_id,
      evalRes.observed_package,
      evalRes.observed_version_code,
      evalRes.observed_version_name,
      evalRes.outcome,
      finalEvidenceStatus,
      finalRejectionReason,
      evalRes.ram_pss_mb,
      evalRes.ram_status,
      evalRes.jank_pct,
      evalRes.jank_status,
      evalRes.crash_count,
      evalRes.crash_status,
      evalRes.anr_count,
      evalRes.anr_status,
      JSON.stringify(evalRes.steps),
      evalRes.manifest_sha256,
      startedAt,
      completedAt
    ),
    env.DB.prepare(
      `UPDATE qa_jobs
       SET status = ?,
           aggregate_outcome = ?,
           identity_counts_json = COALESCE(?, identity_counts_json),
           leased_until = NULL,
           last_error_code = ?,
           last_error_message = ?,
           updated_at = ?,
           completed_at = ?
       WHERE id = ? AND status = 'evidence_validation' AND attempt_no = ?`
    ).bind(
      finalJobStatus,
      aggregateOutcome,
      identityCounts ? JSON.stringify(identityCounts) : null,
      finalRejectionReason || evalRes.reason_code || null,
      typeof body.error_message === "string" ? body.error_message.slice(0, 240) : finalRejectionReason || null,
      nowIso,
      completedAt,
      job.id,
      attemptNo
    ),
  ];

  const expectedR2JobPrefix = `${String(job.id || "").trim().replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 96)}/`;
  for (const art of v12cArtCheck.artifacts) {
    // P0-11: Prevent cross-run / cross-tenant artifact_id stealing & preserve historical 14-day rows
    let targetArtId = art.artifact_id || randomId("art_", 10);
    if (art.artifact_id) {
      const existingArt = await env.DB.prepare("SELECT id, run_id FROM qa_artifacts WHERE id = ? LIMIT 1")
        .bind(art.artifact_id)
        .first();
      if (existingArt && existingArt.run_id !== runId) {
        const namespaced = `${runId}_${art.artifact_id}`.slice(0, 128);
        const collisionCheck = await env.DB.prepare("SELECT id, run_id FROM qa_artifacts WHERE id = ? LIMIT 1")
          .bind(namespaced)
          .first();
        targetArtId = collisionCheck && collisionCheck.run_id !== runId ? randomId("art_", 10) : namespaced;
      }
    }

    // Never allow a completion payload to attach another job's R2 object key
    const safeR2Key =
      typeof art.r2_object_key === "string" && art.r2_object_key.startsWith(expectedR2JobPrefix)
        ? art.r2_object_key
        : null;
    const safeBackend = art.storage_backend === "r2_object" && safeR2Key ? "r2_object" : "local_ref";

    stmts.push(
      env.DB.prepare(
        `INSERT INTO qa_artifacts (
           id, run_id, kind, storage_ref, sha256, expected_sha256,
           byte_size, redacted, artifact_status, case_id, opaque_id,
           retention_days, source, r2_object_key, content_type, storage_backend, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           storage_ref = CASE
             WHEN qa_artifacts.storage_backend = 'r2_object' AND qa_artifacts.storage_ref LIKE 'r2://%' AND excluded.storage_backend <> 'r2_object'
             THEN qa_artifacts.storage_ref
             ELSE excluded.storage_ref
           END,
           sha256 = excluded.sha256,
           byte_size = excluded.byte_size,
           artifact_status = excluded.artifact_status,
           r2_object_key = COALESCE(excluded.r2_object_key, qa_artifacts.r2_object_key),
           content_type = COALESCE(excluded.content_type, qa_artifacts.content_type),
           storage_backend = CASE
             WHEN excluded.storage_backend = 'r2_object' OR qa_artifacts.storage_backend = 'r2_object' THEN 'r2_object'
             ELSE excluded.storage_backend
           END
         WHERE qa_artifacts.run_id = excluded.run_id`
      ).bind(
        targetArtId,
        runId,
        art.kind,
        art.storage_ref,
        art.sha256,
        art.expected_sha256,
        art.byte_size,
        art.redacted,
        art.artifact_status,
        art.case_id,
        art.opaque_id,
        art.retention_days,
        art.source,
        safeR2Key,
        art.content_type || null,
        safeBackend,
        nowIso
      )
    );
  }

  await env.DB.batch(stmts);

  // V12-F (F-03): Settle leased qa_account_pool accounts (release with cooldown OR quarantine failing accounts)
  let accountLeasesSettled = null;
  try {
    const activeLeasesRes = await env.DB.prepare(
      `SELECT l.id AS lease_id, l.account_id, l.lease_role, p.opaque_id
       FROM qa_account_leases l
       JOIN qa_account_pool p ON p.id = l.account_id
       WHERE l.job_id = ? AND l.fencing_token = ? AND l.status IN ('leased', 'active_verified')`
    )
      .bind(job.id, expectedFencing)
      .all();
    const activeLeases = activeLeasesRes.results || [];
    if (activeLeases.length > 0) {
      const quarantinedMap = new Map();
      const outcomeByOpaqueId = new Map();

      if (Array.isArray(body.account_rotation_summary?.quarantined_accounts)) {
        for (const qEntry of body.account_rotation_summary.quarantined_accounts) {
          const oid = typeof qEntry?.opaque_id === "string" ? qEntry.opaque_id.trim() : "";
          const qReason = typeof qEntry?.quarantine_reason === "string" ? qEntry.quarantine_reason.trim() : "";
          if (oid && V12D_QUARANTINE_REASONS.has(qReason)) {
            quarantinedMap.set(oid, qReason);
          }
        }
      }
      if (Array.isArray(body.identity_results)) {
        for (const ir of body.identity_results) {
          const oid = typeof ir?.opaque_id === "string" ? ir.opaque_id.trim() : "";
          if (!oid) continue;
          const lcState = String(ir?.lifecycle_state || "").trim();
          const rc = String(ir?.reason_code || "").trim();
          outcomeByOpaqueId.set(oid, lcState || evalRes.outcome || "completed");
          if (V12D_QUARANTINE_REASONS.has(rc)) {
            quarantinedMap.set(oid, rc);
          }
        }
      }

      const settledReleased = [];
      const settledQuarantined = [];
      for (const lease of activeLeases) {
        const oid = lease.opaque_id;
        if (quarantinedMap.has(oid)) {
          const qReason = quarantinedMap.get(oid);
          const qRes = await quarantineAccountAndFailover(env, {
            jobId: job.id,
            opaqueId: oid,
            reasonCode: qReason,
            deviceId: auth.device_id,
            fencingToken: expectedFencing,
            includeDecryptedForWorker: false,
            promoteStandby: false,
            nowMs: auth.nowMs,
          });
          if (qRes.ok) {
            settledQuarantined.push({ opaque_id: oid, reason_code: qReason });
          }
        } else {
          const wasExecuted = outcomeByOpaqueId.has(oid) || lease.lease_role === "primary";
          const mappedOutcome = outcomeByOpaqueId.get(oid) || (evalRes.outcome === "passed" ? "completed" : evalRes.outcome);
          const rRes = await releaseAccountLease(env, {
            jobId: job.id,
            opaqueId: oid,
            fencingToken: expectedFencing,
            outcome: wasExecuted ? mappedOutcome : "released",
            cooldownSec: wasExecuted ? DEFAULT_ACCOUNT_COOLDOWN_SEC : 0,
            releaseReason: wasExecuted ? mappedOutcome : "unused_standby_released",
            nowMs: auth.nowMs,
          });
          if (rRes.ok) {
            settledReleased.push({ opaque_id: oid, status: rRes.account_status });
          }
        }
      }
      accountLeasesSettled = {
        released_count: settledReleased.length,
        quarantined_count: settledQuarantined.length,
        released: settledReleased,
        quarantined: settledQuarantined,
      };
    }
  } catch {
    // Non-fatal on pre-0007 databases
  }

  // V12-D: Optional post-job on-device 15-app hot-cache state sync -> qa_hot_cache_packages
  let hotCacheSync = null;
  const rawHotCache =
    body.hot_cache_packages !== undefined
      ? body.hot_cache_packages
      : body.hot_cache_summary !== undefined
        ? body.hot_cache_summary
        : null;
  if (rawHotCache !== null) {
    hotCacheSync = await syncDeviceHotCachePackages(env, auth.device_id, rawHotCache, nowIso);
  }

  // Wave V18 (BP-07): Autonomous Daily Rollup, Live Campaign Vitals Sync & Milestone Report Snapshot
  let dailyRollup = null;
  if (finalEvidenceStatus === "verified") {
    try {
      const patrolDate = completedAt.slice(0, 10);
      const [winRow, priorRollupCountRow, artCountRows, campRow, cfgRow] = await Promise.all([
        env.DB.prepare(
          "SELECT id, started_at, service_days, buffer_days FROM service_windows WHERE campaign_id = ? ORDER BY attempt_no DESC LIMIT 1"
        )
          .bind(job.campaign_id)
          .first()
          .catch(() => null),
        env.DB.prepare(
          "SELECT COUNT(DISTINCT patrol_date) AS cnt FROM campaign_qa_daily_rollups WHERE campaign_id = ? AND patrol_date < ?"
        )
          .bind(job.campaign_id, patrolDate)
          .first()
          .catch(() => ({ cnt: 0 })),
        env.DB.prepare(
          `SELECT kind, COUNT(*) AS cnt FROM qa_artifacts
           WHERE run_id = ? AND artifact_status = 'present'
           GROUP BY kind`
        )
          .bind(runId)
          .all()
          .catch(() => ({ results: [] })),
        env.DB.prepare("SELECT id, user_id, app_name, app_package, status FROM campaigns WHERE id = ? LIMIT 1")
          .bind(job.campaign_id)
          .first()
          .catch(() => null),
        env.DB.prepare("SELECT daily_digest_enabled, auto_report_enabled FROM campaign_qa_config WHERE campaign_id = ? LIMIT 1")
          .bind(job.campaign_id)
          .first()
          .catch(() => null),
      ]);

      let dayNumber = Number(priorRollupCountRow?.cnt || 0) + 1;
      if (winRow?.started_at) {
        const startMs = Date.parse(winRow.started_at);
        const compMs = Date.parse(completedAt);
        if (Number.isFinite(startMs) && Number.isFinite(compMs) && compMs >= startMs) {
          dayNumber = Math.max(1, Math.floor((compMs - startMs) / (24 * 60 * 60 * 1000)) + 1);
        }
      }

      let screenshotsCount = 0;
      let logcatsCount = 0;
      for (const ar of artCountRows?.results || []) {
        if (ar.kind === "screenshot") screenshotsCount += Number(ar.cnt || 0);
        if (ar.kind === "scoped_logcat") logcatsCount += Number(ar.cnt || 0);
      }

      const accountsPassed = Number(identityCounts?.completed || 0);
      const accountsFailed = Number(identityCounts?.failed || 0);
      const accountsBlocked = Number(identityCounts?.blocked || 0);
      const accountsPlanned = Math.max(
        accountsPassed + accountsFailed + accountsBlocked,
        Number(identityCounts?.anonymous_smoke || 0)
      );
      const rollupOutcome = smokePassedClean
        ? "smoke_passed"
        : finalJobStatus === "succeeded"
          ? "passed"
          : aggregateOutcome === "partial"
            ? "partial"
            : finalJobStatus === "failed"
              ? "failed"
              : "inconclusive";
      const sessionMode =
        resolvedSessionMode === "multi_account_verified"
          ? "multi_account_verified"
          : "anonymous_smoke";
      const summaryNote =
        rollupOutcome === "smoke_passed"
          ? `Clean guest smoke tour on ${auth.device_id} (${screenshotsCount} screenshots, ${evalRes.crash_count ?? 0} crashes).`
          : `Automated P780 run: ${accountsPassed}/${accountsPlanned} verified accounts (${rollupOutcome}, ${screenshotsCount} screenshots).`;

      const existingRollup = await env.DB.prepare(
        "SELECT id, digest_email_sent_at FROM campaign_qa_daily_rollups WHERE campaign_id = ? AND patrol_date = ? LIMIT 1"
      )
        .bind(job.campaign_id, patrolDate)
        .first()
        .catch(() => null);

      const rollupId = existingRollup?.id || randomId("qdr_", 10);
      await env.DB.prepare(
        `INSERT INTO campaign_qa_daily_rollups (
           id, campaign_id, patrol_date, day_number, latest_job_id, latest_run_id, device_id,
           session_mode, outcome, accounts_planned, accounts_passed, accounts_failed, accounts_blocked,
           screenshots_count, logcats_count, ram_pss_mb, jank_pct, crash_count, anr_count,
           summary_note, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(campaign_id, patrol_date) DO UPDATE SET
           day_number = excluded.day_number,
           latest_job_id = excluded.latest_job_id,
           latest_run_id = excluded.latest_run_id,
           device_id = excluded.device_id,
           session_mode = excluded.session_mode,
           outcome = excluded.outcome,
           accounts_planned = MAX(campaign_qa_daily_rollups.accounts_planned, excluded.accounts_planned),
           accounts_passed = MAX(campaign_qa_daily_rollups.accounts_passed, excluded.accounts_passed),
           accounts_failed = excluded.accounts_failed,
           accounts_blocked = excluded.accounts_blocked,
           screenshots_count = MAX(campaign_qa_daily_rollups.screenshots_count, excluded.screenshots_count),
           logcats_count = MAX(campaign_qa_daily_rollups.logcats_count, excluded.logcats_count),
           ram_pss_mb = COALESCE(excluded.ram_pss_mb, campaign_qa_daily_rollups.ram_pss_mb),
           jank_pct = COALESCE(excluded.jank_pct, campaign_qa_daily_rollups.jank_pct),
           crash_count = COALESCE(excluded.crash_count, campaign_qa_daily_rollups.crash_count),
           anr_count = COALESCE(excluded.anr_count, campaign_qa_daily_rollups.anr_count),
           summary_note = excluded.summary_note,
           updated_at = excluded.updated_at`
      )
        .bind(
          rollupId,
          job.campaign_id,
          patrolDate,
          dayNumber,
          job.id,
          runId,
          auth.device_id,
          sessionMode,
          rollupOutcome,
          accountsPlanned,
          accountsPassed,
          accountsFailed,
          accountsBlocked,
          screenshotsCount,
          logcatsCount,
          evalRes.ram_status === "measured" ? evalRes.ram_pss_mb : null,
          evalRes.jank_status === "measured" ? evalRes.jank_pct : null,
          evalRes.crash_status === "measured" ? evalRes.crash_count : null,
          evalRes.anr_status === "measured" ? evalRes.anr_count : null,
          summaryNote,
          nowIso,
          nowIso
        )
        .run();

      // Update campaigns live vitals & last_patrol_date strictly from real measured P780 observations
      await env.DB.prepare(
        `UPDATE campaigns
         SET last_patrol_date = ?,
             avg_ram_mb = COALESCE(?, avg_ram_mb),
             avg_jank_pct = COALESCE(?, avg_jank_pct),
             crash_count = COALESCE(crash_count, 0) + ?,
             status = CASE WHEN status = 'queued' THEN 'active' ELSE status END,
             updated_at = ?
         WHERE id = ?`
      )
        .bind(
          patrolDate,
          evalRes.ram_status === "measured" ? evalRes.ram_pss_mb : null,
          evalRes.jank_status === "measured" ? evalRes.jank_pct : null,
          evalRes.crash_status === "measured" ? Number(evalRes.crash_count || 0) : 0,
          nowIso,
          job.campaign_id
        )
        .run()
        .catch(() => {});

      // Auto-generate milestone report snapshot in `report_versions` on Day 1, 7, 14, 21 (once per UTC date)
      const autoReportOn = cfgRow ? Number(cfgRow.auto_report_enabled ?? 1) === 1 : true;
      const isMilestoneDay = [1, 7, 14, 21].includes(dayNumber);
      if (autoReportOn && isMilestoneDay && campRow) {
        const existingTodayRep = await env.DB.prepare(
          "SELECT id FROM report_versions WHERE campaign_id = ? AND substr(generated_at, 1, 10) = ? LIMIT 1"
        )
          .bind(job.campaign_id, patrolDate)
          .first()
          .catch(() => null);
        if (!existingTodayRep) {
          const maxVerRow = await env.DB.prepare(
            "SELECT COALESCE(MAX(version), 0) AS max_ver FROM report_versions WHERE campaign_id = ?"
          )
            .bind(job.campaign_id)
            .first()
            .catch(() => ({ max_ver: 0 }));
          const nextVer = Number(maxVerRow?.max_ver || 0) + 1;
          const repMd = [
            `# Automated Daily QA Report v${nextVer} — ${campRow.app_name} (${campRow.app_package})`,
            `Date (UTC): ${patrolDate} · Day ${dayNumber}`,
            `Device: ${auth.device_id} · Mode: ${sessionMode} · Outcome: ${rollupOutcome}`,
            `Accounts Verified: ${accountsPassed}/${accountsPlanned} · Screenshots: ${screenshotsCount}`,
            `Measured Vitals: RAM ${evalRes.ram_pss_mb ?? "N/A"} MB | Jank ${evalRes.jank_pct ?? "N/A"}% | Crashes ${evalRes.crash_count ?? "N/A"} | ANRs ${evalRes.anr_count ?? "N/A"}`,
          ].join("\n");
          await env.DB.prepare(
            `INSERT INTO report_versions (
               id, campaign_id, version, as_of, source_refs_json,
               structured_sections_json, markdown, generated_by, generated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, 'system_autonomous_v18', ?)`
          )
            .bind(
              randomId("repv_", 10),
              job.campaign_id,
              nextVer,
              nowIso,
              JSON.stringify({ run_id: runId, job_id: job.id, rollup_id: rollupId, patrol_date: patrolDate }),
              JSON.stringify({
                day_number: dayNumber,
                patrol_date: patrolDate,
                session_mode: sessionMode,
                outcome: rollupOutcome,
                accounts_passed: accountsPassed,
                accounts_planned: accountsPlanned,
                screenshots_count: screenshotsCount,
                ram_pss_mb: evalRes.ram_pss_mb,
                jank_pct: evalRes.jank_pct,
                crash_count: evalRes.crash_count,
                anr_count: evalRes.anr_count,
                separate_from_human_testing: true,
              }),
              repMd,
              nowIso
            )
            .run()
            .catch(() => {});
        }
      }

      const digestEnabled = cfgRow ? Number(cfgRow.daily_digest_enabled ?? 1) === 1 : true;
      const shouldSendDigest = digestEnabled && !existingRollup?.digest_email_sent_at;
      dailyRollup = {
        id: rollupId,
        campaign_id: job.campaign_id,
        app_name: campRow?.app_name || job.app_package,
        app_package: job.app_package,
        user_id: campRow?.user_id || null,
        patrol_date: patrolDate,
        day_number: dayNumber,
        session_mode: sessionMode,
        outcome: rollupOutcome,
        accounts_passed: accountsPassed,
        accounts_planned: accountsPlanned,
        screenshots_count: screenshotsCount,
        ram_pss_mb: evalRes.ram_pss_mb,
        jank_pct: evalRes.jank_pct,
        crash_count: evalRes.crash_count,
        should_send_digest: shouldSendDigest,
      };
    } catch {
      // Non-fatal on pre-0014 minimal fixtures
    }
  }

  // V12-F (WP-F4) + P1-7: Dispatch signed outbound customer webhook `qa.p780_run.completed`
  // Execute via `ctx.waitUntil` in Cloudflare Workers so `/complete` never stalls on slow customer endpoints,
  // while deterministically awaiting when no execution `ctx` is passed (e.g. unit/integration tests).
  let webhookDispatch = null;
  const execCtx = options?.ctx || null;
  const webhookPromise = (async () => {
    try {
      const campOwner = await env.DB.prepare("SELECT user_id FROM campaigns WHERE id = ? LIMIT 1")
        .bind(job.campaign_id)
        .first();
      if (campOwner?.user_id) {
        const ssRows = await env.DB.prepare(
          `SELECT id, opaque_id, case_id, sha256 FROM qa_artifacts
           WHERE run_id = ? AND kind = 'screenshot' AND redacted = 1 AND storage_backend = 'r2_object' AND artifact_status = 'present'
           LIMIT 12`
        )
          .bind(runId)
          .all();
        const screenshots = (ssRows.results || []).map((a) => ({
          artifact_id: a.id,
          opaque_id: a.opaque_id || null,
          case_id: a.case_id || null,
          sha256: a.sha256,
          raw_path: `/api/v1/agent/artifacts/${encodeURIComponent(a.id)}/raw`
        }));
        return await dispatchWebhookEvent(env, {
          userId: campOwner.user_id,
          campaignId: job.campaign_id,
          eventType: "qa.p780_run.completed",
          payload: {
            run_id: runId,
            job_id: job.id,
            app_package: job.app_package,
            outcome: evalRes.outcome,
            aggregate_outcome: aggregateOutcome,
            evidence_status: finalEvidenceStatus,
            ram_pss_mb: evalRes.ram_pss_mb,
            jank_pct: evalRes.jank_pct,
            crash_count: evalRes.crash_count,
            anr_count: evalRes.anr_count,
            screenshots,
            counts_toward_human_testers: false
          },
          fetchFn: typeof options.fetchFn === "function" ? options.fetchFn : globalThis.fetch,
          allowLocalhost: Boolean(options.allowLocalhostWebhooks),
          nowMs: auth.nowMs
        });
      }
    } catch {
      // Non-fatal: webhook failures never break worker completion acknowledgement
    }
    return null;
  })();

  if (execCtx && typeof execCtx.waitUntil === "function") {
    execCtx.waitUntil(webhookPromise);
  } else {
    webhookDispatch = await webhookPromise;
  }

  return {
    ok: true,
    status: 200,
    idempotent_replay: false,
    run_id: runId,
    job_id: job.id,
    attempt_no: attemptNo,
    fencing_token: expectedFencing,
    campaign_id: job.campaign_id,
    release_id: job.release_id,
    outcome: evalRes.outcome,
    evidence_status: finalEvidenceStatus,
    rejection_reason: finalRejectionReason,
    job_status: finalJobStatus,
    aggregate_outcome: aggregateOutcome,
    identity_counts: identityCounts,
    ...(hotCacheSync ? { hot_cache_sync: hotCacheSync } : {}),
    ...(accountLeasesSettled ? { account_leases_settled: accountLeasesSettled } : {}),
    ...(dailyRollup ? { daily_rollup: dailyRollup } : {}),
    ...(webhookDispatch && webhookDispatch.dispatched > 0 ? { webhooks_dispatched: webhookDispatch.dispatched } : {}),
    artifacts_summary: {
      total: v12cArtCheck.artifacts.length,
      missing: v12cArtCheck.artifacts.filter((a) => a.artifact_status === "missing").length,
      hash_mismatch: v12cArtCheck.artifacts.filter((a) => a.artifact_status === "hash_mismatch").length,
      present: v12cArtCheck.artifacts.filter((a) => a.artifact_status === "present").length,
      redacted_excluded: v12cArtCheck.artifacts.filter((a) => a.artifact_status === "redacted_excluded").length,
    },
    manifest_sha256: evalRes.manifest_sha256,
  };
}

/**
 * Bounded stream reader to reject oversized worker payloads (413) before buffering unbounded text in memory.
 */
export async function readBoundedBodyText(request, maxBytes = WORKER_MAX_BODY_BYTES) {
  const clHeader = request.headers.get("Content-Length");
  if (clHeader !== null && clHeader.trim() !== "") {
    const declared = Number(clHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return {
        ok: false,
        status: 413,
        code: "PAYLOAD_TOO_LARGE",
        error: `Worker request body exceeds ${maxBytes} bytes.`,
      };
    }
  }

  if (!request.body) {
    return { ok: true, text: "" };
  }

  if (typeof request.body.getReader === "function") {
    const reader = request.body.getReader();
    const chunks = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
        totalBytes += chunk.byteLength;
        if (totalBytes > maxBytes) {
          try {
            await reader.cancel();
          } catch {
            // ignore cancel error
          }
          return {
            ok: false,
            status: 413,
            code: "PAYLOAD_TOO_LARGE",
            error: `Worker request body exceeds ${maxBytes} bytes.`,
          };
        }
        chunks.push(chunk);
      }
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // ignore release error
      }
    }

    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }
    return { ok: true, text: new TextDecoder("utf-8").decode(merged) };
  }

  const buf = await request.arrayBuffer();
  if (buf.byteLength > maxBytes) {
    return {
      ok: false,
      status: 413,
      code: "PAYLOAD_TOO_LARGE",
      error: `Worker request body exceeds ${maxBytes} bytes.`,
    };
  }
  return { ok: true, text: new TextDecoder("utf-8").decode(buf) };
}

/**
 * Unified router for all `/api/worker/*` paths.
 * Accepts optional Workers execution `ctx` either as the 4th parameter or via `options.ctx`.
 */
export async function handleWorkerRequest(request, env, options = {}, ctx = null) {
  const url = new URL(request.url);
  const effectiveOptions = ctx && !options?.ctx ? { ...options, ctx } : options;

  // Explicitly refuse legacy v1 endpoints (Q09)
  if (
    url.pathname === "/api/worker/poll" ||
    url.pathname === "/api/worker/complete" ||
    url.pathname === "/api/worker/heartbeat"
  ) {
    return {
      ok: false,
      status: 426,
      code: "LEGACY_PROTOCOL_DISABLED",
      error: "Legacy worker v1 protocol is disabled. Upgrade daemon to signed /api/worker/v2/* endpoints.",
    };
  }

  let rawBody = "";
  if (request.method !== "GET" && request.method !== "HEAD") {
    const maxBody =
      url.pathname === "/api/worker/v2/artifacts/upload"
        ? WORKER_ARTIFACT_UPLOAD_MAX_BODY_BYTES
        : url.pathname === "/api/worker/v2/complete"
          ? WORKER_COMPLETE_MAX_BODY_BYTES
          : WORKER_MAX_BODY_BYTES;
    const bodyRes = await readBoundedBodyText(request, maxBody);
    if (!bodyRes.ok) return bodyRes;
    rawBody = bodyRes.text;
  }

  if (url.pathname === "/api/worker/v2/heartbeat") {
    return handleWorkerV2Heartbeat(request, rawBody, env, effectiveOptions);
  }
  if (url.pathname === "/api/worker/v2/poll") {
    return handleWorkerV2Poll(request, rawBody, env, effectiveOptions);
  }
  if (url.pathname === "/api/worker/v2/renew") {
    return handleWorkerV2Renew(request, rawBody, env, effectiveOptions);
  }
  if (url.pathname === "/api/worker/v2/checkpoint") {
    return handleWorkerV2Checkpoint(request, rawBody, env, effectiveOptions);
  }
  if (url.pathname === "/api/worker/v2/yield") {
    return handleWorkerV2Yield(request, rawBody, env, effectiveOptions);
  }
  if (url.pathname === "/api/worker/v2/complete") {
    return handleWorkerV2Complete(request, rawBody, env, effectiveOptions);
  }
  if (url.pathname === "/api/worker/v2/artifacts/upload") {
    return handleWorkerV2ArtifactUpload(request, rawBody, env, effectiveOptions);
  }
  if (url.pathname === "/api/worker/v2/apk/fetch-meta") {
    return handleWorkerV2ApkFetchMeta(request, rawBody, env, effectiveOptions);
  }
  if (url.pathname === "/api/worker/v2/apk/download") {
    return handleWorkerV2ApkDownload(request, rawBody, env, effectiveOptions);
  }

  return {
    ok: false,
    status: 404,
    code: "WORKER_ENDPOINT_NOT_FOUND",
    error: `Unknown worker endpoint '${url.pathname}'.`,
  };
}

/**
 * Q07, Q08 — Reclaim expired leases with bounded exponential backoff; dead-letter exhausted jobs cleanly.
 * Never fabricates "hot-spare failover" completion and never uses hardcoded device serials!
 */
export async function runQueueWatchdog(env, options = {}) {
  const nowMs = typeof options.nowMs === "number" ? options.nowMs : Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const baseBackoffSec =
    typeof options.baseBackoffSec === "number" && options.baseBackoffSec >= 0
      ? options.baseBackoffSec
      : WORKER_DEFAULT_BACKOFF_BASE_SEC;
  const maxBackoffSec =
    typeof options.maxBackoffSec === "number" && options.maxBackoffSec >= 0
      ? options.maxBackoffSec
      : WORKER_MAX_BACKOFF_SEC;

  let requeuedCount = 0;
  let deadLetterCount = 0;
  let scheduledCount = 0;

  const expiredRes = await env.DB.prepare(
    `SELECT * FROM qa_jobs
     WHERE status IN ('leased', 'running', 'evidence_validation')
       AND leased_until IS NOT NULL
       AND julianday(leased_until) <= julianday(?)`
  )
    .bind(nowIso)
    .all();

  for (const job of expiredRes.results || []) {
    const attemptNo = Number(job.attempt_no || 0);
    const maxAttempts = Number(job.max_attempts || 3);

    if (attemptNo < maxAttempts) {
      const backoffSec = Math.min(baseBackoffSec * Math.pow(2, Math.max(0, attemptNo - 1)), maxBackoffSec);
      const nextRetryAt = new Date(nowMs + backoffSec * 1000).toISOString();
      const res = await env.DB.prepare(
        `UPDATE qa_jobs
         SET status = 'queued',
             assigned_device_id = NULL,
             fencing_token = COALESCE(fencing_token, 0) + 1,
             active_lease_hash = NULL,
             leased_until = NULL,
             next_retry_at = ?,
             last_error_code = 'LEASE_EXPIRED_REQUEUED',
             last_error_message = ?,
             updated_at = ?
         WHERE id = ? AND status = ? AND attempt_no = ? AND julianday(leased_until) <= julianday(?)`
      )
        .bind(
          nextRetryAt,
          `Lease expired on attempt ${attemptNo}/${maxAttempts}; requeued with ${backoffSec}s backoff`,
          nowIso,
          job.id,
          job.status,
          attemptNo,
          nowIso
        )
        .run();

      if (Number(res?.meta?.changes ?? res?.changes ?? 0) === 1) {
        requeuedCount++;
        try {
          await releaseAccountLeasesForJob(env, job.id, "watchdog_lease_reclaimed", { nowIso });
        } catch {
          // Non-fatal on pre-0007 DBs
        }
      }
    } else {
      const res = await env.DB.prepare(
        `UPDATE qa_jobs
         SET status = 'dead_letter',
             aggregate_outcome = 'failed',
             fencing_token = COALESCE(fencing_token, 0) + 1,
             active_lease_hash = NULL,
             leased_until = NULL,
             last_error_code = 'MAX_ATTEMPTS_EXHAUSTED',
             last_error_message = 'Maximum lease attempts exhausted; moved to dead_letter for operator review',
             updated_at = ?,
             completed_at = ?
         WHERE id = ? AND status = ? AND attempt_no = ? AND julianday(leased_until) <= julianday(?)`
      )
        .bind(nowIso, nowIso, job.id, job.status, attemptNo, nowIso)
        .run();

      if (Number(res?.meta?.changes ?? res?.changes ?? 0) === 1) {
        deadLetterCount++;
        try {
          await releaseAccountLeasesForJob(env, job.id, "watchdog_dead_lettered", { nowIso });
        } catch {
          // Non-fatal on pre-0007 DBs
        }
        await writeWorkerAuditSafe(env, {
          eventType: "queue.job_dead_lettered",
          targetId: job.id,
          outcome: "dead_letter",
          metadata: { campaign_id: job.campaign_id, attempt_no: attemptNo, max_attempts: maxAttempts },
        });
      }
    }
  }

  // V12-C (C-014): Expire any non-terminal jobs that have passed their explicit deadline_at
  let deadlineExpiredCount = 0;
  try {
    const dlJobsRes = await env.DB.prepare(
      `SELECT id FROM qa_jobs
       WHERE status IN ('queued', 'leased', 'running')
         AND deadline_at IS NOT NULL
         AND julianday(deadline_at) <= julianday(?)`
    )
      .bind(nowIso)
      .all();
    const dlRes = await env.DB.prepare(
      `UPDATE qa_jobs
       SET status = 'failed',
           aggregate_outcome = 'failed',
           fencing_token = COALESCE(fencing_token, 0) + 1,
           active_lease_hash = NULL,
           leased_until = NULL,
           last_error_code = 'JOB_DEADLINE_EXCEEDED',
           last_error_message = 'Job exceeded deadline_at; terminated cleanly by watchdog',
           updated_at = ?,
           completed_at = ?
       WHERE status IN ('queued', 'leased', 'running')
         AND deadline_at IS NOT NULL
         AND julianday(deadline_at) <= julianday(?)`
    )
      .bind(nowIso, nowIso, nowIso)
      .run();
    deadlineExpiredCount = Number(dlRes?.meta?.changes ?? dlRes?.changes ?? 0);
    for (const dlJob of dlJobsRes.results || []) {
      try {
        await releaseAccountLeasesForJob(env, dlJob.id, "watchdog_deadline_exceeded", { nowIso });
      } catch {
        // Non-fatal on pre-0007 DBs
      }
    }
  } catch {
    // non-fatal on pre-0005 DBs
  }

  // P1-11: ALWAYS sweep expired qa_account_leases and cooldown/rate-limit windows unconditionally
  let expiredAccountLeasesReleased = 0;
  try {
    const sweepRes = await sweepExpiredAccountLeasesAndCooldowns(env, nowIso);
    expiredAccountLeasesReleased = Number(sweepRes?.expired_leases_released || 0);
  } catch {
    // Non-fatal on pre-0007 DBs without qa_account_pool/qa_account_leases
  }

  // Plan-aware auto-stop sweep: cancel queued jobs for completed/paused/held/unentitled campaigns
  let autoStoppedJobs = 0;
  try {
    const autoStopRes = await enforcePlanAutoStopSweep(env, { nowMs, nowIso });
    autoStoppedJobs = Number(autoStopRes?.auto_stopped_jobs || 0);
  } catch {
    // Non-fatal on minimal pre-migration fixtures
  }

  // Prune expired anti-replay nonces
  const pruneRes = await env.DB.prepare("DELETE FROM worker_nonces WHERE julianday(expires_at) <= julianday(?)").bind(nowIso).run();
  const prunedNonces = Number(pruneRes?.meta?.changes ?? pruneRes?.changes ?? 0);

  // Q08: Optional idempotent daily scheduling for active entitled campaigns when approved devices exist
  if (options.scheduleDaily === true) {
    const devCap = await env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM registered_devices WHERE status = 'active' AND owner_approved = 1`
    ).first();

    if (Number(devCap?.cnt || 0) > 0) {
      const utcDate = nowIso.slice(0, 10);
      const entitledCampsRes = await env.DB.prepare(
        `SELECT c.id, c.app_package
         FROM campaigns c
         JOIN campaign_entitlements ce ON ce.campaign_id = c.id AND ce.status = 'active'
         WHERE c.group_confirmed = 1
           AND c.status IN ('active', 'queued', 'pending_qa')`
      ).all();

      for (const camp of entitledCampsRes.results || []) {
        const planRules = await resolveCampaignPlanRules(env, camp.id, { nowMs });
        if (!planRules.ok || planRules.window_completed || !planRules.can_dispatch_qa) {
          continue;
        }

        const latestRel = await env.DB.prepare(
          `SELECT id, apk_r2_key, apk_sha256 FROM app_releases
           WHERE campaign_id = ?
           ORDER BY (apk_r2_key IS NOT NULL AND TRIM(apk_r2_key) != '') DESC, created_at DESC, version_code DESC
           LIMIT 1`
        )
          .bind(camp.id)
          .first();
        if (!latestRel) continue;

        // BP-08: Coalesce stale unstarted `daily_patrol` jobs from PRIOR UTC dates (>20h old)
        // so extended P780 offline outages NEVER starve today's fresh patrol or burst-run 3 stale days in 4 minutes!
        try {
          const staleCutoffIso = new Date(nowMs - 20 * 60 * 60 * 1000).toISOString();
          const staleDailyRows = await env.DB.prepare(
            `SELECT id, idempotency_key, created_at FROM qa_jobs
             WHERE campaign_id = ?
               AND operation_type = 'daily_patrol'
               AND status = 'queued'
               AND julianday(created_at) <= julianday(?)`
          )
            .bind(camp.id, staleCutoffIso)
            .all();
          for (const staleJob of staleDailyRows?.results || []) {
            const parts = String(staleJob.idempotency_key || "").split(":");
            const staleDate = parts.length >= 4 ? parts[parts.length - 1] : String(staleJob.created_at || "").slice(0, 10);
            if (!staleDate || staleDate >= utcDate) continue;
            await env.DB.prepare(
              `UPDATE qa_jobs
               SET status = 'canceled',
                   last_error_code = 'MISSED_DAY_DEVICE_OFFLINE',
                   last_error_message = 'Coalesced stale queued daily patrol after device outage; replaced by fresh UTC daily patrol.',
                   updated_at = ?
               WHERE id = ? AND status = 'queued'`
            )
              .bind(nowIso, staleJob.id)
              .run();
            await env.DB.prepare(
              `INSERT OR IGNORE INTO campaign_qa_daily_rollups (
                 id, campaign_id, patrol_date, day_number, latest_job_id,
                 session_mode, outcome, summary_note, created_at, updated_at
               ) VALUES (?, ?, ?, 1, ?, 'anonymous_smoke', 'missed_offline', 'Device offline during scheduled UTC day; skipped stale backlog.', ?, ?)`
            )
              .bind(randomId("qdr_", 10), camp.id, staleDate, staleJob.id, nowIso, nowIso)
              .run()
              .catch(() => {});
          }
        } catch {
          // Non-fatal on minimal fixtures
        }

        const activeJobsRow = await env.DB.prepare(
          `SELECT COUNT(*) AS cnt FROM qa_jobs
           WHERE campaign_id = ? AND status IN ('queued', 'leased', 'running', 'evidence_validation')`
        )
          .bind(camp.id)
          .first();
        if (Number(activeJobsRow?.cnt || 0) >= MAX_CONCURRENT_CAMPAIGN_JOBS) continue;

        const idemKey = `daily:${camp.id}:${latestRel.id}:${utcDate}`;

        // Wave 2 + V18 (BP-04): Inspect `qa_account_pool` actual login recipe & `campaign_qa_config`
        // instead of hardcoding `intent_qa_fixture`!
        let activePoolCount = 0;
        let poolPrimaryRecipe = null;
        try {
          const poolStats = await env.DB.prepare(
            `SELECT login_recipe_mode, COUNT(*) AS cnt
             FROM qa_account_pool
             WHERE campaign_id = ? AND status IN ('available', 'leased', 'cooldown')
             GROUP BY login_recipe_mode
             ORDER BY cnt DESC`
          )
            .bind(camp.id)
            .all();
          const pRows = poolStats?.results || [];
          activePoolCount = pRows.reduce((sum, r) => sum + Number(r.cnt || 0), 0);
          poolPrimaryRecipe = pRows[0]?.login_recipe_mode || null;
        } catch {
          activePoolCount = 0;
        }
        let qaConfig = null;
        try {
          qaConfig = await env.DB.prepare("SELECT * FROM campaign_qa_config WHERE campaign_id = ? LIMIT 1")
            .bind(camp.id)
            .first();
        } catch {
          qaConfig = null;
        }
        const configuredRecipe =
          qaConfig?.login_recipe_mode &&
          qaConfig.login_recipe_mode !== "auto" &&
          qaConfig.login_recipe_mode !== "android_multi_user"
            ? qaConfig.login_recipe_mode
            : null;
        const allowAnonSmoke = activePoolCount === 0 && configuredRecipe !== "intent_qa_fixture" ? 1 : 0;
        const dailyLoginRecipe =
          allowAnonSmoke === 1
            ? "anonymous_guest_flow"
            : configuredRecipe || poolPrimaryRecipe || "ui_credential_form";
        const dailyMaxIdentitiesLimit = Math.min(20, Math.max(1, Number(planRules.target_testers || 12)));
        const effectiveCap = Number(planRules.effective_account_cap || dailyMaxIdentitiesLimit);
        const dailyRotationCount =
          allowAnonSmoke === 1
            ? 1
            : [1, 3, 5, 20].includes(effectiveCap)
              ? effectiveCap
              : null;

        let ins;
        try {
          ins = await env.DB.prepare(
            `INSERT INTO qa_jobs (
               id, campaign_id, release_id, app_package, operation_type, idempotency_key,
               status, assigned_device_id, attempt_no, max_attempts,
               requested_identities_json, max_identities_limit, rotation_count,
               allow_anonymous_smoke, login_recipe_mode, apk_r2_key, apk_sha256,
               created_at, updated_at
             ) VALUES (?, ?, ?, ?, 'daily_patrol', ?, 'queued', NULL, 0, 3, NULL, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(idempotency_key) DO NOTHING`
          )
            .bind(
              randomId("job_", 10),
              camp.id,
              latestRel.id,
              camp.app_package,
              idemKey,
              dailyMaxIdentitiesLimit,
              dailyRotationCount,
              allowAnonSmoke,
              dailyLoginRecipe,
              latestRel.apk_r2_key || null,
              latestRel.apk_sha256 || null,
              nowIso,
              nowIso
            )
            .run();
        } catch {
          try {
            ins = await env.DB.prepare(
              `INSERT INTO qa_jobs (
                 id, campaign_id, release_id, app_package, operation_type, idempotency_key,
                 status, assigned_device_id, attempt_no, max_attempts,
                 requested_identities_json, allow_anonymous_smoke,
                 created_at, updated_at
               ) VALUES (?, ?, ?, ?, 'daily_patrol', ?, 'queued', NULL, 0, 3, NULL, ?, ?, ?)
               ON CONFLICT(idempotency_key) DO NOTHING`
            )
              .bind(randomId("job_", 10), camp.id, latestRel.id, camp.app_package, idemKey, allowAnonSmoke, nowIso, nowIso)
              .run();
          } catch {
            ins = await env.DB.prepare(
              `INSERT INTO qa_jobs (
                 id, campaign_id, release_id, app_package, operation_type, idempotency_key,
                 status, assigned_device_id, attempt_no, max_attempts, created_at, updated_at
               ) VALUES (?, ?, ?, ?, 'daily_patrol', ?, 'queued', NULL, 0, 3, ?, ?)
               ON CONFLICT(idempotency_key) DO NOTHING`
            )
              .bind(randomId("job_", 10), camp.id, latestRel.id, camp.app_package, idemKey, nowIso, nowIso)
              .run();
          }
        }

        if (Number(ins?.meta?.changes ?? ins?.changes ?? 0) === 1) {
          scheduledCount++;
        }
      }
    }
  }

  return {
    ok: true,
    requeued_count: requeuedCount,
    dead_letter_count: deadLetterCount,
    deadline_expired_count: deadlineExpiredCount,
    expired_account_leases_released: expiredAccountLeasesReleased,
    auto_stopped_jobs: autoStoppedJobs,
    pruned_nonces: prunedNonces,
    scheduled_count: scheduledCount,
    checked_at: nowIso,
  };
}

/**
 * Explicit cancellation helper for queued or active jobs.
 */
export async function cancelQaJob(env, jobId, reason = "operator_canceled", options = {}) {
  const nowIso = new Date(typeof options.nowMs === "number" ? options.nowMs : Date.now()).toISOString();
  const res = await env.DB.prepare(
    `UPDATE qa_jobs
     SET status = 'canceled',
         aggregate_outcome = 'cancelled',
         fencing_token = COALESCE(fencing_token, 0) + 1,
         active_lease_hash = NULL,
         leased_until = NULL,
         last_error_code = 'JOB_CANCELED',
         last_error_message = ?,
         updated_at = ?,
         completed_at = ?
     WHERE id = ? AND status IN ('queued', 'leased', 'running')`
  )
    .bind(String(reason).slice(0, 240), nowIso, nowIso, jobId)
    .run();

  const changes = Number(res?.meta?.changes ?? res?.changes ?? 0);
  if (changes !== 1) {
    return { ok: false, status: 409, code: "JOB_NOT_CANCELABLE", error: "Job is already terminal or not found." };
  }
  try {
    await releaseAccountLeasesForJob(env, jobId, "job_canceled", { nowIso });
  } catch {
    // Non-fatal on pre-0007 DBs
  }
  return { ok: true, status: 200, job_id: jobId, job_status: "canceled", aggregate_outcome: "cancelled" };
}
