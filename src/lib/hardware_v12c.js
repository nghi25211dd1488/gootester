/**
 * src/lib/hardware_v12c.js — GOOtester V12-C Sequential Hardware QA Engine (Cloud / D1)
 * --------------------------------------------------------------------------------------
 * Enforces V12-C Spec Kit (00_MASTER, 01_ACCOUNT_CONTRACT, 02_RUNNER, 03_CLOUD_AND_OPERATIONS,
 * 04_TEST_MATRIX C-001..C-030):
 * - Operator-approved opaque QA identity inventory (ZERO Google emails, passwords, cookies, or serials).
 * - Server-side account scope validation (`explicit_list`, `all_approved`, `single_identity`,
 *   and documented `ALL_8_ACCOUNTS` rejection/bounded-compat adapter with zero silent expansion).
 * - Configurable max identity limit (`qa_max_identities_limit`, validated 1..20) & feature flag
 *   rollback (`qa_v12c_engine_enabled`) with safe drain/cancel preserving all results & legacy data.
 * - Per-identity durable checkpoints (`qa_attempt_identities`) & deterministic case results
 *   (`qa_case_results`) with monotonic `fencing_token` validation (`409 STALE_FENCING_TOKEN`).
 * - Physical device health telemetry (`device_health_events`, nullable measurements, never zeroed).
 * - Strict Human-Tester Isolation (`C-025`): ZERO writes to `testers`, `tester_assignments`,
 *   `human_tester_enrollments`, `tester_optin_events`, `google_outcomes`, or `campaigns.testers_opted_in`.
 * - Strict tenant authorization for customer QA job/run/case inspection (`C-027`).
 */

import { isValidAndroidPackage, parseUtcMs, randomId, sha256Hex } from "./evidence_qa.js";
import {
  V12D_LIFECYCLE_POLICIES,
  V12D_LOGIN_RECIPE_MODES,
  V12D_PLAN_ROTATION_PROFILES,
  V12D_QUEUE_LANES,
  V12D_VALID_ROTATION_COUNTS,
  getAccountPoolHealthSummary,
  releaseAccountLeasesForJob,
  resolveRotationProfile,
} from "./account_pool_v12d.js";
import { getR2OffloadMetrics } from "./r2_storage_v12d.js";

export const V12D_PROTECTED_RESIDENT_PACKAGES = Object.freeze([
  "com.takolingo.app",
  "com.takolingo.app.staging",
  "app.takolio.mobile",
  "android",
  "com.android.*",
  "com.google.*",
  "com.qualcomm.*",
  "jp.co.rakuten.*",
  "com.tinno.*",
  "com.ape.*",
  "org.codeaurora.*",
  "vendor.*",
]);

export const V12D_P780_RAM_BUDGET = Object.freeze({
  device_profile: "TINNO P780",
  total_ram_mb: 3474.1,
  min_mem_available_mb: 600.0,
  target_mem_available_mb: 764.0,
  max_aut_standard_pss_mb: 350.0,
  max_aut_large_heap_pss_mb: 550.0,
  max_system_server_pss_mb: 320.0,
  max_slab_unreclaim_mb: 480.0,
  max_cached_processes: 8,
  max_phantom_processes: 16,
  session_leak_delta_warn_mb: 45.0,
});

export const V12C_HARD_MAX_IDENTITIES = 20;
export const V12C_MIN_IDENTITIES = 1;
export const V12C_LEGACY_MAX_IDENTITIES = 8;
export const V12C_DEFAULT_TEST_SUITE_VERSION = "v12c.1";

export const V12C_SELECTION_MODES = new Set([
  "explicit_list",
  "all_approved",
  "single_identity",
  "legacy_compat",
]);

export const V12C_IDENTITY_LIFECYCLE_STATES = new Set([
  "planned",
  "awaiting_identity",
  "verified",
  "running",
  "completed",
  "failed",
  "skipped",
  "blocked",
  "cancelled",
]);

export const V12C_CASE_OUTCOMES = new Set([
  "passed",
  "assertion_failed",
  "app_crash",
  "anr",
  "infra_failure",
  "timeout",
  "blocked",
  "skipped",
]);

export const V12C_CONNECTION_STATES = new Set([
  "ready",
  "offline",
  "unauthorized",
  "disconnected",
]);

export const V12C_ALLOWED_OPERATION_TYPES = new Set([
  "smoke_qa",
  "launch_smoke_tour",
  "daily_patrol",
  "version_update_patrol",
  "closed_loop_tour",
  "sequential_identity_qa",
  "v12c_sequential_qa",
]);

export const V12C_NON_RETRYABLE_ERROR_CODES = new Set([
  "SECURITY_CHALLENGE_BLOCKED",
  "UNAUTHORIZED_DESTRUCTIVE_ACTION",
  "FORBIDDEN_OPERATION_TYPE",
  "WRONG_PACKAGE_OR_VERSION",
  "PACKAGE_MISMATCH",
  "ASSERTION_FAILED",
  "UNVERIFIED_IDENTITY_COMPLETION",
  "DEVICE_INCOMPATIBLE_SDK",
  "DEVICE_INCOMPATIBLE_ABI",
  "DEVICE_INCOMPATIBLE_FEATURE",
  "INVALID_APK_BINARY",
  "APK_SOURCE_MISSING",
]);

const OPAQUE_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,63}$/;
const EMAIL_LIKE_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const SECRET_LIKE_RE = /\b(?:gt_live|gts|whsec|gh[pousr]|lease)_[A-Za-z0-9_\-+/=]{6,}\b/i;

export function redactV12cText(raw, maxLen = 500) {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw)
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[REDACTED_EMAIL]")
    .replace(/Bearer\s+[A-Za-z0-9._\-+/=]+/gi, "Bearer [REDACTED_TOKEN]")
    .replace(/\b(?:gt_live|gts|whsec|gh[pousr]|lease)_[A-Za-z0-9_\-+/=]{6,}\b/gi, "[REDACTED_SECRET]");
  return cleaned.slice(0, maxLen);
}

export function isValidOpaqueId(val) {
  if (typeof val !== "string") return false;
  const s = val.trim();
  if (!s || s.includes("@")) return false;
  return OPAQUE_ID_RE.test(s);
}

export function containsDisallowedPii(val) {
  if (typeof val !== "string") return false;
  return val.includes("@") || EMAIL_LIKE_RE.test(val) || SECRET_LIKE_RE.test(val);
}

async function writeV12cAudit(env, { userId = null, actorType = "system", eventType, targetId = null, ipAddress = "0.0.0.0", requestId = null, outcome = "ok", metadata = {} }) {
  try {
    const safeMeta = redactV12cText(JSON.stringify(metadata || {}), 4000) || "{}";
    await env.DB.prepare(
      `INSERT INTO audit_logs (user_id, actor_type, event_type, target_id, ip_address, metadata_json, request_id, outcome)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(userId, actorType, eventType, targetId, ipAddress, safeMeta, requestId, outcome)
      .run();
  } catch {
    // non-fatal
  }
}

/**
 * Reads V12-C engine configuration from `system_settings` with safe defaults
 * (avoids mutating `system_settings` during DDL migrations so legacy snapshots stay invariant).
 */
export async function getV12cEngineConfig(env) {
  let maxLimit = V12C_HARD_MAX_IDENTITIES;
  let engineEnabled = true;

  try {
    const rows = await env.DB.prepare(
      `SELECT key, value FROM system_settings
       WHERE key IN ('qa_max_identities_limit', 'qa_v12c_engine_enabled')`
    ).all();
    for (const row of rows.results || []) {
      if (row.key === "qa_max_identities_limit") {
        const parsed = Number(row.value);
        if (Number.isInteger(parsed) && parsed >= V12C_MIN_IDENTITIES && parsed <= V12C_HARD_MAX_IDENTITIES) {
          maxLimit = parsed;
        }
      } else if (row.key === "qa_v12c_engine_enabled") {
        const v = String(row.value || "").trim().toLowerCase();
        engineEnabled = v !== "0" && v !== "false" && v !== "disabled";
      }
    }
  } catch {
    // fallback to safe defaults
  }

  return {
    qa_max_identities_limit: maxLimit,
    qa_v12c_engine_enabled: engineEnabled,
    hard_max_limit: V12C_HARD_MAX_IDENTITIES,
    min_limit: V12C_MIN_IDENTITIES,
  };
}

/**
 * Admin: Update `qa_max_identities_limit` (validated 1..20) with audit logging.
 */
export async function updateV12cConfig(env, adminUser, input = {}, ctx = {}) {
  if (!adminUser || adminUser.role !== "admin") {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "Administrator privileges required." };
  }
  const rawLimit = input.qa_max_identities_limit ?? input.max_identities_limit;
  const parsed = Number(rawLimit);
  if (!Number.isInteger(parsed) || parsed < V12C_MIN_IDENTITIES || parsed > V12C_HARD_MAX_IDENTITIES) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_IDENTITY_LIMIT",
      error: `qa_max_identities_limit must be an integer between ${V12C_MIN_IDENTITIES} and ${V12C_HARD_MAX_IDENTITIES}.`,
    };
  }
  const reason = redactV12cText(typeof input.reason === "string" ? input.reason.trim() : "", 240);
  if (!reason || reason.length < 4) {
    return { ok: false, status: 422, code: "AUDIT_REASON_REQUIRED", error: "Audit reason (min 4 chars) is required." };
  }

  const prev = await getV12cEngineConfig(env);
  await env.DB.prepare(
    `INSERT INTO system_settings (key, value, updated_at)
     VALUES ('qa_max_identities_limit', ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  )
    .bind(String(parsed))
    .run();

  await writeV12cAudit(env, {
    userId: adminUser.id,
    actorType: "admin",
    eventType: "admin.v12c_config_updated",
    targetId: "qa_max_identities_limit",
    ipAddress: ctx.clientIp,
    requestId: ctx.requestId,
    outcome: "success",
    metadata: {
      previous_limit: prev.qa_max_identities_limit,
      new_limit: parsed,
      reason,
    },
  });

  return {
    ok: true,
    status: 200,
    qa_max_identities_limit: parsed,
    previous_limit: prev.qa_max_identities_limit,
    qa_v12c_engine_enabled: prev.qa_v12c_engine_enabled,
  };
}

/**
 * C-030 — Feature-flag rollback toggle (`qa_v12c_engine_enabled`).
 * Disabling (`enabled: false`) immediately halts new dispatch and safely drains/cancels
 * active/queued jobs by incrementing `fencing_token` and preserving 100% of completed
 * `qa_runs`, `qa_attempt_identities`, `qa_case_results`, `qa_artifacts`, and legacy rows.
 * NEVER deletes any data!
 */
export async function toggleV12cEngine(env, adminUser, input = {}, ctx = {}) {
  if (!adminUser || adminUser.role !== "admin") {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "Administrator privileges required." };
  }
  if (typeof input.enabled !== "boolean") {
    return { ok: false, status: 422, code: "INVALID_ENGINE_FLAG", error: "Boolean 'enabled' is required." };
  }
  const reason = redactV12cText(typeof input.reason === "string" ? input.reason.trim() : "", 240);
  if (!reason || reason.length < 4) {
    return { ok: false, status: 422, code: "AUDIT_REASON_REQUIRED", error: "Audit reason (min 4 chars) is required." };
  }
  const drainMode =
    typeof input.drain_mode === "string" && input.drain_mode.trim() === "drain_only"
      ? "drain_only"
      : "cancel_active";

  const nowIso = new Date(typeof ctx.nowMs === "number" ? ctx.nowMs : Date.now()).toISOString();
  const prev = await getV12cEngineConfig(env);
  const flagValue = input.enabled ? "1" : "0";

  await env.DB.prepare(
    `INSERT INTO system_settings (key, value, updated_at)
     VALUES ('qa_v12c_engine_enabled', ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  )
    .bind(flagValue)
    .run();

  let drainedOrCancelledJobs = 0;
  let cancelledPendingIdentities = 0;

  if (!input.enabled) {
    const targetStatuses =
      drainMode === "drain_only"
        ? ["queued"]
        : ["queued", "leased", "running"];
    const placeholders = targetStatuses.map(() => "?").join(", ");
    const activeJobsRes = await env.DB.prepare(
      `SELECT id, status, attempt_no FROM qa_jobs WHERE status IN (${placeholders})`
    )
      .bind(...targetStatuses)
      .all();

    const activeJobs = activeJobsRes.results || [];
    const stmts = [];
    for (const j of activeJobs) {
      stmts.push(
        env.DB.prepare(
          `UPDATE qa_jobs
           SET status = 'canceled',
               aggregate_outcome = 'cancelled',
               fencing_token = COALESCE(fencing_token, 0) + 1,
               active_lease_hash = NULL,
               leased_until = NULL,
               last_error_code = ?,
               last_error_message = ?,
               updated_at = ?,
               completed_at = COALESCE(completed_at, ?)
           WHERE id = ? AND status IN (${placeholders})`
        ).bind(
          drainMode === "drain_only" ? "ENGINE_DISABLED_DRAIN" : "ENGINE_DISABLED_ROLLBACK",
          redactV12cText(`V12-C engine disabled (${drainMode}): ${reason}`, 240),
          nowIso,
          nowIso,
          j.id,
          ...targetStatuses
        )
      );
      // Mark ONLY non-terminal attempt identities as cancelled; preserve completed/failed/blocked intact!
      stmts.push(
        env.DB.prepare(
          `UPDATE qa_attempt_identities
           SET lifecycle_state = 'cancelled',
               block_or_fail_reason = COALESCE(block_or_fail_reason, 'engine_disabled_rollback'),
               completed_at = COALESCE(completed_at, ?)
           WHERE job_id = ?
             AND lifecycle_state IN ('planned', 'awaiting_identity', 'verified', 'running')`
        ).bind(nowIso, j.id)
      );
    }

    if (stmts.length > 0) {
      const batchResults = await env.DB.batch(stmts);
      for (let i = 0; i < batchResults.length; i += 2) {
        drainedOrCancelledJobs += Number(batchResults[i]?.meta?.changes ?? batchResults[i]?.changes ?? 0);
        cancelledPendingIdentities += Number(batchResults[i + 1]?.meta?.changes ?? batchResults[i + 1]?.changes ?? 0);
      }
    }

    // P1-11: Release any active qa_account_leases held by drained/cancelled jobs
    const leaseReleaseReason =
      drainMode === "drain_only" ? "engine_disabled_drain" : "engine_disabled_rollback";
    for (const j of activeJobs) {
      try {
        await releaseAccountLeasesForJob(env, j.id, leaseReleaseReason, { nowIso });
      } catch {
        // Non-fatal on pre-0007 DBs without qa_account_leases
      }
    }
  }

  const preservedRow = await env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM qa_jobs) AS total_jobs_preserved,
       (SELECT COUNT(*) FROM qa_runs) AS total_runs_preserved,
       (SELECT COUNT(*) FROM qa_attempt_identities WHERE lifecycle_state = 'completed') AS completed_identities_preserved,
       (SELECT COUNT(*) FROM qa_case_results) AS case_results_preserved,
       (SELECT COUNT(*) FROM qa_artifacts) AS artifacts_preserved`
  ).first();

  await writeV12cAudit(env, {
    userId: adminUser.id,
    actorType: "admin",
    eventType: "admin.v12c_engine_toggled",
    targetId: "qa_v12c_engine_enabled",
    ipAddress: ctx.clientIp,
    requestId: ctx.requestId,
    outcome: "success",
    metadata: {
      previous_enabled: prev.qa_v12c_engine_enabled,
      enabled: input.enabled,
      drain_mode: drainMode,
      drained_or_cancelled_jobs: drainedOrCancelledJobs,
      cancelled_pending_identities: cancelledPendingIdentities,
      reason,
    },
  });

  return {
    ok: true,
    status: 200,
    enabled: input.enabled,
    previous_enabled: prev.qa_v12c_engine_enabled,
    drain_mode: drainMode,
    drained_or_cancelled_jobs: drainedOrCancelledJobs,
    cancelled_pending_identities: cancelledPendingIdentities,
    data_preserved: {
      total_jobs: Number(preservedRow?.total_jobs_preserved || 0),
      total_runs: Number(preservedRow?.total_runs_preserved || 0),
      completed_identities: Number(preservedRow?.completed_identities_preserved || 0),
      case_results: Number(preservedRow?.case_results_preserved || 0),
      artifacts: Number(preservedRow?.artifacts_preserved || 0),
    },
    toggled_at: nowIso,
  };
}

/**
 * Admin: Register/upsert or toggle status of operator-approved opaque QA identities.
 * Strictly forbids Google emails, passwords, cookies, or tokens.
 */
export async function upsertApprovedIdentities(env, adminUser, input = {}, ctx = {}) {
  if (!adminUser || adminUser.role !== "admin") {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "Administrator privileges required." };
  }

  const deviceId = typeof input.device_id === "string" ? input.device_id.trim() : "";
  if (!deviceId) {
    return { ok: false, status: 400, code: "DEVICE_ID_REQUIRED", error: "device_id is required." };
  }
  const device = await env.DB.prepare("SELECT device_id, status FROM registered_devices WHERE device_id = ? LIMIT 1")
    .bind(deviceId)
    .first();
  if (!device) {
    return { ok: false, status: 404, code: "DEVICE_NOT_FOUND", error: "Registered device not found." };
  }

  const items = Array.isArray(input.identities)
    ? input.identities
    : input.opaque_id
      ? [
          {
            opaque_id: input.opaque_id,
            display_label: input.display_label || input.opaque_id,
            status: input.status || "enabled",
          },
        ]
      : [];

  if (items.length === 0 || items.length > 50) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_IDENTITIES_BATCH",
      error: "Provide between 1 and 50 opaque identity definitions.",
    };
  }

  const nowIso = new Date(typeof ctx.nowMs === "number" ? ctx.nowMs : Date.now()).toISOString();
  const seen = new Set();
  const normalized = [];

  for (const raw of items) {
    if (!raw || typeof raw !== "object") {
      return { ok: false, status: 422, code: "INVALID_IDENTITY_ENTRY", error: "Each identity entry must be an object." };
    }
    const opaqueId = typeof raw.opaque_id === "string" ? raw.opaque_id.trim() : "";
    const displayLabel = typeof raw.display_label === "string" && raw.display_label.trim()
      ? raw.display_label.trim().slice(0, 80)
      : opaqueId;
    const status = typeof raw.status === "string" ? raw.status.trim().toLowerCase() : "enabled";

    if (containsDisallowedPii(opaqueId) || containsDisallowedPii(displayLabel)) {
      return {
        ok: false,
        status: 422,
        code: "DISALLOWED_PII_IN_IDENTITY",
        error: "QA identity inventory accepts opaque IDs only (never email addresses, tokens, or secrets).",
      };
    }
    if (!isValidOpaqueId(opaqueId)) {
      return {
        ok: false,
        status: 422,
        code: "INVALID_OPAQUE_IDENTITY_ID",
        error: `Invalid opaque_id '${opaqueId.slice(0, 40)}'. Use alphanumeric/underscore/dot/hyphen (2..64 chars).`,
      };
    }
    if (!["enabled", "disabled", "revoked"].includes(status)) {
      return {
        ok: false,
        status: 422,
        code: "INVALID_IDENTITY_STATUS",
        error: "status must be 'enabled', 'disabled', or 'revoked'.",
      };
    }
    if (seen.has(opaqueId)) {
      return {
        ok: false,
        status: 422,
        code: "DUPLICATE_IDENTITY_IDS",
        error: `Duplicate opaque_id '${opaqueId}' in request.`,
      };
    }
    seen.add(opaqueId);
    normalized.push({ opaque_id: opaqueId, display_label: displayLabel, status });
  }

  const stmts = normalized.map((item) =>
    env.DB.prepare(
      `INSERT INTO qa_approved_identities (id, device_id, opaque_id, display_label, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(device_id, opaque_id) DO UPDATE SET
         display_label = excluded.display_label,
         status = excluded.status,
         updated_at = excluded.updated_at`
    ).bind(
      randomId("qaid_", 10),
      deviceId,
      item.opaque_id,
      item.display_label,
      item.status,
      nowIso,
      nowIso
    )
  );
  await env.DB.batch(stmts);

  await writeV12cAudit(env, {
    userId: adminUser.id,
    actorType: "admin",
    eventType: "admin.v12c_identities_updated",
    targetId: deviceId,
    ipAddress: ctx.clientIp,
    requestId: ctx.requestId,
    outcome: "success",
    metadata: { count: normalized.length, opaque_ids: normalized.map((n) => n.opaque_id) },
  });

  const updated = await env.DB.prepare(
    `SELECT id, device_id, opaque_id, display_label, status, created_at, updated_at
     FROM qa_approved_identities WHERE device_id = ? ORDER BY opaque_id ASC`
  )
    .bind(deviceId)
    .all();

  return {
    ok: true,
    status: 200,
    device_id: deviceId,
    upserted_count: normalized.length,
    identities: updated.results || [],
  };
}

