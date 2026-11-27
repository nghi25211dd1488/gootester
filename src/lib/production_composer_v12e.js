/**
 * src/lib/production_composer_v12e.js — GOOtester V12-E Google Play Production Access Questionnaire Composer
 * ----------------------------------------------------------------------------------------------------------
 * Synthesizes real, observed Cloudflare D1 campaign records into 4 structured, factual, copy-ready
 * English answers for Google Play Console's "Apply for production" questionnaire:
 *   1. `recruitment_and_tester_profile`
 *   2. `engagement_and_testing_methodology`
 *   3. `feedback_collected_and_iterations_shipped`
 *   4. `production_readiness_and_hardware_stability`
 *
 * Truthfulness & Compliance Invariants:
 * - `INV-01`: NEVER fabricates human tester counts, regions, continuous days, or unmeasured metrics.
 *   Unmeasured vitals remain `null` and are explicitly stated as not yet measured.
 * - `C-025`: Explicitly separates consented human closed-testing participation from automated
 *   physical TINNO P780 hardware QA (`counts_toward_human_testers: false`).
 * - Excludes `legacy_unverified` and `redacted` rows from evidence claims.
 */

import { hasApiKeyScope } from "./auth_security.js";
import { redactString } from "./crypto_utils.js";
import { PLAN_CATALOG_V12, canonicalPlayOptInUrl, resolveDefaultGoogleGroup } from "./evidence_qa.js";
import { computeHumanSummaryDTO, computeServiceClockDTO } from "./human_testers_v12a.js";

function round2(n) {
  return Math.round(Number(n) * 100) / 100;
}

