// GOOtester V12 — Super-Admin Portal Module (Strict CSP, Safe DOM, Step-Up Gated, Zero XSS Sinks)
import {
  apiFetch,
  clear,
  clearAlertBanner,
  el,
  formatCurrencyCents,
  formatDateUtc,
  formatMetric,
  renderAlertBanner,
  renderInitialsBadge,
  renderProvenanceBadge,
  setHidden,
  setText,
  showToast
} from './dom.js';

const AUDIT_PAGE_SIZE = 10;

export const STEPUP_ERROR_CODES = new Set([
  'STEPUP_REQUIRED',
  'ADMIN_STEPUP_REQUIRED',
  'ADMIN_STEPUP_INVALID'
]);

export function isStepupErrorCode(code) {
  return STEPUP_ERROR_CODES.has(String(code || ''));
}

export function createAdminState() {
  return {
    adminUser: null,
    stepupVerified: false,
    stepupToken: null,
    metrics: {},
    campaigns: [],
    devices: [],
    jobs: [],
    secretStatus: {},
    settings: {},
    webhookEndpoint: '',
    discrepancyReport: null,
    orders: [],
    users: [],
    auditLogs: [],
    legacyQuarantine: [],
    auditPage: 0,
    filterReviewOrdersOnly: false,
    activeTab: 'camps',
    pendingAction: null
  };
}

export function switchAdminTab(state, tab, doc = globalThis.document) {
  const map = {
    camps: 'Camps',
    hardware: 'Hardware',
    payments: 'Payments',
    security: 'Security'
  };
  const target = Object.prototype.hasOwnProperty.call(map, tab) ? tab : 'camps';
  state.activeTab = target;
  for (const [k, cap] of Object.entries(map)) {
    const btn = doc.getElementById(`tabBtn${cap}`);
    const panel = doc.getElementById(`panel${cap}`);
    if (btn) {
      btn.classList.toggle('active', k === target);
      btn.setAttribute('aria-selected', k === target ? 'true' : 'false');
    }
    if (panel) {
      setHidden(panel, k !== target, doc);
    }
  }
}

export function openAdminModal(state, mode, config = {}, doc = globalThis.document) {
  clearAlertBanner('adminModalAlert', doc);
  state.pendingAction = mode === 'action' ? config : state.pendingAction;

  setText('adminModalTitle', config.title || (mode === 'stepup' ? 'Confirm Admin Step-Up' : 'Confirm Audited Action'), doc);
  setText('adminModalDesc', config.description || '', doc);

  setHidden('modalStepupForm', mode !== 'stepup', doc);
  setHidden('modalActionForm', mode !== 'action', doc);
  setHidden('modalRoleSelectWrap', !(mode === 'action' && config.type === 'role_change'), doc);

  if (mode === 'action') {
    const reasonEl = doc.getElementById('modalActionReason');
    if (reasonEl) reasonEl.value = '';
    if (config.type === 'role_change') {
      const roleSel = doc.getElementById('modalRoleSelect');
      if (roleSel && config.currentRole) {
        roleSel.value = config.currentRole === 'admin' ? 'customer' : 'admin';
      }
    }
  } else if (mode === 'stepup') {
    const pwdEl = doc.getElementById('modalStepupPassword');
    const codeEl = doc.getElementById('modalStepupCode');
    if (pwdEl) pwdEl.value = '';
    if (codeEl) codeEl.value = '';
  }

  setHidden('adminModalBackdrop', false, doc);
}

export function closeAdminModal(state, doc = globalThis.document) {
  setHidden('adminModalBackdrop', true, doc);
  clearAlertBanner('adminModalAlert', doc);
  state.pendingAction = null;
}