/**
 * C-001..C-005 — Authoritative server-side QA identity selection & scope validator.
 * Never silently truncates (>limit -> 422 IDENTITY_LIMIT_EXCEEDED).
 * Never silently expands legacy `ALL_8_ACCOUNTS` to 20.
 * Treats empty inventory as explicit `blocked` state with 0 completed.
 */
export async function validateIdentitySelection(env, input = {}) {
  const cfg = await getV12cEngineConfig(env);
  const configuredLimit = cfg.qa_max_identities_limit;

  let effectiveLimit = configuredLimit;
  if (input.max_identities_limit !== undefined && input.max_identities_limit !== null) {
    const reqLimit = Number(input.max_identities_limit);
    if (!Number.isInteger(reqLimit) || reqLimit < V12C_MIN_IDENTITIES || reqLimit > V12C_HARD_MAX_IDENTITIES) {
      return {
        ok: false,
        status: 422,
        code: "INVALID_IDENTITY_LIMIT",
        error: `max_identities_limit must be an integer between ${V12C_MIN_IDENTITIES} and ${V12C_HARD_MAX_IDENTITIES}.`,
      };
    }
    if (reqLimit > configuredLimit) {
      return {
        ok: false,
        status: 422,
        code: "IDENTITY_LIMIT_EXCEEDED",
        error: `Requested max_identities_limit (${reqLimit}) exceeds operator configured limit (${configuredLimit}).`,
        max_identities_limit: configuredLimit,
      };
    }
    effectiveLimit = reqLimit;
  }

  const targetDeviceId = typeof input.device_id === "string" && input.device_id.trim() ? input.device_id.trim() : null;

  // Detect legacy ALL_8_ACCOUNTS marker anywhere in mode/legacy_scope/requested_identities (C-005)
  const rawMode = typeof input.selection_mode === "string" ? input.selection_mode.trim() : "";
  const rawLegacy = typeof input.legacy_scope === "string" ? input.legacy_scope.trim() : "";
  const isLegacyAll8 =
    rawMode === "ALL_8_ACCOUNTS" ||
    rawLegacy === "ALL_8_ACCOUNTS" ||
    input.requested_identities === "ALL_8_ACCOUNTS" ||
    (Array.isArray(input.requested_identities) && input.requested_identities.includes("ALL_8_ACCOUNTS"));

  if (isLegacyAll8) {
    if (input.allow_legacy_compat !== true) {
      return {
        ok: false,
        status: 422,
        code: "LEGACY_SCOPE_REQUIRES_MIGRATION",
        error:
          "Legacy ALL_8_ACCOUNTS scope is deprecated and will never silently broaden to 20 identities. Migrate to selection_mode='explicit_list' or 'all_approved', or pass allow_legacy_compat=true for bounded <=8 compatibility.",
        migration_guidance: {
          recommended_modes: ["explicit_list", "all_approved", "single_identity"],
          legacy_compat_cap: V12C_LEGACY_MAX_IDENTITIES,
          silent_expansion_prevented: true,
        },
      };
    }
    // Documented bounded legacy adapter (STRICTLY <= 8, never silently expanding to 20!)
    const legacyCap = Math.min(V12C_LEGACY_MAX_IDENTITIES, effectiveLimit);
    const invRows = await loadDeviceIdentityInventory(env, targetDeviceId);
    const enabled = invRows.filter((r) => r.status === "enabled");
    if (enabled.length === 0) {
      return {
        ok: true,
        blocked: true,
        code: "EMPTY_IDENTITY_INVENTORY",
        selection_mode: "legacy_compat",
        selected_identities: [],
        effective_limit: legacyCap,
        requested_count: 0,
        eligible_count: 0,
        excluded_count: 0,
        legacy_compat_applied: true,
      };
    }
    const bounded = enabled.slice(0, legacyCap).map((r) => r.opaque_id);
    const excludedCount = Math.max(0, enabled.length - bounded.length);
    return {
      ok: true,
      blocked: false,
      selection_mode: "legacy_compat",
      selected_identities: bounded,
      effective_limit: legacyCap,
      requested_count: bounded.length,
      eligible_count: bounded.length,
      excluded_count: excludedCount,
      legacy_compat_applied: true,
    };
  }

  const mode = rawMode || "all_approved";
  if (!["explicit_list", "all_approved", "single_identity"].includes(mode)) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_SELECTION_MODE",
      error: "selection_mode must be 'explicit_list', 'all_approved', or 'single_identity'.",
    };
  }

  const targetCampaignId = typeof input.campaign_id === "string" && input.campaign_id.trim() ? input.campaign_id.trim() : null;
  const inventory = await loadDeviceIdentityInventory(env, targetDeviceId);
  const poolInventory = targetCampaignId ? await loadCampaignAccountPoolInventory(env, targetCampaignId) : [];

  const invMap = new Map();
  for (const row of inventory) {
    // If no device pinned, prefer enabled status if same opaque_id exists across devices
    const prev = invMap.get(row.opaque_id);
    if (!prev || (prev.status !== "enabled" && row.status === "enabled")) {
      invMap.set(row.opaque_id, row);
    }
  }
  for (const prow of poolInventory) {
    // Campaign-scoped qa_account_pool accounts are eligible alongside static device qa_approved_identities
    const mappedStatus =
      prow.status === "available" || prow.status === "cooldown" || prow.status === "leased"
        ? "enabled"
        : prow.status === "revoked"
          ? "revoked"
          : "disabled";
    const prev = invMap.get(prow.opaque_id);
    if (!prev || (prev.status !== "enabled" && mappedStatus === "enabled")) {
      invMap.set(prow.opaque_id, {
        id: prow.id,
        device_id: targetDeviceId || "pool",
        opaque_id: prow.opaque_id,
        display_label: prow.display_label,
        status: mappedStatus,
        source: "qa_account_pool",
        login_recipe_mode: prow.login_recipe_mode,
      });
    }
  }

  const enabledList = [...invMap.values()]
    .filter((r) => r.status === "enabled")
    .sort((a, b) => a.opaque_id.localeCompare(b.opaque_id));

  if (mode === "all_approved") {
    if (enabledList.length === 0) {
      return {
        ok: true,
        blocked: true,
        code: "EMPTY_IDENTITY_INVENTORY",
        selection_mode: "all_approved",
        selected_identities: [],
        effective_limit: effectiveLimit,
        requested_count: 0,
        eligible_count: 0,
        excluded_count: 0,
        legacy_compat_applied: false,
      };
    }
    // C-002: If inventory exceeds configured limit, report excluded_count & require explicit selection; NEVER silently truncate!
    if (enabledList.length > effectiveLimit) {
      return {
        ok: false,
        status: 422,
        code: "IDENTITY_LIMIT_EXCEEDED",
        error: `Approved identity inventory (${enabledList.length}) exceeds configured limit (${effectiveLimit}). Provide an explicit_list of <= ${effectiveLimit} approved opaque IDs; silent truncation is prohibited.`,
        requested_count: enabledList.length,
        max_identities_limit: effectiveLimit,
        excluded_count: enabledList.length - effectiveLimit,
        action_required: "explicit_list",
      };
    }
    const selected = enabledList.map((r) => r.opaque_id);
    return {
      ok: true,
      blocked: false,
      selection_mode: "all_approved",
      selected_identities: selected,
      effective_limit: effectiveLimit,
      requested_count: selected.length,
      eligible_count: selected.length,
      excluded_count: 0,
      legacy_compat_applied: false,
    };
  }

  // `explicit_list` or `single_identity`
  let rawList;
  if (mode === "single_identity") {
    if (typeof input.identity_id === "string" && input.identity_id.trim()) {
      rawList = [input.identity_id.trim()];
    } else if (Array.isArray(input.requested_identities)) {
      rawList = input.requested_identities;
    } else {
      return {
        ok: false,
        status: 422,
        code: "INVALID_SINGLE_IDENTITY",
        error: "single_identity mode requires exactly one approved opaque identity ID.",
      };
    }
    if (rawList.length !== 1) {
      return {
        ok: false,
        status: 422,
        code: "INVALID_SINGLE_IDENTITY",
        error: `single_identity mode requires exactly 1 identity (received ${rawList.length}).`,
      };
    }
  } else {
    if (!Array.isArray(input.requested_identities)) {
      return {
        ok: false,
        status: 422,
        code: "REQUESTED_IDENTITIES_REQUIRED",
        error: "explicit_list mode requires a 'requested_identities' array of approved opaque IDs.",
      };
    }
    rawList = input.requested_identities;
  }

  if (rawList.length === 0) {
    return {
      ok: true,
      blocked: true,
      code: "EMPTY_IDENTITY_INVENTORY",
      selection_mode: mode,
      selected_identities: [],
      effective_limit: effectiveLimit,
      requested_count: 0,
      eligible_count: 0,
      excluded_count: 0,
      legacy_compat_applied: false,
    };
  }

  const seen = new Set();
  const duplicateIds = [];
  const invalidIds = [];
  const unknownIds = [];
  const disabledIds = [];
  const revokedIds = [];
  const validOrdered = [];

  for (const rawId of rawList) {
    const idStr = typeof rawId === "string" ? rawId.trim() : "";
    if (!isValidOpaqueId(idStr) || containsDisallowedPii(idStr)) {
      invalidIds.push(redactV12cText(idStr || String(rawId), 64));
      continue;
    }
    if (seen.has(idStr)) {
      duplicateIds.push(idStr);
      continue;
    }
    seen.add(idStr);
    const invRow = invMap.get(idStr);
    if (!invRow) {
      unknownIds.push(idStr);
    } else if (invRow.status === "disabled") {
      disabledIds.push(idStr);
    } else if (invRow.status === "revoked") {
      revokedIds.push(idStr);
    } else {
      validOrdered.push(idStr);
    }
  }

  // C-003: Reject PII/malformed, duplicates, unknown, disabled, or revoked IDs explicitly
  if (invalidIds.length > 0) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_OPAQUE_IDENTITY_ID",
      error: "One or more requested identities are malformed or contain disallowed email/secret characters.",
      invalid_count: invalidIds.length,
    };
  }
  if (duplicateIds.length > 0) {
    return {
      ok: false,
      status: 422,
      code: "DUPLICATE_IDENTITY_IDS",
      error: `Duplicate identity IDs are not allowed: ${duplicateIds.join(", ")}.`,
      duplicate_ids: duplicateIds,
    };
  }
  if (unknownIds.length > 0 || disabledIds.length > 0 || revokedIds.length > 0) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_OR_DISABLED_IDENTITIES",
      error: "One or more requested identities are unknown, disabled, or revoked.",
      unknown_ids: unknownIds,
      disabled_ids: disabledIds,
      revoked_ids: revokedIds,
      excluded_count: unknownIds.length + disabledIds.length + revokedIds.length,
    };
  }

  // C-002: Reject requests exceeding configured limit (e.g. 21 > 20) without silent truncation!
  if (validOrdered.length > effectiveLimit) {
    return {
      ok: false,
      status: 422,
      code: "IDENTITY_LIMIT_EXCEEDED",
      error: `Requested ${validOrdered.length} identities exceeds configured maximum limit of ${effectiveLimit}. Silent truncation is prohibited.`,
      requested_count: validOrdered.length,
      max_identities_limit: effectiveLimit,
      excluded_count: validOrdered.length - effectiveLimit,
    };
  }

  return {
    ok: true,
    blocked: false,
    selection_mode: mode,
    selected_identities: validOrdered,
    effective_limit: effectiveLimit,
    requested_count: validOrdered.length,
    eligible_count: validOrdered.length,
    excluded_count: 0,
    legacy_compat_applied: false,
  };
}

