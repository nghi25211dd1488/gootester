/**
 * GOOtester V12-B — Customer & Admin Operations API Modules
 * ----------------------------------------------------------------------------
 * Additive backend endpoints powering all 46 V12-B screens on top of V12-A
 * hardened authentication, payments, evidence & hardware queue primitives.
 *
 * Security & Business-Truth Invariants:
 * - Zero fake data, zero synthetic day progression, zero approval guarantees.
 * - Strict tenant isolation on /api/app/* (no admin bypass on customer endpoints).
 * - Internal admin support notes (`visibility = 'internal_only'`) are NEVER
 *   returned on /api/app/support.
 * - Sensitive admin mutations enforce `verifyAdminStepUp` + explicit `reason`
 *   + append-only `writeRedactedAuditLog`.
 * - Unknown / unmeasured metrics remain `null` (never coerced to 0).
 */

import { randomOpaqueToken } from "./crypto_utils.js";
import { verifyAdminStepUp, writeRedactedAuditLog } from "./auth_security.js";
import { PRICING_PLANS_V12 } from "./payments_dodo.js";
import {
  getCampaignTesterBrief,
  isValidAndroidPackage,
  resolveDefaultGoogleGroup,
  upsertCampaignTesterBrief
} from "./evidence_qa.js";
export { getCampaignTesterBrief, upsertCampaignTesterBrief };
import {
  TERMS_VERSION_CURRENT,
  computeHumanSummaryDTO,
  computeServiceClockDTO,
  recordTesterObservation,
  syncCampaignProgressCounters
} from "./human_testers_v12a.js";

const VALID_TIERS = new Set(["basic", "standard", "premium"]);
const VALID_SUPPORT_CATEGORIES = new Set(["setup", "testing", "billing", "retest", "technical", "other"]);
const VALID_TICKET_STATES = new Set(["open", "waiting_customer", "waiting_ops", "resolved", "closed"]);
const VALID_FEEDBACK_SEVERITIES = new Set(["info", "minor", "major", "blocker"]);
const VALID_FEEDBACK_CATEGORIES = new Set(["usability", "bug", "performance", "crash", "general"]);
const VALID_COST_CATEGORIES = new Set([
  "tester_incentives",
  "device_hardware",
  "cloud_infra",
  "payment_fees",
  "tooling",
  "other"
]);

const SUPPORT_MSG_CHUNK_SIZE = 80;
const SUPPORT_MSG_PER_TICKET_LIMIT = 100;
const ISO2_COUNTRY_RE = /^[A-Z]{2}$/;

async function fetchSupportMessagesByTicketIds(env, ticketIds, { customerVisibleOnly = false } = {}) {
  const byTicket = new Map();
  const uniqueIds = Array.from(new Set((ticketIds || []).filter((id) => typeof id === "string" && id.trim())));
  if (uniqueIds.length === 0) return byTicket;

  const visClause = customerVisibleOnly ? " AND visibility = 'customer_visible'" : "";
  for (let i = 0; i < uniqueIds.length; i += SUPPORT_MSG_CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + SUPPORT_MSG_CHUNK_SIZE);
    const placeholders = chunk.map(() => "?").join(", ");
    const res = await env.DB.prepare(
      `SELECT id, ticket_id, author_role, author_alias, visibility, body, created_at
       FROM v12b_support_messages
       WHERE ticket_id IN (${placeholders})${visClause}
       ORDER BY created_at ASC`
    )
      .bind(...chunk)
      .all();

    for (const row of res.results || []) {
      let arr = byTicket.get(row.ticket_id);
      if (!arr) {
        arr = [];
        byTicket.set(row.ticket_id, arr);
      }
      if (arr.length < SUPPORT_MSG_PER_TICKET_LIMIT) {
        arr.push(row);
      }
    }
  }
  return byTicket;
}

function parseAdminTesterIso2Regions(body) {
  const rawInput = body?.regions !== undefined ? body.regions : body?.countries;
  if (rawInput === undefined || rawInput === null) {
    return { ok: true, regions: ["US"], explicit: false };
  }
  let rawList;
  if (Array.isArray(rawInput)) {
    rawList = rawInput;
  } else if (typeof rawInput === "string") {
    const trimmed = rawInput.trim();
    if (!trimmed) return { ok: true, regions: ["US"], explicit: false };
    rawList = trimmed.split(/[\s,;]+/);
  } else {
    return {
      ok: false,
      status: 422,
      code: "INVALID_COUNTRY_LIST",
      message: "regions/countries must be an array of 2-letter ISO-2 country codes (e.g. ['US', 'GB', 'KR'])."
    };
  }

  const normalized = new Set();
  for (const item of rawList) {
    const code = String(item || "").trim().toUpperCase();
    if (!code) continue;
    if (!ISO2_COUNTRY_RE.test(code)) {
      return {
        ok: false,
        status: 422,
        code: "INVALID_COUNTRY_CODE",
        message: `Invalid ISO-2 country code '${String(item).slice(0, 24)}'. Expected 2-letter uppercase ISO code (e.g. US, GB, KR).`
      };
    }
    normalized.add(code);
  }
  if (normalized.size === 0) {
    return { ok: true, regions: ["US"], explicit: false };
  }
  return { ok: true, regions: Array.from(normalized).sort(), explicit: true };
}

export function maskEmail(email) {
  if (typeof email !== "string" || !email.includes("@")) return "redacted";
  const [local, domain] = email.split("@");
  if (!local || !domain) return "redacted";
  const prefix = local.slice(0, Math.min(3, local.length));
  return `${prefix}***@${domain}`;
}

export function getTierMeta(tier) {
  const key = VALID_TIERS.has(String(tier || "").toLowerCase()) ? String(tier).toLowerCase() : "standard";
  const plan = PRICING_PLANS_V12[key] || PRICING_PLANS_V12.standard;
  return {
    tier: key,
    testers_target: Number(plan?.testers ?? plan?.testers_target ?? 15),
    duration_days: Number(plan?.days ?? plan?.duration_days ?? 14),
    buffer_days: Number(plan?.buffer_days ?? (key === "standard" ? 2 : key === "premium" ? 3 : 0)),
    amount_cents: Number(plan?.amount_cents ?? (Number(plan?.price ?? 24) * 100))
  };
}

export function deriveCampaignDimensions(
  campaign,
  {
    entitlement,
    latestOrder,
    setupReview,
    humanEnrollments = [],
    latestDecision = null,
    serviceWindow = null,
    testerAssignments = []
  } = {}
) {
  const tierMeta = getTierMeta(campaign?.plan_tier);
  const nowIso = new Date().toISOString();

  // 1. Payment state
  let paymentState = "not_started";
  if (entitlement) {
    if (entitlement.status === "refunded") paymentState = "refunded";
    else if (entitlement.status === "partially_refunded") paymentState = "partially_refunded";
    else if (entitlement.status === "disputed") paymentState = "disputed";
    else if (entitlement.source_type === "admin_waiver") paymentState = "waived_admin";
    else if (entitlement.status === "active") paymentState = "paid_verified";
  } else if (latestOrder) {
    const ls = String(latestOrder.lifecycle_state || latestOrder.status || "").toLowerCase();
    if (ls === "paid") paymentState = "paid_verified";
    else if (ls === "review_required") paymentState = "review_required";
    else if (ls === "disputed") paymentState = "disputed";
    else if (ls === "refunded") paymentState = "refunded";
    else if (ls === "partially_refunded") paymentState = "partially_refunded";
    else if (ls === "failed") paymentState = "failed";
    else if (ls === "canceled" || ls === "cancelled") paymentState = "cancelled";
    else if (ls === "expired") paymentState = "expired";
    else if (ls === "created" || ls === "checkout_pending" || ls === "awaiting_payment" || ls === "pending") {
      paymentState = "pending";
    }
  } else if (String(campaign?.payment_status || "").toLowerCase() === "paid") {
    paymentState = "paid_verified";
  }

  const isEntitled = paymentState === "paid_verified" || paymentState === "waived_admin";

  // 2. Setup state (honors both campaign.setup_state and campaign_setup_reviews)
  let setupState = "missing";
  const hasUrl = Boolean(campaign?.play_optin_url && String(campaign.play_optin_url).trim());
  const campSetupState = String(campaign?.setup_state || "").toLowerCase();
  const adminReviewState = String(setupReview?.admin_review_state || "").toLowerCase();
  const attested = Boolean(
    (setupReview && Number(setupReview.group_saved_attested) === 1) ||
      Number(campaign?.group_confirmed) === 1 ||
      campSetupState === "attested" ||
      campSetupState === "ready_for_recruitment"
  );
  if (adminReviewState === "changes_requested" || campSetupState === "review_required") {
    setupState = "review_required";
  } else if (
    adminReviewState === "accepted" ||
    campSetupState === "ready_for_recruitment"
  ) {
    setupState = "ready_for_recruitment";
  } else if (hasUrl && attested) {
    setupState = setupReview?.preflight_http_status === 404 ? "reachability_unknown" : "attested";
  } else if (hasUrl) {
    setupState = "draft";
  }

  // 3. Human testing state (combines Rev 2 tester_assignments + service_windows + legacy human_tester_enrollments)
  const activeRev2Assignments = (Array.isArray(testerAssignments) ? testerAssignments : []).filter(
    (a) =>
      a &&
      a.tester_provenance !== "legacy_unverified" &&
      !a.ended_at &&
      ["invited", "accepted", "opt_in_reported", "active_observed", "review_required"].includes(String(a.state || ""))
  );
  const assignedCount = Math.max(
    humanEnrollments.length,
    activeRev2Assignments.length,
    Number(campaign?.testers_assigned || 0)
  );
  const confirmedOptInCount = humanEnrollments.filter((h) => h.enrollment_status === "opted_in_verified").length;
  const reportedOptInCount = Math.max(
    humanEnrollments.filter(
      (h) => h.enrollment_status === "opted_in_reported" || h.enrollment_status === "opted_in_verified"
    ).length,
    activeRev2Assignments.filter((a) => a.state === "opt_in_reported" || a.state === "active_observed").length,
    Number(campaign?.testers_opted_in || 0)
  );
  const droppedCount = humanEnrollments.filter((h) => h.enrollment_status === "dropped").length;
  const rawStatus = String(campaign?.status || "draft").toLowerCase();
  const deliveryState = String(campaign?.delivery_state || "").toLowerCase();
  const winStatus = String(serviceWindow?.status || "").toLowerCase();
  const isServiceCompleted =
    rawStatus === "completed" ||
    deliveryState === "service_window_ended" ||
    deliveryState === "completed" ||
    winStatus === "ended" ||
    winStatus === "completed";
  const isWindowActive = winStatus === "active" || deliveryState === "ongoing";

  let humanTestingState = "not_started";
  if (rawStatus === "paused") {
    humanTestingState = "paused";
  } else if (isServiceCompleted) {
    humanTestingState = "completed";
  } else if (isWindowActive) {
    if (confirmedOptInCount > 0 || reportedOptInCount > 0) humanTestingState = "ongoing";
    else if (assignedCount > 0) humanTestingState = "opt_in_pending";
    else humanTestingState = "ongoing";
  } else if (
    rawStatus === "active" ||
    rawStatus === "queued" ||
    deliveryState === "recruiting" ||
    setupState === "ready_for_recruitment"
  ) {
    if (assignedCount === 0) humanTestingState = "recruiting";
    else if (confirmedOptInCount === 0 && reportedOptInCount === 0) humanTestingState = "opt_in_pending";
    else if (droppedCount > 0 && assignedCount - droppedCount < tierMeta.testers_target) humanTestingState = "insufficient";
    else humanTestingState = "ongoing";
  }

  // 4. Service state (canonical pipeline stage — accepted/active/windowed campaigns NEVER fall back to setup_incomplete)
  let serviceState = "draft";
  const isReviewHold =
    paymentState === "review_required" ||
    paymentState === "disputed" ||
    setupState === "review_required" ||
    deliveryState === "review_required" ||
    winStatus === "review_required";

  if (rawStatus === "archived") {
    serviceState = "archived";
  } else if (isReviewHold) {
    serviceState = "review_hold";
  } else if (!isEntitled) {
    serviceState = "awaiting_payment";
  } else if (rawStatus === "paused") {
    serviceState = "paused";
  } else if (isServiceCompleted) {
    serviceState =
      latestDecision?.decision_state === "verified_outcome" || latestDecision?.state === "verified_approved"
        ? "completed"
        : "ready_for_play_apply";
  } else if (isWindowActive) {
    serviceState = "active_testing";
  } else if (setupState === "ready_for_recruitment" || adminReviewState === "accepted") {
    serviceState = humanTestingState === "ongoing" ? "active_testing" : "recruiting";
  } else if (!hasUrl || setupState === "missing" || setupState === "draft") {
    serviceState = "setup_incomplete";
  } else if (humanTestingState === "recruiting" || humanTestingState === "opt_in_pending") {
    serviceState = "recruiting";
  } else if (rawStatus === "active" || rawStatus === "queued" || deliveryState === "recruiting") {
    serviceState = humanTestingState === "ongoing" ? "active_testing" : "recruiting";
  } else if (setupState === "attested" || setupState === "reachability_unknown") {
    serviceState = "recruiting";
  } else {
    serviceState = "setup_incomplete";
  }

  // 5. Next action derived strictly server-side
  const campId = campaign.id;
  let nextAction = { code: "view_campaign", label: "View campaign", href: `/app/campaigns/${campId}` };
  if (paymentState === "pending") {
    nextAction = {
      code: "check_payment",
      label: "Check payment status",
      href: `/app/checkout/return?order_id=${encodeURIComponent(latestOrder?.id || "")}&campaign_id=${encodeURIComponent(campId)}`
    };
  } else if (paymentState === "review_required" || paymentState === "disputed") {
    nextAction = { code: "contact_support", label: "Review billing status", href: "/app/billing" };
  } else if (!isEntitled) {
    nextAction = { code: "choose_plan", label: "Choose plan & pay", href: `/app/campaigns/${campId}/plan` };
  } else if (serviceState === "setup_incomplete" || setupState === "review_required") {
    nextAction = { code: "configure_setup", label: "Set up Play Console", href: `/app/campaigns/${campId}/setup` };
  } else if (serviceState === "ready_for_play_apply") {
    nextAction = { code: "prepare_production", label: "Prepare Production Access", href: `/app/campaigns/${campId}/production` };
  } else if (latestDecision?.decision_state === "reported_rejected") {
    nextAction = { code: "review_retest", label: "Review retest eligibility", href: `/app/campaigns/${campId}/retest` };
  }

  const serviceDays = Number(
    entitlement?.duration_days ??
      entitlement?.service_days ??
      campaign?.target_days ??
      tierMeta.duration_days
  );
  const targetTesters = Number(
    entitlement?.testers_target ??
      entitlement?.target_testers ??
      tierMeta.testers_target
  );

  return {
    id: campId,
    app_name: campaign.app_name || campaign.app_package,
    app_package: campaign.app_package,
    release_id: campaign.latest_release_id || null,
    version_name: campaign.version_name || null,
    version_code: campaign.version_code != null ? Number(campaign.version_code) : null,
    tier: tierMeta.tier,
    service_days: serviceDays,
    target_testers: targetTesters,
    service_state: serviceState,
    payment_state: paymentState,
    setup_state: setupState,
    human_testing_state: humanTestingState,
    provenance: campaign.provenance || null,
    play_optin_url: campaign.play_optin_url || null,
    google_group: campaign.google_group || null,
    next_action: nextAction,
    as_of: nowIso,
    permissions: {
      can_edit_draft: !isEntitled && paymentState !== "pending",
      can_change_plan: !isEntitled && paymentState !== "pending",
      can_checkout: !isEntitled && paymentState !== "review_required" && paymentState !== "disputed",
      can_configure_setup: isEntitled,
      can_launch: isEntitled && hasUrl && rawStatus !== "completed",
      can_report_google_decision: isEntitled,
      can_request_retest: isEntitled
    },
    created_at: campaign.created_at || null,
    updated_at: campaign.updated_at || null
  };
}

function buildOrderDto(row, entitlement = null) {
  const amountMinor =
    row.amount_cents != null
      ? Number(row.amount_cents)
      : row.amount_usd != null
        ? Math.round(Number(row.amount_usd) * 100)
        : 0;
  const providerState = String(row.lifecycle_state || row.status || "created");
  let reconciliationState = "pending";
  if (providerState === "paid") reconciliationState = entitlement ? "matched" : "mismatch";
  else if (providerState === "review_required") reconciliationState = "review_required";
  else if (providerState === "refunded" || providerState === "partially_refunded") reconciliationState = "refunded";
  else if (providerState === "disputed") reconciliationState = "disputed";

  return {
    id: row.id,
    campaign_id: row.campaign_id || "",
    app_name: row.app_name || undefined,
    app_package: row.app_package || undefined,
    tier: getTierMeta(row.plan_tier).tier,
    amount_minor: amountMinor,
    currency: String(row.currency || "USD").toUpperCase(),
    environment: row.environment === "test" ? "test" : "live",
    provider: row.provider || "dodopayments",
    provider_state: providerState,
    entitlement_state: entitlement?.status || (providerState === "paid" ? "missing" : "none"),
    reconciliation_state: reconciliationState,
    review_reason: row.review_reason || null,
    dodo_session_id: row.dodo_session_id || null,
    dodo_payment_id: row.dodo_payment_id || null,
    promo_code_id: row.promo_code_id || null,
    discount_cents: Number(row.discount_cents || 0),
    created_at: row.created_at,
    paid_at: row.paid_at || null
  };
}

function computeQaSummary(qaRuns = []) {
  const nowIso = new Date().toISOString();
  const verifiedRuns = qaRuns.filter((r) => r.evidence_status === "verified");
  const passedCount = verifiedRuns.filter((r) => r.outcome === "passed").length;
  const failedCount = verifiedRuns.filter((r) => r.outcome === "failed").length;
  const inconclusiveCount = qaRuns.filter((r) => r.outcome === "inconclusive").length;

  const avgMetric = (field, statusField) => {
    const samples = verifiedRuns
      .filter((r) => r[statusField] === "measured" && r[field] !== null && r[field] !== undefined && Number.isFinite(Number(r[field])))
      .map((r) => Number(r[field]));
    if (samples.length === 0) return { value: null, status: "not_measured", count: 0 };
    const sum = samples.reduce((a, b) => a + b, 0);
    return { value: Number((sum / samples.length).toFixed(2)), status: "measured", count: samples.length };
  };

  const sumMetric = (field, statusField) => {
    const samples = verifiedRuns
      .filter((r) => r[statusField] === "measured" && r[field] !== null && r[field] !== undefined && Number.isFinite(Number(r[field])))
      .map((r) => Number(r[field]));
    if (samples.length === 0) return { value: null, status: "not_measured", count: 0 };
    return { value: samples.reduce((a, b) => a + b, 0), status: "measured", count: samples.length };
  };

  const ram = avgMetric("ram_pss_mb", "ram_status");
  const jank = avgMetric("jank_pct", "jank_status");
  const crashes = sumMetric("crash_count", "crash_status");
  const anrs = sumMetric("anr_count", "anr_status");
  const lastRun = qaRuns[0] || null;

  return {
    run_count: qaRuns.length > 0 ? qaRuns.length : null,
    passed_count: passedCount,
    failed_count: failedCount,
    inconclusive_count: inconclusiveCount,
    last_run_id: lastRun?.id || null,
    last_run_state: lastRun?.outcome || "not_requested",
    measured_ram_mb: ram.value,
    ram_status: ram.status,
    measured_jank_pct: jank.value,
    jank_status: jank.status,
    observed_crashes: crashes.value,
    crash_status: crashes.status,
    observed_anrs: anrs.value,
    anr_status: anrs.status,
    measurement_coverage:
      verifiedRuns.length > 0
        ? `${verifiedRuns.length} verified run(s) (${ram.count} RAM, ${jank.count} jank, ${crashes.count} crash samples)`
        : "No verified automated QA runs recorded yet",
    observed_release_id: lastRun?.release_id || null,
    source: qaRuns.length > 0 ? "automated_device_qa" : "none",
    as_of: nowIso
  };
}

