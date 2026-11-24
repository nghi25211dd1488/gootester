import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  STRICT_CSP_POLICY,
  clear,
  el,
  formatCurrencyCents,
  formatMetric,
  getInitials,
  parseApiError,
  renderAlertBanner,
  renderInitialsBadge,
  renderProvenanceBadge,
  safeHref,
  safeNextPath
} from '../public/js/dom.js';
import {
  renderAuthenticatedHeader,
  renderPublicSummary,
  setTimelineStage
} from '../public/js/index.js';
import {
  buildOAuthStartHref,
  createLoginState,
  handleEmailAuthSubmit,
  handleResetRequestSubmit,
  initLoginPage
} from '../public/js/login.js';
import {
  clearEphemeralRawKey,
  createAppState,
  renderDashboard,
  renderPreflightResult,
  verifyCheckoutOrder
} from '../public/js/app.js';
import {
  createAdminState,
  initAdminPortal,
  renderAdminOverview
} from '../public/js/admin.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(REPO_ROOT, 'public');

// ---------------------------------------------------------------------------
// Minimal Safe In-Memory DOM Harness (No HTML parser; tracks exact DOM nodes)
// ---------------------------------------------------------------------------
class FakeClassList {
  constructor(owner) {
    this.owner = owner;
    this.set = new Set();
  }
  syncFromAttr(val) {
    this.set = new Set(String(val || '').split(/\s+/).filter(Boolean));
  }
  syncToAttr() {
    this.owner.attributes.set('class', [...this.set].join(' '));
  }
  add(...tokens) {
    for (const t of tokens) if (t) this.set.add(t);
    this.syncToAttr();
  }
  remove(...tokens) {
    for (const t of tokens) this.set.delete(t);
    this.syncToAttr();
  }
  contains(token) {
    return this.set.has(token);
  }
  toggle(token, force) {
    if (force === undefined) {
      if (this.set.has(token)) this.set.delete(token);
      else this.set.add(token);
    } else if (force) {
      this.set.add(token);
    } else {
      this.set.delete(token);
    }
    this.syncToAttr();
    return this.set.has(token);
  }
}

class FakeTextNode {
  constructor(text) {
    this.nodeType = 3;
    this.textContent = String(text);
    this.parentNode = null;
  }
}

class FakeElement {
  constructor(tagName) {
    this.nodeType = 1;
    this.tagName = String(tagName).toUpperCase();
    this.attributes = new Map();
    this.children = [];
    this.parentNode = null;
    this.classList = new FakeClassList(this);
    this.listeners = new Map();
    this.value = '';
    this.checked = false;
    this.disabled = false;
    this.hidden = false;
  }
  get firstChild() {
    return this.children[0] || null;
  }
  get className() {
    return this.attributes.get('class') || '';
  }
  set className(val) {
    this.attributes.set('class', String(val || ''));
    this.classList.syncFromAttr(val);
  }
  get id() {
    return this.attributes.get('id') || '';
  }
  set id(val) {
    this.attributes.set('id', String(val || ''));
  }
  get textContent() {
    return this.children.map((c) => c.textContent).join('');
  }
  set textContent(val) {
    this.children = [];
    if (val !== null && val !== undefined && String(val) !== '') {
      const tn = new FakeTextNode(String(val));
      tn.parentNode = this;
      this.children.push(tn);
    }
  }
  setAttribute(name, val) {
    const key = String(name);
    this.attributes.set(key, String(val));
    if (key === 'class') this.classList.syncFromAttr(val);
    if (key === 'value') this.value = String(val);
    if (key === 'disabled') this.disabled = true;
    if (key === 'hidden') this.hidden = true;
  }
  removeAttribute(name) {
    const key = String(name);
    this.attributes.delete(key);
    if (key === 'disabled') this.disabled = false;
    if (key === 'hidden') this.hidden = false;
  }
  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }
  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  removeChild(child) {
    const idx = this.children.indexOf(child);
    if (idx >= 0) {
      this.children.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  dispatch(type, event = {}) {
    const fns = this.listeners.get(type) || [];
    const ev = Object.assign({ target: this, currentTarget: this, preventDefault() {} }, event);
    for (const fn of fns) fn(ev);
  }
  closest(selector) {
    let cur = this;
    const attrMatch = /^\[([a-z0-9-]+)(?:="([^"]*)")?\]$/i.exec(selector);
    while (cur) {
      if (attrMatch) {
        const [, attr, expected] = attrMatch;
        const actual = cur.getAttribute(attr);
        if (actual !== null && (expected === undefined || actual === expected)) return cur;
      } else if (selector.startsWith('.') && cur.classList.contains(selector.slice(1))) {
        return cur;
      }
      cur = cur.parentNode;
    }
    return null;
  }
}

class FakeDocument {
  constructor() {
    this.byId = new Map();
    this.allElements = [];
    this.listeners = new Map();
  }
  createElement(tag) {
    return new FakeElement(tag);
  }
  createTextNode(text) {
    return new FakeTextNode(text);
  }
  register(id, tag = 'div', attrs = {}) {
    const node = new FakeElement(tag);
    node.setAttribute('id', id);
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, v);
    }
    this.byId.set(id, node);
    this.allElements.push(node);
    return node;
  }
  getElementById(id) {
    return this.byId.get(id) || null;
  }
  querySelectorAll(selector) {
    if (selector.startsWith('.')) {
      const cls = selector.slice(1);
      return this.allElements.filter((n) => n.classList.contains(cls));
    }
    return [];
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
}

function collectTreeStats(node, stats = { tags: [], attrs: [], texts: [] }) {
  if (!node) return stats;
  if (node.nodeType === 3) {
    stats.texts.push(node.textContent);
    return stats;
  }
  stats.tags.push(node.tagName);
  for (const [k, v] of node.attributes.entries()) {
    stats.attrs.push([k, v]);
  }
  for (const child of node.children || []) {
    collectTreeStats(child, stats);
  }
  return stats;
}