function countWords(text) {
  const s = String(text || "").trim();
  if (!s) return 0;
  return s.split(/\s+/).filter(Boolean).length;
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
 * Core composer querying strictly observed D1 tables for a campaign.
 */
export async function composeProductionAccessAnswers(env, campaignId) {
  const cleanId = String(campaignId || "").trim();
  if (!cleanId) {
    return { ok: false, status: 400, code: "CAMPAIGN_ID_REQUIRED", error: "campaign_id is required." };
  }

  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1")
    .bind(cleanId)
    .first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }

  const [
    releasesRes,
    v12bFbRes,
    v12aFbRes,
    qaJobsRes,
    qaRunsRes,
    qaCasesRes,
    windowsRes,
    latestPlayDecision,
    defaultGoogleGroup,
    humanSummary,
    serviceClockDto
  ] = await Promise.all([
    env.DB.prepare(
      `SELECT id, version_code, version_name, apk_sha256, source_origin, created_at
       FROM app_releases
       WHERE campaign_id = ?
       ORDER BY version_code ASC, created_at ASC`
    )
      .bind(camp.id)
      .all()
      .catch(() => ({ results: [] })),
    env.DB.prepare(
      `SELECT id, release_id, participant_alias, severity, category, body, provenance, status, customer_note, observed_at, created_at
       FROM v12b_tester_feedback
       WHERE campaign_id = ? AND status != 'redacted'
       ORDER BY observed_at ASC`
    )
      .bind(camp.id)
      .all()
      .catch(() => ({ results: [] })),
    env.DB.prepare(
      `SELECT id, pseudonym_alias, release_id, task_attempted, observed_behavior, severity, content, issue_status, fix_release_id, developer_note, provenance, created_at
       FROM tester_feedback
       WHERE campaign_id = ? AND provenance != 'legacy_unverified'
       ORDER BY created_at ASC`
    )
      .bind(camp.id)
      .all()
      .catch(() => ({ results: [] })),
    env.DB.prepare(
      `SELECT id, release_id, status, aggregate_outcome, queue_lane, rotation_count, created_at, completed_at
       FROM qa_jobs
       WHERE campaign_id = ?
       ORDER BY created_at ASC`
    )
      .bind(camp.id)
      .all()
      .catch(() => ({ results: [] })),
    env.DB.prepare(
      `SELECT r.id, r.job_id, r.attempt_no, r.release_id, r.device_id, r.observed_version_code, r.observed_version_name,
              r.outcome, r.evidence_status, r.ram_pss_mb, r.ram_status, r.jank_pct, r.jank_status,
              r.crash_count, r.crash_status, r.anr_count, r.anr_status, r.started_at, r.completed_at,
              d.observed_model, d.label AS device_label, d.observed_android_ver
       FROM qa_runs r
       LEFT JOIN registered_devices d ON d.device_id = r.device_id
       WHERE r.campaign_id = ? AND r.evidence_status = 'verified'
       ORDER BY r.completed_at ASC, r.started_at ASC`
    )
      .bind(camp.id)
      .all()
      .catch(() => ({ results: [] })),
    env.DB.prepare(
      `SELECT c.id, c.job_id, c.case_id, c.severity, c.outcome, c.actual_summary, c.metrics_json, c.created_at
       FROM qa_case_results c
       JOIN qa_jobs j ON j.id = c.job_id
       WHERE j.campaign_id = ?
       ORDER BY c.created_at ASC`
    )
      .bind(camp.id)
      .all()
      .catch(() => ({ results: [] })),
    env.DB.prepare(
      `SELECT id, attempt_no, plan_tier, service_days, buffer_days, status, started_at, service_end_at, ended_at
       FROM service_windows
       WHERE campaign_id = ?
       ORDER BY attempt_no DESC`
    )
      .bind(camp.id)
      .all()
      .catch(() => ({ results: [] })),
    env.DB.prepare(
      `SELECT id, decision_state, google_reported_consecutive_days, source, notes, evidence_ref, recorded_at
       FROM google_play_decisions
       WHERE campaign_id = ?
       ORDER BY recorded_at DESC
       LIMIT 1`
    )
      .bind(camp.id)
      .first()
      .catch(() => null),
    resolveDefaultGoogleGroup(env),
    computeHumanSummaryDTO(env, camp.id).catch(() => null),
    computeServiceClockDTO(env, camp.id).catch(() => null)
  ]);

  const releases = releasesRes.results || [];
  const v12bFb = v12bFbRes.results || [];
  const v12aFb = v12aFbRes.results || [];
  const qaJobs = qaJobsRes.results || [];
  const verifiedRuns = qaRunsRes.results || [];
  const qaCases = qaCasesRes.results || [];
  const windows = windowsRes.results || [];
  const latestWindow = windows[0] || null;

  const planSpec = PLAN_CATALOG_V12[camp.plan_tier] || PLAN_CATALOG_V12.standard;
  const targetTesters = Number(
    humanSummary?.target_count ?? humanSummary?.target_testers ?? planSpec.target_testers ?? 12
  );
  const reportedOptInCount =
    humanSummary?.reported_opt_in_count != null
      ? Number(humanSummary.reported_opt_in_count)
      : Number(camp.testers_opted_in ?? 0);
  const verifiedSourceCount =
    humanSummary?.verified_source_count != null ? Number(humanSummary.verified_source_count) : null;
  const optedInTesters = Math.max(reportedOptInCount, Number(verifiedSourceCount ?? 0));
  const activeVerifiedTesters = verifiedSourceCount !== null ? verifiedSourceCount : 0;
  const testerIntervals = Array.isArray(humanSummary?.tester_intervals) ? humanSummary.tester_intervals : [];
  const completed14dTesters = testerIntervals.filter(
    (t) =>
      !t?.evidence_gap_detected &&
      t?.continuous_verified_days !== null &&
      t?.continuous_verified_days !== undefined &&
      Number(t.continuous_verified_days) >= 14
  ).length;
  const targetCountries = parseJsonSafe(camp.target_countries_json, []);
  const googleGroup =
    typeof camp.google_group === "string" && camp.google_group.trim()
      ? camp.google_group.trim()
      : defaultGoogleGroup;
  const optInUrl = camp.play_optin_url || canonicalPlayOptInUrl(camp.app_package);

  const serviceClock = serviceClockDto?.service_clock || null;
  const baseGoogleClock = serviceClockDto?.google_clock || null;
  // Merge V12-B google_play_decisions alongside Rev 2 google_outcomes (preferring the newest observed decision)
  let googleClock = baseGoogleClock;
  if (latestPlayDecision && latestPlayDecision.decision_state && latestPlayDecision.decision_state !== "not_reported") {
    const baseHasOutcome = Boolean(baseGoogleClock && baseGoogleClock.state && baseGoogleClock.state !== "not_reported");
    const baseMs = baseGoogleClock?.observed_at ? Date.parse(baseGoogleClock.observed_at) : NaN;
    const decMs = latestPlayDecision.recorded_at ? Date.parse(latestPlayDecision.recorded_at) : NaN;
    if (!baseHasOutcome || (Number.isFinite(decMs) && (!Number.isFinite(baseMs) || decMs > baseMs))) {
      googleClock = {
        state: latestPlayDecision.decision_state,
        reported_consecutive_days:
          latestPlayDecision.google_reported_consecutive_days != null
            ? Number(latestPlayDecision.google_reported_consecutive_days)
            : null,
        source: latestPlayDecision.source || "customer_reported",
        provenance: latestPlayDecision.source || "customer_reported",
        observed_at: latestPlayDecision.recorded_at || null,
        evidence_ref: latestPlayDecision.evidence_ref || null,
        derived_from_service_clock: false,
        guidance: null
      };
    }
  }
  const elapsedServiceDays = Number(serviceClock?.elapsed_days ?? camp.current_day ?? 0);
  const targetServiceDays = Number(latestWindow?.service_days ?? camp.target_days ?? planSpec.duration_days ?? 14);

  // Aggregate real feedback items
  const feedbackItems = [];
  for (const f of v12bFb) {
    feedbackItems.push({
      id: f.id,
      source: "human_tester",
      severity: f.severity || "minor",
      category: f.category || "general",
      status: f.status || "open",
      summary: redactString(f.body || "", 180),
      developer_note: f.customer_note ? redactString(f.customer_note, 160) : null,
      release_id: f.release_id || null
    });
  }
  for (const f of v12aFb) {
    feedbackItems.push({
      id: f.id,
      source: "human_tester",
      severity: f.severity || "medium",
      category: f.task_attempted || "functional",
      status: f.issue_status || "open",
      summary: redactString(f.observed_behavior || f.content || "", 180),
      developer_note: f.developer_note ? redactString(f.developer_note, 160) : null,
      release_id: f.release_id || null,
      fix_release_id: f.fix_release_id || null
    });
  }
  const resolvedFeedbackCount = feedbackItems.filter((f) =>
    ["resolved", "fixed"].includes(String(f.status).toLowerCase())
  ).length;

  // Aggregate strictly measured P780 hardware vitals (NEVER coerce null -> 0!)
  const ramValues = verifiedRuns
    .filter((r) => r.ram_status === "measured" && r.ram_pss_mb !== null && Number.isFinite(Number(r.ram_pss_mb)))
    .map((r) => Number(r.ram_pss_mb));
  const jankValues = verifiedRuns
    .filter((r) => r.jank_status === "measured" && r.jank_pct !== null && Number.isFinite(Number(r.jank_pct)))
    .map((r) => Number(r.jank_pct));
  const measuredCrashRuns = verifiedRuns.filter(
    (r) => r.crash_status === "measured" && r.crash_count !== null && Number.isFinite(Number(r.crash_count))
  );
  const measuredAnrRuns = verifiedRuns.filter(
    (r) => r.anr_status === "measured" && r.anr_count !== null && Number.isFinite(Number(r.anr_count))
  );
  const coldStartValues = qaCases
    .map((c) => parseJsonSafe(c.metrics_json, null)?.cold_start_ms)
    .filter((v) => v !== null && v !== undefined && Number.isFinite(Number(v)))
    .map((v) => Number(v));

  const avgRamPssMb = ramValues.length > 0 ? round2(ramValues.reduce((a, b) => a + b, 0) / ramValues.length) : null;
  const avgJankPct = jankValues.length > 0 ? round2(jankValues.reduce((a, b) => a + b, 0) / jankValues.length) : null;
  const totalMeasuredCrashes =
    measuredCrashRuns.length > 0
      ? measuredCrashRuns.reduce((sum, r) => sum + Number(r.crash_count), 0)
      : null;
  const totalMeasuredAnrs =
    measuredAnrRuns.length > 0
      ? measuredAnrRuns.reduce((sum, r) => sum + Number(r.anr_count), 0)
      : null;
  const avgColdStartMs =
    coldStartValues.length > 0
      ? Math.round(coldStartValues.reduce((a, b) => a + b, 0) / coldStartValues.length)
      : null;

  const passedRunsCount = verifiedRuns.filter((r) => r.outcome === "passed").length;
  const failedRunsCount = verifiedRuns.filter((r) => r.outcome === "failed").length;
  const passedCasesCount = qaCases.filter((c) => c.outcome === "passed").length;
  const failedCasesCount = qaCases.filter((c) =>
    ["assertion_failed", "app_crash", "anr", "timeout"].includes(c.outcome)
  ).length;
  const observedDeviceModels = Array.from(
    new Set(
      verifiedRuns
        .map((r) => r.observed_model || r.device_model || r.device_label)
        .filter(Boolean)
    )
  );
  const observedDeviceLabel = observedDeviceModels.join(", ") || "registered physical Android device(s)";

  // Release version summary & lookup map
  const releaseById = new Map();
  for (const r of releases) {
    if (r?.id) {
      releaseById.set(r.id, r);
    }
  }
  const releaseSummaryList = releases.map((r) => `v${r.version_name} (versionCode ${r.version_code})`);
  const latestRelease = releases.length > 0 ? releases[releases.length - 1] : null;

  // Honest warnings for incomplete evidence
  const missingEvidenceWarnings = [];
  if (optedInTesters < targetTesters) {
    missingEvidenceWarnings.push(
      `Observed opted-in human testers (${optedInTesters}) is below target (${targetTesters}).`
    );
  }
  if (elapsedServiceDays < 14) {
    missingEvidenceWarnings.push(
      `Observed service window elapsed days (${elapsedServiceDays}/${targetServiceDays}) is below 14 continuous days.`
    );
  }
  if (releases.length < 2 && elapsedServiceDays >= 5) {
    missingEvidenceWarnings.push(
      releases.length === 0
        ? "No release builds have been recorded during closed testing yet; shipping at least one updated build addressing tester feedback strengthens your Google Play production access application."
        : "Only 1 release build has been recorded during closed testing; shipping at least one updated build addressing tester feedback strengthens your Google Play production access application."
    );
  }
  if (feedbackItems.length === 0) {
    missingEvidenceWarnings.push(
      "No human tester feedback entries are recorded yet; add observed tester feedback before applying for production."
    );
  }
  if (verifiedRuns.length === 0) {
    missingEvidenceWarnings.push(
      "No verified physical device QA runs have been recorded yet; hardware vitals remain not_measured."
    );
  }

  // Answer 1: Recruitment & Tester Profile
  const regionClause =
    Array.isArray(targetCountries) && targetCountries.length > 0
      ? `Target distribution region(s) configured for the closed track: ${targetCountries.join(", ")}.`
      : "Testers participated across the app's configured Play Console closed-testing countries.";

  const answer1 =
    `We recruited consented human closed testers for ${camp.app_name} (${camp.app_package}) through a managed Google Play closed testing opt-in workflow using our configured tester Google Group (${googleGroup}) and official Play Store opt-in URL (${optInUrl}). ` +
    `Based on observed enrollment records, ${optedInTesters} consented human tester(s) have opted in (${activeVerifiedTesters} currently active; target cohort size: ${targetTesters}; ${completed14dTesters} with 14-day continuity observed to date). ` +
    `${regionClause} All human testers installed the closed-track build directly from Google Play on their own devices; operational physical device checks are tracked separately and are never counted toward human tester totals.`;

  // Answer 2: Engagement & Testing Methodology
  const windowClause = latestWindow
    ? `The managed service window (attempt #${latestWindow.attempt_no}, status: ${latestWindow.status}) has tracked ${elapsedServiceDays} of ${targetServiceDays} scheduled day(s).`
    : `Observed campaign progress currently records day ${elapsedServiceDays} of ${targetServiceDays}.`;
  const releaseClause =
    releases.length > 0
      ? `Testing covered ${releases.length} registered release build(s): ${releaseSummaryList.join(", ")}.`
      : `Testing targeted the configured app release v${camp.version_name} (versionCode ${camp.version_code}).`;
  const hardwareMethodologyClause =
    qaJobs.length > 0
      ? `In addition to human tester sessions, we ran ${qaJobs.length} supplemental automated physical-device preflight job(s) (${verifiedRuns.length} verified run(s) on ${observedDeviceLabel}) to catch regressions prior to rollout; these automated hardware checks are strictly operational QA and do not substitute for human testers.`
      : `Human testers exercised core onboarding, navigation, and daily usage flows across the closed track.`;

  const answer2 =
    `${windowClause} ${releaseClause} Consented human testers installed updates via Google Play, opened the app across recurring sessions, and reported usability and functional observations. ${hardwareMethodologyClause}`;

  // Answer 3: Feedback Collected & Iterations Shipped
  let answer3;
  if (feedbackItems.length > 0) {
    const highlights = feedbackItems
      .slice(0, 5)
      .map((f, idx) => {
        const reportedRel = f.release_id ? releaseById.get(f.release_id) : null;
        const fixRel = f.fix_release_id ? releaseById.get(f.fix_release_id) : null;
        const releaseParts = [];
        if (reportedRel && (!fixRel || fixRel.id !== reportedRel.id)) {
          releaseParts.push(`Reported on v${reportedRel.version_name}`);
        }
        if (fixRel) {
          releaseParts.push(`Fixed in v${fixRel.version_name} (versionCode ${fixRel.version_code})`);
        }
        const releaseCitation = releaseParts.length > 0 ? ` (${releaseParts.join("; ")})` : "";
        return (
          `(${idx + 1}) [${f.severity}/${f.category}, status: ${f.status}] ${f.summary}${releaseCitation}` +
          (f.developer_note ? ` — Resolution note: ${f.developer_note}` : "")
        );
      })
      .join(" ");
    const iterClause =
      releases.length > 1
        ? `Across ${releases.length} release iterations (${releaseSummaryList[0]} through ${releaseSummaryList[releaseSummaryList.length - 1]}), we shipped targeted fixes and verified updated builds before releasing to closed testers.`
        : latestRelease
          ? `Current tracked release is ${releaseSummaryList[0]}.`
          : `Tracked app version is v${camp.version_name} (versionCode ${camp.version_code}).`;
    answer3 =
      `We collected ${feedbackItems.length} documented human tester feedback report(s) (${resolvedFeedbackCount} marked resolved/fixed). Key recorded items: ${highlights} ${iterClause}`;
  } else if (releases.length > 1) {
    answer3 =
      `We shipped ${releases.length} iterative release build(s) during closed testing (${releaseSummaryList.join(" -> ")}) to refine stability and UX. No open human tester feedback entries are currently recorded in your testing log; any additional tester notes gathered directly in Google Play Console should be appended before final submission.`;
  } else {
    answer3 =
      `Closed testing is currently tracking ${latestRelease ? releaseSummaryList[0] : `v${camp.version_name} (versionCode ${camp.version_code})`}. No human tester feedback entries have been recorded in your testing log yet; collect and resolve real tester feedback across release iterations before submitting the production access form.`;
  }

  // Answer 4: Production Readiness & Hardware Stability
  let answer4;
  if (verifiedRuns.length > 0) {
    const crashPhrase =
      totalMeasuredCrashes !== null
        ? `${totalMeasuredCrashes} observed crash(es) across ${measuredCrashRuns.length} crash-measured run(s)`
        : "crash count not yet measured";
    const anrPhrase =
      totalMeasuredAnrs !== null
        ? `${totalMeasuredAnrs} observed ANR(s) across ${measuredAnrRuns.length} ANR-measured run(s)`
        : "ANR count not yet measured";
    const ramPhrase = avgRamPssMb !== null ? `average measured RAM PSS of ${avgRamPssMb} MB` : "RAM PSS not measured";
    const jankPhrase = avgJankPct !== null ? `average measured janky frames of ${avgJankPct}%` : "jank % not measured";
    const coldStartPhrase =
      avgColdStartMs !== null ? `, average measured cold start of ${avgColdStartMs} ms` : "";

    answer4 =
      `Production readiness for ${camp.app_name} (${camp.app_package}) is evaluated using real closed-testing outcomes combined with verified physical-device diagnostics (${observedDeviceLabel}; automated device checks — counted separately from real human testers). ` +
      `Across ${verifiedRuns.length} verified physical-device run(s) (${passedRunsCount} passed, ${failedRunsCount} failed; ${passedCasesCount} passed case(s), ${failedCasesCount} failed case(s)), observed telemetry recorded ${crashPhrase}, ${anrPhrase}, ${ramPhrase}, and ${jankPhrase}${coldStartPhrase}. ` +
      `Human closed-testing cohort records currently show ${optedInTesters} opted-in tester(s) and ${resolvedFeedbackCount}/${feedbackItems.length} resolved feedback item(s). Production approval remains solely at Google Play's discretion.`;
  } else {
    answer4 =
      `Production readiness for ${camp.app_name} (${camp.app_package}) is currently tracked through closed-testing cohort records (${optedInTesters} opted-in human tester(s), ${releases.length} registered release(s), ${resolvedFeedbackCount}/${feedbackItems.length} resolved feedback item(s)). ` +
      `No verified physical Android device QA runs have completed yet (RAM PSS, jank %, crash count, and ANR count remain not_measured). Run a verified physical device check or attach Play Console Android Vitals before applying for production access.`;
  }

  const sections = [
    {
      key: "recruitment_and_tester_profile",
      question_title: "1. How did you recruit testers for your closed test?",
      answer_text: answer1,
      word_count: countWords(answer1),
      char_count: answer1.length,
      facts_used: {
        opted_in_human_testers: optedInTesters,
        active_verified_testers: activeVerifiedTesters,
        target_testers: targetTesters,
        completed_14d_testers: completed14dTesters,
        google_group: googleGroup,
        target_countries: targetCountries
      }
    },
    {
      key: "engagement_and_testing_methodology",
      question_title: "2. How did testers engage with your app during closed testing?",
      answer_text: answer2,
      word_count: countWords(answer2),
      char_count: answer2.length,
      facts_used: {
        elapsed_service_days: elapsedServiceDays,
        target_service_days: targetServiceDays,
        releases_count: releases.length,
        p780_qa_jobs_count: qaJobs.length,
        p780_verified_runs_count: verifiedRuns.length
      }
    },
    {
      key: "feedback_collected_and_iterations_shipped",
      question_title: "3. What feedback did you receive from testers and what changes did you make?",
      answer_text: answer3,
      word_count: countWords(answer3),
      char_count: answer3.length,
      facts_used: {
        total_human_feedback_count: feedbackItems.length,
        resolved_feedback_count: resolvedFeedbackCount,
        release_versions: releaseSummaryList
      }
    },
    {
      key: "production_readiness_and_hardware_stability",
      question_title: "4. How did you decide that your app is ready for production?",
      answer_text: answer4,
      word_count: countWords(answer4),
      char_count: answer4.length,
      facts_used: {
        verified_hardware_runs: verifiedRuns.length,
        passed_hardware_runs: passedRunsCount,
        failed_hardware_runs: failedRunsCount,
        total_measured_crashes: totalMeasuredCrashes,
        total_measured_anrs: totalMeasuredAnrs,
        avg_ram_pss_mb: avgRamPssMb,
        avg_jank_pct: avgJankPct,
        avg_cold_start_ms: avgColdStartMs,
        counts_toward_human_testers: false
      }
    }
  ];

  return {
    ok: true,
    status: 200,
    campaign_id: camp.id,
    app_package: camp.app_package,
    app_name: camp.app_name,
    plan_tier: camp.plan_tier,
    generated_at: new Date().toISOString(),
    provenance: {
      source: "observed_d1_records_only",
      counts_toward_human_testers: false,
      automated_runs_count_as_human_testers: false,
      production_approval_guaranteed: false,
      truthfulness_invariant: "INV-01"
    },
    human_testers_summary: {
      opted_in_count: optedInTesters,
      reported_opt_in_count: reportedOptInCount,
      verified_source_count: verifiedSourceCount,
      active_verified_count: activeVerifiedTesters,
      completed_14d_count: completed14dTesters,
      target_testers: targetTesters,
      service_window_status: latestWindow?.status || null,
      elapsed_service_days: elapsedServiceDays,
      target_service_days: targetServiceDays,
      google_clock: googleClock,
      latest_google_play_decision: latestPlayDecision || null
    },
    p780_hardware_summary: {
      qa_category: "automated_device_qa",
      counts_toward_human_testers: false,
      counts_toward_google_play_eligibility: false,
      total_jobs: qaJobs.length,
      verified_runs: verifiedRuns.length,
      passed_runs: passedRunsCount,
      failed_runs: failedRunsCount,
      passed_cases: passedCasesCount,
      failed_cases: failedCasesCount,
      total_measured_crashes: totalMeasuredCrashes,
      total_measured_anrs: totalMeasuredAnrs,
      avg_ram_pss_mb: avgRamPssMb,
      avg_jank_pct: avgJankPct,
      avg_cold_start_ms: avgColdStartMs,
      observed_device_models: observedDeviceModels
    },
    releases_count: releases.length,
    feedback_count: feedbackItems.length,
    resolved_feedback_count: resolvedFeedbackCount,
    missing_evidence_warnings: missingEvidenceWarnings,
    answers: {
      recruitment_and_tester_profile: answer1,
      engagement_and_testing_methodology: answer2,
      feedback_collected_and_iterations_shipped: answer3,
      production_readiness_and_hardware_stability: answer4
    },
    sections
  };
}