function buildDayCalendar(serviceClockStartedAt, tierMeta, qaRuns, humanEnrollments, testerOptInEvents = []) {
  const days = tierMeta.duration_days || 14;
  // INV-04 / B20 / B21: Never start Day 1 at campaign draft creation or checkout.
  // Before setup is accepted & recruitment starts, all service days remain strictly pending.
  if (!serviceClockStartedAt) {
    const calendar = [];
    for (let i = 0; i < days; i += 1) {
      calendar.push({
        day_index: i + 1,
        date_utc: "Pending start",
        state: "pending",
        human_checkins_count: null,
        qa_runs_count: null,
        source: "service_clock_not_started"
      });
    }
    return calendar;
  }

  const startBase = new Date(serviceClockStartedAt);
  const validStart = Number.isNaN(startBase.getTime()) ? new Date() : startBase;

  const qaByDate = new Map();
  for (const r of qaRuns) {
    if (r.evidence_status !== "verified" || !r.started_at) continue;
    const d = String(r.started_at).slice(0, 10);
    qaByDate.set(d, (qaByDate.get(d) || 0) + 1);
  }
  const humanTestersByDate = new Map();
  const addHumanDate = (dateStr, refKey) => {
    if (!dateStr) return;
    if (!humanTestersByDate.has(dateStr)) humanTestersByDate.set(dateStr, new Set());
    humanTestersByDate.get(dateStr).add(refKey);
  };
  for (const ev of testerOptInEvents) {
    if (
      !ev ||
      ev.provenance === "legacy_unverified" ||
      ev.verification_state === "invalidated" ||
      ev.verification_state === "legacy_unverified"
    ) {
      continue;
    }
    if (ev.event_type === "opt_in" || ev.event_type === "participation" || ev.event_type === "feedback") {
      addHumanDate(String(ev.observed_at || "").slice(0, 10), String(ev.tester_id || ev.assignment_id || ev.id));
    }
  }
  for (const h of humanEnrollments) {
    if (h.provenance === "legacy_unverified" || !h.recorded_at) continue;
    if (h.enrollment_status === "opted_in_verified" || h.enrollment_status === "opted_in_reported") {
      addHumanDate(String(h.recorded_at).slice(0, 10), String(h.participant_ref || h.id));
    }
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const calendar = [];
  for (let i = 0; i < days; i += 1) {
    const dt = new Date(validStart.getTime() + i * 86400_000);
    const dateUtc = dt.toISOString().slice(0, 10);
    const hCount = humanTestersByDate.has(dateUtc) ? humanTestersByDate.get(dateUtc).size : null;
    const qCount = qaByDate.has(dateUtc) ? qaByDate.get(dateUtc) : null;

    let state = "pending";
    if (hCount && hCount > 0) {
      state = "observed";
    } else if (qCount && qCount > 0) {
      state = "partial";
    } else if (dateUtc <= todayStr) {
      state = "unknown";
    }

    calendar.push({
      day_index: i + 1,
      date_utc: dateUtc,
      state,
      human_checkins_count: hCount,
      qa_runs_count: qCount,
      source: hCount ? "human_enrollment_log" : qCount ? "automated_device_qa_only" : "not_observed"
    });
  }
  return calendar;
}

export async function getCampaignDetailInternal(
  env,
  campaignId,
  { requestingUser, requireOwnership = true, defaultGoogleGroup = null } = {}
) {
  const campaign = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1").bind(campaignId).first();
  if (!campaign) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", message: "Campaign not found." };
  }
  if (requireOwnership && campaign.user_id !== requestingUser.id) {
    return { ok: false, status: 403, code: "FORBIDDEN", message: "You do not have access to this campaign." };
  }

  const fallbackGoogleGroup =
    typeof defaultGoogleGroup === "string" && defaultGoogleGroup.trim()
      ? defaultGoogleGroup.trim()
      : await resolveDefaultGoogleGroup(env);
  const effectiveGoogleGroup =
    typeof campaign.google_group === "string" && campaign.google_group.trim()
      ? campaign.google_group.trim()
      : fallbackGoogleGroup;

  const [
    entitlement,
    ordersRes,
    setupReview,
    releasesRes,
    humanRes,
    qaRunsRes,
    qaJobsRes,
    feedbackRes,
    decisionsRes,
    retestRes,
    legacyRes,
    ownerRow,
    latestWindow,
    testerAssignmentsRes,
    testerOptInEventsRes,
    rev2HumanSummary,
    rev2ClockDto
  ] = await Promise.all([
    env.DB.prepare("SELECT * FROM campaign_entitlements WHERE campaign_id = ? LIMIT 1").bind(campaignId).first(),
    env.DB.prepare("SELECT * FROM payment_orders WHERE campaign_id = ? ORDER BY created_at DESC LIMIT 20").bind(campaignId).all(),
    env.DB.prepare("SELECT * FROM campaign_setup_reviews WHERE campaign_id = ? LIMIT 1").bind(campaignId).first().catch(() => null),
    env.DB.prepare("SELECT * FROM app_releases WHERE campaign_id = ? ORDER BY created_at DESC LIMIT 30").bind(campaignId).all(),
    env.DB.prepare("SELECT * FROM human_tester_enrollments WHERE campaign_id = ? ORDER BY recorded_at DESC LIMIT 100").bind(campaignId).all(),
    env.DB.prepare("SELECT * FROM qa_runs WHERE campaign_id = ? ORDER BY started_at DESC LIMIT 50").bind(campaignId).all(),
    env.DB.prepare("SELECT * FROM qa_jobs WHERE campaign_id = ? ORDER BY created_at DESC LIMIT 50").bind(campaignId).all(),
    env.DB.prepare("SELECT * FROM v12b_tester_feedback WHERE campaign_id = ? ORDER BY observed_at DESC LIMIT 100").bind(campaignId).all(),
    env.DB.prepare("SELECT * FROM google_play_decisions WHERE campaign_id = ? ORDER BY recorded_at DESC LIMIT 20").bind(campaignId).all(),
    env.DB.prepare("SELECT * FROM retest_refund_requests WHERE campaign_id = ? ORDER BY created_at DESC LIMIT 20").bind(campaignId).all(),
    env.DB.prepare("SELECT date_str, day_number, original_status, provenance FROM daily_checkins WHERE campaign_id = ? ORDER BY day_number ASC LIMIT 50").bind(campaignId).all(),
    env.DB.prepare("SELECT email FROM users WHERE id = ? LIMIT 1").bind(campaign.user_id).first(),
    env.DB.prepare("SELECT * FROM service_windows WHERE campaign_id = ? ORDER BY attempt_no DESC LIMIT 1").bind(campaignId).first().catch(() => null),
    env.DB.prepare(
      `SELECT ta.*, t.consent_state, t.consented_at, t.provenance AS tester_provenance
       FROM tester_assignments ta
       LEFT JOIN testers t ON t.id = ta.tester_id
       WHERE ta.campaign_id = ?
       ORDER BY ta.attempt_no DESC, ta.assigned_at DESC
       LIMIT 200`
    ).bind(campaignId).all().catch(() => ({ results: [] })),
    env.DB.prepare(
      `SELECT * FROM tester_optin_events
       WHERE campaign_id = ?
         AND provenance != 'legacy_unverified'
         AND verification_state NOT IN ('invalidated', 'legacy_unverified')
       ORDER BY observed_at ASC
       LIMIT 1000`
    ).bind(campaignId).all().catch(() => ({ results: [] })),
    computeHumanSummaryDTO(env, campaignId).catch(() => null),
    computeServiceClockDTO(env, campaignId).catch(() => null)
  ]);

  const orders = (ordersRes.results || []).map((o) => buildOrderDto(o, entitlement));
  const latestOrder = ordersRes.results?.[0] || null;
  const releases = releasesRes.results || [];
  const legacyHumanEnrollments = humanRes.results || [];
  const testerAssignments = testerAssignmentsRes.results || [];
  const testerOptInEvents = testerOptInEventsRes.results || [];
  const qaRuns = qaRunsRes.results || [];
  const qaJobs = qaJobsRes.results || [];
  const decisions = decisionsRes.results || [];
  const latestDecision = decisions[0] || null;
  const retestRequests = retestRes.results || [];
  const legacyRecords = (legacyRes.results || []).map((r) => ({
    date_str: r.date_str,
    day_number: Number(r.day_number || 0),
    original_status: r.original_status || "legacy",
    provenance: r.provenance || "legacy_unverified"
  }));

  // Build unified human enrollment projection combining Rev 2 tester_assignments + V12-B human_tester_enrollments
  const intervalByAssignId = new Map(
    (rev2HumanSummary?.tester_intervals || []).map((ti) => [ti.assignment_id, ti])
  );
  const rev2ProjectedEnrollments = testerAssignments
    .filter((a) => a.tester_provenance !== "legacy_unverified")
    .map((a) => {
      const interval = intervalByAssignId.get(a.id);
      let status = "assigned";
      if (a.state === "withdrawn" || a.state === "declined" || a.state === "opted_out_reported" || a.state === "ended") {
        status = "dropped";
      } else if (interval?.continuity_state === "verified_interval_observed" || (interval?.continuous_verified_days ?? null) !== null) {
        status = "opted_in_verified";
      } else if (a.state === "opt_in_reported" || a.state === "active_observed" || interval?.current_interval_started_at) {
        status = "opted_in_reported";
      }
      return {
        id: a.id,
        campaign_id: a.campaign_id,
        participant_ref: a.pseudonym_alias || a.tester_id,
        consent_recorded_at: a.consented_at || a.assigned_at,
        enrollment_status: status,
        evidence_ref: null,
        provenance: status === "opted_in_verified" ? "play_console_export" : "human_attested",
        feedback_summary: null,
        recorded_at: interval?.last_observed_at || a.updated_at || a.assigned_at
      };
    });
  const seenRefs = new Set(rev2ProjectedEnrollments.map((h) => String(h.participant_ref || "")));
  const humanEnrollments = [
    ...rev2ProjectedEnrollments,
    ...legacyHumanEnrollments.filter((h) => !seenRefs.has(String(h.participant_ref || "")))
  ];

  const releaseLabelById = new Map(releases.map((r) => [r.id, `${r.version_name} (${r.version_code})`]));
  const feedback = (feedbackRes.results || []).map((f) => ({
    id: f.id,
    campaign_id: f.campaign_id,
    release_id: f.release_id || null,
    version_label: f.release_id ? releaseLabelById.get(f.release_id) || null : null,
    participant_alias: f.participant_alias,
    severity: f.severity,
    category: f.category,
    body: f.status === "redacted" ? "[Redacted by operations]" : f.body,
    provenance: f.provenance,
    status: f.status,
    customer_note: f.customer_note || null,
    attachment_ref: f.status === "redacted" ? null : f.attachment_ref || null,
    observed_at: f.observed_at,
    created_at: f.created_at
  }));

  const campaignDto = deriveCampaignDimensions(
    { ...campaign, latest_release_id: releases[0]?.id || null, google_group: effectiveGoogleGroup },
    {
      entitlement,
      latestOrder,
      setupReview,
      humanEnrollments,
      latestDecision,
      serviceWindow: latestWindow,
      testerAssignments
    }
  );

  const tierMeta = getTierMeta(campaign.plan_tier);
  const snapshotTargetTesters = Number(entitlement?.testers_target ?? tierMeta.testers_target);
  const snapshotDurationDays = Number(
    latestWindow?.service_days ?? entitlement?.duration_days ?? campaign.target_days ?? tierMeta.duration_days
  );
  const verifiedHumanOptIns = humanEnrollments.filter((h) => h.enrollment_status === "opted_in_verified");
  const activeParticipation = humanEnrollments.filter(
    (h) => h.enrollment_status === "opted_in_verified" || h.enrollment_status === "opted_in_reported"
  );

  const effectiveAssignedCount =
    rev2HumanSummary?.ok && Number(rev2HumanSummary.assigned_count || 0) > 0
      ? Number(rev2HumanSummary.assigned_count)
      : humanEnrollments.length;
  const effectiveVerifiedOptInCount =
    rev2HumanSummary?.ok && rev2HumanSummary.verified_source_count != null
      ? Math.max(Number(rev2HumanSummary.verified_source_count), verifiedHumanOptIns.length)
      : verifiedHumanOptIns.length;
  const effectiveActiveParticipationCount =
    rev2HumanSummary?.ok && Number(rev2HumanSummary.reported_opt_in_count || 0) > 0
      ? Math.max(Number(rev2HumanSummary.reported_opt_in_count), activeParticipation.length)
      : activeParticipation.length;

  // Compute observedDays truthfully from active service_windows elapsed days + tester_optin_events distinct dates + human_tester_enrollments date span
  const distinctObservedDates = new Set();
  for (const ev of testerOptInEvents) {
    if (ev.event_type === "opt_in" || ev.event_type === "participation" || ev.event_type === "feedback") {
      const d = String(ev.observed_at || "").slice(0, 10);
      if (d) distinctObservedDates.add(d);
    }
  }
  const verifiedEnrollTimestamps = [];
  for (const h of humanEnrollments) {
    if (h.provenance !== "legacy_unverified" && h.enrollment_status === "opted_in_verified") {
      const d = String(h.recorded_at || "").slice(0, 10);
      if (d) distinctObservedDates.add(d);
      const ms = Date.parse(String(h.recorded_at || ""));
      if (Number.isFinite(ms)) verifiedEnrollTimestamps.push(ms);
    }
  }

  let observedDays = null;
  if (latestWindow?.started_at && latestWindow.status !== "pending_start" && latestWindow.status !== "canceled") {
    const scElapsed = rev2ClockDto?.service_clock?.elapsed_days;
    const elapsedFloor =
      scElapsed !== null && scElapsed !== undefined && Number.isFinite(Number(scElapsed))
        ? Math.min(snapshotDurationDays, Math.max(1, Math.floor(Number(scElapsed))))
        : null;
    observedDays =
      elapsedFloor !== null
        ? Math.min(snapshotDurationDays, Math.max(elapsedFloor, distinctObservedDates.size))
        : distinctObservedDates.size > 0
          ? Math.min(snapshotDurationDays, distinctObservedDates.size)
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
    observedDays = Math.min(snapshotDurationDays, spanDays);
  }

  const gaps = [];
  if (effectiveVerifiedOptInCount < snapshotTargetTesters) {
    gaps.push(`Confirmed human opt-ins (${effectiveVerifiedOptInCount}) below tier target (${snapshotTargetTesters}).`);
  }
  if (observedDays === null) {
    gaps.push("No verified consecutive human observation days recorded yet.");
  }
  if (!latestDecision || latestDecision.google_reported_consecutive_days === null) {
    gaps.push("Google Play Console consecutive day counter has not been reported by developer.");
  }

  const serviceClockStartedAt =
    latestWindow?.started_at ||
    (setupReview?.admin_review_state === "accepted" && humanEnrollments.length > 0
      ? humanEnrollments[humanEnrollments.length - 1]?.recorded_at || null
      : null);
  const serviceEndAt = latestWindow?.service_end_at || null;
  const bufferEndAt = latestWindow?.buffer_end_at || null;

  const humanTestingSummary = {
    target_testers: snapshotTargetTesters,
    assigned_count: effectiveAssignedCount > 0 ? effectiveAssignedCount : null,
    confirmed_opt_in_count: effectiveVerifiedOptInCount > 0 ? effectiveVerifiedOptInCount : null,
    active_participation_count: effectiveActiveParticipationCount > 0 ? effectiveActiveParticipationCount : null,
    service_target_days: snapshotDurationDays,
    observed_days: observedDays,
    google_reported_consecutive_days: latestDecision?.google_reported_consecutive_days ?? null,
    google_status_source: latestDecision?.source || null,
    as_of: new Date().toISOString(),
    evidence_count: effectiveVerifiedOptInCount > 0 ? effectiveVerifiedOptInCount : null,
    gaps,
    estimated_end_date: serviceEndAt,
    confidence:
      effectiveVerifiedOptInCount >= snapshotTargetTesters && observedDays !== null
        ? "observed"
        : effectiveActiveParticipationCount > 0
          ? "reported"
          : effectiveAssignedCount > 0
            ? "insufficient"
            : "unknown",
    continuity_policy_note:
      "If a tester opts out, their prior continuous duration cannot be combined with a later interval, and replacement testers start at Day 0.",
    service_clock: {
      started_at: serviceClockStartedAt,
      service_end_at: serviceEndAt,
      buffer_end_at: bufferEndAt,
      elapsed_days: observedDays,
      clock_note:
        "Service clock starts only after setup is ready and real tester recruitment begins (never at checkout). Separate from Google Play's consecutive-day counter."
    }
  };

  const qaSummary = computeQaSummary(qaRuns);
  const dayCalendar = buildDayCalendar(
    serviceClockStartedAt,
    { ...tierMeta, duration_days: snapshotDurationDays, testers_target: snapshotTargetTesters },
    qaRuns,
    humanEnrollments,
    testerOptInEvents
  );

  const evidenceRows = [
    ...humanEnrollments.map((h) => ({
      id: h.id,
      type: "human_enrollment",
      provenance: h.provenance,
      observed_at: h.recorded_at,
      release_id: null,
      verification_state: h.enrollment_status === "opted_in_verified" ? "verified" : "pending",
      subject_alias: h.participant_ref,
      measurement: { enrollment_status: h.enrollment_status, consent_recorded_at: h.consent_recorded_at },
      artifact_access: h.evidence_ref || null,
      summary: h.feedback_summary || `Enrollment status: ${h.enrollment_status}`
    })),
    ...qaRuns.map((r) => ({
      id: r.id,
      type: "qa_run",
      provenance: "automated_device_qa",
      observed_at: r.started_at,
      release_id: r.release_id || null,
      verification_state: r.evidence_status,
      subject_alias: r.device_id,
      measurement: {
        outcome: r.outcome,
        ram_pss_mb: r.ram_pss_mb,
        ram_status: r.ram_status,
        jank_pct: r.jank_pct,
        jank_status: r.jank_status,
        crash_count: r.crash_count,
        crash_status: r.crash_status
      },
      artifact_access: r.manifest_sha256 ? `sha256:${r.manifest_sha256.slice(0, 16)}` : null,
      summary: `Automated QA run (${r.outcome} / ${r.evidence_status})`
    })),
    ...decisions.map((d) => ({
      id: d.id,
      type: "google_decision",
      provenance: d.source,
      observed_at: d.recorded_at,
      release_id: null,
      verification_state: d.decision_state === "verified_outcome" ? "verified" : "pending",
      subject_alias: d.reported_by_role,
      measurement: {
        decision_state: d.decision_state,
        google_reported_consecutive_days: d.google_reported_consecutive_days
      },
      artifact_access: d.evidence_ref || null,
      summary: d.notes || `Google Play status: ${d.decision_state}`
    }))
  ].sort((a, b) => String(b.observed_at || "").localeCompare(String(a.observed_at || "")));

  const missingEvidence = [...gaps];
  if (feedback.length === 0) missingEvidence.push("No attributable human tester feedback items recorded yet.");
  if ((qaSummary.run_count || 0) === 0) missingEvidence.push("No verified automated device QA runs recorded yet.");

  const honestReportDraft = {
    observed_window:
      observedDays !== null
        ? `${observedDays} observed day(s) recorded locally (separate from Google Play Console consecutive day counter).`
        : "Not measured — no verified human closed-testing days observed yet.",
    releases_covered: releases.map((r) => `${r.version_name} (code ${r.version_code})`),
    human_summary_line: `Assigned slots: ${humanEnrollments.length}; Confirmed opt-ins: ${verifiedHumanOptIns.length}; Active feedback items: ${feedback.length}.`,
    qa_summary_line:
      qaSummary.run_count !== null
        ? `${qaSummary.run_count} automated QA run(s): ${qaSummary.passed_count} passed, ${qaSummary.failed_count} failed, ${qaSummary.inconclusive_count} inconclusive. Automated QA does not count as human testers.`
        : "No automated QA runs recorded.",
    limitations: [
      "GOOtester coordinates closed testing and technical QA; Google Play alone evaluates and decides Production Access.",
      "Local service day counts and automated device runs do not replace Google Play Console's official opt-in eligibility check.",
      ...(legacyRecords.length > 0 ? [`${legacyRecords.length} legacy unverified record(s) excluded from verified evidence totals.`] : [])
    ],
    missing_evidence: missingEvidence,
    disclaimer:
      "Review every factual claim against your Google Play Console dashboard before submitting. Never submit unverified or inaccurate testing claims.",
    draft_answers: [
      {
        question: "How did you recruit testers for your closed test?",
        evidence_backed_draft:
          effectiveAssignedCount > 0
            ? `Organized a closed testing group (${effectiveGoogleGroup}) with ${effectiveAssignedCount} assigned human participant record(s) and ${effectiveVerifiedOptInCount} confirmed opt-in record(s).`
            : "Insufficient evidence — complete tester recruitment and confirm real opt-ins before answering.",
        evidence_sufficient: effectiveVerifiedOptInCount > 0
      },
      {
        question: "What feedback did you receive from testers and what changes did you make?",
        evidence_backed_draft:
          feedback.length > 0
            ? `Collected ${feedback.length} attributable feedback item(s) across ${releases.length || 1} release(s). Summarize the specific fixes you shipped in response.`
            : "Insufficient evidence — collect real tester feedback before drafting this response.",
        evidence_sufficient: feedback.length > 0
      },
      {
        question: "How do you know your app is ready for production?",
        evidence_backed_draft:
          qaSummary.passed_count > 0 && verifiedHumanOptIns.length > 0
            ? `Observed ${qaSummary.passed_count} verified automated QA pass(es) alongside ${verifiedHumanOptIns.length} confirmed human opt-in(s). Confirm Google Play Console shows your required consecutive testing period complete.`
            : "Insufficient evidence — verify both human closed testing observations and stability checks before applying.",
        evidence_sufficient: qaSummary.passed_count > 0 && verifiedHumanOptIns.length > 0
      }
    ]
  };

  return {
    ok: true,
    status: 200,
    campaign: campaignDto,
    human_testing: humanTestingSummary,
    qa_summary: qaSummary,
    entitlement: entitlement
      ? {
          source_type: entitlement.source_type,
          status: entitlement.status,
          plan_tier: getTierMeta(entitlement.plan_tier).tier,
          testers_target: entitlement.testers_target != null ? Number(entitlement.testers_target) : null,
          duration_days: entitlement.duration_days != null ? Number(entitlement.duration_days) : null,
          order_id: entitlement.order_id || null,
          reason: entitlement.reason || null
        }
      : null,
    setup: {
      google_group: effectiveGoogleGroup,
      play_optin_url: campaign.play_optin_url || null,
      group_saved_attested: Boolean(
        (setupReview && Number(setupReview.group_saved_attested) === 1) || Number(campaign.group_confirmed) === 1
      ),
      countries_saved_attested: Boolean(
        (setupReview && Number(setupReview.countries_saved_attested) === 1) || Number(campaign.countries_confirmed) === 1
      ),
      preflight_http_status: setupReview?.preflight_http_status != null ? Number(setupReview.preflight_http_status) : null,
      preflight_checked_at: setupReview?.preflight_checked_at || null,
      preflight_note: setupReview?.preflight_note || null,
      admin_review_state:
        setupReview?.admin_review_state ||
        (campaign.setup_state === "ready_for_recruitment"
          ? "accepted"
          : campaign.setup_state === "review_required"
            ? "changes_requested"
            : "pending"),
      admin_review_note: setupReview?.admin_review_note || null
    },
    releases,
    human_enrollments: humanEnrollments,
    qa_runs: qaRuns,
    qa_jobs: qaJobs,
    feedback,
    evidence_rows: evidenceRows,
    day_calendar: dayCalendar,
    google_decisions: decisions,
    latest_google_decision: latestDecision,
    retest_requests: retestRequests,
    orders,
    legacy_records: legacyRecords,
    honest_report_draft: honestReportDraft,
    owner_email: requireOwnership ? undefined : ownerRow?.email || "unknown",
    as_of: new Date().toISOString()
  };
}

