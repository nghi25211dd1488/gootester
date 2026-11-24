// GOOtester V12 — Landing Page Module (Strict CSP, Safe DOM, Honest Telemetry)
import { apiFetch, clear, el, renderInitialsBadge, setText } from './dom.js';

export const TIMELINE_STAGES = [
  {
    day: 'Stage 01 · Setup & Queue',
    heading: 'Entitlement verified. Jobs queued honestly.',
    body: 'Launching a paid or waived campaign records confirmed closed-track setup and queues pending QA jobs—never fabricating Day 1 verified telemetry or simulated device opt-ins.',
    status: 'Sample state: Pending device assignment',
    countText: '0 of 14 days observed (illustrative)',
    filledDays: 0,
    fillClass: 'scrubber-fill-0'
  },
  {
    day: 'Stage 02 · Automated QA Runs',
    heading: 'Observed hardware telemetry by release ID.',
    body: 'Approved registered Android devices claim leased jobs using signed protocol v2, verify the installed package and versionCode, and upload measured RAM, jank, crash, and ANR counts with SHA-256 manifests.',
    status: 'Sample state: Automated runs recorded',
    countText: 'Sample automated observations',
    filledDays: 7,
    fillClass: 'scrubber-fill-1'
  },
  {
    day: 'Stage 03 · Human Coordination',
    heading: 'Track human testers separately.',
    body: 'Consenting human closed-test enrollments and qualitative feedback are logged separately from automated device jobs, with explicit provenance and honest Unknown labels whenever external Play Console continuity is not exported.',
    status: 'Sample state: Separate human & automated streams',
    countText: 'Sample observation window',
    filledDays: 10,
    fillClass: 'scrubber-fill-2'
  },
  {
    day: 'Stage 04 · Honest Draft & Review',
    heading: 'Developer-reviewed evidence notes.',
    body: 'Export factual summary notes listing observed dates, measured sample counts, failed or inconclusive runs, and missing prerequisites. Developers review and submit directly in Google Play Console.',
    status: 'Sample state: Ready for developer review',
    countText: 'Illustrative 14-day preview complete',
    filledDays: 14,
    fillClass: 'scrubber-fill-3'
  }
];

let activeStageIdx = 2;
let timelineTimer = null;

export function renderCalendarTiles(filledCount, doc = globalThis.document) {
  const grid = doc.getElementById('journeyCalGrid');
  if (!grid) return;
  clear(grid);
  for (let i = 1; i <= 14; i += 1) {
    const done = i <= filledCount;
    const tile = el(
      'div',
      {
        className: done ? 'cal-tile' : 'cal-tile cal-tile-pending',
        'aria-label': `Sample day ${i}: ${done ? 'illustrated observed' : 'illustrated pending'}`
      },
      [
        el('span', {}, [`D${i}`], doc),
        el('span', { className: 'cal-tile-check', 'aria-hidden': 'true' }, [done ? '✓' : '·'], doc)
      ],
      doc
    );
    grid.appendChild(tile);
  }
}

export function setTimelineStage(idx, doc = globalThis.document) {
  const safeIdx = Number.isInteger(idx) && idx >= 0 && idx < TIMELINE_STAGES.length ? idx : 0;
  activeStageIdx = safeIdx;
  const st = TIMELINE_STAGES[safeIdx];

  for (let i = 0; i < TIMELINE_STAGES.length; i += 1) {
    const item = doc.getElementById(`scrubItem${i}`);
    if (item) {
      item.classList.toggle('active', i === safeIdx);
      item.setAttribute('aria-pressed', i === safeIdx ? 'true' : 'false');
    }
  }

  const fill = doc.getElementById('scrubFill');
  if (fill) {
    fill.className = `scrubber-fill ${st.fillClass}`;
  }

  setText('storyDayLabel', st.day, doc);
  setText('storyHeading', st.heading, doc);
  setText('storyBody', st.body, doc);
  setText('journeyStatusText', st.status, doc);
  setText('journeyDayCountText', st.countText, doc);
  renderCalendarTiles(st.filledDays, doc);
}

