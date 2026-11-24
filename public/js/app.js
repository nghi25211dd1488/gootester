// GOOtester V12 — Developer Console Module (Strict CSP, Safe DOM, Honest Evidence UX)
import {
  apiFetch,
  clear,
  clearAlertBanner,
  copyToClipboard,
  el,
  formatCurrencyCents,
  formatDateUtc,
  formatMetric,
  renderAlertBanner,
  renderInitialsBadge,
  renderProvenanceBadge,
  safeHref,
  setHidden,
  setText,
  showToast
} from './dom.js';

const TIER_META = {
  basic: { priceCents: 1400, priceUsd: 14, label: 'Basic · 12 humans · 14 service days (+0 buffer)' },
  standard: { priceCents: 2400, priceUsd: 24, label: 'Standard · 15 humans · 14 service days (+2 buffer)' },
  premium: { priceCents: 4900, priceUsd: 49, label: 'Premium · 25 humans · 21 service days (+3 buffer)' }
};

const API_KEYS_PAGE_SIZE = 5;

export function createAppState(searchStr = '') {
  const params = new URLSearchParams(searchStr);
  const rawPlan = (params.get('plan') || '').toLowerCase();
  return {
    urlParams: params,
    user: null,
    campaigns: [],
    activeCampaign: null,
    entitlement: null,
    releases: [],
    qaJobs: [],
    qaRuns: [],
    humanTesters: [],
    honestReport: null,
    legacyRecords: [],
    orders: [],
    apiKeys: [],
    apiKeysPage: 0,
    releaseFilter: 'all',
    selectedTier: Object.prototype.hasOwnProperty.call(TIER_META, rawPlan) ? rawPlan : 'standard',
    creatingNew: params.get('new') === '1',
    currentViewStep: 1,
    activeTab: 'automated',
    ephemeralRawKey: null
  };
}

export function isCampaignEntitled(camp, entitlement) {
  if (!camp) return false;
  if (entitlement && entitlement.status === 'active') return true;
  if (camp.entitlement && camp.entitlement.status === 'active') return true;
  return camp.payment_status === 'paid' || camp.payment_status === 'waived_admin';
}

export function getMaxUnlockedStep(state) {
  const camp = state.creatingNew ? null : state.activeCampaign;
  if (!camp) return 1;
  if (!isCampaignEntitled(camp, state.entitlement)) return 2;
  const launchedStatuses = new Set(['active', 'queued', 'running', 'awaiting_device_capacity', 'completed', 'legacy_unverified']);
  if (launchedStatuses.has(camp.status) || Number(camp.onboarding_step || 0) >= 4) {
    return 4;
  }
  return 3;
}

export function getEffectivePaymentState(camp, entitlement, orders = []) {
  if (entitlement?.source_type === 'admin_waiver' && entitlement.status === 'active') {
    return 'admin_waiver';
  }
  if (entitlement && entitlement.status && entitlement.status !== 'active') {
    return entitlement.status;
  }
  const latestOrder = (orders || []).find((o) => !camp || o.campaign_id === camp.id);
  if (latestOrder) {
    return latestOrder.lifecycle_state || latestOrder.status || camp?.payment_status || 'unpaid';
  }
  return camp?.payment_status || 'unpaid';
}

export function selectTier(state, tier, doc = globalThis.document) {
  const safeTier = Object.prototype.hasOwnProperty.call(TIER_META, tier) ? tier : 'standard';
  state.selectedTier = safeTier;
  const meta = TIER_META[safeTier];

  const options = doc.querySelectorAll?.('.tier-option') || [];
  for (const opt of options) {
    const isSel = opt.getAttribute('data-tier') === safeTier;
    opt.classList.toggle('selected', isSel);
    opt.setAttribute('aria-checked', isSel ? 'true' : 'false');
  }

  setText('btnDodoCheckout', `Pay $${meta.priceUsd} via Dodo Payments ↗`, doc);
  setText('summaryFleetText', meta.label, doc);
}

export function showStepView(state, stepNum, doc = globalThis.document) {
  state.currentViewStep = stepNum;
  for (let i = 1; i <= 4; i += 1) {
    setHidden(`viewStep${i}`, i !== stepNum, doc);
  }
  const camp = state.creatingNew ? null : state.activeCampaign;
  const maxStep = getMaxUnlockedStep(state);

  for (let i = 1; i <= 4; i += 1) {
    const card = doc.getElementById(`stepCard${i}`);
    const circle = doc.getElementById(`stepCircle${i}`);
    if (!card || !circle) continue;
    card.classList.remove('current', 'completed', 'locked');
    if (i === stepNum) {
      card.classList.add('current');
      circle.textContent = `0${i}`;
    } else if (i <= maxStep) {
      card.classList.add('completed');
      circle.textContent = i < maxStep ? '✓' : `0${i}`;
    } else {
      card.classList.add('locked');
      circle.textContent = `0${i}`;
    }
  }

  setText('stepSub1', camp ? camp.app_package : 'Package ID or config', doc);
  const payState = getEffectivePaymentState(camp, state.entitlement, state.orders);
  setText(
    'stepSub2',
    !camp ? 'Locked until Step 1' : `Status: ${payState.replace(/_/g, ' ')}`,
    doc
  );
  setText(
    'stepSub3',
    maxStep < 3 ? 'Requires entitlement' : (maxStep >= 4 ? 'Setup confirmed' : 'Preflight & launch'),
    doc
  );
  const verifiedRuns = (state.qaRuns || []).filter((r) => r.evidence_status === 'verified').length;
  setText(
    'stepSub4',
    maxStep >= 4 ? `${verifiedRuns} verified run${verifiedRuns === 1 ? '' : 's'}` : 'Evidence & CI keys',
    doc
  );
}

export function switchStage4Tab(state, tab, doc = globalThis.document) {
  const tabs = ['automated', 'human', 'report', 'ci', 'billing'];
  const target = tabs.includes(tab) ? tab : 'automated';
  state.activeTab = target;
  for (const key of tabs) {
    const cap = key.charAt(0).toUpperCase() + key.slice(1);
    const btn = doc.getElementById(`tab${cap}`);
    const panel = doc.getElementById(`panel${cap}`);
    if (btn) {
      btn.classList.toggle('active', key === target);
      btn.setAttribute('aria-selected', key === target ? 'true' : 'false');
    }
    if (panel) {
      setHidden(panel, key !== target, doc);
    }
  }
}

export function clearEphemeralRawKey(state, doc = globalThis.document) {
  state.ephemeralRawKey = null;
  setText('rawKeyDisplay', '', doc);
  setText('rawKeyCopyStatus', '', doc);
  setHidden('newRawKeyBanner', true, doc);
}

function parseScopes(raw) {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      return raw.split(',').map((s) => s.trim()).filter(Boolean);
    }
  }
  return ['ci:read'];
}