export function renderCampaignsTable(state, doc = globalThis.document) {
  const tbody = doc.getElementById('adminCampsBody');
  if (!tbody) return;
  clear(tbody);

  const campaigns = Array.isArray(state.campaigns) ? state.campaigns : [];
  if (!campaigns.length) {
    tbody.appendChild(
      el(
        'tr',
        {},
        [el('td', { colSpan: 7, className: 'text-center text-muted' }, ['No campaigns found.'], doc)],
        doc
      )
    );
    return;
  }

  for (const c of campaigns) {
    const entStatus = c.entitlement_source || c.payment_status || 'unpaid';
    const isAlreadyEntitled =
      entStatus === 'paid' ||
      entStatus === 'dodo_paid' ||
      entStatus === 'waived_admin' ||
      entStatus === 'admin_waiver';

    const ramText = formatMetric(c.avg_ram_mb, c.ram_status, 'MB');
    const jankText = formatMetric(c.avg_jank_pct, c.jank_status, '%');
    const runsCount = Number.isFinite(Number(c.verified_runs_count)) ? `${Number(c.verified_runs_count)} verified` : '0 verified';
    const priceText =
      c.amount_cents !== null && c.amount_cents !== undefined
        ? formatCurrencyCents(c.amount_cents, c.currency || 'USD')
        : (c.price_usd !== null && c.price_usd !== undefined ? `$${c.price_usd}` : '—');

    const actionCellChildren = [];
    if (!isAlreadyEntitled) {
      actionCellChildren.push(
        el(
          'button',
          {
            type: 'button',
            className: 'btn-secondary btn-sm',
            dataset: {
              adminAction: 'waive_payment',
              campaignId: String(c.id || ''),
              campaignLabel: String(c.app_name || c.app_package || c.id || '')
            }
          },
          ['Grant Admin Waiver'],
          doc
        )
      );
    } else {
      actionCellChildren.push(el('span', { className: 'text-xs text-muted' }, ['Entitled'], doc));
    }

    tbody.appendChild(
      el(
        'tr',
        {},
        [
          el('td', {}, [
            el('strong', {}, [String(c.app_name || 'Untitled')], doc),
            el(
              'div',
              { className: 'mono text-xs text-muted' },
              [`${c.app_package || '—'} · v${c.version_name || '1.0.0'} (vc ${c.version_code ?? 1})`],
              doc
            )
          ], doc),
          el('td', { className: 'mono text-xs' }, [String(c.owner_email || c.user_id || '—')], doc),
          el('td', { className: 'text-cap text-xs' }, [`${c.plan_tier || '—'} (${priceText})`], doc),
          el('td', {}, [renderProvenanceBadge(entStatus, doc)], doc),
          el('td', {}, [renderProvenanceBadge(c.provenance === 'legacy_unverified' ? 'legacy_unverified' : (c.status || 'pending'), doc)], doc),
          el('td', { className: 'mono text-xs' }, [
            el('div', {}, [runsCount], doc),
            el('div', { className: 'text-muted' }, [`RAM: ${ramText} · Jank: ${jankText}`], doc)
          ], doc),
          el('td', {}, actionCellChildren, doc)
        ],
        doc
      )
    );
  }
}

function parseCapabilities(raw) {
  if (Array.isArray(raw)) return raw.map(String);
  if (raw && typeof raw === 'object') {
    return Object.entries(raw)
      .map(([k, v]) => `${k}: ${String(v)}`)
      .slice(0, 8);
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      return parseCapabilities(JSON.parse(raw));
    } catch {
      return [raw.trim()];
    }
  }
  return [];
}

export function renderDevicesAndQueue(state, doc = globalThis.document) {
  const devContainer = doc.getElementById('devicesListContainer');
  if (devContainer) {
    clear(devContainer);
    const devices = Array.isArray(state.devices) ? state.devices : [];
    if (!devices.length) {
      devContainer.appendChild(
        el(
          'div',
          { className: 'text-sm text-muted' },
          ['No registered hardware devices found. Provision a device in registered_devices and run the v2 signed daemon.'],
          doc
        )
      );
    } else {
      for (const d of devices) {
        const deviceId = String(d.device_id || d.serial || d.id || 'unknown');
        const approved = Boolean(d.owner_approved);
        const caps = parseCapabilities(d.capabilities_json || d.capabilities);
        const toggleAction = approved ? 'revoke' : 'approve';

        devContainer.appendChild(
          el(
            'div',
            { className: 'card-sage card-compact stack-xs' },
            [
              el('div', { className: 'row-between' }, [
                el('div', {}, [
                  el('strong', {}, [String(d.observed_model || d.model || d.label || deviceId)], doc),
                  el('span', { className: 'mono text-xs text-muted' }, [` (${deviceId})`], doc)
                ], doc),
                el('div', { className: 'row-inline' }, [
                  renderProvenanceBadge(d.status || 'offline', doc),
                  el(
                    'span',
                    { className: approved ? 'badge badge-lime' : 'badge badge-amber' },
                    [approved ? '[✓] Owner Approved' : '[!] Pending Approval'],
                    doc
                  )
                ], doc)
              ], doc),
              el(
                'div',
                { className: 'mono text-xs text-muted' },
                [
                  `Android: ${d.observed_android_ver || d.android_ver || 'Unknown'} · ` +
                    `Last heartbeat: ${formatDateUtc(d.last_heartbeat_at || d.last_seen_at)}`
                ],
                doc
              ),
              el(
                'div',
                { className: 'mono text-xs text-ink-soft break-anywhere' },
                [`Capabilities: ${caps.length ? caps.join(', ') : 'Not reported'}`],
                doc
              ),
              el('div', { className: 'row-end pt-sm' }, [
                el(
                  'button',
                  {
                    type: 'button',
                    className: approved ? 'btn-danger-soft' : 'btn-secondary btn-sm',
                    dataset: {
                      adminAction: 'device_toggle',
                      deviceId,
                      toggleAction
                    }
                  },
                  [approved ? 'Revoke approval' : 'Approve device'],
                  doc
                )
              ], doc)
            ],
            doc
          )
        );
      }
    }
  }

  const jobsBody = doc.getElementById('adminJobsBody');
  if (jobsBody) {
    clear(jobsBody);
    const jobs = Array.isArray(state.jobs) ? state.jobs : [];
    if (!jobs.length) {
      jobsBody.appendChild(
        el(
          'tr',
          {},
          [el('td', { colSpan: 6, className: 'text-center text-muted' }, ['QA job queue is empty.'], doc)],
          doc
        )
      );
    } else {
      for (const j of jobs) {
        const canRetry = j.status === 'failed' || j.status === 'dead_letter' || j.status === 'inconclusive';
        const controlChildren = [];
        if (j.last_error_code) {
          controlChildren.push(
            el('div', { className: 'mono text-xs text-danger mb-xs' }, [String(j.last_error_code)], doc)
          );
        }
        if (canRetry) {
          controlChildren.push(
            el(
              'button',
              {
                type: 'button',
                className: 'btn-secondary btn-sm',
                dataset: { adminAction: 'retry_job', jobId: String(j.id) }
              },
              ['Retry job'],
              doc
            )
          );
        } else if (!j.last_error_code) {
          controlChildren.push(el('span', { className: 'mono text-xs text-muted' }, [String(j.assigned_device_id || 'queued')], doc));
        }

        jobsBody.appendChild(
          el(
            'tr',
            {},
            [
              el('td', { className: 'mono text-xs' }, [String(j.id || '—')], doc),
              el('td', { className: 'mono text-xs' }, [
                el('div', {}, [String(j.app_package || '—')], doc),
                el('div', { className: 'text-muted' }, [String(j.release_id || '—')], doc)
              ], doc),
              el('td', { className: 'mono text-xs' }, [String(j.operation_type || j.action_type || 'smoke_qa')], doc),
              el('td', {}, [renderProvenanceBadge(j.status || 'queued', doc)], doc),
              el('td', { className: 'mono text-xs' }, [`${j.attempt_no ?? 0} / ${j.max_attempts ?? 3}`], doc),
              el('td', {}, controlChildren, doc)
            ],
            doc
          )
        );
      }
    }
  }
}

