/**
 * src/lib/testing_orchestrator.js — GOOtester Battle-Ready Plan-Aware Testing Engine & Live Status V14
 * ----------------------------------------------------------------------------------------------------
 * Authoritative plan-rule resolver, strict account-quota QA scheduler, plan-expiry auto-stop sweeper,
 * real-time live telemetry aggregator (`GET /api/app/campaigns/:id/live-status`), and setup-accepted
 * auto-orchestrator.
 *
 * Truthfulness & Plan-Enforcement Invariants:
 * - Zero hardcoded 14-day / 20-account assumptions: every quota derives strictly from the active
 *   `service_entitlements` / `campaign_entitlements` / `service_windows` / `PRICING_PLANS_V12` snapshot
 *   (Basic = 12 testers / 14d+0d, Standard = 15 testers / 14d+2d, Premium = 25 testers / 21d+3d).
 * - Never fabricates accounts beyond actual enabled device identities or human testers beyond real
 *   consented `testers` rows.
 * - Hard auto-stop on expired service windows, refund/dispute holds, paused/archived campaigns,
 *   missing entitlements, and reached per-job identity caps.
 * - Strict tenant isolation (`campaigns.user_id === user.id` unless `user.role === 'admin'`).
 * - Cloudflare Workers + Node.js compatible (zero Node-only imports).
 */

import { writeRedactedAuditLog } from "./auth_security.js";
import {
  V12D_LOGIN_RECIPE_MODES,
  releaseAccountLeasesForJob,
} from "./account_pool_v12d.js";
import {
  PLAN_CATALOG_V12,
  TERMS_VERSION,
  canonicalPlayOptInUrl,
  parseUtcMs,
  randomId,
} from "./evidence_qa.js";
import {
  V12C_HARD_MAX_IDENTITIES,
  emptyIdentityCounts,
  formatV12cJobSummary,
  redactV12cText,
} from "./hardware_v12c.js";

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MANUAL_QA_COOLDOWN_SEC = 15 * 60; // 15 minutes
const DEVICE_ONLINE_HEARTBEAT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const VALID_ENTITLEMENT_SOURCES = new Set(["dodo_paid", "promo_100", "admin_waiver"]);
const ACTIVE_QA_JOB_STATUSES = new Set(["queued", "leased", "running", "evidence_validation"]);
const VALID_ROTATION_COUNTS = new Set([1, 3, 5, 20]);

function nowIsoFromMs(nowMs = Date.now()) {
  const ms = Number.isFinite(nowMs) ? nowMs : Date.now();
  return new Date(ms).toISOString();
}