export function renderAutomatedRuns(state, doc = globalThis.document) {
  const runs = Array.isArray(state.qaRuns) ? state.qaRuns : [];
  const jobs = Array.isArray(state.qaJobs) ? state.qaJobs : [];
  const releases = Array.isArray(state.releases) ? state.releases : [];
  const legacy = Array.isArray(state.legacyRecords) ? state.legacyRecords : [];

  // Release filter dropdown
  const relSelect = doc.getElementById('releaseFilterSelect');
  if (relSelect) {
    clear(relSelect);
    relSelect.appendChild(el('option', { value: 'all', selected: state.releaseFilter === 'all' }, ['All releases'], doc));
    for (const rel of releases) {
      const label = `${rel.id} · v${rel.version_name || '?'} (vc ${rel.version_code ?? '?'})`;
      relSelect.appendChild(
        el('option', { value: String(rel.id), selected: state.releaseFilter === String(rel.id) }, [label], doc)
      );
    }
  }

  const filteredRuns =
    state.releaseFilter === 'all'
      ? runs
      : runs.filter((r) => String(r.release_id || '') === state.releaseFilter);

  const verifiedRuns = runs.filter((r) => r.evidence_status === 'verified');
  const passedCount = verifiedRuns.filter((r) => r.outcome === 'passed').length;
  const failedCount = verifiedRuns.filter((r) => r.outcome === 'failed').length;
  const inconclusiveCount = verifiedRuns.filter((r) => r.outcome === 'inconclusive').length;

  setText('s4VerifiedSummary', `${verifiedRuns.length} verified run${verifiedRuns.length === 1 ? '' : 's'}`, doc);
  setText('s4KpiRuns', String(verifiedRuns.length), doc);
  setText(
    's4KpiRunsBreakdown',
    `Passed: ${passedCount} · Failed: ${failedCount} · Inconclusive: ${inconclusiveCount}`,
    doc
  );

  // Compute honest measured averages strictly over verified runs with status === 'measured'
  const ramMeasured = verifiedRuns.filter((r) => r.ram_status === 'measured' && r.ram_pss_mb !== null && r.ram_pss_mb !== undefined);
  const jankMeasured = verifiedRuns.filter((r) => r.jank_status === 'measured' && r.jank_pct !== null && r.jank_pct !== undefined);
  const crashMeasured = verifiedRuns.filter((r) => r.crash_status === 'measured' && r.crash_count !== null && r.crash_count !== undefined);
  const anrMeasured = verifiedRuns.filter((r) => r.anr_status === 'measured' && r.anr_count !== null && r.anr_count !== undefined);

  const avgRam = ramMeasured.length
    ? ramMeasured.reduce((acc, r) => acc + Number(r.ram_pss_mb), 0) / ramMeasured.length
    : null;
  const avgJank = jankMeasured.length
    ? jankMeasured.reduce((acc, r) => acc + Number(r.jank_pct), 0) / jankMeasured.length
    : null;
  const sumCrashes = crashMeasured.length
    ? crashMeasured.reduce((acc, r) => acc + Number(r.crash_count), 0)
    : null;
  const sumAnrs = anrMeasured.length
    ? anrMeasured.reduce((acc, r) => acc + Number(r.anr_count), 0)
    : null;

  setText('s4KpiRam', formatMetric(avgRam, ramMeasured.length ? 'measured' : 'not_measured', 'MB', ramMeasured.length || null), doc);
  setText('s4KpiJank', formatMetric(avgJank, jankMeasured.length ? 'measured' : 'not_measured', '%', jankMeasured.length || null), doc);
  if (crashMeasured.length > 0 && anrMeasured.length > 0) {
    setText('s4KpiCrashes', `${sumCrashes} / ${sumAnrs} (n=${crashMeasured.length})`, doc);
  } else {
    setText('s4KpiCrashes', '— / Not measured', doc);
  }

  // Runs table
  const runsBody = doc.getElementById('qaRunsTableBody');
  if (runsBody) {
    clear(runsBody);
    if (!filteredRuns.length) {
      runsBody.appendChild(
        el(
          'tr',
          {},
          [
            el(
              'td',
              { colSpan: 9, className: 'text-center text-muted' },
              ['No automated QA runs recorded for this release yet. Queued jobs appear below.'],
              doc
            )
          ],
          doc
        )
      );
    } else {
      for (const r of filteredRuns) {
        const obsVer =
          r.observed_version_name || r.observed_version_code
            ? `v${r.observed_version_name || '?'} (vc ${r.observed_version_code ?? '?'})`
            : '— / Not measured';
        const crashStr =
          r.crash_status === 'measured' && r.anr_status === 'measured'
            ? `${formatMetric(r.crash_count, r.crash_status)} / ${formatMetric(r.anr_count, r.anr_status)}`
            : '— / Not measured';
        const traceParts = [
          r.rejection_reason ? `Reason: ${r.rejection_reason}` : '',
          r.manifest_sha256 ? `SHA256: ${String(r.manifest_sha256).slice(0, 16)}` : 'No manifest hash'
        ].filter(Boolean);

        runsBody.appendChild(
          el(
            'tr',
            {},
            [
              el('td', { className: 'mono text-xs' }, [String(r.id || '—')], doc),
              el('td', { className: 'mono text-xs' }, [
                el('div', { className: 'fw-600' }, [String(r.release_id || '—')], doc),
                el('div', { className: 'text-muted' }, [obsVer], doc)
              ], doc),
              el('td', { className: 'mono text-xs' }, [String(r.device_id || '—')], doc),
              el('td', {}, [renderProvenanceBadge(r.outcome || 'unknown', doc)], doc),
              el('td', {}, [renderProvenanceBadge(r.evidence_status || 'not_measured', doc)], doc),
              el('td', { className: 'mono text-xs' }, [formatMetric(r.ram_pss_mb, r.ram_status, 'MB')], doc),
              el('td', { className: 'mono text-xs' }, [formatMetric(r.jank_pct, r.jank_status, '%')], doc),
              el('td', { className: 'mono text-xs' }, [crashStr], doc),
              el('td', { className: 'mono text-xs cell-truncate text-muted' }, [traceParts.join(' · ')], doc)
            ],
            doc
          )
        );
      }
    }
  }

  // Jobs table
  const jobsBody = doc.getElementById('qaJobsTableBody');
  if (jobsBody) {
    clear(jobsBody);
    if (!jobs.length) {
      jobsBody.appendChild(
        el(
          'tr',
          {},
          [
            el(
              'td',
              { colSpan: 8, className: 'text-center text-muted' },
              ['No automated QA jobs queued yet.'],
              doc
            )
          ],
          doc
        )
      );
    } else {
      for (const j of jobs) {
        const errText = j.last_error_code
          ? `${j.last_error_code}${j.last_error_message ? `: ${j.last_error_message}` : ''}`
          : '—';
        jobsBody.appendChild(
          el(
            'tr',
            {},
            [
              el('td', { className: 'mono text-xs' }, [String(j.id || '—')], doc),
              el('td', { className: 'mono text-xs' }, [String(j.release_id || '—')], doc),
              el('td', { className: 'mono text-xs' }, [String(j.operation_type || 'smoke_qa')], doc),
              el('td', {}, [renderProvenanceBadge(j.status || 'queued', doc)], doc),
              el('td', { className: 'mono text-xs' }, [`${j.attempt_no ?? 0} / ${j.max_attempts ?? 3}`], doc),
              el('td', { className: 'mono text-xs' }, [String(j.assigned_device_id || 'Unassigned')], doc),
              el('td', { className: 'mono text-xs cell-truncate text-muted' }, [errText], doc),
              el('td', { className: 'mono text-xs text-muted' }, [formatDateUtc(j.updated_at || j.created_at)], doc)
            ],
            doc
          )
        );
      }
    }
  }

  // Legacy historical check-ins panel
  setHidden('legacyRecordsCard', legacy.length === 0, doc);
  const legacyBody = doc.getElementById('legacyCheckinsTableBody');
  if (legacyBody) {
    clear(legacyBody);
    for (const rec of legacy) {
      legacyBody.appendChild(
        el(
          'tr',
          {},
          [
            el('td', { className: 'mono text-xs' }, [String(rec.date_str || rec.created_at || '—')], doc),
            el('td', { className: 'mono text-xs' }, [rec.day_number ? `Day ${rec.day_number}` : '—'], doc),
            el('td', { className: 'mono text-xs text-muted' }, [String(rec.original_status || rec.status || 'legacy')], doc),
            el('td', {}, [renderProvenanceBadge('legacy_unverified', doc)], doc),
            el('td', { className: 'mono text-xs text-muted' }, [String(rec.proof_sha256 ? `Legacy ref: ${rec.proof_sha256.slice(0, 16)}` : 'Excluded from verified totals')], doc)
          ],
          doc
        )
      );
    }
  }
}

