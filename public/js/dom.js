// GOOtester V12 — Safe DOM, Sanitization, Metric Formatting & API Client Toolkit
// Strict CSP compatible: zero HTML parsing sinks, zero inline style/event attributes.

export const STRICT_CSP_POLICY =
  "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'";

const BLOCKED_ATTR_NAMES = new Set([
  'style',
  'srcdoc',
  'dynsrc',
  'lowsrc'
]);

const URL_ATTR_NAMES = new Set([
  'href',
  'src',
  'action',
  'formaction',
  'xlink:href'
]);

const BOOLEAN_ATTRS = new Set([
  'disabled',
  'checked',
  'selected',
  'required',
  'readonly',
  'open',
  'hidden',
  'multiple',
  'novalidate'
]);

/**
 * Strip ASCII control characters and surrounding whitespace before URL parsing.
 */
function normalizeRawUrl(raw) {
  if (typeof raw !== 'string') return '';
  let cleaned = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code <= 31 || code === 127) continue;
    cleaned += raw[i];
  }
  return cleaned.trim();
}

/**
 * Validate a URL for href/action/src usage.
 * Allows relative paths ("/..." excluding "//...") and fragment links ("#..."),
 * or strict HTTPS URLs optionally restricted to an exact allowedHosts list.
 */
export function safeHref(url, allowedHosts = []) {
  const cleaned = normalizeRawUrl(url);
  if (!cleaned) return null;

  if (cleaned.startsWith('#')) {
    return /^#[A-Za-z0-9_-]*$/.test(cleaned) ? cleaned : null;
  }

  if (cleaned.startsWith('/')) {
    if (cleaned.startsWith('//') || cleaned.startsWith('/\\')) return null;
    if (/[\r\n]/.test(cleaned)) return null;
    return cleaned;
  }

  let parsed;
  try {
    parsed = new URL(cleaned);
  } catch {
    return null;
  }

  const normalizedHosts = Array.isArray(allowedHosts)
    ? allowedHosts.map((h) => String(h || '').trim().toLowerCase()).filter(Boolean)
    : [];

  const proto = parsed.protocol.toLowerCase();
  const host = parsed.hostname.toLowerCase();

  const isLocalAllowed =
    proto === 'http:' &&
    (host === 'localhost' || host === '127.0.0.1') &&
    normalizedHosts.includes(host);

  if (proto !== 'https:' && !isLocalAllowed) {
    return null;
  }

  if (normalizedHosts.length > 0 && !normalizedHosts.includes(host)) {
    return null;
  }

  return parsed.toString();
}

/**
 * Validate internal relative navigation target (prevents open redirects).
 */
export function safeNextPath(rawPath, fallback = '/app') {
  if (typeof rawPath !== 'string') return fallback;
  const cleaned = normalizeRawUrl(rawPath);
  if (!cleaned.startsWith('/') || cleaned.startsWith('//') || cleaned.startsWith('/\\')) {
    return fallback;
  }
  if (/^\/(app|admin|login)(\/|\?|$)/i.test(cleaned)) {
    return cleaned;
  }
  return fallback;
}

/**
 * Remove all child nodes from a container without touching HTML serialization APIs.
 */