function parseJsonSafe(raw, fallback) {
  if (!raw || typeof raw !== "string") return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function toSchemaMaxIdentitiesLimit(limit) {
  const n = Number(limit);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(V12C_HARD_MAX_IDENTITIES, Math.trunc(n));
}

function toSchemaRotationCount(count) {
  const n = Number(count);
  if (Number.isInteger(n) && VALID_ROTATION_COUNTS.has(n)) {
    return n;
  }
  return null;
}

/**
 * Executes a batch of SELECT statements via `env.DB.batch([...])` when available,
 * falling back to `Promise.all(stmts.map((s) => s.all()))` for mock DBs without `.batch`
 * or minimal pre-migration fixtures missing optional tables.
 */
async function runSelectBatchSafe(env, statements) {
  if (!Array.isArray(statements) || statements.length === 0) return [];
  if (env?.DB && typeof env.DB.batch === "function") {
    try {
      return await env.DB.batch(statements);
    } catch {
      // Fallback per-statement when a pre-migration test DB lacks an optional table
    }
  }
  return await Promise.all(
    statements.map((stmt) =>
      Promise.resolve()
        .then(() => stmt.all())
        .catch(() => ({ results: [] }))
    )
  );
}

function normalizeIsoCountryArray(raw) {
  const arr = Array.isArray(raw) ? raw : parseJsonSafe(raw, []);
  if (!Array.isArray(arr)) return [];
  return arr
    .map((c) => String(c || "").trim().toUpperCase())
    .filter(Boolean);
}

function matchTesterRegion(testerRegions, appCountries) {
  if (!appCountries || appCountries.length === 0) {
    return { compatible: true, exact: false, matched_region: testerRegions[0] || null };
  }
  if (appCountries.includes("GLOBAL") || appCountries.includes("ALL")) {
    return {
      compatible: testerRegions.length > 0,
      exact: false,
      matched_region: testerRegions[0] || null,
    };
  }
  const appSet = new Set(appCountries);
  for (const reg of testerRegions) {
    if (appSet.has(reg)) {
      return { compatible: true, exact: true, matched_region: reg };
    }
  }
  if (testerRegions.includes("GLOBAL") || testerRegions.includes("ALL")) {
    return { compatible: true, exact: false, matched_region: appCountries[0] };
  }
  return { compatible: false, exact: false, matched_region: null };
}

function isSyntheticRosterAllowed(env) {
  const appEnv = String(env?.APP_ENV || "").trim().toLowerCase();
  return appEnv === "local" || appEnv === "test";
}

function toPublicPlanRules(rules) {
  return {
    tier: rules.tier,
    name: rules.plan_name,
    target_testers: rules.target_testers,
    service_days: rules.service_days,
    buffer_days: rules.buffer_days,
    total_window_days: rules.total_window_days,
    available_device_identities: rules.available_device_identities,
    effective_account_cap: rules.effective_account_cap,
    entitlement_active: rules.entitlement_active,
    auto_stop_enabled: true,
    window_completed: rules.window_completed,
    stop_reason: rules.stop_reason,
  };
}

/**
 * 1. Resolve authoritative plan rules, entitlement/hold gates, service window progress,
 *    and approved physical device capacity for a campaign in a single D1 batch read.
 */
export async function resolveCampaignPlanRules(env, campaignId, options = {}) {
  const cleanId = typeof campaignId === "string" ? campaignId.trim() : "";
  if (!cleanId) {
    return { ok: false, status: 400, code: "CAMPAIGN_ID_REQUIRED", error: "campaign_id is required." };
  }

  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();

  const [
    campRes,
    campEntRes,
    serviceEntRes,
    windowRes,
    setupReviewRes,
    identitiesRes,
    devicesRes,
    latestJobRes,
  ] = await runSelectBatchSafe(env, [
    env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1").bind(cleanId),
    env.DB.prepare(
      `SELECT * FROM campaign_entitlements
       WHERE campaign_id = ?
       ORDER BY
         CASE WHEN status = 'active' THEN 0 ELSE 1 END ASC,
         updated_at DESC, created_at DESC
       LIMIT 1`
    ).bind(cleanId),
    env.DB.prepare(
      `SELECT se.*, eb.bound_at, eb.application_id
       FROM entitlement_bindings eb
       JOIN service_entitlements se ON se.id = eb.entitlement_id
       WHERE eb.campaign_id = ?
       ORDER BY eb.bound_at DESC
       LIMIT 1`
    ).bind(cleanId),
    env.DB.prepare(
      `SELECT * FROM service_windows
       WHERE campaign_id = ?
       ORDER BY attempt_no DESC
       LIMIT 1`
    ).bind(cleanId),
    env.DB.prepare(
      `SELECT * FROM campaign_setup_reviews
       WHERE campaign_id = ?
       ORDER BY updated_at DESC
       LIMIT 1`
    ).bind(cleanId),
    env.DB.prepare(
      `SELECT q.id, q.device_id, q.opaque_id, q.display_label, q.status
       FROM qa_approved_identities q
       JOIN registered_devices d ON d.device_id = q.device_id
       WHERE q.status = 'enabled'
         AND d.status = 'active'
         AND d.owner_approved = 1
       ORDER BY q.opaque_id ASC`
    ),
    env.DB.prepare(
      `SELECT device_id, label, status, owner_approved, observed_model, observed_android_ver, capabilities_json, last_heartbeat_at
       FROM registered_devices
       WHERE status = 'active' AND owner_approved = 1
       ORDER BY (last_heartbeat_at IS NULL) ASC, last_heartbeat_at DESC, created_at ASC`
    ),
    env.DB.prepare(
      `SELECT * FROM qa_jobs
       WHERE campaign_id = ?
       ORDER BY created_at DESC
       LIMIT 1`
    ).bind(cleanId),
  ]);

  const camp = campRes?.results?.[0] || null;
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }

  const campEnt = campEntRes?.results?.[0] || null;
  const serviceEnt = serviceEntRes?.results?.[0] || null;
  const serviceWindow = windowRes?.results?.[0] || null;
  const setupReview = setupReviewRes?.results?.[0] || null;
  const activeDevices = devicesRes?.results || [];
  const latestJob = latestJobRes?.results?.[0] || null;

  // Deduplicate enabled qa_approved_identities deterministically by opaque_id ASC
  const seenIdentities = new Set();
  const approvedIdentities = [];
  for (const row of identitiesRes?.results || []) {
    if (!row?.opaque_id || seenIdentities.has(row.opaque_id)) continue;
    seenIdentities.add(row.opaque_id);
    approvedIdentities.push(row);
  }
  approvedIdentities.sort((a, b) => String(a.opaque_id).localeCompare(String(b.opaque_id)));

  // Authoritative plan tier & dimensions from entitlement/window snapshot (NEVER hardcoded!)
  const rawTier = String(
    serviceEnt?.plan_tier || campEnt?.plan_tier || camp.plan_tier || "standard"
  )
    .trim()
    .toLowerCase();
  const tier = Object.prototype.hasOwnProperty.call(PLAN_CATALOG_V12, rawTier) ? rawTier : "standard";
  const planSpec = PLAN_CATALOG_V12[tier];
  const planName = planSpec.name;

  const targetTesters =
    Number(serviceEnt?.target_testers) > 0
      ? Number(serviceEnt.target_testers)
      : Number(campEnt?.testers_target) > 0
        ? Number(campEnt.testers_target)
        : Number(planSpec.target_testers ?? planSpec.testers_target ?? 15);

  const serviceDays =
    Number(serviceWindow?.service_days) > 0
      ? Number(serviceWindow.service_days)
      : Number(serviceEnt?.service_days) > 0
        ? Number(serviceEnt.service_days)
        : Number(campEnt?.duration_days) > 0
          ? Number(campEnt.duration_days)
          : Number(planSpec.service_days ?? planSpec.duration_days ?? 14);

  let bufferDays;
  if (serviceWindow && serviceWindow.buffer_days !== null && serviceWindow.buffer_days !== undefined) {
    bufferDays = Math.max(0, Number(serviceWindow.buffer_days));
  } else if (serviceEnt && serviceEnt.buffer_days !== null && serviceEnt.buffer_days !== undefined) {
    bufferDays = Math.max(0, Number(serviceEnt.buffer_days));
  } else if (
    campEnt &&
    campEnt.buffer_days !== null &&
    campEnt.buffer_days !== undefined &&
    (Number(campEnt.buffer_days) > 0 || Number(planSpec.buffer_days) === 0)
  ) {
    bufferDays = Math.max(0, Number(campEnt.buffer_days));
  } else {
    bufferDays = Math.max(0, Number(planSpec.buffer_days ?? 0));
  }

  const totalWindowDays = serviceDays + bufferDays;

  // Refund / dispute / review hold detection
  const serviceEntHold = String(serviceEnt?.hold_state || "none").trim().toLowerCase();
  const serviceEntState = String(serviceEnt?.state || "").trim().toLowerCase();
  const campEntStatus = String(campEnt?.status || "").trim().toLowerCase();
  const campPaymentStatus = String(camp.payment_status || "").trim().toLowerCase();
  const campServiceState = String(camp.service_state || "").trim().toLowerCase();
  const campStatus = String(camp.status || "").trim().toLowerCase();
  const campDeliveryState = String(camp.delivery_state || "").trim().toLowerCase();

  const holdActive = Boolean(
    (serviceEnt && serviceEntHold !== "none") ||
      (serviceEnt && serviceEntState === "revoked") ||
      ["refunded", "partially_refunded", "disputed"].includes(campEntStatus) ||
      ["disputed", "refunded", "partially_refunded"].includes(campPaymentStatus) ||
      campServiceState === "review_hold"
  );

  const campEntActive = Boolean(
    campEnt &&
      campEntStatus === "active" &&
      VALID_ENTITLEMENT_SOURCES.has(String(campEnt.source_type || "").trim())
  );
  const serviceEntActive = Boolean(
    serviceEnt &&
      ["available", "bound", "in_service"].includes(serviceEntState) &&
      serviceEntHold === "none"
  );
  const entitlementActive = !holdActive && (campEntActive || serviceEntActive);

  // Elapsed days & window completion computed truthfully from service_windows
  let elapsedDays = 0;
  if (serviceWindow?.started_at) {
    const startMs = parseUtcMs(serviceWindow.started_at);
    const endMs = serviceWindow.ended_at ? parseUtcMs(serviceWindow.ended_at) : NaN;
    const refMs = Number.isFinite(endMs) ? Math.min(nowMs, endMs) : nowMs;
    if (Number.isFinite(startMs)) {
      const rawDays = Math.max(0, Math.floor((refMs - startMs) / MS_PER_DAY));
      elapsedDays = Math.min(totalWindowDays, rawDays);
    }
  }

  const windowStatus = String(serviceWindow?.status || "").trim().toLowerCase();
  const windowCompleted = Boolean(
    windowStatus === "completed" ||
      windowStatus === "ended" ||
      campStatus === "completed" ||
      campDeliveryState === "completed" ||
      campDeliveryState === "service_window_ended" ||
      (serviceWindow?.started_at && elapsedDays >= totalWindowDays)
  );

  const availableDeviceIdentities = approvedIdentities.length;
  const effectiveAccountCap = Math.min(
    targetTesters,
    availableDeviceIdentities > 0 ? availableDeviceIdentities : targetTesters
  );

  let stopReason = null;
  if (holdActive) {
    stopReason = "REFUND_OR_DISPUTE_HOLD";
  } else if (!entitlementActive) {
    stopReason = "NO_ACTIVE_ENTITLEMENT";
  } else if (campStatus === "archived") {
    stopReason = "CAMPAIGN_ARCHIVED";
  } else if (campStatus === "paused") {
    stopReason = "CAMPAIGN_PAUSED";
  } else if (windowCompleted) {
    stopReason = "WINDOW_COMPLETED";
  } else if (activeDevices.length === 0) {
    stopReason = "NO_ACTIVE_DEVICE";
  }

  const canDispatchQa = stopReason === null;

  return {
    ok: true,
    status: 200,
    campaign_id: camp.id,
    tier,
    plan_name: planName,
    name: planName,
    target_testers: targetTesters,
    service_days: serviceDays,
    buffer_days: bufferDays,
    total_window_days: totalWindowDays,
    entitlement_active: entitlementActive,
    hold_active: holdActive,
    elapsed_days: elapsedDays,
    window_completed: windowCompleted,
    available_device_identities: availableDeviceIdentities,
    effective_account_cap: effectiveAccountCap,
    can_dispatch_qa: canDispatchQa,
    stop_reason: stopReason,
    auto_stop_enabled: true,
    // Internal snapshots for downstream orchestrator & live status consumers
    campaign: camp,
    campaign_entitlement: campEnt,
    service_entitlement: serviceEnt,
    service_window: serviceWindow,
    setup_review: setupReview,
    approved_identities: approvedIdentities,
    active_devices: activeDevices,
    latest_job: latestJob,
  };
}

/**
 * 2. Schedule a strictly plan-compliant hardware QA job with hard plan-cap selection,
 *    hold/expiry guards, active-job deduplication, and customer manual cooldown.
 */
