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

export function deriveCampaignDimensions(campaign, { entitlement, latestOrder, setupReview, humanEnrollments = [], latestDecision = null } = {}) {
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

  // 2. Setup state
  let setupState = "missing";
  const hasUrl = Boolean(campaign?.play_optin_url && String(campaign.play_optin_url).trim());
  const attested = Boolean(setupReview && Number(setupReview.group_saved_attested) === 1);
  if (setupReview?.admin_review_state === "changes_requested") {
    setupState = "review_required";
  } else if (setupReview?.admin_review_state === "accepted" && hasUrl) {
    setupState = "ready_for_recruitment";
  } else if (hasUrl && attested) {
    setupState = setupReview?.preflight_http_status === 404 ? "reachability_unknown" : "attested";
  } else if (hasUrl) {
    setupState = "draft";
  }

  // 3. Human testing state
  const assignedCount = humanEnrollments.length;
  const confirmedOptInCount = humanEnrollments.filter((h) => h.enrollment_status === "opted_in_verified").length;
  const reportedOptInCount = humanEnrollments.filter(
    (h) => h.enrollment_status === "opted_in_reported" || h.enrollment_status === "opted_in_verified"
  ).length;
  const droppedCount = humanEnrollments.filter((h) => h.enrollment_status === "dropped").length;
  const rawStatus = String(campaign?.status || "draft").toLowerCase();

  let humanTestingState = "not_started";
  if (rawStatus === "paused") {
    humanTestingState = "paused";
  } else if (rawStatus === "completed") {
    humanTestingState = "completed";
  } else if (rawStatus === "active" || rawStatus === "queued") {
    if (assignedCount === 0) humanTestingState = "recruiting";
    else if (confirmedOptInCount === 0 && reportedOptInCount === 0) humanTestingState = "opt_in_pending";
    else if (droppedCount > 0 && assignedCount - droppedCount < tierMeta.testers_target) humanTestingState = "insufficient";
    else humanTestingState = "ongoing";
  }

  // 4. Service state (canonical pipeline stage)
  let serviceState = "draft";
  if (rawStatus === "archived") {
    serviceState = "archived";
  } else if (paymentState === "review_required" || paymentState === "disputed" || setupState === "review_required") {
    serviceState = "review_hold";
  } else if (!isEntitled) {
    serviceState = paymentState === "pending" ? "awaiting_payment" : "awaiting_payment";
    if (paymentState === "not_started" && !hasUrl && rawStatus === "draft") {
      serviceState = "awaiting_payment";
    }
  } else if (rawStatus === "paused") {
    serviceState = "paused";
  } else if (rawStatus === "completed") {
    serviceState = latestDecision?.decision_state === "verified_outcome" ? "completed" : "ready_for_play_apply";
  } else if (!hasUrl || setupState === "missing" || setupState === "draft") {
    serviceState = "setup_incomplete";
  } else if (humanTestingState === "recruiting" || humanTestingState === "opt_in_pending") {
    serviceState = "recruiting";
  } else if (rawStatus === "active" || rawStatus === "queued") {
    serviceState = "active_testing";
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

function buildDayCalendar(serviceClockStartedAt, tierMeta, qaRuns, humanEnrollments) {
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
  const humanByDate = new Map();
  for (const h of humanEnrollments) {
    if (h.provenance === "legacy_unverified" || !h.recorded_at) continue;
    if (h.enrollment_status === "opted_in_verified" || h.enrollment_status === "opted_in_reported") {
      const d = String(h.recorded_at).slice(0, 10);
      humanByDate.set(d, (humanByDate.get(d) || 0) + 1);
    }
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const calendar = [];
  for (let i = 0; i < days; i += 1) {
    const dt = new Date(validStart.getTime() + i * 86400_000);
    const dateUtc = dt.toISOString().slice(0, 10);
    const hCount = humanByDate.has(dateUtc) ? humanByDate.get(dateUtc) : null;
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

export async function getCampaignDetailInternal(env, campaignId, { requestingUser, requireOwnership = true, defaultGoogleGroup = "testers@gootester.com" }) {
  const campaign = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1").bind(campaignId).first();
  if (!campaign) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", message: "Campaign not found." };
  }
  if (requireOwnership && campaign.user_id !== requestingUser.id) {
    return { ok: false, status: 403, code: "FORBIDDEN", message: "You do not have access to this campaign." };
  }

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
    ownerRow
  ] = await Promise.all([
    env.DB.prepare("SELECT * FROM campaign_entitlements WHERE campaign_id = ? LIMIT 1").bind(campaignId).first(),
    env.DB.prepare("SELECT * FROM payment_orders WHERE campaign_id = ? ORDER BY created_at DESC LIMIT 20").bind(campaignId).all(),
    env.DB.prepare("SELECT * FROM campaign_setup_reviews WHERE campaign_id = ? LIMIT 1").bind(campaignId).first(),
    env.DB.prepare("SELECT * FROM app_releases WHERE campaign_id = ? ORDER BY created_at DESC LIMIT 30").bind(campaignId).all(),
    env.DB.prepare("SELECT * FROM human_tester_enrollments WHERE campaign_id = ? ORDER BY recorded_at DESC LIMIT 100").bind(campaignId).all(),
    env.DB.prepare("SELECT * FROM qa_runs WHERE campaign_id = ? ORDER BY started_at DESC LIMIT 50").bind(campaignId).all(),
    env.DB.prepare("SELECT * FROM qa_jobs WHERE campaign_id = ? ORDER BY created_at DESC LIMIT 50").bind(campaignId).all(),
    env.DB.prepare("SELECT * FROM v12b_tester_feedback WHERE campaign_id = ? ORDER BY observed_at DESC LIMIT 100").bind(campaignId).all(),
    env.DB.prepare("SELECT * FROM google_play_decisions WHERE campaign_id = ? ORDER BY recorded_at DESC LIMIT 20").bind(campaignId).all(),
    env.DB.prepare("SELECT * FROM retest_refund_requests WHERE campaign_id = ? ORDER BY created_at DESC LIMIT 20").bind(campaignId).all(),
    env.DB.prepare("SELECT date_str, day_number, original_status, provenance FROM daily_checkins WHERE campaign_id = ? ORDER BY day_number ASC LIMIT 50").bind(campaignId).all(),
    env.DB.prepare("SELECT email FROM users WHERE id = ? LIMIT 1").bind(campaign.user_id).first()
  ]);

  const orders = (ordersRes.results || []).map((o) => buildOrderDto(o, entitlement));
  const latestOrder = ordersRes.results?.[0] || null;
  const releases = releasesRes.results || [];
  const humanEnrollments = humanRes.results || [];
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
    { ...campaign, latest_release_id: releases[0]?.id || null, google_group: defaultGoogleGroup },
    { entitlement, latestOrder, setupReview, humanEnrollments, latestDecision }
  );

  const tierMeta = getTierMeta(campaign.plan_tier);
  const snapshotTargetTesters = Number(entitlement?.testers_target ?? tierMeta.testers_target);
  const snapshotDurationDays = Number(entitlement?.duration_days ?? campaign.target_days ?? tierMeta.duration_days);
  const verifiedHumanOptIns = humanEnrollments.filter((h) => h.enrollment_status === "opted_in_verified");
  const activeParticipation = humanEnrollments.filter(
    (h) => h.enrollment_status === "opted_in_verified" || h.enrollment_status === "opted_in_reported"
  );
  const nonLegacyDaysSet = new Set(
    humanEnrollments
      .filter((h) => h.provenance !== "legacy_unverified" && h.enrollment_status === "opted_in_verified")
      .map((h) => String(h.recorded_at || "").slice(0, 10))
      .filter(Boolean)
  );
  const observedDays = nonLegacyDaysSet.size > 0 ? nonLegacyDaysSet.size : null;

  const gaps = [];
  if (verifiedHumanOptIns.length < snapshotTargetTesters) {
    gaps.push(`Confirmed human opt-ins (${verifiedHumanOptIns.length}) below tier target (${snapshotTargetTesters}).`);
  }
  if (observedDays === null) {
    gaps.push("No verified consecutive human observation days recorded yet.");
  }
  if (!latestDecision || latestDecision.google_reported_consecutive_days === null) {
    gaps.push("Google Play Console consecutive day counter has not been reported by developer.");
  }

  const serviceClockStartedAt =
    setupReview?.admin_review_state === "accepted" && humanEnrollments.length > 0
      ? humanEnrollments[humanEnrollments.length - 1]?.recorded_at || null
      : null;

  const humanTestingSummary = {
    target_testers: snapshotTargetTesters,
    assigned_count: humanEnrollments.length > 0 ? humanEnrollments.length : null,
    confirmed_opt_in_count: verifiedHumanOptIns.length > 0 ? verifiedHumanOptIns.length : null,
    active_participation_count: activeParticipation.length > 0 ? activeParticipation.length : null,
    service_target_days: snapshotDurationDays,
    observed_days: observedDays,
    google_reported_consecutive_days: latestDecision?.google_reported_consecutive_days ?? null,
    google_status_source: latestDecision?.source || null,
    as_of: new Date().toISOString(),
    evidence_count: verifiedHumanOptIns.length > 0 ? verifiedHumanOptIns.length : null,
    gaps,
    estimated_end_date: null,
    confidence:
      verifiedHumanOptIns.length >= snapshotTargetTesters && observedDays !== null
        ? "observed"
        : activeParticipation.length > 0
          ? "reported"
          : humanEnrollments.length > 0
            ? "insufficient"
            : "unknown",
    continuity_policy_note:
      "If a tester opts out, their prior continuous duration cannot be combined with a later interval, and replacement testers start at Day 0.",
    service_clock: {
      started_at: serviceClockStartedAt,
      service_end_at: null,
      buffer_end_at: null,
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
    humanEnrollments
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
          humanEnrollments.length > 0
            ? `Organized a closed testing group (${defaultGoogleGroup}) with ${humanEnrollments.length} assigned human participant record(s) and ${verifiedHumanOptIns.length} confirmed opt-in record(s).`
            : "Insufficient evidence — complete tester recruitment and confirm real opt-ins before answering.",
        evidence_sufficient: verifiedHumanOptIns.length > 0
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
      google_group: defaultGoogleGroup,
      play_optin_url: campaign.play_optin_url || null,
      group_saved_attested: Boolean(setupReview && Number(setupReview.group_saved_attested) === 1),
      countries_saved_attested: Boolean(setupReview && Number(setupReview.countries_saved_attested) === 1),
      preflight_http_status: setupReview?.preflight_http_status != null ? Number(setupReview.preflight_http_status) : null,
      preflight_checked_at: setupReview?.preflight_checked_at || null,
      preflight_note: setupReview?.preflight_note || null,
      admin_review_state: setupReview?.admin_review_state || "pending",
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

  await env.DB.prepare(
    `INSERT INTO google_play_decisions (
      id, campaign_id, decision_state, google_reported_consecutive_days, source, notes, evidence_ref, reported_by_user_id, reported_by_role, recorded_at
    ) VALUES (?, ?, ?, ?, 'customer_reported', ?, ?, ?, 'customer', datetime('now'))`
  )
    .bind(id, campaignId, decisionState, consecutiveDays, notes, evidenceRef, user.id)
    .run();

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

    const tickets = [];
    for (const t of ticketsRes.results || []) {
      // SECURITY INVARIANT: Customer endpoint NEVER returns `internal_only` admin notes!
      const msgsRes = await env.DB.prepare(
        `SELECT id, ticket_id, author_role, author_alias, visibility, body, created_at
         FROM v12b_support_messages
         WHERE ticket_id = ? AND visibility = 'customer_visible'
         ORDER BY created_at ASC LIMIT 100`
      )
        .bind(t.id)
        .all();
      tickets.push({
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
        messages: msgsRes.results || []
      });
    }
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

  const [campsRes, entRes, ordersRes, setupRes, humanRes, decRes, usersRes] = await Promise.all([
    env.DB.prepare("SELECT * FROM campaigns ORDER BY created_at DESC LIMIT 300").all(),
    env.DB.prepare("SELECT * FROM campaign_entitlements").all(),
    env.DB.prepare("SELECT * FROM payment_orders ORDER BY created_at DESC LIMIT 500").all(),
    env.DB.prepare("SELECT * FROM campaign_setup_reviews").all(),
    env.DB.prepare("SELECT * FROM human_tester_enrollments").all(),
    env.DB.prepare("SELECT * FROM google_play_decisions ORDER BY recorded_at DESC").all(),
    env.DB.prepare("SELECT id, email FROM users").all()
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
      latestDecision: decByCamp.get(c.id) || null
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
    env.DB.prepare("SELECT * FROM service_entitlements").all(),
    env.DB.prepare("SELECT * FROM entitlement_bindings").all(),
    env.DB.prepare("SELECT * FROM order_settlement_receipts").all(),
    env.DB.prepare("SELECT * FROM order_refund_requests ORDER BY created_at DESC LIMIT 200").all()
  ]);

  const entByCamp = new Map((campEntRes.results || []).map((e) => [e.campaign_id, e]));
  const servEntByOrder = new Map((servEntRes.results || []).map((e) => [e.order_id, e]));
  const bindByOrder = new Map((bindingsRes.results || []).map((b) => [b.order_id, b]));
  const receiptByOrder = new Map((receiptsRes.results || []).map((r) => [r.order_id, r]));
  const latestRefundByOrder = new Map();
  for (const r of refundReqsRes.results || []) {
    if (!latestRefundByOrder.has(r.order_id)) latestRefundByOrder.set(r.order_id, r);
  }

  let cashPaidMinor = 0;
  let cashPaidCount = 0;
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
      if (isPromo) {
        promoCount += 1;
      } else {
        cashPaidCount += 1;
        cashPaidMinor += Number(base.amount_minor || 0);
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
      cash_paid_minor: cashPaidMinor,
      promo_zero_orders: promoCount,
      unbound_available_liabilities: unboundAvailableCount,
      bound_orders: boundCount,
      held_or_disputed_orders: heldCount,
      verified_without_grant_count: grantDelayedCount,
      review_required_orders: reviewRequiredCount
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
  await env.DB.prepare(
    `INSERT INTO campaign_setup_reviews (id, campaign_id, admin_review_state, admin_review_note, reviewed_by_user_id, reviewed_at, updated_at)
     VALUES (?, ?, ?, ?, ?, datetime('now'), datetime('now'))
     ON CONFLICT(campaign_id) DO UPDATE SET
       admin_review_state = excluded.admin_review_state,
       admin_review_note = excluded.admin_review_note,
       reviewed_by_user_id = excluded.reviewed_by_user_id,
       reviewed_at = datetime('now'),
       updated_at = datetime('now')`
  )
    .bind(id, campaignId, decision, note || null, adminUser.id)
    .run();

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

  return { ok: true, status: 200, campaign_id: campaignId, admin_review_state: decision };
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
  if (action === "upsert_profile") {
    const participantRef = String(body?.participant_ref || "").trim().slice(0, 64);
    const displayAlias = String(body?.display_alias || "").trim().slice(0, 64);
    const consentStatus = ["consented", "pending", "withdrawn"].includes(String(body?.consent_status))
      ? String(body.consent_status)
      : "pending";
    const availabilityStatus = ["available", "at_capacity", "paused", "inactive"].includes(String(body?.availability_status))
      ? String(body.availability_status)
      : "available";
    const maxConcurrent = Math.max(1, Math.min(20, Number(body?.max_concurrent_assignments) || 3));

    if (!participantRef || !displayAlias) {
      return { ok: false, status: 400, code: "INVALID_TESTER_PROFILE", message: "participant_ref and display_alias are required." };
    }
    const id = randomOpaqueToken("hst_", 10);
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
        id,
        participantRef,
        displayAlias,
        consentStatus,
        consentStatus === "consented" ? new Date().toISOString() : null,
        availabilityStatus,
        maxConcurrent,
        body?.android_version_observed ? String(body.android_version_observed).slice(0, 32) : null,
        body?.device_class_label ? String(body.device_class_label).slice(0, 64) : null
      )
      .run();

    await writeRedactedAuditLog(env, {
      userId: adminUser.id,
      actorType: "admin",
      eventType: "admin.tester_profile_saved",
      targetId: participantRef,
      ipAddress: clientIp,
      requestId,
      metadata: { consent_status: consentStatus, availability_status: availabilityStatus },
      outcome: "success"
    });
    return { ok: true, status: 200, participant_ref: participantRef };
  }

  if (action === "assign_to_campaign") {
    const campaignId = String(body?.campaign_id || "").trim();
    const participantRef = String(body?.participant_ref || "").trim();
    const reason = String(body?.reason || "").trim().slice(0, 240);
    if (!campaignId || !participantRef || reason.length < 4) {
      return { ok: false, status: 400, code: "INVALID_ASSIGNMENT", message: "campaign_id, participant_ref, and reason (min 4 chars) are required." };
    }
    const profile = await env.DB.prepare("SELECT * FROM tester_registry WHERE participant_ref = ? LIMIT 1").bind(participantRef).first();
    if (!profile) return { ok: false, status: 404, code: "TESTER_NOT_FOUND", message: "Tester profile not found." };
    if (profile.consent_status !== "consented") {
      return { ok: false, status: 409, code: "CONSENT_REQUIRED", message: "Cannot assign a tester whose consent is not confirmed." };
    }
    if (profile.availability_status !== "available") {
      return { ok: false, status: 409, code: "TESTER_UNAVAILABLE", message: "Tester is currently unavailable for assignment." };
    }
    const countRow = await env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM human_tester_enrollments WHERE participant_ref = ? AND enrollment_status IN ('assigned', 'opted_in_reported', 'opted_in_verified')"
    )
      .bind(participantRef)
      .first();
    if (Number(countRow?.cnt || 0) >= Number(profile.max_concurrent_assignments || 3)) {
      return { ok: false, status: 409, code: "TESTER_AT_CAPACITY", message: "Tester is already at maximum concurrent campaign capacity." };
    }

    const enrollId = randomOpaqueToken("hte_", 10);
    try {
      await env.DB.prepare(
        `INSERT INTO human_tester_enrollments (id, campaign_id, participant_ref, consent_recorded_at, enrollment_status, provenance)
         VALUES (?, ?, ?, ?, 'assigned', 'human_attested')`
      )
        .bind(enrollId, campaignId, participantRef, profile.consent_recorded_at || new Date().toISOString())
        .run();
    } catch {
      return { ok: false, status: 409, code: "ALREADY_ASSIGNED", message: "Tester is already assigned to this campaign." };
    }

    await writeRedactedAuditLog(env, {
      userId: adminUser.id,
      actorType: "admin",
      eventType: "admin.tester_assigned",
      targetId: campaignId,
      ipAddress: clientIp,
      requestId,
      metadata: { participant_ref: participantRef, reason },
      outcome: "success"
    });
    return { ok: true, status: 201, enrollment_id: enrollId, participant_ref: participantRef };
  }

  if (action === "record_enrollment_status") {
    const enrollmentId = String(body?.enrollment_id || "").trim();
    const nextStatus = String(body?.enrollment_status || "").trim();
    const reason = String(body?.reason || "").trim().slice(0, 240);
    const evidenceRef = typeof body?.evidence_ref === "string" ? body.evidence_ref.trim().slice(0, 240) : null;
    if (!enrollmentId || !["assigned", "opted_in_reported", "opted_in_verified", "dropped"].includes(nextStatus) || reason.length < 4) {
      return { ok: false, status: 400, code: "INVALID_ENROLLMENT_UPDATE", message: "enrollment_id, valid enrollment_status, and reason are required." };
    }
    const upd = await env.DB.prepare(
      "UPDATE human_tester_enrollments SET enrollment_status = ?, evidence_ref = COALESCE(?, evidence_ref), recorded_at = datetime('now') WHERE id = ?"
    )
      .bind(nextStatus, evidenceRef, enrollmentId)
      .run();
    if (Number(upd?.meta?.changes || 0) === 0) {
      return { ok: false, status: 404, code: "ENROLLMENT_NOT_FOUND", message: "Enrollment record not found." };
    }
    await writeRedactedAuditLog(env, {
      userId: adminUser.id,
      actorType: "admin",
      eventType: "admin.enrollment_status_recorded",
      targetId: enrollmentId,
      ipAddress: clientIp,
      requestId,
      metadata: { enrollment_status: nextStatus, reason, evidence_ref: evidenceRef },
      outcome: "success"
    });
    return { ok: true, status: 200, enrollment_id: enrollmentId, enrollment_status: nextStatus };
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
    const [deadJobsRes, staleLeasesRes, reviewOrdersRes, offlineDevsRes, grantDelayedRes] = await Promise.all([
      env.DB.prepare("SELECT id, campaign_id, app_package, last_error_code FROM qa_jobs WHERE status = 'dead_letter' LIMIT 20").all(),
      env.DB.prepare("SELECT id, campaign_id, assigned_device_id, leased_until FROM qa_jobs WHERE status IN ('leased', 'running') AND leased_until < datetime('now') LIMIT 20").all(),
      env.DB.prepare("SELECT id, campaign_id, review_reason FROM payment_orders WHERE lifecycle_state = 'review_required' OR status = 'review_required' LIMIT 20").all(),
      env.DB.prepare("SELECT device_id, label, last_heartbeat_at FROM registered_devices WHERE owner_approved = 1 AND status = 'active' AND (last_heartbeat_at IS NULL OR last_heartbeat_at < datetime('now', '-60 minutes')) LIMIT 20").all(),
      env.DB.prepare(
        `SELECT osr.order_id, osr.amount_cents, osr.currency
         FROM order_settlement_receipts osr
         LEFT JOIN service_entitlements se ON se.order_id = osr.order_id
         WHERE se.id IS NULL
         LIMIT 20`
      ).all()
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

    for (const a of derived) {
      await env.DB.prepare(
        `INSERT OR IGNORE INTO ops_alerts (id, dedup_key, severity, category, title, detail, related_entity_type, related_entity_id, href, state)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')`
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
          a.href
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
    metadata: { campaign_id: existing.campaign_id, reason, provider_refund_status: providerStatus },
    outcome: "success"
  });

  const updated = await env.DB.prepare("SELECT * FROM retest_refund_requests WHERE id = ? LIMIT 1").bind(reqId).first();
  return { ok: true, status: 200, request: updated };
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
    const items = [];
    for (const t of ticketsRes.results || []) {
      const msgsRes = await env.DB.prepare(
        "SELECT id, ticket_id, author_role, author_alias, visibility, body, created_at FROM v12b_support_messages WHERE ticket_id = ? ORDER BY created_at ASC LIMIT 100"
      )
        .bind(t.id)
        .all();
      items.push({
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
        messages: msgsRes.results || []
      });
    }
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
    testerRow,
    dailyOrdersRes,
    dailyCampsRes,
    dailyQaRunsRes
  ] = await Promise.all([
    env.DB.prepare(
      `SELECT currency, SUM(amount_cents) AS total_minor
       FROM payment_fulfillments
       WHERE fulfilled_at >= ?
       GROUP BY currency`
    )
      .bind(fromIso)
      .all(),
    env.DB.prepare("SELECT COUNT(*) AS cnt FROM payment_fulfillments WHERE fulfilled_at >= ?").bind(fromIso).first(),
    env.DB.prepare("SELECT COUNT(*) AS cnt FROM campaign_entitlements WHERE source_type = 'admin_waiver' AND created_at >= ?").bind(fromIso).first(),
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
    env.DB.prepare("SELECT COUNT(*) AS cnt FROM retest_refund_requests WHERE request_type = 'retest' AND created_at >= ?").bind(fromIso).first(),
    env.DB.prepare("SELECT COUNT(*) AS cnt FROM payment_orders WHERE lifecycle_state IN ('refunded', 'partially_refunded') AND created_at >= ?").bind(fromIso).first(),
    env.DB.prepare("SELECT user_id, COUNT(*) AS cnt FROM payment_fulfillments GROUP BY user_id").all(),
    env.DB.prepare("SELECT COUNT(*) AS cnt FROM registered_devices WHERE owner_approved = 1 AND status = 'active'").first(),
    env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM testers WHERE consent_state = 'consented' AND status = 'active' AND identity_verified = 1"
    )
      .first()
      .catch(() =>
        env.DB.prepare("SELECT COUNT(*) AS cnt FROM tester_registry WHERE consent_status = 'consented' AND availability_status = 'available'")
          .first()
          .catch(() => ({ cnt: 0 }))
      ),
    env.DB.prepare(
      `SELECT substr(fulfilled_at, 1, 10) AS date_utc, COUNT(*) AS paid_orders, SUM(CASE WHEN currency = 'USD' THEN amount_cents ELSE 0 END) AS rev_usd_minor
       FROM payment_fulfillments
       WHERE fulfilled_at >= ?
       GROUP BY substr(fulfilled_at, 1, 10)
       ORDER BY date_utc ASC`
    )
      .bind(fromIso)
      .all(),
    env.DB.prepare(
      `SELECT substr(created_at, 1, 10) AS date_utc, COUNT(*) AS cnt
       FROM campaigns
       WHERE created_at >= ?
       GROUP BY substr(created_at, 1, 10)
       ORDER BY date_utc ASC`
    )
      .bind(fromIso)
      .all(),
    env.DB.prepare(
      `SELECT substr(started_at, 1, 10) AS date_utc, COUNT(*) AS cnt
       FROM qa_runs
       WHERE evidence_status = 'verified' AND started_at >= ?
       GROUP BY substr(started_at, 1, 10)
       ORDER BY date_utc ASC`
    )
      .bind(fromIso)
      .all()
  ]);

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