export function renderHumanTesters(state, doc = globalThis.document) {
  const testers = Array.isArray(state.humanTesters) ? state.humanTesters : [];
  const humanSummary = state.humanSummary || state.honestReport?.human_summary || null;
  const serviceClock = state.serviceClock || humanSummary?.service_clock || null;
  const googleOutcome = state.googleOutcome || state.activeCampaign?.google_outcome || null;

  const verifiedCount =
    typeof humanSummary?.verified_source_count === 'number'
      ? humanSummary.verified_source_count
      : testers.filter((t) => t.enrollment_status === 'opted_in_verified' || t.state === 'active_observed').length;
  const enrolledCount =
    typeof humanSummary?.assigned_count === 'number' ? humanSummary.assigned_count : testers.length;
  const continuity =
    humanSummary?.missing_evidence_reason ||
    state.honestReport?.human_testing_summary?.continuity_status ||
    state.honestReport?.human_testing?.continuity_status ||
    (testers.some((t) => t.provenance === 'play_console_export') ? 'Export recorded' : 'Unknown / Not measured');

  setText('humanKpiEnrolled', String(enrolledCount), doc);
  setText('humanKpiVerified', String(verifiedCount), doc);
  setText('humanKpiContinuity', String(continuity), doc);

  setText(
    'serviceClockStarted',
    serviceClock?.started_at ? formatDateUtc(serviceClock.started_at) : 'Not started',
    doc
  );
  setText(
    'serviceClockEnds',
    serviceClock?.service_end_at
      ? `${formatDateUtc(serviceClock.service_end_at)}${serviceClock.buffer_end_at ? ` (buffer: ${formatDateUtc(serviceClock.buffer_end_at)})` : ''}`
      : '—',
    doc
  );
  setText(
    'serviceClockElapsed',
    typeof serviceClock?.elapsed_days === 'number'
      ? `${serviceClock.elapsed_days} day${serviceClock.elapsed_days === 1 ? '' : 's'}`
      : '— / Not started',
    doc
  );

  const gSlot = doc.getElementById('googleOutcomeBadgeSlot');
  if (gSlot) {
    clear(gSlot);
    gSlot.appendChild(renderProvenanceBadge(googleOutcome?.state || 'not_reported', doc));
  }

  const tbody = doc.getElementById('humanTestersTableBody');
  if (!tbody) return;
  clear(tbody);

  if (!testers.length) {
    tbody.appendChild(
      el(
        'tr',
        {},
        [
          el(
            'td',
            { colSpan: 6, className: 'text-center text-muted' },
            ['No consenting human closed-tester enrollments recorded yet. Automated device runs are shown in the Automated QA Runs tab.'],
            doc
          )
        ],
        doc
      )
    );
    return;
  }

  for (const h of testers) {
    tbody.appendChild(
      el(
        'tr',
        {},
        [
          el('td', { className: 'mono text-xs fw-600' }, [String(h.participant_ref || h.id || '—')], doc),
          el('td', {}, [renderProvenanceBadge(h.enrollment_status || 'unknown', doc)], doc),
          el('td', {}, [renderProvenanceBadge(h.provenance || 'unknown', doc)], doc),
          el('td', { className: 'mono text-xs text-muted' }, [formatDateUtc(h.consent_recorded_at)], doc),
          el('td', { className: 'mono text-xs text-muted' }, [String(h.evidence_ref || '—')], doc),
          el('td', { className: 'text-xs cell-truncate' }, [String(h.feedback_summary || 'No feedback recorded')], doc)
        ],
        doc
      )
    );
  }
}

export function renderHonestReport(state, doc = globalThis.document) {
  const camp = state.activeCampaign;
  const report = state.honestReport || {};
  const verifiedRuns = (state.qaRuns || []).filter((r) => r.evidence_status === 'verified');

  const autoRaw = report.automated_qa_summary || report.automated_runs || null;
  const autoStats = {
    verified: autoRaw?.verified_runs_total ?? autoRaw?.verified ?? verifiedRuns.length,
    passed: autoRaw?.passed_runs ?? autoRaw?.passed ?? verifiedRuns.filter((r) => r.outcome === 'passed').length,
    failed: autoRaw?.failed_runs ?? autoRaw?.failed ?? verifiedRuns.filter((r) => r.outcome === 'failed').length,
    inconclusive: autoRaw?.inconclusive_runs ?? autoRaw?.inconclusive ?? verifiedRuns.filter((r) => r.outcome === 'inconclusive').length
  };

  let observedWindow = '— / Not measured';
  if (typeof report.observed_window === 'string' && report.observed_window.trim()) {
    observedWindow = report.observed_window.trim();
  } else if (report.observed_window && typeof report.observed_window === 'object') {
    const first = report.observed_window.first_verified_run_at;
    const last = report.observed_window.last_verified_run_at;
    if (first && last) observedWindow = `${formatDateUtc(first)} → ${formatDateUtc(last)}`;
    else if (first || last) observedWindow = formatDateUtc(first || last);
  }
  setText('s4ObservedWindow', `Observed window: ${observedWindow}`, doc);
  setText('reportObservedWindow', observedWindow, doc);

  const formatReleaseItem = (r) => {
    if (typeof r === 'string') return r;
    if (r && typeof r === 'object') {
      return `v${r.version_name || '?'} (vc ${r.version_code ?? '?'})`;
    }
    return '';
  };
  const releasesTested = Array.isArray(report.releases_tested) && report.releases_tested.length
    ? report.releases_tested.map(formatReleaseItem).filter(Boolean).join(', ')
    : (state.releases || []).map(formatReleaseItem).filter(Boolean).join(', ') || 'None observed yet';
  setText('reportReleasesList', releasesTested, doc);

  setText(
    'reportAutoRunsLine',
    `${autoStats.verified} verified (${autoStats.passed} passed, ${autoStats.failed} failed, ${autoStats.inconclusive} inconclusive)`,
    doc
  );

  const ramObj = report.automated_qa_summary?.avg_ram_pss_mb || report.metrics?.ram_pss_mb || {};
  const jankObj = report.automated_qa_summary?.avg_jank_pct || report.metrics?.jank_pct || {};
  const crashObj = report.automated_qa_summary?.total_crashes || report.metrics?.crash_count || {};
  const anrObj = report.automated_qa_summary?.total_anrs || report.metrics?.anr_count || {};

  const ramStr = formatMetric(ramObj.value ?? ramObj.avg, ramObj.status, 'MB', ramObj.sample_count);
  const jankStr = formatMetric(jankObj.value ?? jankObj.avg, jankObj.status, '%', jankObj.sample_count);
  const crashStr = formatMetric(crashObj.value ?? crashObj.total, crashObj.status, 'crashes', crashObj.sample_count);
  const anrStr = formatMetric(anrObj.value ?? anrObj.total, anrObj.status, 'ANRs', anrObj.sample_count);
  const metricsSummary = `RAM: ${ramStr} · Jank: ${jankStr} · Crashes: ${crashStr} · ANRs: ${anrStr}`;
  setText('reportMetricsLine', metricsSummary, doc);

  const humanSummary = report.human_testing_summary || report.human_testing || {};
  const humanVerified =
    humanSummary.verified_human_testers ??
    humanSummary.verified_count ??
    (state.humanTesters || []).filter((h) => h.enrollment_status === 'opted_in_verified').length;
  const humanEnrolled =
    humanSummary.assigned_human_testers ??
    humanSummary.enrolled_count ??
    (state.humanTesters || []).length;
  const continuity = humanSummary.continuity_status || 'Unknown / Not measured';
  setText('reportHumanSummaryLine', `${humanVerified} verified of ${humanEnrolled} enrolled · Continuity: ${continuity}`, doc);

  const legacyCount =
    report.legacy_unverified_excluded_count ??
    report.legacy_excluded_count ??
    (state.legacyRecords || []).length;
  setText('reportLegacyExcluded', `${legacyCount} record${legacyCount === 1 ? '' : 's'}`, doc);

  if (report.disclaimer) {
    setText('reportDisclaimerText', report.disclaimer, doc);
  }

  const missingList = doc.getElementById('reportMissingList');
  const rawMissing = report.missing_prerequisites || report.missing_info;
  const missingItems =
    Array.isArray(rawMissing) && rawMissing.length
      ? rawMissing
      : [
          ...(autoStats.verified === 0 ? ['No verified automated physical device QA runs completed yet.'] : []),
          ...(humanVerified === 0 ? ['No verified human closed-tester opt-ins recorded yet.'] : []),
          'Developer must review Play Console Closed Testing dashboard directly before applying for production.'
        ];

  if (missingList) {
    clear(missingList);
    for (const item of missingItems) {
      missingList.appendChild(el('li', {}, [String(item)], doc));
    }
  }

  const feedbackList = doc.getElementById('reportFeedbackList');
  const rawFeedback = Array.isArray(humanSummary.feedback_items)
    ? humanSummary.feedback_items
    : (state.humanTesters || []).map((h) => h.feedback_summary).filter(Boolean);
  const feedbackItems = rawFeedback
    .map((item) => {
      if (typeof item === 'string') return item;
      if (item && typeof item === 'object') {
        const who = item.participant_ref ? `[${item.participant_ref}] ` : '';
        return `${who}${item.feedback_summary || item.summary || item.text || ''}`.trim();
      }
      return '';
    })
    .filter(Boolean);

  if (feedbackList) {
    clear(feedbackList);
    if (!feedbackItems.length) {
      feedbackList.appendChild(el('li', { className: 'text-muted' }, ['No verified human tester feedback recorded yet.'], doc));
    } else {
      for (const fb of feedbackItems) {
        feedbackList.appendChild(el('li', {}, [String(fb)], doc));
      }
    }
  }

  const draftLines = [
    `GOOtester V12 Factual Evidence Draft Notes (Developer Review Required)`,
    `Application: ${camp ? `${camp.app_name} (${camp.app_package})` : '—'}`,
    `Observed Window: ${observedWindow}`,
    `Releases Tested: ${releasesTested}`,
    `Automated Physical Device QA: ${autoStats.verified} verified runs (${autoStats.passed} passed, ${autoStats.failed} failed, ${autoStats.inconclusive} inconclusive)`,
    `Measured Vitals: ${metricsSummary}`,
    `Human Closed-Testing (Tracked Separately): ${humanVerified} verified opt-ins of ${humanEnrolled} enrolled; continuity: ${continuity}`,
    `Recorded Human Feedback: ${feedbackItems.length ? feedbackItems.join(' | ') : 'None recorded yet'}`,
    `Missing Information / Developer Checks Needed: ${missingItems.join('; ')}`,
    `Notice: Factual summary only. Does not guarantee Google Play production approval.`
  ];
  setText('honestReportDraftText', draftLines.join('\n'), doc);
}