export async function schedulePlanCompliantQaJob(env, actorUser, campaignId, options = {}) {
  if (!actorUser || !actorUser.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  if (actorUser.role !== "admin" && Number(actorUser.email_verified) !== 1) {
    return { ok: false, status: 403, code: "EMAIL_VERIFICATION_REQUIRED", error: "Email verification required." };
  }

  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const nowIso = nowIsoFromMs(nowMs);

  const rules = await resolveCampaignPlanRules(env, campaignId, { nowMs });
  if (!rules.ok) return rules;

  const camp = rules.campaign;
  if (actorUser.role !== "admin" && camp.user_id !== actorUser.id) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "You do not own this campaign." };
  }

  const publicRules = toPublicPlanRules(rules);

  // Enforce all plan rules & hard stops
  if (rules.hold_active) {
    return {
      ok: false,
      status: 409,
      code: "REFUND_OR_DISPUTE_HOLD",
      error: "Testing is paused while a refund or payment dispute hold is active on this plan.",
      plan_rules: publicRules,
    };
  }
  if (!rules.entitlement_active) {
    return {
      ok: false,
      status: 402,
      code: "NO_ACTIVE_ENTITLEMENT",
      error: "An active testing plan entitlement is required before scheduling a device check.",
      plan_rules: publicRules,
    };
  }
  if (String(camp.status || "").toLowerCase() === "archived") {
    return {
      ok: false,
      status: 409,
      code: "CAMPAIGN_ARCHIVED",
      error: "Cannot schedule testing for an archived campaign.",
      plan_rules: publicRules,
    };
  }
  if (String(camp.status || "").toLowerCase() === "paused") {
    return {
      ok: false,
      status: 409,
      code: "CAMPAIGN_PAUSED",
      error: "Campaign testing is currently paused.",
      plan_rules: publicRules,
    };
  }
  if (rules.window_completed) {
    return {
      ok: false,
      status: 409,
      code: "WINDOW_COMPLETED",
      error: `Your ${rules.plan_name} testing window (${rules.total_window_days} days) is complete and auto-stop is active.`,
      plan_rules: publicRules,
    };
  }
  if (rules.active_devices.length === 0) {
    return {
      ok: false,
      status: 503,
      code: "NO_ACTIVE_DEVICE",
      error: "No active owner-approved testing device is currently available.",
      plan_rules: publicRules,
    };
  }

  // Reject if an active job is already queued or running for this campaign
  const activeJob = await env.DB.prepare(
    `SELECT id, status FROM qa_jobs
     WHERE campaign_id = ?
       AND status IN ('queued', 'leased', 'running', 'evidence_validation')
     ORDER BY created_at DESC
     LIMIT 1`
  )
    .bind(camp.id)
    .first();

  if (activeJob) {
    return {
      ok: false,
      status: 409,
      code: "QA_JOB_ALREADY_ACTIVE",
      active_job_id: activeJob.id,
      error: "A device testing job is already queued or running for this app.",
      plan_rules: publicRules,
    };
  }

  // Customer manual trigger cooldown (15 minutes since last completed/terminal job)
  if (options.source === "customer_manual" && actorUser.role !== "admin") {
    const lastCompleted = await env.DB.prepare(
      `SELECT id, status, completed_at, updated_at FROM qa_jobs
       WHERE campaign_id = ?
         AND status IN ('succeeded', 'inconclusive', 'failed')
       ORDER BY COALESCE(completed_at, updated_at) DESC
       LIMIT 1`
    )
      .bind(camp.id)
      .first();

    if (lastCompleted) {
      const doneMs = parseUtcMs(lastCompleted.completed_at || lastCompleted.updated_at);
      if (Number.isFinite(doneMs)) {
        const elapsedSec = (nowMs - doneMs) / 1000;
        if (elapsedSec >= 0 && elapsedSec < MANUAL_QA_COOLDOWN_SEC) {
          const remainingSec = Math.ceil(MANUAL_QA_COOLDOWN_SEC - elapsedSec);
          return {
            ok: false,
            status: 429,
            code: "QA_RUN_COOLDOWN",
            cooldown_remaining_sec: remainingSec,
            retry_after_sec: remainingSec,
            error: `Please wait ${Math.ceil(remainingSec / 60)} minute(s) before starting another manual device check.`,
            plan_rules: publicRules,
          };
        }
      }
    }
  }

  // Ensure an app_releases row exists for this campaign
  let release = await env.DB.prepare(
    `SELECT * FROM app_releases
     WHERE campaign_id = ?
     ORDER BY created_at DESC, version_code DESC
     LIMIT 1`
  )
    .bind(camp.id)
    .first();

  if (!release) {
    const autoRelId = randomId("rel_auto_", 8);
    const vName = typeof camp.version_name === "string" && camp.version_name.trim() ? camp.version_name.trim() : "1.0.0";
    const vCode = Math.max(1, Number.isInteger(Number(camp.version_code)) ? Number(camp.version_code) : 1);
    await env.DB.prepare(
      `INSERT INTO app_releases (
         id, campaign_id, app_package, version_name, version_code, source_origin, created_by, created_at
       ) VALUES (?, ?, ?, ?, ?, 'web_console', ?, ?)
       ON CONFLICT(campaign_id, version_code, version_name) DO NOTHING`
    )
      .bind(autoRelId, camp.id, camp.app_package, vName, vCode, actorUser.id, nowIso)
      .run();

    release = await env.DB.prepare(
      `SELECT * FROM app_releases
       WHERE campaign_id = ?
       ORDER BY created_at DESC, version_code DESC
       LIMIT 1`
    )
      .bind(camp.id)
      .first();
  }

  // Strict plan account quota selection
  let poolRows = [];
  try {
    const poolRes = await env.DB.prepare(
      `SELECT id, opaque_id, display_label, status, login_recipe_mode
       FROM qa_account_pool
       WHERE campaign_id = ?
         AND status IN ('available', 'leased', 'cooldown')
       ORDER BY (last_used_at IS NOT NULL) ASC, last_used_at ASC, successful_runs DESC, opaque_id ASC`
    )
      .bind(camp.id)
      .all();
    poolRows = poolRes?.results || [];
  } catch {
    poolRows = [];
  }

  let lastSucceededFixture = false;
  try {
    const prevSuccess = await env.DB.prepare(
      `SELECT login_recipe_mode FROM qa_jobs
       WHERE campaign_id = ? AND status = 'succeeded'
       ORDER BY COALESCE(completed_at, created_at) DESC
       LIMIT 1`
    )
      .bind(camp.id)
      .first();
    lastSucceededFixture = prevSuccess?.login_recipe_mode === "intent_qa_fixture";
  } catch {
    lastSucceededFixture = false;
  }

  const parsedRequestedLimit = Number(options.limit);
  const requestedCap =
    Number.isInteger(parsedRequestedLimit) && parsedRequestedLimit > 0
      ? Math.min(parsedRequestedLimit, rules.target_testers)
      : rules.target_testers;
  const hardPlanLimit = toSchemaMaxIdentitiesLimit(requestedCap);

  const requestedRecipe =
    typeof options.login_recipe_mode === "string" &&
    V12D_LOGIN_RECIPE_MODES.includes(options.login_recipe_mode.trim())
      ? options.login_recipe_mode.trim()
      : null;

  const pinnedDeviceId =
    typeof options.device_id === "string" && options.device_id.trim()
      ? options.device_id.trim()
      : null;

  let selectionMode = null;
  let selectedIds = [];
  let requestedIdentitiesJson = null;
  let maxIdentitiesLimit = 1;
  let rotationCount = 1;
  let loginRecipeMode = "anonymous_guest_flow";
  let allowAnonymousSmoke = 1;
  let excludedCount = 0;

  if (poolRows.length > 0 && requestedRecipe !== "anonymous_guest_flow") {
    const chosen = poolRows.slice(0, hardPlanLimit);
    selectedIds = chosen.map((r) => r.opaque_id);
    excludedCount = Math.max(0, poolRows.length - selectedIds.length);
    selectionMode = "explicit_list";
    requestedIdentitiesJson = JSON.stringify(selectedIds);
    maxIdentitiesLimit = hardPlanLimit;
    rotationCount = toSchemaRotationCount(selectedIds.length);
    loginRecipeMode =
      requestedRecipe ||
      (chosen[0]?.login_recipe_mode && V12D_LOGIN_RECIPE_MODES.includes(chosen[0].login_recipe_mode)
        ? chosen[0].login_recipe_mode
        : "ui_credential_form");
    allowAnonymousSmoke = 0;
  } else if (
    requestedRecipe === "intent_qa_fixture" ||
    options.use_approved_identities === true ||
    (requestedRecipe === null && lastSucceededFixture)
  ) {
    // Load enabled approved identities for target device (or all active approved devices) ordered deterministically
    let deviceIdentities = [];
    if (pinnedDeviceId) {
      const idRes = await env.DB.prepare(
        `SELECT q.opaque_id
         FROM qa_approved_identities q
         JOIN registered_devices d ON d.device_id = q.device_id
         WHERE q.device_id = ? AND q.status = 'enabled' AND d.status = 'active' AND d.owner_approved = 1
         ORDER BY q.opaque_id ASC`
      )
        .bind(pinnedDeviceId)
        .all();
      deviceIdentities = (idRes?.results || []).map((r) => r.opaque_id);
    } else {
      deviceIdentities = rules.approved_identities.map((r) => r.opaque_id);
    }

    if (deviceIdentities.length > 0) {
      selectedIds = deviceIdentities.slice(0, hardPlanLimit);
      excludedCount = Math.max(0, deviceIdentities.length - selectedIds.length);
      selectionMode = "explicit_list";
      requestedIdentitiesJson = JSON.stringify(selectedIds);
      maxIdentitiesLimit = hardPlanLimit;
      rotationCount = toSchemaRotationCount(selectedIds.length);
      loginRecipeMode = "intent_qa_fixture";
      allowAnonymousSmoke = 0;
    }
  }

  const jobId = randomId("job_", 10);
  const queueLane = options.source === "customer_manual" ? "L0_express" : "L1_standard";
  const priorityScore = options.source === "customer_manual" ? 140 : 100;
  const opType =
    typeof options.operation_type === "string" && options.operation_type.trim()
      ? options.operation_type.trim()
      : options.source === "customer_manual"
        ? "smoke_qa"
        : "daily_patrol";
  const idemKey =
    typeof options.idempotency_key === "string" && options.idempotency_key.trim()
      ? options.idempotency_key.trim().slice(0, 128)
      : `orch:${camp.id}:${release.id}:${nowMs}:${randomId("", 4)}`;
  const counts = emptyIdentityCounts(selectedIds.length, selectedIds.length, excludedCount);

  await env.DB.prepare(
    `INSERT INTO qa_jobs (
       id, campaign_id, release_id, app_package, operation_type, idempotency_key,
       status, assigned_device_id, attempt_no, max_attempts,
       selection_mode, requested_identities_json, max_identities_limit, test_suite_version,
       fencing_token, aggregate_outcome, allow_anonymous_smoke,
       identity_counts_json, excluded_identities_count,
       queue_lane, priority_score, rotation_count, lifecycle_policy,
       apk_r2_key, apk_sha256, login_recipe_mode,
       created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, 'queued', ?, 0, 3, ?, ?, ?, 'v12c.1', 0, NULL, ?, ?, ?, ?, ?, ?, 'patrol_hot_cache', ?, ?, ?, ?, ?)`
  )
    .bind(
      jobId,
      camp.id,
      release.id,
      camp.app_package,
      opType,
      idemKey,
      pinnedDeviceId,
      selectionMode,
      requestedIdentitiesJson,
      maxIdentitiesLimit,
      allowAnonymousSmoke,
      JSON.stringify(counts),
      excludedCount,
      queueLane,
      priorityScore,
      rotationCount,
      release.apk_r2_key || null,
      release.apk_sha256 || null,
      loginRecipeMode,
      nowIso,
      nowIso
    )
    .run();

  const createdRow = await env.DB.prepare("SELECT * FROM qa_jobs WHERE id = ? LIMIT 1").bind(jobId).first();

  await writeRedactedAuditLog(env, {
    userId: actorUser.id,
    actorType: actorUser.role === "admin" ? "admin" : "user",
    eventType: "orchestrator.qa_job_scheduled",
    targetId: jobId,
    ipAddress: options.clientIp || "0.0.0.0",
    requestId: options.requestId || null,
    outcome: "success",
    metadata: {
      campaign_id: camp.id,
      release_id: release.id,
      source: options.source || "orchestrator",
      plan_tier: rules.tier,
      target_testers: rules.target_testers,
      max_identities_limit: maxIdentitiesLimit,
      selected_accounts_count: selectedIds.length,
      login_recipe_mode: loginRecipeMode,
      allow_anonymous_smoke: allowAnonymousSmoke === 1,
      queue_lane: queueLane,
    },
  });

  return {
    ok: true,
    status: 201,
    job: formatV12cJobSummary(createdRow),
    plan_rules: publicRules,
    selected_accounts_count: selectedIds.length > 0 ? selectedIds.length : 1,
    selected_identities: selectedIds,
  };
}