export function clear(node) {
  if (!node) return;
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

/**
 * Resolve element by ID or direct node reference.
 */
export function resolveNode(target, doc = globalThis.document) {
  if (!target) return null;
  if (typeof target === 'string') {
    return doc ? doc.getElementById(target) : null;
  }
  return target;
}

/**
 * Safely set plain text content on an element or element ID.
 */
export function setText(target, val, doc = globalThis.document) {
  const node = resolveNode(target, doc);
  if (!node) return null;
  node.textContent = val === null || val === undefined ? '' : String(val);
  return node;
}

/**
 * Show or hide an element using CSS class & hidden attribute (zero inline CSS).
 */
export function setHidden(target, hidden, doc = globalThis.document) {
  const node = resolveNode(target, doc);
  if (!node) return null;
  const isHidden = Boolean(hidden);
  if (node.classList) {
    node.classList.toggle('is-hidden', isHidden);
  }
  node.hidden = isHidden;
  return node;
}

function appendChildSafe(parent, child, doc) {
  if (child === null || child === undefined || child === false) return;
  if (Array.isArray(child)) {
    for (const nested of child) {
      appendChildSafe(parent, nested, doc);
    }
    return;
  }
  if (typeof child === 'object' && typeof child.nodeType === 'number') {
    parent.appendChild(child);
    return;
  }
  parent.appendChild(doc.createTextNode(String(child)));
}

/**
 * Construct a DOM element safely using createElement + createTextNode.
 * Explicitly blocks event handler attributes (on*), inline style, and unsafe URLs.
 */
export function el(tag, attrs = {}, children = [], doc = globalThis.document) {
  if (!doc || typeof doc.createElement !== 'function') {
    throw new Error('A valid Document object is required for el()');
  }
  const safeTag = String(tag || '').toLowerCase();
  if (!/^[a-z][a-z0-9-]*$/.test(safeTag) || safeTag === 'script' || safeTag === 'style' || safeTag === 'iframe' || safeTag === 'object' || safeTag === 'embed') {
    throw new Error(`Disallowed element tag: ${tag}`);
  }

  const node = doc.createElement(safeTag);
  const attrMap = attrs && typeof attrs === 'object' ? attrs : {};
  const allowedHosts = Array.isArray(attrMap.allowedHosts) ? attrMap.allowedHosts : [];

  for (const [rawKey, rawVal] of Object.entries(attrMap)) {
    if (rawVal === undefined || rawVal === null || rawKey === 'allowedHosts') continue;
    const keyLower = rawKey.toLowerCase();

    if (keyLower.startsWith('on') || BLOCKED_ATTR_NAMES.has(keyLower)) {
      continue;
    }

    if (rawKey === 'text') {
      node.textContent = String(rawVal);
      continue;
    }

    if (rawKey === 'className' || rawKey === 'class') {
      node.setAttribute('class', String(rawVal));
      continue;
    }

    if (rawKey === 'htmlFor' || rawKey === 'for') {
      node.setAttribute('for', String(rawVal));
      continue;
    }

    if (rawKey === 'dataset' && typeof rawVal === 'object') {
      for (const [dKey, dVal] of Object.entries(rawVal)) {
        if (dVal !== undefined && dVal !== null) {
          const kebab = dKey.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
          node.setAttribute(`data-${kebab}`, String(dVal));
        }
      }
      continue;
    }

    if (URL_ATTR_NAMES.has(keyLower)) {
      const validated = safeHref(String(rawVal), allowedHosts);
      if (validated) {
        node.setAttribute(keyLower, validated);
      }
      continue;
    }

    if (BOOLEAN_ATTRS.has(keyLower)) {
      if (rawVal) {
        node.setAttribute(keyLower, '');
        if (keyLower in node) node[keyLower] = true;
      } else if (keyLower in node) {
        node[keyLower] = false;
      }
      continue;
    }

    if (rawKey === 'value' && 'value' in node) {
      node.value = String(rawVal);
    }

    node.setAttribute(rawKey, String(rawVal));
  }

  if (children !== undefined && children !== null) {
    appendChildSafe(node, children, doc);
  }

  return node;
}

/**
 * Format measured QA metrics truthfully.
 * Renders '— / Not measured' whenever val is null/undefined/NaN or status !== 'measured'.
 * Preserves true zero (e.g. 0 crashes) ONLY when status === 'measured'.
 */
export function formatMetric(val, status, unit = '', sampleCount = null) {
  if (val === null || val === undefined || val === '') {
    return '— / Not measured';
  }
  if (status !== 'measured') {
    return '— / Not measured';
  }
  const num = Number(val);
  if (!Number.isFinite(num)) {
    return '— / Not measured';
  }
  const formatted = Number.isInteger(num) ? String(num) : String(Number(num.toFixed(2)));
  const unitSuffix = unit ? (unit.startsWith('%') ? unit : ` ${unit}`) : '';
  const sampleSuffix =
    sampleCount !== null && sampleCount !== undefined && Number.isFinite(Number(sampleCount))
      ? ` (n=${Number(sampleCount)})`
      : '';
  return `${formatted}${unitSuffix}${sampleSuffix}`;
}

/**
 * Format integer cents to currency string without floating-point guesswork.
 */
export function formatCurrencyCents(cents, currency = 'USD') {
  if (cents === null || cents === undefined || cents === '') return '— / Not measured';
  const num = Number(cents);
  if (!Number.isFinite(num)) return '— / Not measured';
  const cur = String(currency || 'USD').toUpperCase();
  const dollars = (num / 100).toFixed(2);
  if (cur === 'USD') {
    return `$${dollars.endsWith('.00') ? dollars.slice(0, -3) : dollars}`;
  }
  return `${dollars} ${cur}`;
}

/**
 * Safely format an ISO/SQLite UTC timestamp for display.
 */
export function formatDateUtc(val) {
  if (!val) return '—';
  const str = String(val).trim();
  if (!str) return '—';
  return str.replace('T', ' ').replace(/\.\d+Z$/, ' UTC').replace(/Z$/, ' UTC');
}

const PROVENANCE_BADGE_MAP = {
  legacy_unverified: { label: '[!] Legacy · Unverified', cls: 'badge badge-legacy' },
  legacy: { label: '[!] Legacy · Unverified', cls: 'badge badge-legacy' },
  verified: { label: '[✓] Verified Evidence', cls: 'badge badge-lime' },
  failed: { label: '[✕] Failed Run', cls: 'badge badge-danger' },
  rejected: { label: '[✕] Rejected Evidence', cls: 'badge badge-danger' },
  inconclusive: { label: '[?] Inconclusive', cls: 'badge badge-amber' },
  pending: { label: '[…] Pending', cls: 'badge badge-muted' },
  queued: { label: '[…] Pending', cls: 'badge badge-muted' },
  leased: { label: '[●] Leased', cls: 'badge badge-info' },
  running: { label: '[●] Running', cls: 'badge badge-info' },
  evidence_validation: { label: '[●] Validating', cls: 'badge badge-info' },
  passed: { label: '[✓] Passed', cls: 'badge badge-lime' },
  succeeded: { label: '[✓] Succeeded', cls: 'badge badge-lime' },
  not_measured: { label: '[—] Not measured', cls: 'badge badge-muted' },
  unknown: { label: '[?] Unknown', cls: 'badge badge-muted' },
  dead_letter: { label: '[!] Dead Letter', cls: 'badge badge-danger' },
  canceled: { label: '[—] Canceled', cls: 'badge badge-muted' },
  paid: { label: '[✓] Paid', cls: 'badge badge-lime' },
  dodo_paid: { label: '[✓] Dodo Paid', cls: 'badge badge-lime' },
  admin_waiver: { label: '[★] Admin Waiver', cls: 'badge badge-forest' },
  waived_admin: { label: '[★] Admin Waiver', cls: 'badge badge-forest' },
  awaiting_payment: { label: '[…] Awaiting Payment', cls: 'badge badge-amber' },
  checkout_pending: { label: '[…] Checkout Pending', cls: 'badge badge-amber' },
  created: { label: '[…] Created', cls: 'badge badge-muted' },
  unpaid: { label: '[…] Unpaid', cls: 'badge badge-amber' },
  refunded: { label: '[↩] Refunded', cls: 'badge badge-danger' },
  partially_refunded: { label: '[↩] Partially Refunded', cls: 'badge badge-amber' },
  disputed: { label: '[!] Disputed', cls: 'badge badge-danger' },
  review_required: { label: '[!] Review Required', cls: 'badge badge-danger' },
  revoked: { label: '[✕] Revoked', cls: 'badge badge-danger' },
  active: { label: '[✓] Active', cls: 'badge badge-lime' },
  offline: { label: '[—] Offline', cls: 'badge badge-muted' },
  maintenance: { label: '[…] Maintenance', cls: 'badge badge-amber' },
  assigned: { label: '[…] Assigned', cls: 'badge badge-muted' },
  opted_in_reported: { label: '[?] Opt-In Reported', cls: 'badge badge-amber' },
  opted_in_verified: { label: '[✓] Opt-In Verified', cls: 'badge badge-lime' },
  opted_out_reported: { label: '[✕] Opted Out (Continuity Broken)', cls: 'badge badge-danger' },
  withdrawn: { label: '[—] Withdrawn', cls: 'badge badge-muted' },
  dropped: { label: '[✕] Dropped', cls: 'badge badge-danger' },
  human_attested: { label: '[✓] Human Attested', cls: 'badge badge-info' },
  play_console_export: { label: '[✓] Play Console Export', cls: 'badge badge-lime' },
  awaiting_device_capacity: { label: '[…] Awaiting Device Capacity', cls: 'badge badge-amber' },
  blocked_capacity: { label: '[!] Capacity Blocked', cls: 'badge badge-danger' },
  blocked_shortfall: { label: '[!] Capacity Shortfall (Paid Preserved)', cls: 'badge badge-danger' },
  recruiting: { label: '[…] Recruiting Human Testers', cls: 'badge badge-info' },
  ongoing: { label: '[●] Service Ongoing', cls: 'badge badge-lime' },
  service_window_ended: { label: '[i] Service Window Ended', cls: 'badge badge-amber' },
  not_reported: { label: '[?] Not Reported (Check Play Console)', cls: 'badge badge-muted' },
  reported_submitted: { label: '[i] Reported Submitted', cls: 'badge badge-info' },
  reported_approved: { label: '[✓] Reported Approved', cls: 'badge badge-lime' },
  reported_rejected: { label: '[!] Reported Rejected', cls: 'badge badge-danger' },
  refund_pending: { label: '[…] Refund Pending Provider', cls: 'badge badge-amber' },
  complete: { label: '[✓] Complete', cls: 'badge badge-lime' },
  partial: { label: '[!] Partial', cls: 'badge badge-amber' },
  blocked: { label: '[!] Blocked', cls: 'badge badge-danger' },
  cancelled: { label: '[—] Cancelled', cls: 'badge badge-muted' },
  paused: { label: '[‖] Paused', cls: 'badge badge-amber' },
  ready: { label: '[✓] Ready', cls: 'badge badge-lime' },
  unauthorized: { label: '[✕] Unauthorized', cls: 'badge badge-danger' },
  disconnected: { label: '[—] Disconnected', cls: 'badge badge-muted' },
  assertion_failed: { label: '[✕] Assertion Failed', cls: 'badge badge-danger' },
  app_crash: { label: '[✕] App Crash', cls: 'badge badge-danger' },
  anr: { label: '[✕] ANR', cls: 'badge badge-danger' },
  infra_failure: { label: '[!] Infra Failure', cls: 'badge badge-amber' },
  timeout: { label: '[!] Timeout', cls: 'badge badge-amber' },
  present: { label: '[✓] Present', cls: 'badge badge-lime' },
  missing: { label: '[!] Missing', cls: 'badge badge-danger' },
  hash_mismatch: { label: '[✕] Hash Mismatch', cls: 'badge badge-danger' },
  redacted_excluded: { label: '[i] Redacted Excluded', cls: 'badge badge-info' }
};

/**
 * Render a non-color-only provenance or lifecycle badge using safe DOM nodes.
 */
export function renderProvenanceBadge(status, doc = globalThis.document) {
  const key = String(status || 'unknown').trim().toLowerCase();
  const spec = PROVENANCE_BADGE_MAP[key];
  if (spec) {
    return el('span', { className: spec.cls, dataset: { status: key } }, [spec.label], doc);
  }
  const safeLabel = key ? `[•] ${key.replace(/_/g, ' ')}` : '[?] Unknown';
  return el('span', { className: 'badge badge-muted', dataset: { status: key || 'unknown' } }, [safeLabel], doc);
}

/**
 * Derive 1-2 safe ASCII initials locally without sending user PII to any third-party avatar host.
 */
export function getInitials(nameOrEmail) {
  const str = String(nameOrEmail || '').trim();
  if (!str) return '?';
  const base = str.includes('@') ? str.split('@')[0] : str;
  const parts = base
    .replace(/[^A-Za-z0-9\s._-]/g, ' ')
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return base.replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || '?';
}

/**
 * Render a local DOM initials badge (zero external avatar requests).
 */
export function renderInitialsBadge(nameOrEmail, doc = globalThis.document) {
  return el(
    'span',
    {
      className: 'avatar-initials',
      'aria-hidden': 'true',
      title: String(nameOrEmail || 'Account')
    },
    [getInitials(nameOrEmail)],
    doc
  );
}

/**
 * Normalize V12 standard error envelope { ok:false, error:{ code, message, request_id } }
 * and legacy string error fallback { ok:false, error: "message" }.
 */
export function parseApiError(data, fallbackMessage = 'Unable to complete request.', headerRequestId = '') {
  if (!data || typeof data !== 'object') {
    return {
      code: 'REQUEST_FAILED',
      message: fallbackMessage,
      request_id: headerRequestId || ''
    };
  }
  if (data.error && typeof data.error === 'object') {
    return {
      code: String(data.error.code || 'REQUEST_FAILED'),
      message: String(data.error.message || fallbackMessage),
      request_id: String(data.error.request_id || data.request_id || headerRequestId || '')
    };
  }
  if (typeof data.error === 'string' && data.error.trim()) {
    return {
      code: String(data.code || 'REQUEST_FAILED'),
      message: data.error.trim(),
      request_id: String(data.request_id || headerRequestId || '')
    };
  }
  if (typeof data.message === 'string' && data.message.trim()) {
    return {
      code: String(data.code || 'REQUEST_FAILED'),
      message: data.message.trim(),
      request_id: String(data.request_id || headerRequestId || '')
    };
  }
  return {
    code: 'REQUEST_FAILED',
    message: fallbackMessage,
    request_id: String(data.request_id || headerRequestId || '')
  };
}

/**
 * Render an accessible alert or status banner with optional code and request_id.
 */
export function renderAlertBanner(containerOrId, opts = {}, doc = globalThis.document) {
  const container = resolveNode(containerOrId, doc);
  if (!container) return null;
  clear(container);

  if (!opts || !opts.message) {
    setHidden(container, true, doc);
    return null;
  }

  const tone = opts.tone || 'error';
  const isError = tone === 'error' || tone === 'warning';
  const banner = el(
    'div',
    {
      className: `alert-banner alert-${tone}`,
      role: isError ? 'alert' : 'status',
      'aria-live': isError ? 'assertive' : 'polite'
    },
    [
      opts.title ? el('strong', {}, [String(opts.title)], doc) : null,
      el('div', {}, [String(opts.message)], doc),
      opts.code || opts.request_id
        ? el(
            'div',
            { className: 'alert-meta' },
            [
              [
                opts.code ? `Code: ${opts.code}` : '',
                opts.request_id ? `Request ID: ${opts.request_id}` : ''
              ]
                .filter(Boolean)
                .join(' · ')
            ],
            doc
          )
        : null
    ],
    doc
  );

  container.appendChild(banner);
  setHidden(container, false, doc);
  return banner;
}

/**
 * Clear and hide an alert banner container.
 */
export function clearAlertBanner(containerOrId, doc = globalThis.document) {
  const container = resolveNode(containerOrId, doc);
  if (!container) return;
  clear(container);
  setHidden(container, true, doc);
}

/**
 * Fetch wrapper enforcing same-origin cookies, JSON content-type, and V12 error envelope handling.
 */
export async function apiFetch(url, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const method = (options.method || 'GET').toUpperCase();
  const headers = Object.assign({}, options.headers || {});
  let body = options.body;

  if (body !== undefined && body !== null && typeof body === 'object' && !(body instanceof FormData)) {
    headers['Content-Type'] = headers['Content-Type'] || 'application/json';
    body = JSON.stringify(body);
  }

  try {
    const res = await fetchImpl(url, {
      method,
      headers,
      body: method === 'GET' || method === 'HEAD' ? undefined : body,
      credentials: 'same-origin'
    });

    const headerRequestId = res.headers?.get?.('x-request-id') || '';
    const text = await res.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }

    if (!res.ok || (data && data.ok === false)) {
      const parsedErr = parseApiError(
        data,
        `Request failed with status ${res.status}`,
        headerRequestId
      );
      return {
        ok: false,
        status: res.status,
        data,
        error: parsedErr
      };
    }

    return {
      ok: true,
      status: res.status,
      data: data || { ok: true },
      error: null
    };
  } catch {
    return {
      ok: false,
      status: 0,
      data: null,
      error: {
        code: 'NETWORK_ERROR',
        message: 'Network error. Check your connection and try again.',
        request_id: ''
      }
    };
  }
}

let activeToastTimer = null;

/**
 * Accessible toast message using textContent only.
 */
export function showToast(msg, doc = globalThis.document) {
  const node = resolveNode('editorialToast', doc);
  if (!node) return;
  node.textContent = String(msg || '');
  node.classList.add('show');
  if (typeof clearTimeout === 'function' && activeToastTimer) {
    clearTimeout(activeToastTimer);
  }
  if (typeof setTimeout === 'function') {
    activeToastTimer = setTimeout(() => {
      node.classList.remove('show');
    }, 3400);
  }
}

/**
 * Copy text to clipboard with safe status feedback.
 */
export async function copyToClipboard(text, successLabel = 'Copied to clipboard', doc = globalThis.document) {
  try {
    if (globalThis.navigator?.clipboard?.writeText) {
      await globalThis.navigator.clipboard.writeText(String(text || ''));
      showToast(successLabel, doc);
      return true;
    }
    showToast('Clipboard API unavailable in this browser context.', doc);
    return false;
  } catch {
    showToast('Unable to copy to clipboard.', doc);
    return false;
  }
}