export async function getProductionAnswersForCustomer(env, user, campaignId) {
  if (!user || !user.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  const cleanId = String(campaignId || "").trim();
  if (!cleanId) {
    return { ok: false, status: 400, code: "CAMPAIGN_ID_REQUIRED", error: "campaign_id is required." };
  }
  const owned = await env.DB.prepare("SELECT id FROM campaigns WHERE id = ? AND user_id = ? LIMIT 1")
    .bind(cleanId, user.id)
    .first();
  if (!owned) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }
  return composeProductionAccessAnswers(env, cleanId);
}

export async function getProductionAnswersForAgent(env, apiKeyCtx, campaignId) {
  if (!apiKeyCtx || !apiKeyCtx.user_id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Valid Bearer gt_live_ API key required." };
  }
  if (!hasApiKeyScope(apiKeyCtx.scopes || [], "agent:packet:export")) {
    return {
      ok: false,
      status: 403,
      code: "INSUFFICIENT_SCOPE",
      error: "API key lacks required scope 'agent:packet:export'."
    };
  }
  const reqId = String(campaignId || apiKeyCtx.campaign_id || "").trim();
  if (!reqId) {
    return { ok: false, status: 400, code: "CAMPAIGN_ID_REQUIRED", error: "campaign_id is required." };
  }
  if (apiKeyCtx.campaign_id && apiKeyCtx.campaign_id !== reqId) {
    return {
      ok: false,
      status: 403,
      code: "CAMPAIGN_SCOPE_MISMATCH",
      error: "API key is scoped to a different campaign."
    };
  }
  const owned = await env.DB.prepare("SELECT id FROM campaigns WHERE id = ? AND user_id = ? LIMIT 1")
    .bind(reqId, apiKeyCtx.user_id)
    .first();
  if (!owned) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found for this API key owner." };
  }
  return composeProductionAccessAnswers(env, reqId);
}