export function toggleTimelineAuto(doc = globalThis.document) {
  const btn = doc.getElementById('btnToggleTimeline');
  const lbl = doc.getElementById('pauseLabelText');
  const icn = doc.getElementById('pauseIconText');

  if (timelineTimer) {
    clearInterval(timelineTimer);
    timelineTimer = null;
    if (icn) icn.textContent = '▶';
    if (lbl) lbl.textContent = 'Play preview';
    if (btn) btn.setAttribute('aria-pressed', 'true');
  } else {
    if (icn) icn.textContent = '||';
    if (lbl) lbl.textContent = 'Pause preview';
    if (btn) btn.setAttribute('aria-pressed', 'false');
    timelineTimer = setInterval(() => {
      setTimelineStage((activeStageIdx + 1) % TIMELINE_STAGES.length, doc);
    }, 5500);
  }
}

export function renderAuthenticatedHeader(user, doc = globalThis.document) {
  const area = doc.getElementById('headerAuthArea');
  if (!area || !user) return;
  clear(area);

  const displayLabel = user.name || user.email || 'Account';
  area.appendChild(
    el(
      'a',
      { href: '/app', className: 'row-inline link-signin' },
      [renderInitialsBadge(displayLabel, doc), el('span', {}, [displayLabel], doc)],
      doc
    )
  );
  area.appendChild(
    el('a', { href: '/app', className: 'btn-forest btn-sm' }, ['Open console'], doc)
  );

  const heroCta = doc.getElementById('heroMainCta');
  if (heroCta) {
    heroCta.setAttribute('href', '/app');
  }
}

export function renderPublicSummary(summary, doc = globalThis.document) {
  const badge = doc.getElementById('publicCapacityBadge');
  const text = doc.getElementById('publicCapacityText');
  if (!badge || !text) return;

  if (!summary || typeof summary !== 'object') {
    badge.className = 'badge badge-muted';
    badge.textContent = '[…] Capacity checked at onboarding';
    text.textContent = 'Capacity assigned from verified device/tester availability; waitlisted if full.';
    return;
  }

  const devicesOnline =
    summary.observed_approved_devices ??
    summary.verified_devices_online ??
    summary.approved_devices_online ??
    summary.active_devices_count ??
    null;

  if (typeof devicesOnline === 'number' && Number.isFinite(devicesOnline)) {
    badge.className = devicesOnline > 0 ? 'badge badge-lime' : 'badge badge-amber';
    badge.textContent =
      devicesOnline > 0
        ? `[✓] ${devicesOnline} approved device${devicesOnline === 1 ? '' : 's'} observed`
        : '[…] Waitlist mode (0 approved devices online)';
  } else {
    badge.className = 'badge badge-muted';
    badge.textContent = '[…] Capacity pending check';
  }

  const note =
    summary.scope_note ||
    'Capacity assigned from verified device/tester availability; waitlisted if full.';
  const asOf = summary.as_of ? ` (as of ${summary.as_of})` : '';
  text.textContent = `${note}${asOf}`;
}

export async function initLandingPage(doc = globalThis.document, fetchImpl = globalThis.fetch) {
  for (let i = 0; i < TIMELINE_STAGES.length; i += 1) {
    const item = doc.getElementById(`scrubItem${i}`);
    if (item) {
      item.addEventListener('click', () => setTimelineStage(i, doc));
    }
  }

  const toggleBtn = doc.getElementById('btnToggleTimeline');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => toggleTimelineAuto(doc));
  }

  setTimelineStage(2, doc);
  if (typeof setInterval === 'function') {
    timelineTimer = setInterval(() => {
      setTimelineStage((activeStageIdx + 1) % TIMELINE_STAGES.length, doc);
    }, 5500);
  }

  const [meRes, sumRes] = await Promise.all([
    apiFetch('/api/auth/me', { fetchImpl }),
    apiFetch('/api/public/summary', { fetchImpl })
  ]);

  if (meRes.ok && meRes.data?.authenticated && meRes.data?.user) {
    renderAuthenticatedHeader(meRes.data.user, doc);
  }
  if (sumRes.ok && sumRes.data) {
    renderPublicSummary(sumRes.data, doc);
  } else {
    renderPublicSummary(null, doc);
  }
}

if (typeof document !== 'undefined' && document.getElementById('journeyCalGrid')) {
  initLandingPage();
}