async function loadCampaignAccountPoolInventory(env, campaignId) {
  if (!campaignId) return [];
  try {
    const res = await env.DB.prepare(
      `SELECT id, campaign_id, opaque_id, display_label, status, login_recipe_mode
       FROM qa_account_pool
       WHERE campaign_id = ?
       ORDER BY (last_used_at IS NOT NULL) ASC, last_used_at ASC, successful_runs DESC, opaque_id ASC`
    )
      .bind(campaignId)
      .all();
    return res.results || [];
  } catch {
    // Graceful fallback on pre-0007 databases
    return [];
  }
}

async function loadDeviceIdentityInventory(env, deviceId) {
  if (deviceId) {
    const res = await env.DB.prepare(
      `SELECT id, device_id, opaque_id, display_label, status
       FROM qa_approved_identities
       WHERE device_id = ?
       ORDER BY opaque_id ASC`
    )
      .bind(deviceId)
      .all();
    return res.results || [];
  }
  const res = await env.DB.prepare(
    `SELECT q.id, q.device_id, q.opaque_id, q.display_label, q.status
     FROM qa_approved_identities q
     JOIN registered_devices d ON d.device_id = q.device_id
     WHERE d.status = 'active' AND d.owner_approved = 1
     ORDER BY q.opaque_id ASC`
  ).all();
  return res.results || [];
}

/**
 * Create/enqueue a V12-C sequential hardware QA job (C-001..C-005, C-011, C-016, C-030).
 * Validates owner authorization, campaign entitlement, package allowlist, operation allowlist,
 * identity scope, and engine feature flag.
 */