export function renderApiKeys(state, doc = globalThis.document) {
  const keys = Array.isArray(state.apiKeys) ? state.apiKeys : [];
  const totalPages = Math.max(1, Math.ceil(keys.length / API_KEYS_PAGE_SIZE));
  if (state.apiKeysPage >= totalPages) state.apiKeysPage = totalPages - 1;
  if (state.apiKeysPage < 0) state.apiKeysPage = 0;

  const start = state.apiKeysPage * API_KEYS_PAGE_SIZE;
  const pageKeys = keys.slice(start, start + API_KEYS_PAGE_SIZE);

  const tbody = doc.getElementById('apiKeysTableBody');
  if (tbody) {
    clear(tbody);
    if (!pageKeys.length) {
      tbody.appendChild(
        el(
          'tr',
          {},
          [el('td', { colSpan: 6, className: 'text-center text-muted' }, ['No scoped developer API keys generated yet.'], doc)],
          doc
        )
      );
    } else {
      for (const k of pageKeys) {
        const scopes = parseScopes(k.scopes_json || k.scopes);
        const isRevoked = Boolean(k.revoked_at);
        const revokeBtn = isRevoked
          ? renderProvenanceBadge('revoked', doc)
          : el(
              'button',
              {
                type: 'button',
                className: 'btn-danger-soft',
                dataset: { revokeKeyId: String(k.id) }
              },
              ['Revoke'],
              doc
            );

        tbody.appendChild(
          el(
            'tr',
            {},
            [
              el('td', { className: 'fw-600' }, [String(k.label || 'Unnamed key')], doc),
              el('td', { className: 'mono text-xs' }, [String(k.key_prefix || 'gt_live_...')], doc),
              el('td', { className: 'mono text-xs' }, [scopes.join(', ')], doc),
              el('td', { className: 'mono text-xs text-muted' }, [formatDateUtc(k.expires_at)], doc),
              el('td', { className: 'mono text-xs text-muted' }, [k.last_used_at ? formatDateUtc(k.last_used_at) : 'Never'], doc),
              el('td', {}, [revokeBtn], doc)
            ],
            doc
          )
        );
      }
    }
  }

  setText(
    'apiKeysPageInfo',
    keys.length ? `Showing ${start + 1}–${start + pageKeys.length} of ${keys.length} keys` : 'Showing 0 keys',
    doc
  );
  const prevBtn = doc.getElementById('btnApiKeysPrev');
  const nextBtn = doc.getElementById('btnApiKeysNext');
  if (prevBtn) prevBtn.disabled = state.apiKeysPage <= 0;
  if (nextBtn) nextBtn.disabled = state.apiKeysPage >= totalPages - 1;

  // CI Snippets
  const camp = state.activeCampaign;
  const origin = globalThis.window?.location?.origin || 'https://gootester.com';
  const pkg = camp?.app_package || 'com.example.demoapp';
  const verName = camp?.version_name || '1.0.1';
  const nextCode = Number(camp?.version_code || 1) + 1;

  setText(
    'ciCurlSnippet',
    `curl -X POST "${origin}/api/v1/ci/release" \\\n` +
      `  -H "Authorization: Bearer $GOOTESTER_API_KEY" \\\n` +
      `  -H "Idempotency-Key: release-${pkg}-${nextCode}" \\\n` +
      `  -H "Content-Type: application/json" \\\n` +
      `  -d '{"app_package":"${pkg}","version_name":"${verName}","version_code":${nextCode}}'`,
    doc
  );

  setText(
    'aiAgentPromptBox',
    `After uploading a new signed .aab release for ${pkg} to Google Play Closed Testing, POST to ${origin}/api/v1/ci/release with Authorization: Bearer $GOOTESTER_API_KEY, an Idempotency-Key header, and JSON {"app_package":"${pkg}","version_name":"<version_name>","version_code":<version_code>} to register an immutable release and queue an automated device QA job.`,
    doc
  );
}

export function renderBilling(state, doc = globalThis.document) {
  const ent = state.entitlement || state.activeCampaign?.entitlement || null;
  const statusSlot = doc.getElementById('entitlementStatusSlot');
  const sourceSlot = doc.getElementById('entitlementSourceSlot');

  if (statusSlot) {
    clear(statusSlot);
    statusSlot.appendChild(renderProvenanceBadge(ent?.status || state.activeCampaign?.payment_status || 'unpaid', doc));
  }
  if (sourceSlot) {
    clear(sourceSlot);
    sourceSlot.appendChild(renderProvenanceBadge(ent?.source_type || state.activeCampaign?.payment_status || 'unpaid', doc));
  }

  setText(
    'entitlementPlanInfo',
    ent
      ? `${ent.plan_tier || '—'} · ${ent.duration_days || '—'} days target`
      : (state.activeCampaign ? `${state.activeCampaign.plan_tier || '—'} (not yet active)` : '—'),
    doc
  );
  setText('entitlementRefInfo', ent?.order_id || ent?.reason || '—', doc);

  const ordBody = doc.getElementById('ordersTableBody');
  if (!ordBody) return;
  clear(ordBody);
  const orders = Array.isArray(state.orders) ? state.orders : [];
  if (!orders.length) {
    ordBody.appendChild(
      el(
        'tr',
        {},
        [el('td', { colSpan: 8, className: 'text-center text-muted' }, ['No Dodo Payments orders recorded yet.'], doc)],
        doc
      )
    );
    return;
  }

  for (const o of orders) {
    const amountStr =
      o.amount_cents !== null && o.amount_cents !== undefined
        ? formatCurrencyCents(o.amount_cents, o.currency || 'USD')
        : (o.amount_usd !== null && o.amount_usd !== undefined ? formatCurrencyCents(Number(o.amount_usd) * 100, o.currency || 'USD') : '— / Not measured');
    ordBody.appendChild(
      el(
        'tr',
        {},
        [
          el('td', { className: 'mono text-xs' }, [String(o.id || '—')], doc),
          el('td', { className: 'text-cap fw-600' }, [String(o.plan_tier || '—')], doc),
          el('td', { className: 'mono text-xs' }, [amountStr], doc),
          el('td', { className: 'mono text-xs' }, [String(o.environment || 'live')], doc),
          el('td', { className: 'mono text-xs text-muted' }, [String(o.campaign_id || '—')], doc),
          el('td', {}, [renderProvenanceBadge(o.lifecycle_state || o.status || 'created', doc)], doc),
          el('td', { className: 'text-xs text-muted cell-truncate' }, [String(o.review_reason || '—')], doc),
          el('td', { className: 'mono text-xs text-muted' }, [formatDateUtc(o.created_at)], doc)
        ],
        doc
      )
    );
  }
}