function listFilesRecursive(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

function parseCspHeader(csp) {
  const map = new Map();
  for (const part of csp.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const tokens = trimmed.split(/\s+/);
    map.set(tokens[0].toLowerCase(), tokens.slice(1));
  }
  return map;
}

// ---------------------------------------------------------------------------
// X01 & X02: Static Sink Scan across public/*.html and public/js/*.js
// ---------------------------------------------------------------------------
test('X01/X02: Zero dangerous DOM sinks, inline scripts, inline styles, inline events, or third-party avatar leaks across public/', () => {
  const files = listFilesRecursive(PUBLIC_DIR).filter((f) => f.endsWith('.html') || f.endsWith('.js'));
  assert.ok(files.length >= 9, `Expected >= 9 HTML/JS files in public/, got ${files.length}`);

  const forbiddenPatterns = [
    { name: 'innerHTML', re: /\binnerHTML\b/ },
    { name: 'outerHTML', re: /\bouterHTML\b/ },
    { name: 'insertAdjacentHTML', re: /\binsertAdjacentHTML\b/ },
    { name: 'document.write', re: /\bdocument\.write\b/ },
    { name: 'eval()', re: /\beval\s*\(/ },
    { name: 'new Function', re: /\bnew\s+Function\b/ },
    { name: 'setAttribute("style", ...)', re: /setAttribute\s*\(\s*['"]style['"]/i },
    { name: 'setAttribute("on...", ...)', re: /setAttribute\s*\(\s*['"]on[a-z]+['"]/i },
    { name: 'third-party avatar URL', re: /(dicebear\.com|gravatar\.com|ui-avatars\.com)/i },
    { name: 'localStorage/sessionStorage', re: /\b(localStorage|sessionStorage)\b/ }
  ];

  for (const file of files) {
    const rel = path.relative(REPO_ROOT, file);
    const content = fs.readFileSync(file, 'utf8');

    for (const { name, re } of forbiddenPatterns) {
      assert.equal(re.test(content), false, `${rel} must not contain ${name}`);
    }

    if (file.endsWith('.html')) {
      // Zero inline <style> blocks
      assert.equal(/<style[\s>]/i.test(content), false, `${rel} must not contain inline <style>`);
      // Zero inline style="..." attributes
      assert.equal(/\sstyle\s*=/i.test(content), false, `${rel} must not contain inline style= attribute`);
      // Zero inline on*= event attributes
      assert.equal(/\son[a-z]+\s*=/i.test(content), false, `${rel} must not contain inline on*= handler`);
      // Every <script> tag must be external same-origin /js/*.js with empty body
      const scriptMatches = [...content.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
      assert.ok(scriptMatches.length >= 1, `${rel} should load external module script`);
      for (const [, attrs, body] of scriptMatches) {
        assert.match(attrs, /type="module"/i, `${rel} script must be ES module`);
        assert.match(attrs, /src="\/js\/[a-z0-9_-]+\.js"/i, `${rel} script src must be self /js/*.js`);
        assert.equal(body.trim(), '', `${rel} script tag must have empty inline body`);
      }
    }
  }
});

// ---------------------------------------------------------------------------
// X03: Strict CSP Policy Verification
// ---------------------------------------------------------------------------
test('X03: Strict CSP forbids unsafe-inline/unsafe-eval and covers all public HTML assets', () => {
  const directives = parseCspHeader(STRICT_CSP_POLICY);
  for (const required of [
    'default-src',
    'script-src',
    'style-src',
    'font-src',
    'img-src',
    'connect-src',
    'object-src',
    'base-uri',
    'frame-ancestors',
    'form-action'
  ]) {
    assert.ok(directives.has(required), `CSP missing directive: ${required}`);
  }

  for (const dir of ['default-src', 'script-src', 'style-src']) {
    const vals = directives.get(dir);
    assert.equal(vals.includes("'unsafe-inline'"), false, `${dir} must not allow unsafe-inline`);
    assert.equal(vals.includes("'unsafe-eval'"), false, `${dir} must not allow unsafe-eval`);
    assert.equal(vals.includes('*'), false, `${dir} must not allow wildcard`);
  }

  assert.deepEqual(directives.get('script-src'), ["'self'"]);
  assert.deepEqual(directives.get('object-src'), ["'none'"]);
  assert.deepEqual(directives.get('frame-ancestors'), ["'none'"]);
  assert.deepEqual(directives.get('base-uri'), ["'self'"]);
  assert.deepEqual(directives.get('form-action'), ["'self'"]);

  // Verify every stylesheet & image reference in HTML matches CSP sources
  const htmlFiles = ['index.html', 'login.html', 'app.html', 'admin.html'];
  for (const name of htmlFiles) {
    const html = fs.readFileSync(path.join(PUBLIC_DIR, name), 'utf8');
    const links = [...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/gi)];
    assert.ok(links.length >= 1, `${name} must link stylesheet`);
    for (const [, href] of links) {
      const allowed = href.startsWith('/') || href.startsWith('https://fonts.googleapis.com/');
      assert.ok(allowed, `${name} stylesheet ${href} violates style-src CSP`);
    }
    const imgs = [...html.matchAll(/<img\b[^>]*src="([^"]+)"/gi)];
    for (const [, src] of imgs) {
      assert.ok(src.startsWith('/') || src.startsWith('data:'), `${name} img ${src} violates img-src CSP`);
    }
  }
});

// ---------------------------------------------------------------------------
// X01 & X02: Behavioral XSS Neutralization in dom.js, index.js, app.js, admin.js
// ---------------------------------------------------------------------------
test('X02: dom.js safeHref, safeNextPath, and el() neutralize malicious URLs, tags, and event attrs', () => {
  // Dangerous URLs rejected
  assert.equal(safeHref('javascript:alert(1)'), null);
  assert.equal(safeHref('  JaVaScRiPt:alert(1)'), null);
  assert.equal(safeHref('\t\njavascript:alert(1)'), null);
  assert.equal(safeHref('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(safeHref('vbscript:msgbox(1)'), null);
  assert.equal(safeHref('//evil.example.test/steal'), null);
  assert.equal(safeHref('https://evil.example.test/pay', ['checkout.dodopayments.com']), null);
  assert.equal(safeHref('http://checkout.dodopayments.com/pay', ['checkout.dodopayments.com']), null);

  // Legitimate URLs allowed
  assert.equal(safeHref('/app?plan=basic'), '/app?plan=basic');
  assert.equal(safeHref('#pricing'), '#pricing');
  assert.equal(
    safeHref('https://checkout.dodopayments.com/session/abc', ['checkout.dodopayments.com']),
    'https://checkout.dodopayments.com/session/abc'
  );

  // Open-redirect guard
  assert.equal(safeNextPath('//evil.example.test'), '/app');
  assert.equal(safeNextPath('https://evil.example.test/admin'), '/app');
  assert.equal(safeNextPath('/admin'), '/admin');
  assert.equal(safeNextPath('/app?plan=standard'), '/app?plan=standard');

  // el() blocks dangerous tags, inline on* handlers, style, and javascript: href
  const doc = new FakeDocument();
  assert.throws(() => el('script', {}, ['alert(1)'], doc));
  assert.throws(() => el('style', {}, ['body{}'], doc));
  assert.throws(() => el('iframe', {}, [], doc));

  const payload = '<img src=x onerror=alert(1)>';
  const link = el(
    'a',
    {
      href: 'javascript:alert(1)',
      onclick: 'alert(1)',
      onerror: 'alert(1)',
      style: 'color:red',
      className: 'safe-link'
    },
    [payload],
    doc
  );

  assert.equal(link.getAttribute('href'), null);
  assert.equal(link.getAttribute('onclick'), null);
  assert.equal(link.getAttribute('onerror'), null);
  assert.equal(link.getAttribute('style'), null);
  assert.equal(link.children.length, 1);
  assert.equal(link.children[0].nodeType, 3);
  assert.equal(link.children[0].textContent, payload);

  // Local initials badge never makes external URLs
  const av = renderInitialsBadge('<script>alert(1)</script>@example.test', doc);
  assert.equal(av.tagName, 'SPAN');
  assert.equal(av.getAttribute('src'), null);
  assert.equal(getInitials('dev1@example.test'), 'DE');
});

test('X01: Admin & Landing & Console render malicious XSS payloads strictly as inert text nodes', () => {
  const xssPayloads = [
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '" onload="alert(1)',
    'javascript:alert(1)'
  ];

  // 1. Admin portal XSS test
  const adminDoc = new FakeDocument();
  for (const id of [
    'adminIdentityWrap', 'adminStepupBadgeSlot', 'mRevenue', 'mPaidOrders', 'mActiveCamps',
    'mUsers', 'mNodes', 'mAlerts', 'adminCampsBody', 'devicesListContainer', 'adminJobsBody',
    'secretVaultList', 'setDodoMode', 'setGoogleGroup', 'setProdBasic', 'setProdStandard',
    'setProdPremium', 'setWebhookUrl', 'discPaidTotal', 'discReviewCount', 'discUnmatchedCount',
    'discRefundDispute', 'discrepancyAnomaliesList', 'adminOrdersBody', 'adminUsersBody',
    'adminAuditBody', 'auditPageInfo', 'btnAuditPrev', 'btnAuditNext', 'adminQuarantineBody',
    'adminAlertBox'
  ]) {
    adminDoc.register(id);
  }

  const adminState = createAdminState();
  adminState.adminUser = { id: 'adm_1', email: 'admin1@example.test', name: 'Admin One', role: 'admin' };
  adminState.stepupVerified = false;
  adminState.campaigns = [
    {
      id: 'cmp_xss',
      app_name: xssPayloads[1],
      app_package: 'com.example.xss',
      owner_email: 'dev1@example.test',
      plan_tier: 'standard',
      amount_cents: 2400,
      payment_status: 'unpaid',
      avg_ram_mb: null,
      ram_status: 'not_measured',
      avg_jank_pct: null,
      jank_status: 'not_measured'
    }
  ];
  adminState.users = [
    {
      id: 'usr_xss',
      email: 'dev1@example.test',
      name: xssPayloads[0],
      auth_provider: 'email',
      email_verified: 1,
      role: 'customer',
      last_login_at: '2026-11-24T10:00:00Z'
    }
  ];
  adminState.auditLogs = [
    {
      id: 'aud_1',
      created_at: '2026-11-24T10:01:00Z',
      actor_type: 'user',
      event_type: 'LOGIN_FAILED',
      target_id: xssPayloads[2],
      outcome: 'denied',
      request_id: 'req_xss_1',
      metadata_json: JSON.stringify({ note: xssPayloads[1] })
    }
  ];
  adminState.legacyQuarantine = [
    {
      id: 1,
      source_table: 'campaigns',
      source_pk: 'cmp_old',
      anomaly_code: 'ORPHAN_ROW',
      snapshot_redacted_json: xssPayloads[0],
      quarantined_at: '2026-11-24T09:00:00Z'
    }
  ];

  renderAdminOverview(adminState, adminDoc);
  renderAlertBanner('adminAlertBox', { tone: 'error', message: xssPayloads[0], request_id: 'req_alert_1' }, adminDoc);

  for (const containerId of ['adminCampsBody', 'adminUsersBody', 'adminAuditBody', 'adminQuarantineBody', 'adminAlertBox']) {
    const stats = collectTreeStats(adminDoc.getElementById(containerId));
    assert.equal(stats.tags.includes('SCRIPT'), false, `${containerId} must not contain SCRIPT element`);
    assert.equal(stats.tags.includes('IMG'), false, `${containerId} must not contain IMG element`);
    assert.equal(stats.tags.includes('IFRAME'), false, `${containerId} must not contain IFRAME element`);
    for (const [attrName] of stats.attrs) {
      assert.equal(attrName.toLowerCase().startsWith('on'), false, `${containerId} leaked event attr ${attrName}`);
      assert.notEqual(attrName.toLowerCase(), 'style', `${containerId} leaked style attr`);
    }
  }
  assert.ok(adminDoc.getElementById('adminCampsBody').textContent.includes(xssPayloads[1]));
  assert.ok(adminDoc.getElementById('adminUsersBody').textContent.includes(xssPayloads[0]));
  assert.ok(adminDoc.getElementById('adminAuditBody').textContent.includes(xssPayloads[2]));
  assert.ok(adminDoc.getElementById('adminCampsBody').textContent.includes('— / Not measured'));
  assert.equal(adminDoc.getElementById('adminCampsBody').textContent.includes('+1 Day'), false);
  assert.ok(adminDoc.getElementById('adminCampsBody').textContent.includes('Grant Admin Waiver'));

  // 2. Landing header authenticated user XSS test
  const idxDoc = new FakeDocument();
  idxDoc.register('headerAuthArea', 'div');
  idxDoc.register('heroMainCta', 'a');
  renderAuthenticatedHeader({ name: xssPayloads[1], email: 'dev1@example.test' }, idxDoc);
  const hdrStats = collectTreeStats(idxDoc.getElementById('headerAuthArea'));
  assert.equal(hdrStats.tags.includes('IMG'), false);
  assert.equal(hdrStats.tags.includes('SCRIPT'), false);
  assert.ok(idxDoc.getElementById('headerAuthArea').textContent.includes(xssPayloads[1]));
});

// ---------------------------------------------------------------------------
// U01: Login, Verification Pending, OAuth Link Collision, Step-Up, Error Envelopes
// ---------------------------------------------------------------------------
test('U01: Login handles verification pending, V12 error envelope + request_id, OAuth link collision, and Admin Step-Up', async () => {
  const buildLoginDoc = () => {
    const d = new FakeDocument();
    const ids = [
      'planPillWrap', 'selectedPlanBadge', 'authAlertBox', 'googleOAuthLink', 'githubOAuthLink',
      'panelAuthMain', 'panelVerifyEmail', 'panelPasswordReset', 'panelOAuthLink', 'panelAdminStepup',
      'tabSignIn', 'tabSignUp', 'nameFieldWrap', 'authHeading', 'btnSubmitEmail', 'inpName',
      'inpEmail', 'inpPassword', 'inpVerifyToken', 'inpResendEmail', 'btnConfirmVerify',
      'btnResendVerify', 'inpResetEmail', 'inpResetToken', 'inpResetNewPassword', 'btnRequestReset',
      'btnConfirmReset', 'inpLinkToken', 'inpLinkEmail', 'inpLinkPassword', 'btnConfirmLink',
      'inpStepupPassword', 'inpStepupCode', 'btnConfirmStepup', 'emailAuthForm'
    ];
    for (const id of ids) d.register(id);
    return d;
  };

  // 1. Register -> pending email verification
  const doc1 = buildLoginDoc();
  const st1 = initLoginPage(doc1, '?mode=register&plan=standard');
  assert.equal(doc1.getElementById('planPillWrap').classList.contains('is-hidden'), false);
  doc1.getElementById('inpEmail').value = 'dev1@example.test';
  doc1.getElementById('inpPassword').value = 'StrongPass!123';
  doc1.getElementById('inpName').value = 'Demo Dev';

  const mockRegisterFetch = async () => ({
    ok: true,
    status: 201,
    headers: { get: () => 'req_reg_01' },
    text: async () => JSON.stringify({ ok: true, verification_required: true, message: 'Check your email for verification token.' })
  });
  const regRes = await handleEmailAuthSubmit(st1, doc1, mockRegisterFetch);
  assert.equal(regRes.outcome, 'verification_pending');
  assert.equal(doc1.getElementById('panelVerifyEmail').classList.contains('is-hidden'), false);
  assert.equal(doc1.getElementById('inpResendEmail').value, 'dev1@example.test');

  // 2. Login rejected with EMAIL_VERIFICATION_REQUIRED -> shows role="alert" + request_id & opens verify panel
  const doc2 = buildLoginDoc();
  const st2 = initLoginPage(doc2, '');
  doc2.getElementById('inpEmail').value = 'dev1@example.test';
  doc2.getElementById('inpPassword').value = 'StrongPass!123';

  const mockUnverifiedFetch = async () => ({
    ok: false,
    status: 403,
    headers: { get: () => 'req_unv_02' },
    text: async () =>
      JSON.stringify({
        ok: false,
        error: {
          code: 'EMAIL_VERIFICATION_REQUIRED',
          message: 'Verify your email before signing in.',
          request_id: 'req_unv_02'
        }
      })
  });
  const unvRes = await handleEmailAuthSubmit(st2, doc2, mockUnverifiedFetch);
  assert.equal(unvRes.outcome, 'verification_required');
  assert.equal(doc2.getElementById('panelVerifyEmail').classList.contains('is-hidden'), false);
  const alertNode = doc2.getElementById('authAlertBox').firstChild;
  assert.equal(alertNode.getAttribute('role'), 'alert');
  assert.ok(alertNode.textContent.includes('req_unv_02'));

  // 3. OAuth collision -> opens safe linking prompt
  const doc3 = buildLoginDoc();
  initLoginPage(doc3, '?error=LINK_CONFIRMATION_REQUIRED&link_token=lnk_abc');
  assert.equal(doc3.getElementById('panelOAuthLink').classList.contains('is-hidden'), false);
  assert.equal(doc3.getElementById('inpLinkToken').value, 'lnk_abc');

  // 4. Admin step-up redirect -> opens step-up panel
  const doc4 = buildLoginDoc();
  initLoginPage(doc4, '?stepup=1&next=/admin');
  assert.equal(doc4.getElementById('panelAdminStepup').classList.contains('is-hidden'), false);

  // 5. OAuth link builder prevents open redirect
  assert.equal(buildOAuthStartHref('google', 'basic', '//evil.test'), '/api/auth/google/start?plan=basic');

  // 6. Password reset request returns non-enumerating status
  const doc5 = buildLoginDoc();
  doc5.getElementById('inpResetEmail').value = 'unknown@example.test';
  const resetFetch = async () => ({
    ok: true,
    status: 200,
    headers: { get: () => 'req_rst_03' },
    text: async () => JSON.stringify({ ok: true })
  });
  await handleResetRequestSubmit(doc5, resetFetch);
  assert.ok(doc5.getElementById('authAlertBox').textContent.includes('If an account exists'));
});

// ---------------------------------------------------------------------------
// U03: Honest Metrics, Provenance Badges, Separate Human vs Automated Tabs, Legacy Banner, Key Clearing
// ---------------------------------------------------------------------------
test('U03: formatMetric, renderProvenanceBadge, Developer Console tabs, preflight honesty, and one-time API key clearing', async () => {
  // Honest metric formatting
  assert.equal(formatMetric(null, 'measured', 'MB'), '— / Not measured');
  assert.equal(formatMetric(undefined, 'measured', 'MB'), '— / Not measured');
  assert.equal(formatMetric(0, 'not_measured', 'crashes'), '— / Not measured');
  assert.equal(formatMetric(0, 'timeout', 'crashes'), '— / Not measured');
  assert.equal(formatMetric(0, 'parse_error', 'MB'), '— / Not measured');
  assert.equal(formatMetric(0, 'measured', 'crashes'), '0 crashes');
  assert.equal(formatMetric(68.25, 'measured', 'MB', 3), '68.25 MB (n=3)');
  assert.equal(formatCurrencyCents(2400, 'USD'), '$24');
  assert.equal(formatCurrencyCents(null, 'USD'), '— / Not measured');

  // Provenance badges
  const bDoc = new FakeDocument();
  assert.ok(renderProvenanceBadge('legacy_unverified', bDoc).textContent.includes('Legacy · Unverified'));
  assert.ok(renderProvenanceBadge('verified', bDoc).textContent.includes('Verified Evidence'));
  assert.ok(renderProvenanceBadge('failed', bDoc).textContent.includes('Failed Run'));
  assert.ok(renderProvenanceBadge('inconclusive', bDoc).textContent.includes('Inconclusive'));
  assert.ok(renderProvenanceBadge('pending', bDoc).textContent.includes('Pending'));

  // Standard V12 error envelope + legacy fallback parsing
  assert.deepEqual(
    parseApiError({ ok: false, error: { code: 'FORBIDDEN', message: 'Denied', request_id: 'req_1' } }),
    { code: 'FORBIDDEN', message: 'Denied', request_id: 'req_1' }
  );
  assert.deepEqual(
    parseApiError({ ok: false, error: 'Legacy err' }, 'Fallback', 'req_hdr'),
    { code: 'REQUEST_FAILED', message: 'Legacy err', request_id: 'req_hdr' }
  );

  // Full Developer Console rendering with failed verified run, unmeasured metrics, legacy records, separate human testers
  const appDoc = new FakeDocument();
  const appIds = [
    'appAlertBox', 'legacyCampaignBanner', 'checkoutVerifyBanner', 'verifyBannerTitle',
    'verifyBannerSub', 'verifyBannerBadgeSlot', 'headerUserIdentity', 'adminPortalBtn',
    'campaignSelect', 'inpAppPackage', 'inpAppName', 'inpVersionName', 'inpVersionCode',
    'btnDodoCheckout', 'summaryFleetText', 'step2PkgLabel', 'summaryAppName', 'summaryAppPkg',
    'step2PaymentBadgeSlot', 'summaryPaymentStateSlot', 'btnReverifyOrder', 'step2StateNotice',
    'step3PkgText', 'step3EntitlementBadgeSlot', 'inpOptInUrl', 'chkGroupSaved', 'chkCountriesSaved',
    'preflightResultBox', 's4AppTitle', 's4PkgVersion', 's4StatusBadgeSlot', 's4ProvenanceBadgeSlot',
    's4VerifiedSummary', 's4ObservedWindow', 's4KpiRuns', 's4KpiRunsBreakdown', 's4KpiRam',
    's4KpiJank', 's4KpiCrashes', 'releaseFilterSelect', 'qaRunsTableBody', 'qaJobsTableBody',
    'legacyRecordsCard', 'legacyCheckinsTableBody', 'humanKpiEnrolled', 'humanKpiVerified',
    'humanKpiContinuity', 'humanTestersTableBody', 'reportObservedWindow', 'reportReleasesList',
    'reportAutoRunsLine', 'reportMetricsLine', 'reportHumanSummaryLine', 'reportLegacyExcluded',
    'reportDisclaimerText', 'reportMissingList', 'reportFeedbackList', 'honestReportDraftText',
    'apiKeysTableBody', 'apiKeysPageInfo', 'btnApiKeysPrev', 'btnApiKeysNext', 'ciCurlSnippet',
    'aiAgentPromptBox', 'entitlementStatusSlot', 'entitlementSourceSlot', 'entitlementPlanInfo',
    'entitlementRefInfo', 'ordersTableBody', 'newRawKeyBanner', 'rawKeyDisplay', 'rawKeyCopyStatus'
  ];
  for (let i = 1; i <= 4; i += 1) {
    appIds.push(`viewStep${i}`, `stepCard${i}`, `stepCircle${i}`, `stepSub${i}`);
  }
  for (const id of appIds) appDoc.register(id);

  const st = createAppState('');
  st.user = { id: 'u_1', email: 'dev1@example.test', name: 'Dev One', role: 'customer', email_verified: 1 };
  st.activeCampaign = {
    id: 'cmp_1',
    app_package: 'com.example.demoapp',
    app_name: 'Demo App',
    version_name: '1.2.0',
    version_code: 12,
    plan_tier: 'standard',
    payment_status: 'paid',
    status: 'active',
    provenance: 'legacy_unverified'
  };
  st.campaigns = [st.activeCampaign];
  st.entitlement = { source_type: 'dodo_paid', status: 'active', plan_tier: 'standard', duration_days: 16, order_id: 'ord_1' };
  st.releases = [{ id: 'rel_12', version_name: '1.2.0', version_code: 12 }];
  st.qaJobs = [{ id: 'job_1', release_id: 'rel_12', operation_type: 'smoke_qa', status: 'failed', attempt_no: 2, max_attempts: 3, last_error_code: 'APP_CRASHED' }];
  st.qaRuns = [
    {
      id: 'run_1',
      job_id: 'job_1',
      release_id: 'rel_12',
      device_id: 'dev_sim_001',
      observed_version_name: '1.2.0',
      observed_version_code: 12,
      outcome: 'failed',
      evidence_status: 'verified',
      rejection_reason: 'APP_CRASHED',
      ram_pss_mb: null,
      ram_status: 'not_measured',
      jank_pct: null,
      jank_status: 'not_measured',
      crash_count: 1,
      crash_status: 'measured',
      anr_count: 0,
      anr_status: 'measured',
      manifest_sha256: 'a'.repeat(64)
    }
  ];
  st.humanTesters = [
    {
      id: 'ht_1',
      participant_ref: 'human_ref_01',
      enrollment_status: 'opted_in_reported',
      provenance: 'human_attested',
      consent_recorded_at: '2026-11-24T08:00:00Z',
      feedback_summary: 'Login screen worked smoothly on Android 14.'
    }
  ];
  st.legacyRecords = [{ date_str: '2026-11-10', day_number: 1, original_status: 'verified' }];

  renderDashboard(st, appDoc);

  // Legacy banner visible
  assert.equal(appDoc.getElementById('legacyCampaignBanner').classList.contains('is-hidden'), false);
  // Null metrics render as — / Not measured
  assert.equal(appDoc.getElementById('s4KpiRam').textContent, '— / Not measured');
  assert.equal(appDoc.getElementById('s4KpiJank').textContent, '— / Not measured');
  // Verified failed run preserves both 'Failed Run' outcome and 'Verified Evidence' status
  const runsText = appDoc.getElementById('qaRunsTableBody').textContent;
  assert.ok(runsText.includes('Failed Run'));
  assert.ok(runsText.includes('Verified Evidence'));
  assert.ok(runsText.includes('— / Not measured'));
  assert.ok(runsText.includes('run_1'));
  // Human testers separate from automated runs
  assert.equal(appDoc.getElementById('humanKpiEnrolled').textContent, '1');
  assert.equal(appDoc.getElementById('humanKpiVerified').textContent, '0');
  assert.ok(appDoc.getElementById('humanKpiContinuity').textContent.includes('Unknown'));
  assert.ok(appDoc.getElementById('humanTestersTableBody').textContent.includes('human_ref_01'));

  // Preflight HTTP 404 honesty (E04/U01)
  renderPreflightResult({ play_store_http_status: 404, public_reachability: 'not_listed_or_unverified', readiness_status: 'unknown' }, null, appDoc);
  const pfText = appDoc.getElementById('preflightResultBox').textContent;
  assert.ok(pfText.includes('Unknown / Not verified'));
  assert.equal(pfText.toLowerCase().includes('ready for'), false);

  // Checkout verify handles review_required explicitly
  const mockReviewFetch = async (url) => ({
    ok: true,
    status: 200,
    headers: { get: () => 'req_pay_rev' },
    text: async () =>
      JSON.stringify(
        url.includes('/checkout/verify')
          ? { ok: true, status: 'review_required', lifecycle_state: 'review_required', review_reason: 'Amount mismatch' }
          : { ok: true, user: st.user, campaigns: st.campaigns, active_campaign: st.activeCampaign }
      )
  });
  await verifyCheckoutOrder(st, 'ord_mismatch', appDoc, mockReviewFetch);
  assert.ok(appDoc.getElementById('verifyBannerBadgeSlot').textContent.includes('Review Required'));

  // Raw API key cleared from memory and DOM on dismiss
  st.ephemeralRawKey = 'gt_live_synthetic_secret_once';
  appDoc.getElementById('rawKeyDisplay').textContent = st.ephemeralRawKey;
  appDoc.getElementById('newRawKeyBanner').classList.remove('is-hidden');
  clearEphemeralRawKey(st, appDoc);
  assert.equal(st.ephemeralRawKey, null);
  assert.equal(appDoc.getElementById('rawKeyDisplay').textContent, '');
  assert.equal(appDoc.getElementById('newRawKeyBanner').classList.contains('is-hidden'), true);
});

// ---------------------------------------------------------------------------
// U02 & U03: Responsive Breakpoints, Accessibility, Honest Landing & Admin Structure
// ---------------------------------------------------------------------------
test('U02/U03: CSS covers 320/390/768/920/1280px breakpoints, focus-visible, labels, table regions, honest copy, and no +1 Day button', () => {
  const css = fs.readFileSync(path.join(PUBLIC_DIR, 'styles', 'editorial.css'), 'utf8');
  for (const bp of ['1280px', '920px', '768px', '390px', '320px']) {
    assert.ok(css.includes(`max-width: ${bp}`), `editorial.css must define @media (max-width: ${bp})`);
  }
  assert.ok(css.includes(':focus-visible'), 'editorial.css must define visible :focus-visible outline');
  assert.ok(css.includes('overflow-x: clip'), 'editorial.css must prevent horizontal page overflow');

  // Verify landing page honesty
  const indexHtml = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
  assert.ok(indexHtml.includes('Automated Physical Device QA'));
  assert.ok(indexHtml.includes('Human Closed-Testing Coordination'));
  assert.ok(indexHtml.includes('Illustrative workflow preview (not live telemetry)'));
  assert.ok(indexHtml.includes('new plan checkout pauses when verified capacity is full'));
  assert.equal(/100% money-back guarantee|Production access or your money back|2,400\+ apps/i.test(indexHtml), false);

  // Verify app.html 5 separate tabs and legacy banner
  const appHtml = fs.readFileSync(path.join(PUBLIC_DIR, 'app.html'), 'utf8');
  for (const tabLabel of [
    'Automated QA Runs',
    'Human Testers',
    'Evidence Draft &amp; Notes',
    'AI Studio &amp; CI Keys',
    'Billing &amp; Entitlements'
  ]) {
    assert.ok(appHtml.includes(tabLabel), `app.html must include tab: ${tabLabel}`);
  }
  assert.ok(appHtml.includes('Legacy · Unverified (Excluded from verified totals)'));
  assert.equal(/100% production approval guarantee|83\.03 MB/i.test(appHtml), false);

  // Verify admin.html has NO +1 Day / advance_day button and HAS Step-Up + Waiver + Quarantine
  const adminHtml = fs.readFileSync(path.join(PUBLIC_DIR, 'admin.html'), 'utf8');
  const adminJs = fs.readFileSync(path.join(PUBLIC_DIR, 'js', 'admin.js'), 'utf8');
  assert.equal(/\+1 Day|advance_day/i.test(adminHtml), false, 'admin.html must not have +1 Day / advance_day');
  assert.equal(/\+1 Day|advance_day/i.test(adminJs), false, 'admin.js must not invoke advance_day');
  assert.ok(adminHtml.includes('Confirm Step-Up'));
  assert.ok(adminHtml.includes('Legacy Quarantine Viewer'));
  assert.ok(adminHtml.includes('Read-Only Payment Discrepancy Report'));

  // Verify accessibility across all 4 HTML pages
  for (const name of ['index.html', 'login.html', 'app.html', 'admin.html']) {
    const html = fs.readFileSync(path.join(PUBLIC_DIR, name), 'utf8');
    assert.ok(html.includes('name="viewport"'), `${name} must declare responsive viewport`);
    assert.ok(html.includes('class="skip-link"'), `${name} must include keyboard skip-link`);
    assert.ok(html.includes('id="mainContent"'), `${name} must include mainContent landmark`);

    // Every .table-wrap must have role="region" and aria-label
    const tableWraps = [...html.matchAll(/<div[^>]*class="[^"]*table-wrap[^"]*"[^>]*>/gi)];
    for (const [tag] of tableWraps) {
      assert.match(tag, /role="region"/i, `${name} .table-wrap missing role="region": ${tag}`);
      assert.match(tag, /aria-label="[^"]+"/i, `${name} .table-wrap missing aria-label: ${tag}`);
    }

    // Every non-checkbox input/select/textarea with an id must have a matching <label for="id">
    const controls = [...html.matchAll(/<(input|select|textarea)\b([^>]*)>/gi)];
    for (const [, tagName, attrs] of controls) {
      if (tagName.toLowerCase() === 'input' && /type="checkbox"/i.test(attrs)) continue;
      const idMatch = /\bid="([^"]+)"/i.exec(attrs);
      assert.ok(idMatch, `${name} form control missing id: <${tagName}${attrs}>`);
      const id = idMatch[1];
      const hasLabel = new RegExp(`<label\\b[^>]*for="${id}"`, 'i').test(html);
      assert.ok(hasLabel, `${name} control #${id} missing semantic <label for="${id}">`);
    }
  }
});

// ---------------------------------------------------------------------------
// Landing timeline & public summary helper verification
// ---------------------------------------------------------------------------
test('Landing timeline and public summary render safely without synthetic live fleet claims', () => {
  const doc = new FakeDocument();
  for (const id of [
    'scrubItem0', 'scrubItem1', 'scrubItem2', 'scrubItem3', 'scrubFill',
    'storyDayLabel', 'storyHeading', 'storyBody', 'journeyStatusText',
    'journeyDayCountText', 'journeyCalGrid', 'publicCapacityBadge', 'publicCapacityText'
  ]) {
    doc.register(id);
  }

  setTimelineStage(0, doc);
  assert.equal(doc.getElementById('journeyCalGrid').children.length, 14);
  assert.ok(doc.getElementById('scrubFill').className.includes('scrubber-fill-0'));

  renderPublicSummary({ verified_devices_online: 0, scope_note: 'Capacity assigned from verified availability.' }, doc);
  assert.ok(doc.getElementById('publicCapacityBadge').textContent.includes('Sales capacity paused'));

  renderPublicSummary(null, doc);
  assert.ok(doc.getElementById('publicCapacityText').textContent.includes('pauses when verified capacity is full'));
});

// ---------------------------------------------------------------------------
// Admin step-up gating test
// ---------------------------------------------------------------------------
test('Admin portal enforces Step-Up modal before sensitive waiver action', async () => {
  const doc = new FakeDocument();
  const ids = [
    'adminIdentityWrap', 'adminStepupBadgeSlot', 'mRevenue', 'mPaidOrders', 'mActiveCamps',
    'mUsers', 'mNodes', 'mAlerts', 'adminCampsBody', 'devicesListContainer', 'adminJobsBody',
    'secretVaultList', 'setDodoMode', 'setGoogleGroup', 'setProdBasic', 'setProdStandard',
    'setProdPremium', 'setWebhookUrl', 'discPaidTotal', 'discReviewCount', 'discUnmatchedCount',
    'discRefundDispute', 'discrepancyAnomaliesList', 'adminOrdersBody', 'adminUsersBody',
    'adminAuditBody', 'auditPageInfo', 'btnAuditPrev', 'btnAuditNext', 'adminQuarantineBody',
    'adminAlertBox', 'adminModalBackdrop', 'adminModalTitle', 'adminModalDesc', 'adminModalAlert',
    'modalStepupForm', 'modalActionForm', 'modalRoleSelectWrap', 'modalStepupPassword', 'modalStepupCode'
  ];
  for (const id of ids) doc.register(id);
  doc.getElementById('adminModalBackdrop').classList.add('is-hidden');

  const fetchMock = async () => ({
    ok: true,
    status: 200,
    headers: { get: () => 'req_adm_1' },
    text: async () =>
      JSON.stringify({
        ok: true,
        admin_user: { id: 'adm_1', email: 'admin1@example.test', name: 'Admin', role: 'admin', stepup_verified: false },
        metrics: { verified_revenue_cents: 2400, paid_orders_count: 1 },
        campaigns: [{ id: 'cmp_unpaid', app_name: 'Demo', app_package: 'com.example.demo', payment_status: 'unpaid', plan_tier: 'basic', amount_cents: 1400 }]
      })
  });

  await initAdminPortal(doc, fetchMock);
  // Find waiver button and simulate delegated click
  const row = doc.getElementById('adminCampsBody').children[0];
  const waiverBtn = row.children[6].children[0];
  assert.equal(waiverBtn.getAttribute('data-admin-action'), 'waive_payment');
  doc.getElementById('adminCampsBody').dispatch('click', { target: waiverBtn });

  // Because stepup_verified is false, Step-Up modal must open instead of action form
  assert.equal(doc.getElementById('adminModalBackdrop').classList.contains('is-hidden'), false);
  assert.equal(doc.getElementById('modalStepupForm').classList.contains('is-hidden'), false);
  assert.equal(doc.getElementById('modalActionForm').classList.contains('is-hidden'), true);
});

test('OpenAPI HonestEvidenceReport schema & X-Admin-StepUp-Token forwarding work end-to-end', async () => {
  const appDoc = new FakeDocument();
  for (const id of [
    's4ObservedWindow', 'reportObservedWindow', 'reportReleasesList', 'reportAutoRunsLine',
    'reportMetricsLine', 'reportHumanSummaryLine', 'reportLegacyExcluded', 'reportDisclaimerText',
    'reportMissingList', 'reportFeedbackList', 'honestReportDraftText', 'humanKpiEnrolled',
    'humanKpiVerified', 'humanKpiContinuity', 'humanTestersTableBody'
  ]) {
    appDoc.register(id);
  }
  const st = createAppState('');
  st.activeCampaign = { id: 'cmp_oa', app_name: 'OpenAPI App', app_package: 'com.example.oa' };
  st.honestReport = {
    campaign_id: 'cmp_oa',
    observed_window: { first_verified_run_at: '2026-11-20T00:00:00Z', last_verified_run_at: '2026-11-24T00:00:00Z' },
    releases_tested: [{ id: 'rel_1', version_name: '1.0.0', version_code: 1 }],
    automated_qa_summary: {
      verified_runs_total: 2,
      passed_runs: 1,
      failed_runs: 1,
      inconclusive_runs: 0,
      avg_ram_pss_mb: { value: 74.2, status: 'measured', sample_count: 2 },
      avg_jank_pct: { value: null, status: 'not_measured', sample_count: 0 },
      total_crashes: { value: 1, status: 'measured', sample_count: 2 },
      total_anrs: { value: 0, status: 'measured', sample_count: 2 }
    },
    human_testing_summary: {
      verified_human_testers: 3,
      assigned_human_testers: 5,
      continuity_status: 'unknown',
      feedback_items: [{ participant_ref: 'ht_01', feedback_summary: 'Install worked on Pixel.' }]
    },
    legacy_unverified_excluded_count: 4,
    missing_prerequisites: ['Export Play Console continuity CSV'],
    requires_developer_review: true
  };

  const { renderHonestReport, renderHumanTesters } = await import('../public/js/app.js');
  renderHonestReport(st, appDoc);
  renderHumanTesters(st, appDoc);

  assert.ok(appDoc.getElementById('reportObservedWindow').textContent.includes('2026-11-20'));
  assert.ok(appDoc.getElementById('reportMetricsLine').textContent.includes('74.2 MB (n=2)'));
  assert.ok(appDoc.getElementById('reportMetricsLine').textContent.includes('Jank: — / Not measured'));
  assert.ok(appDoc.getElementById('reportMetricsLine').textContent.includes('0 ANRs (n=2)'));
  assert.ok(appDoc.getElementById('reportLegacyExcluded').textContent.includes('4 records'));
  assert.ok(appDoc.getElementById('reportFeedbackList').textContent.includes('[ht_01] Install worked on Pixel.'));
  assert.equal(appDoc.getElementById('humanKpiContinuity').textContent, 'unknown');

  // Verify X-Admin-StepUp-Token is captured on stepup and sent to /api/admin/devices
  const admDoc = new FakeDocument();
  for (const id of [
    'adminIdentityWrap', 'adminStepupBadgeSlot', 'mRevenue', 'mPaidOrders', 'mActiveCamps',
    'mUsers', 'mNodes', 'mAlerts', 'adminCampsBody', 'devicesListContainer', 'adminJobsBody',
    'secretVaultList', 'setDodoMode', 'setGoogleGroup', 'setProdBasic', 'setProdStandard',
    'setProdPremium', 'setWebhookUrl', 'discPaidTotal', 'discReviewCount', 'discUnmatchedCount',
    'discRefundDispute', 'discrepancyAnomaliesList', 'adminOrdersBody', 'adminUsersBody',
    'adminAuditBody', 'auditPageInfo', 'btnAuditPrev', 'btnAuditNext', 'adminQuarantineBody',
    'adminAlertBox', 'adminModalBackdrop', 'adminModalTitle', 'adminModalDesc', 'adminModalAlert',
    'modalStepupForm', 'modalActionForm', 'modalRoleSelectWrap', 'modalStepupPassword',
    'modalStepupCode', 'modalActionReason', 'btnSubmitStepupModal', 'btnSubmitActionModal'
  ]) {
    admDoc.register(id);
  }
  const seenCalls = [];
  const mockAdminFetch = async (url, init = {}) => {
    seenCalls.push({ url, headers: init.headers || {}, body: init.body });
    if (url === '/api/admin/stepup') {
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'req_su' },
        text: async () => JSON.stringify({ ok: true, stepup_token: 'stepup_tok_sim_1' })
      };
    }
    if (url === '/api/admin/devices') {
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'req_dev' },
        text: async () => JSON.stringify({ ok: true })
      };
    }
    return {
      ok: true,
      status: 200,
      headers: { get: () => 'req_ov' },
      text: async () =>
        JSON.stringify({
          ok: true,
          admin_user: { id: 'adm_1', email: 'admin1@example.test', role: 'admin', stepup_verified: false },
          registered_devices: [{ device_id: 'dev_sim_001', observed_model: 'SimPhone', owner_approved: 0, status: 'active' }]
        })
    };
  };

  await initAdminPortal(admDoc, mockAdminFetch);
  const devCard = admDoc.getElementById('devicesListContainer').children[0];
  const approveBtn = devCard.children[3].children[0];
  admDoc.getElementById('devicesListContainer').dispatch('click', { target: approveBtn });
  admDoc.getElementById('modalStepupPassword').value = 'AdminPass!123';
  admDoc.getElementById('modalStepupForm').dispatch('submit');
  await new Promise((r) => setTimeout(r, 20));
  admDoc.getElementById('modalActionReason').value = 'Owner approved synthetic test device';
  admDoc.getElementById('modalActionForm').dispatch('submit');
  await new Promise((r) => setTimeout(r, 20));

  const devCall = seenCalls.find((c) => c.url === '/api/admin/devices');
  assert.ok(devCall, 'Expected POST /api/admin/devices call');
  assert.equal(devCall.headers['X-Admin-StepUp-Token'], 'stepup_tok_sim_1');
});

test('A04/U01: Admin portal handles ADMIN_STEPUP_REQUIRED and ADMIN_STEPUP_INVALID by reopening Step-Up modal', async () => {
  const { isStepupErrorCode, loadAdminOverview } = await import('../public/js/admin.js');
  assert.equal(isStepupErrorCode('STEPUP_REQUIRED'), true);
  assert.equal(isStepupErrorCode('ADMIN_STEPUP_REQUIRED'), true);
  assert.equal(isStepupErrorCode('ADMIN_STEPUP_INVALID'), true);
  assert.equal(isStepupErrorCode('FORBIDDEN'), false);

  const makeDoc = () => {
    const d = new FakeDocument();
    for (const id of [
      'adminIdentityWrap', 'adminStepupBadgeSlot', 'mRevenue', 'mPaidOrders', 'mActiveCamps',
      'mUsers', 'mNodes', 'mAlerts', 'adminCampsBody', 'devicesListContainer', 'adminJobsBody',
      'secretVaultList', 'setDodoMode', 'setGoogleGroup', 'setProdBasic', 'setProdStandard',
      'setProdPremium', 'setWebhookUrl', 'discPaidTotal', 'discReviewCount', 'discUnmatchedCount',
      'discRefundDispute', 'discrepancyAnomaliesList', 'adminOrdersBody', 'adminUsersBody',
      'adminAuditBody', 'auditPageInfo', 'btnAuditPrev', 'btnAuditNext', 'adminQuarantineBody',
      'adminAlertBox', 'adminModalBackdrop', 'adminModalTitle', 'adminModalDesc', 'adminModalAlert',
      'modalStepupForm', 'modalActionForm', 'modalRoleSelectWrap', 'modalStepupPassword',
      'modalStepupCode', 'modalActionReason', 'btnSubmitStepupModal', 'btnSubmitActionModal'
    ]) {
      d.register(id);
    }
    d.getElementById('adminModalBackdrop').classList.add('is-hidden');
    return d;
  };

  // 1. Overview returning ADMIN_STEPUP_REQUIRED opens step-up modal
  const doc1 = makeDoc();
  const st1 = createAdminState();
  st1.stepupVerified = true;
  st1.stepupToken = 'stale_tok';
  await loadAdminOverview(st1, doc1, async () => ({
    ok: false,
    status: 403,
    headers: { get: () => 'req_su_req' },
    text: async () => JSON.stringify({ ok: false, error: { code: 'ADMIN_STEPUP_REQUIRED', message: 'Step-up required', request_id: 'req_su_req' } })
  }));
  assert.equal(st1.stepupVerified, false);
  assert.equal(st1.stepupToken, null);
  assert.equal(doc1.getElementById('adminModalBackdrop').classList.contains('is-hidden'), false);
  assert.equal(doc1.getElementById('modalStepupForm').classList.contains('is-hidden'), false);

  // 2. Mutation returning ADMIN_STEPUP_INVALID clears consumed token and reopens step-up modal
  const doc2 = makeDoc();
  const state2 = await initAdminPortal(doc2, async (url) => {
    if (url === '/api/admin/campaigns/action') {
      return {
        ok: false,
        status: 403,
        headers: { get: () => 'req_su_inv' },
        text: async () => JSON.stringify({ ok: false, error: { code: 'ADMIN_STEPUP_INVALID', message: 'Token already used', request_id: 'req_su_inv' } })
      };
    }
    return {
      ok: true,
      status: 200,
      headers: { get: () => 'req_ov2' },
      text: async () => JSON.stringify({
        ok: true,
        admin_user: { id: 'adm_1', email: 'admin1@example.test', role: 'admin', stepup_verified: true },
        campaigns: [{ id: 'cmp_w', app_name: 'WaiveTest', app_package: 'com.example.w', payment_status: 'unpaid', plan_tier: 'basic', amount_cents: 1400 }]
      })
    };
  });
  state2.stepupToken = 'already_consumed_tok';
  const row = doc2.getElementById('adminCampsBody').children[0];
  const waiverBtn = row.children[6].children[0];
  doc2.getElementById('adminCampsBody').dispatch('click', { target: waiverBtn });
  doc2.getElementById('modalActionReason').value = 'Audited waiver for test';
  doc2.getElementById('modalActionForm').dispatch('submit');
  await new Promise((r) => setTimeout(r, 20));

  assert.equal(state2.stepupVerified, false);
  assert.equal(state2.stepupToken, null);
  assert.equal(doc2.getElementById('adminModalBackdrop').classList.contains('is-hidden'), false);
  assert.equal(doc2.getElementById('modalStepupForm').classList.contains('is-hidden'), false);
});

// ---------------------------------------------------------------------------
// V12-A Rev 2 UI Truthfulness: Zero fake discounts / claims, capacity gate,
// separate service clock vs Google outcome & OpenAPI Rev 2 DTO contract parity
// ---------------------------------------------------------------------------
test('V12-A Rev 2 UI: Zero fake strikethrough prices/claims, capacity-gated plan rendering & OpenAPI Rev 2 DTOs', () => {
  const indexHtml = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
  const appHtml = fs.readFileSync(path.join(PUBLIC_DIR, 'app.html'), 'utf8');

  // Zero invented strikethrough discounts, zero "2,400+ apps", zero forced all-countries requirement
  assert.equal(indexHtml.includes('2,400+'), false, 'index.html must not contain unverified 2,400+ apps claim');
  assert.equal(indexHtml.includes('money-back guarantee'), false, 'index.html must not make unconditional money-back guarantees');
  assert.equal(/\bwaitlist/i.test(indexHtml), false, 'index.html must not advertise an unapproved waitlist');
  assert.equal(/<s>\s*\$(29|49|99)\s*<\/s>/i.test(indexHtml), false, 'index.html must not contain invented strikethrough prices');
  assert.equal(/<s>\s*\$(29|49|99)\s*<\/s>/i.test(appHtml), false, 'app.html must not contain invented strikethrough prices');
  assert.equal(appHtml.includes('Enabled "All Countries"'), false, 'app.html must not force an All Countries checkbox');
  assert.ok(appHtml.includes('inpTargetCountries'), 'app.html must expose optional developer-selected target countries input');
  assert.ok(appHtml.includes('serviceClockStarted'), 'app.html must separate service clock from Google Play outcome');
  assert.ok(appHtml.includes('googleOutcomeBadgeSlot'), 'app.html must display independent Google Play outcome state');

  // Capacity-gated public summary renders blocked state truthfully
  const idxDoc = new FakeDocument();
  for (const id of [
    'publicCapacityBadge', 'publicCapacityText', 'planCapBasic', 'planCapStandard', 'planCapPremium',
    'planCtaBasic', 'planCtaStandard', 'planCtaPremium'
  ]) {
    idxDoc.register(id);
  }
  renderPublicSummary(
    {
      observed_approved_devices: 0,
      human_capacity: { available_verified_humans: 14, total_verified_humans: 14 },
      pricing: {
        basic: { tier: 'basic', purchasable: true, service_days: 14, buffer_days: 0, capacity_status: 'available' },
        standard: { tier: 'standard', purchasable: false, service_days: 14, buffer_days: 2, capacity_status: 'capacity_blocked', block_reason: 'INSUFFICIENT_VERIFIED_TESTER_CAPACITY' },
        premium: { tier: 'premium', purchasable: false, service_days: 21, buffer_days: 3, capacity_status: 'capacity_blocked', block_reason: 'INSUFFICIENT_VERIFIED_TESTER_CAPACITY' }
      }
    },
    idxDoc
  );
  assert.ok(idxDoc.getElementById('planCapBasic').textContent.includes('Available'));
  assert.ok(idxDoc.getElementById('planCapStandard').textContent.includes('Capacity unavailable'));
  assert.equal(idxDoc.getElementById('planCtaStandard').getAttribute('aria-disabled'), 'true');
  assert.equal(idxDoc.getElementById('planCtaPremium').getAttribute('aria-disabled'), 'true');

  // OpenAPI v12a Rev 2 DTOs and new routes exist and match synced docs/v12a/API_CONTRACT.openapi.json
  const repoDir = path.dirname(PUBLIC_DIR);
  const openapiMain = JSON.parse(fs.readFileSync(path.join(repoDir, 'docs', 'openapi.v12.json'), 'utf8'));
  const openapiV12a = JSON.parse(fs.readFileSync(path.join(repoDir, 'docs', 'v12a', 'API_CONTRACT.openapi.json'), 'utf8'));
  assert.deepEqual(openapiMain, openapiV12a, 'docs/openapi.v12.json and docs/v12a/API_CONTRACT.openapi.json must match');
  for (const dto of [
    'SuccessEnvelope', 'ErrorEnvelope', 'CampaignSummary', 'CampaignDetail',
    'HumanSummary', 'QASummary', 'OrderDetail', 'EvidenceDTO', 'FeedbackDTO',
    'ReportDTO', 'AdminDeviceSummary', 'AdminAuditDTO', 'HonestEvidenceReport'
  ]) {
    assert.ok(openapiMain.components.schemas[dto], `Missing OpenAPI schema ${dto}`);
  }
});