export async function createV12cQaJob(env, actorUser, input = {}, ctx = {}) {
  if (!actorUser || !actorUser.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  if (Number(actorUser.email_verified) !== 1) {
    return { ok: false, status: 403, code: "EMAIL_VERIFICATION_REQUIRED", error: "Email verification required." };
  }

  // C-030: Check feature flag before creating/dispatching new V12-C jobs
  const cfg = await getV12cEngineConfig(env);
  if (!cfg.qa_v12c_engine_enabled) {
    return {
      ok: false,
      status: 503,
      code: "V12C_ENGINE_DISABLED",
      error: "V12-C hardware QA engine dispatch is currently disabled by operations rollback flag.",
    };
  }

  // C-016: Enforce strict allowlisted QA operation types (reject destructive / policy-violating ops)
  const opType = typeof input.operation_type === "string" && input.operation_type.trim()
    ? input.operation_type.trim()
    : "sequential_identity_qa";
  if (!V12C_ALLOWED_OPERATION_TYPES.has(opType)) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN_OPERATION_TYPE",
      error: `Operation type '${opType.slice(0, 64)}' is prohibited. Only allowlisted non-destructive QA operations are permitted.`,
    };
  }

  const campaignId = typeof input.campaign_id === "string" ? input.campaign_id.trim() : "";
  if (!campaignId) {
    return { ok: false, status: 400, code: "CAMPAIGN_ID_REQUIRED", error: "campaign_id is required." };
  }

  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1").bind(campaignId).first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }
  if (actorUser.role !== "admin" && camp.user_id !== actorUser.id) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "You do not own this campaign." };
  }

  // Require active campaign entitlement (paid, 100% promo, admin waiver, or active V12.2 bound service entitlement)
  let entitlement = await env.DB.prepare(
    `SELECT id, plan_tier, testers_target, duration_days, buffer_days, source_type
     FROM campaign_entitlements
     WHERE campaign_id = ? AND status = 'active' AND source_type IN ('dodo_paid', 'promo_100', 'admin_waiver')
     LIMIT 1`
  )
    .bind(camp.id)
    .first();
  if (!entitlement) {
    try {
      const boundSe = await env.DB.prepare(
        `SELECT se.id, se.plan_tier, se.target_testers AS testers_target, se.service_days AS duration_days,
                se.buffer_days, se.source_type
         FROM entitlement_bindings eb
         JOIN service_entitlements se ON se.id = eb.entitlement_id
         WHERE eb.campaign_id = ?
           AND se.state IN ('available', 'bound', 'in_service')
           AND se.hold_state = 'none'
         ORDER BY eb.bound_at DESC
         LIMIT 1`
      )
        .bind(camp.id)
        .first();
      if (boundSe) {
        entitlement = boundSe;
      }
    } catch {
      // Graceful fallback on pre-0010 DBs
    }
  }
  if (!entitlement) {
    return {
      ok: false,
      status: 402,
      code: "ENTITLEMENT_REQUIRED",
      error: "Active paid, promo, or admin-waived entitlement is required before queueing hardware QA.",
    };
  }

  // C-011: Validate package allowlist against campaign owner package
  const appPackage =
    typeof input.app_package === "string" && input.app_package.trim()
      ? input.app_package.trim()
      : camp.app_package;
  if (!isValidAndroidPackage(appPackage) || appPackage !== camp.app_package) {
    return {
      ok: false,
      status: 400,
      code: "PACKAGE_MISMATCH",
      error: `Requested package '${appPackage}' does not match authorized campaign package '${camp.app_package}'.`,
    };
  }

  // Resolve release (must belong to this campaign)
  let release = null;
  if (typeof input.release_id === "string" && input.release_id.trim()) {
    release = await env.DB.prepare("SELECT * FROM app_releases WHERE id = ? AND campaign_id = ? LIMIT 1")
      .bind(input.release_id.trim(), camp.id)
      .first();
    if (!release) {
      return { ok: false, status: 404, code: "RELEASE_NOT_FOUND", error: "App release not found for this campaign." };
    }
  } else {
    release = await env.DB.prepare(
      "SELECT * FROM app_releases WHERE campaign_id = ? ORDER BY created_at DESC, version_code DESC LIMIT 1"
    )
      .bind(camp.id)
      .first();
  }
  if (!release) {
    return { ok: false, status: 400, code: "RELEASE_REQUIRED", error: "Create an app release before queueing V12-C QA." };
  }

  // Optional pinned device_id validation
  const pinnedDeviceId = typeof input.device_id === "string" && input.device_id.trim() ? input.device_id.trim() : null;
  if (pinnedDeviceId) {
    const dev = await env.DB.prepare(
      "SELECT device_id, status, owner_approved FROM registered_devices WHERE device_id = ? LIMIT 1"
    )
      .bind(pinnedDeviceId)
      .first();
    if (!dev || dev.status !== "active" || Number(dev.owner_approved) !== 1) {
      return {
        ok: false,
        status: 422,
        code: "DEVICE_NOT_ELIGIBLE",
        error: "Target device is not registered, active, and owner-approved.",
      };
    }
  }

  const nowMs = typeof ctx.nowMs === "number" ? ctx.nowMs : Date.now();
  const nowIso = new Date(nowMs).toISOString();

  // Validate optional deadline_at
  let deadlineAt = null;
  if (input.deadline_at !== undefined && input.deadline_at !== null && String(input.deadline_at).trim() !== "") {
    const dlMs = parseUtcMs(String(input.deadline_at));
    if (!Number.isFinite(dlMs) || dlMs <= nowMs) {
      return { ok: false, status: 422, code: "INVALID_DEADLINE", error: "deadline_at must be a valid future ISO timestamp." };
    }
    deadlineAt = new Date(dlMs).toISOString();
  }

  const testSuiteVersion =
    typeof input.test_suite_version === "string" && input.test_suite_version.trim()
      ? input.test_suite_version.trim().slice(0, 64)
      : V12C_DEFAULT_TEST_SUITE_VERSION;
  const campaignPoolRows = await loadCampaignAccountPoolInventory(env, camp.id);
  const activePoolCount = campaignPoolRows.filter((r) =>
    ["available", "leased", "cooldown"].includes(r.status)
  ).length;
  const isSmokeOpType =
    opType === "launch_smoke_tour" || opType === "smoke_qa" || opType === "daily_patrol";
  const hasNoExplicitIdentities =
    !Array.isArray(input.requested_identities) && !input.identity_id && !input.legacy_scope;
  const shouldDefaultAnonymousSmoke =
    isSmokeOpType &&
    hasNoExplicitIdentities &&
    activePoolCount === 0 &&
    input.allow_anonymous_smoke !== false;
  const allowAnonymousSmoke =
    input.allow_anonymous_smoke === true || shouldDefaultAnonymousSmoke ? 1 : 0;

  // V12-D: Flexible 1/3/5/20 rotation profile, 3-lane queue_lane, lifecycle_policy, login_recipe_mode & APK R2 metadata
  let queueLane = "L1_standard";
  let rotationCount = null;
  if (
    (input.rotation_count !== undefined && input.rotation_count !== null && String(input.rotation_count).trim() !== "") ||
    (input.queue_lane !== undefined && input.queue_lane !== null && String(input.queue_lane).trim() !== "")
  ) {
    if (input.queue_lane !== undefined && input.queue_lane !== null && !V12D_QUEUE_LANES.includes(String(input.queue_lane).trim())) {
      return {
        ok: false,
        status: 422,
        code: "INVALID_QUEUE_LANE",
        error: `queue_lane must be one of: ${V12D_QUEUE_LANES.join(", ")}.`,
      };
    }
    const rot = resolveRotationProfile({
      planTier: camp.plan_tier || "standard",
      requestedRotationCount: input.rotation_count ?? null,
      queueLane: input.queue_lane ?? null,
      isAdmin: actorUser.role === "admin",
    });
    if (!rot.ok) return rot;
    queueLane = rot.queue_lane;
    rotationCount = rot.rotation_count;
  }

  const rawLifecycle = typeof input.lifecycle_policy === "string" ? input.lifecycle_policy.trim() : "patrol_hot_cache";
  const lifecyclePolicy = V12D_LIFECYCLE_POLICIES.includes(rawLifecycle) ? rawLifecycle : "patrol_hot_cache";
  const explicitRecipeInput =
    typeof input.login_recipe_mode === "string" && V12D_LOGIN_RECIPE_MODES.includes(input.login_recipe_mode.trim())
      ? input.login_recipe_mode.trim()
      : null;
  const loginRecipeMode =
    explicitRecipeInput || (shouldDefaultAnonymousSmoke ? "anonymous_guest_flow" : "intent_qa_fixture");
  const defaultPriority = queueLane === "L0_express" ? 300.0 : queueLane === "L2_deep" ? 50.0 : 100.0;
  const priorityScore = Number.isFinite(Number(input.priority_score)) ? Number(input.priority_score) : defaultPriority;
  // P0-12: Strictly derive apk_r2_key & apk_sha256 from verified campaign-owned app_releases row (NEVER trust caller-supplied R2 keys!)
  const apkR2Key = release.apk_r2_key || null;
  const apkSha256 = release.apk_sha256 || null;
  const ramBudgetJson =
    input.ram_budget && typeof input.ram_budget === "object"
      ? JSON.stringify(input.ram_budget).slice(0, 2000)
      : null;

  // Idempotency key handling
  const idemKey =
    typeof input.idempotency_key === "string" && input.idempotency_key.trim()
      ? input.idempotency_key.trim().slice(0, 128)
      : null;

  if (idemKey) {
    const existing = await env.DB.prepare("SELECT * FROM qa_jobs WHERE idempotency_key = ? LIMIT 1")
      .bind(idemKey)
      .first();
    if (existing) {
      if (existing.campaign_id !== camp.id || existing.release_id !== release.id) {
        return {
          ok: false,
          status: 409,
          code: "IDEMPOTENCY_CONFLICT",
          error: "idempotency_key was already used for a different campaign or release.",
        };
      }
      return {
        ok: true,
        status: 200,
        idempotent_replay: true,
        job: formatV12cJobSummary(existing),
        counts: parseJsonSafe(existing.identity_counts_json, emptyIdentityCounts(0)),
      };
    }
  }

  // Plan target_testers hard cap: prevent lower-tier plans (e.g. 12-tester Basic) from dispatching 20 identities
  // unless an administrator explicitly passes `bypass_plan_cap: true`.
  const planTestersCap = Number(entitlement.testers_target) > 0 ? Number(entitlement.testers_target) : null;
  const bypassPlanCap = actorUser.role === "admin" && input.bypass_plan_cap === true;
  let effectiveMaxIdentitiesLimit = input.max_identities_limit;
  if (planTestersCap && !bypassPlanCap) {
    const requestedLimit =
      input.max_identities_limit !== undefined && input.max_identities_limit !== null
        ? Number(input.max_identities_limit)
        : cfg.qa_max_identities_limit;
    if (
      Number.isInteger(requestedLimit) &&
      requestedLimit >= V12C_MIN_IDENTITIES &&
      requestedLimit <= V12C_HARD_MAX_IDENTITIES
    ) {
      effectiveMaxIdentitiesLimit = Math.min(requestedLimit, planTestersCap, cfg.qa_max_identities_limit);
    }
  }

  // Smart campaign pool selection when caller didn't explicitly specify selection_mode or requested_identities
  let effectiveSelectionMode = input.selection_mode;
  let effectiveRequestedIdentities = input.requested_identities;
  let effectiveLoginRecipeMode = loginRecipeMode;
  if (
    !effectiveSelectionMode &&
    !Array.isArray(effectiveRequestedIdentities) &&
    !input.identity_id &&
    !input.legacy_scope
  ) {
    const availablePool = campaignPoolRows.filter((r) => r.status === "available");
    if (availablePool.length > 0) {
      const capUpper =
        Number.isInteger(Number(effectiveMaxIdentitiesLimit)) && Number(effectiveMaxIdentitiesLimit) > 0
          ? Math.min(cfg.qa_max_identities_limit, Number(effectiveMaxIdentitiesLimit))
          : cfg.qa_max_identities_limit;
      const cap = Math.max(1, Math.min(capUpper, Number(rotationCount || capUpper)));
      const chosen = availablePool.slice(0, cap);
      effectiveSelectionMode = "explicit_list";
      effectiveRequestedIdentities = chosen.map((r) => r.opaque_id);
      if (
        (input.login_recipe_mode === undefined || input.login_recipe_mode === null) &&
        chosen[0]?.login_recipe_mode &&
        V12D_LOGIN_RECIPE_MODES.includes(chosen[0].login_recipe_mode)
      ) {
        effectiveLoginRecipeMode = chosen[0].login_recipe_mode;
      }
    }
  }

  // Validate account scope (C-001..C-005 + campaign qa_account_pool)
  const scope = await validateIdentitySelection(env, {
    campaign_id: camp.id,
    device_id: pinnedDeviceId,
    selection_mode: effectiveSelectionMode,
    requested_identities: effectiveRequestedIdentities,
    identity_id: input.identity_id,
    legacy_scope: input.legacy_scope,
    allow_legacy_compat: input.allow_legacy_compat,
    max_identities_limit: effectiveMaxIdentitiesLimit,
  });
  if (!scope.ok) return scope;

  const jobId = randomId("job_", 10);

  // Wave 2: For launch_smoke_tour / smoke_qa / daily_patrol with 0 pool rows & anonymous smoke enabled,
  // queue a clean anonymous guest smoke job (requested_identities_json = NULL, allow_anonymous_smoke = 1)
  // instead of blocking with EMPTY_IDENTITY_INVENTORY! (C-004 still blocks sequential_identity_qa.)
  if (scope.blocked && shouldDefaultAnonymousSmoke) {
    const counts = emptyIdentityCounts(0, 0, 0);
    const maxAttempts = Number.isInteger(Number(input.max_attempts))
      ? Math.max(1, Math.min(5, Number(input.max_attempts)))
      : 3;

    await env.DB.prepare(
      `INSERT INTO qa_jobs (
         id, campaign_id, release_id, app_package, operation_type, idempotency_key,
         status, assigned_device_id, attempt_no, max_attempts,
         selection_mode, requested_identities_json, max_identities_limit, test_suite_version,
         deadline_at, fencing_token, aggregate_outcome, allow_anonymous_smoke,
         identity_counts_json, excluded_identities_count,
         queue_lane, priority_score, rotation_count, lifecycle_policy,
         apk_r2_key, apk_sha256, login_recipe_mode, ram_budget_json,
         created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, 'queued', ?, 0, ?, NULL, NULL, ?, ?, ?, 0, NULL, 1, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        jobId,
        camp.id,
        release.id,
        camp.app_package,
        opType,
        idemKey,
        pinnedDeviceId,
        maxAttempts,
        scope.effective_limit,
        testSuiteVersion,
        deadlineAt,
        JSON.stringify(counts),
        queueLane,
        priorityScore,
        rotationCount,
        lifecyclePolicy,
        apkR2Key,
        apkSha256,
        effectiveLoginRecipeMode,
        ramBudgetJson,
        nowIso,
        nowIso
      )
      .run();

    const createdRow = await env.DB.prepare("SELECT * FROM qa_jobs WHERE id = ? LIMIT 1").bind(jobId).first();
    await writeV12cAudit(env, {
      userId: actorUser.id,
      actorType: actorUser.role === "admin" ? "admin" : "user",
      eventType: "v12c.qa_job_queued_anonymous_smoke",
      targetId: jobId,
      ipAddress: ctx.clientIp,
      requestId: ctx.requestId,
      outcome: "success",
      metadata: {
        campaign_id: camp.id,
        release_id: release.id,
        operation_type: opType,
        allow_anonymous_smoke: true,
        login_recipe_mode: effectiveLoginRecipeMode,
      },
    });

    return {
      ok: true,
      status: 201,
      blocked: false,
      anonymous_guest_flow: true,
      job: formatV12cJobSummary(createdRow),
      selection_mode: null,
      selected_identities: [],
      excluded_count: 0,
      legacy_compat_applied: false,
      counts,
    };
  }

  // C-004: Empty inventory -> blocked job with 0 completed (NEVER a successful job!)
  if (scope.blocked) {
    const counts = emptyIdentityCounts(0, 0);
    await env.DB.prepare(
      `INSERT INTO qa_jobs (
         id, campaign_id, release_id, app_package, operation_type, idempotency_key,
         status, assigned_device_id, attempt_no, max_attempts,
         last_error_code, last_error_message,
         selection_mode, requested_identities_json, max_identities_limit, test_suite_version,
         deadline_at, fencing_token, aggregate_outcome, allow_anonymous_smoke,
         identity_counts_json, excluded_identities_count, created_at, updated_at, completed_at
       ) VALUES (?, ?, ?, ?, ?, ?, 'inconclusive', ?, 0, 1, 'EMPTY_IDENTITY_INVENTORY',
                 'No enabled operator-approved QA identities available; job blocked with zero completed.',
                 ?, '[]', ?, ?, ?, 0, 'blocked', ?, ?, 0, ?, ?, ?)`
    )
      .bind(
        jobId,
        camp.id,
        release.id,
        camp.app_package,
        opType,
        idemKey,
        pinnedDeviceId,
        scope.selection_mode,
        scope.effective_limit,
        testSuiteVersion,
        deadlineAt,
        allowAnonymousSmoke,
        JSON.stringify(counts),
        nowIso,
        nowIso,
        nowIso
      )
      .run();

    const blockedRow = await env.DB.prepare("SELECT * FROM qa_jobs WHERE id = ? LIMIT 1").bind(jobId).first();
    await writeV12cAudit(env, {
      userId: actorUser.id,
      actorType: actorUser.role === "admin" ? "admin" : "user",
      eventType: "v12c.qa_job_blocked_empty_inventory",
      targetId: jobId,
      ipAddress: ctx.clientIp,
      requestId: ctx.requestId,
      outcome: "blocked",
      metadata: { campaign_id: camp.id, selection_mode: scope.selection_mode },
    });

    return {
      ok: true,
      status: 200,
      blocked: true,
      code: "EMPTY_IDENTITY_INVENTORY",
      job_status: "blocked",
      aggregate_outcome: "blocked",
      job: formatV12cJobSummary(blockedRow),
      counts,
    };
  }

  const counts = emptyIdentityCounts(scope.requested_count, scope.eligible_count, scope.excluded_count);
  const maxAttempts = Number.isInteger(Number(input.max_attempts))
    ? Math.max(1, Math.min(5, Number(input.max_attempts)))
    : 3;

  await env.DB.prepare(
    `INSERT INTO qa_jobs (
       id, campaign_id, release_id, app_package, operation_type, idempotency_key,
       status, assigned_device_id, attempt_no, max_attempts,
       selection_mode, requested_identities_json, max_identities_limit, test_suite_version,
       deadline_at, fencing_token, aggregate_outcome, allow_anonymous_smoke,
       identity_counts_json, excluded_identities_count,
       queue_lane, priority_score, rotation_count, lifecycle_policy,
       apk_r2_key, apk_sha256, login_recipe_mode, ram_budget_json,
       created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, 'queued', ?, 0, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      jobId,
      camp.id,
      release.id,
      camp.app_package,
      opType,
      idemKey,
      pinnedDeviceId,
      maxAttempts,
      scope.selection_mode,
      JSON.stringify(scope.selected_identities),
      scope.effective_limit,
      testSuiteVersion,
      deadlineAt,
      allowAnonymousSmoke,
      JSON.stringify(counts),
      scope.excluded_count,
      queueLane,
      priorityScore,
      rotationCount,
      lifecyclePolicy,
      apkR2Key,
      apkSha256,
      effectiveLoginRecipeMode,
      ramBudgetJson,
      nowIso,
      nowIso
    )
    .run();

  const createdRow = await env.DB.prepare("SELECT * FROM qa_jobs WHERE id = ? LIMIT 1").bind(jobId).first();
  await writeV12cAudit(env, {
    userId: actorUser.id,
    actorType: actorUser.role === "admin" ? "admin" : "user",
    eventType: "v12c.qa_job_queued",
    targetId: jobId,
    ipAddress: ctx.clientIp,
    requestId: ctx.requestId,
    outcome: "success",
    metadata: {
      campaign_id: camp.id,
      release_id: release.id,
      selection_mode: scope.selection_mode,
      eligible_count: scope.eligible_count,
      excluded_count: scope.excluded_count,
      max_identities_limit: scope.effective_limit,
      legacy_compat_applied: scope.legacy_compat_applied,
    },
  });

  return {
    ok: true,
    status: 201,
    blocked: false,
    job: formatV12cJobSummary(createdRow),
    selection_mode: scope.selection_mode,
    selected_identities: scope.selected_identities,
    excluded_count: scope.excluded_count,
    legacy_compat_applied: scope.legacy_compat_applied,
    counts,
  };
}

export function emptyIdentityCounts(requested = 0, eligible = requested, excluded = 0) {
  return {
    requested,
    eligible,
    excluded,
    attempted: 0,
    verified: 0,
    completed: 0,
    anonymous_smoke: 0,
    skipped: 0,
    failed: 0,
    blocked: 0,
    cancelled: 0,
  };
}

function parseJsonSafe(raw, fallback) {
  if (!raw || typeof raw !== "string") return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function formatV12cJobSummary(job) {
  if (!job) return null;
  const requestedIdentities = parseJsonSafe(job.requested_identities_json, []);
  const identityCounts = parseJsonSafe(
    job.identity_counts_json,
    emptyIdentityCounts(requestedIdentities.length, requestedIdentities.length, Number(job.excluded_identities_count || 0))
  );
  return {
    id: job.id,
    job_id: job.id,
    campaign_id: job.campaign_id,
    release_id: job.release_id,
    app_package: job.app_package,
    operation_type: job.operation_type,
    status: job.status,
    aggregate_outcome: job.aggregate_outcome || null,
    assigned_device_id: job.assigned_device_id || null,
    attempt_no: Number(job.attempt_no || 0),
    max_attempts: Number(job.max_attempts || 3),
    fencing_token: Number(job.fencing_token || 0),
    selection_mode: job.selection_mode || null,
    requested_identities: requestedIdentities,
    max_identities_limit: Number(job.max_identities_limit || V12C_HARD_MAX_IDENTITIES),
    excluded_identities_count: Number(job.excluded_identities_count || 0),
    test_suite_version: job.test_suite_version || V12C_DEFAULT_TEST_SUITE_VERSION,
    deadline_at: job.deadline_at || null,
    paused_at: job.paused_at || null,
    paused_reason: job.paused_reason || null,
    allow_anonymous_smoke: Number(job.allow_anonymous_smoke) === 1,
    identity_counts: identityCounts,
    last_error_code: job.last_error_code || null,
    last_error_message: job.last_error_message || null,
    leased_until: job.leased_until || null,
    queue_lane: job.queue_lane || "L1_standard",
    priority_score: Number(job.priority_score ?? 100.0),
    rotation_count: job.rotation_count !== null && job.rotation_count !== undefined ? Number(job.rotation_count) : null,
    lifecycle_policy: job.lifecycle_policy || "patrol_hot_cache",
    apk_r2_key: job.apk_r2_key || null,
    apk_sha256: job.apk_sha256 || null,
    login_recipe_mode: job.login_recipe_mode || "intent_qa_fixture",
    created_at: job.created_at,
    updated_at: job.updated_at,
    completed_at: job.completed_at || null,
    qa_category: "automated_device_qa",
    counts_toward_human_testers: false,
    counts_toward_google_play_eligibility: false,
  };
}

/**
 * Record a physical device health telemetry observation (`device_health_events`).
 * Preserves null for missing/unsupported measurements (NEVER coerces null -> 0).
 */
export async function recordDeviceHealthEvent(env, deviceId, healthInput = {}, nowIso = new Date().toISOString()) {
  if (!healthInput || typeof healthInput !== "object") return null;

  const rawState = typeof healthInput.connection_state === "string"
    ? healthInput.connection_state.trim().toLowerCase()
    : "ready";
  const connectionState = V12C_CONNECTION_STATES.has(rawState) ? rawState : "ready";

  const batteryPct =
    healthInput.battery_pct !== null && healthInput.battery_pct !== undefined && Number.isFinite(Number(healthInput.battery_pct))
      ? Math.max(0, Math.min(100, Math.trunc(Number(healthInput.battery_pct))))
      : null;
  const thermalC =
    healthInput.thermal_c !== null && healthInput.thermal_c !== undefined && Number.isFinite(Number(healthInput.thermal_c))
      ? Number(Number(healthInput.thermal_c).toFixed(2))
      : null;
  const freeStorageMb =
    healthInput.free_storage_mb !== null && healthInput.free_storage_mb !== undefined && Number.isFinite(Number(healthInput.free_storage_mb))
      ? Math.max(0, Math.trunc(Number(healthInput.free_storage_mb)))
      : null;
  const osVersion =
    typeof healthInput.os_version === "string" && healthInput.os_version.trim()
      ? redactV12cText(healthInput.os_version.trim(), 64)
      : null;
  const model =
    typeof healthInput.model === "string" && healthInput.model.trim()
      ? redactV12cText(healthInput.model.trim(), 120)
      : null;
  const connectivity =
    typeof healthInput.connectivity === "string" && healthInput.connectivity.trim()
      ? redactV12cText(healthInput.connectivity.trim(), 64)
      : null;
  const unsafeHaltReason =
    typeof healthInput.unsafe_halt_reason === "string" && healthInput.unsafe_halt_reason.trim()
      ? redactV12cText(healthInput.unsafe_halt_reason.trim(), 160)
      : null;
  const observedAt =
    typeof healthInput.observed_at === "string" && healthInput.observed_at.trim()
      ? healthInput.observed_at.trim().slice(0, 64)
      : nowIso;

  const eventId = randomId("dhe_", 10);
  await env.DB.prepare(
    `INSERT INTO device_health_events (
       id, device_id, connection_state, os_version, model,
       battery_pct, thermal_c, free_storage_mb, connectivity,
       unsafe_halt_reason, observed_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      eventId,
      deviceId,
      connectionState,
      osVersion,
      model,
      batteryPct,
      thermalC,
      freeStorageMb,
      connectivity,
      unsafeHaltReason,
      observedAt
    )
    .run();

  return {
    id: eventId,
    device_id: deviceId,
    connection_state: connectionState,
    os_version: osVersion,
    model,
    battery_pct: batteryPct,
    thermal_c: thermalC,
    free_storage_mb: freeStorageMb,
    connectivity,
    unsafe_halt_reason: unsafeHaltReason,
    observed_at: observedAt,
  };
}

/**
 * Compute authoritative deduplicated per-identity counts & aggregate outcome across all attempts
 * of a `qa_jobs` row (preserves completed work from prior attempts on checkpoint resume `C-019`,
 * keeps anonymous smoke strictly separate from verified identity completions `C-006`, and produces
 * accurate `complete` / `partial` / `blocked` / `failed` / `cancelled` outcomes `C-026`).
 */
export async function computeJobIdentityAggregation(env, job, options = {}) {
  const requestedIdentities = parseJsonSafe(job.requested_identities_json, []);
  const excludedCount = Number(job.excluded_identities_count || 0);

  const [identRes, caseRes] = await Promise.all([
    env.DB.prepare(
      `SELECT id, job_id, attempt_no, opaque_id, sequence_no, lifecycle_state,
              session_verified, anonymous_smoke, block_or_fail_reason,
              started_at, completed_at, checkpoint_at
       FROM qa_attempt_identities
       WHERE job_id = ?
       ORDER BY attempt_no ASC, sequence_no ASC`
    )
      .bind(job.id)
      .all(),
    env.DB.prepare(
      `SELECT id, attempt_identity_id, job_id, attempt_no, case_id, severity, outcome
       FROM qa_case_results
       WHERE job_id = ?`
    )
      .bind(job.id)
      .all(),
  ]);

  const rows = identRes.results || [];
  const cases = caseRes.results || [];

  // Deduplicate by opaque_id across attempts:
  // If an identity achieved verified `completed` in ANY attempt (e.g. Attempt 1 before crash),
  // retain that verified completion; otherwise take the latest attempt's state for that identity.
  const effectiveByOpaque = new Map();
  for (const row of rows) {
    const prev = effectiveByOpaque.get(row.opaque_id);
    if (!prev) {
      effectiveByOpaque.set(row.opaque_id, row);
    } else if (prev.lifecycle_state === "completed" && Number(prev.session_verified) === 1) {
      // Preserve prior verified completion (C-019 no duplicate completed work)
      continue;
    } else if (row.attempt_no >= prev.attempt_no) {
      effectiveByOpaque.set(row.opaque_id, row);
    }
  }

  const effectiveIds = new Set([...requestedIdentities, ...effectiveByOpaque.keys()]);
  const requestedCount = requestedIdentities.length > 0 ? requestedIdentities.length : effectiveIds.size;
  const eligibleCount = requestedCount;

  const counts = emptyIdentityCounts(requestedCount, eligibleCount, excludedCount);
  const completedIdentityIds = new Set();

  for (const row of effectiveByOpaque.values()) {
    const st = row.lifecycle_state;
    const isVerified = Number(row.session_verified) === 1;
    const isAnonSmoke = Number(row.anonymous_smoke) === 1;

    if (st !== "planned" && st !== "skipped" && st !== "cancelled") {
      counts.attempted += 1;
    }
    if (isVerified) {
      counts.verified += 1;
    }
    if (isAnonSmoke) {
      counts.anonymous_smoke += 1;
    }

    if (st === "completed") {
      // 01_ACCOUNT_CONTRACT.md: ONLY verified completed runs count as identity-specific QA!
      if (isVerified && !isAnonSmoke) {
        counts.completed += 1;
        completedIdentityIds.add(row.id);
      } else if (isAnonSmoke) {
        // Already counted in anonymous_smoke; NOT counted as verified identity completion
      } else {
        counts.blocked += 1;
      }
    } else if (st === "failed") {
      counts.failed += 1;
    } else if (st === "blocked") {
      counts.blocked += 1;
    } else if (st === "skipped") {
      counts.skipped += 1;
    } else if (st === "cancelled") {
      counts.cancelled += 1;
    }
  }

  // Check if any case in the effective completed identities had a failing outcome
  const effectiveRowIds = new Set([...effectiveByOpaque.values()].map((r) => r.id));
  let anyCaseFailed = false;
  for (const c of cases) {
    if (!effectiveRowIds.has(c.attempt_identity_id)) continue;
    if (["assertion_failed", "app_crash", "anr", "infra_failure", "timeout"].includes(c.outcome)) {
      anyCaseFailed = true;
    }
  }

  let aggregateOutcome;
  let isCleanAnonymousSmoke = false;
  const isExplicitGuestSmokeJob =
    Number(job.allow_anonymous_smoke || 0) === 1 &&
    String(job.login_recipe_mode || "").trim() === "anonymous_guest_flow";

  if (options.evidenceRejected) {
    aggregateOutcome = "failed";
  } else if (job.status === "canceled" || (counts.cancelled > 0 && counts.completed === 0 && counts.failed === 0 && counts.blocked === 0)) {
    aggregateOutcome = "cancelled";
  } else if (eligibleCount === 0) {
    aggregateOutcome = "blocked";
  } else if (
    counts.completed === eligibleCount &&
    counts.failed === 0 &&
    counts.blocked === 0 &&
    counts.skipped === 0 &&
    counts.cancelled === 0 &&
    !anyCaseFailed
  ) {
    aggregateOutcome = "complete";
  } else if (
    isExplicitGuestSmokeJob &&
    counts.anonymous_smoke > 0 &&
    counts.failed === 0 &&
    counts.blocked === 0 &&
    counts.skipped === 0 &&
    counts.cancelled === 0 &&
    !anyCaseFailed
  ) {
    // BP-05: Explicitly scheduled guest smoke runs that pass every case with 0 crashes/ANRs/blocks
    // complete cleanly instead of falsely stamping `inconclusive / BLOCKED` (while keeping `counts.completed = 0`
    // and `counts.anonymous_smoke >= 1` so verified-identity and human-tester counts are NEVER inflated!).
    aggregateOutcome = "complete";
    isCleanAnonymousSmoke = true;
  } else if (counts.completed > 0) {
    aggregateOutcome = "partial";
  } else if (counts.failed > 0 || anyCaseFailed) {
    aggregateOutcome = "failed";
  } else if (counts.blocked > 0 || counts.anonymous_smoke > 0) {
    aggregateOutcome = "blocked";
  } else {
    aggregateOutcome = "failed";
  }

  const mappedJobStatus =
    aggregateOutcome === "complete"
      ? "succeeded"
      : aggregateOutcome === "cancelled"
        ? "canceled"
        : aggregateOutcome === "failed"
          ? "failed"
          : "inconclusive"; // 'partial' and 'blocked' NEVER falsely report 'succeeded'!

  return {
    counts,
    aggregate_outcome: aggregateOutcome,
    mapped_job_status: mappedJobStatus,
    smoke_passed: isCleanAnonymousSmoke,
    session_mode: isCleanAnonymousSmoke
      ? "anonymous_smoke"
      : counts.completed > 0
        ? "multi_account_verified"
        : "anonymous_smoke",
    any_case_failed: anyCaseFailed,
    effective_identities: [...effectiveByOpaque.values()],
  };
}

/**
 * Helper to fetch already-verified completed opaque IDs for a job (used by `/api/worker/v2/poll` for `C-019`).
 */
export async function getCompletedIdentitiesForJob(env, jobId) {
  try {
    const res = await env.DB.prepare(
      `SELECT DISTINCT opaque_id
       FROM qa_attempt_identities
       WHERE job_id = ?
         AND lifecycle_state = 'completed'
         AND session_verified = 1
         AND anonymous_smoke = 0
       ORDER BY opaque_id ASC`
    )
      .bind(jobId)
      .all();
    return (res.results || []).map((r) => r.opaque_id);
  } catch {
    return [];
  }
}

/**
 * Upsert one identity result + optional cases into `qa_attempt_identities` and `qa_case_results`.
 * Enforces `01_ACCOUNT_CONTRACT.md` verification rule (no unverified identity-specific completion).
 */
export async function persistAttemptIdentityCheckpoint(env, job, attemptNo, entry, nowIso) {
  const opaqueId = typeof entry.opaque_id === "string" ? entry.opaque_id.trim() : "";
  if (!isValidOpaqueId(opaqueId) || containsDisallowedPii(opaqueId)) {
    return { ok: false, status: 422, code: "INVALID_OPAQUE_IDENTITY_ID", error: "Valid opaque_id without PII is required." };
  }

  const requestedIdentities = parseJsonSafe(job.requested_identities_json, []);
  if (requestedIdentities.length > 0 && !requestedIdentities.includes(opaqueId)) {
    // V12-F (F-03): Also allow standby failover identities that were server-leased
    // to this exact job in `qa_account_leases`.
    let isLeasedStandby = false;
    try {
      const leasedRow = await env.DB.prepare(
        `SELECT l.id
         FROM qa_account_leases l
         INNER JOIN qa_account_pool p ON p.id = l.account_id
         WHERE l.job_id = ? AND p.opaque_id = ?
         LIMIT 1`
      )
        .bind(job.id, opaqueId)
        .first();
      if (leasedRow) isLeasedStandby = true;
    } catch (_) {}
    if (!isLeasedStandby) {
      return {
        ok: false,
        status: 422,
        code: "IDENTITY_NOT_IN_JOB_SCOPE",
        error: `Identity '${opaqueId}' is not within this job's approved selection scope.`,
      };
    }
  }

  const lifecycleState = typeof entry.lifecycle_state === "string" ? entry.lifecycle_state.trim().toLowerCase() : "";
  if (!V12C_IDENTITY_LIFECYCLE_STATES.has(lifecycleState)) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_LIFECYCLE_STATE",
      error: `Invalid lifecycle_state '${lifecycleState}'.`,
    };
  }

  const sessionVerified = entry.session_verified === true || entry.session_verified === 1 ? 1 : 0;
  const anonymousSmoke = entry.anonymous_smoke === true || entry.anonymous_smoke === 1 ? 1 : 0;

  if (anonymousSmoke === 1 && Number(job.allow_anonymous_smoke) !== 1) {
    return {
      ok: false,
      status: 422,
      code: "ANONYMOUS_SMOKE_NOT_AUTHORIZED",
      error: "Anonymous smoke testing is not authorized on this QA job.",
    };
  }

  if (lifecycleState === "completed" && sessionVerified !== 1 && anonymousSmoke !== 1) {
    return {
      ok: false,
      status: 422,
      code: "UNVERIFIED_IDENTITY_COMPLETION",
      error: "Only independently verified app sessions may record identity-specific completion.",
    };
  }

  // C-019: Prevent duplicating already verified-completed work from a prior attempt
  const priorCompleted = await env.DB.prepare(
    `SELECT id, attempt_no FROM qa_attempt_identities
     WHERE job_id = ? AND opaque_id = ? AND attempt_no < ?
       AND lifecycle_state = 'completed' AND session_verified = 1 AND anonymous_smoke = 0
     LIMIT 1`
  )
    .bind(job.id, opaqueId, attemptNo)
    .first();

  if (priorCompleted && lifecycleState === "completed") {
    return {
      ok: true,
      idempotent_already_completed: true,
      prior_attempt_no: priorCompleted.attempt_no,
      attempt_identity_id: priorCompleted.id,
      opaque_id: opaqueId,
    };
  }

  const seqFromScope = requestedIdentities.indexOf(opaqueId);
  const sequenceNo =
    Number.isInteger(Number(entry.sequence_no)) && Number(entry.sequence_no) >= 1
      ? Number(entry.sequence_no)
      : seqFromScope >= 0
        ? seqFromScope + 1
        : 1;

  const blockOrFailReason =
    typeof entry.block_or_fail_reason === "string" && entry.block_or_fail_reason.trim()
      ? redactV12cText(entry.block_or_fail_reason.trim(), 240)
      : null;
  const startedAt =
    typeof entry.started_at === "string" && entry.started_at.trim()
      ? entry.started_at.trim().slice(0, 64)
      : lifecycleState !== "planned"
        ? nowIso
        : null;
  const terminalStates = new Set(["completed", "failed", "skipped", "blocked", "cancelled"]);
  const completedAt =
    typeof entry.completed_at === "string" && entry.completed_at.trim()
      ? entry.completed_at.trim().slice(0, 64)
      : terminalStates.has(lifecycleState)
        ? nowIso
        : null;

  // Validate cases array before writing
  const rawCases = Array.isArray(entry.cases) ? entry.cases : [];
  const validatedCases = [];
  for (const c of rawCases) {
    if (!c || typeof c !== "object") continue;
    const caseId = typeof c.case_id === "string" ? c.case_id.trim().slice(0, 80) : "";
    const outcome = typeof c.outcome === "string" ? c.outcome.trim().toLowerCase() : "";
    if (!caseId || !V12C_CASE_OUTCOMES.has(outcome)) {
      return {
        ok: false,
        status: 422,
        code: "INVALID_CASE_RESULT",
        error: `Invalid case_id or case outcome '${outcome}'.`,
      };
    }
    const severity = typeof c.severity === "string" && c.severity.trim() ? c.severity.trim().slice(0, 32) : "medium";
    const durationMs =
      c.duration_ms !== null && c.duration_ms !== undefined && Number.isFinite(Number(c.duration_ms))
        ? Math.max(0, Math.trunc(Number(c.duration_ms)))
        : null;
    const metricsJson =
      c.metrics !== undefined && c.metrics !== null
        ? redactV12cText(typeof c.metrics === "string" ? c.metrics : JSON.stringify(c.metrics), 4000)
        : null;
    validatedCases.push({
      case_id: caseId,
      severity,
      outcome,
      expected_summary: redactV12cText(c.expected_summary ?? c.expected ?? null, 300),
      actual_summary: redactV12cText(c.actual_summary ?? c.actual ?? null, 300),
      duration_ms: durationMs,
      metrics_json: metricsJson,
      evidence_artifact_id:
        typeof c.evidence_artifact_id === "string" && c.evidence_artifact_id.trim()
          ? c.evidence_artifact_id.trim().slice(0, 80)
          : null,
    });
  }

  const candidateId = randomId("qai_", 10);
  await env.DB.prepare(
    `INSERT INTO qa_attempt_identities (
       id, job_id, attempt_no, opaque_id, sequence_no, lifecycle_state,
       session_verified, anonymous_smoke, block_or_fail_reason,
       started_at, completed_at, checkpoint_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(job_id, attempt_no, opaque_id) DO UPDATE SET
       sequence_no = excluded.sequence_no,
       lifecycle_state = excluded.lifecycle_state,
       session_verified = excluded.session_verified,
       anonymous_smoke = excluded.anonymous_smoke,
       block_or_fail_reason = excluded.block_or_fail_reason,
       started_at = COALESCE(qa_attempt_identities.started_at, excluded.started_at),
       completed_at = COALESCE(excluded.completed_at, qa_attempt_identities.completed_at),
       checkpoint_at = excluded.checkpoint_at`
  )
    .bind(
      candidateId,
      job.id,
      attemptNo,
      opaqueId,
      sequenceNo,
      lifecycleState,
      sessionVerified,
      anonymousSmoke,
      blockOrFailReason,
      startedAt,
      completedAt,
      nowIso
    )
    .run();

  const row = await env.DB.prepare(
    `SELECT id FROM qa_attempt_identities WHERE job_id = ? AND attempt_no = ? AND opaque_id = ? LIMIT 1`
  )
    .bind(job.id, attemptNo, opaqueId)
    .first();

  const attemptIdentityId = row.id;

  if (validatedCases.length > 0) {
    const caseStmts = validatedCases.map((vc) =>
      env.DB.prepare(
        `INSERT INTO qa_case_results (
           id, attempt_identity_id, job_id, attempt_no, case_id, severity, outcome,
           expected_summary, actual_summary, duration_ms, metrics_json, evidence_artifact_id, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(attempt_identity_id, case_id) DO UPDATE SET
           severity = excluded.severity,
           outcome = excluded.outcome,
           expected_summary = excluded.expected_summary,
           actual_summary = excluded.actual_summary,
           duration_ms = excluded.duration_ms,
           metrics_json = excluded.metrics_json,
           evidence_artifact_id = COALESCE(excluded.evidence_artifact_id, qa_case_results.evidence_artifact_id)`
      ).bind(
        randomId("qcr_", 10),
        attemptIdentityId,
        job.id,
        attemptNo,
        vc.case_id,
        vc.severity,
        vc.outcome,
        vc.expected_summary,
        vc.actual_summary,
        vc.duration_ms,
        vc.metrics_json,
        vc.evidence_artifact_id,
        nowIso
      )
    );
    await env.DB.batch(caseStmts);
  }

  return {
    ok: true,
    idempotent_already_completed: false,
    attempt_identity_id: attemptIdentityId,
    opaque_id: opaqueId,
    lifecycle_state: lifecycleState,
    session_verified: sessionVerified === 1,
    anonymous_smoke: anonymousSmoke === 1,
    cases_recorded: validatedCases.length,
  };
}