export function renderDashboard(state, doc = globalThis.document) {
  const camp = state.creatingNew ? null : state.activeCampaign;

  // User header identity with local initials badge (zero external avatar URLs)
  if (state.user) {
    const idWrap = doc.getElementById('headerUserIdentity');
    if (idWrap) {
      clear(idWrap);
      idWrap.appendChild(renderInitialsBadge(state.user.name || state.user.email, doc));
      idWrap.appendChild(el('span', { id: 'headerUserEmail', className: 'mono text-xs text-muted' }, [String(state.user.email || '')], doc));
    }
    setHidden('adminPortalBtn', state.user.role !== 'admin', doc);
  }

  // Legacy Unverified Banner (U03)
  const hasLegacy =
    camp?.provenance === 'legacy_unverified' ||
    (state.legacyRecords || []).length > 0 ||
    (state.qaRuns || []).some((r) => r.evidence_status === 'legacy_unverified');
  setHidden('legacyCampaignBanner', !hasLegacy, doc);

  // Campaign switcher
  const sel = doc.getElementById('campaignSelect');
  if (sel) {
    clear(sel);
    if (state.creatingNew) {
      sel.appendChild(el('option', { value: '__new__', selected: true }, ['+ Registering new app...'], doc));
    }
    if (!state.campaigns.length && !state.creatingNew) {
      sel.appendChild(el('option', { value: '' }, ['New application setup'], doc));
    }
    for (const c of state.campaigns) {
      const label = `${c.app_name || 'App'} (${c.app_package || '?'}) · ${c.status || c.payment_status || 'draft'}`;
      sel.appendChild(
        el('option', { value: String(c.id), selected: !state.creatingNew && camp && camp.id === c.id }, [label], doc)
      );
    }
  }

  if (camp) {
    const inpPkg = doc.getElementById('inpAppPackage');
    const inpName = doc.getElementById('inpAppName');
    const inpVerName = doc.getElementById('inpVersionName');
    const inpVerCode = doc.getElementById('inpVersionCode');
    if (inpPkg) inpPkg.value = camp.app_package || '';
    if (inpName) inpName.value = camp.app_name || '';
    if (inpVerName) inpVerName.value = camp.version_name || '1.0.0';
    if (inpVerCode) inpVerCode.value = String(camp.version_code || 1);
    selectTier(state, camp.plan_tier || state.selectedTier, doc);

    // Step 2
    const payState = getEffectivePaymentState(camp, state.entitlement, state.orders);
    setText('step2PkgLabel', camp.app_package || '—', doc);
    setText('summaryAppName', camp.app_name || '—', doc);
    setText('summaryAppPkg', camp.app_package || '—', doc);

    const pSlot = doc.getElementById('step2PaymentBadgeSlot');
    const sumPaySlot = doc.getElementById('summaryPaymentStateSlot');
    if (pSlot) {
      clear(pSlot);
      pSlot.appendChild(renderProvenanceBadge(payState, doc));
    }
    if (sumPaySlot) {
      clear(sumPaySlot);
      sumPaySlot.appendChild(renderProvenanceBadge(payState, doc));
    }

    const latestOrder = (state.orders || []).find((o) => o.campaign_id === camp.id);
    setHidden('btnReverifyOrder', !latestOrder || payState === 'paid' || payState === 'admin_waiver', doc);

    if (['review_required', 'refunded', 'partially_refunded', 'disputed', 'failed'].includes(payState)) {
      renderAlertBanner(
        'step2StateNotice',
        {
          tone: payState === 'partially_refunded' ? 'warning' : 'error',
          title: `Payment state: ${payState.replace(/_/g, ' ')}`,
          message:
            latestOrder?.review_reason ||
            'This order requires reconciliation review or payment resolution before activating campaign entitlement.'
        },
        doc
      );
    } else if (payState === 'awaiting_payment' || payState === 'checkout_pending') {
      renderAlertBanner(
        'step2StateNotice',
        {
          tone: 'info',
          title: 'Payment pending reconciliation',
          message: 'Complete checkout on Dodo Payments or click "Re-check payment status" once payment settles.'
        },
        doc
      );
    } else {
      clearAlertBanner('step2StateNotice', doc);
    }

    // Step 3
    setText('step3PkgText', camp.app_package || '—', doc);
    const entSlot3 = doc.getElementById('step3EntitlementBadgeSlot');
    if (entSlot3) {
      clear(entSlot3);
      entSlot3.appendChild(renderProvenanceBadge(state.entitlement?.source_type || payState, doc));
    }
    const optUrl = doc.getElementById('inpOptInUrl');
    if (optUrl) {
      optUrl.value = camp.play_optin_url || (camp.app_package ? `https://play.google.com/apps/testing/${camp.app_package}` : '');
    }
    const chkGroup = doc.getElementById('chkGroupSaved');
    const chkCountries = doc.getElementById('chkCountriesSaved');
    if (chkGroup) chkGroup.checked = Boolean(camp.group_confirmed);
    if (chkCountries) chkCountries.checked = Boolean(camp.countries_confirmed);

    // Step 4 Header
    setText('s4AppTitle', camp.app_name || '—', doc);
    setText('s4PkgVersion', `${camp.app_package || '—'} · v${camp.version_name || '1.0.0'} (vc ${camp.version_code || 1})`, doc);
    const s4Status = doc.getElementById('s4StatusBadgeSlot');
    const s4Prov = doc.getElementById('s4ProvenanceBadgeSlot');
    if (s4Status) {
      clear(s4Status);
      s4Status.appendChild(renderProvenanceBadge(camp.status || 'queued', doc));
    }
    if (s4Prov) {
      clear(s4Prov);
      if (camp.provenance === 'legacy_unverified') {
        s4Prov.appendChild(renderProvenanceBadge('legacy_unverified', doc));
      }
    }
  } else {
    const inpPkg = doc.getElementById('inpAppPackage');
    const inpName = doc.getElementById('inpAppName');
    const inpVerName = doc.getElementById('inpVersionName');
    const inpVerCode = doc.getElementById('inpVersionCode');
    if (inpPkg) inpPkg.value = '';
    if (inpName) inpName.value = '';
    if (inpVerName) inpVerName.value = '1.0.0';
    if (inpVerCode) inpVerCode.value = '1';
    selectTier(state, state.selectedTier, doc);
  }

  renderAutomatedRuns(state, doc);
  renderHumanTesters(state, doc);
  renderHonestReport(state, doc);
  renderApiKeys(state, doc);
  renderBilling(state, doc);

  const targetStep = getMaxUnlockedStep(state);
  showStepView(state, targetStep, doc);
}