export function renderPaymentReconciliation(state, doc = globalThis.document) {
  const ss = state.secretStatus || {};
  const vaultItems = [
    ['DODO_PAYMENTS_API_KEY', Boolean(ss.dodo_api_key_configured)],
    ['DODO_PAYMENTS_WEBHOOK_KEY', Boolean(ss.dodo_webhook_secret_configured)],
    ['WORKER_DEVICE_KEYS_JSON', Boolean(ss.worker_device_keys_configured ?? ss.worker_hmac_configured)],
    ['GOOGLE_CLIENT_SECRET', Boolean(ss.google_oauth_configured)],
    ['GITHUB_CLIENT_SECRET', Boolean(ss.github_oauth_configured)],
    ['CF_ACCESS_POLICY_AUD', Boolean(ss.cf_access_configured)]
  ];

  const vaultList = doc.getElementById('secretVaultList');
  if (vaultList) {
    clear(vaultList);
    for (const [name, ok] of vaultItems) {
      vaultList.appendChild(
        el(
          'div',
          { className: 'secret-row' },
          [
            el('code', { className: 'mono fw-600' }, [name], doc),
            el(
              'span',
              { className: ok ? 'badge badge-lime' : 'badge badge-danger' },
              [ok ? '[✓] Configured' : '[✕] Missing'],
              doc
            )
          ],
          doc
        )
      );
    }
  }

  const s = state.settings || {};
  const setVal = (id, val) => {
    const n = doc.getElementById(id);
    if (n) n.value = val;
  };
  setVal('setDodoMode', s.dodo_mode || 'live');
  setVal('setGoogleGroup', s.default_google_group || 'testers@gootester.com');
  setVal('setProdBasic', s.dodo_product_basic || '');
  setVal('setProdStandard', s.dodo_product_standard || '');
  setVal('setProdPremium', s.dodo_product_premium || '');
  setVal('setWebhookUrl', state.webhookEndpoint || '');

  // Discrepancy report
  const disc = state.discrepancyReport || {};
  setText(
    'discPaidTotal',
    disc.paid_total_cents !== undefined && disc.paid_total_cents !== null
      ? formatCurrencyCents(disc.paid_total_cents, disc.currency || 'USD')
      : '— / Not measured',
    doc
  );
  setText('discReviewCount', String(disc.review_required_count ?? 0), doc);
  setText('discUnmatchedCount', String(disc.unmatched_events_count ?? 0), doc);
  setText('discRefundDispute', `${disc.refunded_count ?? 0} / ${disc.disputed_count ?? 0}`, doc);

  const anomList = doc.getElementById('discrepancyAnomaliesList');
  if (anomList) {
    clear(anomList);
    const anomalies = Array.isArray(disc.anomalies) ? disc.anomalies : [];
    if (!anomalies.length) {
      anomList.appendChild(el('li', { className: 'text-muted' }, ['No payment reconciliation discrepancies reported.'], doc));
    } else {
      for (const a of anomalies) {
        const text = typeof a === 'string' ? a : `${a.code || 'ANOMALY'}: ${a.order_id || a.event_id || ''} ${a.reason || ''}`.trim();
        anomList.appendChild(el('li', {}, [text], doc));
      }
    }
  }

  // Orders table
  const ordBody = doc.getElementById('adminOrdersBody');
  if (ordBody) {
    clear(ordBody);
    const allOrders = Array.isArray(state.orders) ? state.orders : [];
    const orders = state.filterReviewOrdersOnly
      ? allOrders.filter((o) => (o.lifecycle_state || o.status) === 'review_required')
      : allOrders;

    if (!orders.length) {
      ordBody.appendChild(
        el(
          'tr',
          {},
          [el('td', { colSpan: 8, className: 'text-center text-muted' }, ['No matching payment orders.'], doc)],
          doc
        )
      );
    } else {
      for (const o of orders) {
        const amt =
          o.amount_cents !== null && o.amount_cents !== undefined
            ? formatCurrencyCents(o.amount_cents, o.currency || 'USD')
            : (o.amount_usd !== null && o.amount_usd !== undefined ? `$${o.amount_usd}` : '— / Not measured');
        ordBody.appendChild(
          el(
            'tr',
            {},
            [
              el('td', { className: 'mono text-xs' }, [String(o.id || '—')], doc),
              el('td', { className: 'mono text-xs' }, [String(o.user_email || o.user_id || '—')], doc),
              el('td', { className: 'mono text-xs' }, [String(o.campaign_id || '—')], doc),
              el('td', { className: 'text-xs text-cap' }, [`${o.plan_tier || '—'} · ${o.environment || 'live'}`], doc),
              el('td', { className: 'mono text-xs' }, [amt], doc),
              el('td', { className: 'mono text-xs text-muted' }, [String(o.dodo_payment_id || o.dodo_session_id || '—')], doc),
              el('td', {}, [renderProvenanceBadge(o.lifecycle_state || o.status || 'created', doc)], doc),
              el('td', { className: 'text-xs text-muted cell-truncate' }, [String(o.review_reason || '—')], doc)
            ],
            doc
          )
        );
      }
    }
  }
}