/**
 * 3. Watchdog auto-stop sweep: cancels queued QA jobs whose campaign has reached
 *    its plan window completion, is paused/archived, has a refund/dispute hold, or
 *    lacks an active entitlement.
 */
export async function enforcePlanAutoStopSweep(env, options = {}) {
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const nowIso =
    typeof options.nowIso === "string" && options.nowIso.trim()
      ? options.nowIso.trim()
      : nowIsoFromMs(nowMs);

  let queuedJobs = [];
  try {
    const res = await env.DB.prepare(
      `SELECT id, campaign_id
       FROM qa_jobs
       WHERE status = 'queued'
       ORDER BY created_at ASC`
    ).all();
    queuedJobs = res?.results || [];
  } catch {
    return { ok: true, auto_stopped_jobs: 0, stopped_job_ids: [], checked_at: nowIso };
  }

  const rulesCache = new Map();
  let autoStoppedCount = 0;
  const stoppedJobIds = [];

  for (const job of queuedJobs) {
    let rules = rulesCache.get(job.campaign_id);
    if (!rules) {
      rules = await resolveCampaignPlanRules(env, job.campaign_id, { nowMs });
      rulesCache.set(job.campaign_id, rules);
    }

    let stopDetail = null;
    if (!rules.ok) {
      stopDetail = "Campaign not found; queued QA job auto-stopped.";
    } else if (rules.hold_active) {
      stopDetail = "Auto-stopped: active refund or payment dispute hold on testing plan.";
    } else if (!rules.entitlement_active) {
      stopDetail = "Auto-stopped: campaign has no active testing plan entitlement.";
    } else if (String(rules.campaign.status || "").toLowerCase() === "archived") {
      stopDetail = "Auto-stopped: campaign is archived.";
    } else if (String(rules.campaign.status || "").toLowerCase() === "paused") {
      stopDetail = "Auto-stopped: campaign is paused.";
    } else if (rules.window_completed) {
      stopDetail = `Auto-stopped: ${rules.plan_name} plan window (${rules.total_window_days} days) completed.`;
    }

    if (!stopDetail) continue;

    const upd = await env.DB.prepare(
      `UPDATE qa_jobs
       SET status = 'canceled',
           aggregate_outcome = 'cancelled',
           fencing_token = COALESCE(fencing_token, 0) + 1,
           active_lease_hash = NULL,
           leased_until = NULL,
           last_error_code = 'PLAN_QUOTA_AUTO_STOPPED',
           last_error_message = ?,
           updated_at = ?,
           completed_at = COALESCE(completed_at, ?)
       WHERE id = ? AND status = 'queued'`
    )
      .bind(redactV12cText(stopDetail, 240), nowIso, nowIso, job.id)
      .run();

    if (Number(upd?.meta?.changes ?? upd?.changes ?? 0) === 1) {
      autoStoppedCount += 1;
      stoppedJobIds.push(job.id);
      try {
        await releaseAccountLeasesForJob(env, job.id, "plan_quota_auto_stopped", { nowIso });
      } catch {
        // non-fatal on pre-0007 schemas
      }
      await writeRedactedAuditLog(env, {
        userId: rules?.campaign?.user_id || null,
        actorType: "system",
        eventType: "orchestrator.qa_job_auto_stopped",
        targetId: job.id,
        ipAddress: "0.0.0.0",
        outcome: "canceled",
        metadata: {
          campaign_id: job.campaign_id,
          stop_reason: rules?.stop_reason || "INELIGIBLE",
          detail: stopDetail,
        },
      });
    }
  }

  return {
    ok: true,
    auto_stopped_jobs: autoStoppedCount,
    stopped_job_ids: stoppedJobIds,
    checked_at: nowIso,
  };
}

/**
 * 4. Real-time customer live telemetry aggregator (`GET /api/app/campaigns/:id/live-status`).
 *    Returns plan rules, 5-step setup checklist, pipeline stage, expanded `#1..#N` live account
 *    slot grid, device health summary, human testing progress, screenshots, and manual-run gate.
 */
