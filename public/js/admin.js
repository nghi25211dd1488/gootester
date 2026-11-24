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
    v12cHardware: null,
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
  renderV12cHardwareMonitoring(state, doc);
  renderPaymentReconciliation(state, doc);
  renderAuditAndQuarantine(state, doc);
}

function formatHealthVal(val, suffix = '') {
  if (val === null || val === undefined || val === '' || !Number.isFinite(Number(val))) {
    return '— / Unknown';
  }
  return `${val}${suffix}`;
}

export function renderV12cHardwareMonitoring(state, doc = globalThis.document) {
  const hw = state.v12cHardware;
  const cfg = hw?.config || { qa_max_identities_limit: 20, qa_v12c_engine_enabled: true, hard_max_limit: 20 };
  const qs = hw?.queue_summary || {};
  const enabled = cfg.qa_v12c_engine_enabled !== false;

  const badgeEl = doc.getElementById('v12cEngineStatusBadge');
  if (badgeEl) {
    badgeEl.className = enabled ? 'badge badge-lime' : 'badge badge-danger';
    badgeEl.textContent = enabled ? '[✓] Engine Enabled' : '[!] Engine Disabled (Drained)';
  }
  const toggleBtn = doc.getElementById('btnV12cEngineToggle');
  if (toggleBtn) {
    toggleBtn.className = enabled ? 'btn-danger-soft' : 'btn-forest btn-sm';
    toggleBtn.textContent = enabled ? 'Disable Engine (Safe Drain)' : 'Enable Engine';
    toggleBtn.setAttribute('data-next-enabled', enabled ? 'false' : 'true');
  }

  setText('v12cKpiQueueDepth', `${qs.queued_count ?? 0} / ${qs.paused_count ?? 0}`, doc);
  setText('v12cKpiActiveJobs', String(qs.active_leased_count ?? 0), doc);
  setText('v12cKpiOutcomes', `${qs.completed_count ?? 0} / ${qs.partial_count ?? 0} / ${qs.blocked_count ?? 0}`, doc);
  setText('v12cKpiLimit', `${cfg.qa_max_identities_limit ?? 20} (max ${cfg.hard_max_limit ?? 20})`, doc);

  const limitInput = doc.getElementById('v12cMaxIdentitiesInput');
  if (limitInput && cfg.qa_max_identities_limit !== undefined) {
    limitInput.value = String(cfg.qa_max_identities_limit);
  }

  // Device health telemetry cards (explicit — / Unknown when unmeasured)
  const healthBox = doc.getElementById('v12cDeviceHealthContainer');
  if (healthBox) {
    clear(healthBox);
    const hwDevices = Array.isArray(hw?.devices) ? hw.devices : [];
    if (!hwDevices.length) {
      healthBox.appendChild(
        el('div', { className: 'text-sm text-muted' }, ['No physical device health telemetry recorded yet.'], doc)
      );
    } else {
      for (const d of hwDevices) {
        const h = d.health || {};
        const inv = d.identity_inventory || { enabled: 0, disabled: 0, revoked: 0 };
        const curJob = d.current_job;
        healthBox.appendChild(
          el(
            'div',
            { className: 'card-sage card-compact stack-xs' },
            [
              el('div', { className: 'row-between' }, [
                el('div', {}, [
                  el('strong', {}, [String(d.observed_model || d.label || d.device_id)], doc),
                  el('span', { className: 'mono text-xs text-muted' }, [` (${d.device_id})`], doc)
                ], doc),
                renderProvenanceBadge(h.connection_state || 'unknown', doc)
              ], doc),
              el(
                'div',
                { className: 'mono text-xs text-muted' },
                [
                  `Battery: ${formatHealthVal(h.battery_pct, '%')} · ` +
                    `Thermal: ${formatHealthVal(h.thermal_c, '°C')} · ` +
                    `Free Storage: ${formatHealthVal(h.free_storage_mb, ' MB')} · ` +
                    `Net: ${h.connectivity || '— / Unknown'}`
                ],
                doc
              ),
              el(
                'div',
                { className: 'mono text-xs text-muted' },
                [
                  `Approved Opaque IDs: ${inv.enabled} enabled / ${inv.disabled} disabled / ${inv.revoked} revoked · ` +
                    `Current Job: ${curJob ? `${curJob.job_id} (${curJob.status}, fence #${curJob.fencing_token})` : 'Idle'}`
                ],
                doc
              ),
              h.unsafe_halt_reason
                ? el('div', { className: 'mono text-xs text-danger' }, [`Unsafe Halt: ${String(h.unsafe_halt_reason)}`], doc)
                : null
            ],
            doc
          )
        );
      }
    }
  }

  // V12-C sequential jobs & identity counters table
  const v12cJobsBody = doc.getElementById('v12cJobsBody');
  if (v12cJobsBody) {
    clear(v12cJobsBody);
    const jobs = Array.isArray(hw?.jobs) ? hw.jobs : [];
    if (!jobs.length) {
      v12cJobsBody.appendChild(
        el('tr', {}, [el('td', { colSpan: 5, className: 'text-center text-muted' }, ['No V12-C hardware QA jobs recorded yet.'], doc)], doc)
      );
    } else {
      for (const j of jobs) {
        const ic = j.identity_counts || {};
        const isPaused = Boolean(j.paused_at);
        const isActive = j.status === 'queued' || j.status === 'leased' || j.status === 'running';
        const isRetryEligible = ['failed', 'dead_letter', 'inconclusive', 'canceled'].includes(j.status);
        const btnGroup = [];

        if (isActive && !isPaused) {
          btnGroup.push(
            el(
              'button',
              {
                type: 'button',
                className: 'btn-secondary btn-sm',
                dataset: { adminAction: 'v12c_job_action', jobId: String(j.job_id), v12cAction: 'pause' }
              },
              ['Pause'],
              doc
            )
          );
        }
        if (isPaused && j.status === 'queued') {
          btnGroup.push(
            el(
              'button',
              {
                type: 'button',
                className: 'btn-secondary btn-sm',
                dataset: { adminAction: 'v12c_job_action', jobId: String(j.job_id), v12cAction: 'resume' }
              },
              ['Resume'],
              doc
            )
          );
        }
        if (isActive) {
          btnGroup.push(
            el(
              'button',
              {
                type: 'button',
                className: 'btn-danger-soft',
                dataset: { adminAction: 'v12c_job_action', jobId: String(j.job_id), v12cAction: 'cancel' }
              },
              ['Cancel'],
              doc
            )
          );
        }
        if (isRetryEligible) {
          btnGroup.push(
            el(
              'button',
              {
                type: 'button',
                className: 'btn-secondary btn-sm',
                dataset: { adminAction: 'v12c_job_action', jobId: String(j.job_id), v12cAction: 'retry_eligible' }
              },
              ['Retry Eligible'],
              doc
            )
          );
        }

        const outcomeStatus = isPaused ? 'paused' : (j.aggregate_outcome || j.status || 'queued');
        v12cJobsBody.appendChild(
          el(
            'tr',
            {},
            [
              el('td', { className: 'mono text-xs' }, [
                el('div', {}, [String(j.job_id || '—')], doc),
                el('div', { className: 'text-muted' }, [`attempt ${j.attempt_no ?? 0} · fence #${j.fencing_token ?? 0}`], doc)
              ], doc),
              el('td', { className: 'mono text-xs' }, [
                el('div', {}, [String(j.app_package || '—')], doc),
                el('div', { className: 'text-muted' }, [`${j.selection_mode || 'legacy'} · limit ${j.max_identities_limit ?? 20}`], doc)
              ], doc),
              el('td', {}, [renderProvenanceBadge(outcomeStatus, doc)], doc),
              el(
                'td',
                { className: 'mono text-xs' },
                [
                  `sel:${ic.requested ?? 0} · ver:${ic.verified ?? 0} · done:${ic.completed ?? 0} · blk:${ic.blocked ?? 0} · fail:${ic.failed ?? 0}` +
                    (ic.anonymous_smoke ? ` · anon:${ic.anonymous_smoke}` : '')
                ],
                doc
              ),
              el('td', {}, [el('div', { className: 'row-inline' }, btnGroup.length ? btnGroup : [el('span', { className: 'text-xs text-muted' }, ['Terminal'], doc)], doc)], doc)
            ],
            doc
          )
        );
      }
    }
  }

  // Per-case QA outcomes table
  const casesBody = doc.getElementById('v12cCaseResultsBody');
  if (casesBody) {
    clear(casesBody);
    const cases = Array.isArray(hw?.case_results) ? hw.case_results : [];
    if (!cases.length) {
      casesBody.appendChild(
        el('tr', {}, [el('td', { colSpan: 6, className: 'text-center text-muted' }, ['No per-case QA outcomes recorded yet.'], doc)], doc)
      );
    } else {
      for (const c of cases) {
        casesBody.appendChild(
          el(
            'tr',
            {},
            [
              el('td', { className: 'mono text-xs' }, [
                el('div', {}, [String(c.job_id || '—')], doc),
                el('div', { className: 'text-muted' }, [String(c.opaque_id || '—')], doc)
              ], doc),
              el('td', { className: 'mono text-xs fw-600' }, [String(c.case_id || '—')], doc),
              el('td', { className: 'mono text-xs' }, [String(c.severity || 'medium')], doc),
              el('td', {}, [renderProvenanceBadge(c.outcome || 'unknown', doc)], doc),
              el('td', { className: 'text-xs text-muted cell-truncate' }, [
                `${c.expected_summary || '—'} → ${c.actual_summary || '—'}`
              ], doc),
              el('td', { className: 'mono text-xs' }, [formatHealthVal(c.duration_ms, ' ms')], doc)
            ],
            doc
          )
        );
      }
    }
  }

  // Evidence & artifact integrity viewer
  const artBody = doc.getElementById('v12cArtifactsBody');
  if (artBody) {
    clear(artBody);
    const arts = Array.isArray(hw?.evidence_artifacts) ? hw.evidence_artifacts : [];
    if (!arts.length) {
      artBody.appendChild(
        el('tr', {}, [el('td', { colSpan: 6, className: 'text-center text-muted' }, ['No QA evidence artifacts recorded yet.'], doc)], doc)
      );
    } else {
      for (const a of arts) {
        const shortHash = a.sha256 && a.sha256.length > 16 ? `${a.sha256.slice(0, 12)}…` : String(a.sha256 || '—');
        artBody.appendChild(
          el(
            'tr',
            {},
            [
              el('td', { className: 'mono text-xs' }, [
                el('div', {}, [String(a.id || '—')], doc),
                el('div', { className: 'text-muted' }, [String(a.run_id || '—')], doc)
              ], doc),
              el('td', { className: 'mono text-xs' }, [`${a.case_id || '—'} / ${a.opaque_id || '—'}`], doc),
              el('td', { className: 'mono text-xs' }, [String(a.kind || 'manifest')], doc),
              el('td', {}, [renderProvenanceBadge(a.artifact_status || 'present', doc)], doc),
              el('td', { className: 'mono text-xs text-muted' }, [`${shortHash} (${a.byte_size ?? 0} B)`], doc),
              el('td', {}, [
                el(
                  'span',
                  { className: a.redacted ? 'badge badge-lime' : 'badge badge-amber' },
                  [a.redacted ? '[✓] Redacted' : '[!] Unredacted'],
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
  state.v12cHardware = d.v12c_hardware || null;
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
    } else if (pending.type === 'v12c_config') {
      res = await apiFetch('/api/admin/hardware-v12c/config', {
        method: 'POST',
        headers: stepupHeaders(),
        body: { qa_max_identities_limit: pending.limit, reason },
        fetchImpl
      });
    } else if (pending.type === 'v12c_engine_toggle') {
      res = await apiFetch('/api/admin/hardware-v12c/engine-toggle', {
        method: 'POST',
        headers: stepupHeaders(),
        body: { enabled: pending.nextEnabled, drain_mode: 'cancel_active', reason },
        fetchImpl
      });
    } else if (pending.type === 'v12c_job_action') {
      res = await apiFetch(`/api/admin/hardware-v12c/jobs/${encodeURIComponent(pending.jobId)}/action`, {
        method: 'POST',
        headers: stepupHeaders(),
        body: { action: pending.v12cAction, reason },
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

  // V12-C Audited Hardware Controls (Config Limit, Engine Feature-Flag Toggle, Job Pause/Resume/Cancel/Retry)
  doc.getElementById('v12cConfigForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const rawLimit = Number(doc.getElementById('v12cMaxIdentitiesInput')?.value);
    if (!Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > 20) {
      renderAlertBanner('adminAlertBox', { tone: 'warning', message: 'QA identity limit must be an integer between 1 and 20.' }, doc);
      return;
    }
    launchSensitiveAction({
      type: 'v12c_config',
      limit: rawLimit,
      title: 'Update V12-C QA Identity Limit',
      description: `Set qa_max_identities_limit to ${rawLimit} (validated range 1..20). Recorded permanently in audit_logs.`
    });
  });

  doc.getElementById('btnV12cEngineToggle')?.addEventListener('click', (e) => {
    const nextEnabled = e.currentTarget?.getAttribute?.('data-next-enabled') === 'true';
    launchSensitiveAction({
      type: 'v12c_engine_toggle',
      nextEnabled,
      title: nextEnabled ? 'Enable V12-C Hardware QA Engine' : 'Disable V12-C Hardware QA Engine (Safe Drain)',
      description: nextEnabled
        ? 'Re-enable V12-C sequential hardware QA job creation and worker dispatch.'
        : 'Disable new dispatch and safely cancel active leases without deleting any completed QA runs, identities, artifacts, or legacy records.'
    });
  });

  doc.getElementById('v12cJobsBody')?.addEventListener('click', (e) => {
    const btn = e.target?.closest?.('[data-admin-action="v12c_job_action"]');
    if (!btn) return;
    const jobId = btn.getAttribute('data-job-id');
    const v12cAction = btn.getAttribute('data-v12c-action');
    launchSensitiveAction({
      type: 'v12c_job_action',
      jobId,
      v12cAction,
      title: `V12-C Job Action: ${v12cAction}`,
      description: `Execute audited operator action "${v12cAction}" on QA job "${jobId}".`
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