// ============================================================================
// Customer Support, Feedback, Google Decision, Retest/Refund & Account Handlers
// ============================================================================

export async function handleCustomerFeedback(env, user, campaignId, method, body, { clientIp, requestId }) {
  const camp = await env.DB.prepare("SELECT id, user_id FROM campaigns WHERE id = ? LIMIT 1").bind(campaignId).first();
  if (!camp) return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", message: "Campaign not found." };
  if (camp.user_id !== user.id) return { ok: false, status: 403, code: "FORBIDDEN", message: "Access denied." };

  if (method === "GET") {
    const res = await env.DB.prepare(
      `SELECT f.*, r.version_name, r.version_code
       FROM v12b_tester_feedback f
       LEFT JOIN app_releases r ON r.id = f.release_id
       WHERE f.campaign_id = ?
       ORDER BY f.observed_at DESC LIMIT 100`
    )
      .bind(campaignId)
      .all();
    const items = (res.results || []).map((f) => ({
      id: f.id,
      campaign_id: f.campaign_id,
      release_id: f.release_id || null,
      version_label: f.version_name ? `${f.version_name} (${f.version_code})` : null,
      participant_alias: f.participant_alias,
      severity: f.severity,
      category: f.category,
      body: f.status === "redacted" ? "[Redacted by operations]" : f.body,
      provenance: f.provenance,
      status: f.status,
      customer_note: f.customer_note || null,
      attachment_ref: f.status === "redacted" ? null : f.attachment_ref || null,
      observed_at: f.observed_at,
      created_at: f.created_at
    }));
    return { ok: true, status: 200, campaign_id: campaignId, items };
  }

  const feedbackId = String(body?.feedback_id || "").trim();
  const nextStatus = String(body?.status || "").trim();
  const customerNote = typeof body?.customer_note === "string" ? body.customer_note.trim().slice(0, 1000) : null;
  if (!feedbackId || (nextStatus !== "acknowledged" && nextStatus !== "resolved")) {
    return { ok: false, status: 400, code: "INVALID_FEEDBACK_UPDATE", message: "feedback_id and status ('acknowledged'|'resolved') are required." };
  }
  const existing = await env.DB.prepare(
    "SELECT * FROM v12b_tester_feedback WHERE id = ? AND campaign_id = ? LIMIT 1"
  )
    .bind(feedbackId, campaignId)
    .first();
  if (!existing) return { ok: false, status: 404, code: "FEEDBACK_NOT_FOUND", message: "Feedback item not found." };
  if (existing.status === "redacted") {
    return { ok: false, status: 409, code: "FEEDBACK_REDACTED", message: "Redacted feedback cannot be modified." };
  }

  await env.DB.prepare(
    "UPDATE v12b_tester_feedback SET status = ?, customer_note = COALESCE(?, customer_note), updated_at = datetime('now') WHERE id = ?"
  )
    .bind(nextStatus, customerNote, feedbackId)
    .run();

  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "customer",
    eventType: "customer.feedback_updated",
    targetId: feedbackId,
    ipAddress: clientIp,
    requestId,
    metadata: { campaign_id: campaignId, status: nextStatus },
    outcome: "success"
  });

  const updated = await env.DB.prepare("SELECT * FROM v12b_tester_feedback WHERE id = ? LIMIT 1").bind(feedbackId).first();
  return { ok: true, status: 200, feedback: updated };
}

export async function handleCustomerProductionStatus(env, user, campaignId, body, { clientIp, requestId }) {
  const camp = await env.DB.prepare("SELECT id, user_id FROM campaigns WHERE id = ? LIMIT 1").bind(campaignId).first();
  if (!camp) return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", message: "Campaign not found." };
  if (camp.user_id !== user.id) return { ok: false, status: 403, code: "FORBIDDEN", message: "Access denied." };

  const allowedStates = new Set(["not_reported", "reported_submitted", "reported_approved", "reported_rejected"]);
  const decisionState = String(body?.decision_state || "").trim();
  if (!allowedStates.has(decisionState)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_DECISION_STATE",
      message: "Customers may record 'not_reported', 'reported_submitted', 'reported_approved', or 'reported_rejected'."
    };
  }

  const rawDays = body?.google_reported_consecutive_days;
  let consecutiveDays = null;
  if (rawDays !== null && rawDays !== undefined && rawDays !== "") {
    const parsed = Number(rawDays);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 365) {
      return { ok: false, status: 400, code: "INVALID_DAY_COUNT", message: "google_reported_consecutive_days must be an integer between 0 and 365." };
    }
    consecutiveDays = parsed;
  }

  const notes = typeof body?.notes === "string" ? body.notes.trim().slice(0, 2000) : null;
  const evidenceRef = typeof body?.evidence_ref === "string" ? body.evidence_ref.trim().slice(0, 240) : null;
  const id = randomOpaqueToken("gpd_", 10);

  const nowIso = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO google_play_decisions (
      id, campaign_id, decision_state, google_reported_consecutive_days, source, notes, evidence_ref, reported_by_user_id, reported_by_role, recorded_at
    ) VALUES (?, ?, ?, ?, 'customer_reported', ?, ?, ?, 'customer', ?)`
  )
    .bind(id, campaignId, decisionState, consecutiveDays, notes, evidenceRef, user.id, nowIso)
    .run();

  // Wave 2: Idempotently mirror customer Google Play decision into Rev 2 `google_outcomes`
  // so `computeServiceClockDTO` & `generateReportVersionSnapshot` stay 100% in sync!
  try {
    const latestWin = await env.DB.prepare(
      "SELECT id FROM service_windows WHERE campaign_id = ? ORDER BY attempt_no DESC LIMIT 1"
    )
      .bind(campaignId)
      .first()
      .catch(() => null);
    await env.DB.prepare(
      `INSERT OR IGNORE INTO google_outcomes (
         id, campaign_id, service_window_id, state, reported_consecutive_days,
         source, provenance, observed_at, received_at, recorded_by, evidence_ref, notes, created_at
       ) VALUES (?, ?, ?, ?, ?, 'customer_reported', 'customer_reported', ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        `gout_${id}`,
        campaignId,
        latestWin?.id || null,
        decisionState,
        consecutiveDays,
        nowIso,
        nowIso,
        user.id,
        evidenceRef,
        notes,
        nowIso
      )
      .run();
  } catch {
    // Graceful fallback on minimal pre-0003 fixtures without google_outcomes
  }

  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "customer",
    eventType: "customer.google_decision_reported",
    targetId: campaignId,
    ipAddress: clientIp,
    requestId,
    metadata: { decision_id: id, decision_state: decisionState, google_reported_consecutive_days: consecutiveDays },
    outcome: "success"
  });

  const row = await env.DB.prepare("SELECT * FROM google_play_decisions WHERE id = ? LIMIT 1").bind(id).first();
  return { ok: true, status: 201, decision: row };
}

export const handleCustomerGoogleDecision = handleCustomerProductionStatus;