export async function getCampaignLiveStatusV14(env, user, campaignId, options = {}) {
  if (!user || !user.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  if (user.role !== "admin" && Number(user.email_verified) !== 1) {
    return { ok: false, status: 403, code: "EMAIL_VERIFICATION_REQUIRED", error: "Email verification required." };
  }

  const cleanId = typeof campaignId === "string" ? campaignId.trim() : "";
  if (!cleanId) {
    return { ok: false, status: 400, code: "CAMPAIGN_ID_REQUIRED", error: "campaign_id is required." };
  }

  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const asOfIso = nowIsoFromMs(nowMs);

  const rules = await resolveCampaignPlanRules(env, cleanId, { nowMs });
  if (!rules.ok) return rules;

  const camp = rules.campaign;
  if (user.role !== "admin" && camp.user_id !== user.id) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      error: "Access denied: this campaign belongs to a different account.",
    };
  }

  const [
    jobsRes,
    runsRes,
    screenshotsRes,
    screenshotCountRes,
    assignedRes,
    optedInRes,
    casesRes,
    defaultGroupRes,
    lastCompletedJobRes,
  ] = await runSelectBatchSafe(env, [
    env.DB.prepare(
      `SELECT * FROM qa_jobs
       WHERE campaign_id = ?
       ORDER BY
         CASE WHEN status IN ('running', 'leased', 'evidence_validation', 'queued') THEN 0 ELSE 1 END ASC,
         created_at DESC
       LIMIT 2`
    ).bind(camp.id),
    env.DB.prepare(
      `SELECT id, job_id, outcome, evidence_status,
              ram_pss_mb, ram_status, crash_count, crash_status, anr_count, anr_status,
              started_at, completed_at
       FROM qa_runs
       WHERE campaign_id = ?
       ORDER BY COALESCE(completed_at, started_at) DESC
       LIMIT 50`
    ).bind(camp.id),
    env.DB.prepare(
      `SELECT a.id, a.run_id, a.case_id, a.opaque_id, a.byte_size, a.created_at
       FROM qa_artifacts a
       JOIN qa_runs r ON r.id = a.run_id
       WHERE r.campaign_id = ?
         AND a.kind = 'screenshot'
         AND a.artifact_status = 'present'
       ORDER BY a.created_at DESC
       LIMIT 6`
    ).bind(camp.id),
    env.DB.prepare(
      `SELECT COUNT(*) AS cnt
       FROM qa_artifacts a
       JOIN qa_runs r ON r.id = a.run_id
       WHERE r.campaign_id = ?
         AND a.kind = 'screenshot'
         AND a.artifact_status = 'present'`
    ).bind(camp.id),
    env.DB.prepare(
      `SELECT COUNT(DISTINCT tester_id) AS assigned_count
       FROM tester_assignments
       WHERE campaign_id = ?
         AND ended_at IS NULL
         AND state IN ('invited', 'accepted', 'opt_in_reported', 'active_observed', 'review_required')`
    ).bind(camp.id),
    env.DB.prepare(
      `SELECT COUNT(DISTINCT tester_id) AS opted_in_count
       FROM tester_optin_events
       WHERE campaign_id = ?
         AND event_type = 'opt_in'
         AND provenance != 'legacy_unverified'
         AND verification_state NOT IN ('legacy_unverified', 'invalidated')`
    ).bind(camp.id),
    env.DB.prepare(
      `SELECT c.id, c.job_id, c.case_id, c.outcome, c.duration_ms, c.metrics_json, c.created_at
       FROM qa_case_results c
       JOIN qa_jobs j ON j.id = c.job_id
       WHERE j.campaign_id = ?
       ORDER BY c.created_at DESC
       LIMIT 100`
    ).bind(camp.id),
    env.DB.prepare(
      `SELECT value FROM system_settings WHERE key = 'default_google_group' LIMIT 1`
    ),
    env.DB.prepare(
      `SELECT id, status, completed_at, updated_at
       FROM qa_jobs
       WHERE campaign_id = ? AND status IN ('succeeded', 'inconclusive', 'failed')
       ORDER BY COALESCE(completed_at, updated_at) DESC
       LIMIT 1`
    ).bind(camp.id),
  ]);

  const recentJobs = jobsRes?.results || [];
  const activeOrLatestJob = recentJobs[0] || null;
  const runs = runsRes?.results || [];
  const screenshots = screenshotsRes?.results || [];
  const totalScreenshots = Number(screenshotCountRes?.results?.[0]?.cnt || screenshots.length);
  const assignedCount = Number(assignedRes?.results?.[0]?.assigned_count || 0);
  const optedInCount = Number(optedInRes?.results?.[0]?.opted_in_count || 0);
  const caseResults = casesRes?.results || [];
  const defaultGoogleGroup =
    String(defaultGroupRes?.results?.[0]?.value || "").trim() || "gootester-community@googlegroups.com";
  const lastCompletedJob = lastCompletedJobRes?.results?.[0] || null;

  // Fetch per-identity checkpoints for the active/latest job
  let attemptIdentities = [];
  if (activeOrLatestJob) {
    try {
      const idRes = await env.DB.prepare(
        `SELECT id, job_id, attempt_no, opaque_id, sequence_no, lifecycle_state,
                session_verified, anonymous_smoke, block_or_fail_reason,
                started_at, completed_at, checkpoint_at
         FROM qa_attempt_identities
         WHERE job_id = ?
         ORDER BY sequence_no ASC, id ASC`
      )
        .bind(activeOrLatestJob.id)
        .all();
      attemptIdentities = idRes?.results || [];
    } catch {
      attemptIdentities = [];
    }
  }

  const publicRules = toPublicPlanRules(rules);

  // Build 5-step setup_checklist
  const groupDone =
    Number(camp.group_confirmed) === 1 || Number(rules.setup_review?.group_saved_attested) === 1;
  const optinDone = Boolean(typeof camp.play_optin_url === "string" && camp.play_optin_url.trim());
  const reviewAccepted =
    camp.setup_state === "ready_for_recruitment" ||
    rules.setup_review?.admin_review_state === "accepted";
  const reviewChanges =
    camp.setup_state === "review_required" ||
    rules.setup_review?.admin_review_state === "changes_requested";
  const serviceWindowActive = Boolean(
    rules.service_window?.status === "active" && rules.service_window?.started_at && !reviewChanges
  );
  const testingReadyOrActive = reviewAccepted || serviceWindowActive;
  const reviewPending = camp.setup_state === "attested" || (groupDone && optinDone);
  const googleGroupLabel =
    (typeof camp.google_group === "string" && camp.google_group.trim()) || defaultGoogleGroup;

  const setupSteps = [
    {
      key: "plan",
      label: "Testing plan active",
      status: rules.hold_active ? "blocked" : rules.entitlement_active ? "done" : "pending",
      detail: rules.hold_active
        ? "Plan paused due to refund or dispute hold"
        : rules.entitlement_active
          ? `${rules.plan_name} · ${rules.target_testers} testers · ${rules.service_days} days`
          : "Activate a testing plan to begin",
    },
    {
      key: "app",
      label: "Android app connected",
      status: camp.app_package && camp.app_name ? "done" : "pending",
      detail: camp.app_package || "Connect your Android app package",
    },
    {
      key: "group",
      label: "Tester Google Group added",
      status: groupDone ? "done" : "pending",
      detail: googleGroupLabel,
    },
    {
      key: "optin",
      label: "Play closed testing link saved",
      status: optinDone ? "done" : "pending",
      detail: optinDone ? camp.play_optin_url.trim() : canonicalPlayOptInUrl(camp.app_package),
    },
    {
      key: "review",
      label: "Setup verified & testing active",
      status: testingReadyOrActive
        ? "done"
        : reviewChanges
          ? "blocked"
          : reviewPending
            ? "active"
            : "pending",
      detail: testingReadyOrActive
        ? rules.service_window?.started_at
          ? `Testing active · Day ${Math.max(1, Math.ceil(Number(rules.elapsed_days || 0)))} of ${rules.service_days}`
          : "Setup verified — testing active"
        : reviewChanges
          ? rules.setup_review?.admin_review_note || "Action needed on Play Console setup"
          : reviewPending
            ? "Setup submitted — verifying closed testing access"
            : "Complete the setup steps above to begin",
    },
  ];
  const setupCompletedCount = setupSteps.filter((s) => s.status === "done").length;
  const setupChecklist = {
    all_complete: setupCompletedCount === setupSteps.length,
    completed_count: setupCompletedCount,
    total_count: setupSteps.length,
    steps: setupSteps,
  };

  // Build live_job with full expanded #1..#target_accounts slot grid
  let liveJob = null;
  if (activeOrLatestJob) {
    const requestedIds = parseJsonSafe(activeOrLatestJob.requested_identities_json, []);
    const storedCounts = parseJsonSafe(activeOrLatestJob.identity_counts_json, null);

    // Deduplicate attempt identities by opaque_id (preserving verified completion across attempts)
    const effectiveByOpaque = new Map();
    for (const row of attemptIdentities) {
      const prev = effectiveByOpaque.get(row.opaque_id);
      if (!prev) {
        effectiveByOpaque.set(row.opaque_id, row);
      } else if (prev.lifecycle_state === "completed" && Number(prev.session_verified) === 1) {
        continue;
      } else if (Number(row.attempt_no) >= Number(prev.attempt_no)) {
        effectiveByOpaque.set(row.opaque_id, row);
      }
    }

    const isAnonSmokeJob =
      Number(activeOrLatestJob.allow_anonymous_smoke) === 1 && requestedIds.length === 0;
    const planLimit =
      Number(activeOrLatestJob.max_identities_limit) > 0
        ? Math.min(Number(activeOrLatestJob.max_identities_limit), rules.target_testers)
        : rules.effective_account_cap;

    let targetAccounts;
    if (requestedIds.length > 0) {
      targetAccounts = requestedIds.length;
    } else if (effectiveByOpaque.size > 0) {
      targetAccounts = effectiveByOpaque.size;
    } else if (isAnonSmokeJob) {
      targetAccounts = 1;
    } else {
      targetAccounts = Math.max(1, Math.min(planLimit, rules.effective_account_cap));
    }

    // Build deterministic ordered list of slot opaque IDs of exact length targetAccounts
    const slotIds = [];
    const usedSlotIds = new Set();
    for (const id of requestedIds) {
      if (slotIds.length >= targetAccounts) break;
      if (!usedSlotIds.has(id)) {
        usedSlotIds.add(id);
        slotIds.push(id);
      }
    }
    for (const row of effectiveByOpaque.values()) {
      if (slotIds.length >= targetAccounts) break;
      if (!usedSlotIds.has(row.opaque_id)) {
        usedSlotIds.add(row.opaque_id);
        slotIds.push(row.opaque_id);
      }
    }
    let padIdx = 1;
    while (slotIds.length < targetAccounts) {
      const candidate =
        isAnonSmokeJob && targetAccounts === 1
          ? "qa_smoke_01"
          : `qa_acct_${String(padIdx).padStart(2, "0")}`;
      padIdx += 1;
      if (!usedSlotIds.has(candidate)) {
        usedSlotIds.add(candidate);
        slotIds.push(candidate);
      }
    }

    const jobIsRunning =
      activeOrLatestJob.status === "running" || activeOrLatestJob.status === "leased";
    const hasExplicitRunning = [...effectiveByOpaque.values()].some((r) =>
      ["running", "verified", "awaiting_identity"].includes(r.lifecycle_state)
    );
    let assignedNextRunning = hasExplicitRunning;

    const accounts = slotIds.map((opaqueId, idx) => {
      const slot = idx + 1;
      const rec = effectiveByOpaque.get(opaqueId) || null;
      let slotStatus = "queued";

      if (rec) {
        const st = rec.lifecycle_state;
        if (st === "completed") {
          slotStatus = "completed";
        } else if (st === "running" || st === "verified" || st === "awaiting_identity") {
          slotStatus = "running";
        } else if (st === "failed") {
          slotStatus = "failed";
        } else if (st === "blocked") {
          slotStatus = "blocked";
        } else if (st === "cancelled" || st === "skipped") {
          slotStatus = st;
        } else if (st === "planned") {
          if (jobIsRunning && !assignedNextRunning) {
            assignedNextRunning = true;
            slotStatus = "running";
          } else {
            slotStatus = "queued";
          }
        }
      } else if (jobIsRunning && !assignedNextRunning) {
        assignedNextRunning = true;
        slotStatus = "running";
      } else if (activeOrLatestJob.status === "canceled") {
        slotStatus = "cancelled";
      } else {
        slotStatus = "queued";
      }

      let durationMs = null;
      if (rec?.started_at && rec?.completed_at) {
        const sMs = parseUtcMs(rec.started_at);
        const cMs = parseUtcMs(rec.completed_at);
        if (Number.isFinite(sMs) && Number.isFinite(cMs) && cMs >= sMs) {
          durationMs = Math.round(cMs - sMs);
        }
      }

      return {
        slot,
        opaque_id: opaqueId,
        label: `Account #${slot}`,
        status: slotStatus,
        verified: Boolean(rec && Number(rec.session_verified) === 1),
        anonymous_smoke: Boolean(rec && Number(rec.anonymous_smoke) === 1),
        started_at: rec?.started_at || null,
        completed_at: rec?.completed_at || null,
        duration_ms: durationMs,
      };
    });

    const completedFromSlots = accounts.filter((a) => a.status === "completed").length;
    const verifiedFromSlots = accounts.filter((a) => a.verified).length;
    const failedFromSlots = accounts.filter((a) => a.status === "failed").length;
    const blockedFromSlots = accounts.filter((a) => a.status === "blocked").length;
    const anonFromSlots = accounts.filter((a) => a.anonymous_smoke).length;

    const completedAccounts =
      effectiveByOpaque.size > 0
        ? completedFromSlots
        : Number(storedCounts?.completed || 0);
    const verifiedAccounts =
      effectiveByOpaque.size > 0
        ? verifiedFromSlots
        : Number(storedCounts?.verified || 0);
    const failedAccounts =
      effectiveByOpaque.size > 0
        ? failedFromSlots
        : Number(storedCounts?.failed || 0);
    const blockedAccounts =
      effectiveByOpaque.size > 0
        ? blockedFromSlots
        : Number(storedCounts?.blocked || 0);
    const anonymousSmokeCount =
      effectiveByOpaque.size > 0
        ? anonFromSlots
        : Number(storedCounts?.anonymous_smoke || 0);

    const progressPct =
      targetAccounts > 0
        ? Math.min(100, Math.round((completedAccounts / targetAccounts) * 100))
        : 0;

    const stoppedByPlanLimit = Boolean(
      activeOrLatestJob.status === "succeeded" &&
        completedAccounts >= targetAccounts &&
        targetAccounts === publicRules.effective_account_cap
    );

    liveJob = {
      id: activeOrLatestJob.id,
      status: activeOrLatestJob.status,
      aggregate_outcome: activeOrLatestJob.aggregate_outcome || null,
      operation_type: activeOrLatestJob.operation_type || "smoke_qa",
      login_recipe_mode: activeOrLatestJob.login_recipe_mode || "intent_qa_fixture",
      target_accounts: targetAccounts,
      plan_limit: planLimit,
      completed_accounts: completedAccounts,
      verified_accounts: verifiedAccounts,
      failed_accounts: failedAccounts,
      blocked_accounts: blockedAccounts,
      anonymous_smoke: anonymousSmokeCount,
      progress_pct: progressPct,
      stopped_by_plan_limit: stoppedByPlanLimit,
      started_at:
        activeOrLatestJob.lease_started_at ||
        attemptIdentities[0]?.started_at ||
        activeOrLatestJob.created_at,
      updated_at: activeOrLatestJob.updated_at,
      completed_at: activeOrLatestJob.completed_at || null,
      accounts,
    };
  }

  // Health summary from real observed runs, case results, and active device heartbeat
  let runCrashes = 0;
  let runAnrs = 0;
  let latestMemoryMb = null;
  for (const r of runs) {
    if (r.crash_status === "measured" && r.crash_count !== null && Number.isFinite(Number(r.crash_count))) {
      runCrashes += Number(r.crash_count);
    }
    if (r.anr_status === "measured" && r.anr_count !== null && Number.isFinite(Number(r.anr_count))) {
      runAnrs += Number(r.anr_count);
    }
    if (
      latestMemoryMb === null &&
      r.ram_status === "measured" &&
      r.ram_pss_mb !== null &&
      Number.isFinite(Number(r.ram_pss_mb))
    ) {
      latestMemoryMb = Math.round(Number(r.ram_pss_mb) * 100) / 100;
    }
  }

  let caseCrashes = 0;
  let caseAnrs = 0;
  let latestColdStartMs = null;
  for (const c of caseResults) {
    if (c.outcome === "app_crash") caseCrashes += 1;
    if (c.outcome === "anr") caseAnrs += 1;
    const metrics = parseJsonSafe(c.metrics_json, null);
    if (
      latestColdStartMs === null &&
      metrics &&
      metrics.cold_start_ms !== null &&
      metrics.cold_start_ms !== undefined &&
      Number.isFinite(Number(metrics.cold_start_ms))
    ) {
      latestColdStartMs = Math.round(Number(metrics.cold_start_ms));
    }
    if (
      latestMemoryMb === null &&
      metrics &&
      metrics.ram_pss_mb !== null &&
      metrics.ram_pss_mb !== undefined &&
      Number.isFinite(Number(metrics.ram_pss_mb))
    ) {
      latestMemoryMb = Math.round(Number(metrics.ram_pss_mb) * 100) / 100;
    }
  }

  const DISCONNECTED_ADB_STATES = new Set([
    "disconnected",
    "offline",
    "device_not_found",
    "unauthorized",
    "adb_missing",
    "adb_timeout",
    "ready_locked",
  ]);
  const readyDevices = (rules.active_devices || []).filter((d) => {
    const dHb = d?.last_heartbeat_at ? parseUtcMs(d.last_heartbeat_at) : NaN;
    if (!Number.isFinite(dHb) || nowMs - dHb > DEVICE_ONLINE_HEARTBEAT_WINDOW_MS) return false;
    const caps = parseJsonSafe(d?.capabilities_json, null);
    if (!caps || typeof caps !== "object") return true;
    if (caps.keyguard_locked === true) return false;
    const adbState = String(caps.adb_state || caps.connection_state || "").trim().toLowerCase();
    return !adbState || !DISCONNECTED_ADB_STATES.has(adbState);
  });
  const primaryDevice = readyDevices[0] || rules.active_devices[0] || null;
  const primaryCaps = parseJsonSafe(primaryDevice?.capabilities_json, null);
  const deviceLastHeartbeatAt = primaryDevice?.last_heartbeat_at || null;
  const deviceOnline = readyDevices.length > 0;
  const deviceAdbState = primaryCaps?.adb_state || primaryCaps?.connection_state || (deviceOnline ? "ready" : "unknown");
  const deviceClass = primaryCaps?.device_class || "physical_handset";
  const deviceKeyguardLocked = Boolean(primaryCaps?.keyguard_locked === true || deviceAdbState === "ready_locked");

  const healthSummary = {
    total_runs: runs.length,
    total_screenshots: totalScreenshots,
    crashes_detected: Math.max(runCrashes, caseCrashes),
    anrs_detected: Math.max(runAnrs, caseAnrs),
    latest_cold_start_ms: latestColdStartMs,
    latest_memory_mb: latestMemoryMb,
    device_online: deviceOnline,
    device_adb_state: deviceAdbState,
    device_class: deviceClass,
    device_keyguard_locked: deviceKeyguardLocked,
    active_workers_count: readyDevices.length,
    device_last_heartbeat_at: deviceLastHeartbeatAt,
  };

  const humanTesting = {
    assigned_count: assignedCount,
    opted_in_count: optedInCount,
    target_testers: rules.target_testers,
    elapsed_days: rules.elapsed_days,
    target_days: rules.service_days,
    buffer_days: rules.buffer_days,
    clock_started: Boolean(rules.service_window?.started_at),
  };

  const latestScreenshots = screenshots.map((a) => ({
    id: a.id,
    case_id: a.case_id || null,
    opaque_id: a.opaque_id || null,
    created_at: a.created_at,
    byte_size: Number(a.byte_size || 0),
    raw_url: `/api/app/artifacts/${encodeURIComponent(a.id)}/raw`,
  }));

  // Compute manual_run eligibility + cooldown
  let manualRun = { allowed: true, reason: null, cooldown_remaining_sec: 0 };
  if (rules.hold_active) {
    manualRun = { allowed: false, reason: "REFUND_OR_DISPUTE_HOLD", cooldown_remaining_sec: 0 };
  } else if (!rules.entitlement_active) {
    manualRun = { allowed: false, reason: "NO_ACTIVE_ENTITLEMENT", cooldown_remaining_sec: 0 };
  } else if (String(camp.status || "").toLowerCase() === "paused") {
    manualRun = { allowed: false, reason: "CAMPAIGN_PAUSED", cooldown_remaining_sec: 0 };
  } else if (String(camp.status || "").toLowerCase() === "archived") {
    manualRun = { allowed: false, reason: "CAMPAIGN_ARCHIVED", cooldown_remaining_sec: 0 };
  } else if (rules.window_completed) {
    manualRun = { allowed: false, reason: "WINDOW_COMPLETED", cooldown_remaining_sec: 0 };
  } else if (rules.active_devices.length === 0) {
    manualRun = { allowed: false, reason: "NO_ACTIVE_DEVICE", cooldown_remaining_sec: 0 };
  } else if (activeOrLatestJob && ACTIVE_QA_JOB_STATUSES.has(activeOrLatestJob.status)) {
    manualRun = { allowed: false, reason: "QA_JOB_ALREADY_ACTIVE", cooldown_remaining_sec: 0 };
  } else if (user.role !== "admin" && lastCompletedJob) {
    const doneMs = parseUtcMs(lastCompletedJob.completed_at || lastCompletedJob.updated_at);
    if (Number.isFinite(doneMs)) {
      const elapsedSec = (nowMs - doneMs) / 1000;
      if (elapsedSec >= 0 && elapsedSec < MANUAL_QA_COOLDOWN_SEC) {
        manualRun = {
          allowed: false,
          reason: "QA_RUN_COOLDOWN",
          cooldown_remaining_sec: Math.ceil(MANUAL_QA_COOLDOWN_SEC - elapsedSec),
        };
      }
    }
  }

  // Derive pipeline_stage
  let pipelineStage;
  const campStatus = String(camp.status || "").toLowerCase();
  if (rules.hold_active || campStatus === "paused" || campStatus === "archived") {
    pipelineStage = "paused_or_hold";
  } else if (rules.window_completed) {
    pipelineStage = "ready_for_production";
  } else if (
    activeOrLatestJob &&
    ["leased", "running", "evidence_validation"].includes(activeOrLatestJob.status)
  ) {
    pipelineStage = "testing_live";
  } else if (activeOrLatestJob && activeOrLatestJob.status === "queued") {
    pipelineStage = "queued_for_device";
  } else if (!rules.entitlement_active || !groupDone || !optinDone) {
    pipelineStage = "setup_required";
  } else if (!testingReadyOrActive) {
    pipelineStage = "reviewing_setup";
  } else {
    pipelineStage = "daily_monitoring";
  }

  let dailyRollups = [];
  try {
    const rollRes = await env.DB.prepare(
      `SELECT id, patrol_date, day_number, latest_job_id, latest_run_id, device_id,
              session_mode, outcome, accounts_planned, accounts_passed, accounts_failed, accounts_blocked,
              screenshots_count, logcats_count, ram_pss_mb, jank_pct, crash_count, anr_count,
              summary_note, digest_email_sent_at, updated_at
       FROM campaign_qa_daily_rollups
       WHERE campaign_id = ?
       ORDER BY patrol_date DESC
       LIMIT 35`
    )
      .bind(camp.id)
      .all();
    dailyRollups = rollRes.results || [];
  } catch {
    dailyRollups = [];
  }

  const isJobActive = Boolean(activeOrLatestJob && ACTIVE_QA_JOB_STATUSES.has(activeOrLatestJob.status));
  const recommendedPollMs = isJobActive ? 3000 : 30000;

  return {
    ok: true,
    status: 200,
    campaign_id: camp.id,
    app_name: camp.app_name,
    app_package: camp.app_package,
    as_of: asOfIso,
    pipeline_stage: pipelineStage,
    plan_rules: publicRules,
    setup_checklist: setupChecklist,
    live_job: liveJob,
    health_summary: healthSummary,
    human_testing: humanTesting,
    latest_screenshots: latestScreenshots,
    daily_rollups: dailyRollups,
    manual_run: manualRun,
    recommended_poll_ms: recommendedPollMs,
  };
}