/**
 * Validate and normalize V12-C artifacts including missing-artifact tracking (`C-023`)
 * and SHA-256 verification (`C-024`) with optional content digest recomputation.
 */
export async function verifyV12cArtifacts(rawArtifacts = []) {
  const HEX64_RE = /^[0-9a-f]{64}$/;
  const verifiedArtifacts = [];
  let hasMissing = false;
  let hasHashMismatch = false;
  let firstErrorCode = null;

  for (const a of Array.isArray(rawArtifacts) ? rawArtifacts : []) {
    if (!a || typeof a !== "object") continue;

    const kind = String(a.kind || "manifest").slice(0, 48);
    const storageRef = redactV12cText(String(a.storage_ref || ""), 256) || "";
    const caseId = typeof a.case_id === "string" && a.case_id.trim() ? a.case_id.trim().slice(0, 80) : null;
    const opaqueId = isValidOpaqueId(a.opaque_id) ? a.opaque_id.trim() : null;
    const retentionDays =
      Number.isInteger(Number(a.retention_days)) && Number(a.retention_days) > 0
        ? Math.min(365, Number(a.retention_days))
        : 30;
    const source = typeof a.source === "string" && a.source.trim() ? a.source.trim().slice(0, 64) : "device_runner";
    const redacted = a.redacted === false ? 0 : 1;

    const declaredStatus = typeof a.status === "string" ? a.status.trim().toLowerCase() : "";
    if (declaredStatus === "redacted_excluded") {
      verifiedArtifacts.push({
        kind,
        storage_ref: storageRef || "redacted://excluded_sensitive_artifact",
        sha256: typeof a.sha256 === "string" && HEX64_RE.test(a.sha256.trim().toLowerCase())
          ? a.sha256.trim().toLowerCase()
          : "redacted_excluded",
        expected_sha256: null,
        byte_size: 0,
        redacted: 1,
        artifact_status: "redacted_excluded",
        case_id: caseId,
        opaque_id: opaqueId,
        retention_days: retentionDays,
        source,
      });
      continue;
    }

    const isExplicitMissing =
      a.missing === true ||
      declaredStatus === "missing" ||
      (!storageRef && !a.sha256);

    if (isExplicitMissing) {
      hasMissing = true;
      firstErrorCode = firstErrorCode || "ARTIFACT_MISSING";
      verifiedArtifacts.push({
        kind,
        storage_ref: storageRef || "missing://artifact_unavailable",
        sha256: "missing",
        expected_sha256: typeof a.expected_sha256 === "string" ? a.expected_sha256.trim().toLowerCase().slice(0, 64) : null,
        byte_size: 0,
        redacted,
        artifact_status: "missing",
        case_id: caseId,
        opaque_id: opaqueId,
        retention_days: retentionDays,
        source,
      });
      continue;
    }

    const sha = typeof a.sha256 === "string" ? a.sha256.trim().toLowerCase() : "";
    const expectedSha = typeof a.expected_sha256 === "string" ? a.expected_sha256.trim().toLowerCase() : "";
    const byteSize = Number(a.byte_size);

    let computedSha = null;
    if (typeof a.content_text === "string") {
      computedSha = await sha256Hex(a.content_text);
    } else if (typeof a.content_base64 === "string" && a.content_base64.length > 0) {
      try {
        const binStr = atob(a.content_base64);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
        const digestBuf = await crypto.subtle.digest("SHA-256", bytes);
        computedSha = Array.from(new Uint8Array(digestBuf))
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("");
      } catch {
        computedSha = "invalid_base64";
      }
    }

    const hashInvalid = !HEX64_RE.test(sha);
    const hashMismatched =
      a.digest_verified === false ||
      (expectedSha && expectedSha !== sha) ||
      (computedSha && computedSha !== sha);

    if (hashInvalid || hashMismatched) {
      hasHashMismatch = true;
      firstErrorCode = firstErrorCode || (hashInvalid ? "INVALID_ARTIFACT_DIGEST" : "ARTIFACT_DIGEST_MISMATCH");
      verifiedArtifacts.push({
        kind,
        storage_ref: storageRef || "unverified://hash_mismatch",
        sha256: sha || "invalid",
        expected_sha256: expectedSha || computedSha || null,
        byte_size: Number.isInteger(byteSize) && byteSize >= 0 ? byteSize : 0,
        redacted,
        artifact_status: "hash_mismatch",
        case_id: caseId,
        opaque_id: opaqueId,
        retention_days: retentionDays,
        source,
      });
      continue;
    }

    if (!Number.isInteger(byteSize) || byteSize <= 0) {
      hasMissing = true;
      firstErrorCode = firstErrorCode || "ARTIFACT_MISSING_BYTES";
      verifiedArtifacts.push({
        kind,
        storage_ref: storageRef || "missing://zero_bytes",
        sha256: sha,
        expected_sha256: expectedSha || null,
        byte_size: 0,
        redacted,
        artifact_status: "missing",
        case_id: caseId,
        opaque_id: opaqueId,
        retention_days: retentionDays,
        source,
      });
      continue;
    }

    const safeArtId =
      typeof a.artifact_id === "string" && /^[A-Za-z0-9._-]{3,96}$/.test(a.artifact_id.trim())
        ? a.artifact_id.trim()
        : null;
    const r2ObjectKey =
      typeof a.r2_object_key === "string" && a.r2_object_key.trim()
        ? a.r2_object_key.trim().slice(0, 256)
        : null;
    const contentType =
      typeof a.content_type === "string" && a.content_type.trim()
        ? a.content_type.trim().slice(0, 120)
        : null;
    const storageBackend =
      a.storage_backend === "r2_object" && r2ObjectKey ? "r2_object" : "local_ref";

    verifiedArtifacts.push({
      artifact_id: safeArtId,
      kind,
      storage_ref: storageRef,
      sha256: sha,
      expected_sha256: expectedSha || sha,
      byte_size: byteSize,
      redacted,
      artifact_status: "present",
      case_id: caseId,
      opaque_id: opaqueId,
      retention_days: retentionDays,
      source,
      r2_object_key: r2ObjectKey,
      content_type: contentType,
      storage_backend: storageBackend,
    });
  }

  return {
    artifacts: verifiedArtifacts,
    has_missing: hasMissing,
    has_hash_mismatch: hasHashMismatch,
    rejection_code: firstErrorCode,
  };
}