export function renderAuditAndQuarantine(state, doc = globalThis.document) {
  // Users table (100% inert text nodes — X01)
  const usersBody = doc.getElementById('adminUsersBody');
  if (usersBody) {
    clear(usersBody);
    const users = Array.isArray(state.users) ? state.users : [];
    if (!users.length) {
      usersBody.appendChild(
        el('tr', {}, [el('td', { colSpan: 7, className: 'text-center text-muted' }, ['No developer accounts found.'], doc)], doc)
      );
    } else {
      for (const u of users) {
        const isSelf = state.adminUser && u.id === state.adminUser.id;
        const roleBtn = isSelf
          ? el('span', { className: 'text-xs text-muted' }, ['Current admin'], doc)
          : el(
              'button',
              {
                type: 'button',
                className: 'btn-secondary btn-sm',
                dataset: {
                  adminAction: 'role_change',
                  userId: String(u.id || ''),
                  userEmail: String(u.email || ''),
                  currentRole: String(u.role || 'customer')
                }
              },
              ['Change role'],
              doc
            );

        usersBody.appendChild(
          el(
            'tr',
            {},
            [
              el('td', { className: 'mono text-xs' }, [String(u.email || '—')], doc),
              el('td', {}, [
                el('div', { className: 'row-inline' }, [
                  renderInitialsBadge(u.name || u.email, doc),
                  el('span', {}, [String(u.name || '—')], doc)
                ], doc)
              ], doc),
              el('td', {}, [el('span', { className: 'badge badge-muted' }, [String(u.auth_provider || 'email')], doc)], doc),
              el('td', {}, [
                el(
                  'span',
                  { className: u.email_verified ? 'badge badge-lime' : 'badge badge-amber' },
                  [u.email_verified ? '[✓] Verified' : '[…] Unverified'],
                  doc
                )
              ], doc),
              el('td', {}, [
                el('span', { className: u.role === 'admin' ? 'badge badge-forest' : 'badge badge-muted' }, [String(u.role || 'customer')], doc)
              ], doc),
              el('td', { className: 'mono text-xs text-muted' }, [formatDateUtc(u.last_login_at)], doc),
              el('td', {}, [roleBtn], doc)
            ],
            doc
          )
        );
      }
    }
  }

  // Paginated redacted audit logs (X01 safe DOM)
  const logs = Array.isArray(state.auditLogs) ? state.auditLogs : [];
  const totalPages = Math.max(1, Math.ceil(logs.length / AUDIT_PAGE_SIZE));
  if (state.auditPage >= totalPages) state.auditPage = totalPages - 1;
  if (state.auditPage < 0) state.auditPage = 0;

  const start = state.auditPage * AUDIT_PAGE_SIZE;
  const pageLogs = logs.slice(start, start + AUDIT_PAGE_SIZE);

  const auditBody = doc.getElementById('adminAuditBody');
  if (auditBody) {
    clear(auditBody);
    if (!pageLogs.length) {
      auditBody.appendChild(
        el('tr', {}, [el('td', { colSpan: 7, className: 'text-center text-muted' }, ['No audit log entries found.'], doc)], doc)
      );
    } else {
      for (const a of pageLogs) {
        auditBody.appendChild(
          el(
            'tr',
            {},
            [
              el('td', { className: 'mono text-xs text-muted' }, [formatDateUtc(a.created_at)], doc),
              el('td', {}, [el('span', { className: 'badge badge-muted' }, [String(a.actor_type || 'system')], doc)], doc),
              el('td', { className: 'mono text-xs fw-600' }, [String(a.event_type || '—')], doc),
              el('td', { className: 'mono text-xs' }, [String(a.target_id || '—')], doc),
              el('td', {}, [renderProvenanceBadge(a.outcome || 'recorded', doc)], doc),
              el('td', { className: 'mono text-xs text-muted' }, [String(a.request_id || '—')], doc),
              el('td', { className: 'mono text-xs text-muted cell-truncate' }, [String(a.metadata_json || '{}')], doc)
            ],
            doc
          )
        );
      }
    }
  }

  setText(
    'auditPageInfo',
    logs.length ? `Showing ${start + 1}–${start + pageLogs.length} of ${logs.length} audit entries` : 'Showing 0 entries',
    doc
  );
  const prevBtn = doc.getElementById('btnAuditPrev');
  const nextBtn = doc.getElementById('btnAuditNext');
  if (prevBtn) prevBtn.disabled = state.auditPage <= 0;
  if (nextBtn) nextBtn.disabled = state.auditPage >= totalPages - 1;

  // Legacy quarantine table (X01 safe DOM)
  const qBody = doc.getElementById('adminQuarantineBody');
  if (qBody) {
    clear(qBody);
    const items = Array.isArray(state.legacyQuarantine) ? state.legacyQuarantine : [];
    if (!items.length) {
      qBody.appendChild(
        el('tr', {}, [el('td', { colSpan: 6, className: 'text-center text-muted' }, ['No legacy quarantine records.'], doc)], doc)
      );
    } else {
      for (const q of items) {
        qBody.appendChild(
          el(
            'tr',
            {},
            [
              el('td', { className: 'mono text-xs' }, [String(q.id ?? '—')], doc),
              el('td', { className: 'mono text-xs fw-600' }, [String(q.source_table || '—')], doc),
              el('td', { className: 'mono text-xs' }, [String(q.source_pk || '—')], doc),
              el('td', {}, [el('span', { className: 'badge badge-legacy' }, [String(q.anomaly_code || 'ANOMALY')], doc)], doc),
              el('td', { className: 'mono text-xs text-muted cell-truncate' }, [String(q.snapshot_redacted_json || '{}')], doc),
              el('td', { className: 'mono text-xs text-muted' }, [formatDateUtc(q.quarantined_at)], doc)
            ],
            doc
          )
        );
      }
    }
  }
}