export async function handleCustomerRetestRefund(env, user, campaignId, method, body, { idempotencyKey, clientIp, requestId }) {
  const camp = await env.DB.prepare("SELECT id, user_id, app_name, app_package FROM campaigns WHERE id = ? LIMIT 1").bind(campaignId).first();
  if (!camp) return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", message: "Campaign not found." };
  if (camp.user_id !== user.id) return { ok: false, status: 403, code: "FORBIDDEN", message: "Access denied." };

  const policySetting = await env.DB.prepare("SELECT value FROM system_settings WHERE key = 'policy_refund_version' LIMIT 1").first();
  const policyVersion = (typeof policySetting?.value === "string" && policySetting.value.trim()) || "v12-draft-pending-owner-approval";
  const ownerApprovedPolicy = !policyVersion.toLowerCase().includes("draft");

  if (method === "GET") {
    const [rowsRes, entitlement] = await Promise.all([
      env.DB.prepare("SELECT * FROM retest_refund_requests WHERE campaign_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 20")
        .bind(campaignId, user.id)
        .all(),
      env.DB.prepare("SELECT status, source_type FROM campaign_entitlements WHERE campaign_id = ? LIMIT 1").bind(campaignId).first()
    ]);

    return {
      ok: true,
      status: 200,
      items: rowsRes.results || [],
      policy_version: policyVersion,
      owner_approved_policy: ownerApprovedPolicy,
      eligibility_summary: entitlement
        ? "Requests are reviewed manually by operations under the published service terms. No automatic client-side refund or duplicate service grant is issued."
        : "No paid or active entitlement found for this campaign yet."
    };
  }

  const reqType = String(body?.request_type || "").trim();
  const reason = String(body?.reason || "").trim().slice(0, 2000);
  const rejectionReason = typeof body?.google_rejection_reason === "string" ? body.google_rejection_reason.trim().slice(0, 1000) : null;

  if (reqType !== "retest" && reqType !== "refund") {
    return { ok: false, status: 400, code: "INVALID_REQUEST_TYPE", message: "request_type must be 'retest' or 'refund'." };
  }
  if (reason.length < 10) {
    return { ok: false, status: 400, code: "REASON_TOO_SHORT", message: "Provide a clear reason (at least 10 characters)." };
  }

  const entitlement = await env.DB.prepare("SELECT * FROM campaign_entitlements WHERE campaign_id = ? LIMIT 1").bind(campaignId).first();
  if (!entitlement) {
    return { ok: false, status: 409, code: "NO_ENTITLEMENT", message: "Retest or refund requests require an existing campaign entitlement." };
  }

  const cleanIdem = idempotencyKey ? `${user.id}:${campaignId}:${idempotencyKey.slice(0, 80)}` : null;
  if (cleanIdem) {
    const existingByIdem = await env.DB.prepare("SELECT * FROM retest_refund_requests WHERE idempotency_key = ? LIMIT 1").bind(cleanIdem).first();
    if (existingByIdem) {
      return { ok: true, status: 200, request: existingByIdem };
    }
  }

  const openExisting = await env.DB.prepare(
    "SELECT id FROM retest_refund_requests WHERE campaign_id = ? AND state IN ('requested', 'reviewing', 'processing') LIMIT 1"
  )
    .bind(campaignId)
    .first();
  if (openExisting) {
    return {
      ok: false,
      status: 409,
      code: "DUPLICATE_OPEN_REQUEST",
      message: "An open retest or refund request already exists for this campaign."
    };
  }

  // P1-3: Block cash refund requests on $0 promo_100 or admin_waiver orders (preserving retest requests)
  if (reqType === "refund") {
    const linkedOrder = entitlement.order_id
      ? await env.DB.prepare("SELECT id, provider, amount_cents, amount_usd FROM payment_orders WHERE id = ? LIMIT 1")
          .bind(entitlement.order_id)
          .first()
          .catch(() => null)
      : await env.DB.prepare(
          "SELECT id, provider, amount_cents, amount_usd FROM payment_orders WHERE campaign_id = ? ORDER BY created_at DESC LIMIT 1"
        )
          .bind(campaignId)
          .first()
          .catch(() => null);
    const linkedServEnt = await env.DB.prepare(
      `SELECT se.source_type, se.amount_cents
       FROM service_entitlements se
       LEFT JOIN entitlement_bindings eb ON eb.entitlement_id = se.id
       WHERE eb.campaign_id = ? OR (? IS NOT NULL AND se.order_id = ?)
       LIMIT 1`
    )
      .bind(campaignId, entitlement.order_id || null, entitlement.order_id || null)
      .first()
      .catch(() => null);

    const orderMinor =
      linkedOrder != null
        ? linkedOrder.amount_cents != null
          ? Number(linkedOrder.amount_cents)
          : Math.round(Number(linkedOrder.amount_usd || 0) * 100)
        : null;
    const isZeroOrNonCash =
      entitlement.source_type === "admin_waiver" ||
      String(linkedOrder?.provider || "").toLowerCase() === "promo_100" ||
      linkedServEnt?.source_type === "promo_100" ||
      (orderMinor !== null && orderMinor <= 0) ||
      (linkedServEnt && Number(linkedServEnt.amount_cents || 0) <= 0);

    if (isZeroOrNonCash) {
      return {
        ok: false,
        status: 400,
        code: "NON_REFUNDABLE_ZERO_ORDER",
        message:
          "Zero-amount promotional or admin-waived orders are not eligible for cash refunds. You may still submit a retest request."
      };
    }
  }

  const id = randomOpaqueToken("rrq_", 10);
  await env.DB.prepare(
    `INSERT INTO retest_refund_requests (
      id, campaign_id, order_id, user_id, request_type, state, reason, google_rejection_reason, policy_version, eligibility_note, idempotency_key
    ) VALUES (?, ?, ?, ?, ?, 'requested', ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      campaignId,
      entitlement.order_id || null,
      user.id,
      reqType,
      reason,
      rejectionReason,
      policyVersion,
      "Pending manual operations eligibility review",
      cleanIdem
    )
    .run();

  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "customer",
    eventType: `customer.${reqType}_requested`,
    targetId: id,
    ipAddress: clientIp,
    requestId,
    metadata: { campaign_id: campaignId, request_type: reqType, policy_version: policyVersion },
    outcome: "success"
  });

  const row = await env.DB.prepare("SELECT * FROM retest_refund_requests WHERE id = ? LIMIT 1").bind(id).first();
  return { ok: true, status: 201, request: row };
}

export async function handleCustomerSupport(env, user, method, body, { clientIp, requestId }) {
  if (method === "GET") {
    const ticketsRes = await env.DB.prepare(
      `SELECT t.*, c.app_name
       FROM v12b_support_tickets t
       LEFT JOIN campaigns c ON c.id = t.campaign_id
       WHERE t.user_id = ?
       ORDER BY t.updated_at DESC LIMIT 50`
    )
      .bind(user.id)
      .all();

    const ticketRows = ticketsRes.results || [];
    // SECURITY INVARIANT: Customer endpoint NEVER returns `internal_only` admin notes!
    // Batched IN (...) query (chunked at 80 IDs) eliminates N+1 D1 round-trips.
    const msgsByTicket = await fetchSupportMessagesByTicketIds(
      env,
      ticketRows.map((t) => t.id),
      { customerVisibleOnly: true }
    );
    const tickets = ticketRows.map((t) => ({
      id: t.id,
      campaign_id: t.campaign_id || null,
      order_id: t.order_id || null,
      app_name: t.app_name || null,
      category: t.category,
      priority: t.priority,
      subject: t.subject,
      state: t.state,
      created_at: t.created_at,
      updated_at: t.updated_at,
      messages: msgsByTicket.get(t.id) || []
    }));
    return { ok: true, status: 200, items: tickets, support_email: "support@gootester.com" };
  }

  const action = String(body?.action || "create").trim();
  if (action === "reply") {
    const ticketId = String(body?.ticket_id || "").trim();
    const message = String(body?.message || "").trim().slice(0, 4000);
    if (!ticketId || message.length < 2) {
      return { ok: false, status: 400, code: "INVALID_REPLY", message: "ticket_id and message are required." };
    }
    const ticket = await env.DB.prepare("SELECT * FROM v12b_support_tickets WHERE id = ? LIMIT 1").bind(ticketId).first();
    if (!ticket) return { ok: false, status: 404, code: "TICKET_NOT_FOUND", message: "Support ticket not found." };
    if (ticket.user_id !== user.id) return { ok: false, status: 403, code: "FORBIDDEN", message: "Access denied." };

    const msgId = randomOpaqueToken("smsg_", 10);
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO v12b_support_messages (id, ticket_id, author_user_id, author_role, author_alias, visibility, body)
         VALUES (?, ?, ?, 'customer', ?, 'customer_visible', ?)`
      ).bind(msgId, ticketId, user.id, user.name || "Developer", message),
      env.DB.prepare("UPDATE v12b_support_tickets SET state = 'waiting_ops', updated_at = datetime('now') WHERE id = ?").bind(ticketId)
    ]);

    const msgsRes = await env.DB.prepare(
      "SELECT id, ticket_id, author_role, author_alias, visibility, body, created_at FROM v12b_support_messages WHERE ticket_id = ? AND visibility = 'customer_visible' ORDER BY created_at ASC"
    )
      .bind(ticketId)
      .all();

    return {
      ok: true,
      status: 200,
      ticket: { ...ticket, state: "waiting_ops", messages: msgsRes.results || [] }
    };
  }

  // Create new ticket (supports optional campaign_id and/or unbound order_id per API18 / S14)
  const category = VALID_SUPPORT_CATEGORIES.has(String(body?.category || "")) ? String(body.category) : "other";
  const subject = String(body?.subject || "").trim().slice(0, 160);
  const message = String(body?.message || "").trim().slice(0, 4000);
  const campaignId = body?.campaign_id ? String(body.campaign_id).trim() : null;
  const orderId = body?.order_id ? String(body.order_id).trim() : null;

  if (subject.length < 4 || message.length < 10) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_SUPPORT_TICKET",
      message: "Subject (min 4 chars) and message (min 10 chars) are required."
    };
  }

  if (campaignId) {
    const camp = await env.DB.prepare("SELECT id, user_id FROM campaigns WHERE id = ? LIMIT 1").bind(campaignId).first();
    if (!camp || camp.user_id !== user.id) {
      return { ok: false, status: 403, code: "FORBIDDEN", message: "Referenced campaign does not belong to your account." };
    }
  }

  if (orderId) {
    const ord = await env.DB.prepare("SELECT id, user_id FROM payment_orders WHERE id = ? LIMIT 1").bind(orderId).first();
    if (!ord || ord.user_id !== user.id) {
      return { ok: false, status: 403, code: "FORBIDDEN", message: "Referenced order does not belong to your account." };
    }
  }

  const ticketId = randomOpaqueToken("tkt_", 10);
  const msgId = randomOpaqueToken("smsg_", 10);
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO v12b_support_tickets (id, user_id, campaign_id, order_id, category, priority, subject, state)
       VALUES (?, ?, ?, ?, ?, 'normal', ?, 'open')`
    ).bind(ticketId, user.id, campaignId, orderId, category, subject),
    env.DB.prepare(
      `INSERT INTO v12b_support_messages (id, ticket_id, author_user_id, author_role, author_alias, visibility, body)
       VALUES (?, ?, ?, 'customer', ?, 'customer_visible', ?)`
    ).bind(msgId, ticketId, user.id, user.name || "Developer", message)
  ]);

  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "customer",
    eventType: "customer.support_ticket_created",
    targetId: ticketId,
    ipAddress: clientIp,
    requestId,
    metadata: { category, campaign_id: campaignId, order_id: orderId },
    outcome: "success"
  });

  const created = await env.DB.prepare("SELECT * FROM v12b_support_tickets WHERE id = ? LIMIT 1").bind(ticketId).first();
  const msgsRes = await env.DB.prepare(
    "SELECT id, ticket_id, author_role, author_alias, visibility, body, created_at FROM v12b_support_messages WHERE ticket_id = ? AND visibility = 'customer_visible'"
  )
    .bind(ticketId)
    .all();

  return { ok: true, status: 201, ticket: { ...created, messages: msgsRes.results || [] } };
}

export async function handleCustomerAccountUpdate(env, user, body, { clientIp, requestId }) {
  const name = String(body?.name || "").trim().slice(0, 100);
  if (name.length < 1) {
    return { ok: false, status: 400, code: "INVALID_NAME", message: "Display name is required." };
  }
  await env.DB.prepare("UPDATE users SET name = ? WHERE id = ?").bind(name, user.id).run();
  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "customer",
    eventType: "customer.profile_updated",
    targetId: user.id,
    ipAddress: clientIp,
    requestId,
    outcome: "success"
  });
  return { ok: true, status: 200, user: { ...user, name } };
}

export async function recordSetupPreflightState(env, campaignId, { groupSavedAttested, countriesSavedAttested, preflightHttpStatus, preflightNote }) {
  const id = randomOpaqueToken("srw_", 10);
  await env.DB.prepare(
    `INSERT INTO campaign_setup_reviews (
      id, campaign_id, group_saved_attested, countries_saved_attested, preflight_http_status, preflight_checked_at, preflight_note, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(campaign_id) DO UPDATE SET
      group_saved_attested = COALESCE(excluded.group_saved_attested, campaign_setup_reviews.group_saved_attested),
      countries_saved_attested = COALESCE(excluded.countries_saved_attested, campaign_setup_reviews.countries_saved_attested),
      preflight_http_status = COALESCE(excluded.preflight_http_status, campaign_setup_reviews.preflight_http_status),
      preflight_checked_at = COALESCE(excluded.preflight_checked_at, campaign_setup_reviews.preflight_checked_at),
      preflight_note = COALESCE(excluded.preflight_note, campaign_setup_reviews.preflight_note),
      updated_at = datetime('now')`
  )
    .bind(
      id,
      campaignId,
      groupSavedAttested !== undefined ? (groupSavedAttested ? 1 : 0) : 0,
      countriesSavedAttested !== undefined ? (countriesSavedAttested ? 1 : 0) : 0,
      preflightHttpStatus ?? null,
      preflightHttpStatus !== undefined ? new Date().toISOString() : null,
      preflightNote ?? null
    )
    .run();
}

// ============================================================================
// Admin Operations Portal V12-B Handlers
// ============================================================================

export async function getAdminPipelineV12B(env, { stage = "", q = "", limit = 25, offset = 0 } = {}) {
  const safeLimit = Math.max(1, Math.min(50, Number(limit) || 25));
  const safeOffset = Math.max(0, Number(offset) || 0);
  const queryText = String(q || "").trim().toLowerCase();

  const [campsRes, entRes, ordersRes, setupRes, humanRes, decRes, usersRes, winRes, assignRes] = await Promise.all([
    env.DB.prepare("SELECT * FROM campaigns ORDER BY created_at DESC LIMIT 300").all(),
    env.DB.prepare("SELECT * FROM campaign_entitlements").all(),
    env.DB.prepare("SELECT * FROM payment_orders ORDER BY created_at DESC LIMIT 500").all(),
    env.DB.prepare("SELECT * FROM campaign_setup_reviews").all(),
    env.DB.prepare("SELECT * FROM human_tester_enrollments").all(),
    env.DB.prepare("SELECT * FROM google_play_decisions ORDER BY recorded_at DESC LIMIT 1000").all(),
    env.DB.prepare("SELECT id, email FROM users LIMIT 2000").all(),
    env.DB.prepare("SELECT * FROM service_windows ORDER BY attempt_no DESC LIMIT 1000").all().catch(() => ({ results: [] })),
    env.DB.prepare("SELECT * FROM tester_assignments WHERE ended_at IS NULL LIMIT 2000").all().catch(() => ({ results: [] }))
  ]);

  const entByCamp = new Map((entRes.results || []).map((e) => [e.campaign_id, e]));
  const latestOrderByCamp = new Map();
  for (const o of ordersRes.results || []) {
    if (o.campaign_id && !latestOrderByCamp.has(o.campaign_id)) latestOrderByCamp.set(o.campaign_id, o);
  }
  const setupByCamp = new Map((setupRes.results || []).map((s) => [s.campaign_id, s]));
  const humanByCamp = new Map();
  for (const h of humanRes.results || []) {
    if (!humanByCamp.has(h.campaign_id)) humanByCamp.set(h.campaign_id, []);
    humanByCamp.get(h.campaign_id).push(h);
  }
  const decByCamp = new Map();
  for (const d of decRes.results || []) {
    if (!decByCamp.has(d.campaign_id)) decByCamp.set(d.campaign_id, d);
  }
  const winByCamp = new Map();
  for (const w of winRes.results || []) {
    if (w.campaign_id && !winByCamp.has(w.campaign_id)) winByCamp.set(w.campaign_id, w);
  }
  const assignByCamp = new Map();
  for (const a of assignRes.results || []) {
    if (!assignByCamp.has(a.campaign_id)) assignByCamp.set(a.campaign_id, []);
    assignByCamp.get(a.campaign_id).push(a);
  }
  const emailByUser = new Map((usersRes.results || []).map((u) => [u.id, maskEmail(u.email)]));

  const stageCounts = {
    awaiting_payment: 0,
    setup_incomplete: 0,
    recruiting: 0,
    active_testing: 0,
    ready_for_play_apply: 0,
    review_hold: 0,
    completed: 0,
    paused: 0
  };

  const allSummaries = [];
  for (const c of campsRes.results || []) {
    const dto = deriveCampaignDimensions(c, {
      entitlement: entByCamp.get(c.id),
      latestOrder: latestOrderByCamp.get(c.id),
      setupReview: setupByCamp.get(c.id),
      humanEnrollments: humanByCamp.get(c.id) || [],
      latestDecision: decByCamp.get(c.id) || null,
      serviceWindow: winByCamp.get(c.id) || null,
      testerAssignments: assignByCamp.get(c.id) || []
    });
    dto.owner_email_masked = emailByUser.get(c.user_id) || "redacted";
    if (Object.prototype.hasOwnProperty.call(stageCounts, dto.service_state)) {
      stageCounts[dto.service_state] += 1;
    }
    if (stage && stage !== "all" && dto.service_state !== stage) continue;
    if (
      queryText &&
      !dto.app_name.toLowerCase().includes(queryText) &&
      !dto.app_package.toLowerCase().includes(queryText) &&
      !dto.id.toLowerCase().includes(queryText)
    ) {
      continue;
    }
    allSummaries.push(dto);
  }

  const pageItems = allSummaries.slice(safeOffset, safeOffset + safeLimit);
  return {
    ok: true,
    status: 200,
    stage_counts: stageCounts,
    page: {
      items: pageItems,
      total: allSummaries.length,
      limit: safeLimit,
      offset: safeOffset,
      next_cursor: safeOffset + safeLimit < allSummaries.length ? String(safeOffset + safeLimit) : null
    },
    as_of: new Date().toISOString()
  };
}

export async function getAdminOrdersV12B(
  env,
  { status = "", flow = "", binding_state = "", hold_state = "", q = "", limit = 25, offset = 0 } = {}
) {
  const safeLimit = Math.max(1, Math.min(50, Number(limit) || 25));
  const safeOffset = Math.max(0, Number(offset) || 0);
  const queryText = String(q || "").trim().toLowerCase();
  const flowFilter = String(flow || "").trim().toLowerCase();
  const bindFilter = String(binding_state || "").trim().toLowerCase();
  const holdFilter = String(hold_state || "").trim().toLowerCase();

  const [ordersRes, campEntRes, servEntRes, bindingsRes, receiptsRes, refundReqsRes] = await Promise.all([
    env.DB.prepare(
      `SELECT o.*, c.app_name, c.app_package
       FROM payment_orders o
       LEFT JOIN campaigns c ON c.id = o.campaign_id
       ORDER BY o.created_at DESC LIMIT 300`
    ).all(),
    env.DB.prepare("SELECT * FROM campaign_entitlements").all(),
    env.DB.prepare("SELECT * FROM service_entitlements").all().catch(() => ({ results: [] })),
    env.DB.prepare("SELECT * FROM entitlement_bindings").all().catch(() => ({ results: [] })),
    env.DB.prepare("SELECT * FROM order_settlement_receipts").all().catch(() => ({ results: [] })),
    env.DB.prepare("SELECT * FROM order_refund_requests ORDER BY created_at DESC LIMIT 200").all().catch(() => ({ results: [] }))
  ]);

  const entByCamp = new Map((campEntRes.results || []).map((e) => [e.campaign_id, e]));
  const servEntByOrder = new Map((servEntRes.results || []).map((e) => [e.order_id, e]));
  const bindByOrder = new Map((bindingsRes.results || []).map((b) => [b.order_id, b]));
  const receiptByOrder = new Map((receiptsRes.results || []).map((r) => [r.order_id, r]));
  const latestRefundByOrder = new Map();
  let openRefundRequestsCount = 0;
  for (const r of refundReqsRes.results || []) {
    if (!latestRefundByOrder.has(r.order_id)) latestRefundByOrder.set(r.order_id, r);
    if (["requested", "reviewing", "approved", "refund_pending"].includes(String(r.status || ""))) {
      openRefundRequestsCount += 1;
    }
  }

  let cashPaidMinor = 0; // live environment only
  let testCashPaidMinor = 0;
  let cashPaidCount = 0;
  let liveCashPaidCount = 0;
  let testCashPaidCount = 0;
  let promoCount = 0;
  let unboundAvailableCount = 0;
  let boundCount = 0;
  let heldCount = 0;
  let grantDelayedCount = 0;
  let reviewRequiredCount = 0;

  const enriched = (ordersRes.results || []).map((o) => {
    const campEnt = o.campaign_id ? entByCamp.get(o.campaign_id) || null : null;
    const servEnt = servEntByOrder.get(o.id) || null;
    const binding = bindByOrder.get(o.id) || null;
    const receipt = receiptByOrder.get(o.id) || null;
    const refundReq = latestRefundByOrder.get(o.id) || null;
    const base = buildOrderDto(o, campEnt || (servEnt ? { status: servEnt.state === "revoked" ? "refunded" : "active" } : null));
    const isPromo = String(o.provider || "").toLowerCase() === "promo_100";
    const orderFlow = o.order_flow === "purchase_first_v1" ? "purchase_first_v1" : "legacy_campaign";
    const effectiveBindState = binding || o.campaign_id ? "bound" : servEnt ? "unbound" : "none";
    const effectiveHoldState = servEnt?.hold_state || o.refund_hold_state || "none";
    const ageSec = o.created_at ? Math.max(0, Math.floor((Date.now() - Date.parse(o.created_at)) / 1000)) : null;

    if (base.provider_state === "paid") {
      if (isPromo || Number(base.amount_minor || 0) <= 0) {
        promoCount += 1;
      } else {
        cashPaidCount += 1;
        if (base.environment === "live") {
          liveCashPaidCount += 1;
          cashPaidMinor += Number(base.amount_minor || 0);
        } else {
          testCashPaidCount += 1;
          testCashPaidMinor += Number(base.amount_minor || 0);
        }
      }
    }
    if (servEnt?.state === "available" && effectiveHoldState === "none") unboundAvailableCount += 1;
    if (effectiveBindState === "bound") boundCount += 1;
    if (effectiveHoldState !== "none") heldCount += 1;
    if (receipt && !servEnt) grantDelayedCount += 1;
    if (base.provider_state === "review_required" || base.reconciliation_state === "review_required") reviewRequiredCount += 1;

    return {
      ...base,
      order_flow: orderFlow,
      is_promo: isPromo,
      service_entitlement_id: servEnt?.id || null,
      service_entitlement_state: servEnt?.state || null,
      binding_state: effectiveBindState,
      binding_id: binding?.id || null,
      hold_state: effectiveHoldState,
      hold_reason: servEnt?.hold_reason || null,
      settlement_receipt_id: receipt?.id || null,
      refund_request_id: refundReq?.id || null,
      refund_request_status: refundReq?.status || null,
      refund_request_amount_cents:
        refundReq?.approved_amount_cents ?? refundReq?.requested_amount_cents ?? null,
      refund_request_reason: refundReq?.reason || null,
      refund_request_decided_at: refundReq?.decided_at || null,
      order_refund_request: refundReq
        ? {
            id: refundReq.id,
            status: refundReq.status,
            requested_amount_cents: refundReq.requested_amount_cents ?? null,
            approved_amount_cents: refundReq.approved_amount_cents ?? null,
            reason: refundReq.reason,
            decision_reason: refundReq.decision_reason || null,
            decided_at: refundReq.decided_at || null,
            provider_refund_id: refundReq.provider_refund_id || null,
            created_at: refundReq.created_at
          }
        : null,
      order_age_seconds: Number.isFinite(ageSec) ? ageSec : null
    };
  });

  const filtered = enriched.filter((dto) => {
    if (status && status !== "all" && dto.provider_state !== status && dto.reconciliation_state !== status) {
      return false;
    }
    if (flowFilter && flowFilter !== "all" && dto.order_flow !== flowFilter) {
      return false;
    }
    if (bindFilter && bindFilter !== "all" && dto.binding_state !== bindFilter) {
      return false;
    }
    if (holdFilter && holdFilter !== "all" && dto.hold_state !== holdFilter) {
      return false;
    }
    if (
      queryText &&
      !dto.id.toLowerCase().includes(queryText) &&
      !(dto.app_name || "").toLowerCase().includes(queryText) &&
      !(dto.app_package || "").toLowerCase().includes(queryText) &&
      !(dto.service_entitlement_id || "").toLowerCase().includes(queryText)
    ) {
      return false;
    }
    return true;
  });

  return {
    ok: true,
    status: 200,
    backlog_summary: {
      cash_paid_orders: cashPaidCount,
      live_cash_paid_orders: liveCashPaidCount,
      test_cash_paid_orders: testCashPaidCount,
      cash_paid_minor: cashPaidMinor,
      live_cash_paid_minor: cashPaidMinor,
      test_cash_paid_minor: testCashPaidMinor,
      promo_zero_orders: promoCount,
      unbound_available_liabilities: unboundAvailableCount,
      bound_orders: boundCount,
      held_or_disputed_orders: heldCount,
      verified_without_grant_count: grantDelayedCount,
      review_required_orders: reviewRequiredCount,
      open_refund_requests_count: openRefundRequestsCount
    },
    page: {
      items: filtered.slice(safeOffset, safeOffset + safeLimit),
      total: filtered.length,
      limit: safeLimit,
      offset: safeOffset,
      next_cursor: safeOffset + safeLimit < filtered.length ? String(safeOffset + safeLimit) : null
    },
    as_of: new Date().toISOString()
  };
}

export async function handleAdminSetupQueue(env, adminUser, request, method, body, { fetchFn, clientIp, requestId }) {
  if (method === "GET") {
    const res = await env.DB.prepare(
      `SELECT c.id AS campaign_id, c.app_name, c.app_package, c.play_optin_url, c.plan_tier, c.status,
              sr.group_saved_attested, sr.countries_saved_attested, sr.preflight_http_status,
              sr.preflight_checked_at, sr.preflight_note, sr.admin_review_state, sr.admin_review_note, sr.reviewed_at,
              e.source_type AS entitlement_source, e.status AS entitlement_status
       FROM campaigns c
       LEFT JOIN campaign_setup_reviews sr ON sr.campaign_id = c.id
       LEFT JOIN campaign_entitlements e ON e.campaign_id = c.id
       WHERE e.status = 'active' OR sr.id IS NOT NULL
       ORDER BY COALESCE(sr.updated_at, c.created_at) DESC LIMIT 100`
    ).all();
    return { ok: true, status: 200, items: res.results || [], as_of: new Date().toISOString() };
  }

  const stepUp = await verifyAdminStepUp(env, adminUser, request, { consume: true, fetchFn });
  if (!stepUp.ok) return stepUp;

  const campaignId = String(body?.campaign_id || "").trim();
  const decision = String(body?.decision || "").trim();
  const note = String(body?.note || "").trim().slice(0, 1000);
  if (!campaignId || !["accepted", "changes_requested", "pending"].includes(decision)) {
    return { ok: false, status: 400, code: "INVALID_SETUP_REVIEW", message: "campaign_id and valid decision are required." };
  }
  const camp = await env.DB.prepare("SELECT id, play_optin_url FROM campaigns WHERE id = ? LIMIT 1").bind(campaignId).first();
  if (!camp) return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", message: "Campaign not found." };
  if (decision === "accepted" && !camp.play_optin_url) {
    return { ok: false, status: 400, code: "SETUP_URL_MISSING", message: "Cannot accept setup without a configured Play opt-in URL." };
  }
  if (decision === "changes_requested" && note.length < 5) {
    return { ok: false, status: 400, code: "REASON_REQUIRED", message: "Provide a clear reason when requesting customer setup changes." };
  }

  const id = randomOpaqueToken("srw_", 10);
  const setupStmts = [
    env.DB.prepare(
      `INSERT INTO campaign_setup_reviews (id, campaign_id, group_saved_attested, admin_review_state, admin_review_note, reviewed_by_user_id, reviewed_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
       ON CONFLICT(campaign_id) DO UPDATE SET
         admin_review_state = excluded.admin_review_state,
         admin_review_note = excluded.admin_review_note,
         reviewed_by_user_id = excluded.reviewed_by_user_id,
         reviewed_at = datetime('now'),
         updated_at = datetime('now')`
    ).bind(id, campaignId, decision === "accepted" ? 1 : 0, decision, note || null, adminUser.id)
  ];

  if (decision === "accepted") {
    setupStmts.push(
      env.DB.prepare(
        `UPDATE campaigns
         SET setup_state = 'ready_for_recruitment',
             delivery_state = CASE
               WHEN delivery_state IN ('draft', 'blocked_capacity') OR delivery_state IS NULL THEN 'recruiting'
               ELSE delivery_state
             END,
             status = CASE
               WHEN status NOT IN ('completed', 'archived', 'paused') THEN 'active'
               ELSE status
             END,
             revision = revision + 1,
             updated_at = datetime('now')
         WHERE id = ?`
      ).bind(campaignId)
    );
  } else if (decision === "changes_requested") {
    setupStmts.push(
      env.DB.prepare(
        `UPDATE campaigns
         SET setup_state = 'review_required',
             revision = revision + 1,
             updated_at = datetime('now')
         WHERE id = ?`
      ).bind(campaignId)
    );
  } else if (decision === "pending") {
    setupStmts.push(
      env.DB.prepare(
        `UPDATE campaigns
         SET setup_state = CASE WHEN group_confirmed = 1 THEN 'attested' ELSE setup_state END,
             revision = revision + 1,
             updated_at = datetime('now')
         WHERE id = ?`
      ).bind(campaignId)
    );
  }

  await env.DB.batch(setupStmts);

  await writeRedactedAuditLog(env, {
    userId: adminUser.id,
    actorType: "admin",
    eventType: "admin.setup_reviewed",
    targetId: campaignId,
    ipAddress: clientIp,
    requestId,
    metadata: { decision, note, stepup_method: stepUp.method },
    outcome: "success"
  });

  return {
    ok: true,
    status: 200,
    campaign_id: campaignId,
    admin_review_state: decision,
    setup_state: decision === "accepted" ? "ready_for_recruitment" : decision === "changes_requested" ? "review_required" : "attested"
  };
}

export async function handleAdminTesters(env, adminUser, request, method, body, { fetchFn, clientIp, requestId }) {
  if (method === "GET") {
    const [profilesRes, activeRes] = await Promise.all([
      env.DB.prepare("SELECT * FROM tester_registry ORDER BY created_at DESC LIMIT 200").all(),
      env.DB.prepare(
        `SELECT participant_ref, COUNT(*) AS cnt
         FROM human_tester_enrollments
         WHERE enrollment_status IN ('assigned', 'opted_in_reported', 'opted_in_verified')
         GROUP BY participant_ref`
      ).all()
    ]);

    const activeMap = new Map((activeRes.results || []).map((r) => [r.participant_ref, Number(r.cnt || 0)]));
    const items = (profilesRes.results || []).map((p) => ({
      id: p.id,
      participant_ref: p.participant_ref,
      display_alias: p.display_alias,
      consent_status: p.consent_status,
      consent_recorded_at: p.consent_recorded_at || null,
      availability_status: p.availability_status,
      active_assignments_count: activeMap.get(p.participant_ref) || 0,
      max_concurrent_assignments: Number(p.max_concurrent_assignments || 3),
      android_version_observed: p.android_version_observed || null,
      device_class_label: p.device_class_label || null,
      created_at: p.created_at
    }));

    const consentedCount = items.filter((i) => i.consent_status === "consented").length;
    const availableCount = items.filter(
      (i) => i.consent_status === "consented" && i.availability_status === "available" && i.active_assignments_count < i.max_concurrent_assignments
    ).length;
    const withdrawnCount = items.filter(
      (i) => i.consent_status === "withdrawn" || i.availability_status === "paused" || i.availability_status === "inactive"
    ).length;
    const capacitySummary = {
      total: items.length,
      total_registered: items.length,
      consented: consentedCount,
      available: availableCount,
      consented_available: availableCount,
      at_capacity: items.filter((i) => i.active_assignments_count >= i.max_concurrent_assignments).length,
      withdrawn: withdrawnCount,
      withdrawn_consent: items.filter((i) => i.consent_status === "withdrawn").length
    };

    return { ok: true, status: 200, items, capacity_summary: capacitySummary, as_of: new Date().toISOString() };
  }

  const stepUp = await verifyAdminStepUp(env, adminUser, request, { consume: true, fetchFn });
  if (!stepUp.ok) return stepUp;

  const action = String(body?.action || "").trim();
  if (action === "upsert_profile" || action === "register") {
    const participantRef = String(body?.participant_ref || "").trim().slice(0, 64);
    const displayAlias = String(body?.display_alias || body?.pseudonym_alias || "").trim().slice(0, 64);
    const consentStatus = ["consented", "pending", "withdrawn"].includes(String(body?.consent_status))
      ? String(body.consent_status)
      : "pending";
    const availabilityStatus = ["available", "at_capacity", "paused", "inactive"].includes(String(body?.availability_status))
      ? String(body.availability_status)
      : "available";
    const maxConcurrent = Math.max(1, Math.min(20, Number(body?.max_concurrent_assignments ?? body?.capacity_limit) || 3));
    const androidVersion = body?.android_version_observed ? String(body.android_version_observed).slice(0, 32) : null;
    const deviceClassLabel = body?.device_class_label ? String(body.device_class_label).slice(0, 64) : null;

    if (!participantRef || !displayAlias) {
      return { ok: false, status: 400, code: "INVALID_TESTER_PROFILE", message: "participant_ref and display_alias are required." };
    }

    const regionParse = parseAdminTesterIso2Regions(body);
    if (!regionParse.ok) {
      return { ok: false, status: regionParse.status, code: regionParse.code, message: regionParse.message };
    }
    const regionsArr = regionParse.regions;

    const existingReg = await env.DB.prepare("SELECT id FROM tester_registry WHERE participant_ref = ? LIMIT 1")
      .bind(participantRef)
      .first()
      .catch(() => null);
    const canonicalId = existingReg?.id || (action === "register" ? participantRef : randomOpaqueToken("hst_", 10));
    const nowTs = new Date().toISOString();
    const consentRecordedAt = consentStatus === "consented" ? nowTs : null;

    await env.DB.prepare(
      `INSERT INTO tester_registry (
        id, participant_ref, display_alias, consent_status, consent_recorded_at, availability_status, max_concurrent_assignments, android_version_observed, device_class_label, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(participant_ref) DO UPDATE SET
        display_alias = excluded.display_alias,
        consent_status = excluded.consent_status,
        consent_recorded_at = COALESCE(excluded.consent_recorded_at, tester_registry.consent_recorded_at),
        availability_status = excluded.availability_status,
        max_concurrent_assignments = excluded.max_concurrent_assignments,
        android_version_observed = excluded.android_version_observed,
        device_class_label = excluded.device_class_label,
        updated_at = datetime('now')`
    )
      .bind(
        canonicalId,
        participantRef,
        displayAlias,
        consentStatus,
        consentRecordedAt,
        availabilityStatus,
        maxConcurrent,
        androidVersion,
        deviceClassLabel
      )
      .run();

    // Unify split-brain mirror: BOTH 'register' AND 'upsert_profile' mirror into canonical Rev 2 `testers`
    // with validated ISO-2 country codes so testers added via either action count toward checkout capacity!
    try {
      const rev2Status =
        availabilityStatus === "available"
          ? "active"
          : availabilityStatus === "paused" || availabilityStatus === "at_capacity"
            ? "paused"
            : "withdrawn";
      const rev2Consent =
        consentStatus === "consented" ? "consented" : consentStatus === "withdrawn" ? "revoked" : "pending";
      await env.DB.prepare(
        `INSERT INTO testers (
           id, pseudonym_alias, status, consent_state, consent_version, consented_at,
           identity_verified, regions_json, device_class, capacity_limit, provenance, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 'operator_verified', ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           pseudonym_alias = excluded.pseudonym_alias,
           status = excluded.status,
           consent_state = excluded.consent_state,
           consented_at = COALESCE(excluded.consented_at, testers.consented_at),
           regions_json = CASE WHEN ? = 1 THEN excluded.regions_json ELSE testers.regions_json END,
           device_class = COALESCE(excluded.device_class, testers.device_class),
           capacity_limit = excluded.capacity_limit,
           updated_at = excluded.updated_at`
      )
        .bind(
          canonicalId,
          displayAlias,
          rev2Status,
          rev2Consent,
          TERMS_VERSION_CURRENT,
          consentRecordedAt,
          JSON.stringify(regionsArr),
          deviceClassLabel || "android_phone",
          maxConcurrent,
          nowTs,
          nowTs,
          regionParse.explicit ? 1 : 0
        )
        .run();
    } catch {
      // graceful fallback if Rev 2 testers table unavailable
    }

    await writeRedactedAuditLog(env, {
      userId: adminUser.id,
      actorType: "admin",
      eventType: action === "register" ? "admin.tester_registered" : "admin.tester_profile_saved",
      targetId: participantRef,
      ipAddress: clientIp,
      requestId,
      metadata: {
        consent_status: consentStatus,
        availability_status: availabilityStatus,
        tester_id: canonicalId,
        regions: regionsArr
      },
      outcome: "success"
    });
    return {
      ok: true,
      status: action === "register" ? 201 : 200,
      id: canonicalId,
      tester_id: canonicalId,
      participant_ref: participantRef,
      regions: regionsArr
    };
  }

  if (action === "assign_to_campaign" || action === "assign") {
    const campaignId = String(body?.campaign_id || "").trim();
    const lookupRef = String(body?.participant_ref || body?.tester_id || "").trim();
    const reason = String(body?.reason || "").trim().slice(0, 240);
    if (!campaignId || !lookupRef || reason.length < 4) {
      return { ok: false, status: 400, code: "INVALID_ASSIGNMENT", message: "campaign_id, participant_ref/tester_id, and reason (min 4 chars) are required." };
    }
    const campRow = await env.DB.prepare("SELECT id FROM campaigns WHERE id = ? LIMIT 1").bind(campaignId).first();
    if (!campRow) {
      return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", message: "Campaign not found." };
    }

    const [profile, rev2Tester] = await Promise.all([
      env.DB.prepare("SELECT * FROM tester_registry WHERE participant_ref = ? OR id = ? LIMIT 1")
        .bind(lookupRef, lookupRef)
        .first()
        .catch(() => null),
      env.DB.prepare("SELECT * FROM testers WHERE id = ? LIMIT 1")
        .bind(lookupRef)
        .first()
        .catch(() => null)
    ]);
    if (!profile && !rev2Tester) {
      return { ok: false, status: 404, code: "TESTER_NOT_FOUND", message: "Tester profile not found." };
    }

    const isConsented = profile
      ? profile.consent_status === "consented"
      : rev2Tester.consent_state === "consented" && Boolean(rev2Tester.consented_at);
    if (!isConsented) {
      return { ok: false, status: 409, code: "CONSENT_REQUIRED", message: "Cannot assign a tester whose consent is not confirmed." };
    }
    const isAvailable = profile
      ? profile.availability_status === "available"
      : rev2Tester.status === "active";
    if (!isAvailable) {
      return { ok: false, status: 409, code: "TESTER_UNAVAILABLE", message: "Tester is currently unavailable for assignment." };
    }

    const resolvedParticipantRef = profile?.participant_ref || rev2Tester.id;
    const maxConcurrent = Number(profile?.max_concurrent_assignments ?? rev2Tester?.capacity_limit ?? 3);
    const consentRecordedAt = profile?.consent_recorded_at || rev2Tester?.consented_at || new Date().toISOString();

    const [legacyCountRow, rev2CountRow] = await Promise.all([
      env.DB.prepare(
        "SELECT COUNT(*) AS cnt FROM human_tester_enrollments WHERE participant_ref = ? AND enrollment_status IN ('assigned', 'opted_in_reported', 'opted_in_verified')"
      )
        .bind(resolvedParticipantRef)
        .first()
        .catch(() => ({ cnt: 0 })),
      rev2Tester
        ? env.DB.prepare(
            "SELECT COUNT(*) AS cnt FROM tester_assignments WHERE tester_id = ? AND ended_at IS NULL AND state IN ('invited', 'accepted', 'opt_in_reported', 'active_observed', 'review_required')"
          )
            .bind(rev2Tester.id)
            .first()
            .catch(() => ({ cnt: 0 }))
        : Promise.resolve({ cnt: 0 })
    ]);
    const currentLoad = Math.max(Number(legacyCountRow?.cnt || 0), Number(rev2CountRow?.cnt || 0));
    if (currentLoad >= maxConcurrent) {
      return { ok: false, status: 409, code: "TESTER_AT_CAPACITY", message: "Tester is already at maximum concurrent campaign capacity." };
    }

    const enrollId = randomOpaqueToken("hte_", 10);
    let insertedLegacy = false;
    try {
      await env.DB.prepare(
        `INSERT INTO human_tester_enrollments (id, campaign_id, participant_ref, consent_recorded_at, enrollment_status, provenance)
         VALUES (?, ?, ?, ?, 'assigned', 'human_attested')`
      )
        .bind(enrollId, campaignId, resolvedParticipantRef, consentRecordedAt)
        .run();
      insertedLegacy = true;
    } catch {
      return { ok: false, status: 409, code: "ALREADY_ASSIGNED", message: "Tester is already assigned to this campaign." };
    }

    let rev2AssignmentId = null;
    if (rev2Tester) {
      try {
        const latestWin = await env.DB.prepare(
          "SELECT id, attempt_no FROM service_windows WHERE campaign_id = ? ORDER BY attempt_no DESC LIMIT 1"
        )
          .bind(campaignId)
          .first()
          .catch(() => null);
        const attemptNo = Number(latestWin?.attempt_no || 1);
        const assignId = randomOpaqueToken("tasg_", 10);
        const nowTs = new Date().toISOString();
        await env.DB.prepare(
          `INSERT OR IGNORE INTO tester_assignments (
             id, campaign_id, service_window_id, attempt_no, tester_id, pseudonym_alias,
             state, assigned_by, assigned_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, 'invited', ?, ?, ?)`
        )
          .bind(
            assignId,
            campaignId,
            latestWin?.id || null,
            attemptNo,
            rev2Tester.id,
            rev2Tester.pseudonym_alias || profile?.display_alias || resolvedParticipantRef,
            adminUser.id,
            nowTs,
            nowTs
          )
          .run();
        rev2AssignmentId = assignId;
      } catch {
        // non-fatal mirror into tester_assignments
      }
    }

    if (insertedLegacy || rev2AssignmentId) {
      await syncCampaignProgressCounters(env, campaignId).catch(() => {});
    }

    await writeRedactedAuditLog(env, {
      userId: adminUser.id,
      actorType: "admin",
      eventType: "admin.tester_assigned",
      targetId: campaignId,
      ipAddress: clientIp,
      requestId,
      metadata: { participant_ref: resolvedParticipantRef, tester_id: rev2Tester?.id || profile?.id || null, reason },
      outcome: "success"
    });
    return {
      ok: true,
      status: 201,
      enrollment_id: enrollId,
      assignment_id: rev2AssignmentId,
      participant_ref: resolvedParticipantRef,
      tester_id: rev2Tester?.id || profile?.id || resolvedParticipantRef
    };
  }

  if (action === "withdraw_consent") {
    const targetRef = String(body?.tester_id || body?.participant_ref || "").trim();
    const reason = String(body?.reason || "").trim().slice(0, 240);
    if (!targetRef || reason.length < 4) {
      return { ok: false, status: 400, code: "INVALID_WITHDRAWAL", message: "tester_id/participant_ref and reason (min 4 chars) are required." };
    }

    const regUpd = await env.DB.prepare(
      `UPDATE tester_registry
       SET consent_status = 'withdrawn', availability_status = 'inactive', updated_at = datetime('now')
       WHERE id = ? OR participant_ref = ?`
    )
      .bind(targetRef, targetRef)
      .run()
      .catch(() => ({ meta: { changes: 0 } }));
    const rev2Upd = await env.DB.prepare(
      `UPDATE testers
       SET consent_state = 'revoked', status = 'withdrawn', updated_at = datetime('now')
       WHERE id = ?`
    )
      .bind(targetRef)
      .run()
      .catch(() => ({ meta: { changes: 0 } }));

    const totalChanged =
      Number(regUpd?.meta?.changes ?? regUpd?.changes ?? 0) +
      Number(rev2Upd?.meta?.changes ?? rev2Upd?.changes ?? 0);
    if (totalChanged === 0) {
      return { ok: false, status: 404, code: "TESTER_NOT_FOUND", message: "Tester profile not found." };
    }

    await writeRedactedAuditLog(env, {
      userId: adminUser.id,
      actorType: "admin",
      eventType: "admin.tester_consent_withdrawn",
      targetId: targetRef,
      ipAddress: clientIp,
      requestId,
      metadata: { reason },
      outcome: "success"
    });
    return { ok: true, status: 200, tester_id: targetRef, consent_status: "withdrawn" };
  }

  if (action === "record_enrollment_status") {
    const enrollmentId = String(body?.enrollment_id || "").trim();
    const rawNextStatus = String(body?.enrollment_status ?? body?.status ?? "").trim();
    const isShorthandVerifiedOptIn = ["opted_in", "verified", "active"].includes(rawNextStatus);
    const nextStatus = isShorthandVerifiedOptIn ? "opted_in_verified" : rawNextStatus;
    const reason = String(body?.reason || "").trim().slice(0, 240);
    const evidenceRef = typeof body?.evidence_ref === "string" && body.evidence_ref.trim() ? body.evidence_ref.trim().slice(0, 240) : null;
    if (!enrollmentId || !["assigned", "opted_in_reported", "opted_in_verified", "dropped"].includes(nextStatus) || reason.length < 4) {
      return { ok: false, status: 400, code: "INVALID_ENROLLMENT_UPDATE", message: "enrollment_id, valid enrollment_status, and reason are required." };
    }
    const existingEnroll = await env.DB.prepare(
      "SELECT id, campaign_id, participant_ref, consent_recorded_at, provenance FROM human_tester_enrollments WHERE id = ? LIMIT 1"
    )
      .bind(enrollmentId)
      .first();
    if (!existingEnroll) {
      return { ok: false, status: 404, code: "ENROLLMENT_NOT_FOUND", message: "Enrollment record not found." };
    }
    const nowTs = new Date().toISOString();
    await env.DB.prepare(
      "UPDATE human_tester_enrollments SET enrollment_status = ?, evidence_ref = COALESCE(?, evidence_ref), recorded_at = ? WHERE id = ?"
    )
      .bind(nextStatus, evidenceRef, nowTs, enrollmentId)
      .run();

    // Wave 2: Mirror verified/reported opt-ins (and drops) into canonical Rev 2 `tester_assignments` +
    // `tester_optin_events` (`source = 'operator_observed'`) so `computeHumanSummaryDTO` stays in sync!
    let mirroredAssignmentId = null;
    let mirroredOptInEventId = null;
    if (nextStatus !== "assigned") {
      try {
        const regProfile = await env.DB.prepare(
          "SELECT id, participant_ref, display_alias, consent_recorded_at, device_class_label, max_concurrent_assignments FROM tester_registry WHERE participant_ref = ? OR id = ? LIMIT 1"
        )
          .bind(existingEnroll.participant_ref, existingEnroll.participant_ref)
          .first()
          .catch(() => null);

        const preferredTesterId = regProfile?.id || existingEnroll.participant_ref;
        let rev2Tester = await env.DB.prepare(
          "SELECT id, pseudonym_alias FROM testers WHERE id = ? OR id = ? LIMIT 1"
        )
          .bind(preferredTesterId, existingEnroll.participant_ref)
          .first()
          .catch(() => null);

        if (!rev2Tester) {
          const fallbackAlias = regProfile?.display_alias || existingEnroll.participant_ref;
          const consentAt = regProfile?.consent_recorded_at || existingEnroll.consent_recorded_at || nowTs;
          await env.DB.prepare(
            `INSERT OR IGNORE INTO testers (
               id, pseudonym_alias, status, consent_state, consent_version, consented_at,
               identity_verified, regions_json, device_class, capacity_limit, provenance, created_at, updated_at
             ) VALUES (?, ?, 'active', 'consented', ?, ?, 1, '["US"]', ?, ?, 'operator_verified', ?, ?)`
          )
            .bind(
              preferredTesterId,
              fallbackAlias,
              TERMS_VERSION_CURRENT,
              consentAt,
              regProfile?.device_class_label || "android_phone",
              Number(regProfile?.max_concurrent_assignments || 3),
              nowTs,
              nowTs
            )
            .run();
          rev2Tester = await env.DB.prepare("SELECT id, pseudonym_alias FROM testers WHERE id = ? LIMIT 1")
            .bind(preferredTesterId)
            .first()
            .catch(() => null);
        }

        if (rev2Tester) {
          let matchedAssign = await env.DB.prepare(
            `SELECT id FROM tester_assignments
             WHERE campaign_id = ? AND (tester_id = ? OR tester_id = ? OR pseudonym_alias = ?)
             ORDER BY attempt_no DESC, assigned_at DESC LIMIT 1`
          )
            .bind(
              existingEnroll.campaign_id,
              rev2Tester.id,
              existingEnroll.participant_ref,
              rev2Tester.pseudonym_alias || existingEnroll.participant_ref
            )
            .first()
            .catch(() => null);

          if (!matchedAssign) {
            const latestWin = await env.DB.prepare(
              "SELECT id, attempt_no FROM service_windows WHERE campaign_id = ? ORDER BY attempt_no DESC LIMIT 1"
            )
              .bind(existingEnroll.campaign_id)
              .first()
              .catch(() => null);
            const attemptNo = Number(latestWin?.attempt_no || 1);
            const newAssignId = randomOpaqueToken("tasg_", 10);
            await env.DB.prepare(
              `INSERT OR IGNORE INTO tester_assignments (
                 id, campaign_id, service_window_id, attempt_no, tester_id, pseudonym_alias,
                 state, assigned_by, assigned_at, updated_at
               ) VALUES (?, ?, ?, ?, ?, ?, 'invited', ?, ?, ?)`
            )
              .bind(
                newAssignId,
                existingEnroll.campaign_id,
                latestWin?.id || null,
                attemptNo,
                rev2Tester.id,
                rev2Tester.pseudonym_alias || existingEnroll.participant_ref,
                adminUser.id,
                nowTs,
                nowTs
              )
              .run();
            matchedAssign = await env.DB.prepare(
              `SELECT id FROM tester_assignments
               WHERE campaign_id = ? AND attempt_no = ? AND tester_id = ?
               LIMIT 1`
            )
              .bind(existingEnroll.campaign_id, attemptNo, rev2Tester.id)
              .first()
              .catch(() => null);
          }

          if (matchedAssign) {
            mirroredAssignmentId = matchedAssign.id;
            const isOptOut = nextStatus === "dropped";
            const isVerified = nextStatus === "opted_in_verified";
            const obsRes = await recordTesterObservation(
              env,
              adminUser,
              {
                assignment_id: matchedAssign.id,
                event_type: isOptOut ? "opt_out" : "opt_in",
                observed_at: nowTs,
                source: "operator_observed",
                verification_state: isOptOut ? "reviewed" : isVerified ? "verified_source" : "reported",
                provenance: isVerified ? "operator_verified" : "tester_attested",
                evidence_ref: evidenceRef || `ops_enroll_${existingEnroll.id}`,
                notes: reason
              },
              { clientIp, requestId }
            );
            if (obsRes?.ok && obsRes.event?.id) {
              mirroredOptInEventId = obsRes.event.id;
            }
          }
        }
      } catch {
        // Non-fatal mirror into Rev 2 tester_assignments / tester_optin_events
      }
    }

    await syncCampaignProgressCounters(env, existingEnroll.campaign_id).catch(() => {});
    await writeRedactedAuditLog(env, {
      userId: adminUser.id,
      actorType: "admin",
      eventType: "admin.enrollment_status_recorded",
      targetId: enrollmentId,
      ipAddress: clientIp,
      requestId,
      metadata: {
        enrollment_status: nextStatus,
        assignment_id: mirroredAssignmentId,
        optin_event_id: mirroredOptInEventId,
        reason,
        evidence_ref: evidenceRef
      },
      outcome: "success"
    });
    return {
      ok: true,
      status: 200,
      enrollment_id: enrollmentId,
      enrollment_status: nextStatus,
      assignment_id: mirroredAssignmentId,
      optin_event_id: mirroredOptInEventId
    };
  }

  return { ok: false, status: 400, code: "UNSUPPORTED_TESTER_ACTION", message: `Unsupported tester action '${action}'.` };
}

export async function handleAdminActivity(env, adminUser, request, method, body, { campaignId = "", limit = 30, offset = 0, fetchFn, clientIp, requestId }) {
  if (method === "GET") {
    const safeLimit = Math.max(1, Math.min(50, Number(limit) || 30));
    const safeOffset = Math.max(0, Number(offset) || 0);
    const campFilter = String(campaignId || "").trim();

    const [runsRes, humanRes, fbRes, auditRes, quarRes] = await Promise.all([
      campFilter
        ? env.DB.prepare("SELECT * FROM qa_runs WHERE campaign_id = ? ORDER BY started_at DESC LIMIT ? OFFSET ?").bind(campFilter, safeLimit, safeOffset).all()
        : env.DB.prepare("SELECT * FROM qa_runs ORDER BY started_at DESC LIMIT ? OFFSET ?").bind(safeLimit, safeOffset).all(),
      campFilter
        ? env.DB.prepare("SELECT * FROM human_tester_enrollments WHERE campaign_id = ? ORDER BY recorded_at DESC LIMIT ? OFFSET ?").bind(campFilter, safeLimit, safeOffset).all()
        : env.DB.prepare("SELECT * FROM human_tester_enrollments ORDER BY recorded_at DESC LIMIT ? OFFSET ?").bind(safeLimit, safeOffset).all(),
      campFilter
        ? env.DB.prepare("SELECT * FROM v12b_tester_feedback WHERE campaign_id = ? ORDER BY observed_at DESC LIMIT ? OFFSET ?").bind(campFilter, safeLimit, safeOffset).all()
        : env.DB.prepare("SELECT * FROM v12b_tester_feedback ORDER BY observed_at DESC LIMIT ? OFFSET ?").bind(safeLimit, safeOffset).all(),
      env.DB.prepare("SELECT id, created_at, user_id, actor_type, event_type, target_id, outcome, request_id, metadata_json FROM audit_logs ORDER BY created_at DESC LIMIT ? OFFSET ?")
        .bind(safeLimit, safeOffset)
        .all(),
      env.DB.prepare("SELECT * FROM legacy_quarantine ORDER BY quarantined_at DESC LIMIT ? OFFSET ?")
        .bind(safeLimit, safeOffset)
        .all()
    ]);

    return {
      ok: true,
      status: 200,
      qa_runs: runsRes.results || [],
      human_enrollments: humanRes.results || [],
      feedback: fbRes.results || [],
      audit_logs: auditRes.results || [],
      legacy_quarantine: quarRes.results || [],
      pagination: { limit: safeLimit, offset: safeOffset },
      as_of: new Date().toISOString()
    };
  }

  const stepUp = await verifyAdminStepUp(env, adminUser, request, { consume: true, fetchFn });
  if (!stepUp.ok) return stepUp;

  const action = String(body?.action || "").trim();
  if (action === "add_feedback") {
    const cid = String(body?.campaign_id || "").trim();
    const alias = String(body?.participant_alias || "").trim().slice(0, 64);
    const fbBody = String(body?.body || "").trim().slice(0, 2000);
    const severity = VALID_FEEDBACK_SEVERITIES.has(String(body?.severity)) ? String(body.severity) : "info";
    const category = VALID_FEEDBACK_CATEGORIES.has(String(body?.category)) ? String(body.category) : "general";
    if (!cid || !alias || fbBody.length < 5) {
      return { ok: false, status: 400, code: "INVALID_FEEDBACK", message: "campaign_id, participant_alias, and body (min 5 chars) are required." };
    }
    const id = randomOpaqueToken("tfb_", 10);
    await env.DB.prepare(
      `INSERT INTO v12b_tester_feedback (id, campaign_id, release_id, participant_alias, severity, category, body, provenance, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'ops_verified', 'open')`
    )
      .bind(id, cid, body?.release_id || null, alias, severity, category, fbBody)
      .run();
    await writeRedactedAuditLog(env, {
      userId: adminUser.id,
      actorType: "admin",
      eventType: "admin.feedback_recorded",
      targetId: id,
      ipAddress: clientIp,
      requestId,
      metadata: { campaign_id: cid, participant_alias: alias, severity },
      outcome: "success"
    });
    return { ok: true, status: 201, feedback_id: id };
  }

  if (action === "record_human_enrollment") {
    const cid = String(body?.campaign_id || "").trim();
    const participantRef = String(body?.participant_ref || "").trim().slice(0, 64);
    const enrollmentStatus = String(body?.enrollment_status || "").trim();
    const reason = String(body?.reason || "").trim().slice(0, 240);
    const evidenceRef = typeof body?.evidence_ref === "string" && body.evidence_ref.trim() ? body.evidence_ref.trim().slice(0, 240) : null;
    const rawProv = String(body?.provenance || "human_attested").trim();
    const provenance = rawProv === "play_console_export" ? "play_console_export" : "human_attested";
    const feedbackSummary = typeof body?.feedback_summary === "string" && body.feedback_summary.trim() ? body.feedback_summary.trim().slice(0, 500) : null;

    if (
      !cid ||
      participantRef.length < 2 ||
      !["assigned", "opted_in_reported", "opted_in_verified", "dropped"].includes(enrollmentStatus) ||
      reason.length < 4
    ) {
      return {
        ok: false,
        status: 400,
        code: "INVALID_HUMAN_ENROLLMENT",
        message: "campaign_id, participant_ref, valid enrollment_status, and reason (min 4 chars) are required."
      };
    }
    if (body?.consent_confirmed === false) {
      return {
        ok: false,
        status: 400,
        code: "CONSENT_CONFIRMATION_REQUIRED",
        message: "Explicit confirmation that the participant is a distinct consented human is required."
      };
    }
    const campRow = await env.DB.prepare("SELECT id FROM campaigns WHERE id = ? LIMIT 1").bind(cid).first();
    if (!campRow) {
      return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", message: "Campaign not found." };
    }

    const nowTs = new Date().toISOString();
    const newId = randomOpaqueToken("hte_", 10);
    await env.DB.prepare(
      `INSERT INTO human_tester_enrollments (
         id, campaign_id, participant_ref, consent_recorded_at, enrollment_status, evidence_ref, provenance, feedback_summary, recorded_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(campaign_id, participant_ref) DO UPDATE SET
         enrollment_status = excluded.enrollment_status,
         evidence_ref = COALESCE(excluded.evidence_ref, human_tester_enrollments.evidence_ref),
         provenance = excluded.provenance,
         feedback_summary = COALESCE(excluded.feedback_summary, human_tester_enrollments.feedback_summary),
         recorded_at = excluded.recorded_at`
    )
      .bind(newId, cid, participantRef, nowTs, enrollmentStatus, evidenceRef, provenance, feedbackSummary, nowTs)
      .run();

    const savedEnroll = await env.DB.prepare(
      "SELECT id FROM human_tester_enrollments WHERE campaign_id = ? AND participant_ref = ? LIMIT 1"
    )
      .bind(cid, participantRef)
      .first();

    // Mirror into Rev 2 tester_optin_events if a matching tester_assignments row exists for this campaign
    let optInEventId = null;
    if (enrollmentStatus !== "assigned") {
      try {
        const matchedAssign = await env.DB.prepare(
          `SELECT id FROM tester_assignments
           WHERE campaign_id = ? AND (tester_id = ? OR pseudonym_alias = ?)
           ORDER BY attempt_no DESC, assigned_at DESC LIMIT 1`
        )
          .bind(cid, participantRef, participantRef)
          .first();
        if (matchedAssign) {
          const isOptOut = enrollmentStatus === "dropped";
          const isVerified = enrollmentStatus === "opted_in_verified";
          const obsRes = await recordTesterObservation(
            env,
            adminUser,
            {
              assignment_id: matchedAssign.id,
              event_type: isOptOut ? "opt_out" : "opt_in",
              observed_at: nowTs,
              source: isVerified && provenance === "play_console_export" ? "play_console_export" : "operator_observed",
              verification_state: isOptOut ? "reviewed" : isVerified ? "verified_source" : "reported",
              provenance: isVerified
                ? provenance === "play_console_export"
                  ? "play_console_export"
                  : "operator_verified"
                : "tester_attested",
              evidence_ref: evidenceRef || `ops_attest_${savedEnroll?.id || newId}`,
              notes: reason
            },
            { clientIp, requestId }
          );
          if (obsRes?.ok && obsRes.event?.id) optInEventId = obsRes.event.id;
        }
      } catch {
        // non-fatal mirror into tester_optin_events
      }
    }

    await syncCampaignProgressCounters(env, cid).catch(() => {});

    await writeRedactedAuditLog(env, {
      userId: adminUser.id,
      actorType: "admin",
      eventType: "admin.human_enrollment_recorded",
      targetId: savedEnroll?.id || newId,
      ipAddress: clientIp,
      requestId,
      metadata: {
        campaign_id: cid,
        participant_ref: participantRef,
        enrollment_status: enrollmentStatus,
        provenance,
        evidence_ref: evidenceRef,
        optin_event_id: optInEventId,
        reason
      },
      outcome: "success"
    });
    return {
      ok: true,
      status: 201,
      enrollment_id: savedEnroll?.id || newId,
      optin_event_id: optInEventId,
      campaign_id: cid,
      participant_ref: participantRef,
      enrollment_status: enrollmentStatus
    };
  }

  if (action === "moderate_feedback") {
    const feedbackId = String(body?.feedback_id || "").trim();
    const nextStatus = String(body?.status || "").trim();
    const reason = String(body?.reason || "").trim().slice(0, 240);
    if (!feedbackId || !["open", "acknowledged", "resolved", "redacted"].includes(nextStatus) || reason.length < 4) {
      return { ok: false, status: 400, code: "INVALID_FEEDBACK_MODERATION", message: "feedback_id, valid status, and reason (min 4 chars) are required." };
    }
    const upd = await env.DB.prepare("UPDATE v12b_tester_feedback SET status = ?, updated_at = datetime('now') WHERE id = ?")
      .bind(nextStatus, feedbackId)
      .run();
    if (Number(upd?.meta?.changes ?? upd?.changes ?? 0) === 0) {
      return { ok: false, status: 404, code: "FEEDBACK_NOT_FOUND", message: "Feedback item not found." };
    }
    await writeRedactedAuditLog(env, {
      userId: adminUser.id,
      actorType: "admin",
      eventType: "admin.feedback_moderated",
      targetId: feedbackId,
      ipAddress: clientIp,
      requestId,
      metadata: { status: nextStatus, reason },
      outcome: "success"
    });
    return { ok: true, status: 200, feedback_id: feedbackId, status_updated: nextStatus };
  }

  if (action === "redact_feedback") {
    const feedbackId = String(body?.feedback_id || "").trim();
    const reason = String(body?.reason || "").trim().slice(0, 240);
    if (!feedbackId || reason.length < 4) {
      return { ok: false, status: 400, code: "REASON_REQUIRED", message: "feedback_id and redaction reason are required." };
    }
    await env.DB.prepare("UPDATE v12b_tester_feedback SET status = 'redacted', updated_at = datetime('now') WHERE id = ?").bind(feedbackId).run();
    await writeRedactedAuditLog(env, {
      userId: adminUser.id,
      actorType: "admin",
      eventType: "admin.feedback_redacted",
      targetId: feedbackId,
      ipAddress: clientIp,
      requestId,
      metadata: { reason },
      outcome: "success"
    });
    return { ok: true, status: 200, feedback_id: feedbackId, status_updated: "redacted" };
  }

  return { ok: false, status: 400, code: "UNSUPPORTED_ACTIVITY_ACTION", message: `Unsupported activity action '${action}'.` };
}

export async function handleAdminAlerts(env, adminUser, request, method, body, { stateFilter = "", fetchFn, clientIp, requestId }) {
  if (method === "GET") {
    // Derive real operational alerts from actual D1 records (zero fabricated alerts)
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const staleDeviceCutoffIso = new Date(nowMs - 60 * 60 * 1000).toISOString();
    const staleSetupCutoffIso = new Date(nowMs - 12 * 60 * 60 * 1000).toISOString();

    const [
      deadJobsRes,
      staleLeasesRes,
      reviewOrdersRes,
      offlineDevsRes,
      grantDelayedRes,
      blockedCapRes,
      shortfallCampsRes,
      staleSetupRes
    ] = await Promise.all([
      env.DB.prepare("SELECT id, campaign_id, app_package, last_error_code FROM qa_jobs WHERE status = 'dead_letter' LIMIT 20").all(),
      env.DB.prepare("SELECT id, campaign_id, assigned_device_id, leased_until FROM qa_jobs WHERE status IN ('leased', 'running') AND julianday(leased_until) < julianday(?) LIMIT 20").bind(nowIso).all(),
      env.DB.prepare("SELECT id, campaign_id, review_reason FROM payment_orders WHERE lifecycle_state = 'review_required' OR status = 'review_required' LIMIT 20").all(),
      env.DB.prepare("SELECT device_id, label, last_heartbeat_at FROM registered_devices WHERE owner_approved = 1 AND status = 'active' AND (last_heartbeat_at IS NULL OR julianday(last_heartbeat_at) < julianday(?)) LIMIT 20").bind(staleDeviceCutoffIso).all(),
      env.DB.prepare(
        `SELECT osr.order_id, osr.amount_cents, osr.currency
         FROM order_settlement_receipts osr
         LEFT JOIN service_entitlements se ON se.order_id = osr.order_id
         WHERE se.id IS NULL
         LIMIT 20`
      ).all(),
      env.DB.prepare(
        `SELECT id, app_name, app_package, plan_tier
         FROM campaigns
         WHERE delivery_state = 'blocked_capacity'
         LIMIT 20`
      ).all().catch(() => ({ results: [] })),
      env.DB.prepare(
        `SELECT c.id, c.app_name, c.app_package, c.plan_tier, c.testers_opted_in, c.current_day
         FROM campaigns c
         JOIN service_windows sw ON sw.campaign_id = c.id AND sw.status = 'active'
         WHERE c.testers_opted_in < CASE LOWER(COALESCE(c.plan_tier, 'standard'))
             WHEN 'premium' THEN 20
             WHEN 'standard' THEN 15
             ELSE 12
           END
         LIMIT 20`
      ).all().catch(() => ({ results: [] })),
      env.DB.prepare(
        `SELECT sr.campaign_id, c.app_name, c.app_package, sr.updated_at
         FROM campaign_setup_reviews sr
         JOIN campaigns c ON c.id = sr.campaign_id
         WHERE sr.admin_review_state = 'pending'
           AND julianday(sr.updated_at) <= julianday(?)
         LIMIT 20`
      ).bind(staleSetupCutoffIso).all().catch(() => ({ results: [] }))
    ]);

    const derived = [];
    for (const g of grantDelayedRes.results || []) {
      derived.push({
        dedup_key: `grant_delayed:${g.order_id}`,
        severity: "critical",
        category: "payment_discrepancy",
        title: `Verified payment ${g.order_id} missing entitlement grant`,
        detail: `Durable settlement receipt recorded (${g.amount_cents} ${g.currency}), but service_entitlements row is pending idempotent repair.`,
        related_entity_type: "order",
        related_entity_id: g.order_id,
        href: "/admin/orders"
      });
    }
    for (const j of deadJobsRes.results || []) {
      derived.push({
        dedup_key: `dead_letter:${j.id}`,
        severity: "critical",
        category: "dead_letter_job",
        title: `Dead-letter QA job ${j.id}`,
        detail: `Job for ${j.app_package} exceeded retry attempts (${j.last_error_code || "unknown error"}).`,
        related_entity_type: "job",
        related_entity_id: j.id,
        href: "/admin/jobs"
      });
    }
    for (const j of staleLeasesRes.results || []) {
      derived.push({
        dedup_key: `stale_lease:${j.id}`,
        severity: "warning",
        category: "stale_lease",
        title: `Stale device lease on job ${j.id}`,
        detail: `Lease expired at ${j.leased_until} on device ${j.assigned_device_id || "unknown"}. Run watchdog to reclaim.`,
        related_entity_type: "job",
        related_entity_id: j.id,
        href: "/admin/jobs"
      });
    }
    for (const o of reviewOrdersRes.results || []) {
      derived.push({
        dedup_key: `order_review:${o.id}`,
        severity: "critical",
        category: "payment_discrepancy",
        title: `Payment order ${o.id} requires reconciliation`,
        detail: o.review_reason || "Order flagged for manual reconciliation review.",
        related_entity_type: "order",
        related_entity_id: o.id,
        href: "/admin/payments"
      });
    }
    for (const d of offlineDevsRes.results || []) {
      derived.push({
        dedup_key: `device_stale:${d.device_id}`,
        severity: "warning",
        category: "device_offline",
        title: `Approved device ${d.label || d.device_id} heartbeat stale`,
        detail: d.last_heartbeat_at ? `Last heartbeat recorded at ${d.last_heartbeat_at}.` : "No heartbeat recorded yet.",
        related_entity_type: "device",
        related_entity_id: d.device_id,
        href: "/admin/devices"
      });
    }
    for (const c of blockedCapRes.results || []) {
      derived.push({
        dedup_key: `capacity_blocked:${c.id}`,
        severity: "critical",
        category: "capacity_shortfall",
        title: `Paid campaign ${c.app_name || c.app_package} blocked on tester capacity`,
        detail: `Campaign ${c.id} (${c.plan_tier || "standard"}) is in blocked_capacity and requires verified human tester assignment or approved resolution.`,
        related_entity_type: "campaign",
        related_entity_id: c.id,
        href: `/admin/campaigns/${c.id}`
      });
    }
    for (const c of shortfallCampsRes.results || []) {
      const target = getTierMeta(c.plan_tier).testers_target;
      derived.push({
        dedup_key: `tester_shortfall:${c.id}`,
        severity: "critical",
        category: "tester_continuity_risk",
        title: `Active campaign ${c.app_name || c.app_package} dropped below target testers (${c.testers_opted_in}/${target})`,
        detail: `Day ${c.current_day || 0} active campaign has only ${c.testers_opted_in} verified opted-in testers (target ${target}). Assign a replacement tester and extend buffer window.`,
        related_entity_type: "campaign",
        related_entity_id: c.id,
        href: `/admin/campaigns/${c.id}`
      });
    }
    for (const sr of staleSetupRes.results || []) {
      derived.push({
        dedup_key: `setup_review_stale:${sr.campaign_id}`,
        severity: "warning",
        category: "setup_review_sla",
        title: `Setup review pending >12h for ${sr.app_name || sr.app_package}`,
        detail: `Customer submitted closed-track setup at ${sr.updated_at}; awaiting operator verification in Setup Queue.`,
        related_entity_type: "campaign",
        related_entity_id: sr.campaign_id,
        href: "/admin/setup-queue"
      });
    }

    for (const a of derived) {
      await env.DB.prepare(
        `INSERT INTO ops_alerts (id, dedup_key, severity, category, title, detail, related_entity_type, related_entity_id, href, state, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)
         ON CONFLICT(dedup_key) DO UPDATE SET
           state = CASE WHEN ops_alerts.state = 'resolved' THEN 'open' ELSE ops_alerts.state END,
           severity = excluded.severity,
           title = excluded.title,
           detail = excluded.detail,
           updated_at = excluded.updated_at`
      )
        .bind(
          randomOpaqueToken("alt_", 8),
          a.dedup_key,
          a.severity,
          a.category,
          a.title,
          a.detail,
          a.related_entity_type,
          a.related_entity_id,
          a.href,
          nowIso
        )
        .run();
    }

    const where = stateFilter && ["open", "acknowledged", "resolved"].includes(stateFilter) ? "WHERE state = ?" : "";
    const stmt = where
      ? env.DB.prepare(`SELECT * FROM ops_alerts ${where} ORDER BY created_at DESC LIMIT 100`).bind(stateFilter)
      : env.DB.prepare("SELECT * FROM ops_alerts ORDER BY CASE state WHEN 'open' THEN 0 WHEN 'acknowledged' THEN 1 ELSE 2 END, created_at DESC LIMIT 100");
    const res = await stmt.all();
    return { ok: true, status: 200, items: res.results || [], as_of: new Date().toISOString() };
  }

  const alertId = String(body?.alert_id || "").trim();
  const action = String(body?.action || "").trim();
  const reason = String(body?.reason || "").trim().slice(0, 240);
  if (!alertId || (action !== "acknowledge" && action !== "resolve")) {
    return { ok: false, status: 400, code: "INVALID_ALERT_ACTION", message: "alert_id and action ('acknowledge'|'resolve') are required." };
  }
  if (action === "resolve") {
    const stepUp = await verifyAdminStepUp(env, adminUser, request, { consume: true, fetchFn });
    if (!stepUp.ok) return stepUp;
    if (reason.length < 4) {
      return { ok: false, status: 400, code: "REASON_REQUIRED", message: "Resolving an alert requires a reason (min 4 chars)." };
    }
  }

  const nextState = action === "resolve" ? "resolved" : "acknowledged";
  const upd = await env.DB.prepare(
    "UPDATE ops_alerts SET state = ?, acknowledged_by = ?, resolution_reason = COALESCE(?, resolution_reason), updated_at = datetime('now') WHERE id = ?"
  )
    .bind(nextState, adminUser.email, action === "resolve" ? reason : null, alertId)
    .run();
  if (Number(upd?.meta?.changes || 0) === 0) {
    return { ok: false, status: 404, code: "ALERT_NOT_FOUND", message: "Alert not found." };
  }

  await writeRedactedAuditLog(env, {
    userId: adminUser.id,
    actorType: "admin",
    eventType: `admin.alert_${nextState}`,
    targetId: alertId,
    ipAddress: clientIp,
    requestId,
    metadata: { reason },
    outcome: "success"
  });

  const alert = await env.DB.prepare("SELECT * FROM ops_alerts WHERE id = ? LIMIT 1").bind(alertId).first();
  return { ok: true, status: 200, alert };
}

export async function handleAdminRetestRefund(env, adminUser, request, method, body, { fetchFn, clientIp, requestId }) {
  const policySetting = await env.DB.prepare("SELECT value FROM system_settings WHERE key = 'policy_refund_version' LIMIT 1").first();
  const policyVersion = (typeof policySetting?.value === "string" && policySetting.value.trim()) || "v12-draft-pending-owner-approval";
  const ownerApprovedPolicy = !policyVersion.toLowerCase().includes("draft");

  if (method === "GET") {
    const res = await env.DB.prepare(
      `SELECT r.*, c.app_name, c.app_package
       FROM retest_refund_requests r
       LEFT JOIN campaigns c ON c.id = r.campaign_id
       ORDER BY r.created_at DESC LIMIT 100`
    ).all();
    return {
      ok: true,
      status: 200,
      items: res.results || [],
      policy_version: policyVersion,
      owner_approved_policy: ownerApprovedPolicy,
      as_of: new Date().toISOString()
    };
  }

  const stepUp = await verifyAdminStepUp(env, adminUser, request, { consume: true, fetchFn });
  if (!stepUp.ok) return stepUp;

  const reqId = String(body?.request_id || "").trim();
  const decision = String(body?.decision || "").trim();
  const reason = String(body?.reason || "").trim().slice(0, 1000);
  if (!reqId || !["accepted", "denied", "scheduled", "processing", "resolved"].includes(decision) || reason.length < 5) {
    return { ok: false, status: 400, code: "INVALID_RETEST_DECISION", message: "request_id, valid decision, and reason (min 5 chars) are required." };
  }

  const existing = await env.DB.prepare("SELECT * FROM retest_refund_requests WHERE id = ? LIMIT 1").bind(reqId).first();
  if (!existing) return { ok: false, status: 404, code: "REQUEST_NOT_FOUND", message: "Retest/refund request not found." };

  const providerStatus =
    existing.request_type === "refund" && (decision === "accepted" || decision === "processing")
      ? "manual_provider_refund_required"
      : existing.provider_refund_status || null;

  // Enforce hold_state='refund_pending' on linked service_entitlements whenever a refund is approved/processing
  if (existing.request_type === "refund" && (decision === "accepted" || decision === "processing")) {
    try {
      await env.DB.prepare(
        `UPDATE service_entitlements
         SET hold_state = 'refund_pending',
             updated_at = datetime('now')
         WHERE id IN (
           SELECT entitlement_id FROM entitlement_bindings WHERE campaign_id = ?
         ) AND hold_state = 'none'`
      )
        .bind(existing.campaign_id)
        .run();
    } catch {
      // non-fatal on pre-0010 fixtures
    }
  }

  let scheduledServiceWindow = null;
  if (existing.request_type === "retest" && decision === "scheduled") {
    const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1")
      .bind(existing.campaign_id)
      .first();
    if (camp) {
      const existingWin = await env.DB.prepare(
        "SELECT * FROM service_windows WHERE campaign_id = ? AND retest_case_id = ? LIMIT 1"
      )
        .bind(existing.campaign_id, reqId)
        .first()
        .catch(() => null);
      if (existingWin) {
        scheduledServiceWindow = existingWin;
      } else {
        const maxWin = await env.DB.prepare(
          "SELECT COALESCE(MAX(attempt_no), 0) AS max_attempt FROM service_windows WHERE campaign_id = ?"
        )
          .bind(existing.campaign_id)
          .first()
          .catch(() => ({ max_attempt: 0 }));
        const nextAttemptNo = Number(maxWin?.max_attempt || 0) + 1;
        const tierMeta = getTierMeta(camp.plan_tier);
        const nowIso = new Date().toISOString();
        const newWinId = randomOpaqueToken("sw_", 10);
        try {
          await env.DB.batch([
            env.DB.prepare(
              `INSERT INTO service_windows (
                 id, campaign_id, attempt_no, retest_case_id, plan_tier, service_days, buffer_days,
                 terms_version, status, extensions_json, created_at, updated_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending_start', '[]', ?, ?)`
            ).bind(
              newWinId,
              existing.campaign_id,
              nextAttemptNo,
              reqId,
              tierMeta.tier,
              tierMeta.duration_days,
              tierMeta.buffer_days,
              TERMS_VERSION_CURRENT,
              nowIso,
              nowIso
            ),
            env.DB.prepare(
              `UPDATE campaigns
               SET delivery_state = 'recruiting',
                   status = 'active',
                   revision = revision + 1,
                   updated_at = ?
               WHERE id = ?`
            ).bind(nowIso, existing.campaign_id)
          ]);
          scheduledServiceWindow = await env.DB.prepare("SELECT * FROM service_windows WHERE id = ? LIMIT 1")
            .bind(newWinId)
            .first();
        } catch {
          // fallback if minimal pre-0004 fixture omits service_windows
        }
      }
    }
  }

  await env.DB.prepare(
    `UPDATE retest_refund_requests
     SET state = ?, decision_reason = ?, decided_by_user_id = ?, provider_refund_status = ?, updated_at = datetime('now')
     WHERE id = ?`
  )
    .bind(decision, reason, adminUser.id, providerStatus, reqId)
    .run();

  await writeRedactedAuditLog(env, {
    userId: adminUser.id,
    actorType: "admin",
    eventType: `admin.${existing.request_type}_${decision}`,
    targetId: reqId,
    ipAddress: clientIp,
    requestId,
    metadata: {
      campaign_id: existing.campaign_id,
      reason,
      provider_refund_status: providerStatus,
      service_window_id: scheduledServiceWindow?.id || null
    },
    outcome: "success"
  });

  const updated = await env.DB.prepare("SELECT * FROM retest_refund_requests WHERE id = ? LIMIT 1").bind(reqId).first();
  return { ok: true, status: 200, request: updated, service_window: scheduledServiceWindow };
}