/**
 * 5. Non-fatal post-setup-acceptance auto-orchestrator.
 *    - Auto-assigns up to exact `rules.target_testers` eligible consented testers (never over-assigning!)
 *    - Ensures Attempt #1 `service_windows` row exists with exact plan `service_days` + `buffer_days`
 *      (and starts Day-1 cleanly when testers were assigned)
 *    - Schedules Day-1 plan-compliant QA job when an active device + release exist and no active job is queued.
 */
export async function autoOrchestrateOnSetupAccepted(env, campaignId, actorUser, ctx = {}) {
  const nowMs = Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
  const ts = nowIsoFromMs(nowMs);

  const rules = await resolveCampaignPlanRules(env, campaignId, { nowMs });
  if (!rules.ok) {
    return { ok: false, skipped: true, reason: rules.code };
  }

  const summary = {
    ok: true,
    campaign_id: rules.campaign.id,
    plan_tier: rules.tier,
    target_testers: rules.target_testers,
    assigned_testers_count: 0,
    service_window_id: rules.service_window?.id || null,
    service_window_status: rules.service_window?.status || null,
    qa_job_id: null,
    qa_job_skipped_reason: null,
  };

  if (!rules.entitlement_active || rules.hold_active) {
    return {
      ...summary,
      skipped: true,
      reason: rules.stop_reason || "NO_ACTIVE_ENTITLEMENT",
    };
  }

  const camp = rules.campaign;

  // Step A: Auto-assign up to exact rules.target_testers eligible consented testers when 0 are assigned
  let totalAssignedForAttempt = 0;
  try {
    const countRow = await env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM tester_assignments WHERE campaign_id = ? AND attempt_no = 1`
    )
      .bind(camp.id)
      .first();
    totalAssignedForAttempt = Number(countRow?.cnt || 0);

    if (totalAssignedForAttempt === 0) {
      const allowedProvs = isSyntheticRosterAllowed(env)
        ? ["operator_verified", "tester_self_enrolled", "synthetic_local_test"]
        : ["operator_verified", "tester_self_enrolled"];
      const placeholders = allowedProvs.map(() => "?").join(", ");

      let appCountries = normalizeIsoCountryArray(camp.target_countries_json);
      if (appCountries.length === 0 && camp.application_id) {
        const appRow = await env.DB.prepare(
          "SELECT allowed_countries_json FROM applications WHERE id = ? LIMIT 1"
        )
          .bind(camp.application_id)
          .first()
          .catch(() => null);
        appCountries = normalizeIsoCountryArray(appRow?.allowed_countries_json);
      }

      const poolRes = await env.DB.prepare(
        `SELECT t.id, t.pseudonym_alias, t.regions_json, t.capacity_limit,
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
           AND t.provenance IN (${placeholders})
         ORDER BY active_assignments ASC, t.created_at ASC, t.id ASC`
      )
        .bind(...allowedProvs)
        .all();

      const compatibleCandidates = [];
      for (const t of poolRes?.results || []) {
        if (Number(t.active_assignments) >= Number(t.capacity_limit || 3)) continue;
        const regions = normalizeIsoCountryArray(t.regions_json);
        const match = matchTesterRegion(regions, appCountries);
        if (!match.compatible) continue;
        compatibleCandidates.push({
          tester: t,
          exact: match.exact,
          matched_region: match.matched_region,
        });
      }

      // Prioritize exact target-country matches first, then strictly slice to rules.target_testers
      compatibleCandidates.sort((a, b) => Number(b.exact) - Number(a.exact));
      const selected = compatibleCandidates.slice(0, rules.target_testers);

      if (selected.length > 0) {
        let inserted = 0;
        for (const item of selected) {
          const ins = await env.DB.prepare(
            `INSERT INTO tester_assignments (
               id, campaign_id, service_window_id, attempt_no, tester_id, pseudonym_alias,
               matched_region, state, assigned_by, assigned_at, updated_at
             ) VALUES (?, ?, NULL, 1, ?, ?, ?, 'invited', ?, ?, ?)
             ON CONFLICT(campaign_id, attempt_no, tester_id) DO NOTHING`
          )
            .bind(
              randomId("asg_", 10),
              camp.id,
              item.tester.id,
              item.tester.pseudonym_alias,
              item.matched_region,
              actorUser?.id || "system",
              ts,
              ts
            )
            .run();
          if (Number(ins?.meta?.changes ?? ins?.changes ?? 0) === 1) {
            inserted += 1;
          }
        }
        summary.assigned_testers_count = inserted;
        totalAssignedForAttempt = inserted;

        if (inserted > 0) {
          await env.DB.prepare(
            `UPDATE campaigns SET testers_assigned = ?, updated_at = ? WHERE id = ?`
          )
            .bind(totalAssignedForAttempt, ts, camp.id)
            .run();
        }
      }
    }
  } catch {
    // Non-fatal if testers table unavailable in minimal fixture
  }

  // Step B: Ensure service_windows row exists for Attempt #1
  try {
    let existingWin = await env.DB.prepare(
      `SELECT * FROM service_windows WHERE campaign_id = ? AND attempt_no = 1 LIMIT 1`
    )
      .bind(camp.id)
      .first();

    const termsVersion =
      rules.service_entitlement?.terms_version ||
      rules.campaign_entitlement?.terms_version ||
      camp.terms_version ||
      TERMS_VERSION;
    const serviceEndAt = nowIsoFromMs(nowMs + rules.service_days * MS_PER_DAY);
    const bufferEndAt = nowIsoFromMs(nowMs + rules.total_window_days * MS_PER_DAY);

    if (!existingWin) {
      const winId = randomId("sw_", 10);
      if (totalAssignedForAttempt > 0) {
        await env.DB.prepare(
          `INSERT INTO service_windows (
             id, campaign_id, attempt_no, plan_tier, service_days, buffer_days,
             terms_version, status, setup_ready_at, recruitment_started_at, started_at,
             service_end_at, buffer_end_at, extensions_json, started_by, created_at, updated_at
           ) VALUES (?, ?, 1, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, '[]', ?, ?, ?)`
        )
          .bind(
            winId,
            camp.id,
            rules.tier,
            rules.service_days,
            rules.buffer_days,
            termsVersion,
            ts,
            ts,
            ts,
            serviceEndAt,
            bufferEndAt,
            actorUser?.id || "system",
            ts,
            ts
          )
          .run();

        await env.DB.prepare(
          `UPDATE tester_assignments
           SET service_window_id = ?
           WHERE campaign_id = ? AND attempt_no = 1 AND service_window_id IS NULL`
        )
          .bind(winId, camp.id)
          .run();

        await env.DB.prepare(
          `UPDATE campaigns
           SET delivery_state = 'ongoing',
               status = 'active',
               current_day = MAX(1, COALESCE(current_day, 0)),
               updated_at = ?
           WHERE id = ?`
        )
          .bind(ts, camp.id)
          .run();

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
          // Graceful on pre-0010 DBs
        }

        summary.service_window_id = winId;
        summary.service_window_status = "active";
      } else {
        await env.DB.prepare(
          `INSERT INTO service_windows (
             id, campaign_id, attempt_no, plan_tier, service_days, buffer_days,
             terms_version, status, setup_ready_at, extensions_json, created_at, updated_at
           ) VALUES (?, ?, 1, ?, ?, ?, ?, 'pending_start', ?, '[]', ?, ?)`
        )
          .bind(winId, camp.id, rules.tier, rules.service_days, rules.buffer_days, termsVersion, ts, ts, ts)
          .run();
        summary.service_window_id = winId;
        summary.service_window_status = "pending_start";
      }
    } else {
      summary.service_window_id = existingWin.id;
      summary.service_window_status = existingWin.status;
    }
  } catch {
    // Non-fatal
  }

  // Step C: Schedule Day-1 plan-compliant QA job when an active device + release exist and no active job is queued
  try {
    if (rules.active_devices.length === 0) {
      summary.qa_job_skipped_reason = "NO_ACTIVE_DEVICE";
    } else {
      const latestRel = await env.DB.prepare(
        `SELECT id FROM app_releases WHERE campaign_id = ? ORDER BY created_at DESC, version_code DESC LIMIT 1`
      )
        .bind(camp.id)
        .first();
      if (!latestRel) {
        summary.qa_job_skipped_reason = "NO_APP_RELEASE";
      } else {
        const qaRes = await schedulePlanCompliantQaJob(env, actorUser, camp.id, {
          source: "setup_accepted",
          operation_type: "launch_smoke_tour",
          nowMs,
          clientIp: ctx.clientIp,
          requestId: ctx.requestId,
        });
        if (qaRes.ok && qaRes.job?.id) {
          summary.qa_job_id = qaRes.job.id;
        } else {
          summary.qa_job_skipped_reason = qaRes.code || "QA_SCHEDULE_SKIPPED";
        }
      }
    }
  } catch {
    summary.qa_job_skipped_reason = "QA_SCHEDULE_ERROR";
  }

  await writeRedactedAuditLog(env, {
    userId: actorUser?.id || null,
    actorType: actorUser?.role === "admin" ? "admin" : "system",
    eventType: "orchestrator.setup_auto_orchestrated",
    targetId: camp.id,
    ipAddress: ctx.clientIp || "0.0.0.0",
    requestId: ctx.requestId || null,
    outcome: "success",
    metadata: summary,
  });

  return summary;
}