export function renderAdminOverview(state, doc = globalThis.document) {
  if (state.adminUser) {
    const idWrap = doc.getElementById('adminIdentityWrap');
    if (idWrap) {
      clear(idWrap);
      idWrap.appendChild(renderInitialsBadge(state.adminUser.name || state.adminUser.email, doc));
      idWrap.appendChild(
        el('span', { id: 'adminEmailLabel', className: 'mono text-xs text-muted' }, [String(state.adminUser.email || '')], doc)
      );
    }
  }

  const stepSlot = doc.getElementById('adminStepupBadgeSlot');
  if (stepSlot) {
    clear(stepSlot);
    stepSlot.appendChild(
      el(
        'span',
        { className: state.stepupVerified ? 'badge badge-lime' : 'badge badge-amber' },
        [state.stepupVerified ? '[✓] Step-Up Verified' : '[!] Step-Up Required'],
        doc
      )
    );
  }

  const m = state.metrics || {};
  const rev =
    m.verified_revenue_cents !== undefined && m.verified_revenue_cents !== null
      ? formatCurrencyCents(m.verified_revenue_cents, m.currency || 'USD')
      : (m.total_revenue_usd !== undefined && m.total_revenue_usd !== null ? `$${m.total_revenue_usd}` : '— / Not measured');
  setText('mRevenue', rev, doc);
  setText('mPaidOrders', String(m.paid_orders_count ?? 0), doc);
  setText('mActiveCamps', String(m.active_campaigns_count ?? 0), doc);
  setText('mUsers', String(m.total_users_count ?? 0), doc);
  setText('mNodes', String(m.approved_devices_count ?? m.hardware_nodes_online ?? 0), doc);
  const reviewCount = m.review_required_orders_count ?? state.discrepancyReport?.review_required_count ?? 0;
  const deadCount =
    m.dead_letter_jobs_count ??
    (state.jobs || []).filter((j) => j.status === 'dead_letter').length;
  setText('mAlerts', `${reviewCount} / ${deadCount}`, doc);

  renderCampaignsTable(state, doc);
  renderDevicesAndQueue(state, doc);
  renderPaymentReconciliation(state, doc);
  renderAuditAndQuarantine(state, doc);
}