export function renderPreflightResult(data, error, doc = globalThis.document) {
  const box = doc.getElementById('preflightResultBox');
  if (!box) return;
  clear(box);

  if (error) {
    renderAlertBanner(
      box,
      {
        tone: 'error',
        title: 'Preflight check failed',
        message: error.message,
        code: error.code,
        request_id: error.request_id
      },
      doc
    );
    return;
  }

  const reachability = data.public_reachability || (data.play_store_http_status === 200 ? 'public_listing_reachable' : 'not_listed_or_unverified');
  const readiness = data.readiness_status || 'unknown';
  const httpCode = data.play_store_http_status ?? '—';

  box.appendChild(
    el(
      'div',
      { className: 'alert-banner alert-info', role: 'status' },
      [
        el('div', { className: 'row-inline' }, [
          el('strong', {}, ['Preflight result:'], doc),
          renderProvenanceBadge(readiness, doc)
        ], doc),
        el(
          'div',
          { className: 'text-xs' },
          [
            `Public listing reachability: ${reachability.replace(/_/g, ' ')} (HTTP ${httpCode}). ` +
              `Closed-track eligibility: ${readiness === 'unknown' || readiness === 'not_verified' ? 'Unknown / Not verified — an unauthenticated web check cannot confirm private Play Console closed-track access.' : readiness}.`
          ],
          doc
        )
      ],
      doc
    )
  );
}

export async function loadDashboard(state, campaignId = '', doc = globalThis.document, fetchImpl = globalThis.fetch) {
  clearAlertBanner('appAlertBox', doc);
  const targetId = campaignId || state.urlParams.get('campaign_id') || '';
  const qs = targetId ? `?campaign_id=${encodeURIComponent(targetId)}` : '';
  const res = await apiFetch(`/api/app/dashboard${qs}`, { fetchImpl });

  if (!res.ok) {
    if (res.status === 401 && typeof globalThis.window !== 'undefined') {
      globalThis.window.location.href = '/login';
      return res;
    }
    if (res.error?.code === 'EMAIL_VERIFICATION_REQUIRED' && typeof globalThis.window !== 'undefined') {
      globalThis.window.location.href = '/login?error=EMAIL_VERIFICATION_REQUIRED';
      return res;
    }
    renderAlertBanner(
      'appAlertBox',
      {
        tone: 'error',
        title: 'Could not load dashboard',
        message: res.error?.message || 'Unable to load developer console data.',
        code: res.error?.code,
        request_id: res.error?.request_id
      },
      doc
    );
    return res;
  }

  const d = res.data || {};
  state.user = d.user || null;
  state.campaigns = d.campaigns || [];
  state.activeCampaign = d.active_campaign || null;
  state.entitlement = d.entitlement || d.active_campaign?.entitlement || null;
  state.releases = d.releases || d.app_releases || [];
  state.qaJobs = d.qa_jobs || [];
  state.qaRuns = d.qa_runs || [];
  state.humanTesters = d.human_tester_enrollments || d.human_testers || [];
  state.humanSummary = d.human_summary || d.active_campaign?.human_summary || null;
  state.serviceClock = d.service_clock || state.humanSummary?.service_clock || null;
  state.googleOutcome = d.google_outcome || d.active_campaign?.google_outcome || null;
  state.honestReport = d.honest_report || d.evidence_report || null;
  state.legacyRecords =
    d.legacy_records ||
    (d.checkins || []).filter((c) => c.provenance === 'legacy_unverified' || d.active_campaign?.provenance === 'legacy_unverified');
  state.orders = d.orders || [];
  state.apiKeys = d.api_keys || [];

  renderDashboard(state, doc);
  return res;
}

export async function verifyCheckoutOrder(state, orderId, doc = globalThis.document, fetchImpl = globalThis.fetch) {
  if (!orderId) return null;
  setHidden('checkoutVerifyBanner', false, doc);
  setText('verifyBannerTitle', 'Reconciling payment with Dodo Payments...', doc);
  setText('verifyBannerSub', `Verifying order ${orderId} server-side.`, doc);

  const badgeSlot = doc.getElementById('verifyBannerBadgeSlot');
  if (badgeSlot) {
    clear(badgeSlot);
    badgeSlot.appendChild(renderProvenanceBadge('pending', doc));
  }

  const res = await apiFetch('/api/app/checkout/verify', {
    method: 'POST',
    body: { order_id: orderId },
    fetchImpl
  });

  if (!res.ok) {
    setText('verifyBannerTitle', 'Payment reconciliation returned an error', doc);
    setText(
      'verifyBannerSub',
      `${res.error?.message || 'Unable to verify order.'}${res.error?.request_id ? ` (Request ID: ${res.error.request_id})` : ''}`,
      doc
    );
    if (badgeSlot) {
      clear(badgeSlot);
      badgeSlot.appendChild(renderProvenanceBadge('review_required', doc));
    }
    return res;
  }

  const status = res.data?.lifecycle_state || res.data?.status || 'awaiting_payment';
  if (badgeSlot) {
    clear(badgeSlot);
    badgeSlot.appendChild(renderProvenanceBadge(status, doc));
  }

  if (status === 'paid') {
    setText('verifyBannerTitle', 'Payment reconciled via Dodo Payments', doc);
    setText('verifyBannerSub', 'Campaign entitlement is active. Complete Step 3 closed-track setup to queue automated QA.', doc);
    await loadDashboard(state, res.data?.campaign_id || state.activeCampaign?.id || '', doc, fetchImpl);
    showStepView(state, 3, doc);
  } else {
    setText('verifyBannerTitle', `Order status: ${status.replace(/_/g, ' ')}`, doc);
    setText('verifyBannerSub', res.data?.message || res.data?.review_reason || 'Entitlement remains locked until payment settles and reconciles.', doc);
    await loadDashboard(state, res.data?.campaign_id || state.activeCampaign?.id || '', doc, fetchImpl);
  }
  return res;
}