/**
 * C-027 — Tenant-isolated customer QA job detail & results lookup.
 * Strictly verifies campaign ownership (`campaigns.user_id === user.id`), denies other owners with 403.
 */
export async function getOwnerQaJobDetail(env, user, jobId) {
  if (!user || !user.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  if (Number(user.email_verified) !== 1) {
    return { ok: false, status: 403, code: "EMAIL_VERIFICATION_REQUIRED", error: "Email verification required." };
  }
  const cleanJobId = typeof jobId === "string" ? jobId.trim() : "";
  if (!cleanJobId) {
    return { ok: false, status: 400, code: "JOB_ID_REQUIRED", error: "job_id is required." };
  }

  const row = await env.DB.prepare(
    `SELECT j.*, c.user_id AS owner_user_id, c.app_name
     FROM qa_jobs j
     JOIN campaigns c ON c.id = j.campaign_id
     WHERE j.id = ?
     LIMIT 1`
  )
    .bind(cleanJobId)
    .first();

  if (!row) {
    return { ok: false, status: 404, code: "JOB_NOT_FOUND", error: "QA job not found." };
  }
  if (row.owner_user_id !== user.id) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      error: "Access denied: this QA job belongs to a different account.",
    };
  }

  const [identRes, casesRes, runsRes, artRes] = await Promise.all([
    env.DB.prepare(
      `SELECT id, job_id, attempt_no, opaque_id, sequence_no, lifecycle_state,
              session_verified, anonymous_smoke, block_or_fail_reason,
              started_at, completed_at, checkpoint_at
       FROM qa_attempt_identities
       WHERE job_id = ?
       ORDER BY attempt_no DESC, sequence_no ASC`
    )
      .bind(cleanJobId)
      .all(),
    env.DB.prepare(
      `SELECT c.id, c.attempt_identity_id, i.opaque_id, c.job_id, c.attempt_no, c.case_id,
              c.severity, c.outcome, c.expected_summary, c.actual_summary,
              c.duration_ms, c.metrics_json, c.evidence_artifact_id, c.created_at
       FROM qa_case_results c
       JOIN qa_attempt_identities i ON i.id = c.attempt_identity_id
       WHERE c.job_id = ?
       ORDER BY c.attempt_no DESC, i.sequence_no ASC, c.case_id ASC`
    )
      .bind(cleanJobId)
      .all(),
    env.DB.prepare(
      `SELECT id, job_id, attempt_no, campaign_id, release_id, device_id,
              observed_package, observed_version_code, observed_version_name,
              outcome, evidence_status, rejection_reason,
              ram_pss_mb, ram_status, jank_pct, jank_status,
              crash_count, crash_status, anr_count, anr_status,
              manifest_sha256, started_at, completed_at
       FROM qa_runs WHERE job_id = ? ORDER BY attempt_no DESC`
    )
      .bind(cleanJobId)
      .all(),
    env.DB.prepare(
      `SELECT a.id, a.run_id, a.kind, a.storage_ref, a.sha256, a.expected_sha256,
              a.byte_size, a.redacted, a.artifact_status, a.case_id, a.opaque_id,
              a.retention_days, a.source, a.created_at
       FROM qa_artifacts a
       JOIN qa_runs r ON r.id = a.run_id
       WHERE r.job_id = ?
       ORDER BY a.created_at DESC`
    )
      .bind(cleanJobId)
      .all(),
  ]);

  const agg = await computeJobIdentityAggregation(env, row);

  return {
    ok: true,
    status: 200,
    qa_category: "automated_device_qa",
    counts_toward_human_testers: false,
    counts_toward_google_play_eligibility: false,
    job: formatV12cJobSummary(row),
    identity_counts: agg.counts,
    identities: (identRes.results || []).map((i) => ({
      ...i,
      session_verified: Number(i.session_verified) === 1,
      anonymous_smoke: Number(i.anonymous_smoke) === 1,
    })),
    case_results: (casesRes.results || []).map((c) => ({
      ...c,
      metrics: parseJsonSafe(c.metrics_json, null),
    })),
    runs: runsRes.results || [],
    artifacts: (artRes.results || []).map((a) => ({
      ...a,
      redacted: Number(a.redacted) === 1,
    })),
  };
}