export async function loadAdminOverview(state, doc = globalThis.document, fetchImpl = globalThis.fetch) {
  clearAlertBanner('adminAlertBox', doc);
  const res = await apiFetch('/api/admin/overview', { fetchImpl });

  if (!res.ok) {
    if ((res.status === 401 || res.status === 403) && !isStepupErrorCode(res.error?.code)) {
      if (typeof globalThis.window !== 'undefined') {
        globalThis.window.location.href = '/login?next=/admin';
      }
      return res;
    }
    if (isStepupErrorCode(res.error?.code)) {
      state.stepupVerified = false;
      state.stepupToken = null;
      openAdminModal(
        state,
        'stepup',
        {
          title: 'Admin Step-Up Required',
          description: 'Verify your administrator credentials before loading or mutating privileged resources.'
        },
        doc
      );
      return res;
    }
    renderAlertBanner(
      'adminAlertBox',
      {
        tone: 'error',
        title: 'Failed to load admin overview',
        message: res.error?.message || 'Unable to load admin data.',
        code: res.error?.code,
        request_id: res.error?.request_id
      },
      doc
    );
    return res;
  }

  const d = res.data || {};
  state.adminUser = d.admin_user || null;
  state.stepupVerified = Boolean(d.admin_user?.stepup_verified ?? d.stepup_verified);
  state.metrics = d.metrics || {};
  state.campaigns = d.campaigns || [];
  state.devices = d.registered_devices || d.devices || [];
  state.jobs = d.qa_jobs || d.jobs || [];
  state.secretStatus = d.secret_status || {};
  state.settings = d.settings || {};
  state.webhookEndpoint = d.webhook_endpoint || '';
  state.discrepancyReport = d.discrepancy_report || null;
  state.orders = d.orders || [];
  state.users = d.users || [];
  state.auditLogs = d.audit_logs || [];
  state.legacyQuarantine = d.legacy_quarantine || [];

  renderAdminOverview(state, doc);
  return res;
}