export async function initAppConsole(doc = globalThis.document, searchStr = null, fetchImpl = globalThis.fetch) {
  const qs = searchStr !== null ? searchStr : (globalThis.window?.location?.search || '');
  const state = createAppState(qs);

  // Stepper navigation
  for (let i = 1; i <= 4; i += 1) {
    doc.getElementById(`stepCard${i}`)?.addEventListener('click', () => {
      const maxStep = getMaxUnlockedStep(state);
      if (i > maxStep) {
        if (i === 3) showToast('Complete Step 2 payment reconciliation first.', doc);
        else if (i === 4) showToast('Confirm Step 3 closed-track setup and launch first.', doc);
        else showToast('Save your application details in Step 1 first.', doc);
        return;
      }
      showStepView(state, i, doc);
    });
  }

  // Tier selection
  const tierButtons = doc.querySelectorAll?.('.tier-option') || [];
  for (const btn of tierButtons) {
    btn.addEventListener('click', () => {
      selectTier(state, btn.getAttribute('data-tier') || 'standard', doc);
    });
  }

  // Stage 4 tabs
  for (const tabBtn of doc.querySelectorAll?.('.subtab-btn') || []) {
    tabBtn.addEventListener('click', () => {
      switchStage4Tab(state, tabBtn.getAttribute('data-tab') || 'automated', doc);
    });
  }

  // Campaign switcher & shortcuts
  doc.getElementById('campaignSelect')?.addEventListener('change', (e) => {
    const val = e.target.value;
    if (!val || val === '__new__') {
      state.creatingNew = true;
      renderDashboard(state, doc);
      showStepView(state, 1, doc);
      return;
    }
    state.creatingNew = false;
    loadDashboard(state, val, doc, fetchImpl);
  });

  doc.getElementById('btnNewApp')?.addEventListener('click', () => {
    state.creatingNew = true;
    renderDashboard(state, doc);
    showStepView(state, 1, doc);
  });

  doc.getElementById('btnShortcutCi')?.addEventListener('click', () => {
    showStepView(state, 4, doc);
    switchStage4Tab(state, 'ci', doc);
  });

  doc.getElementById('btnRefreshDashboard')?.addEventListener('click', () => {
    loadDashboard(state, state.activeCampaign?.id || '', doc, fetchImpl);
  });

  // Smart config importer
  doc.getElementById('btnToggleImporter')?.addEventListener('click', (e) => {
    const drawer = doc.getElementById('smartImporterDrawer');
    const willShow = drawer?.classList.contains('is-hidden');
    setHidden('smartImporterDrawer', !willShow, doc);
    e.currentTarget?.setAttribute('aria-expanded', willShow ? 'true' : 'false');
  });

  doc.getElementById('btnRunParse')?.addEventListener('click', async () => {
    const raw = (doc.getElementById('inpRawConfig')?.value || '').trim();
    if (!raw) {
      setText('parseFeedbackText', 'Paste a config snippet or Play URL first.', doc);
      return;
    }
    const res = await apiFetch('/api/app/parse-config', {
      method: 'POST',
      body: { raw_input: raw },
      fetchImpl
    });
    if (!res.ok) {
      setText('parseFeedbackText', res.error?.message || 'Could not detect Android package ID.', doc);
      return;
    }
    const p = res.data?.parsed || {};
    if (p.app_package && doc.getElementById('inpAppPackage')) doc.getElementById('inpAppPackage').value = p.app_package;
    if (p.app_name && doc.getElementById('inpAppName')) doc.getElementById('inpAppName').value = p.app_name;
    if (p.version_name && doc.getElementById('inpVersionName')) doc.getElementById('inpVersionName').value = p.version_name;
    if (p.version_code && doc.getElementById('inpVersionCode')) doc.getElementById('inpVersionCode').value = String(p.version_code);
    setText('parseFeedbackText', `Extracted ${p.app_package || 'config'} (${String(p.detected_source || 'config').replace(/_/g, ' ')})`, doc);
    showToast(`Imported ${p.app_package || 'metadata'}`, doc);
  });

  // Step 1 form
  doc.getElementById('step1CampaignForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAlertBanner('appAlertBox', doc);
    const btn = doc.getElementById('btnStep1Submit');
    if (btn) btn.disabled = true;
    const rawCountries = (doc.getElementById('inpTargetCountries')?.value || '').trim();
    const targetCountries = rawCountries
      ? rawCountries.split(',').map((c) => c.trim().toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c))
      : [];
    const res = await apiFetch('/api/app/campaigns', {
      method: 'POST',
      body: {
        app_package: (doc.getElementById('inpAppPackage')?.value || '').trim(),
        app_name: (doc.getElementById('inpAppName')?.value || '').trim(),
        version_name: (doc.getElementById('inpVersionName')?.value || '1.0.0').trim(),
        version_code: Number(doc.getElementById('inpVersionCode')?.value || 1),
        plan_tier: state.selectedTier,
        ...(targetCountries.length > 0 ? { target_countries: targetCountries } : {})
      },
      fetchImpl
    });
    if (btn) btn.disabled = false;

    if (!res.ok) {
      renderAlertBanner(
        'appAlertBox',
        {
          tone: 'error',
          title: 'Could not save application',
          message: res.error?.message || 'Validation failed.',
          code: res.error?.code,
          request_id: res.error?.request_id
        },
        doc
      );
      return;
    }
    state.creatingNew = false;
    await loadDashboard(state, res.data?.campaign_id || '', doc, fetchImpl);
    showStepView(state, 2, doc);
    showToast('Application saved. Continue to Dodo Payments checkout.', doc);
  });

  // Step 2 checkout & re-verify
  doc.getElementById('btnBackToStep1')?.addEventListener('click', () => showStepView(state, 1, doc));

  doc.getElementById('btnDodoCheckout')?.addEventListener('click', async () => {
    if (!state.activeCampaign) return;
    clearAlertBanner('appAlertBox', doc);
    const btn = doc.getElementById('btnDodoCheckout');
    if (btn) btn.disabled = true;
    const res = await apiFetch('/api/app/checkout/dodo', {
      method: 'POST',
      body: {
        campaign_id: state.activeCampaign.id,
        plan_tier: state.selectedTier
      },
      fetchImpl
    });
    if (btn) btn.disabled = false;

    const checkoutUrl = safeHref(res.data?.checkout_url || '', ['checkout.dodopayments.com', 'test.checkout.dodopayments.com', 'live.dodopayments.com', 'test.dodopayments.com']);
    if (!res.ok || !checkoutUrl) {
      renderAlertBanner(
        'appAlertBox',
        {
          tone: 'error',
          title: 'Checkout could not start',
          message: res.error?.message || 'Unable to create a verified Dodo checkout URL.',
          code: res.error?.code,
          request_id: res.error?.request_id
        },
        doc
      );
      return;
    }
    if (typeof globalThis.window !== 'undefined') {
      globalThis.window.location.href = checkoutUrl;
    }
  });

  doc.getElementById('btnReverifyOrder')?.addEventListener('click', async () => {
    const latestOrder = (state.orders || []).find((o) => !state.activeCampaign || o.campaign_id === state.activeCampaign.id);
    if (latestOrder?.id) {
      await verifyCheckoutOrder(state, latestOrder.id, doc, fetchImpl);
    }
  });

  // Step 3 preflight & launch
  doc.getElementById('btnCopyGroupEmail')?.addEventListener('click', () => {
    const email = doc.getElementById('groupEmailText')?.textContent || 'testers@gootester.com';
    copyToClipboard(email, `Copied ${email}`, doc);
  });

  doc.getElementById('btnRunPreflight')?.addEventListener('click', async () => {
    if (!state.activeCampaign) return;
    const btn = doc.getElementById('btnRunPreflight');
    if (btn) btn.disabled = true;
    const res = await apiFetch('/api/app/preflight', {
      method: 'POST',
      body: {
        campaign_id: state.activeCampaign.id,
        play_optin_url: (doc.getElementById('inpOptInUrl')?.value || '').trim()
      },
      fetchImpl
    });
    if (btn) btn.disabled = false;
    renderPreflightResult(res.data, res.ok ? null : res.error, doc);
  });

  doc.getElementById('btnLaunchFleet')?.addEventListener('click', async () => {
    if (!state.activeCampaign) return;
    clearAlertBanner('appAlertBox', doc);
    const groupOk = Boolean(doc.getElementById('chkGroupSaved')?.checked);
    const countriesOk = Boolean(doc.getElementById('chkCountriesSaved')?.checked);
    if (!groupOk || !countriesOk) {
      renderAlertBanner('appAlertBox', { tone: 'warning', message: 'Confirm both Google Play closed-track setup checkboxes before queuing QA.' }, doc);
      return;
    }

    const btn = doc.getElementById('btnLaunchFleet');
    if (btn) btn.disabled = true;
    const res = await apiFetch('/api/app/launch', {
      method: 'POST',
      body: {
        campaign_id: state.activeCampaign.id,
        play_optin_url: (doc.getElementById('inpOptInUrl')?.value || '').trim(),
        group_confirmed: groupOk,
        countries_confirmed: countriesOk
      },
      fetchImpl
    });
    if (btn) btn.disabled = false;

    if (!res.ok) {
      renderAlertBanner(
        'appAlertBox',
        {
          tone: 'error',
          title: 'Launch could not be queued',
          message: res.error?.message || 'Campaign entitlement or setup confirmation is incomplete.',
          code: res.error?.code,
          request_id: res.error?.request_id
        },
        doc
      );
      return;
    }

    await loadDashboard(state, state.activeCampaign.id, doc, fetchImpl);
    showStepView(state, 4, doc);
    showToast('Setup confirmed. Automated QA job queued (awaiting physical device execution).', doc);
  });

  // Release filter
  doc.getElementById('releaseFilterSelect')?.addEventListener('change', (e) => {
    state.releaseFilter = e.target.value || 'all';
    renderAutomatedRuns(state, doc);
  });

  // Evidence draft developer review acknowledgement
  doc.getElementById('chkDevReviewAck')?.addEventListener('change', (e) => {
    const copyBtn = doc.getElementById('btnCopyHonestDraft');
    if (copyBtn) copyBtn.disabled = !e.target.checked;
  });

  doc.getElementById('btnCopyHonestDraft')?.addEventListener('click', () => {
    const txt = doc.getElementById('honestReportDraftText')?.textContent || '';
    copyToClipboard(txt, 'Copied developer-reviewed evidence draft', doc);
  });

  // API keys create, copy, clear, revoke, paginate
  doc.getElementById('createApiKeyForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAlertBanner('appAlertBox', doc);
    const scopes = [];
    if (doc.getElementById('chkScopeCiRelease')?.checked) scopes.push('ci:release');
    if (doc.getElementById('chkScopeCiRead')?.checked) scopes.push('ci:read');
    if (!scopes.length) {
      renderAlertBanner('appAlertBox', { tone: 'warning', message: 'Select at least one API key scope.' }, doc);
      return;
    }

    const btn = doc.getElementById('btnGenerateApiKey');
    if (btn) btn.disabled = true;
    const bindCampaign = Boolean(doc.getElementById('chkBindKeyCampaign')?.checked) && state.activeCampaign?.id;
    const res = await apiFetch('/api/app/api-keys', {
      method: 'POST',
      body: {
        label: (doc.getElementById('inpApiKeyLabel')?.value || 'CI Pipeline Key').trim(),
        scopes,
        expires_in_days: Number(doc.getElementById('selApiKeyExpiry')?.value || 90),
        campaign_id: bindCampaign ? state.activeCampaign.id : undefined
      },
      fetchImpl
    });
    if (btn) btn.disabled = false;

    if (!res.ok) {
      renderAlertBanner(
        'appAlertBox',
        {
          tone: 'error',
          title: 'Could not generate API key',
          message: res.error?.message || 'API key creation failed.',
          code: res.error?.code,
          request_id: res.error?.request_id
        },
        doc
      );
      return;
    }

    state.ephemeralRawKey = res.data?.raw_key || '';
    setText('rawKeyDisplay', state.ephemeralRawKey, doc);
    setText('rawKeyCopyStatus', 'Shown once. Copy now and dismiss to clear from memory.', doc);
    setHidden('newRawKeyBanner', false, doc);
    await loadDashboard(state, state.activeCampaign?.id || '', doc, fetchImpl);
    showStepView(state, 4, doc);
    switchStage4Tab(state, 'ci', doc);
  });

  doc.getElementById('btnCopyRawKey')?.addEventListener('click', async () => {
    if (!state.ephemeralRawKey) return;
    const copied = await copyToClipboard(state.ephemeralRawKey, 'API key copied to clipboard', doc);
    setText('rawKeyCopyStatus', copied ? 'Copied to clipboard. Click clear when stored safely.' : 'Copy failed; select manually.', doc);
  });

  doc.getElementById('btnDismissRawKey')?.addEventListener('click', () => {
    clearEphemeralRawKey(state, doc);
    showToast('Raw API key cleared from view and memory.', doc);
  });

  // Delegated revoke listener (zero inline onclick)
  doc.getElementById('apiKeysTableBody')?.addEventListener('click', async (e) => {
    const btn = e.target?.closest?.('[data-revoke-key-id]');
    if (!btn) return;
    const keyId = btn.getAttribute('data-revoke-key-id');
    if (!keyId) return;
    btn.disabled = true;
    const res = await apiFetch(`/api/app/api-keys?id=${encodeURIComponent(keyId)}`, {
      method: 'DELETE',
      fetchImpl
    });
    if (!res.ok) {
      btn.disabled = false;
      renderAlertBanner(
        'appAlertBox',
        {
          tone: 'error',
          message: res.error?.message || 'Failed to revoke key.',
          code: res.error?.code,
          request_id: res.error?.request_id
        },
        doc
      );
      return;
    }
    showToast('API key revoked', doc);
    await loadDashboard(state, state.activeCampaign?.id || '', doc, fetchImpl);
    showStepView(state, 4, doc);
    switchStage4Tab(state, 'ci', doc);
  });

  doc.getElementById('btnApiKeysPrev')?.addEventListener('click', () => {
    state.apiKeysPage = Math.max(0, state.apiKeysPage - 1);
    renderApiKeys(state, doc);
  });

  doc.getElementById('btnApiKeysNext')?.addEventListener('click', () => {
    state.apiKeysPage += 1;
    renderApiKeys(state, doc);
  });

  doc.getElementById('btnCopyCiCurl')?.addEventListener('click', () => {
    copyToClipboard(doc.getElementById('ciCurlSnippet')?.textContent || '', 'Copied CI curl command', doc);
  });

  doc.getElementById('btnCopyAiPrompt')?.addEventListener('click', () => {
    copyToClipboard(doc.getElementById('aiAgentPromptBox')?.textContent || '', 'Copied AI agent prompt', doc);
  });

  // Google Play Outcome reporting (independent of service clock)
  doc.getElementById('googleOutcomeForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.activeCampaign) return;
    clearAlertBanner('appAlertBox', doc);
    const outcomeState = doc.getElementById('selGoogleOutcomeState')?.value || 'reported_submitted';
    const notes = (doc.getElementById('inpGoogleOutcomeNotes')?.value || '').trim();
    const res = await apiFetch(`/api/app/campaigns/${encodeURIComponent(state.activeCampaign.id)}/google-outcome`, {
      method: 'POST',
      body: { state: outcomeState, source: 'customer_reported', notes },
      fetchImpl
    });
    if (!res.ok) {
      renderAlertBanner('appAlertBox', { tone: 'error', title: 'Could not record Google outcome', message: res.error?.message || 'Validation failed.', code: res.error?.code, request_id: res.error?.request_id }, doc);
      return;
    }
    showToast('Reported Google Play outcome recorded with provenance.', doc);
    await loadDashboard(state, state.activeCampaign.id, doc, fetchImpl);
    showStepView(state, 4, doc);
    switchStage4Tab(state, 'human', doc);
  });

  // Support / Retest / Refund intake
  doc.getElementById('supportCaseForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.activeCampaign) return;
    clearAlertBanner('appAlertBox', doc);
    const category = doc.getElementById('selSupportCategory')?.value || 'setup_help';
    const message = (doc.getElementById('inpSupportMessage')?.value || '').trim();
    const latestOrder = (state.orders || []).find((o) => o.campaign_id === state.activeCampaign.id);
    const res = await apiFetch('/api/app/support', {
      method: 'POST',
      body: {
        campaign_id: state.activeCampaign.id,
        order_id: latestOrder?.id || undefined,
        category,
        message
      },
      fetchImpl
    });
    if (!res.ok) {
      renderAlertBanner('appAlertBox', { tone: 'error', title: 'Could not open support case', message: res.error?.message || 'Submission failed.', code: res.error?.code, request_id: res.error?.request_id }, doc);
      return;
    }
    const msgInput = doc.getElementById('inpSupportMessage');
    if (msgInput) msgInput.value = '';
    showToast('Linked support case opened.', doc);
  });

  // Logout & Logout All
  doc.getElementById('btnLogout')?.addEventListener('click', async () => {
    await apiFetch('/api/auth/logout', { method: 'POST', fetchImpl });
    if (typeof globalThis.window !== 'undefined') globalThis.window.location.href = '/login';
  });

  doc.getElementById('btnLogoutAll')?.addEventListener('click', async () => {
    await apiFetch('/api/auth/logout-all', { method: 'POST', fetchImpl });
    if (typeof globalThis.window !== 'undefined') globalThis.window.location.href = '/login';
  });

  await loadDashboard(state, '', doc, fetchImpl);

  const checkoutFlag = state.urlParams.get('checkout');
  const orderId = state.urlParams.get('order_id');
  if (orderId && (checkoutFlag === 'return' || checkoutFlag === 'success')) {
    await verifyCheckoutOrder(state, orderId, doc, fetchImpl);
  }

  return state;
}

if (typeof document !== 'undefined' && document.getElementById('step1CampaignForm')) {
  initAppConsole();
}