export async function handleAdminSupport(env, adminUser, method, body, { stateFilter = "", clientIp, requestId }) {
  if (method === "GET") {
    const where = stateFilter && VALID_TICKET_STATES.has(stateFilter) ? "WHERE t.state = ?" : "";
    const stmt = where
      ? env.DB.prepare(
          `SELECT t.*, c.app_name FROM v12b_support_tickets t LEFT JOIN campaigns c ON c.id = t.campaign_id ${where} ORDER BY t.updated_at DESC LIMIT 100`
        ).bind(stateFilter)
      : env.DB.prepare(
          `SELECT t.*, c.app_name FROM v12b_support_tickets t LEFT JOIN campaigns c ON c.id = t.campaign_id ORDER BY t.updated_at DESC LIMIT 100`
        );
    const ticketsRes = await stmt.all();
    const ticketRows = ticketsRes.results || [];
    // Batched IN (...) query (chunked at 80 IDs) eliminates N+1 D1 round-trips and respects SQLite bind limits.
    const msgsByTicket = await fetchSupportMessagesByTicketIds(
      env,
      ticketRows.map((t) => t.id),
      { customerVisibleOnly: false }
    );
    const items = ticketRows.map((t) => ({
      id: t.id,
      user_id: t.user_id,
      campaign_id: t.campaign_id || null,
      order_id: t.order_id || null,
      app_name: t.app_name || null,
      category: t.category,
      priority: t.priority,
      subject: t.subject,
      state: t.state,
      created_at: t.created_at,
      updated_at: t.updated_at,
      messages: msgsByTicket.get(t.id) || []
    }));
    return { ok: true, status: 200, items, as_of: new Date().toISOString() };
  }

  const ticketId = String(body?.ticket_id || "").trim();
  const action = String(body?.action || "").trim();
  if (!ticketId) return { ok: false, status: 400, code: "TICKET_ID_REQUIRED", message: "ticket_id is required." };
  const ticket = await env.DB.prepare("SELECT * FROM v12b_support_tickets WHERE id = ? LIMIT 1").bind(ticketId).first();
  if (!ticket) return { ok: false, status: 404, code: "TICKET_NOT_FOUND", message: "Support ticket not found." };

  if (action === "reply_customer" || action === "internal_note") {
    const message = String(body?.message || "").trim().slice(0, 4000);
    if (message.length < 2) return { ok: false, status: 400, code: "MESSAGE_REQUIRED", message: "Message body is required." };
    const visibility = action === "internal_note" ? "internal_only" : "customer_visible";
    const nextState = action === "reply_customer" ? "waiting_customer" : ticket.state;
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO v12b_support_messages (id, ticket_id, author_user_id, author_role, author_alias, visibility, body)
         VALUES (?, ?, ?, 'admin', ?, ?, ?)`
      ).bind(randomOpaqueToken("smsg_", 10), ticketId, adminUser.id, adminUser.name || "GOOtester Ops", visibility, message),
      env.DB.prepare("UPDATE v12b_support_tickets SET state = ?, updated_at = datetime('now') WHERE id = ?").bind(nextState, ticketId)
    ]);
    await writeRedactedAuditLog(env, {
      userId: adminUser.id,
      actorType: "admin",
      eventType: `admin.support_${action}`,
      targetId: ticketId,
      ipAddress: clientIp,
      requestId,
      metadata: { visibility },
      outcome: "success"
    });
  } else if (action === "set_state") {
    const nextState = String(body?.state || "").trim();
    if (!VALID_TICKET_STATES.has(nextState)) {
      return { ok: false, status: 400, code: "INVALID_TICKET_STATE", message: "Invalid ticket state." };
    }
    await env.DB.prepare("UPDATE v12b_support_tickets SET state = ?, updated_at = datetime('now') WHERE id = ?").bind(nextState, ticketId).run();
    await writeRedactedAuditLog(env, {
      userId: adminUser.id,
      actorType: "admin",
      eventType: "admin.support_state_updated",
      targetId: ticketId,
      ipAddress: clientIp,
      requestId,
      metadata: { state: nextState },
      outcome: "success"
    });
  } else {
    return { ok: false, status: 400, code: "UNSUPPORTED_SUPPORT_ACTION", message: `Unsupported action '${action}'.` };
  }

  const updated = await env.DB.prepare("SELECT * FROM v12b_support_tickets WHERE id = ? LIMIT 1").bind(ticketId).first();
  const msgsRes = await env.DB.prepare(
    "SELECT id, ticket_id, author_role, author_alias, visibility, body, created_at FROM v12b_support_messages WHERE ticket_id = ? ORDER BY created_at ASC"
  )
    .bind(ticketId)
    .all();
  return { ok: true, status: 200, ticket: { ...updated, messages: msgsRes.results || [] } };
}

export async function handleAdminCosts(env, adminUser, request, method, body, { fetchFn, clientIp, requestId }) {
  const externalConfigured = Boolean(env?.EXTERNAL_COST_FEED_URL);
  if (method === "GET") {
    const [itemsRes, totalsRes] = await Promise.all([
      env.DB.prepare("SELECT * FROM operating_costs ORDER BY incurred_date DESC, created_at DESC LIMIT 200").all(),
      env.DB.prepare("SELECT currency, SUM(amount_minor) AS total_minor FROM operating_costs GROUP BY currency").all()
    ]);
    return {
      ok: true,
      status: 200,
      items: itemsRes.results || [],
      totals_by_currency: (totalsRes.results || []).map((r) => ({
        currency: String(r.currency || "USD").toUpperCase(),
        amount_minor: Number(r.total_minor || 0)
      })),
      external_billing_feed_configured: externalConfigured,
      note: externalConfigured
        ? "Showing authorized operating cost records synchronized from configured accounting source."
        : "External cloud/billing feed is not configured. Only explicitly authorized manual expense entries are displayed — no estimated or fabricated costs are shown.",
      as_of: new Date().toISOString()
    };
  }

  const stepUp = await verifyAdminStepUp(env, adminUser, request, { consume: true, fetchFn });
  if (!stepUp.ok) return stepUp;

  const category = VALID_COST_CATEGORIES.has(String(body?.category)) ? String(body.category) : null;
  const description = String(body?.description || "").trim().slice(0, 240);
  const amountMinor = Number(body?.amount_minor);
  const currency = String(body?.currency || "USD").trim().toUpperCase().slice(0, 3);
  const incurredDate = String(body?.incurred_date || "").trim();

  if (!category || description.length < 3 || !Number.isInteger(amountMinor) || amountMinor < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(incurredDate)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_COST_RECORD",
      message: "Valid category, description, integer amount_minor >= 0, currency, and YYYY-MM-DD incurred_date are required."
    };
  }

  const id = randomOpaqueToken("cst_", 10);
  await env.DB.prepare(
    `INSERT INTO operating_costs (id, category, description, amount_minor, currency, incurred_date, source, recorded_by)
     VALUES (?, ?, ?, ?, ?, ?, 'manual_authorized', ?)`
  )
    .bind(id, category, description, amountMinor, currency, incurredDate, adminUser.email)
    .run();

  await writeRedactedAuditLog(env, {
    userId: adminUser.id,
    actorType: "admin",
    eventType: "admin.cost_recorded",
    targetId: id,
    ipAddress: clientIp,
    requestId,
    metadata: { category, amount_minor: amountMinor, currency, incurred_date: incurredDate },
    outcome: "success"
  });

  const item = await env.DB.prepare("SELECT * FROM operating_costs WHERE id = ? LIMIT 1").bind(id).first();
  return { ok: true, status: 201, item };
}

export async function getAdminAnalyticsV12B(env, { days = 30 } = {}) {
  const safeDays = [7, 30, 90].includes(Number(days)) ? Number(days) : 30;
  const now = new Date();
  const fromDate = new Date(now.getTime() - safeDays * 86400_000);
  const fromIso = fromDate.toISOString();

  // Unified verified LIVE cash revenue CTE: V12.2 order_settlement_receipts JOIN payment_orders
  // (dodo_paid, amount_cents > 0, non-refunded, environment = 'live') unioned with legacy
  // payment_fulfillments lacking a receipt (graceful fallback if order_settlement_receipts is absent).
  const verifiedCashCte = `
    WITH verified_cash AS (
      SELECT osr.order_id, osr.user_id, UPPER(COALESCE(osr.currency, 'USD')) AS currency,
             osr.amount_cents, osr.settled_at AS paid_at
      FROM order_settlement_receipts osr
      INNER JOIN payment_orders po ON po.id = osr.order_id
      WHERE osr.source_type = 'dodo_paid'
        AND osr.amount_cents > 0
        AND osr.environment = 'live'
        AND COALESCE(po.lifecycle_state, po.status, '') != 'refunded'
      UNION ALL
      SELECT pf.order_id, pf.user_id, UPPER(COALESCE(pf.currency, 'USD')) AS currency,
             pf.amount_cents, pf.fulfilled_at AS paid_at
      FROM payment_fulfillments pf
      LEFT JOIN payment_orders po ON po.id = pf.order_id
      WHERE pf.amount_cents > 0
        AND pf.environment = 'live'
        AND COALESCE(po.lifecycle_state, po.status, '') != 'refunded'
        AND NOT EXISTS (SELECT 1 FROM order_settlement_receipts osr2 WHERE osr2.order_id = pf.order_id)
    )
  `;

  const [
    revRes,
    paidCountRow,
    waivedCountRow,
    campStatsRow,
    decisionsRes,
    retestRow,
    refundRow,
    repeatRes,
    devRow,
    rev2TesterRow,
    regTesterRow,
    dailyOrdersRes,
    dailyCampsRes,
    dailyQaRunsRes
  ] = await Promise.all([
    env.DB.prepare(
      `${verifiedCashCte}
       SELECT currency, SUM(amount_cents) AS total_minor
       FROM verified_cash
       WHERE julianday(paid_at) >= julianday(?)
       GROUP BY currency`
    )
      .bind(fromIso)
      .all()
      .catch(() =>
        env.DB.prepare(
          `SELECT UPPER(COALESCE(pf.currency, 'USD')) AS currency, SUM(pf.amount_cents) AS total_minor
           FROM payment_fulfillments pf
           LEFT JOIN payment_orders po ON po.id = pf.order_id
           WHERE pf.amount_cents > 0
             AND pf.environment = 'live'
             AND COALESCE(po.lifecycle_state, po.status, '') != 'refunded'
             AND julianday(pf.fulfilled_at) >= julianday(?)
           GROUP BY UPPER(COALESCE(pf.currency, 'USD'))`
        )
          .bind(fromIso)
          .all()
      ),
    env.DB.prepare(
      `${verifiedCashCte}
       SELECT COUNT(*) AS cnt FROM verified_cash WHERE julianday(paid_at) >= julianday(?)`
    )
      .bind(fromIso)
      .first()
      .catch(() =>
        env.DB.prepare(
          `SELECT COUNT(*) AS cnt
           FROM payment_fulfillments pf
           LEFT JOIN payment_orders po ON po.id = pf.order_id
           WHERE pf.amount_cents > 0
             AND pf.environment = 'live'
             AND COALESCE(po.lifecycle_state, po.status, '') != 'refunded'
             AND julianday(pf.fulfilled_at) >= julianday(?)`
        )
          .bind(fromIso)
          .first()
      ),
    env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM campaign_entitlements WHERE source_type = 'admin_waiver' AND julianday(created_at) >= julianday(?)"
    )
      .bind(fromIso)
      .first(),
    env.DB.prepare(
      `SELECT
         SUM(CASE WHEN status IN ('active', 'queued') THEN 1 ELSE 0 END) AS active_cnt,
         SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_cnt,
         SUM(CASE WHEN status IN ('completed', 'archived', 'paused') THEN 1 ELSE 0 END) AS ended_cnt,
         COUNT(*) AS total_cnt
       FROM campaigns`
    ).first(),
    env.DB.prepare(
      `SELECT d.campaign_id, d.decision_state
       FROM google_play_decisions d
       INNER JOIN (
         SELECT campaign_id, MAX(recorded_at) AS max_at FROM google_play_decisions GROUP BY campaign_id
       ) latest ON latest.campaign_id = d.campaign_id AND latest.max_at = d.recorded_at`
    ).all(),
    env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM retest_refund_requests WHERE request_type = 'retest' AND julianday(created_at) >= julianday(?)"
    )
      .bind(fromIso)
      .first(),
    env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM payment_orders WHERE lifecycle_state IN ('refunded', 'partially_refunded') AND julianday(created_at) >= julianday(?)"
    )
      .bind(fromIso)
      .first(),
    env.DB.prepare(
      `${verifiedCashCte}
       SELECT user_id, COUNT(*) AS cnt FROM verified_cash GROUP BY user_id`
    )
      .all()
      .catch(() =>
        env.DB.prepare("SELECT user_id, COUNT(*) AS cnt FROM payment_fulfillments WHERE environment = 'live' GROUP BY user_id").all()
      ),
    env.DB.prepare("SELECT COUNT(*) AS cnt FROM registered_devices WHERE owner_approved = 1 AND status = 'active'").first(),
    env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM testers WHERE consent_state = 'consented' AND status = 'active' AND identity_verified = 1"
    )
      .first()
      .catch(() => null),
    env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM tester_registry WHERE consent_status = 'consented' AND availability_status = 'available'"
    )
      .first()
      .catch(() => ({ cnt: 0 })),
    env.DB.prepare(
      `${verifiedCashCte}
       SELECT substr(paid_at, 1, 10) AS date_utc,
              COUNT(*) AS paid_orders,
              SUM(CASE WHEN currency = 'USD' THEN amount_cents ELSE 0 END) AS rev_usd_minor
       FROM verified_cash
       WHERE julianday(paid_at) >= julianday(?)
       GROUP BY substr(paid_at, 1, 10)
       ORDER BY date_utc ASC`
    )
      .bind(fromIso)
      .all()
      .catch(() =>
        env.DB.prepare(
          `SELECT substr(pf.fulfilled_at, 1, 10) AS date_utc,
                  COUNT(*) AS paid_orders,
                  SUM(CASE WHEN UPPER(COALESCE(pf.currency, 'USD')) = 'USD' THEN pf.amount_cents ELSE 0 END) AS rev_usd_minor
           FROM payment_fulfillments pf
           LEFT JOIN payment_orders po ON po.id = pf.order_id
           WHERE pf.amount_cents > 0
             AND pf.environment = 'live'
             AND COALESCE(po.lifecycle_state, po.status, '') != 'refunded'
             AND julianday(pf.fulfilled_at) >= julianday(?)
           GROUP BY substr(pf.fulfilled_at, 1, 10)
           ORDER BY date_utc ASC`
        )
          .bind(fromIso)
          .all()
      ),
    env.DB.prepare(
      `SELECT substr(created_at, 1, 10) AS date_utc, COUNT(*) AS cnt
       FROM campaigns
       WHERE julianday(created_at) >= julianday(?)
       GROUP BY substr(created_at, 1, 10)
       ORDER BY date_utc ASC`
    )
      .bind(fromIso)
      .all(),
    env.DB.prepare(
      `SELECT substr(started_at, 1, 10) AS date_utc, COUNT(*) AS cnt
       FROM qa_runs
       WHERE evidence_status = 'verified' AND julianday(started_at) >= julianday(?)
       GROUP BY substr(started_at, 1, 10)
       ORDER BY date_utc ASC`
    )
      .bind(fromIso)
      .all()
  ]);

  const testerRow =
    rev2TesterRow && Number(rev2TesterRow.cnt || 0) > 0 ? rev2TesterRow : regTesterRow;

  const seriesByDate = new Map();
  const ensureDate = (dateUtc) => {
    if (!dateUtc) return null;
    if (!seriesByDate.has(dateUtc)) {
      seriesByDate.set(dateUtc, {
        date_utc: dateUtc,
        paid_orders: 0,
        revenue_usd_minor: 0,
        campaigns_created: 0,
        qa_runs_verified: 0
      });
    }
    return seriesByDate.get(dateUtc);
  };
  for (const r of dailyOrdersRes.results || []) {
    const slot = ensureDate(r.date_utc);
    if (slot) {
      slot.paid_orders = Number(r.paid_orders || 0);
      slot.revenue_usd_minor = Number(r.rev_usd_minor || 0);
    }
  }
  for (const r of dailyCampsRes.results || []) {
    const slot = ensureDate(r.date_utc);
    if (slot) slot.campaigns_created = Number(r.cnt || 0);
  }
  for (const r of dailyQaRunsRes.results || []) {
    const slot = ensureDate(r.date_utc);
    if (slot) slot.qa_runs_verified = Number(r.cnt || 0);
  }
  const dailySeries = [...seriesByDate.values()].sort((a, b) => a.date_utc.localeCompare(b.date_utc));

  const totalCampaigns = Number(campStatsRow?.total_cnt || 0);
  const completedCampaigns = Number(campStatsRow?.completed_cnt || 0);
  const endedDenominator = Number(campStatsRow?.ended_cnt || 0);
  const completionRatePct = endedDenominator > 0 ? Number(((completedCampaigns / endedDenominator) * 100).toFixed(1)) : null;

  const latestDecisions = decisionsRes.results || [];
  const knownDecisions = latestDecisions.filter(
    (d) => d.decision_state === "reported_approved" || d.decision_state === "reported_rejected" || d.decision_state === "verified_outcome"
  );
  const approvedDecisions = knownDecisions.filter(
    (d) => d.decision_state === "reported_approved" || d.decision_state === "verified_outcome"
  );
  const unknownDecisionsCount = Math.max(0, totalCampaigns - knownDecisions.length);
  const approvalRatePct =
    knownDecisions.length > 0 ? Number(((approvedDecisions.length / knownDecisions.length) * 100).toFixed(1)) : null;

  const buyers = repeatRes.results || [];
  const repeatBuyers = buyers.filter((b) => Number(b.cnt || 0) >= 2).length;
  const repeatRatePct = buyers.length > 0 ? Number(((repeatBuyers / buyers.length) * 100).toFixed(1)) : null;

  return {
    ok: true,
    status: 200,
    date_range: { from: fromIso.slice(0, 10), to: now.toISOString().slice(0, 10), days: safeDays },
    feature_gate: {
      analytics_available: true,
      external_cost_feed_configured: Boolean(env?.EXTERNAL_COST_FEED_URL),
      note: "All KPIs are computed strictly from authoritative D1 records. Rates return null ('Not measured') when the denominator is 0; waivers are never counted as revenue."
    },
    kpis: {
      paid_orders_count: Number(paidCountRow?.cnt || 0),
      verified_revenue_by_currency: (revRes.results || []).map((r) => ({
        currency: String(r.currency || "USD").toUpperCase(),
        amount_minor: Number(r.total_minor || 0)
      })),
      waived_campaigns_count: Number(waivedCountRow?.cnt || 0),
      active_campaigns_count: Number(campStatsRow?.active_cnt || 0),
      completed_campaigns_count: completedCampaigns,
      completion_rate_pct: completionRatePct,
      completion_denominator: endedDenominator,
      known_google_decisions_count: knownDecisions.length,
      unknown_google_decisions_count: unknownDecisionsCount,
      approved_google_decisions_count: approvedDecisions.length,
      approval_rate_pct: approvalRatePct,
      retest_requests_count: Number(retestRow?.cnt || 0),
      refunded_orders_count: Number(refundRow?.cnt || 0),
      repeat_buyers_count: repeatBuyers,
      repeat_buyer_rate_pct: repeatRatePct,
      approved_devices_count: Number(devRow?.cnt || 0),
      consented_available_testers_count: Number(testerRow?.cnt || 0)
    },
    daily_series: dailySeries,
    as_of: now.toISOString()
  };
}

/**
 * Wave 2: Admin Package ID Correction (Step-Up Required, Strictly Pre-Day-1 Only).
 * Corrects a customer's typoed Android `app_package` before any human testers opt in or
 * any service window becomes active/completed. Resets Play setup/preflight verification so
 * the customer must re-verify setup for the corrected package.
 */
export async function adminCorrectCampaignPackage(
  env,
  adminUser,
  request,
  campaignId,
  body = {},
  { fetchFn = fetch, clientIp = "0.0.0.0", requestId = null } = {}
) {
  if (!adminUser || adminUser.role !== "admin" || Number(adminUser.email_verified) !== 1) {
    return { ok: false, status: 403, code: "ADMIN_REQUIRED", message: "Verified administrator privileges required." };
  }

  const stepUp = await verifyAdminStepUp(env, adminUser, request, { consume: true, fetchFn });
  if (!stepUp.ok) return stepUp;

  const cleanCampaignId =
    (typeof campaignId === "string" && campaignId.trim()) ||
    (typeof body?.campaign_id === "string" && body.campaign_id.trim()) ||
    "";
  if (!cleanCampaignId) {
    return { ok: false, status: 400, code: "CAMPAIGN_ID_REQUIRED", message: "campaign_id is required." };
  }

  const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 500) : "";
  if (reason.length < 5) {
    return {
      ok: false,
      status: 400,
      code: "REASON_REQUIRED",
      message: "A documented audit reason (min 5 characters) is required to correct a campaign package."
    };
  }

  const newAppPackage = String(body?.new_app_package ?? body?.app_package ?? "").trim();
  if (!isValidAndroidPackage(newAppPackage)) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_PACKAGE",
      message: "new_app_package must be a valid Android application package ID (e.g. com.example.app)."
    };
  }

  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1")
    .bind(cleanCampaignId)
    .first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", message: "Campaign not found." };
  }

  if (camp.app_package === newAppPackage) {
    return {
      ok: false,
      status: 400,
      code: "PACKAGE_UNCHANGED",
      message: "new_app_package matches the campaign's current app_package."
    };
  }

  // Strictly block once service window is active/completed OR any human tester has opted in!
  let activeOrCompletedWin = null;
  try {
    activeOrCompletedWin = await env.DB.prepare(
      `SELECT id, status FROM service_windows
       WHERE campaign_id = ? AND status IN ('active', 'completed')
       LIMIT 1`
    )
      .bind(camp.id)
      .first();
  } catch {
    activeOrCompletedWin = null;
  }

  if (activeOrCompletedWin || Number(camp.testers_opted_in || 0) > 0) {
    return {
      ok: false,
      status: 409,
      code: "CAMPAIGN_ALREADY_IN_SERVICE",
      campaign_id: camp.id,
      service_window_status: activeOrCompletedWin?.status || null,
      testers_opted_in: Number(camp.testers_opted_in || 0),
      message:
        "Cannot change app_package after testers have opted in or the service window has started/completed."
    };
  }

  const nowIso = new Date().toISOString();
  let willUpdateApplication = false;
  if (camp.application_id) {
    try {
      const collision = await env.DB.prepare(
        "SELECT id FROM applications WHERE user_id = ? AND package_id = ? AND id <> ? LIMIT 1"
      )
        .bind(camp.user_id, newAppPackage, camp.application_id)
        .first();
      if (!collision) {
        willUpdateApplication = true;
      }
    } catch {
      willUpdateApplication = false;
    }
  }

  const batchStmts = [
    env.DB.prepare(
      `UPDATE campaigns
       SET app_package = ?,
           play_optin_url = NULL,
           preflight_status = 'unverified',
           preflight_http_code = 0,
           preflight_checked_at = NULL,
           setup_state = 'missing',
           group_confirmed = 0,
           revision = revision + 1,
           updated_at = ?
       WHERE id = ?`
    ).bind(newAppPackage, nowIso, camp.id),
    env.DB.prepare("UPDATE app_releases SET app_package = ? WHERE campaign_id = ?").bind(newAppPackage, camp.id)
  ];

  if (willUpdateApplication) {
    batchStmts.push(
      env.DB.prepare("UPDATE applications SET package_id = ?, updated_at = ? WHERE id = ?").bind(
        newAppPackage,
        nowIso,
        camp.application_id
      )
    );
  }

  // Include campaign_setup_reviews reset inside the atomic batch when table exists
  let hasSetupReviewsTable = false;
  try {
    const revCheck = await env.DB.prepare("SELECT id FROM campaign_setup_reviews WHERE campaign_id = ? LIMIT 1")
      .bind(camp.id)
      .first();
    hasSetupReviewsTable = Boolean(revCheck);
  } catch {
    hasSetupReviewsTable = false;
  }

  if (hasSetupReviewsTable) {
    batchStmts.push(
      env.DB.prepare(
        `UPDATE campaign_setup_reviews
         SET group_saved_attested = 0,
             admin_review_state = 'pending',
             admin_review_note = ?,
             reviewed_by_user_id = NULL,
             reviewed_at = NULL,
             updated_at = ?
         WHERE campaign_id = ?`
      ).bind(`Package corrected from ${camp.app_package} to ${newAppPackage}: ${reason}`.slice(0, 500), nowIso, camp.id)
    );
  }

  await env.DB.batch(batchStmts);

  await writeRedactedAuditLog(env, {
    userId: adminUser.id,
    actorType: "admin",
    eventType: "admin.campaign_package_corrected",
    targetId: camp.id,
    ipAddress: clientIp,
    requestId,
    metadata: {
      old_app_package: camp.app_package,
      new_app_package: newAppPackage,
      application_id: camp.application_id || null,
      application_updated: willUpdateApplication,
      setup_review_reset: hasSetupReviewsTable,
      reason,
      stepup_method: stepUp.method
    },
    outcome: "success"
  });

  return {
    ok: true,
    status: 200,
    campaign_id: camp.id,
    old_app_package: camp.app_package,
    new_app_package: newAppPackage,
    application_updated: willUpdateApplication,
    play_optin_url: null,
    preflight_status: "unverified",
    setup_state: "missing",
    group_confirmed: 0,
    admin_review_state: hasSetupReviewsTable ? "pending" : null,
    reason
  };
}