export async function initAdminPortal(doc = globalThis.document, fetchImpl = globalThis.fetch) {
  const state = createAdminState();

  // Tabs
  for (const tabBtn of doc.querySelectorAll?.('.admin-tab-btn') || []) {
    tabBtn.addEventListener('click', () => {
      switchAdminTab(state, tabBtn.getAttribute('data-tab') || 'camps', doc);
    });
  }

  doc.getElementById('btnRefreshAdmin')?.addEventListener('click', () => loadAdminOverview(state, doc, fetchImpl));
  doc.getElementById('btnAdminLogout')?.addEventListener('click', async () => {
    await apiFetch('/api/auth/logout', { method: 'POST', fetchImpl });
    if (typeof globalThis.window !== 'undefined') globalThis.window.location.href = '/login';
  });

  doc.getElementById('btnOpenStepupModal')?.addEventListener('click', () => {
    openAdminModal(
      state,
      'stepup',
      {
        title: 'Confirm Admin Step-Up Verification',
        description: 'Re-authenticate to unlock audited waiver, device approval, and role management actions.'
      },
      doc
    );
  });

  doc.getElementById('btnCloseAdminModal')?.addEventListener('click', () => closeAdminModal(state, doc));

  if (typeof doc.addEventListener === 'function') {
    doc.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeAdminModal(state, doc);
      }
    });
  }

  // Modal Step-Up Submit
  doc.getElementById('modalStepupForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAlertBanner('adminModalAlert', doc);
    const btn = doc.getElementById('btnSubmitStepupModal');
    if (btn) btn.disabled = true;

    const res = await apiFetch('/api/admin/stepup', {
      method: 'POST',
      body: {
        password: doc.getElementById('modalStepupPassword')?.value || '',
        confirmation_code: (doc.getElementById('modalStepupCode')?.value || '').trim() || undefined
      },
      fetchImpl
    });
    if (btn) btn.disabled = false;

    if (!res.ok) {
      renderAlertBanner(
        'adminModalAlert',
        {
          tone: 'error',
          title: 'Step-up failed',
          message: res.error?.message || 'Invalid credentials or step-up code.',
          code: res.error?.code,
          request_id: res.error?.request_id
        },
        doc
      );
      return;
    }

    state.stepupVerified = true;
    if (res.data?.stepup_token || res.data?.token) {
      state.stepupToken = String(res.data.stepup_token || res.data.token);
    }
    const queuedAction = state.pendingAction;
    if (queuedAction) {
      openAdminModal(state, 'action', queuedAction, doc);
    } else {
      closeAdminModal(state, doc);
    }
    showToast('Admin step-up verified', doc);
    await loadAdminOverview(state, doc, fetchImpl);
  });

  // Helper building ephemeral X-Admin-StepUp-Token header when present
  const stepupHeaders = () =>
    state.stepupToken ? { 'X-Admin-StepUp-Token': state.stepupToken } : {};

  // Modal Audited Action Submit (Waiver / Device / Role)
  doc.getElementById('modalActionForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAlertBanner('adminModalAlert', doc);
    const pending = state.pendingAction;
    if (!pending) return;

    const reason = (doc.getElementById('modalActionReason')?.value || '').trim();
    if (reason.length < 6) {
      renderAlertBanner('adminModalAlert', { tone: 'warning', message: 'Provide an explicit audit reason (at least 6 characters).' }, doc);
      return;
    }

    const btn = doc.getElementById('btnSubmitActionModal');
    if (btn) btn.disabled = true;

    let res;
    if (pending.type === 'waive_payment') {
      res = await apiFetch('/api/admin/campaigns/action', {
        method: 'POST',
        headers: stepupHeaders(),
        body: { campaign_id: pending.campaignId, action: 'waive_payment', reason },
        fetchImpl
      });
    } else if (pending.type === 'device_toggle') {
      res = await apiFetch('/api/admin/devices', {
        method: 'POST',
        headers: stepupHeaders(),
        body: {
          device_id: pending.deviceId,
          action: pending.toggleAction,
          owner_approved: pending.toggleAction === 'approve' ? 1 : 0,
          reason
        },
        fetchImpl
      });
    } else if (pending.type === 'role_change') {
      const targetRole = doc.getElementById('modalRoleSelect')?.value || 'customer';
      res = await apiFetch('/api/admin/users/role', {
        method: 'POST',
        headers: stepupHeaders(),
        body: { user_id: pending.userId, role: targetRole, reason },
        fetchImpl
      });
    }

    if (btn) btn.disabled = false;

    if (!res || !res.ok) {
      if (isStepupErrorCode(res?.error?.code)) {
        state.stepupVerified = false;
        state.stepupToken = null;
        openAdminModal(
          state,
          'stepup',
          {
            title: 'Fresh Admin Step-Up Required',
            description: 'Your step-up token is missing, expired, or already used. Confirm your credentials to continue this audited action.'
          },
          doc
        );
        return;
      }
      renderAlertBanner(
        'adminModalAlert',
        {
          tone: 'error',
          title: 'Action rejected',
          message: res?.error?.message || 'Unable to execute admin action.',
          code: res?.error?.code,
          request_id: res?.error?.request_id
        },
        doc
      );
      return;
    }

    // Step-up token is single-use on the backend; clear local copy after consumption
    state.stepupToken = null;
    closeAdminModal(state, doc);
    showToast('Audited admin action completed', doc);
    await loadAdminOverview(state, doc, fetchImpl);
  });

  // Delegated sensitive action launcher
  const launchSensitiveAction = (config) => {
    if (!state.stepupVerified) {
      state.pendingAction = config;
      openAdminModal(
        state,
        'stepup',
        {
          title: 'Admin Step-Up Required',
          description: `Confirm administrator step-up before: ${config.title}.`
        },
        doc
      );
      return;
    }
    openAdminModal(state, 'action', config, doc);
  };

  doc.getElementById('adminCampsBody')?.addEventListener('click', (e) => {
    const btn = e.target?.closest?.('[data-admin-action="waive_payment"]');
    if (!btn) return;
    const campaignId = btn.getAttribute('data-campaign-id');
    const label = btn.getAttribute('data-campaign-label') || campaignId;
    launchSensitiveAction({
      type: 'waive_payment',
      campaignId,
      title: 'Grant Audited Admin Waiver',
      description: `Grant an admin_waiver entitlement to "${label}" without creating a fake paid order. Recorded permanently in audit_logs.`
    });
  });

  doc.getElementById('devicesListContainer')?.addEventListener('click', (e) => {
    const btn = e.target?.closest?.('[data-admin-action="device_toggle"]');
    if (!btn) return;
    const deviceId = btn.getAttribute('data-device-id');
    const toggleAction = btn.getAttribute('data-toggle-action');
    launchSensitiveAction({
      type: 'device_toggle',
      deviceId,
      toggleAction,
      title: toggleAction === 'approve' ? 'Approve Registered Device' : 'Revoke Registered Device',
      description: `Update owner authorization for registered device "${deviceId}".`
    });
  });

  doc.getElementById('adminUsersBody')?.addEventListener('click', (e) => {
    const btn = e.target?.closest?.('[data-admin-action="role_change"]');
    if (!btn) return;
    const userId = btn.getAttribute('data-user-id');
    const userEmail = btn.getAttribute('data-user-email') || userId;
    const currentRole = btn.getAttribute('data-current-role') || 'customer';
    launchSensitiveAction({
      type: 'role_change',
      userId,
      currentRole,
      title: 'Change User Role',
      description: `Change role for "${userEmail}". All existing sessions for this user will be immediately revoked.`
    });
  });

  const handleDirectAdminError = (res, docRef) => {
    if (isStepupErrorCode(res?.error?.code)) {
      state.stepupVerified = false;
      state.stepupToken = null;
      openAdminModal(
        state,
        'stepup',
        {
          title: 'Admin Step-Up Required',
          description: res.error?.message || 'Confirm fresh administrator step-up to complete this action.'
        },
        docRef
      );
      return;
    }
    renderAlertBanner(
      'adminAlertBox',
      {
        tone: 'error',
        message: res?.error?.message || 'Admin request failed.',
        code: res?.error?.code,
        request_id: res?.error?.request_id
      },
      docRef
    );
  };

  // Watchdog & job retry
  doc.getElementById('btnRunWatchdog')?.addEventListener('click', async () => {
    clearAlertBanner('adminAlertBox', doc);
    const res = await apiFetch('/api/admin/jobs/action', {
      method: 'POST',
      headers: stepupHeaders(),
      body: { action: 'run_orchestrator' },
      fetchImpl
    });
    if (!res.ok) {
      handleDirectAdminError(res, doc);
      return;
    }
    state.stepupToken = null;
    showToast('Queue watchdog completed', doc);
    await loadAdminOverview(state, doc, fetchImpl);
  });

  doc.getElementById('adminJobsBody')?.addEventListener('click', async (e) => {
    const btn = e.target?.closest?.('[data-admin-action="retry_job"]');
    if (!btn) return;
    const jobId = btn.getAttribute('data-job-id');
    btn.disabled = true;
    const res = await apiFetch('/api/admin/jobs/action', {
      method: 'POST',
      headers: stepupHeaders(),
      body: { action: 'retry_job', job_id: jobId },
      fetchImpl
    });
    if (!res.ok) {
      btn.disabled = false;
      handleDirectAdminError(res, doc);
      return;
    }
    state.stepupToken = null;
    showToast(`Re-queued job ${jobId}`, doc);
    await loadAdminOverview(state, doc, fetchImpl);
  });

  // Settings & Dodo Sync
  doc.getElementById('adminSettingsForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAlertBanner('adminAlertBox', doc);
    const res = await apiFetch('/api/admin/settings', {
      method: 'POST',
      headers: stepupHeaders(),
      body: {
        dodo_mode: doc.getElementById('setDodoMode')?.value || 'live',
        default_google_group: (doc.getElementById('setGoogleGroup')?.value || '').trim(),
        dodo_product_basic: (doc.getElementById('setProdBasic')?.value || '').trim(),
        dodo_product_standard: (doc.getElementById('setProdStandard')?.value || '').trim(),
        dodo_product_premium: (doc.getElementById('setProdPremium')?.value || '').trim()
      },
      fetchImpl
    });
    if (!res.ok) {
      handleDirectAdminError(res, doc);
      return;
    }
    state.stepupToken = null;
    showToast('Product mapping saved', doc);
  });

  doc.getElementById('btnSyncDodo')?.addEventListener('click', async () => {
    clearAlertBanner('adminAlertBox', doc);
    const btn = doc.getElementById('btnSyncDodo');
    if (btn) btn.disabled = true;
    const res = await apiFetch('/api/admin/dodo/sync', { method: 'POST', headers: stepupHeaders(), body: {}, fetchImpl });
    if (btn) btn.disabled = false;
    if (!res.ok) {
      handleDirectAdminError(res, doc);
      return;
    }
    state.stepupToken = null;
    showToast(`Synced ${res.data?.products_found ?? 0} Dodo products`, doc);
    await loadAdminOverview(state, doc, fetchImpl);
  });

  // Orders filter & audit pagination
  doc.getElementById('chkFilterReviewOrders')?.addEventListener('change', (e) => {
    state.filterReviewOrdersOnly = Boolean(e.target.checked);
    renderPaymentReconciliation(state, doc);
  });

  doc.getElementById('btnAuditPrev')?.addEventListener('click', () => {
    state.auditPage = Math.max(0, state.auditPage - 1);
    renderAuditAndQuarantine(state, doc);
  });

  doc.getElementById('btnAuditNext')?.addEventListener('click', () => {
    state.auditPage += 1;
    renderAuditAndQuarantine(state, doc);
  });

  await loadAdminOverview(state, doc, fetchImpl);
  return state;
}

if (typeof document !== 'undefined' && document.getElementById('adminCampsBody')) {
  initAdminPortal();
}