/**
 * List customer-owned V12-C QA jobs (strictly scoped to `campaigns.user_id === user.id`).
 */
export async function listOwnerQaJobs(env, user, queryParams = {}) {
  if (!user || !user.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  const campaignId = typeof queryParams.campaign_id === "string" ? queryParams.campaign_id.trim() : "";
  const limit = Math.max(1, Math.min(50, Number(queryParams.limit) || 20));
  const offset = Math.max(0, Number(queryParams.offset) || 0);

  const res = campaignId
    ? await env.DB.prepare(
        `SELECT j.*
         FROM qa_jobs j
         JOIN campaigns c ON c.id = j.campaign_id
         WHERE c.user_id = ? AND j.campaign_id = ?
         ORDER BY j.created_at DESC
         LIMIT ? OFFSET ?`
      )
        .bind(user.id, campaignId, limit, offset)
        .all()
    : await env.DB.prepare(
        `SELECT j.*
         FROM qa_jobs j
         JOIN campaigns c ON c.id = j.campaign_id
         WHERE c.user_id = ?
         ORDER BY j.created_at DESC
         LIMIT ? OFFSET ?`
      )
        .bind(user.id, limit, offset)
        .all();

  return {
    ok: true,
    status: 200,
    qa_category: "automated_device_qa",
    counts_toward_human_testers: false,
    jobs: (res.results || []).map(formatV12cJobSummary),
    pagination: { limit, offset },
  };
}

/**
 * Admin: Pause, resume, cancel, or retry eligible V12-C QA jobs (step-up + audit protected).
 */
export async function handleAdminV12cJobAction(env, adminUser, jobId, input = {}, ctx = {}) {
  if (!adminUser || adminUser.role !== "admin") {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "Administrator privileges required." };
  }
  const cleanJobId = typeof jobId === "string" ? jobId.trim() : "";
  if (!cleanJobId) {
    return { ok: false, status: 400, code: "JOB_ID_REQUIRED", error: "job_id is required." };
  }
  const action = typeof input.action === "string" ? input.action.trim().toLowerCase() : "";
  const reason = redactV12cText(typeof input.reason === "string" ? input.reason.trim() : "", 240);
  if (!reason || reason.length < 4) {
    return { ok: false, status: 422, code: "AUDIT_REASON_REQUIRED", error: "Audit reason (min 4 chars) is required." };
  }

  const job = await env.DB.prepare("SELECT * FROM qa_jobs WHERE id = ? LIMIT 1").bind(cleanJobId).first();
  if (!job) {
    return { ok: false, status: 404, code: "JOB_NOT_FOUND", error: "QA job not found." };
  }

  const nowIso = new Date(typeof ctx.nowMs === "number" ? ctx.nowMs : Date.now()).toISOString();

  if (action === "pause") {
    if (!["queued", "leased", "running"].includes(job.status)) {
      return { ok: false, status: 409, code: "JOB_NOT_PAUSABLE", error: `Job in status '${job.status}' cannot be paused.` };
    }
    const upd = await env.DB.prepare(
      `UPDATE qa_jobs
       SET status = 'queued',
           paused_at = ?,
           paused_reason = ?,
           fencing_token = COALESCE(fencing_token, 0) + 1,
           active_lease_hash = NULL,
           leased_until = NULL,
           updated_at = ?
       WHERE id = ? AND status IN ('queued', 'leased', 'running')`
    )
      .bind(nowIso, reason, nowIso, cleanJobId)
      .run();
    if (Number(upd?.meta?.changes ?? upd?.changes ?? 0) !== 1) {
      return { ok: false, status: 409, code: "JOB_STATE_CONFLICT", error: "Job state changed concurrently." };
    }
    try {
      await releaseAccountLeasesForJob(env, cleanJobId, "admin_job_paused", { nowIso });
    } catch {
      // Non-fatal on pre-0007 DBs
    }
    await writeV12cAudit(env, {
      userId: adminUser.id,
      actorType: "admin",
      eventType: "admin.v12c_job_paused",
      targetId: cleanJobId,
      ipAddress: ctx.clientIp,
      requestId: ctx.requestId,
      outcome: "success",
      metadata: { reason, previous_status: job.status },
    });
    const updated = await env.DB.prepare("SELECT * FROM qa_jobs WHERE id = ? LIMIT 1").bind(cleanJobId).first();
    return { ok: true, status: 200, action: "pause", job: formatV12cJobSummary(updated) };
  }

  if (action === "resume") {
    if (job.status !== "queued" || !job.paused_at) {
      return { ok: false, status: 409, code: "JOB_NOT_PAUSED", error: "Job is not currently paused." };
    }
    await env.DB.prepare(
      `UPDATE qa_jobs SET paused_at = NULL, paused_reason = NULL, updated_at = ? WHERE id = ?`
    )
      .bind(nowIso, cleanJobId)
      .run();
    await writeV12cAudit(env, {
      userId: adminUser.id,
      actorType: "admin",
      eventType: "admin.v12c_job_resumed",
      targetId: cleanJobId,
      ipAddress: ctx.clientIp,
      requestId: ctx.requestId,
      outcome: "success",
      metadata: { reason },
    });
    const updated = await env.DB.prepare("SELECT * FROM qa_jobs WHERE id = ? LIMIT 1").bind(cleanJobId).first();
    return { ok: true, status: 200, action: "resume", job: formatV12cJobSummary(updated) };
  }

  if (action === "cancel") {
    if (!["queued", "leased", "running"].includes(job.status)) {
      return { ok: false, status: 409, code: "JOB_NOT_CANCELABLE", error: `Job in status '${job.status}' cannot be cancelled.` };
    }
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE qa_jobs
         SET status = 'canceled',
             aggregate_outcome = 'cancelled',
             fencing_token = COALESCE(fencing_token, 0) + 1,
             active_lease_hash = NULL,
             leased_until = NULL,
             paused_at = NULL,
             last_error_code = 'ADMIN_CANCELED',
             last_error_message = ?,
             updated_at = ?,
             completed_at = ?
         WHERE id = ? AND status IN ('queued', 'leased', 'running')`
      ).bind(reason, nowIso, nowIso, cleanJobId),
      env.DB.prepare(
        `UPDATE qa_attempt_identities
         SET lifecycle_state = 'cancelled',
             block_or_fail_reason = COALESCE(block_or_fail_reason, 'admin_canceled'),
             completed_at = COALESCE(completed_at, ?)
         WHERE job_id = ? AND lifecycle_state IN ('planned', 'awaiting_identity', 'verified', 'running')`
      ).bind(nowIso, cleanJobId),
    ]);
    try {
      await releaseAccountLeasesForJob(env, cleanJobId, "admin_job_canceled", { nowIso });
    } catch {
      // Non-fatal on pre-0007 DBs
    }
    await writeV12cAudit(env, {
      userId: adminUser.id,
      actorType: "admin",
      eventType: "admin.v12c_job_canceled",
      targetId: cleanJobId,
      ipAddress: ctx.clientIp,
      requestId: ctx.requestId,
      outcome: "success",
      metadata: { reason, previous_status: job.status },
    });
    const updated = await env.DB.prepare("SELECT * FROM qa_jobs WHERE id = ? LIMIT 1").bind(cleanJobId).first();
    return { ok: true, status: 200, action: "cancel", job: formatV12cJobSummary(updated) };
  }

  if (action === "retry_eligible") {
    const cfg = await getV12cEngineConfig(env);
    if (!cfg.qa_v12c_engine_enabled) {
      return {
        ok: false,
        status: 503,
        code: "V12C_ENGINE_DISABLED",
        error: "Cannot retry job while V12-C hardware engine is disabled.",
      };
    }
    if (!["failed", "dead_letter", "inconclusive", "canceled"].includes(job.status)) {
      return { ok: false, status: 409, code: "JOB_NOT_RETRYABLE", error: `Job in status '${job.status}' is not eligible for retry.` };
    }
    if (job.last_error_code && V12C_NON_RETRYABLE_ERROR_CODES.has(String(job.last_error_code))) {
      return {
        ok: false,
        status: 409,
        code: "NON_RETRYABLE_FAILURE",
        error: `Job error '${job.last_error_code}' is non-retryable (security challenge, assertion failure, or policy block).`,
      };
    }
    // Also verify no identity was blocked by a security challenge
    const secBlock = await env.DB.prepare(
      `SELECT id FROM qa_attempt_identities
       WHERE job_id = ? AND block_or_fail_reason = 'security_challenge_blocked'
       LIMIT 1`
    )
      .bind(cleanJobId)
      .first();
    if (secBlock) {
      return {
        ok: false,
        status: 409,
        code: "NON_RETRYABLE_SECURITY_CHALLENGE",
        error: "Jobs halted on account security challenges require manual operator resolution and cannot be auto-retried.",
      };
    }

    // Preserve monotonic attempt_no so prior qa_runs & qa_attempt_identities remain intact for audit & C-019 resume!
    const nextMaxAttempts = Math.max(Number(job.max_attempts || 3), Number(job.attempt_no || 0) + 1);
    await env.DB.prepare(
      `UPDATE qa_jobs
       SET status = 'queued',
           paused_at = NULL,
           paused_reason = NULL,
           active_lease_hash = NULL,
           leased_until = NULL,
           next_retry_at = NULL,
           max_attempts = ?,
           last_error_code = NULL,
           last_error_message = NULL,
           aggregate_outcome = NULL,
           completed_at = NULL,
           updated_at = ?
       WHERE id = ?`
    )
      .bind(nextMaxAttempts, nowIso, cleanJobId)
      .run();

    try {
      await releaseAccountLeasesForJob(env, cleanJobId, "admin_job_retried", { nowIso });
    } catch {
      // Non-fatal on pre-0007 DBs
    }

    await writeV12cAudit(env, {
      userId: adminUser.id,
      actorType: "admin",
      eventType: "admin.v12c_job_retried_eligible",
      targetId: cleanJobId,
      ipAddress: ctx.clientIp,
      requestId: ctx.requestId,
      outcome: "success",
      metadata: { reason, preserved_attempt_no: job.attempt_no, next_max_attempts: nextMaxAttempts },
    });

    const updated = await env.DB.prepare("SELECT * FROM qa_jobs WHERE id = ? LIMIT 1").bind(cleanJobId).first();
    return { ok: true, status: 200, action: "retry_eligible", job: formatV12cJobSummary(updated) };
  }

  return {
    ok: false,
    status: 400,
    code: "UNSUPPORTED_JOB_ACTION",
    error: `Unsupported V12-C job action '${action}'. Allowed: pause, resume, cancel, retry_eligible.`,
  };
}

/**
 * Admin: On-Device 15-App Hybrid Hot-Cache Registry & Protected Resident Guard (`GET /api/admin/hardware-v12d/hot-cache`).
 */
export async function getAdminV12dHotCacheOverview(env, queryParams = {}) {
  const deviceId = typeof queryParams.device_id === "string" && queryParams.device_id.trim()
    ? queryParams.device_id.trim()
    : null;
  let rows = [];
  try {
    const res = deviceId
      ? await env.DB.prepare(
          `SELECT id, device_id, app_package, version_code, apk_sha256, installed_by_daemon,
                  lifecycle_policy, status, hit_count, installed_at, last_used_at, evicted_at
           FROM qa_hot_cache_packages
           WHERE device_id = ?
           ORDER BY status ASC, last_used_at DESC
           LIMIT 100`
        )
          .bind(deviceId)
          .all()
      : await env.DB.prepare(
          `SELECT id, device_id, app_package, version_code, apk_sha256, installed_by_daemon,
                  lifecycle_policy, status, hit_count, installed_at, last_used_at, evicted_at
           FROM qa_hot_cache_packages
           ORDER BY status ASC, last_used_at DESC
           LIMIT 100`
        ).all();
    rows = res.results || [];
  } catch {
    rows = [];
  }

  const activeEntries = rows.filter((r) => r.status === "cached");
  const totalHits = rows.reduce((sum, r) => sum + Number(r.hit_count || 0), 0);

  return {
    ok: true,
    status: 200,
    max_hot_cache_apps: 15,
    min_free_data_storage_mb: 2048,
    active_cached_count: activeEntries.length,
    evicted_count: rows.filter((r) => r.status === "evicted").length,
    uninstalled_count: rows.filter((r) => r.status === "uninstalled").length,
    total_cache_hits: totalHits,
    protected_resident_packages: [...V12D_PROTECTED_RESIDENT_PACKAGES],
    packages: rows.map((r) => ({
      ...r,
      installed_by_daemon: Number(r.installed_by_daemon) === 1,
      hit_count: Number(r.hit_count || 0),
    })),
  };
}

/**
 * Build V12-D High-Throughput Single-Device Engine telemetry summary for `/api/admin/hardware-v12c/overview`.
 */
export async function buildV12dEngineSummary(env) {
  const lanes = {
    L0_express: { queued: 0, active: 0, completed: 0, weight_pct: 50, target_accounts: 1, label: "L0 Express" },
    L1_standard: { queued: 0, active: 0, completed: 0, weight_pct: 35, target_accounts: 3, label: "L1 Standard (3 accounts)" },
    L2_deep: { queued: 0, active: 0, completed: 0, weight_pct: 15, target_accounts: 20, label: "L2 Deep (20 accounts)" },
  };

  try {
    const laneRows = await env.DB.prepare(
      `SELECT COALESCE(queue_lane, 'L1_standard') AS lane,
              SUM(CASE WHEN status = 'queued' AND paused_at IS NULL THEN 1 ELSE 0 END) AS queued_cnt,
              SUM(CASE WHEN status IN ('leased', 'running', 'evidence_validation') THEN 1 ELSE 0 END) AS active_cnt,
              SUM(CASE WHEN status = 'succeeded' OR aggregate_outcome = 'complete' THEN 1 ELSE 0 END) AS completed_cnt
       FROM qa_jobs
       GROUP BY COALESCE(queue_lane, 'L1_standard')`
    ).all();
    for (const r of laneRows.results || []) {
      if (Object.prototype.hasOwnProperty.call(lanes, r.lane)) {
        lanes[r.lane].queued = Number(r.queued_cnt || 0);
        lanes[r.lane].active = Number(r.active_cnt || 0);
        lanes[r.lane].completed = Number(r.completed_cnt || 0);
      }
    }
  } catch {
    // Graceful degradation on pre-0007 schemas
  }

  const [hotCache, accountPool, r2Offload] = await Promise.all([
    getAdminV12dHotCacheOverview(env),
    getAccountPoolHealthSummary(env),
    getR2OffloadMetrics(env),
  ]);

  return {
    engine_version: "v12d",
    target_device: "TINNO P780",
    three_lane_queues: lanes,
    ram_budget: { ...V12D_P780_RAM_BUDGET },
    hot_cache: {
      active_cached_count: hotCache.active_cached_count,
      max_hot_cache_apps: hotCache.max_hot_cache_apps,
      min_free_data_storage_mb: hotCache.min_free_data_storage_mb,
      total_cache_hits: hotCache.total_cache_hits,
      protected_resident_packages: hotCache.protected_resident_packages,
      packages: hotCache.packages.slice(0, 15),
    },
    rotation_profiles: {
      valid_counts: [...V12D_VALID_ROTATION_COUNTS],
      default_standard_patrol: 3,
      tiers: V12D_PLAN_ROTATION_PROFILES,
    },
    account_pool: accountPool,
    r2_offload: r2Offload,
    capacity_estimate: {
      duty_cycle_pct: 85,
      daily_standard_range: "2,040–3,580 apps/day",
      daily_standard_min: 2040,
      daily_standard_max: 3580,
      daily_deep_20acct_range: "573–622 apps/day",
      daily_hybrid_mix_estimate: 1920,
    },
    counts_toward_human_testers: false,
  };
}

/**
 * Admin: Full V12-C Hardware QA Engine Monitoring Overview (`GET /api/admin/hardware-v12c/overview`).
 * Enriched with V12-D High-Throughput Single-Device Engine telemetry (`v12d_engine`).
 */
export async function getAdminV12cHardwareOverview(env, queryParams = {}) {
  const limit = Math.max(1, Math.min(50, Number(queryParams.limit) || 25));
  const [config, devicesRes, healthRes, identitiesRes, jobsRes, attemptIdentsRes, casesRes, artifactsRes, queueCountsRow, v12dEngine] =
    await Promise.all([
      getV12cEngineConfig(env),
      env.DB.prepare(
        `SELECT device_id, label, key_version, status, observed_model, observed_android_ver,
                capabilities_json, owner_approved, last_heartbeat_at, created_at
         FROM registered_devices
         ORDER BY created_at DESC LIMIT ?`
      )
        .bind(limit)
        .all(),
      env.DB.prepare(
        `SELECT h.id, h.device_id, h.connection_state, h.os_version, h.model,
                h.battery_pct, h.thermal_c, h.free_storage_mb, h.connectivity,
                h.unsafe_halt_reason, h.observed_at
         FROM device_health_events h
         INNER JOIN (
           SELECT device_id, MAX(observed_at) AS max_obs
           FROM device_health_events
           GROUP BY device_id
         ) latest ON latest.device_id = h.device_id AND latest.max_obs = h.observed_at
         ORDER BY h.observed_at DESC`
      )
        .all()
        .catch(() => ({ results: [] })),
      env.DB.prepare(
        `SELECT id, device_id, opaque_id, display_label, status, created_at, updated_at
         FROM qa_approved_identities
         ORDER BY device_id ASC, opaque_id ASC
         LIMIT 200`
      )
        .all()
        .catch(() => ({ results: [] })),
      env.DB.prepare(
        `SELECT * FROM qa_jobs ORDER BY created_at DESC LIMIT ?`
      )
        .bind(limit)
        .all(),
      env.DB.prepare(
        `SELECT id, job_id, attempt_no, opaque_id, sequence_no, lifecycle_state,
                session_verified, anonymous_smoke, block_or_fail_reason,
                started_at, completed_at, checkpoint_at
         FROM qa_attempt_identities
         ORDER BY checkpoint_at DESC, attempt_no DESC, sequence_no ASC
         LIMIT 200`
      )
        .all()
        .catch(() => ({ results: [] })),
      env.DB.prepare(
        `SELECT c.id, c.attempt_identity_id, i.opaque_id, c.job_id, c.attempt_no,
                c.case_id, c.severity, c.outcome, c.expected_summary, c.actual_summary,
                c.duration_ms, c.metrics_json, c.evidence_artifact_id, c.created_at
         FROM qa_case_results c
         JOIN qa_attempt_identities i ON i.id = c.attempt_identity_id
         ORDER BY c.created_at DESC
         LIMIT ?`
      )
        .bind(limit * 2)
        .all()
        .catch(() => ({ results: [] })),
      env.DB.prepare(
        `SELECT a.id, a.run_id, a.kind, a.storage_ref, a.sha256, a.expected_sha256,
                a.byte_size, a.redacted, a.artifact_status, a.case_id, a.opaque_id,
                a.retention_days, a.source, a.r2_object_key, a.content_type, a.storage_backend, a.created_at,
                r.job_id, r.campaign_id, r.outcome AS run_outcome,
                r.evidence_status, r.rejection_reason
         FROM qa_artifacts a
         JOIN qa_runs r ON r.id = a.run_id
         ORDER BY a.created_at DESC
         LIMIT ?`
      )
        .bind(limit * 2)
        .all()
        .catch(() => ({ results: [] })),
      env.DB.prepare(
        `SELECT
           SUM(CASE WHEN status = 'queued' AND paused_at IS NULL THEN 1 ELSE 0 END) AS queued_count,
           SUM(CASE WHEN status = 'queued' AND paused_at IS NOT NULL THEN 1 ELSE 0 END) AS paused_count,
           SUM(CASE WHEN status IN ('leased', 'running', 'evidence_validation') THEN 1 ELSE 0 END) AS active_leased_count,
           SUM(CASE WHEN aggregate_outcome = 'complete' OR (aggregate_outcome IS NULL AND status = 'succeeded') THEN 1 ELSE 0 END) AS completed_count,
           SUM(CASE WHEN aggregate_outcome = 'partial' THEN 1 ELSE 0 END) AS partial_count,
           SUM(CASE WHEN aggregate_outcome = 'blocked' THEN 1 ELSE 0 END) AS blocked_count,
           SUM(CASE WHEN aggregate_outcome = 'failed' OR (aggregate_outcome IS NULL AND status = 'failed') THEN 1 ELSE 0 END) AS failed_count,
           SUM(CASE WHEN status = 'dead_letter' THEN 1 ELSE 0 END) AS dead_letter_count,
           SUM(CASE WHEN status = 'canceled' OR aggregate_outcome = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_count
         FROM qa_jobs`
      ).first(),
      buildV12dEngineSummary(env),
    ]);

  const latestHealthByDevice = new Map();
  for (const h of healthRes.results || []) {
    if (!latestHealthByDevice.has(h.device_id)) {
      latestHealthByDevice.set(h.device_id, h);
    }
  }

  const identSummaryByDevice = new Map();
  for (const idRow of identitiesRes.results || []) {
    const cur = identSummaryByDevice.get(idRow.device_id) || { enabled: 0, disabled: 0, revoked: 0 };
    if (idRow.status === "enabled") cur.enabled += 1;
    else if (idRow.status === "disabled") cur.disabled += 1;
    else cur.revoked += 1;
    identSummaryByDevice.set(idRow.device_id, cur);
  }

  const activeJobByDevice = new Map();
  const formattedJobs = (jobsRes.results || []).map((j) => {
    const f = formatV12cJobSummary(j);
    if (["leased", "running", "evidence_validation"].includes(j.status) && j.assigned_device_id) {
      activeJobByDevice.set(j.assigned_device_id, f);
    }
    return f;
  });

  const devices = (devicesRes.results || []).map((d) => {
    const latestHealth = latestHealthByDevice.get(d.device_id) || null;
    const idSummary = identSummaryByDevice.get(d.device_id) || { enabled: 0, disabled: 0, revoked: 0 };
    const activeJob = activeJobByDevice.get(d.device_id) || null;
    return {
      device_id: d.device_id,
      label: d.label,
      status: d.status,
      owner_approved: Number(d.owner_approved) === 1,
      observed_model: d.observed_model || latestHealth?.model || null,
      observed_android_ver: d.observed_android_ver || latestHealth?.os_version || null,
      last_heartbeat_at: d.last_heartbeat_at || null,
      capabilities: parseJsonSafe(d.capabilities_json, {}),
      health: latestHealth
        ? {
            connection_state: latestHealth.connection_state,
            battery_pct: latestHealth.battery_pct,
            thermal_c: latestHealth.thermal_c,
            free_storage_mb: latestHealth.free_storage_mb,
            connectivity: latestHealth.connectivity,
            unsafe_halt_reason: latestHealth.unsafe_halt_reason,
            observed_at: latestHealth.observed_at,
          }
        : {
            connection_state: d.status === "active" ? "unknown" : "offline",
            battery_pct: null,
            thermal_c: null,
            free_storage_mb: null,
            connectivity: null,
            unsafe_halt_reason: null,
            observed_at: null,
          },
      identity_inventory: idSummary,
      current_job: activeJob
        ? {
            job_id: activeJob.job_id,
            app_package: activeJob.app_package,
            status: activeJob.status,
            attempt_no: activeJob.attempt_no,
            fencing_token: activeJob.fencing_token,
            identity_counts: activeJob.identity_counts,
          }
        : null,
    };
  });

  return {
    ok: true,
    status: 200,
    config,
    queue_summary: {
      queued_count: Number(queueCountsRow?.queued_count || 0),
      paused_count: Number(queueCountsRow?.paused_count || 0),
      active_leased_count: Number(queueCountsRow?.active_leased_count || 0),
      completed_count: Number(queueCountsRow?.completed_count || 0),
      partial_count: Number(queueCountsRow?.partial_count || 0),
      blocked_count: Number(queueCountsRow?.blocked_count || 0),
      failed_count: Number(queueCountsRow?.failed_count || 0),
      dead_letter_count: Number(queueCountsRow?.dead_letter_count || 0),
      cancelled_count: Number(queueCountsRow?.cancelled_count || 0),
    },
    devices,
    approved_identities: identitiesRes.results || [],
    jobs: formattedJobs,
    attempt_identities: (attemptIdentsRes.results || []).map((i) => ({
      ...i,
      session_verified: Number(i.session_verified) === 1,
      anonymous_smoke: Number(i.anonymous_smoke) === 1,
    })),
    case_results: (casesRes.results || []).map((c) => ({
      ...c,
      metrics: parseJsonSafe(c.metrics_json, null),
    })),
    evidence_artifacts: (artifactsRes.results || []).map((a) => ({
      ...a,
      redacted: Number(a.redacted) === 1,
    })),
    v12d_engine: v12dEngine,
    qa_category: "automated_device_qa",
    counts_toward_human_testers: false,
  };
}
