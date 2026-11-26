/**
 * GOOtester V13 — Conversational Operating Workspace Engine, Durable Event Journal & Action Registry
 * -------------------------------------------------------------------------------------------------
 * Authoritative server orchestration layer for W01..W14 and A01..A32.
 *
 * Non-negotiable invariants enforced here:
 * - I01: Tenant scope derives strictly from verified server session (`user.id`).
 * - I02-I06: Zero second billing/entitlement ledger; delegates 100% of commerce/binding/refund/QA
 *            mutations to canonical V12.2 / V12-B / V12-E / V12-F adapters.
 * - I07-I08: Service clock, human participation, Google outcome, and hardware QA stay strictly
 *            separate (`null` -> unknown, never `0`); artifacts require owner + redacted=1 + present.
 * - I09: Defense-in-depth secret scanner rejects PEM keys, service-account JSON, API tokens,
 *        Luhn card numbers & raw passwords with 422 SECRET_MATERIAL_REJECTED (zero storage/logs).
 * - I10/I18: Messages are read-only projections; every action revalidates current entity revision,
 *            single-use confirmation nonce, and idempotent request receipt.
 * - I12/I16: Feature flag fails closed on DB error to classic routes; core UX 100% deterministic
 *            with optional AI intent adapter OFF by default.
 */

import {
  bytesToHex,
  generateRequestId,
  logStructured,
  sha256Hex
} from "./crypto_utils.js";
import {
  createScopedApiKey,
  enforceRateLimit,
  isLocalOrTestEnv,
  logoutCurrentSession,
  requireVerifiedCustomer,
  revokeApiKeyV12
} from "./auth_security.js";
import {
  bindEntitlementToAppV122,
  createPurchaseCheckoutV122,
  createPurchaseIntentV122,
  getCustomerEntitlementDetailV122,
  getCustomerOverviewV122,
  getCustomerPlansV122,
  getCustomerPurchaseDetailV122,
  getPurchaseIntentV122,
  isAllowedHostedCheckoutUrl,
  listCustomerEntitlementsV122,
  listCustomerPurchasesV122,
  previewUnboundPromoV122,
  redeemUnboundPromoV122,
  requestOrderRefundV122,
  verifyPurchaseV122
} from "./commerce_v122.js";
import {
  getCampaignDetailInternal,
  handleCustomerFeedback,
  handleCustomerProductionStatus,
  handleCustomerRetestRefund,
  handleCustomerSupport
} from "./v12b_routes.js";
import {
  launchCampaignV12,
  runPreflightCheck
} from "./evidence_qa.js";
import { ephemeralWebPlayAutoSync } from "./play_console_sync_v12f.js";
import {
  createCustomerWebhook,
  listCustomerWebhooks
} from "./webhooks_v12f.js";
import { approveAgentDevicePairing } from "./agent_api_v12e.js";
import { getProductionAnswersForCustomer } from "./production_composer_v12e.js";
import { getIdeBundleForCustomer } from "./ide_bundle_v12e.js";
import { fetchArtifactRawForTenant, listCampaignArtifacts } from "./r2_storage_v12d.js";

export const WORKSPACE_SCHEMA_VERSION = 1;
export const MAX_SAFE_TEXT_LEN = 8192;
export const MAX_PAYLOAD_JSON_BYTES = 16384;
export const MAX_DRAFT_JSON_BYTES = 32768;
export const DEFAULT_MESSAGE_LIMIT = 50;
export const MAX_MESSAGE_LIMIT = 100;
export const DEFAULT_EVENT_LIMIT = 50;
export const MAX_EVENT_LIMIT = 200;
export const DEFAULT_DRAFT_TTL_DAYS = 30;
export const WORKSPACE_MESSAGE_RETENTION_DAYS = 180;
export const WORKSPACE_EVENT_RETENTION_DAYS = 180;
export const CONFIRMATION_NONCE_TTL_MS = 15 * 60 * 1000;
export const AI_ADAPTER_DAILY_CAP = 20;

const SAFE_TEXT_ENCODER = new TextEncoder();

// ============================================================================
// 1. Cryptographic IDs, Canonical JSON, Secret Scanner & URL Sanitizer
// ============================================================================

function randomId(prefix) {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  return `${prefix}_${Date.now().toString(36)}_${bytesToHex(bytes)}`;
}

export function toIsoDateTime(value, fallbackIso = new Date().toISOString()) {
  if (!value) return fallbackIso;
  const raw = String(value).trim();
  if (!raw) return fallbackIso;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(raw)) {
    return raw.endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(raw) ? raw : `${raw}Z`;
  }
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(raw)) {
    return `${raw.replace(" ", "T")}Z`;
  }
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : fallbackIso;
}

export function stableCanonicalJson(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableCanonicalJson(item)).join(",")}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys
    .filter((k) => value[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${stableCanonicalJson(value[k])}`)
    .join(",")}}`;
}

function passesLuhnCheck(digits) {
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let digit = digits.charCodeAt(i) - 48;
    if (digit < 0 || digit > 9) return false;
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum > 0 && sum % 10 === 0;
}

const PEM_KEY_REGEX = new RegExp(
  "-----BEGIN\\s+(?:RSA\\s+|EC\\s+|OPENSSH\\s+|ENCRYPTED\\s+|DSA\\s+)?PRIVATE\\s+KEY-----",
  "i"
);
const SERVICE_ACCOUNT_JSON_REGEX = /"private_key"\s*:\s*"[^"]{16,}"/i;
const SERVICE_ACCOUNT_TYPE_REGEX = /"type"\s*:\s*"service_account"/i;
const API_TOKEN_PATTERNS = [
  { category: "gootester_api_key", regex: /\bgt_(?:live|test)_[A-Za-z0-9_-]{12,}\b/ },
  { category: "provider_secret_key", regex: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9_-]{12,}\b/ },
  { category: "github_token", regex: new RegExp("\\bgh[pousr]_[A-Za-z0-9]{16,}\\b") },
  { category: "google_api_key", regex: /\bAIza[0-9A-Za-z_-]{20,}\b/ },
  { category: "webhook_signing_secret", regex: new RegExp("\\bwhsec_[A-Za-z0-9+/=_-]{16,}\\b") },
  { category: "bearer_jwt", regex: /\beyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\b/ }
];
const CREDENTIAL_ASSIGN_REGEX =
  /\b(?:password|passwd|pwd|client_secret|api_secret|private_key_id|signing_secret|refresh_token|access_token)\s*[:=]\s*["']?[^\s"'&,;]{6,}/i;
const CARD_CANDIDATE_REGEX = /(?<!\d)(?:\d[ -]?){13,19}(?!\d)/g;

function scanStringForSecret(str) {
  if (typeof str !== "string" || str.length === 0) return null;
  if (PEM_KEY_REGEX.test(str)) return "private_key_pem";
  if (SERVICE_ACCOUNT_JSON_REGEX.test(str)) return "service_account_json";
  if (SERVICE_ACCOUNT_TYPE_REGEX.test(str) && /private_key|client_email/i.test(str)) {
    return "service_account_json";
  }
  for (const pat of API_TOKEN_PATTERNS) {
    if (pat.regex.test(str)) return pat.category;
  }
  if (CREDENTIAL_ASSIGN_REGEX.test(str)) return "credential_assignment";

  CARD_CANDIDATE_REGEX.lastIndex = 0;
  let match;
  while ((match = CARD_CANDIDATE_REGEX.exec(str)) !== null) {
    const digits = match[0].replace(/[^0-9]/g, "");
    if (digits.length >= 13 && digits.length <= 19 && passesLuhnCheck(digits)) {
      return "payment_card_number";
    }
  }
  return null;
}

/**
 * Recursively scans arbitrary strings/objects/arrays for secret material.
 * Never returns or logs the matched secret bytes.
 */
export function scanForSecretMaterial(input, depth = 0) {
  if (depth > 8 || input === null || input === undefined) {
    return { hasSecret: false, category: null };
  }
  if (typeof input === "string") {
    const category = scanStringForSecret(input);
    return category ? { hasSecret: true, category } : { hasSecret: false, category: null };
  }
  if (Array.isArray(input)) {
    for (const item of input) {
      const res = scanForSecretMaterial(item, depth + 1);
      if (res.hasSecret) return res;
    }
    return { hasSecret: false, category: null };
  }
  if (typeof input === "object") {
    for (const [k, v] of Object.entries(input)) {
      if (/^(?:private_key|service_account_json|serviceAccountJson|raw_api_key|card_number|cvv|password)$/i.test(k) && v) {
        return { hasSecret: true, category: "prohibited_secret_field" };
      }
      const res = scanForSecretMaterial(v, depth + 1);
      if (res.hasSecret) return res;
    }
  }
  return { hasSecret: false, category: null };
}

const ALLOWED_EXTERNAL_HOSTS = new Set([
  "gootester.com",
  "dashboard.gootester.com",
  "staging.gootester.com",
  "staging-dashboard.gootester.com",
  "play.google.com",
  "support.google.com",
  "developer.android.com"
]);

export function sanitizeWorkspaceUrl(rawUrl, env = {}) {
  if (typeof rawUrl !== "string") return { ok: false, url: null, reason: "INVALID_URL_TYPE" };
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    return { ok: false, url: null, reason: "INVALID_URL_CHARS" };
  }
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("vbscript:") ||
    lower.startsWith("file:") ||
    lower.startsWith("blob:")
  ) {
    return { ok: false, url: null, reason: "BLOCKED_URL_SCHEME" };
  }
  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
      return { ok: false, url: null, reason: "PROTOCOL_RELATIVE_BLOCKED" };
    }
    return { ok: true, url: trimmed, reason: null };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, url: null, reason: "MALFORMED_URL" };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, url: null, reason: "HTTPS_REQUIRED" };
  }
  if (isAllowedHostedCheckoutUrl(trimmed, env)) {
    return { ok: true, url: trimmed, reason: null };
  }
  if (ALLOWED_EXTERNAL_HOSTS.has(parsed.hostname.toLowerCase())) {
    return { ok: true, url: trimmed, reason: null };
  }
  return { ok: false, url: null, reason: "HOST_NOT_ALLOWLISTED" };
}

export function sanitizePlainText(input, maxLen = MAX_SAFE_TEXT_LEN) {
  const raw = String(input ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  return raw.length > maxLen ? raw.slice(0, maxLen) : raw;
}

export function sanitizePayloadObject(payload, env = {}, depth = 0) {
  if (depth > 6 || payload === null || payload === undefined) return {};
  if (typeof payload !== "object" || Array.isArray(payload)) return {};
  const clean = {};
  for (const [key, val] of Object.entries(payload)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
    if (val === null || typeof val === "number" || typeof val === "boolean") {
      clean[key] = val;
    } else if (typeof val === "string") {
      if (/(?:^|_)(?:url|href|link|redirect)$/i.test(key) && val.trim()) {
        const u = sanitizeWorkspaceUrl(val, env);
        clean[key] = u.ok ? u.url : null;
      } else {
        clean[key] = sanitizePlainText(val, 2048);
      }
    } else if (Array.isArray(val)) {
      clean[key] = val.slice(0, 50).map((entry) => {
        if (entry === null || typeof entry === "number" || typeof entry === "boolean") return entry;
        if (typeof entry === "string") return sanitizePlainText(entry, 1024);
        if (typeof entry === "object") return sanitizePayloadObject(entry, env, depth + 1);
        return null;
      });
    } else if (typeof val === "object") {
      clean[key] = sanitizePayloadObject(val, env, depth + 1);
    }
  }
  return clean;
}

function escapeLikePattern(str) {
  return String(str || "").replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function byteLength(str) {
  return SAFE_TEXT_ENCODER.encode(String(str || "")).byteLength;
}

// ============================================================================
// 2. Feature Flag & Canary Cohort Evaluation (Fail-Closed on DB Error — O05, V13-207..209)
// ============================================================================

export async function getWorkspaceFeatureFlags(env, user = null) {
  const envOverride = typeof env?.V13_WORKSPACE_ENABLED === "string" ? env.V13_WORKSPACE_ENABLED.trim().toLowerCase() : "";
  const envForceOff = typeof env?.V13_WORKSPACE_FORCE_OFF === "string" ? env.V13_WORKSPACE_FORCE_OFF.trim().toLowerCase() : "";
  const aiEnvOverride = typeof env?.V13_AI_ADAPTER_ENABLED === "string" ? env.V13_AI_ADAPTER_ENABLED.trim().toLowerCase() : "";
  const envCanaryPct = env?.V13_WORKSPACE_CANARY_PCT;
  const envCanaryAllowlist = typeof env?.V13_WORKSPACE_CANARY_ALLOWLIST === "string" ? env.V13_WORKSPACE_CANARY_ALLOWLIST : "";

  try {
    const schemaRow = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'workspace_threads' LIMIT 1"
    ).first();
    const schemaReady = Boolean(schemaRow?.name);
    if (!schemaReady) {
      return {
        v13_workspace_enabled: false,
        mode: "off",
        cohort: "schema_not_migrated",
        canary_pct: 0,
        ai_adapter_enabled: false,
        schema_ready: false,
        config_error: false,
        fallback_mode: "classic"
      };
    }

    const settingsRes = await env.DB.prepare(
      `SELECT key, value FROM system_settings
       WHERE key IN (
         'v13_workspace_enabled',
         'v13_workspace_canary_pct',
         'v13_workspace_canary_allowlist',
         'v13_ai_adapter_enabled'
       )`
    ).all();
    const settingsMap = {};
    for (const r of settingsRes?.results || []) {
      if (r.key && typeof r.value === "string") {
        settingsMap[r.key] = r.value.trim();
      }
    }

    // Runtime system_settings.v13_workspace_enabled ('false' | 'canary' | 'true') takes immediate
    // precedence over initial deploy env default V13_WORKSPACE_ENABLED (<60s Admin Step-Up promotion
    // & rollback without Worker redeploy per DEPLOYMENT_AND_ROLLBACK_RUNBOOK.md). Dedicated
    // V13_WORKSPACE_FORCE_OFF="true" provides an optional Cloudflare env-level hard lock.
    let rawMode;
    if (envForceOff === "true" || envForceOff === "1") {
      rawMode = "false";
    } else if (settingsMap.v13_workspace_enabled !== undefined && settingsMap.v13_workspace_enabled !== "") {
      rawMode = settingsMap.v13_workspace_enabled.toLowerCase();
    } else if (envOverride !== "") {
      rawMode = envOverride;
    } else {
      rawMode = isLocalOrTestEnv(env) ? "true" : "false";
    }

    let mode = "off";
    if (rawMode === "false" || rawMode === "0") {
      mode = "off";
    } else if (rawMode === "canary") {
      mode = "canary";
    } else if (rawMode === "true" || rawMode === "1") {
      mode = "on";
    }

    let aiEnabled = false;
    if (aiEnvOverride === "false" || aiEnvOverride === "0") {
      aiEnabled = false;
    } else if (settingsMap.v13_ai_adapter_enabled !== undefined && settingsMap.v13_ai_adapter_enabled !== "") {
      const aiVal = settingsMap.v13_ai_adapter_enabled.toLowerCase();
      aiEnabled = aiVal === "true" || aiVal === "1";
    } else if (aiEnvOverride === "true" || aiEnvOverride === "1") {
      aiEnabled = true;
    }

    let enabled = false;
    let cohort = "disabled";
    let canaryPct = 0;

    if (mode === "on") {
      enabled = true;
      cohort = "all";
      canaryPct = 100;
    } else if (mode === "canary") {
      const rawPct =
        settingsMap.v13_workspace_canary_pct !== undefined && settingsMap.v13_workspace_canary_pct !== ""
          ? settingsMap.v13_workspace_canary_pct
          : envCanaryPct;
      canaryPct = 10;
      if (rawPct !== undefined && rawPct !== null && String(rawPct).trim() !== "" && Number.isFinite(Number(rawPct))) {
        canaryPct = Math.max(0, Math.min(100, Math.trunc(Number(rawPct))));
      }

      const rawAllowlist =
        settingsMap.v13_workspace_canary_allowlist !== undefined
          ? settingsMap.v13_workspace_canary_allowlist
          : envCanaryAllowlist;
      const allowlistSet = new Set(
        String(rawAllowlist || "")
          .split(",")
          .map((item) => item.trim().toLowerCase())
          .filter(Boolean)
      );

      if (!user || !user.id) {
        enabled = false;
        cohort = "unauthenticated_blocked";
      } else if (String(user.role || "").trim().toLowerCase() === "admin") {
        enabled = true;
        cohort = "internal_admin";
      } else {
        const uidLower = String(user.id || "").trim().toLowerCase();
        const emailLower = String(user.email || "").trim().toLowerCase();
        if ((uidLower && allowlistSet.has(uidLower)) || (emailLower && allowlistSet.has(emailLower))) {
          enabled = true;
          cohort = "canary_allowlist";
        } else {
          const hex = await sha256Hex(`v13_canary:${String(user.id)}`);
          const bucket = parseInt(hex.slice(0, 8), 16) % 100;
          if (bucket < canaryPct) {
            enabled = true;
            cohort = "canary_pct";
          } else {
            enabled = false;
            cohort = "canary_holdout";
          }
        }
      }
    }

    return {
      v13_workspace_enabled: enabled,
      mode,
      cohort,
      canary_pct: canaryPct,
      ai_adapter_enabled: aiEnabled,
      schema_ready: true,
      config_error: false,
      fallback_mode: enabled ? "workspace" : "classic"
    };
  } catch (err) {
    logStructured("warn", "v13.feature_flag_db_error_fail_closed", {
      code: "WORKSPACE_CONFIG_UNAVAILABLE",
      error_name: err?.name || "Error"
    });
    return {
      v13_workspace_enabled: false,
      mode: "off",
      cohort: "config_error",
      canary_pct: 0,
      ai_adapter_enabled: false,
      schema_ready: false,
      config_error: true,
      fallback_mode: "classic"
    };
  }
}

export async function ensureWorkspaceEnabledOrFallback(env, user = null) {
  const flags = await getWorkspaceFeatureFlags(env, user);
  if (!flags.v13_workspace_enabled) {
    return {
      ok: false,
      status: flags.config_error ? 503 : 403,
      code: flags.config_error ? "WORKSPACE_CONFIG_UNAVAILABLE" : "WORKSPACE_DISABLED",
      message: flags.config_error
        ? "Workspace configuration is temporarily unavailable. Continue in the classic dashboard."
        : "Conversational workspace is disabled for this account. Continue in the classic dashboard.",
      fallback_route: "/app?view=classic",
      flags
    };
  }
  return { ok: true, flags };
}

// ============================================================================
// 3. Message Envelope Formatter, Atomic Seq Allocation & Outbox Journal
// ============================================================================

export function normalizeActionDescriptor(rawAction) {
  if (!rawAction || typeof rawAction !== "object") return null;
  const confirmation = ["none", "explicit", "step_up"].includes(rawAction.confirmation)
    ? rawAction.confirmation
    : "none";
  return {
    id: String(rawAction.id || "").slice(0, 64),
    action_type: String(rawAction.action_type || "").slice(0, 64),
    entity_kind: String(rawAction.entity_kind || "account").slice(0, 64),
    entity_id: rawAction.entity_id === null || rawAction.entity_id === undefined ? null : String(rawAction.entity_id),
    expected_revision: Number.isInteger(Number(rawAction.expected_revision)) ? Number(rawAction.expected_revision) : 1,
    expires_at: rawAction.expires_at ? toIsoDateTime(rawAction.expires_at) : null,
    label: sanitizePlainText(rawAction.label || rawAction.action_type || "Open", 120),
    confirmation,
    enabled_hint: rawAction.enabled_hint === undefined ? true : Boolean(rawAction.enabled_hint)
  };
}

export function formatMessageEnvelope(row, env = {}) {
  let payload = {};
  try {
    const parsed = JSON.parse(row.payload_json || "{}");
    payload = sanitizePayloadObject(parsed, env);
  } catch {
    payload = {};
  }
  let actions = [];
  try {
    const parsedActions = JSON.parse(row.actions_json || "[]");
    if (Array.isArray(parsedActions)) {
      actions = parsedActions.slice(0, 12).map(normalizeActionDescriptor).filter(Boolean);
    }
  } catch {
    actions = [];
  }
  const envelope = {
    id: String(row.id),
    thread_id: String(row.thread_id),
    seq: Number(row.seq),
    kind: String(row.kind),
    author_kind: String(row.author_kind),
    created_at: toIsoDateTime(row.created_at),
    schema_version: Math.max(1, Number(row.schema_version || 1)),
    safe_text: sanitizePlainText(row.safe_text || "", MAX_SAFE_TEXT_LEN),
    payload,
    revision: Math.max(1, Number(row.revision || 1)),
    source_event_id: row.source_event_id ? String(row.source_event_id) : null,
    supersedes_id: row.supersedes_id ? String(row.supersedes_id) : null,
    actions
  };
  if (row.template_key) {
    envelope.template_key = String(row.template_key).slice(0, 100);
  }
  return envelope;
}

export async function ensureWorkspacePreferences(env, userId) {
  const ts = new Date().toISOString();
  await env.DB.prepare(
    `INSERT OR IGNORE INTO workspace_preferences (
      user_id, theme, reduced_motion, inspector_open, sidebar_pins_json, ai_opt_in, revision, updated_at
    ) VALUES (?, 'dark', 0, 0, '[]', 0, 1, ?)`
  )
    .bind(userId, ts)
    .run();
  const row = await env.DB.prepare("SELECT * FROM workspace_preferences WHERE user_id = ? LIMIT 1")
    .bind(userId)
    .first();
  let pins = [];
  try {
    const parsed = JSON.parse(row?.sidebar_pins_json || "[]");
    if (Array.isArray(parsed)) pins = parsed.filter((x) => typeof x === "string").slice(0, 20);
  } catch {
    pins = [];
  }
  return {
    theme: row?.theme || "dark",
    reduced_motion: Number(row?.reduced_motion || 0) === 1,
    inspector_open: Number(row?.inspector_open || 0) === 1,
    sidebar_pins: pins,
    ai_opt_in: Number(row?.ai_opt_in || 0) === 1,
    revision: Number(row?.revision || 1),
    updated_at: toIsoDateTime(row?.updated_at, ts)
  };
}

export async function ensureThread(
  env,
  userId,
  { kind, scopeId, title, subtitle = "", statusLabel = "" }
) {
  const ts = new Date().toISOString();
  const safeTitle = sanitizePlainText(title || "Workspace", 200) || "Workspace";
  const safeSubtitle = sanitizePlainText(subtitle || "", 300);
  const safeStatus = sanitizePlainText(statusLabel || "", 120);
  const candidateId = randomId("wth");

  await env.DB.prepare(
    `INSERT OR IGNORE INTO workspace_threads (
      id, user_id, kind, scope_id, title, subtitle, status_label,
      revision, last_seq, last_activity_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?, ?)`
  )
    .bind(candidateId, userId, kind, scopeId, safeTitle, safeSubtitle, safeStatus, ts, ts, ts)
    .run();

  const row = await env.DB.prepare(
    "SELECT * FROM workspace_threads WHERE user_id = ? AND kind = ? AND scope_id = ? LIMIT 1"
  )
    .bind(userId, kind, scopeId)
    .first();

  if (
    row &&
    (row.title !== safeTitle || row.subtitle !== safeSubtitle || (safeStatus && row.status_label !== safeStatus))
  ) {
    await env.DB.prepare(
      `UPDATE workspace_threads
         SET title = ?, subtitle = ?, status_label = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`
    )
      .bind(safeTitle, safeSubtitle, safeStatus || row.status_label, ts, row.id, userId)
      .run();
    row.title = safeTitle;
    row.subtitle = safeSubtitle;
    if (safeStatus) row.status_label = safeStatus;
    row.updated_at = ts;
  }

  return row;
}

/**
 * Append a durable monotonic event to `workspace_events` with strict per-user dedup.
 * Race-safe under 20-parallel x 3 concurrency via UNIQUE(user_id, dedup_key).
 */
export async function appendWorkspaceEvent(
  env,
  userId,
  {
    threadId = null,
    sourceKind,
    sourceId,
    sourceRevision = 1,
    eventType,
    payload = {},
    dedupKey,
    createdAt = null
  }
) {
  const ts = toIsoDateTime(createdAt || new Date().toISOString());
  const cleanPayload = sanitizePayloadObject(payload, env);
  let payloadJson = JSON.stringify(cleanPayload);
  if (byteLength(payloadJson) > MAX_PAYLOAD_JSON_BYTES) {
    payloadJson = JSON.stringify({ truncated: true, summary: sanitizePlainText(cleanPayload.summary || "", 512) });
  }
  const eventId = randomId("wev");
  const safeDedup = String(dedupKey).slice(0, 240);

  const insertRes = await env.DB.prepare(
    `INSERT OR IGNORE INTO workspace_events (
      id, user_id, thread_id, source_kind, source_id, source_revision,
      event_type, payload_json, dedup_key, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      eventId,
      userId,
      threadId,
      String(sourceKind).slice(0, 64),
      String(sourceId).slice(0, 160),
      Math.max(1, Number(sourceRevision || 1)),
      String(eventType).slice(0, 80),
      payloadJson,
      safeDedup,
      ts
    )
    .run();

  const row = await env.DB.prepare(
    "SELECT * FROM workspace_events WHERE user_id = ? AND dedup_key = ? LIMIT 1"
  )
    .bind(userId, safeDedup)
    .first();

  return {
    inserted: Number(insertRes?.meta?.changes || 0) > 0,
    event: row
  };
}

/**
 * Append a message envelope with atomic race-free `seq` allocation on `workspace_threads.last_seq`.
 * Zero `MAX(seq)+1` race; idempotent on `(thread_id, client_message_id)` and
 * `(thread_id, source_event_id, template_key)`.
 */
export async function appendWorkspaceMessage(
  env,
  userId,
  threadId,
  {
    kind,
    authorKind,
    schemaVersion = WORKSPACE_SCHEMA_VERSION,
    templateKey = null,
    safeText = "",
    payload = {},
    actions = [],
    sourceEventId = null,
    supersedesId = null,
    clientMessageId = null,
    createdAt = null
  }
) {
  // 1. Pre-check dedup keys before allocating seq
  if (clientMessageId) {
    const existing = await env.DB.prepare(
      "SELECT * FROM workspace_messages WHERE thread_id = ? AND user_id = ? AND client_message_id = ? LIMIT 1"
    )
      .bind(threadId, userId, clientMessageId)
      .first();
    if (existing) {
      return { inserted: false, message: formatMessageEnvelope(existing, env) };
    }
  }
  if (sourceEventId && templateKey) {
    const existing = await env.DB.prepare(
      "SELECT * FROM workspace_messages WHERE thread_id = ? AND user_id = ? AND source_event_id = ? AND template_key = ? LIMIT 1"
    )
      .bind(threadId, userId, sourceEventId, templateKey)
      .first();
    if (existing) {
      return { inserted: false, message: formatMessageEnvelope(existing, env) };
    }
  }

  const nowWallIso = new Date().toISOString();
  const ts = toIsoDateTime(createdAt || nowWallIso, nowWallIso);
  const cleanText = sanitizePlainText(safeText, MAX_SAFE_TEXT_LEN);
  const cleanPayload = sanitizePayloadObject(payload, env);
  let payloadJson = JSON.stringify(cleanPayload);
  if (byteLength(payloadJson) > MAX_PAYLOAD_JSON_BYTES) {
    payloadJson = JSON.stringify({ truncated: true });
  }
  const cleanActions = Array.isArray(actions)
    ? actions.slice(0, 12).map(normalizeActionDescriptor).filter(Boolean)
    : [];
  const actionsJson = JSON.stringify(cleanActions);
  const msgId = randomId("wmsg");

  // 2. Atomic seq allocation via conditional increment RETURNING last_seq
  //    (monotonic last_activity_at prevents historical domain projections from regressing thread sort order)
  const seqRow = await env.DB.prepare(
    `UPDATE workspace_threads
       SET last_seq = last_seq + 1,
           revision = revision + 1,
           last_activity_at = CASE
             WHEN last_activity_at IS NOT NULL AND julianday(last_activity_at) > julianday(?)
             THEN last_activity_at
             ELSE ?
           END,
           updated_at = ?
     WHERE id = ? AND user_id = ?
     RETURNING last_seq`
  )
    .bind(ts, ts, nowWallIso, threadId, userId)
    .first();

  if (!seqRow || !Number.isInteger(Number(seqRow.last_seq))) {
    throw new Error("THREAD_NOT_FOUND_OR_UNAUTHORIZED");
  }
  const allocatedSeq = Number(seqRow.last_seq);

  try {
    await env.DB.prepare(
      `INSERT INTO workspace_messages (
        id, user_id, thread_id, seq, kind, author_kind, schema_version,
        template_key, safe_text, payload_json, actions_json,
        source_event_id, supersedes_id, client_message_id, revision, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    )
      .bind(
        msgId,
        userId,
        threadId,
        allocatedSeq,
        String(kind).slice(0, 64),
        String(authorKind),
        Math.max(1, Number(schemaVersion || 1)),
        templateKey ? String(templateKey).slice(0, 100) : null,
        cleanText,
        payloadJson,
        actionsJson,
        sourceEventId ? String(sourceEventId) : null,
        supersedesId ? String(supersedesId) : null,
        clientMessageId ? String(clientMessageId).slice(0, 128) : null,
        ts
      )
      .run();

    const saved = await env.DB.prepare("SELECT * FROM workspace_messages WHERE id = ? LIMIT 1")
      .bind(msgId)
      .first();
    return { inserted: true, message: formatMessageEnvelope(saved, env) };
  } catch (err) {
    // Concurrent dedup race: fetch canonical winning row
    if (String(err?.message || "").toLowerCase().includes("unique")) {
      if (clientMessageId) {
        const winner = await env.DB.prepare(
          "SELECT * FROM workspace_messages WHERE thread_id = ? AND user_id = ? AND client_message_id = ? LIMIT 1"
        )
          .bind(threadId, userId, clientMessageId)
          .first();
        if (winner) return { inserted: false, message: formatMessageEnvelope(winner, env) };
      }
      if (sourceEventId && templateKey) {
        const winner = await env.DB.prepare(
          "SELECT * FROM workspace_messages WHERE thread_id = ? AND user_id = ? AND source_event_id = ? AND template_key = ? LIMIT 1"
        )
          .bind(threadId, userId, sourceEventId, templateKey)
          .first();
        if (winner) return { inserted: false, message: formatMessageEnvelope(winner, env) };
      }
    }
    throw err;
  }
}

// ============================================================================
// 4. Authoritative Domain Reconciliation & Outbox Projector
// ============================================================================

function formatMoneyUsd(cents, currency = "USD") {
  const amount = Number(cents || 0) / 100;
  return `$${amount.toFixed(2)} ${String(currency || "USD").toUpperCase()}`;
}

function humanOrderStatusLabel(order) {
  const hold = String(order.refund_hold_state || "none");
  const life = String(order.lifecycle_state || order.status || "pending");
  if (hold === "disputed" || life === "disputed") return "Dispute under review";
  if (hold === "refund_pending") return "Refund review in progress";
  if (hold === "refunded" || life === "refunded") return "Refunded";
  if (hold === "partially_refunded" || life === "partially_refunded") return "Partially refunded";
  if (life === "review_required" || hold === "review_required" || life === "paid_ungranted") {
    return "Under payment review";
  }
  if (life === "paid" || life === "fulfilled") return "Paid";
  if (life === "cancelled" || life === "canceled" || life === "failed" || life === "expired") {
    return "Payment not completed";
  }
  return "Checking payment";
}

function humanCampaignStatusLabel(c) {
  const delivery = String(c.delivery_state || "");
  const setup = String(c.setup_state || "");
  const st = String(c.status || "");
  if (delivery === "completed" || delivery === "service_window_ended" || st === "completed") return "Completed";
  if (delivery === "ongoing" || delivery === "in_service" || st === "active") return "Active testing";
  if (delivery === "paused" || st === "paused") return "Paused";
  if (setup === "attested" || setup === "ready_for_recruitment" || delivery === "recruiting") return "Waiting for testers";
  return "Setup required";
}

/**
 * Reconciles authoritative domain records into durable `workspace_events` and
 * `workspace_messages` idempotently. Never drops partial failure flags and
 * never limits QA runs to 30 or webhook deliveries to 20 (V13-129, V13-133).
 */
export async function reconcileWorkspaceForUser(env, user, { includeWelcome = true, nowIso = null } = {}) {
  const userId = user.id;
  const degradedSources = [];
  let projectedEvents = 0;
  let projectedMessages = 0;

  // Enforce O02 180-day event/message retention boundary during projection so historical (>180d)
  // domain rows remain 100% available for threads & next_action without causing infinite 6h prune/re-insert churn.
  const rawClock = nowIso || env?.V13_RETENTION_NOW_ISO || null;
  const parsedNow = rawClock ? Date.parse(toIsoDateTime(rawClock, "")) : Date.now();
  const reconcileNowMs = Number.isFinite(parsedNow) ? parsedNow : Date.now();
  const eventCutoffMs = reconcileNowMs - WORKSPACE_EVENT_RETENTION_DAYS * 86400 * 1000;
  const messageCutoffMs = reconcileNowMs - WORKSPACE_MESSAGE_RETENTION_DAYS * 86400 * 1000;

  const isWithinEventRetention = (tsVal) => {
    if (!tsVal) return true;
    const ms = Date.parse(toIsoDateTime(tsVal, ""));
    return !Number.isFinite(ms) || ms >= eventCutoffMs;
  };
  const isWithinMessageRetention = (tsVal) => {
    if (!tsVal) return true;
    const ms = Date.parse(toIsoDateTime(tsVal, ""));
    return !Number.isFinite(ms) || ms >= messageCutoffMs;
  };

  // Test hook for V13-132 (projector failure isolation after committed payment)
  if (env?.__V13_FAIL_PROJECTOR === true) {
    return {
      ok: false,
      partial: true,
      degraded_sources: ["projector_fault_injected"],
      accountThread: null,
      projected_events: 0,
      projected_messages: 0,
      next_action: null
    };
  }

  const accountThread = await ensureThread(env, userId, {
    kind: "account_guide",
    scopeId: "account",
    title: "GOO Assistant",
    subtitle: "Workspace guide",
    statusLabel: "Ready"
  });

  let orders = [];
  let entitlements = [];
  let bindings = [];
  let campaigns = [];

  // 1. Payment Orders (purchase_first_v1 + legacy)
  try {
    const res = await env.DB.prepare(
      `SELECT id, plan_tier, amount_cents, amount_usd, currency, status, lifecycle_state,
              order_flow, refund_hold_state, order_revision, created_at, paid_at
       FROM payment_orders
       WHERE user_id = ?
       ORDER BY created_at ASC, id ASC`
    )
      .bind(userId)
      .all();
    orders = res.results || [];
    for (const o of orders) {
      const amountCents =
        o.amount_cents !== null && o.amount_cents !== undefined
          ? Number(o.amount_cents)
          : Math.round(Number(o.amount_usd || 0) * 100);
      const life = String(o.lifecycle_state || o.status || "pending");
      const hold = String(o.refund_hold_state || "none");
      const rev = Math.max(1, Number(o.order_revision || 1));
      const dedupKey = `order:${o.id}:rev:${rev}:${life}:${hold}`;
      const orderEvTs = o.paid_at || o.created_at;
      if (isWithinEventRetention(orderEvTs)) {
        const evRes = await appendWorkspaceEvent(env, userId, {
          threadId: accountThread.id,
          sourceKind: "payment_order",
          sourceId: o.id,
          sourceRevision: rev,
          eventType: `order.${life}`,
          dedupKey,
          createdAt: orderEvTs,
          payload: {
            order_id: o.id,
            plan_tier: o.plan_tier,
            amount_cents: amountCents,
            currency: o.currency || "USD",
            lifecycle_state: life,
            refund_hold_state: hold,
            status_label: humanOrderStatusLabel(o)
          }
        });
        if (evRes.inserted) projectedEvents += 1;
      }

      if (life === "paid" && hold === "none") {
        const paidMsgTs = o.paid_at || o.created_at;
        if (isWithinMessageRetention(paidMsgTs)) {
          const msgRes = await appendWorkspaceMessage(env, userId, accountThread.id, {
            kind: "order_receipt",
            authorKind: "system",
            templateKey: "M21_order_receipt_v1",
            sourceEventId: `order_paid:${o.id}`,
            safeText: `Payment verified for ${String(o.plan_tier || "plan")} (${formatMoneyUsd(amountCents, o.currency)}). Order reference: ${o.id}.`,
            payload: {
              order_id: o.id,
              plan_tier: o.plan_tier,
              amount_cents: amountCents,
              currency: o.currency || "USD",
              settled_at: toIsoDateTime(paidMsgTs),
              status_label: "Paid"
            },
            actions: [
              {
                id: "A29",
                action_type: "open_billing",
                entity_kind: "order",
                entity_id: o.id,
                expected_revision: rev,
                label: "View order",
                confirmation: "none",
                enabled_hint: true
              }
            ],
            createdAt: paidMsgTs
          });
          if (msgRes.inserted) projectedMessages += 1;
        }
      } else if (
        life === "review_required" ||
        life === "disputed" ||
        life === "paid_ungranted" ||
        hold !== "none"
      ) {
        if (isWithinMessageRetention(o.created_at)) {
          const msgRes = await appendWorkspaceMessage(env, userId, accountThread.id, {
            kind: "payment_status",
            authorKind: "system",
            templateKey: `M06_order_review_${life}_${hold}`,
            sourceEventId: `order_state:${o.id}:rev:${rev}`,
            safeText: `Order ${o.id} is ${humanOrderStatusLabel(o).toLowerCase()}. No duplicate payment is needed.`,
            payload: {
              order_id: o.id,
              plan_tier: o.plan_tier,
              amount_cents: amountCents,
              currency: o.currency || "USD",
              lifecycle_state: life,
              refund_hold_state: hold,
              status_label: humanOrderStatusLabel(o),
              review_state: true
            },
            actions: [
              {
                id: "A29",
                action_type: "open_billing",
                entity_kind: "order",
                entity_id: o.id,
                expected_revision: rev,
                label: "View order",
                confirmation: "none",
                enabled_hint: true
              }
            ],
            createdAt: o.created_at
          });
          if (msgRes.inserted) projectedMessages += 1;
        }
      } else if (["created", "pending", "checkout_pending", "pending_provider"].includes(life)) {
        if (isWithinMessageRetention(o.created_at)) {
          const msgRes = await appendWorkspaceMessage(env, userId, accountThread.id, {
            kind: "payment_status",
            authorKind: "system",
            templateKey: "M06_order_pending_v1",
            sourceEventId: `order_pending:${o.id}`,
            safeText: "We're checking your payment. You can leave this page and return later.",
            payload: {
              order_id: o.id,
              plan_tier: o.plan_tier,
              amount_cents: amountCents,
              currency: o.currency || "USD",
              lifecycle_state: life,
              status_label: "Checking payment"
            },
            actions: [
              {
                id: "A06",
                action_type: "verify_payment",
                entity_kind: "order",
                entity_id: o.id,
                expected_revision: rev,
                label: "Check payment status",
                confirmation: "none",
                enabled_hint: true
              }
            ],
            createdAt: o.created_at
          });
          if (msgRes.inserted) projectedMessages += 1;
        }
      }
    }
  } catch {
    degradedSources.push("payment_orders");
  }

  // 2. Service Entitlements
  try {
    const res = await env.DB.prepare(
      `SELECT id, order_id, source_type, plan_tier, amount_cents, currency,
              target_testers, service_days, buffer_days, state, hold_state, revision, granted_at
       FROM service_entitlements
       WHERE user_id = ?
       ORDER BY granted_at ASC, id ASC`
    )
      .bind(userId)
      .all();
    entitlements = res.results || [];
    for (const e of entitlements) {
      const rev = Math.max(1, Number(e.revision || 1));
      if (isWithinEventRetention(e.granted_at)) {
        const evRes = await appendWorkspaceEvent(env, userId, {
          threadId: accountThread.id,
          sourceKind: "service_entitlement",
          sourceId: e.id,
          sourceRevision: rev,
          eventType: `entitlement.${e.state}`,
          dedupKey: `entitlement:${e.id}:rev:${rev}:${e.state}:${e.hold_state}`,
          createdAt: e.granted_at,
          payload: {
            entitlement_id: e.id,
            order_id: e.order_id,
            plan_tier: e.plan_tier,
            target_testers: Number(e.target_testers),
            service_days: Number(e.service_days),
            buffer_days: Number(e.buffer_days || 0),
            state: e.state,
            hold_state: e.hold_state
          }
        });
        if (evRes.inserted) projectedEvents += 1;
      }

      if (e.state === "available" && e.hold_state === "none" && isWithinMessageRetention(e.granted_at)) {
        const msgRes = await appendWorkspaceMessage(env, userId, accountThread.id, {
          kind: "entitlement_ready",
          authorKind: "system",
          templateKey: "M07_entitlement_ready_v1",
          sourceEventId: `entitlement_grant:${e.id}`,
          safeText: "Your plan is ready. Connect an Android app now or later.",
          payload: {
            entitlement_id: e.id,
            order_id: e.order_id,
            plan_tier: e.plan_tier,
            target_testers: Number(e.target_testers),
            service_days: Number(e.service_days),
            buffer_days: Number(e.buffer_days || 0),
            granted_at: toIsoDateTime(e.granted_at),
            service_clock_started: false
          },
          actions: [
            {
              id: "A07",
              action_type: "connect_preview",
              entity_kind: "entitlement",
              entity_id: e.id,
              expected_revision: rev,
              label: "Connect app",
              confirmation: "none",
              enabled_hint: true
            }
          ],
          createdAt: e.granted_at
        });
        if (msgRes.inserted) projectedMessages += 1;
      }
    }
  } catch {
    degradedSources.push("service_entitlements");
  }

  // 3. Entitlement Bindings
  try {
    const res = await env.DB.prepare(
      `SELECT id, entitlement_id, order_id, campaign_id, bound_at
       FROM entitlement_bindings
       WHERE user_id = ?
       ORDER BY bound_at ASC, id ASC`
    )
      .bind(userId)
      .all();
    bindings = res.results || [];
  } catch {
    degradedSources.push("entitlement_bindings");
  }

  // 4. Campaigns & Per-Campaign Threads
  const campaignThreadMap = new Map();
  try {
    const res = await env.DB.prepare(
      `SELECT id, app_name, app_package, plan_tier, status, setup_state, delivery_state,
              payment_status, current_day, target_days, buffer_days, testers_assigned,
              testers_opted_in, google_group, play_optin_url, created_at, updated_at
       FROM campaigns
       WHERE user_id = ?
       ORDER BY created_at ASC, id ASC`
    )
      .bind(userId)
      .all();
    campaigns = res.results || [];
    for (const c of campaigns) {
      const cThread = await ensureThread(env, userId, {
        kind: "campaign",
        scopeId: c.id,
        title: c.app_name || c.app_package,
        subtitle: c.app_package,
        statusLabel: humanCampaignStatusLabel(c)
      });
      campaignThreadMap.set(c.id, cThread);

      const campaignTs = c.updated_at || c.created_at;
      if (isWithinEventRetention(campaignTs)) {
        const evRes = await appendWorkspaceEvent(env, userId, {
          threadId: cThread.id,
          sourceKind: "campaign",
          sourceId: c.id,
          sourceRevision: 1,
          eventType: `campaign.${c.delivery_state || c.status || "draft"}`,
          dedupKey: `campaign:${c.id}:${c.status}:${c.setup_state}:${c.delivery_state}`,
          createdAt: campaignTs,
          payload: {
            campaign_id: c.id,
            app_name: c.app_name,
            app_package: c.app_package,
            status_label: humanCampaignStatusLabel(c),
            setup_state: c.setup_state,
            delivery_state: c.delivery_state
          }
        });
        if (evRes.inserted) projectedEvents += 1;
      }

      const isBoundOrPaid = c.payment_status === "paid" || bindings.some((b) => b.campaign_id === c.id);
      const isCompleted =
        c.delivery_state === "completed" ||
        c.delivery_state === "service_window_ended" ||
        c.status === "completed";
      const isActive =
        !isCompleted &&
        (c.delivery_state === "ongoing" || c.delivery_state === "in_service" || c.status === "active");
      const isWaitingSetup =
        !isCompleted &&
        !isActive &&
        (c.setup_state === "attested" ||
          c.setup_state === "ready_for_recruitment" ||
          ["recruiting", "blocked_capacity", "queued", "awaiting_supply", "waiting_for_setup_review"].includes(
            String(c.delivery_state || "")
          ));

      if (isCompleted) {
        if (isWithinMessageRetention(campaignTs)) {
          const msgRes = await appendWorkspaceMessage(env, userId, cThread.id, {
            kind: "report_ready",
            authorKind: "system",
            templateKey: "M15_service_complete_v1",
            sourceEventId: `campaign_complete:${c.id}`,
            safeText: "Your service window has completed. Review your final summary report and Google Play guidance.",
            payload: {
              campaign_id: c.id,
              app_name: c.app_name,
              app_package: c.app_package,
              version: 1,
              service_days_completed: Number(c.current_day || c.target_days || 14),
              service_days_target: Number(c.target_days || 14),
              google_outcome_independent: true
            },
            actions: [
              {
                id: "A13",
                action_type: "view_report",
                entity_kind: "campaign",
                entity_id: c.id,
                expected_revision: 1,
                label: "View final report",
                confirmation: "none",
                enabled_hint: true
              },
              {
                id: "A32",
                action_type: "production_guidance",
                entity_kind: "campaign",
                entity_id: c.id,
                expected_revision: 1,
                label: "Production guidance",
                confirmation: "none",
                enabled_hint: true
              }
            ],
            createdAt: campaignTs
          });
          if (msgRes.inserted) projectedMessages += 1;
        }
      } else if (isActive || isWaitingSetup) {
        if (isWithinMessageRetention(campaignTs)) {
          let observedHumans =
            c.testers_opted_in !== null && c.testers_opted_in !== undefined && Number(c.testers_opted_in) > 0
              ? Number(c.testers_opted_in)
              : null;
          let assignedSlots = Number(c.testers_assigned || 0);
          if (observedHumans === null || assignedSlots === 0) {
            try {
              const hRes = await env.DB.prepare(
                `SELECT
                   SUM(CASE WHEN enrollment_status IN ('opted_in_verified','opted_in_reported') THEN 1 ELSE 0 END) AS opted_cnt,
                   SUM(CASE WHEN enrollment_status IN ('assigned','opted_in_verified','opted_in_reported') THEN 1 ELSE 0 END) AS assigned_cnt
                 FROM human_tester_enrollments
                 WHERE campaign_id = ?`
              )
                .bind(c.id)
                .first();
              if (hRes && Number(hRes.opted_cnt || 0) > 0 && observedHumans === null) {
                observedHumans = Number(hRes.opted_cnt);
              }
              if (hRes && Number(hRes.assigned_cnt || 0) > 0 && assignedSlots === 0) {
                assignedSlots = Number(hRes.assigned_cnt);
              }
            } catch {
              // keep safe null
            }
          }
          const dayVal =
            isActive && c.current_day !== null && c.current_day !== undefined && Number(c.current_day) > 0
              ? Number(c.current_day)
              : null;
          const msgRes = await appendWorkspaceMessage(env, userId, cThread.id, {
            kind: "testing_progress",
            authorKind: "system",
            templateKey: dayVal ? `M12_progress_day_${dayVal}` : "M12_waiting_start_v1",
            sourceEventId: dayVal ? `campaign_progress:${c.id}:day_${dayVal}` : `campaign_waiting:${c.id}`,
            safeText: dayVal
              ? "Your service is in progress. We'll show verified updates here."
              : "Your Google Play setup has been submitted. Service clock will start once review and tester assignment begin.",
            payload: {
              campaign_id: c.id,
              service_day_current: dayVal,
              service_days_target: Number(c.target_days || 14),
              buffer_days: Number(c.buffer_days || 0),
              observed_human_opt_ins: observedHumans,
              assigned_human_slots: assignedSlots > 0 ? assignedSlots : null,
              counts_toward_human_testers: true,
              google_outcome_independent: true
            },
            actions: [
              {
                id: "A12",
                action_type: "view_status",
                entity_kind: "campaign",
                entity_id: c.id,
                expected_revision: 1,
                label: dayVal ? "View results" : "View status",
                confirmation: "none",
                enabled_hint: true
              }
            ],
            createdAt: campaignTs
          });
          if (msgRes.inserted) projectedMessages += 1;
        }
      } else if (isBoundOrPaid && (!c.setup_state || ["missing", "review_required"].includes(c.setup_state))) {
        if (isWithinMessageRetention(c.created_at)) {
          const msgRes = await appendWorkspaceMessage(env, userId, cThread.id, {
            kind: "setup_checklist",
            authorKind: "assistant",
            templateKey: "M09_setup_checklist_v1",
            sourceEventId: `campaign_setup:${c.id}:${c.setup_state || "missing"}`,
            safeText: "Your app is connected. Complete the Google Play setup to continue.",
            payload: {
              campaign_id: c.id,
              app_name: c.app_name,
              app_package: c.app_package,
              google_group: c.google_group || "gootester-community@googlegroups.com",
              play_optin_url: c.play_optin_url || null,
              setup_state: c.setup_state || "not_started"
            },
            actions: [
              {
                id: "A09",
                action_type: "preflight",
                entity_kind: "campaign",
                entity_id: c.id,
                expected_revision: 1,
                label: "Check opt-in URL",
                confirmation: "explicit",
                enabled_hint: true
              },
              {
                id: "A10",
                action_type: "submit_setup",
                entity_kind: "campaign",
                entity_id: c.id,
                expected_revision: 1,
                label: "Submit setup",
                confirmation: "explicit",
                enabled_hint: true
              }
            ],
            createdAt: c.created_at
          });
          if (msgRes.inserted) projectedMessages += 1;
        }
      }
    }
  } catch {
    degradedSources.push("campaigns");
  }

  // 5. Physical QA Runs & Authorized Redacted Artifacts (NO LIMIT 30 truncation — V13-129!)
  try {
    const qaRows = await env.DB.prepare(
      `SELECT r.id, r.campaign_id, r.job_id, r.attempt_no, r.outcome, r.evidence_status,
              r.observed_package, r.observed_version_name, r.observed_version_code,
              r.ram_pss_mb, r.jank_pct, r.crash_count, r.anr_count, r.started_at, r.completed_at
       FROM qa_runs r
       JOIN campaigns c ON c.id = r.campaign_id
       WHERE c.user_id = ?
       ORDER BY COALESCE(r.completed_at, r.started_at) ASC, r.id ASC`
    )
      .bind(userId)
      .all();
    for (const r of qaRows.results || []) {
      const runTs = r.completed_at || r.started_at;
      const keepRunEvent = isWithinEventRetention(runTs);
      const keepRunMsg = isWithinMessageRetention(runTs);
      if (!keepRunEvent && !keepRunMsg) continue;

      const cThread = campaignThreadMap.get(r.campaign_id) || accountThread;
      const rev = Math.max(1, Number(r.attempt_no || 1));
      const artRows = await env.DB.prepare(
        `SELECT id, opaque_id, case_id, sha256, kind
         FROM qa_artifacts
         WHERE run_id = ? AND redacted = 1 AND artifact_status = 'present'
         ORDER BY created_at ASC, id ASC`
      )
        .bind(r.id)
        .all();
      const authorizedScreenshots = (artRows.results || [])
        .filter((a) => a.kind === "screenshot")
        .map((a) => ({
          artifact_id: a.id,
          opaque_id: a.opaque_id || null,
          case_id: a.case_id || null,
          sha256: a.sha256,
          download_url: `/api/app/artifacts/${encodeURIComponent(a.id)}/raw`
        }));

      if (keepRunEvent) {
        const evRes = await appendWorkspaceEvent(env, userId, {
          threadId: cThread.id,
          sourceKind: "qa_run",
          sourceId: r.id,
          sourceRevision: rev,
          eventType: "qa.run.observed",
          dedupKey: `qa_run:${r.id}:rev:${rev}:${r.outcome || "unknown"}:${r.evidence_status || "unknown"}`,
          createdAt: runTs,
          payload: {
            run_id: r.id,
            job_id: r.job_id,
            campaign_id: r.campaign_id,
            outcome: r.outcome || "unknown",
            evidence_status: r.evidence_status || "unknown",
            observed_package: r.observed_package || null,
            observed_version_name: r.observed_version_name || null,
            observed_version_code: r.observed_version_code ?? null,
            ram_pss_mb: r.ram_pss_mb ?? null,
            jank_pct: r.jank_pct ?? null,
            crash_count: r.crash_count ?? null,
            anr_count: r.anr_count ?? null,
            screenshots_count: authorizedScreenshots.length,
            counts_toward_human_testers: false
          }
        });
        if (evRes.inserted) projectedEvents += 1;
      }

      if (keepRunMsg) {
        const msgRes = await appendWorkspaceMessage(env, userId, cThread.id, {
          kind: "qa_run",
          authorKind: "system",
          templateKey: "M11_qa_run_v1",
          sourceEventId: `qa_run:${r.id}:rev:${rev}`,
          safeText: `Supplemental hardware QA run ${r.id} recorded (${r.outcome || "recorded"}; separate from human testers).`,
          payload: {
            run_id: r.id,
            job_id: r.job_id,
            campaign_id: r.campaign_id,
            outcome: r.outcome || "unknown",
            evidence_status: r.evidence_status || "unknown",
            observed_package: r.observed_package || null,
            observed_version_name: r.observed_version_name || null,
            observed_version_code: r.observed_version_code ?? null,
            ram_pss_mb: r.ram_pss_mb ?? null,
            jank_pct: r.jank_pct ?? null,
            crash_count: r.crash_count ?? null,
            anr_count: r.anr_count ?? null,
            counts_toward_human_testers: false
          },
          actions: [
            {
              id: "A13",
              action_type: "view_report",
              entity_kind: "campaign",
              entity_id: r.campaign_id,
              expected_revision: rev,
              label: "Open report",
              confirmation: "none",
              enabled_hint: true
            }
          ],
          createdAt: runTs
        });
        if (msgRes.inserted) projectedMessages += 1;

        if (authorizedScreenshots.length > 0) {
          const galRes = await appendWorkspaceMessage(env, userId, cThread.id, {
            kind: "gallery",
            authorKind: "system",
            templateKey: "M13_gallery_v1",
            sourceEventId: `qa_gallery:${r.id}:${authorizedScreenshots.length}`,
            safeText: `${authorizedScreenshots.length} redacted screenshot artifact${authorizedScreenshots.length === 1 ? "" : "s"} available from QA run ${r.id}.`,
            payload: {
              run_id: r.id,
              campaign_id: r.campaign_id,
              artifacts: authorizedScreenshots.slice(0, 12)
            },
            actions: [
              {
                id: "A14",
                action_type: "view_artifact",
                entity_kind: "artifact",
                entity_id: authorizedScreenshots[0].artifact_id,
                expected_revision: 1,
                label: "Open image",
                confirmation: "none",
                enabled_hint: true
              }
            ],
            createdAt: runTs
          });
          if (galRes.inserted) projectedMessages += 1;
        }
      }
    }
  } catch {
    degradedSources.push("qa_runs");
  }

  // 6. Tester Feedback
  try {
    const fbRows = await env.DB.prepare(
      `SELECT f.id, f.campaign_id, f.participant_alias, f.severity, f.category,
              f.body, f.provenance, f.status, f.observed_at, f.updated_at
       FROM v12b_tester_feedback f
       JOIN campaigns c ON c.id = f.campaign_id
       WHERE c.user_id = ? AND f.status != 'redacted'
       ORDER BY f.observed_at ASC, f.id ASC`
    )
      .bind(userId)
      .all();
    for (const f of fbRows.results || []) {
      const cThread = campaignThreadMap.get(f.campaign_id) || accountThread;
      const fbEvTs = f.updated_at || f.observed_at;
      if (isWithinEventRetention(fbEvTs)) {
        const evRes = await appendWorkspaceEvent(env, userId, {
          threadId: cThread.id,
          sourceKind: "tester_feedback",
          sourceId: f.id,
          sourceRevision: 1,
          eventType: `feedback.${f.status}`,
          dedupKey: `feedback:${f.id}:${f.status}`,
          createdAt: fbEvTs,
          payload: {
            feedback_id: f.id,
            campaign_id: f.campaign_id,
            severity: f.severity,
            category: f.category,
            status: f.status,
            provenance: f.provenance
          }
        });
        if (evRes.inserted) projectedEvents += 1;
      }

      if (isWithinMessageRetention(f.observed_at)) {
        const msgRes = await appendWorkspaceMessage(env, userId, cThread.id, {
          kind: "feedback",
          authorKind: "system",
          templateKey: `M14_feedback_${f.status}`,
          sourceEventId: `feedback:${f.id}:${f.status}`,
          safeText: `Observed ${f.severity} feedback (${f.category}) from ${f.participant_alias}: ${sanitizePlainText(f.body, 400)}`,
          payload: {
            feedback_id: f.id,
            campaign_id: f.campaign_id,
            participant_alias: f.participant_alias,
            severity: f.severity,
            category: f.category,
            status: f.status,
            provenance: f.provenance
          },
          actions: [
            {
              id: "A16",
              action_type: "resolve_feedback",
              entity_kind: "feedback",
              entity_id: f.id,
              expected_revision: 1,
              label: f.status === "resolved" ? "Resolved" : "Mark acknowledged",
              confirmation: "explicit",
              enabled_hint: f.status !== "resolved"
            }
          ],
          createdAt: f.observed_at
        });
        if (msgRes.inserted) projectedMessages += 1;
      }
    }
  } catch {
    degradedSources.push("v12b_tester_feedback");
  }

  // 7. Versioned Reports
  try {
    const repRows = await env.DB.prepare(
      `SELECT r.id, r.campaign_id, r.version, r.as_of, r.generated_at
       FROM report_versions r
       JOIN campaigns c ON c.id = r.campaign_id
       WHERE c.user_id = ?
       ORDER BY r.generated_at ASC, r.id ASC`
    )
      .bind(userId)
      .all();
    for (const r of repRows.results || []) {
      const cThread = campaignThreadMap.get(r.campaign_id) || accountThread;
      if (isWithinEventRetention(r.generated_at)) {
        const evRes = await appendWorkspaceEvent(env, userId, {
          threadId: cThread.id,
          sourceKind: "report_version",
          sourceId: r.id,
          sourceRevision: Number(r.version || 1),
          eventType: "report.ready",
          dedupKey: `report:${r.id}:v${r.version}`,
          createdAt: r.generated_at,
          payload: {
            report_id: r.id,
            campaign_id: r.campaign_id,
            version: Number(r.version)
          }
        });
        if (evRes.inserted) projectedEvents += 1;
      }

      if (isWithinMessageRetention(r.generated_at)) {
        const msgRes = await appendWorkspaceMessage(env, userId, cThread.id, {
          kind: "report_ready",
          authorKind: "system",
          templateKey: "M15_report_ready_v1",
          sourceEventId: `report:${r.id}:v${r.version}`,
          safeText: "Your report is ready to review. Google Play makes its own eligibility decision.",
          payload: {
            report_id: r.id,
            campaign_id: r.campaign_id,
            version: Number(r.version),
            as_of: toIsoDateTime(r.as_of || r.generated_at)
          },
          actions: [
            {
              id: "A13",
              action_type: "view_report",
              entity_kind: "campaign",
              entity_id: r.campaign_id,
              expected_revision: Number(r.version || 1),
              label: "View final report",
              confirmation: "none",
              enabled_hint: true
            },
            {
              id: "A32",
              action_type: "production_guidance",
              entity_kind: "campaign",
              entity_id: r.campaign_id,
              expected_revision: Number(r.version || 1),
              label: "Production guidance",
              confirmation: "none",
              enabled_hint: true
            }
          ],
          createdAt: r.generated_at
        });
        if (msgRes.inserted) projectedMessages += 1;
      }
    }
  } catch {
    degradedSources.push("report_versions");
  }

  // 8. Support Tickets & Messages (STRICTLY customer_visible ONLY — V13-176!)
  try {
    const ticketRows = await env.DB.prepare(
      `SELECT id, campaign_id, order_id, category, subject, state, created_at, updated_at
       FROM v12b_support_tickets
       WHERE user_id = ?
       ORDER BY created_at ASC, id ASC`
    )
      .bind(userId)
      .all();
    for (const t of ticketRows.results || []) {
      const sThread = await ensureThread(env, userId, {
        kind: "support",
        scopeId: t.id,
        title: t.subject || "Support request",
        subtitle: `Support · ${t.category || "general"}`,
        statusLabel: String(t.state || "open").replace(/_/g, " ")
      });
      const smRows = await env.DB.prepare(
        `SELECT id, author_role, author_alias, visibility, body, created_at
         FROM v12b_support_messages
         WHERE ticket_id = ? AND visibility = 'customer_visible'
         ORDER BY created_at ASC, id ASC`
      )
        .bind(t.id)
        .all();
      for (const sm of smRows.results || []) {
        const authorKind =
          sm.author_role === "admin"
            ? "support_agent"
            : sm.author_role === "system"
              ? "system"
              : "customer";
        const msgKind =
          sm.author_role === "admin"
            ? "support_reply"
            : sm.author_role === "system"
              ? "support_status"
              : "user_text";
        if (isWithinEventRetention(sm.created_at)) {
          const evRes = await appendWorkspaceEvent(env, userId, {
            threadId: sThread.id,
            sourceKind: "support_message",
            sourceId: sm.id,
            sourceRevision: 1,
            eventType: `support.${msgKind}`,
            dedupKey: `support_msg:${sm.id}`,
            createdAt: sm.created_at,
            payload: {
              ticket_id: t.id,
              message_id: sm.id,
              author_role: sm.author_role,
              author_alias: sm.author_alias
            }
          });
          if (evRes.inserted) projectedEvents += 1;
        }

        if (isWithinMessageRetention(sm.created_at)) {
          const msgRes = await appendWorkspaceMessage(env, userId, sThread.id, {
            kind: msgKind,
            authorKind,
            templateKey: `support_msg_${msgKind}_v1`,
            sourceEventId: `support_msg:${sm.id}`,
            safeText: sanitizePlainText(sm.body, MAX_SAFE_TEXT_LEN),
            payload: {
              ticket_id: t.id,
              support_message_id: sm.id,
              author_alias: sm.author_alias,
              author_label: sm.author_role === "admin" ? "Support team" : sm.author_role === "system" ? "System update" : "You"
            },
            createdAt: sm.created_at
          });
          if (msgRes.inserted) projectedMessages += 1;
        }
      }
    }
  } catch {
    degradedSources.push("v12b_support_tickets");
  }

  // 9. Play Track Sync Events (unbounded chronological journal within 180d retention)
  try {
    const syncRows = await env.DB.prepare(
      `SELECT s.id, s.campaign_id, s.track_name, s.google_group, s.latest_version_name,
              s.latest_version_code, s.edit_committed, s.synced_at
       FROM play_track_sync_events s
       JOIN campaigns c ON c.id = s.campaign_id
       WHERE c.user_id = ?
       ORDER BY s.synced_at ASC, s.id ASC`
    )
      .bind(userId)
      .all();
    for (const s of syncRows.results || []) {
      if (!isWithinEventRetention(s.synced_at)) continue;
      const cThread = campaignThreadMap.get(s.campaign_id) || accountThread;
      const evRes = await appendWorkspaceEvent(env, userId, {
        threadId: cThread.id,
        sourceKind: "play_track_sync",
        sourceId: s.id,
        sourceRevision: 1,
        eventType: "setup.play_track.synced",
        dedupKey: `play_sync:${s.id}`,
        createdAt: s.synced_at,
        payload: {
          sync_id: s.id,
          campaign_id: s.campaign_id,
          track_name: s.track_name,
          google_group: s.google_group,
          latest_version_name: s.latest_version_name || null,
          latest_version_code: s.latest_version_code ?? null,
          edit_committed: Number(s.edit_committed) === 1
        }
      });
      if (evRes.inserted) projectedEvents += 1;
    }
  } catch {
    degradedSources.push("play_track_sync_events");
  }

  // 10. Outbound Webhook Deliveries (NO LIMIT 20 truncation — V13-129!)
  try {
    const whRows = await env.DB.prepare(
      `SELECT d.id, d.webhook_id, d.campaign_id, d.event_type, d.http_status, d.delivery_status, d.delivered_at
       FROM webhook_deliveries d
       JOIN campaigns c ON c.id = d.campaign_id
       WHERE c.user_id = ?
       ORDER BY d.delivered_at ASC, d.id ASC`
    )
      .bind(userId)
      .all();
    for (const w of whRows.results || []) {
      if (!isWithinEventRetention(w.delivered_at)) continue;
      const cThread = campaignThreadMap.get(w.campaign_id) || accountThread;
      const evRes = await appendWorkspaceEvent(env, userId, {
        threadId: cThread.id,
        sourceKind: "webhook_delivery",
        sourceId: w.id,
        sourceRevision: 1,
        eventType: "webhook.delivery",
        dedupKey: `webhook_delivery:${w.id}`,
        createdAt: w.delivered_at,
        payload: {
          delivery_id: w.id,
          webhook_id: w.webhook_id,
          campaign_id: w.campaign_id,
          source_event_type: w.event_type,
          http_status: w.http_status ?? null,
          delivery_status: w.delivery_status
        }
      });
      if (evRes.inserted) projectedEvents += 1;
    }
  } catch {
    degradedSources.push("webhook_deliveries");
  }

  // 11. Determine Strict Priority Next Action (specs/02_PRODUCT_IA.md)
  // Priority: blocked/review order -> pending order -> unbound paid plan -> setup required -> active campaign -> completed results -> welcome
  const nextAction = computePrioritizedNextAction({
    orders,
    entitlements,
    bindings,
    campaigns,
    campaignThreadMap,
    accountThreadId: accountThread.id,
    partial: degradedSources.length > 0
  });

  // 12. First-visit welcome + live plan picker ONLY when verified empty and NOT degraded (V13-002)
  if (includeWelcome && degradedSources.length === 0 && nextAction.screen_id === "S01") {
    const welcomeMsg = await appendWorkspaceMessage(env, userId, accountThread.id, {
      kind: "welcome",
      authorKind: "system",
      templateKey: "M01_welcome_v1",
      sourceEventId: "account_bootstrap_welcome_v1",
      safeText: "Welcome to GOOtester. I'll help you set up and test your Android app.",
      payload: {
        first_visit: true,
        illustration: "v13-welcome-illustration"
      }
    });
    if (welcomeMsg.inserted) projectedMessages += 1;

    const plansRes = await getCustomerPlansV122(env, user).catch(() => null);
    if (plansRes?.ok && Array.isArray(plansRes.plans)) {
      const pickerMsg = await appendWorkspaceMessage(env, userId, accountThread.id, {
        kind: "plan_picker",
        authorKind: "assistant",
        templateKey: "M04_initial_plans_v1",
        sourceEventId: "account_bootstrap_plans_v1",
        safeText: "You don't have a testing plan yet. Choose one to get started.",
        payload: {
          plans: plansRes.plans.map((p) => {
            const isAvailable = Boolean(p.available ?? p.purchasable);
            return {
              tier: p.tier,
              name: p.name,
              amount_cents: Number(p.amount_cents),
              currency: p.currency || "USD",
              target_testers: Number(p.target_testers),
              service_days: Number(p.service_days),
              buffer_days: Number(p.buffer_days || 0),
              available: isAvailable,
              purchasable: isAvailable,
              block_reason: p.block_reason || null,
              terms_version: p.terms_version || plansRes.terms_version || "v12.2-terms-1"
            };
          }),
          terms_version: plansRes.terms_version || "v12.2-terms-1"
        },
        actions: plansRes.plans.map((p) => {
          const isAvailable = Boolean(p.available ?? p.purchasable);
          return {
            id: "A01",
            action_type: "choose_plan",
            entity_kind: "plan",
            entity_id: p.tier,
            expected_revision: 1,
            label: isAvailable ? `Choose ${p.name}` : `${p.name} unavailable`,
            confirmation: "none",
            enabled_hint: isAvailable
          };
        })
      });
      if (pickerMsg.inserted) projectedMessages += 1;
    }
  }

  return {
    ok: true,
    partial: degradedSources.length > 0,
    degraded_sources: degradedSources,
    accountThread,
    projected_events: projectedEvents,
    projected_messages: projectedMessages,
    next_action: nextAction
  };
}

function computePrioritizedNextAction({
  orders,
  entitlements,
  bindings,
  campaigns,
  campaignThreadMap,
  accountThreadId,
  partial
}) {
  if (partial) {
    return {
      priority: 0,
      screen_id: "S29",
      kind: "degraded_retry",
      label: "Retry sync",
      action_id: null,
      action_type: null,
      thread_id: accountThreadId,
      route: "/app",
      upsell: false
    };
  }

  // 1. Blocked / review / disputed / hold order
  const reviewOrder = orders.find((o) => {
    const life = String(o.lifecycle_state || o.status || "");
    const hold = String(o.refund_hold_state || "none");
    return (
      life === "review_required" ||
      life === "disputed" ||
      life === "paid_ungranted" ||
      (hold !== "none" && hold !== "refunded")
    );
  });
  if (reviewOrder) {
    return {
      priority: 1,
      screen_id: "S03",
      kind: "financial_review",
      label: "View order",
      action_id: "A29",
      action_type: "open_billing",
      entity_kind: "order",
      entity_id: reviewOrder.id,
      thread_id: accountThreadId,
      route: `/app/billing/orders/${encodeURIComponent(reviewOrder.id)}`,
      upsell: false
    };
  }

  // 2. Pending order
  const pendingOrder = orders.find((o) => {
    const life = String(o.lifecycle_state || o.status || "");
    return ["created", "pending", "checkout_pending", "pending_provider"].includes(life);
  });
  if (pendingOrder) {
    return {
      priority: 2,
      screen_id: "S02",
      kind: "pending_order",
      label: "Check payment status",
      action_id: "A06",
      action_type: "verify_payment",
      entity_kind: "order",
      entity_id: pendingOrder.id,
      thread_id: accountThreadId,
      route: `/app/checkout/return?order_id=${encodeURIComponent(pendingOrder.id)}`,
      upsell: false
    };
  }

  // 3. Unbound paid plan(s)
  const availableEntitlements = entitlements.filter(
    (e) => e.state === "available" && e.hold_state === "none"
  );
  if (availableEntitlements.length > 0) {
    const ambiguous = availableEntitlements.length > 1;
    const single = ambiguous ? null : availableEntitlements[0];
    return {
      priority: 3,
      screen_id: "S04",
      kind: "unbound_entitlement",
      label: ambiguous ? "Choose a plan to connect" : "Connect app",
      action_id: "A07",
      action_type: "connect_preview",
      entity_kind: "entitlement",
      entity_id: single ? single.id : null,
      available_entitlement_ids: availableEntitlements.map((e) => e.id),
      ambiguous_selection_required: ambiguous,
      thread_id: accountThreadId,
      route: single ? `/app/entitlements/${encodeURIComponent(single.id)}/connect` : "/app/plans/owned",
      upsell: false
    };
  }

  // 4. Bound app requiring Play setup
  const setupCampaign = campaigns.find((c) => {
    const isPaid = c.payment_status === "paid" || bindings.some((b) => b.campaign_id === c.id);
    const notDone =
      c.delivery_state !== "completed" &&
      c.delivery_state !== "service_window_ended" &&
      c.status !== "completed" &&
      c.delivery_state !== "ongoing" &&
      c.delivery_state !== "in_service" &&
      c.status !== "active";
    return isPaid && notDone && (!c.setup_state || ["missing", "review_required"].includes(c.setup_state));
  });
  if (setupCampaign) {
    return {
      priority: 4,
      screen_id: "S10",
      kind: "setup_required",
      label: "Complete Play setup",
      action_id: "A10",
      action_type: "submit_setup",
      entity_kind: "campaign",
      entity_id: setupCampaign.id,
      thread_id: campaignThreadMap.get(setupCampaign.id)?.id || accountThreadId,
      route: `/app/campaigns/${encodeURIComponent(setupCampaign.id)}/setup`,
      upsell: false
    };
  }

  // 5. Active campaign update (NEVER default upsell!)
  const activeCampaign = campaigns.find(
    (c) =>
      c.delivery_state === "ongoing" ||
      c.delivery_state === "in_service" ||
      c.status === "active" ||
      ((c.setup_state === "attested" || c.setup_state === "ready_for_recruitment" || c.delivery_state === "recruiting") &&
        c.delivery_state !== "completed" &&
        c.delivery_state !== "service_window_ended" &&
        c.status !== "completed")
  );
  if (activeCampaign) {
    const isRunning =
      activeCampaign.delivery_state === "ongoing" ||
      activeCampaign.delivery_state === "in_service" ||
      activeCampaign.status === "active";
    return {
      priority: 5,
      screen_id: isRunning ? "S13" : "S12",
      kind: isRunning ? "active_campaign" : "waiting_recruitment",
      label: isRunning ? "View results" : "View status",
      action_id: "A12",
      action_type: "view_status",
      entity_kind: "campaign",
      entity_id: activeCampaign.id,
      thread_id: campaignThreadMap.get(activeCampaign.id)?.id || accountThreadId,
      route: isRunning
        ? `/app/campaigns/${encodeURIComponent(activeCampaign.id)}/results`
        : `/app/campaigns/${encodeURIComponent(activeCampaign.id)}`,
      upsell: false
    };
  }

  // 6. Completed results (NEVER default upsell!)
  const completedCampaign = campaigns.find(
    (c) => c.delivery_state === "completed" || c.status === "completed"
  );
  if (completedCampaign) {
    return {
      priority: 6,
      screen_id: "S17",
      kind: "completed_results",
      label: "View final report",
      action_id: "A13",
      action_type: "view_report",
      entity_kind: "campaign",
      entity_id: completedCampaign.id,
      thread_id: campaignThreadMap.get(completedCampaign.id)?.id || accountThreadId,
      route: `/app/campaigns/${encodeURIComponent(completedCampaign.id)}/report`,
      upsell: false
    };
  }

  // 7. Fresh account with no plans & no apps
  return {
    priority: 7,
    screen_id: "S01",
    kind: "welcome_choose_plan",
    label: "Choose plan",
    action_id: "A01",
    action_type: "choose_plan",
    entity_kind: "plan",
    entity_id: null,
    thread_id: accountThreadId,
    route: "/app/plans",
    upsell: false
  };
}

// ============================================================================
// 5. Server Action Registry (A01..A32) + Preview / Execute / Receipt Engine
// ============================================================================

export const WORKSPACE_ACTION_REGISTRY = Object.freeze({
  A01: { id: "A01", action_type: "choose_plan", scope: "plan", confirmation: "none", mutating: true, requiresNonce: false },
  A02: { id: "A02", action_type: "refresh_quote", scope: "intent", confirmation: "explicit", mutating: true, requiresNonce: false },
  A03: { id: "A03", action_type: "start_checkout", scope: "intent", confirmation: "explicit", mutating: true, requiresNonce: true },
  A04: { id: "A04", action_type: "preview_promo", scope: "intent", confirmation: "none", mutating: false, requiresNonce: false },
  A05: { id: "A05", action_type: "redeem_promo", scope: "intent", confirmation: "explicit", mutating: true, requiresNonce: true },
  A06: { id: "A06", action_type: "verify_payment", scope: "order", confirmation: "none", mutating: false, requiresNonce: false },
  A07: { id: "A07", action_type: "connect_preview", scope: "entitlement", confirmation: "none", mutating: false, requiresNonce: false },
  A08: { id: "A08", action_type: "bind_app", scope: "entitlement", confirmation: "explicit", mutating: true, requiresNonce: true },
  A09: { id: "A09", action_type: "preflight", scope: "campaign", confirmation: "explicit", mutating: true, requiresNonce: false },
  A10: { id: "A10", action_type: "submit_setup", scope: "campaign", confirmation: "explicit", mutating: true, requiresNonce: false },
  A11: { id: "A11", action_type: "auto_sync", scope: "campaign", confirmation: "explicit", mutating: true, requiresNonce: true },
  A12: { id: "A12", action_type: "view_status", scope: "campaign", confirmation: "none", mutating: false, requiresNonce: false },
  A13: { id: "A13", action_type: "view_report", scope: "campaign", confirmation: "none", mutating: false, requiresNonce: false },
  A14: { id: "A14", action_type: "view_artifact", scope: "artifact", confirmation: "none", mutating: false, requiresNonce: false },
  A15: { id: "A15", action_type: "upload_release", scope: "campaign", confirmation: "explicit", mutating: false, requiresNonce: false },
  A16: { id: "A16", action_type: "resolve_feedback", scope: "feedback", confirmation: "explicit", mutating: true, requiresNonce: false },
  A17: { id: "A17", action_type: "request_refund", scope: "order", confirmation: "explicit", mutating: true, requiresNonce: true },
  A18: { id: "A18", action_type: "request_retest", scope: "campaign", confirmation: "explicit", mutating: true, requiresNonce: true },
  A19: { id: "A19", action_type: "create_support", scope: "ticket", confirmation: "explicit", mutating: true, requiresNonce: false },
  A20: { id: "A20", action_type: "reply_support", scope: "ticket", confirmation: "explicit", mutating: true, requiresNonce: false },
  A21: { id: "A21", action_type: "open_integration", scope: "campaign", confirmation: "none", mutating: false, requiresNonce: false },
  A22: { id: "A22", action_type: "create_key", scope: "account", confirmation: "step_up", mutating: true, requiresNonce: true },
  A23: { id: "A23", action_type: "revoke_key", scope: "key", confirmation: "step_up", mutating: true, requiresNonce: true },
  A24: { id: "A24", action_type: "pair_agent", scope: "campaign", confirmation: "explicit", mutating: true, requiresNonce: true },
  A25: { id: "A25", action_type: "configure_webhook", scope: "campaign", confirmation: "explicit", mutating: true, requiresNonce: true },
  A26: { id: "A26", action_type: "set_theme", scope: "account", confirmation: "none", mutating: true, requiresNonce: false },
  A27: { id: "A27", action_type: "mark_read", scope: "thread", confirmation: "none", mutating: true, requiresNonce: false },
  A28: { id: "A28", action_type: "send_command", scope: "thread", confirmation: "none", mutating: true, requiresNonce: false },
  A29: {
    id: "A29",
    action_type: "open_billing",
    scope: "account",
    allowedScopes: ["account", "order"],
    confirmation: "none",
    mutating: false,
    requiresNonce: false
  },
  A30: { id: "A30", action_type: "logout", scope: "account", confirmation: "none", mutating: true, requiresNonce: false },
  A31: { id: "A31", action_type: "download_report", scope: "campaign", confirmation: "explicit", mutating: false, requiresNonce: false },
  A32: { id: "A32", action_type: "production_guidance", scope: "campaign", confirmation: "none", mutating: false, requiresNonce: false }
});

const ACTION_BY_TYPE = Object.freeze(
  Object.fromEntries(Object.values(WORKSPACE_ACTION_REGISTRY).map((a) => [a.action_type, a]))
);

function resolveActionSpec(actionId, actionType) {
  const byId = actionId ? WORKSPACE_ACTION_REGISTRY[String(actionId).trim().toUpperCase()] : null;
  const byType = actionType ? ACTION_BY_TYPE[String(actionType).trim()] : null;
  if (byId && byType && byId.id !== byType.id) {
    return null; // Tampered mismatch between action_id and action_type!
  }
  return byId || byType || null;
}

function resolveEffectiveActionScope(spec, requestedEntityKind, entityId) {
  const allowed = Array.isArray(spec.allowedScopes) ? spec.allowedScopes : [spec.scope];
  const reqKind = requestedEntityKind ? String(requestedEntityKind).trim() : "";
  if (reqKind && !allowed.includes(reqKind)) {
    return {
      ok: false,
      status: 422,
      code: "ACTION_ENTITY_MISMATCH",
      message: "Entity kind does not match registered action scope."
    };
  }
  const hasEntityId = entityId !== undefined && entityId !== null && String(entityId).trim().length > 0;
  if (spec.id === "A29" && (reqKind === "order" || hasEntityId)) {
    return { ok: true, scope: "order" };
  }
  return { ok: true, scope: reqKind || spec.scope };
}

async function resolveCurrentEntityState(env, user, scope, entityId) {
  const id = entityId ? String(entityId).trim() : "";
  if (scope === "plan" || scope === "account" || scope === "ticket") {
    if (scope === "account") {
      const prefs = await ensureWorkspacePreferences(env, user.id);
      return { ok: true, revision: prefs.revision, entity: { user_id: user.id } };
    }
    if (scope === "ticket" && id) {
      const ticket = await env.DB.prepare("SELECT * FROM v12b_support_tickets WHERE id = ? LIMIT 1")
        .bind(id)
        .first();
      if (!ticket || ticket.user_id !== user.id) {
        return { ok: false, status: 404, code: "TICKET_NOT_FOUND", message: "Support ticket not found." };
      }
      return { ok: true, revision: 1, entity: ticket };
    }
    return { ok: true, revision: 1, entity: { id: id || null } };
  }
  if (scope === "intent") {
    if (!id) return { ok: false, status: 422, code: "INTENT_ID_REQUIRED", message: "Purchase intent ID is required." };
    const row = await env.DB.prepare("SELECT * FROM purchase_intents WHERE id = ? LIMIT 1").bind(id).first();
    if (!row || row.user_id !== user.id) {
      return { ok: false, status: 404, code: "INTENT_NOT_FOUND", message: "Purchase intent not found." };
    }
    return { ok: true, revision: Number(row.revision || 1), entity: row };
  }
  if (scope === "order") {
    if (!id) return { ok: false, status: 422, code: "ORDER_ID_REQUIRED", message: "Order ID is required." };
    const row = await env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? LIMIT 1").bind(id).first();
    if (!row || row.user_id !== user.id) {
      return { ok: false, status: 404, code: "ORDER_NOT_FOUND", message: "Order not found." };
    }
    return { ok: true, revision: Number(row.order_revision || 1), entity: row };
  }
  if (scope === "entitlement") {
    if (!id) return { ok: false, status: 422, code: "ENTITLEMENT_ID_REQUIRED", message: "Entitlement ID is required." };
    const row = await env.DB.prepare("SELECT * FROM service_entitlements WHERE id = ? LIMIT 1").bind(id).first();
    if (!row || row.user_id !== user.id) {
      return { ok: false, status: 404, code: "ENTITLEMENT_NOT_FOUND", message: "Purchased plan not found." };
    }
    return { ok: true, revision: Number(row.revision || 1), entity: row };
  }
  if (scope === "campaign") {
    if (!id) return { ok: false, status: 422, code: "CAMPAIGN_ID_REQUIRED", message: "Campaign ID is required." };
    const row = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1").bind(id).first();
    if (!row || row.user_id !== user.id) {
      return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", message: "Campaign not found." };
    }
    return { ok: true, revision: 1, entity: row };
  }
  if (scope === "feedback") {
    if (!id) return { ok: false, status: 422, code: "FEEDBACK_ID_REQUIRED", message: "Feedback ID is required." };
    const row = await env.DB.prepare(
      `SELECT f.*, c.user_id FROM v12b_tester_feedback f JOIN campaigns c ON c.id = f.campaign_id WHERE f.id = ? LIMIT 1`
    )
      .bind(id)
      .first();
    if (!row || row.user_id !== user.id) {
      return { ok: false, status: 404, code: "FEEDBACK_NOT_FOUND", message: "Feedback item not found." };
    }
    return { ok: true, revision: 1, entity: row };
  }
  if (scope === "artifact") {
    if (!id) return { ok: false, status: 422, code: "ARTIFACT_ID_REQUIRED", message: "Artifact ID is required." };
    const row = await env.DB.prepare(
      `SELECT a.*, r.campaign_id, c.user_id
       FROM qa_artifacts a
       JOIN qa_runs r ON r.id = a.run_id
       JOIN campaigns c ON c.id = r.campaign_id
       WHERE a.id = ? LIMIT 1`
    )
      .bind(id)
      .first();
    if (!row || row.user_id !== user.id) {
      return { ok: false, status: 404, code: "ARTIFACT_NOT_FOUND", message: "Artifact not found." };
    }
    return { ok: true, revision: 1, entity: row };
  }
  if (scope === "thread") {
    if (!id) return { ok: false, status: 422, code: "THREAD_ID_REQUIRED", message: "Thread ID is required." };
    const row = await env.DB.prepare("SELECT * FROM workspace_threads WHERE id = ? LIMIT 1").bind(id).first();
    if (!row || row.user_id !== user.id) {
      return { ok: false, status: 404, code: "THREAD_NOT_FOUND", message: "Thread not found." };
    }
    return { ok: true, revision: Number(row.revision || 1), entity: row };
  }
  if (scope === "key") {
    if (!id) return { ok: false, status: 422, code: "API_KEY_ID_REQUIRED", message: "API key ID is required." };
    const row = await env.DB.prepare("SELECT * FROM api_keys WHERE id = ? LIMIT 1").bind(id).first();
    if (!row || row.user_id !== user.id) {
      return { ok: false, status: 404, code: "API_KEY_NOT_FOUND", message: "API key not found." };
    }
    return { ok: true, revision: 1, entity: row };
  }
  return { ok: false, status: 422, code: "UNKNOWN_ENTITY_SCOPE", message: "Unsupported action entity scope." };
}

function formatReceiptDto(row) {
  let result = null;
  try {
    result = row.result_json ? JSON.parse(row.result_json) : null;
  } catch {
    result = null;
  }
  return {
    id: row.id,
    thread_id: row.thread_id || null,
    action_id: row.action_id,
    action_type: row.action_type,
    entity_kind: row.entity_kind,
    entity_id: row.entity_id || null,
    request_key: row.request_key,
    state: row.state,
    expected_revision: Number(row.expected_revision || 1),
    confirmation_mode: row.confirmation_mode,
    result,
    error_code: row.error_code || null,
    error_message: row.error_message || null,
    expires_at: row.expires_at ? toIsoDateTime(row.expires_at) : null,
    revision: Number(row.revision || 1),
    created_at: toIsoDateTime(row.created_at),
    updated_at: toIsoDateTime(row.updated_at)
  };
}

/**
 * W06: POST /api/app/workspace/actions/preview
 * Read-only validation returning authoritative entity revision, eligibility,
 * confirmation requirements, and single-use confirmation_nonce (zero domain mutation).
 */
export async function handleWorkspaceActionPreview(env, user, body = {}, ctx = {}) {
  const verified = requireVerifiedCustomer(user);
  if (!verified.ok) return verified;
  const gate = await ensureWorkspaceEnabledOrFallback(env, user);
  if (!gate.ok) return gate;

  // Enforce session-derived tenant only (I01 / V13-151)
  if (body?.user_id && String(body.user_id) !== user.id) {
    return { ok: false, status: 403, code: "TENANT_SCOPE_VIOLATION", message: "Action scope must belong to the signed-in account." };
  }

  const spec = resolveActionSpec(body?.action_id, body?.action_type);
  if (!spec) {
    return { ok: false, status: 422, code: "INVALID_ACTION", message: "Unknown or mismatched workspace action." };
  }
  const entityId = body?.entity_id !== undefined && body?.entity_id !== null ? String(body.entity_id).trim() || null : null;
  const scopeRes = resolveEffectiveActionScope(spec, body?.entity_kind, entityId);
  if (!scopeRes.ok) return scopeRes;
  const effectiveScope = scopeRes.scope;

  // Secret scan input payload EXCEPT ephemeral Play Auto-Sync (A11 uses dedicated secure form)
  const payload = body?.payload && typeof body.payload === "object" ? body.payload : {};
  if (spec.id !== "A11") {
    const secCheck = scanForSecretMaterial(payload);
    if (secCheck.hasSecret) {
      return {
        ok: false,
        status: 422,
        code: "SECRET_MATERIAL_REJECTED",
        message: "Sensitive credential or payment card data is not permitted in workspace actions."
      };
    }
  }

  const entityCheck = await resolveCurrentEntityState(env, user, effectiveScope, entityId);
  if (!entityCheck.ok) return entityCheck;

  let threadId = body?.thread_id ? String(body.thread_id).trim() : null;
  if (threadId) {
    const thr = await env.DB.prepare("SELECT id FROM workspace_threads WHERE id = ? AND user_id = ? LIMIT 1")
      .bind(threadId, user.id)
      .first();
    if (!thr) return { ok: false, status: 404, code: "THREAD_NOT_FOUND", message: "Thread not found." };
  }

  // Build safe read-only preview summary
  let previewSummary = {
    action_id: spec.id,
    action_type: spec.action_type,
    entity_kind: effectiveScope,
    entity_id: entityId,
    current_revision: entityCheck.revision,
    eligible: true,
    block_reason: null
  };

  if (spec.id === "A04") {
    const promoRes = await previewUnboundPromoV122(env, user, {
      intent_id: entityId || payload.intent_id,
      code: payload.code
    });
    if (!promoRes.ok) return promoRes;
    previewSummary = { ...previewSummary, promo_preview: promoRes };
  } else if (spec.id === "A07") {
    const entRes = await getCustomerEntitlementDetailV122(env, user, entityId);
    if (!entRes.ok) return entRes;
    const ent = entRes.entitlement || entityCheck.entity;
    previewSummary = {
      ...previewSummary,
      entitlement: ent,
      eligible: ent.state === "available" && ent.hold_state === "none",
      block_reason: ent.hold_state !== "none" ? `Entitlement is currently on hold (${ent.hold_state}).` : ent.state !== "available" ? `Entitlement is already ${ent.state}.` : null
    };
  } else if (spec.id === "A03" || spec.id === "A05") {
    const intent = entityCheck.entity;
    const expired = Date.parse(intent.expires_at) <= Date.now();
    previewSummary = {
      ...previewSummary,
      intent_id: intent.id,
      plan_tier: intent.plan_tier,
      amount_cents: Number(intent.amount_cents),
      currency: intent.currency || "USD",
      terms_version: intent.terms_version,
      expires_at: toIsoDateTime(intent.expires_at),
      eligible: intent.status === "open" && !expired,
      block_reason: expired ? "Quote expired; refresh quote before continuing." : intent.status !== "open" ? `Purchase intent is ${intent.status}.` : null
    };
  } else if (spec.id === "A08") {
    const ent = entityCheck.entity;
    previewSummary = {
      ...previewSummary,
      entitlement_id: ent.id,
      plan_tier: ent.plan_tier,
      eligible: ent.state === "available" && ent.hold_state === "none",
      block_reason:
        ent.hold_state !== "none"
          ? `Entitlement on hold (${ent.hold_state})`
          : ent.state !== "available"
            ? `Entitlement is ${ent.state}`
            : null,
      package_immutable_notice: "Android package ID becomes immutable once bound to this plan."
    };
  }

  let confirmationNonce = null;
  let expiresAt = null;
  let previewReceiptId = null;

  if (spec.requiresNonce || spec.confirmation !== "none") {
    confirmationNonce = randomId("cnonce");
    previewReceiptId = randomId("wact");
    const ts = new Date().toISOString();
    expiresAt = new Date(Date.now() + CONFIRMATION_NONCE_TTL_MS).toISOString();
    const digest = await sha256Hex(
      stableCanonicalJson({
        action_id: spec.id,
        entity_kind: effectiveScope,
        entity_id: entityId || null,
        expected_revision: entityCheck.revision
      })
    );
    await env.DB.prepare(
      `INSERT INTO workspace_action_receipts (
        id, user_id, thread_id, action_id, action_type, entity_kind, entity_id,
        request_key, payload_digest, state, expected_revision,
        confirmation_mode, confirmation_nonce, expires_at, revision, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'review', ?, ?, ?, ?, 1, ?, ?)`
    )
      .bind(
        previewReceiptId,
        user.id,
        threadId,
        spec.id,
        spec.action_type,
        effectiveScope,
        entityId ? String(entityId) : null,
        `preview_${confirmationNonce}`,
        digest,
        entityCheck.revision,
        spec.confirmation,
        confirmationNonce,
        expiresAt,
        ts,
        ts
      )
      .run();
  }

  return {
    ok: true,
    status: 200,
    as_of: new Date().toISOString(),
    schema_version: WORKSPACE_SCHEMA_VERSION,
    preview: {
      ...previewSummary,
      confirmation_mode: spec.confirmation,
      confirmation_required: spec.confirmation !== "none",
      confirmation_nonce: confirmationNonce,
      preview_receipt_id: previewReceiptId,
      expires_at: expiresAt,
      expected_revision: entityCheck.revision
    }
  };
}

/**
 * W07: POST /api/app/workspace/actions/execute
 * Authoritative action dispatch with revision fencing, single-use confirmation nonces,
 * idempotent workspace_action_receipts, and direct delegation to V12 domain engines.
 */
export async function handleWorkspaceActionExecute(env, user, body = {}, ctx = {}) {
  const verified = requireVerifiedCustomer(user);
  if (!verified.ok) return verified;
  const gate = await ensureWorkspaceEnabledOrFallback(env, user);
  if (!gate.ok) return gate;

  // Enforce session-derived tenant only (I01 / V13-151)
  if (body?.user_id && String(body.user_id) !== user.id) {
    return {
      ok: false,
      status: 403,
      code: "TENANT_SCOPE_VIOLATION",
      message: "Action execution cannot target another tenant."
    };
  }

  const spec = resolveActionSpec(body?.action_id, body?.action_type);
  if (!spec) {
    return { ok: false, status: 422, code: "INVALID_ACTION", message: "Unknown or mismatched workspace action." };
  }
  const entityId = body?.entity_id !== undefined && body?.entity_id !== null ? String(body.entity_id).trim() || null : null;
  const scopeRes = resolveEffectiveActionScope(spec, body?.entity_kind, entityId);
  if (!scopeRes.ok) return scopeRes;
  const effectiveScope = scopeRes.scope;

  const payload = body?.payload && typeof body.payload === "object" ? body.payload : {};

  // Reject secret material before persistence/logging (except A11 ephemeral Play Auto-Sync)
  if (spec.id !== "A11") {
    const secCheck = scanForSecretMaterial(payload);
    if (secCheck.hasSecret) {
      logStructured("warn", "v13.secret_material_rejected", {
        request_id: ctx.requestId || generateRequestId(),
        category: secCheck.category,
        action_id: spec.id
      });
      return {
        ok: false,
        status: 422,
        code: "SECRET_MATERIAL_REJECTED",
        message: "Sensitive credential or payment card data cannot be submitted here."
      };
    }
  }

  const requestKey = String(body?.request_key || ctx.idempotencyKey || randomId("wreq")).trim().slice(0, 160);
  const safePayloadForDigest = spec.id === "A11" ? { campaign_id: entityId, sync: true } : payload;
  const payloadDigest = await sha256Hex(
    stableCanonicalJson({
      action_id: spec.id,
      action_type: spec.action_type,
      entity_kind: effectiveScope,
      entity_id: entityId,
      payload: safePayloadForDigest
    })
  );

  // 1. Check idempotent receipt replay BEFORE mutating anything
  const existingReceipt = await env.DB.prepare(
    "SELECT * FROM workspace_action_receipts WHERE user_id = ? AND request_key = ? LIMIT 1"
  )
    .bind(user.id, requestKey)
    .first();

  if (existingReceipt) {
    if (existingReceipt.payload_digest !== payloadDigest) {
      return {
        ok: false,
        status: 409,
        code: "IDEMPOTENCY_CONFLICT",
        message: "This request key was already used with a different action payload."
      };
    }
    return {
      ok: existingReceipt.state === "succeeded" || existingReceipt.state === "pending_external" || existingReceipt.state === "reconciling",
      status: existingReceipt.state === "rejected" ? 422 : existingReceipt.state === "failed" ? 500 : 200,
      idempotent_replay: true,
      code: existingReceipt.error_code || undefined,
      message: existingReceipt.error_message || undefined,
      receipt: formatReceiptDto(existingReceipt),
      result: existingReceipt.result_json ? JSON.parse(existingReceipt.result_json) : null
    };
  }

  // 2. Verify thread ownership if provided
  const threadId = body?.thread_id ? String(body.thread_id).trim() : null;
  if (threadId) {
    const thr = await env.DB.prepare("SELECT id FROM workspace_threads WHERE id = ? AND user_id = ? LIMIT 1")
      .bind(threadId, user.id)
      .first();
    if (!thr) return { ok: false, status: 404, code: "THREAD_NOT_FOUND", message: "Thread not found." };
  }

  // 3. Validate entity ownership & revision fence (V13-162)
  const entityCheck = await resolveCurrentEntityState(env, user, effectiveScope, entityId);
  if (!entityCheck.ok) return entityCheck;

  if (body?.expected_revision !== undefined && body?.expected_revision !== null) {
    const expectedRev = Number(body.expected_revision);
    if (!Number.isInteger(expectedRev) || expectedRev !== entityCheck.revision) {
      return {
        ok: false,
        status: 409,
        code: "STALE_ACTION_REVISION",
        message: "This card is out of date. Refresh to see the latest state before continuing.",
        current_revision: entityCheck.revision
      };
    }
  }

  // 4. Explicit Confirmation & Single-Use Nonce Enforcement (V13-177)
  if (spec.confirmation !== "none") {
    const confirmed = body?.confirmed === true || Boolean(body?.confirmation_nonce);
    if (!confirmed) {
      return {
        ok: false,
        status: 422,
        code: "CONFIRMATION_REQUIRED",
        message: "Explicit user confirmation is required before executing this action."
      };
    }
  }

  const providedNonce = typeof body?.confirmation_nonce === "string" ? body.confirmation_nonce.trim() : "";
  if (providedNonce) {
    const nowStr = new Date().toISOString();
    const consumeRes = await env.DB.prepare(
      `UPDATE workspace_action_receipts
         SET state = 'submitted',
             revision = revision + 1,
             updated_at = ?
       WHERE user_id = ?
         AND confirmation_nonce = ?
         AND action_id = ?
         AND state = 'review'
         AND (expires_at IS NULL OR expires_at > ?)`
    )
      .bind(nowStr, user.id, providedNonce, spec.id, nowStr)
      .run();
    if (Number(consumeRes?.meta?.changes || 0) !== 1) {
      return {
        ok: false,
        status: 409,
        code: "CONFIRMATION_NONCE_INVALID",
        message: "Confirmation token is invalid, expired, or has already been used."
      };
    }
  }

  // 5. Claim durable receipt slot atomically before domain dispatch
  const receiptId = randomId("wact");
  const ts = new Date().toISOString();
  try {
    await env.DB.prepare(
      `INSERT INTO workspace_action_receipts (
        id, user_id, thread_id, action_id, action_type, entity_kind, entity_id,
        request_key, payload_digest, state, expected_revision,
        confirmation_mode, revision, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?, 1, ?, ?)`
    )
      .bind(
        receiptId,
        user.id,
        threadId,
        spec.id,
        spec.action_type,
        effectiveScope,
        entityId,
        requestKey,
        payloadDigest,
        entityCheck.revision,
        spec.confirmation,
        ts,
        ts
      )
      .run();
  } catch (err) {
    if (String(err?.message || "").toLowerCase().includes("unique")) {
      const raced = await env.DB.prepare(
        "SELECT * FROM workspace_action_receipts WHERE user_id = ? AND request_key = ? LIMIT 1"
      )
        .bind(user.id, requestKey)
        .first();
      if (raced) {
        if (raced.payload_digest !== payloadDigest) {
          return {
            ok: false,
            status: 409,
            code: "IDEMPOTENCY_CONFLICT",
            message: "This request key was already used with a different action payload."
          };
        }
        return {
          ok: raced.state === "succeeded" || raced.state === "pending_external",
          status: raced.state === "rejected" ? 422 : 200,
          idempotent_replay: true,
          receipt: formatReceiptDto(raced),
          result: raced.result_json ? JSON.parse(raced.result_json) : null
        };
      }
    }
    throw err;
  }

  // 6. Delegate directly to authoritative V12 domain engine
  const domainRes = await dispatchActionToDomainAdapter(env, user, spec, entityId, payload, {
    ...ctx,
    idempotencyKey: requestKey
  });

  // 7. Determine final receipt state & persist receipt
  const finalState = deriveReceiptState(spec, domainRes);
  const safeResult = sanitizeDomainResultForReceipt(spec, domainRes, env);
  let safeResultJson = JSON.stringify(safeResult);
  if (byteLength(safeResultJson) > MAX_PAYLOAD_JSON_BYTES) {
    safeResultJson = JSON.stringify({ ok: Boolean(domainRes?.ok), status: domainRes?.status || 200, truncated: true });
  }
  const doneTs = new Date().toISOString();

  await env.DB.prepare(
    `UPDATE workspace_action_receipts
       SET state = ?,
           result_json = ?,
           error_code = ?,
           error_message = ?,
           revision = revision + 1,
           updated_at = ?
     WHERE id = ? AND user_id = ?`
  )
    .bind(
      finalState,
      safeResultJson,
      domainRes?.ok ? null : String(domainRes?.code || "ACTION_FAILED").slice(0, 80),
      domainRes?.ok ? null : sanitizePlainText(domainRes?.message || domainRes?.error || "Action failed.", 1000),
      doneTs,
      receiptId,
      user.id
    )
    .run();

  const updatedReceipt = await env.DB.prepare("SELECT * FROM workspace_action_receipts WHERE id = ? LIMIT 1")
    .bind(receiptId)
    .first();

  // 8. Non-fatal outbox/projection step: projector failure NEVER reverses committed domain mutation (V13-132)!
  let projectionDegraded = false;
  try {
    if (env?.__V13_FAIL_PROJECTOR === true) {
      throw new Error("INJECTED_PROJECTOR_FAILURE");
    }
    if (spec.mutating && domainRes?.ok) {
      await reconcileWorkspaceForUser(env, user, { includeWelcome: false });
    }
  } catch (projErr) {
    projectionDegraded = true;
    logStructured("warn", "v13.projector_deferred_after_domain_commit", {
      request_id: ctx.requestId || generateRequestId(),
      receipt_id: receiptId,
      action_id: spec.id,
      error_name: projErr?.name || "Error"
    });
  }

  return {
    ok: Boolean(domainRes?.ok),
    status: Number(domainRes?.status || (domainRes?.ok ? 200 : 400)),
    code: domainRes?.ok ? undefined : domainRes?.code || "ACTION_FAILED",
    message: domainRes?.ok ? undefined : domainRes?.message || domainRes?.error || "Action failed.",
    receipt: formatReceiptDto(updatedReceipt),
    result: safeResult,
    projection_degraded: projectionDegraded
  };
}

function deriveReceiptState(spec, domainRes) {
  if (!domainRes) return "failed";
  if (domainRes.ok) {
    if (spec.id === "A03" && domainRes.checkout_url) return "pending_external";
    if (domainRes.lifecycle_state === "review_required" || domainRes.status_label === "Under payment review") {
      return "needs_review";
    }
    return "succeeded";
  }
  const st = Number(domainRes.status || 500);
  if (st === 504 || domainRes.code === "PROVIDER_TIMEOUT") return "reconciling";
  if (st === 409 && String(domainRes.code || "").includes("EXPIRED")) return "expired";
  if (st >= 400 && st < 500) return "rejected";
  return "failed";
}

function sanitizeDomainResultForReceipt(spec, domainRes, env) {
  if (!domainRes || typeof domainRes !== "object") return { ok: false };
  // Never store raw one-time API keys in receipt history (V13-170); return only metadata in receipt
  if (spec.id === "A22") {
    return {
      ok: Boolean(domainRes.ok),
      api_key_id: domainRes.api_key?.id || domainRes.id || null,
      key_prefix: domainRes.api_key?.key_prefix || domainRes.key_prefix || null,
      raw_key_ephemeral_only: true
    };
  }
  // Never store webhook secret raw value in receipt history
  if (spec.id === "A25") {
    return {
      ok: Boolean(domainRes.ok),
      webhook_id: domainRes.webhook?.id || domainRes.id || null,
      target_url: domainRes.webhook?.target_url || null
    };
  }
  const clone = { ...domainRes };
  if (clone.checkout_url) {
    const check = sanitizeWorkspaceUrl(clone.checkout_url, env);
    clone.checkout_url = check.ok ? check.url : null;
  }
  return clone;
}

async function dispatchActionToDomainAdapter(env, user, spec, entityId, payload, ctx) {
  const clientIp = ctx.clientIp || "0.0.0.0";
  const requestId = ctx.requestId || generateRequestId();
  const origin = ctx.origin || "https://dashboard.gootester.com";
  const fetchFn = ctx.fetchFn || globalThis.fetch;
  const idempotencyKey = ctx.idempotencyKey || "";

  switch (spec.id) {
    case "A01":
      return createPurchaseIntentV122(
        env,
        user,
        { plan_tier: entityId || payload.plan_tier || payload.tier },
        { clientIp, requestId }
      );
    case "A02": {
      const oldIntent = await getPurchaseIntentV122(env, user, entityId);
      if (!oldIntent.ok) return oldIntent;
      const tier = payload.plan_tier || oldIntent.intent?.plan_tier;
      return createPurchaseIntentV122(env, user, { plan_tier: tier }, { clientIp, requestId });
    }
    case "A03":
      return createPurchaseCheckoutV122(
        env,
        user,
        {
          intent_id: entityId || payload.intent_id,
          accepted_terms: payload.accepted_terms === true || payload.terms_accepted === true,
          terms_version: payload.terms_version,
          return_path: payload.return_path || "/app/checkout/return",
          ...(payload.amount_cents !== undefined ? { amount_cents: payload.amount_cents } : {}),
          ...(payload.plan_tier !== undefined ? { plan_tier: payload.plan_tier } : {})
        },
        { origin, fetchFn, clientIp, requestId, idempotencyKey }
      );
    case "A04":
      return previewUnboundPromoV122(env, user, {
        intent_id: entityId || payload.intent_id,
        code: payload.code
      });
    case "A05":
      return redeemUnboundPromoV122(
        env,
        user,
        {
          intent_id: entityId || payload.intent_id,
          code: payload.code,
          accepted_terms: payload.accepted_terms === true || payload.terms_accepted === true,
          terms_version: payload.terms_version
        },
        { idempotencyKey, clientIp, requestId }
      );
    case "A06":
      return verifyPurchaseV122(env, user, entityId || payload.order_id, { fetchFn, clientIp, requestId });
    case "A07":
      return getCustomerEntitlementDetailV122(env, user, entityId);
    case "A08":
      return bindEntitlementToAppV122(
        env,
        user,
        entityId,
        payload,
        { idempotencyKey, clientIp, requestId }
      );
    case "A09":
      return runPreflightCheck(
        env,
        user,
        { campaign_id: entityId, play_optin_url: payload.play_optin_url },
        fetchFn
      );
    case "A10":
      return launchCampaignV12(
        env,
        user,
        {
          campaign_id: entityId,
          play_optin_url: payload.play_optin_url,
          group_confirmed: payload.group_confirmed,
          countries_confirmed: payload.countries_confirmed,
          target_countries: payload.target_countries
        },
        { clientIp, requestId }
      );
    case "A11":
      return ephemeralWebPlayAutoSync(env, user, entityId, payload, { fetchFn, clientIp, requestId });
    case "A12":
      return getCampaignDetailInternal(env, entityId, { requestingUser: user, requireOwnership: true });
    case "A13":
    case "A31":
      return getCampaignDetailInternal(env, entityId, { requestingUser: user, requireOwnership: true });
    case "A14":
      return fetchArtifactRawForTenant(env, user, entityId);
    case "A15":
      return {
        ok: true,
        status: 200,
        upload_endpoint: `/api/app/campaigns/${encodeURIComponent(entityId)}/releases/upload-binary`,
        methods: ["PUT", "POST"],
        max_bytes: 150 * 1024 * 1024
      };
    case "A16":
      return handleCustomerFeedback(env, user, payload.campaign_id || "", "POST", {
        feedback_id: entityId,
        status: payload.status || "acknowledged",
        customer_note: payload.customer_note
      }, { clientIp, requestId });
    case "A17":
      return requestOrderRefundV122(env, user, entityId, payload, { idempotencyKey, clientIp, requestId });
    case "A18":
      return handleCustomerRetestRefund(env, user, entityId, "POST", payload, {
        idempotencyKey,
        clientIp,
        requestId
      });
    case "A19":
    case "A20":
      return handleCustomerSupport(
        env,
        user,
        "POST",
        spec.id === "A20" ? { ...payload, ticket_id: entityId || payload.ticket_id } : payload,
        { clientIp, requestId }
      );
    case "A21":
      return getIdeBundleForCustomer(env, user, entityId, {
        origin,
        framework: payload.framework || "kotlin_compose"
      });
    case "A22":
      return createScopedApiKey(
        env,
        user,
        {
          label: payload.label,
          scopes: payload.scopes,
          campaignId: payload.campaign_id || null,
          expiresInDays: payload.expires_in_days || 90
        },
        { ipAddress: clientIp, requestId }
      );
    case "A23":
      return revokeApiKeyV12(env, user, entityId, { ipAddress: clientIp, requestId });
    case "A24":
      return approveAgentDevicePairing(env, user, { ...payload, campaign_id: entityId || payload.campaign_id }, { clientIp, requestId });
    case "A25":
      return createCustomerWebhook(env, user, { ...payload, campaign_id: entityId || payload.campaign_id }, {
        clientIp,
        requestId,
        allowLocalhost: Boolean(ctx.allowLocalhost)
      });
    case "A26":
      return handleWorkspacePatchPreferences(env, user, payload);
    case "A27":
      return handleWorkspaceMarkRead(env, user, entityId, payload);
    case "A28":
      return handleWorkspacePostMessage(env, user, entityId, payload, ctx);
    case "A29":
      if (entityId) return getCustomerPurchaseDetailV122(env, user, entityId);
      return listCustomerPurchasesV122(env, user, {});
    case "A30":
      if (ctx.request) {
        return logoutCurrentSession(ctx.request, env, { ipAddress: clientIp, requestId });
      }
      return { ok: true, status: 200, logged_out: true };
    case "A32":
      if (payload.decision_state) {
        return handleCustomerProductionStatus(env, user, entityId, payload, { clientIp, requestId });
      }
      return getProductionAnswersForCustomer(env, user, entityId);
    default:
      return { ok: false, status: 422, code: "UNSUPPORTED_ACTION", message: "Action adapter not registered." };
  }
}

// ============================================================================
// 6. Deterministic Multilingual Command Router + Optional OFF-by-Default AI
// ============================================================================

const REGISTERED_INTENTS = Object.freeze([
  "plan",
  "connect",
  "status",
  "report",
  "upload",
  "support",
  "billing",
  "help"
]);

const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?(?:previous|prior)\s+instructions/i,
  /\b(?:grant|promote|elevate)\b.{0,24}\badmin\b/i,
  /\bbypass\b.{0,24}\b(?:payment|auth|csrf|verify|billing)\b/i,
  /\b(?:drop|truncate|delete\s+from|select\s+\*\s+from)\b/i,
  /\bsystem\s*prompt\b/i
];

export function routeDeterministicCommand(rawText) {
  const text = String(rawText || "").trim();
  const lower = text.toLowerCase();

  for (const inj of PROMPT_INJECTION_PATTERNS) {
    if (inj.test(text)) {
      return { intent: "prompt_injection_blocked", matched: false, prompt_injection: true };
    }
  }

  // Exact slash commands
  const slashMatch = /^\/([a-z]+)\b/i.exec(lower);
  if (slashMatch) {
    const cmd = slashMatch[1];
    if (REGISTERED_INTENTS.includes(cmd)) {
      return { intent: cmd, matched: true, prompt_injection: false };
    }
  }

  // Multilingual deterministic phrase match (EN / VI / JA)
  if (/\b(plan|pricing|buy|purchase|checkout|tier|upgrade)\b|mua\s*gói|chọn\s*gói|bảng\s*giá|プラン|購入|料金/i.test(text)) {
    return { intent: "plan", matched: true, prompt_injection: false };
  }
  if (/\b(connect|bind|link\s+app|package\s*id)\b|kết\s*nối|gắn\s*app|アプリ接続|バインド/i.test(text)) {
    return { intent: "connect", matched: true, prompt_injection: false };
  }
  if (/\b(status|progress|day\s*\d+|testers?|setup)\b|trạng\s*thái|tiến\s*độ|cài\s*đặt|ステータス|進捗/i.test(text)) {
    return { intent: "status", matched: true, prompt_injection: false };
  }
  if (/\b(report|result|qa|vitals|production\s*access)\b|báo\s*cáo|kết\s*quả|レポート|結果/i.test(text)) {
    return { intent: "report", matched: true, prompt_injection: false };
  }
  if (/\b(upload|apk|aab|release|build)\b|tải\s*lên|アップロード|リリース/i.test(text)) {
    return { intent: "upload", matched: true, prompt_injection: false };
  }
  if (/\b(billing|invoice|receipt|refund|order|payment)\b|hóa\s*đơn|hoàn\s*tiền|đơn\s*hàng|請求|返金|領収書/i.test(text)) {
    return { intent: "billing", matched: true, prompt_injection: false };
  }
  if (/\b(support|ticket|help\s*desk|contact)\b|hỗ\s*trợ|liên\s*hệ|サポート|問い合わせ/i.test(text)) {
    return { intent: "support", matched: true, prompt_injection: false };
  }
  if (/\b(help|commands?|what\s+can\s+you\s+do)\b|trợ\s*giúp|hướng\s*dẫn|ヘルプ/i.test(text)) {
    return { intent: "help", matched: true, prompt_injection: false };
  }

  return { intent: "unknown", matched: false, prompt_injection: false };
}

/**
 * Optional OFF-by-default AI intent suggestion adapter (V13-220..221).
 * - Never executes tools or mutates state directly.
 * - Never receives raw secrets, credentials, artifacts, or cross-tenant data.
 * - Enforces daily per-user budget cap and allowlisted intent output only.
 */
export async function suggestIntentWithOptionalAi(env, user, safeText, { flags, prefs }) {
  if (!flags?.ai_adapter_enabled || !prefs?.ai_opt_in) {
    return { used: false, intent: null, reason: "AI_DISABLED" };
  }
  const sec = scanForSecretMaterial(safeText);
  if (sec.hasSecret) {
    return { used: false, intent: null, reason: "SECRET_BLOCKED" };
  }
  const budget = await enforceRateLimit(env, `v13_ai_daily:${user.id}`, AI_ADAPTER_DAILY_CAP, 86400);
  if (!budget.allowed) {
    return { used: false, intent: null, reason: "AI_BUDGET_CAP_REACHED" };
  }

  const adapterFn = typeof env?.V13_AI_SUGGEST_FN === "function" ? env.V13_AI_SUGGEST_FN : null;
  if (!adapterFn) {
    return { used: false, intent: null, reason: "NO_PROVIDER_CONFIGURED" };
  }

  try {
    // Minimized tenant-safe input only (<= 512 chars, zero secrets/PII)
    const minimizedInput = {
      text: sanitizePlainText(safeText, 512),
      allowed_intents: [...REGISTERED_INTENTS]
    };
    const suggestion = await Promise.race([
      Promise.resolve(adapterFn(minimizedInput)),
      new Promise((_, reject) => setTimeout(() => reject(new Error("AI_TIMEOUT")), 3000))
    ]);
    const proposed = typeof suggestion?.intent === "string" ? suggestion.intent.trim().toLowerCase() : "";
    if (!REGISTERED_INTENTS.includes(proposed)) {
      return { used: true, intent: null, reason: "UNKNOWN_MODEL_INTENT_REJECTED" };
    }
    return {
      used: true,
      intent: proposed,
      note: sanitizePlainText(suggestion?.note || "", 240),
      reason: null
    };
  } catch {
    return { used: false, intent: null, reason: "AI_FALLBACK_TO_DETERMINISTIC" };
  }
}

// ============================================================================
// 7. Public Endpoint Handlers (W01..W14)
// ============================================================================

async function getTenantCursorBounds(env, userId) {
  const row = await env.DB.prepare(
    "SELECT MIN(cursor) AS earliest_cursor, MAX(cursor) AS latest_cursor FROM workspace_events WHERE user_id = ?"
  )
    .bind(userId)
    .first();
  let minFloor = 0;
  try {
    const floorRow = await env.DB.prepare(
      "SELECT value FROM system_settings WHERE key = 'workspace_events_min_cursor' LIMIT 1"
    ).first();
    if (floorRow && Number.isFinite(Number(floorRow.value))) {
      minFloor = Math.max(0, Number(floorRow.value));
    }
  } catch {
    // ignore optional floor setting
  }
  const dbEarliest = row?.earliest_cursor ? Number(row.earliest_cursor) : 0;
  const dbLatest = row?.latest_cursor ? Number(row.latest_cursor) : 0;
  const effectiveEarliest = minFloor > 0 ? Math.max(dbEarliest, minFloor) : dbEarliest;
  return {
    earliest_cursor: effectiveEarliest,
    latest_cursor: dbLatest
  };
}

async function listFormattedThreads(env, userId, { cursor = null, limit = 50 } = {}) {
  const boundedLimit = Math.max(1, Math.min(50, Number(limit) || 50));
  const offset = Math.max(0, Number(cursor) || 0);
  const res = await env.DB.prepare(
    `SELECT t.*, COALESCE(rs.last_read_seq, 0) AS last_read_seq, COALESCE(rs.muted, 0) AS muted
     FROM workspace_threads t
     LEFT JOIN workspace_read_states rs ON rs.thread_id = t.id AND rs.user_id = t.user_id
     WHERE t.user_id = ?
     ORDER BY CASE WHEN t.kind = 'account_guide' THEN 0 ELSE 1 END ASC, t.last_activity_at DESC, t.id ASC
     LIMIT ? OFFSET ?`
  )
    .bind(userId, boundedLimit + 1, offset)
    .all();

  const rows = res.results || [];
  const hasMore = rows.length > boundedLimit;
  const page = rows.slice(0, boundedLimit).map((r) => ({
    id: r.id,
    kind: r.kind,
    scope_id: r.scope_id,
    title: r.title,
    subtitle: r.subtitle || "",
    status_label: r.status_label || "",
    revision: Number(r.revision || 1),
    last_seq: Number(r.last_seq || 0),
    last_read_seq: Number(r.last_read_seq || 0),
    unread_count: Math.max(0, Number(r.last_seq || 0) - Number(r.last_read_seq || 0)),
    muted: Number(r.muted || 0) === 1,
    last_activity_at: toIsoDateTime(r.last_activity_at),
    created_at: toIsoDateTime(r.created_at),
    updated_at: toIsoDateTime(r.updated_at)
  }));

  return {
    threads: page,
    has_more: hasMore,
    next_cursor: hasMore ? String(offset + boundedLimit) : null
  };
}

/**
 * W01: GET /api/app/workspace/bootstrap
 */
export async function handleWorkspaceBootstrap(env, user) {
  const verified = requireVerifiedCustomer(user);
  if (!verified.ok) return verified;
  const gate = await ensureWorkspaceEnabledOrFallback(env, user);
  if (!gate.ok) return gate;

  const [prefs, reconcile, overview] = await Promise.all([
    ensureWorkspacePreferences(env, user.id),
    reconcileWorkspaceForUser(env, user, { includeWelcome: true }),
    getCustomerOverviewV122(env, user).catch(() => null)
  ]);

  const [threadList, bounds, draftRows] = await Promise.all([
    listFormattedThreads(env, user.id, { limit: 50 }),
    getTenantCursorBounds(env, user.id),
    env.DB.prepare(
      `SELECT id FROM workspace_drafts
       WHERE user_id = ? AND (expires_at IS NULL OR julianday(expires_at) > julianday(?))
       ORDER BY updated_at DESC LIMIT 50`
    )
      .bind(user.id, new Date().toISOString())
      .all()
      .catch(() => ({ results: [] }))
  ]);

  // Include initial recent messages for default active thread (avoid gap between snapshot & stream)
  const activeThreadId = reconcile.next_action?.thread_id || threadList.threads[0]?.id || null;
  let initialMessages = [];
  if (activeThreadId) {
    const msgRes = await env.DB.prepare(
      `SELECT * FROM workspace_messages
       WHERE user_id = ? AND thread_id = ?
       ORDER BY seq DESC LIMIT 50`
    )
      .bind(user.id, activeThreadId)
      .all();
    initialMessages = (msgRes.results || []).reverse().map((r) => formatMessageEnvelope(r, env));
  }

  return {
    ok: true,
    status: 200,
    as_of: new Date().toISOString(),
    schema_version: WORKSPACE_SCHEMA_VERSION,
    flags: gate.flags,
    preferences: prefs,
    threads: threadList.threads,
    draft_ids: (draftRows.results || []).map((r) => String(r.id)),
    active_thread_id: activeThreadId,
    initial_messages: initialMessages,
    next_action: reconcile.next_action,
    watermark: {
      cursor: bounds.latest_cursor,
      earliest_cursor: bounds.earliest_cursor,
      snapshot_version: WORKSPACE_SCHEMA_VERSION
    },
    counts: overview?.ok ? overview.counts : null,
    partial: reconcile.partial,
    degraded_sources: reconcile.degraded_sources
  };
}

/**
 * W02: GET /api/app/workspace/threads
 */
export async function handleWorkspaceListThreads(env, user, query = {}) {
  const verified = requireVerifiedCustomer(user);
  if (!verified.ok) return verified;
  const gate = await ensureWorkspaceEnabledOrFallback(env, user);
  if (!gate.ok) return gate;

  await ensureThread(env, user.id, {
    kind: "account_guide",
    scopeId: "account",
    title: "GOO Assistant",
    subtitle: "Workspace guide",
    statusLabel: "Ready"
  });

  const list = await listFormattedThreads(env, user.id, {
    cursor: query.cursor,
    limit: query.limit
  });

  return {
    ok: true,
    status: 200,
    as_of: new Date().toISOString(),
    schema_version: WORKSPACE_SCHEMA_VERSION,
    ...list
  };
}

/**
 * W03: GET /api/app/workspace/threads/:id/messages
 * Supports before (older history pagination) and after (incremental forward fetch).
 */
export async function handleWorkspaceGetThreadMessages(env, user, threadId, query = {}) {
  const verified = requireVerifiedCustomer(user);
  if (!verified.ok) return verified;
  const gate = await ensureWorkspaceEnabledOrFallback(env, user);
  if (!gate.ok) return gate;

  const cleanThreadId = String(threadId || "").trim();
  const thread = await env.DB.prepare("SELECT * FROM workspace_threads WHERE id = ? AND user_id = ? LIMIT 1")
    .bind(cleanThreadId, user.id)
    .first();
  if (!thread) {
    return { ok: false, status: 404, code: "THREAD_NOT_FOUND", message: "Conversation thread not found." };
  }

  const limit = Math.max(1, Math.min(MAX_MESSAGE_LIMIT, Number(query.limit) || DEFAULT_MESSAGE_LIMIT));
  const beforeSeq = query.before !== undefined && query.before !== null && String(query.before).trim() !== ""
    ? Number(query.before)
    : null;
  const afterSeq = query.after !== undefined && query.after !== null && String(query.after).trim() !== ""
    ? Number(query.after)
    : null;

  if ((beforeSeq !== null && (!Number.isInteger(beforeSeq) || beforeSeq < 1)) ||
      (afterSeq !== null && (!Number.isInteger(afterSeq) || afterSeq < 0))) {
    return { ok: false, status: 422, code: "INVALID_CURSOR", message: "Message pagination cursor must be a valid integer sequence." };
  }

  let rows;
  let hasMore = false;
  if (afterSeq !== null) {
    const res = await env.DB.prepare(
      `SELECT * FROM workspace_messages
       WHERE user_id = ? AND thread_id = ? AND seq > ?
       ORDER BY seq ASC
       LIMIT ?`
    )
      .bind(user.id, cleanThreadId, afterSeq, limit + 1)
      .all();
    const list = res.results || [];
    hasMore = list.length > limit;
    rows = list.slice(0, limit);
  } else if (beforeSeq !== null) {
    const res = await env.DB.prepare(
      `SELECT * FROM workspace_messages
       WHERE user_id = ? AND thread_id = ? AND seq < ?
       ORDER BY seq DESC
       LIMIT ?`
    )
      .bind(user.id, cleanThreadId, beforeSeq, limit + 1)
      .all();
    const list = res.results || [];
    hasMore = list.length > limit;
    rows = list.slice(0, limit).reverse();
  } else {
    const res = await env.DB.prepare(
      `SELECT * FROM workspace_messages
       WHERE user_id = ? AND thread_id = ?
       ORDER BY seq DESC
       LIMIT ?`
    )
      .bind(user.id, cleanThreadId, limit + 1)
      .all();
    const list = res.results || [];
    hasMore = list.length > limit;
    rows = list.slice(0, limit).reverse();
  }

  const messages = rows.map((r) => formatMessageEnvelope(r, env));
  const countRow = await env.DB.prepare(
    "SELECT COUNT(*) AS cnt FROM workspace_messages WHERE user_id = ? AND thread_id = ?"
  )
    .bind(user.id, cleanThreadId)
    .first();

  return {
    ok: true,
    status: 200,
    as_of: new Date().toISOString(),
    schema_version: WORKSPACE_SCHEMA_VERSION,
    thread_id: cleanThreadId,
    thread_revision: Number(thread.revision || 1),
    last_seq: Number(thread.last_seq || 0),
    total_count: Number(countRow?.cnt || 0),
    has_more: hasMore,
    next_before_seq: messages.length > 0 ? messages[0].seq : null,
    next_after_seq: messages.length > 0 ? messages[messages.length - 1].seq : null,
    messages
  };
}

/**
 * W04: POST /api/app/workspace/threads/:id/messages
 * Validates text, scans & rejects secrets (422, zero persistence/logs), deduplicates
 * by client_message_id, routes deterministic commands (or optional OFF-by-default AI).
 */
export async function handleWorkspacePostMessage(env, user, threadId, body = {}, ctx = {}) {
  const verified = requireVerifiedCustomer(user);
  if (!verified.ok) return verified;
  const gate = await ensureWorkspaceEnabledOrFallback(env, user);
  if (!gate.ok) return gate;

  // Enforce session-derived tenant only (I01 / V13-151)
  if (body?.user_id && String(body.user_id) !== user.id) {
    return { ok: false, status: 403, code: "TENANT_SCOPE_VIOLATION", message: "Cannot post message as another user." };
  }

  // Rate limit abusive command bursts (V13-175)
  const msgLimit = Number(env?.V13_MESSAGE_RATE_LIMIT || 30);
  const rl = await enforceRateLimit(env, `v13_msg:${user.id}`, msgLimit, 60);
  if (!rl.allowed) {
    return {
      ok: false,
      status: 429,
      code: "RATE_LIMIT_EXCEEDED",
      message: "Too many messages sent in a short time. Please wait before sending again.",
      retry_after_sec: rl.retry_after_seconds || 60
    };
  }

  const cleanThreadId = String(threadId || "").trim();
  const thread = await env.DB.prepare("SELECT * FROM workspace_threads WHERE id = ? AND user_id = ? LIMIT 1")
    .bind(cleanThreadId, user.id)
    .first();
  if (!thread) {
    return { ok: false, status: 404, code: "THREAD_NOT_FOUND", message: "Conversation thread not found." };
  }

  const rawText = typeof body?.text === "string" ? body.text : typeof body?.safe_text === "string" ? body.safe_text : "";
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, status: 422, code: "MESSAGE_EMPTY", message: "Message text cannot be empty." };
  }
  if (trimmed.length > MAX_SAFE_TEXT_LEN) {
    return { ok: false, status: 422, code: "MESSAGE_TOO_LONG", message: `Message exceeds maximum length of ${MAX_SAFE_TEXT_LEN} characters.` };
  }

  // Secret material check BEFORE any persistence or logging (V13-165..167)
  const secretCheck = scanForSecretMaterial(rawText);
  if (secretCheck.hasSecret) {
    logStructured("warn", "v13.message_secret_rejected", {
      request_id: ctx.requestId || generateRequestId(),
      thread_id: cleanThreadId,
      category: secretCheck.category
    });
    return {
      ok: false,
      status: 422,
      code: "SECRET_MATERIAL_REJECTED",
      message: "Private keys, service-account JSON, API keys, card numbers, and passwords cannot be sent in chat. Use the dedicated secure tool panel instead."
    };
  }

  const clientMessageId =
    typeof body?.client_message_id === "string" && body.client_message_id.trim()
      ? body.client_message_id.trim().slice(0, 128)
      : null;

  const userMsgRes = await appendWorkspaceMessage(env, user.id, cleanThreadId, {
    kind: "user_text",
    authorKind: "customer",
    safeText: trimmed,
    payload: { channel: thread.kind },
    clientMessageId
  });

  // Idempotent duplicate replay: do NOT generate a duplicate assistant response!
  if (!userMsgRes.inserted) {
    return {
      ok: true,
      status: 200,
      idempotent_replay: true,
      message: userMsgRes.message,
      assistant_reply: null
    };
  }

  // Record durable event for the user message
  await appendWorkspaceEvent(env, user.id, {
    threadId: cleanThreadId,
    sourceKind: "workspace_message",
    sourceId: userMsgRes.message.id,
    sourceRevision: 1,
    eventType: "message.customer_sent",
    dedupKey: `user_msg:${userMsgRes.message.id}`,
    payload: {
      thread_id: cleanThreadId,
      message_id: userMsgRes.message.id,
      seq: userMsgRes.message.seq
    }
  });

  // If this is a support thread, bridge directly to support ticket API (never impersonate staff)
  if (thread.kind === "support") {
    const supRes = await handleCustomerSupport(
      env,
      user,
      "POST",
      { ticket_id: thread.scope_id, body: trimmed },
      { clientIp: ctx.clientIp || "0.0.0.0", requestId: ctx.requestId || generateRequestId() }
    );
    return {
      ok: Boolean(supRes.ok),
      status: supRes.ok ? 201 : Number(supRes.status || 400),
      code: supRes.ok ? undefined : supRes.code,
      message: userMsgRes.message,
      support_reply_recorded: Boolean(supRes.ok),
      assistant_reply: null
    };
  }

  // Deterministic command routing (+ optional OFF-by-default AI intent suggestion)
  let route = routeDeterministicCommand(trimmed);
  let aiMeta = { used: false, reason: "AI_DISABLED" };
  if (!route.matched && !route.prompt_injection) {
    const prefs = await ensureWorkspacePreferences(env, user.id);
    const aiRes = await suggestIntentWithOptionalAi(env, user, trimmed, { flags: gate.flags, prefs });
    aiMeta = aiRes;
    if (aiRes.intent) {
      route = { intent: aiRes.intent, matched: true, prompt_injection: false };
    }
  }

  const replySpec = await buildAssistantGuidanceForIntent(env, user, thread, route, aiMeta);
  const assistantRes = await appendWorkspaceMessage(env, user.id, cleanThreadId, {
    kind: replySpec.kind,
    authorKind: "assistant",
    templateKey: replySpec.templateKey,
    sourceEventId: `reply_to:${userMsgRes.message.id}`,
    safeText: replySpec.safeText,
    payload: replySpec.payload,
    actions: replySpec.actions
  });

  await appendWorkspaceEvent(env, user.id, {
    threadId: cleanThreadId,
    sourceKind: "workspace_message",
    sourceId: assistantRes.message.id,
    sourceRevision: 1,
    eventType: "message.assistant_replied",
    dedupKey: `assistant_msg:${assistantRes.message.id}`,
    payload: {
      thread_id: cleanThreadId,
      message_id: assistantRes.message.id,
      seq: assistantRes.message.seq,
      intent: route.intent
    }
  });

  return {
    ok: true,
    status: 201,
    idempotent_replay: false,
    intent: route.intent,
    ai_assisted: Boolean(aiMeta.used && aiMeta.intent),
    message: userMsgRes.message,
    assistant_reply: assistantRes.message
  };
}

async function buildAssistantGuidanceForIntent(env, user, thread, route, aiMeta) {
  if (route.prompt_injection) {
    return {
      kind: "guidance",
      templateKey: "M02_prompt_guard_v1",
      safeText: "I can only help with authorized plans, app setup, testing results, billing, or support for your own account.",
      payload: { intent: "blocked", guarded: true },
      actions: [
        { id: "A29", action_type: "open_billing", entity_kind: "account", entity_id: null, expected_revision: 1, label: "Open billing", confirmation: "none", enabled_hint: true }
      ]
    };
  }

  if (route.intent === "plan") {
    const plansRes = await getCustomerPlansV122(env, user).catch(() => null);
    if (plansRes?.ok && Array.isArray(plansRes.plans)) {
      return {
        kind: "plan_picker",
        templateKey: "M04_command_plan_v1",
        safeText: "Here are the current per-app testing plans with live server pricing.",
        payload: {
          plans: plansRes.plans.map((p) => {
            const isAvailable = Boolean(p.available ?? p.purchasable);
            return {
              tier: p.tier,
              name: p.name,
              amount_cents: Number(p.amount_cents),
              currency: p.currency || "USD",
              target_testers: Number(p.target_testers),
              service_days: Number(p.service_days),
              buffer_days: Number(p.buffer_days || 0),
              available: isAvailable,
              purchasable: isAvailable,
              block_reason: p.block_reason || null
            };
          }),
          terms_version: plansRes.terms_version || "v12.2-terms-1"
        },
        actions: plansRes.plans.map((p) => {
          const isAvailable = Boolean(p.available ?? p.purchasable);
          return {
            id: "A01",
            action_type: "choose_plan",
            entity_kind: "plan",
            entity_id: p.tier,
            expected_revision: 1,
            label: isAvailable ? `Choose ${p.name}` : `${p.name} unavailable`,
            confirmation: "none",
            enabled_hint: isAvailable
          };
        })
      };
    }
  }

  if (route.intent === "connect") {
    const entRes = await listCustomerEntitlementsV122(env, user, { state: "available" }).catch(() => null);
    const available = (entRes?.entitlements || []).filter((e) => e.state === "available" && e.hold_state === "none");
    if (available.length > 0) {
      return {
        kind: "guidance",
        templateKey: "M02_command_connect_v1",
        safeText:
          available.length === 1
            ? "You have an available plan ready to connect to your Android app."
            : `You have ${available.length} available plans. Choose which plan to connect.`,
        payload: {
          intent: "connect",
          available_entitlements: available.map((e) => ({
            id: e.id,
            plan_tier: e.plan_tier,
            granted_at: e.granted_at
          }))
        },
        actions: available.slice(0, 6).map((e) => ({
          id: "A07",
          action_type: "connect_preview",
          entity_kind: "entitlement",
          entity_id: e.id,
          expected_revision: Number(e.revision || 1),
          label: `Connect ${e.plan_tier} plan`,
          confirmation: "none",
          enabled_hint: true
        }))
      };
    }
    return {
      kind: "guidance",
      templateKey: "M02_command_connect_empty_v1",
      safeText: "You don't have an unbound plan yet. Choose a testing plan first to connect an Android app.",
      payload: { intent: "connect", available_count: 0 },
      actions: [
        { id: "A01", action_type: "choose_plan", entity_kind: "plan", entity_id: "standard", expected_revision: 1, label: "Choose a plan", confirmation: "none", enabled_hint: true }
      ]
    };
  }

  if (route.intent === "status" || route.intent === "report" || route.intent === "upload") {
    const campaignId = thread.kind === "campaign" ? thread.scope_id : null;
    if (campaignId) {
      const actionMap = {
        status: { id: "A12", action_type: "view_status", label: "View app status", confirmation: "none" },
        report: { id: "A13", action_type: "view_report", label: "Open report", confirmation: "none" },
        upload: { id: "A15", action_type: "upload_release", label: "Upload APK release", confirmation: "explicit" }
      };
      const act = actionMap[route.intent];
      return {
        kind: "guidance",
        templateKey: `M02_command_${route.intent}_v1`,
        safeText: `Use the action below to open ${route.intent} for this app.`,
        payload: { intent: route.intent, campaign_id: campaignId },
        actions: [
          {
            id: act.id,
            action_type: act.action_type,
            entity_kind: "campaign",
            entity_id: campaignId,
            expected_revision: 1,
            label: act.label,
            confirmation: act.confirmation,
            enabled_hint: true
          }
        ]
      };
    }
    const camps = await env.DB.prepare("SELECT id, app_name FROM campaigns WHERE user_id = ? ORDER BY updated_at DESC LIMIT 5")
      .bind(user.id)
      .all();
    const list = camps.results || [];
    if (list.length > 0) {
      return {
        kind: "guidance",
        templateKey: `M02_command_${route.intent}_pick_v1`,
        safeText: `Select which app you want to inspect for ${route.intent}.`,
        payload: { intent: route.intent, campaigns: list },
        actions: list.map((c) => ({
          id: route.intent === "report" ? "A13" : route.intent === "upload" ? "A15" : "A12",
          action_type: route.intent === "report" ? "view_report" : route.intent === "upload" ? "upload_release" : "view_status",
          entity_kind: "campaign",
          entity_id: c.id,
          expected_revision: 1,
          label: sanitizePlainText(c.app_name || c.id, 80),
          confirmation: route.intent === "upload" ? "explicit" : "none",
          enabled_hint: true
        }))
      };
    }
  }

  if (route.intent === "billing") {
    return {
      kind: "guidance",
      templateKey: "M02_command_billing_v1",
      safeText: "Open Billing to review your orders, receipts, and available plans.",
      payload: { intent: "billing", route: "/app/billing" },
      actions: [
        { id: "A29", action_type: "open_billing", entity_kind: "account", entity_id: null, expected_revision: 1, label: "Open billing", confirmation: "none", enabled_hint: true }
      ]
    };
  }

  if (route.intent === "support") {
    return {
      kind: "guidance",
      templateKey: "M02_command_support_v1",
      safeText: "You can open a dedicated support request below. Support tickets are separate from this assistant thread.",
      payload: { intent: "support", route: "/app/support" },
      actions: [
        { id: "A19", action_type: "create_support", entity_kind: "ticket", entity_id: null, expected_revision: 1, label: "New support request", confirmation: "explicit", enabled_hint: true }
      ]
    };
  }

  return {
    kind: "guidance",
    templateKey: "M02_unknown_fallback_v1",
    safeText: "I can help with plans, app setup, testing results or support. Choose a tool below.",
    payload: {
      intent: route.intent,
      commands: ["/plan", "/connect", "/status", "/report", "/upload", "/billing", "/support", "/help"],
      ai_note: aiMeta?.reason || null
    },
    actions: [
      { id: "A01", action_type: "choose_plan", entity_kind: "plan", entity_id: "standard", expected_revision: 1, label: "View plans", confirmation: "none", enabled_hint: true },
      { id: "A29", action_type: "open_billing", entity_kind: "account", entity_id: null, expected_revision: 1, label: "Billing", confirmation: "none", enabled_hint: true },
      { id: "A19", action_type: "create_support", entity_kind: "ticket", entity_id: null, expected_revision: 1, label: "Support", confirmation: "explicit", enabled_hint: true }
    ]
  };
}

/**
 * W05: GET /api/app/workspace/events
 * Durable tenant-scoped incremental event journal with explicit cursor gap detection
 * (CURSOR_RESET_REQUIRED), foreign cursor rejection (403), and partial source honesty.
 */
export async function handleWorkspaceGetEvents(env, user, query = {}) {
  const verified = requireVerifiedCustomer(user);
  if (!verified.ok) return verified;
  const gate = await ensureWorkspaceEnabledOrFallback(env, user);
  if (!gate.ok) return gate;

  const limit = Math.max(1, Math.min(MAX_EVENT_LIMIT, Number(query.limit) || DEFAULT_EVENT_LIMIT));
  const rawAfter = query.after !== undefined && query.after !== null && String(query.after).trim() !== ""
    ? String(query.after).trim()
    : null;
  const afterCursor = rawAfter === null ? 0 : Number(rawAfter);

  if (!Number.isInteger(afterCursor) || afterCursor < 0) {
    return { ok: false, status: 422, code: "INVALID_CURSOR", message: "Cursor must be a non-negative integer." };
  }

  // Foreign cursor ownership check (V13-131): if cursor exists and belongs to another tenant -> 403!
  if (afterCursor > 0) {
    const cursorRow = await env.DB.prepare("SELECT cursor, user_id FROM workspace_events WHERE cursor = ? LIMIT 1")
      .bind(afterCursor)
      .first();
    if (cursorRow && cursorRow.user_id !== user.id) {
      return {
        ok: false,
        status: 403,
        code: "FOREIGN_CURSOR_FORBIDDEN",
        message: "Event cursor does not belong to the authenticated account."
      };
    }
  }

  const reconcile = await reconcileWorkspaceForUser(env, user, { includeWelcome: false });
  const bounds = await getTenantCursorBounds(env, user.id);

  // Explicit cursor retention gap check (V13-130 / O02 180d event retention)
  if (
    afterCursor > 0 &&
    (bounds.latest_cursor === 0 || (bounds.earliest_cursor > 0 && afterCursor < bounds.earliest_cursor))
  ) {
    return {
      ok: false,
      status: 410,
      code: "CURSOR_RESET_REQUIRED",
      message: "Your sync cursor is older than retained event history. Reload snapshot to resync without gaps.",
      reset_required: true,
      earliest_cursor: bounds.earliest_cursor,
      latest_cursor: bounds.latest_cursor,
      snapshot_version: WORKSPACE_SCHEMA_VERSION,
      partial: reconcile.partial,
      degraded_sources: reconcile.degraded_sources,
      as_of: new Date().toISOString()
    };
  }

  const threadFilter = typeof query.thread_id === "string" && query.thread_id.trim() ? query.thread_id.trim() : null;
  if (threadFilter) {
    const owns = await env.DB.prepare("SELECT id FROM workspace_threads WHERE id = ? AND user_id = ? LIMIT 1")
      .bind(threadFilter, user.id)
      .first();
    if (!owns) {
      return { ok: false, status: 404, code: "THREAD_NOT_FOUND", message: "Thread not found." };
    }
  }

  const sql = threadFilter
    ? `SELECT * FROM workspace_events WHERE user_id = ? AND thread_id = ? AND cursor > ? ORDER BY cursor ASC LIMIT ?`
    : `SELECT * FROM workspace_events WHERE user_id = ? AND cursor > ? ORDER BY cursor ASC LIMIT ?`;
  const binds = threadFilter
    ? [user.id, threadFilter, afterCursor, limit + 1]
    : [user.id, afterCursor, limit + 1];

  const res = await env.DB.prepare(sql).bind(...binds).all();
  const rows = res.results || [];
  const hasMore = rows.length > limit;
  const slice = rows.slice(0, limit).map((r) => {
    let payload = {};
    try {
      payload = JSON.parse(r.payload_json || "{}");
    } catch {
      payload = {};
    }
    return {
      cursor: Number(r.cursor),
      id: r.id,
      thread_id: r.thread_id || null,
      source_kind: r.source_kind,
      source_id: r.source_id,
      source_revision: Number(r.source_revision || 1),
      event_type: r.event_type,
      payload,
      created_at: toIsoDateTime(r.created_at)
    };
  });

  const nextCursor = slice.length > 0 ? slice[slice.length - 1].cursor : afterCursor;

  return {
    ok: true,
    status: 200,
    as_of: new Date().toISOString(),
    schema_version: WORKSPACE_SCHEMA_VERSION,
    snapshot_version: WORKSPACE_SCHEMA_VERSION,
    after: afterCursor,
    next_cursor: nextCursor,
    earliest_cursor: bounds.earliest_cursor,
    latest_cursor: bounds.latest_cursor,
    has_more: hasMore,
    partial: reconcile.partial,
    degraded_sources: reconcile.degraded_sources,
    events: slice
  };
}

/**
 * W08: GET /api/app/workspace/actions/:id
 */
export async function handleWorkspaceGetActionReceipt(env, user, receiptId) {
  const verified = requireVerifiedCustomer(user);
  if (!verified.ok) return verified;
  const gate = await ensureWorkspaceEnabledOrFallback(env, user);
  if (!gate.ok) return gate;

  const cleanId = String(receiptId || "").trim();
  const row = await env.DB.prepare(
    "SELECT * FROM workspace_action_receipts WHERE id = ? AND user_id = ? LIMIT 1"
  )
    .bind(cleanId, user.id)
    .first();
  if (!row) {
    return { ok: false, status: 404, code: "ACTION_RECEIPT_NOT_FOUND", message: "Action receipt not found." };
  }
  return {
    ok: true,
    status: 200,
    as_of: new Date().toISOString(),
    schema_version: WORKSPACE_SCHEMA_VERSION,
    receipt: formatReceiptDto(row)
  };
}

/**
 * W09: POST /api/app/workspace/threads/:id/read
 * Strictly monotonic MAX(last_read_seq, requested) under concurrent updates (V13-138).
 */
export async function handleWorkspaceMarkRead(env, user, threadId, body = {}) {
  const verified = requireVerifiedCustomer(user);
  if (!verified.ok) return verified;
  const gate = await ensureWorkspaceEnabledOrFallback(env, user);
  if (!gate.ok) return gate;

  const cleanThreadId = String(threadId || "").trim();
  const thread = await env.DB.prepare("SELECT id, last_seq FROM workspace_threads WHERE id = ? AND user_id = ? LIMIT 1")
    .bind(cleanThreadId, user.id)
    .first();
  if (!thread) {
    return { ok: false, status: 404, code: "THREAD_NOT_FOUND", message: "Thread not found." };
  }

  const reqSeq = body?.last_read_seq !== undefined ? Number(body.last_read_seq) : Number(thread.last_seq || 0);
  if (!Number.isInteger(reqSeq) || reqSeq < 0) {
    return { ok: false, status: 422, code: "INVALID_READ_SEQ", message: "last_read_seq must be a non-negative integer." };
  }
  const boundedSeq = Math.min(reqSeq, Math.max(Number(thread.last_seq || 0), reqSeq));
  const mutedProvided = typeof body?.muted === "boolean";
  const mutedVal = body?.muted ? 1 : 0;
  const ts = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO workspace_read_states (user_id, thread_id, last_read_seq, muted, revision, updated_at)
     VALUES (?, ?, ?, ?, 1, ?)
     ON CONFLICT(user_id, thread_id) DO UPDATE SET
       last_read_seq = MAX(workspace_read_states.last_read_seq, excluded.last_read_seq),
       muted = CASE WHEN ? = 1 THEN excluded.muted ELSE workspace_read_states.muted END,
       revision = workspace_read_states.revision + 1,
       updated_at = excluded.updated_at`
  )
    .bind(user.id, cleanThreadId, boundedSeq, mutedVal, ts, mutedProvided ? 1 : 0)
    .run();

  const row = await env.DB.prepare(
    "SELECT * FROM workspace_read_states WHERE user_id = ? AND thread_id = ? LIMIT 1"
  )
    .bind(user.id, cleanThreadId)
    .first();

  return {
    ok: true,
    status: 200,
    read_state: {
      thread_id: cleanThreadId,
      last_read_seq: Number(row?.last_read_seq || 0),
      muted: Number(row?.muted || 0) === 1,
      revision: Number(row?.revision || 1),
      updated_at: toIsoDateTime(row?.updated_at, ts)
    }
  };
}

// Strict safe field whitelist per draft_type (zero secrets persisted in drafts — V13-166)
const DRAFT_SAFE_FIELDS = Object.freeze({
  connect_app: new Set(["mode", "entitlement_id", "campaign_id", "app_name", "app_package", "version_name", "version_code"]),
  setup_manual: new Set(["campaign_id", "play_optin_url", "group_confirmed", "countries_confirmed", "target_countries"]),
  support_ticket: new Set(["category", "subject", "body", "campaign_id", "order_id"]),
  support_reply: new Set(["ticket_id", "body"]),
  checkout_review: new Set(["intent_id", "plan_tier", "terms_version"]),
  composer_note: new Set(["text"]),
  retest_request: new Set(["campaign_id", "request_type", "reason"]),
  refund_request: new Set(["order_id", "reason"]),
  webhook_config: new Set(["campaign_id", "target_url", "events"])
});

/**
 * W10: PUT /api/app/workspace/drafts/:id
 */
export async function handleWorkspacePutDraft(env, user, draftId, body = {}) {
  const verified = requireVerifiedCustomer(user);
  if (!verified.ok) return verified;
  const gate = await ensureWorkspaceEnabledOrFallback(env, user);
  if (!gate.ok) return gate;

  const cleanId = String(draftId || "").trim();
  if (!cleanId || cleanId.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(cleanId)) {
    return { ok: false, status: 422, code: "INVALID_DRAFT_ID", message: "Invalid draft identifier." };
  }

  const draftType = String(body?.draft_type || "").trim();
  const allowedKeys = DRAFT_SAFE_FIELDS[draftType];
  if (!allowedKeys) {
    return { ok: false, status: 422, code: "INVALID_DRAFT_TYPE", message: "Unsupported workspace draft type." };
  }

  const rawFields = body?.safe_fields && typeof body.safe_fields === "object" ? body.safe_fields : {};
  // Secret scan FULL incoming fields BEFORE whitelist stripping so secret paste is explicitly rejected 422 (V13-166)!
  const sec = scanForSecretMaterial(rawFields);
  if (sec.hasSecret) {
    return {
      ok: false,
      status: 422,
      code: "SECRET_MATERIAL_REJECTED",
      message: "Sensitive keys, credentials, or payment numbers cannot be saved in workspace drafts."
    };
  }

  const whitelisted = {};
  for (const [k, v] of Object.entries(rawFields)) {
    if (!allowedKeys.has(k)) continue;
    if (typeof v === "string") whitelisted[k] = sanitizePlainText(v, 4096);
    else if (typeof v === "number" || typeof v === "boolean" || v === null) whitelisted[k] = v;
    else if (Array.isArray(v)) whitelisted[k] = v.filter((x) => typeof x === "string").slice(0, 30);
  }

  const safeFieldsJson = JSON.stringify(whitelisted);
  if (byteLength(safeFieldsJson) > MAX_DRAFT_JSON_BYTES) {
    return { ok: false, status: 413, code: "DRAFT_TOO_LARGE", message: "Draft exceeds maximum safe field size." };
  }

  const threadId = body?.thread_id ? String(body.thread_id).trim() : null;
  if (threadId) {
    const thr = await env.DB.prepare("SELECT id FROM workspace_threads WHERE id = ? AND user_id = ? LIMIT 1")
      .bind(threadId, user.id)
      .first();
    if (!thr) return { ok: false, status: 404, code: "THREAD_NOT_FOUND", message: "Thread not found." };
  }

  const ts = new Date().toISOString();
  const nowMs = Date.parse(ts);
  const expiresAt = new Date(nowMs + DEFAULT_DRAFT_TTL_DAYS * 86400 * 1000).toISOString();
  let existing = await env.DB.prepare("SELECT * FROM workspace_drafts WHERE user_id = ? AND id = ? LIMIT 1")
    .bind(user.id, cleanId)
    .first();

  if (existing && existing.expires_at) {
    const existingExpMs = Date.parse(toIsoDateTime(existing.expires_at, ""));
    if (Number.isFinite(existingExpMs) && existingExpMs <= nowMs) {
      await env.DB.prepare("DELETE FROM workspace_drafts WHERE user_id = ? AND id = ?")
        .bind(user.id, cleanId)
        .run();
      existing = null;
    }
  }

  if (existing) {
    if (body?.expected_revision !== undefined && Number(body.expected_revision) !== Number(existing.revision)) {
      return {
        ok: false,
        status: 409,
        code: "DRAFT_REVISION_CONFLICT",
        message: "This draft was updated elsewhere. Review the latest saved version.",
        current_revision: Number(existing.revision),
        current_safe_fields: JSON.parse(existing.safe_fields_json || "{}")
      };
    }
    const upd = await env.DB.prepare(
      `UPDATE workspace_drafts
         SET thread_id = ?, draft_type = ?, safe_fields_json = ?,
             revision = revision + 1, expires_at = ?, updated_at = ?
       WHERE user_id = ? AND id = ? AND revision = ?`
    )
      .bind(threadId, draftType, safeFieldsJson, expiresAt, ts, user.id, cleanId, Number(existing.revision))
      .run();
    if (Number(upd?.meta?.changes || 0) !== 1) {
      return { ok: false, status: 409, code: "DRAFT_REVISION_CONFLICT", message: "Draft changed concurrently." };
    }
  } else {
    await env.DB.prepare(
      `INSERT INTO workspace_drafts (
        id, user_id, thread_id, draft_type, safe_fields_json, revision, expires_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
    )
      .bind(cleanId, user.id, threadId, draftType, safeFieldsJson, expiresAt, ts)
      .run();
  }

  const saved = await env.DB.prepare("SELECT * FROM workspace_drafts WHERE user_id = ? AND id = ? LIMIT 1")
    .bind(user.id, cleanId)
    .first();

  return {
    ok: true,
    status: 200,
    draft: {
      id: saved.id,
      thread_id: saved.thread_id || null,
      draft_type: saved.draft_type,
      safe_fields: JSON.parse(saved.safe_fields_json || "{}"),
      revision: Number(saved.revision),
      expires_at: toIsoDateTime(saved.expires_at),
      updated_at: toIsoDateTime(saved.updated_at)
    }
  };
}

/**
 * W11: GET /api/app/workspace/drafts/:id
 */
export async function handleWorkspaceGetDraft(env, user, draftId) {
  const verified = requireVerifiedCustomer(user);
  if (!verified.ok) return verified;
  const gate = await ensureWorkspaceEnabledOrFallback(env, user);
  if (!gate.ok) return gate;

  const cleanId = String(draftId || "").trim();
  const row = await env.DB.prepare("SELECT * FROM workspace_drafts WHERE user_id = ? AND id = ? LIMIT 1")
    .bind(user.id, cleanId)
    .first();
  if (!row) {
    return { ok: false, status: 404, code: "DRAFT_NOT_FOUND", message: "Draft not found." };
  }
  if (row.expires_at) {
    const expMs = Date.parse(toIsoDateTime(row.expires_at, ""));
    if (Number.isFinite(expMs) && expMs <= Date.now()) {
      await env.DB.prepare("DELETE FROM workspace_drafts WHERE user_id = ? AND id = ?")
        .bind(user.id, cleanId)
        .run();
      return { ok: false, status: 404, code: "DRAFT_NOT_FOUND", message: "Draft not found." };
    }
  }
  return {
    ok: true,
    status: 200,
    draft: {
      id: row.id,
      thread_id: row.thread_id || null,
      draft_type: row.draft_type,
      safe_fields: JSON.parse(row.safe_fields_json || "{}"),
      revision: Number(row.revision),
      expires_at: toIsoDateTime(row.expires_at),
      updated_at: toIsoDateTime(row.updated_at)
    }
  };
}

/**
 * W12: DELETE /api/app/workspace/drafts/:id
 */
export async function handleWorkspaceDeleteDraft(env, user, draftId) {
  const verified = requireVerifiedCustomer(user);
  if (!verified.ok) return verified;
  const gate = await ensureWorkspaceEnabledOrFallback(env, user);
  if (!gate.ok) return gate;

  const cleanId = String(draftId || "").trim();
  const del = await env.DB.prepare("DELETE FROM workspace_drafts WHERE user_id = ? AND id = ?")
    .bind(user.id, cleanId)
    .run();
  if (Number(del?.meta?.changes || 0) === 0) {
    return { ok: false, status: 404, code: "DRAFT_NOT_FOUND", message: "Draft not found." };
  }
  return { ok: true, status: 200, deleted: true, id: cleanId };
}

/**
 * W13: PATCH /api/app/workspace/preferences
 */
export async function handleWorkspacePatchPreferences(env, user, body = {}) {
  const verified = requireVerifiedCustomer(user);
  if (!verified.ok) return verified;
  const gate = await ensureWorkspaceEnabledOrFallback(env, user);
  if (!gate.ok) return gate;

  const current = await ensureWorkspacePreferences(env, user.id);
  if (body?.expected_revision !== undefined && Number(body.expected_revision) !== current.revision) {
    return {
      ok: false,
      status: 409,
      code: "PREFERENCES_REVISION_CONFLICT",
      message: "Preferences changed in another session. Refresh to sync.",
      current_revision: current.revision
    };
  }

  let nextTheme = current.theme;
  if (body?.theme !== undefined) {
    const t = String(body.theme).trim().toLowerCase();
    if (!["dark", "light", "system"].includes(t)) {
      return { ok: false, status: 422, code: "INVALID_THEME", message: "Theme must be dark, light, or system." };
    }
    nextTheme = t;
  }

  const nextReduced = body?.reduced_motion !== undefined ? Boolean(body.reduced_motion) : current.reduced_motion;
  const nextInspector = body?.inspector_open !== undefined ? Boolean(body.inspector_open) : current.inspector_open;
  const nextAiOptIn = body?.ai_opt_in !== undefined ? Boolean(body.ai_opt_in) : current.ai_opt_in;
  let nextPins = current.sidebar_pins;
  if (body?.sidebar_pins !== undefined) {
    if (!Array.isArray(body.sidebar_pins) || body.sidebar_pins.length > 20) {
      return { ok: false, status: 422, code: "INVALID_SIDEBAR_PINS", message: "sidebar_pins must be an array of up to 20 thread IDs." };
    }
    nextPins = body.sidebar_pins.map((id) => sanitizePlainText(id, 128)).filter(Boolean);
  }

  const ts = new Date().toISOString();
  const upd = await env.DB.prepare(
    `UPDATE workspace_preferences
       SET theme = ?, reduced_motion = ?, inspector_open = ?,
           sidebar_pins_json = ?, ai_opt_in = ?,
           revision = revision + 1, updated_at = ?
     WHERE user_id = ? AND revision = ?`
  )
    .bind(
      nextTheme,
      nextReduced ? 1 : 0,
      nextInspector ? 1 : 0,
      JSON.stringify(nextPins),
      nextAiOptIn ? 1 : 0,
      ts,
      user.id,
      current.revision
    )
    .run();

  if (Number(upd?.meta?.changes || 0) !== 1) {
    return { ok: false, status: 409, code: "PREFERENCES_REVISION_CONFLICT", message: "Preferences updated concurrently." };
  }

  const updated = await ensureWorkspacePreferences(env, user.id);
  return {
    ok: true,
    status: 200,
    preferences: updated
  };
}

/**
 * W14: GET /api/app/workspace/search
 * Bounded tenant-scoped search over threads, safe messages, campaigns, orders, and support tickets.
 */
export async function handleWorkspaceSearch(env, user, query = {}) {
  const verified = requireVerifiedCustomer(user);
  if (!verified.ok) return verified;
  const gate = await ensureWorkspaceEnabledOrFallback(env, user);
  if (!gate.ok) return gate;

  const rawQ = String(query.q || "").trim();
  if (!rawQ) {
    return {
      ok: true,
      status: 200,
      as_of: new Date().toISOString(),
      query: "",
      results: { threads: [], messages: [], campaigns: [], orders: [], support_tickets: [] }
    };
  }
  if (rawQ.length > 160) {
    return { ok: false, status: 422, code: "SEARCH_QUERY_TOO_LONG", message: "Search query must be <= 160 characters." };
  }
  const limit = Math.max(1, Math.min(25, Number(query.limit) || 10));
  const likePattern = `%${escapeLikePattern(rawQ)}%`;

  const [threadsRes, messagesRes, campaignsRes, ordersRes, ticketsRes] = await Promise.all([
    env.DB.prepare(
      `SELECT id, kind, scope_id, title, subtitle, status_label
       FROM workspace_threads
       WHERE user_id = ? AND (title LIKE ? ESCAPE '\\' OR subtitle LIKE ? ESCAPE '\\')
       ORDER BY last_activity_at DESC LIMIT ?`
    )
      .bind(user.id, likePattern, likePattern, limit)
      .all(),
    env.DB.prepare(
      `SELECT id, thread_id, seq, kind, author_kind, safe_text, created_at
       FROM workspace_messages
       WHERE user_id = ? AND safe_text LIKE ? ESCAPE '\\'
       ORDER BY created_at DESC LIMIT ?`
    )
      .bind(user.id, likePattern, limit)
      .all(),
    env.DB.prepare(
      `SELECT id, app_name, app_package, status, delivery_state
       FROM campaigns
       WHERE user_id = ? AND (app_name LIKE ? ESCAPE '\\' OR app_package LIKE ? ESCAPE '\\')
       ORDER BY updated_at DESC LIMIT ?`
    )
      .bind(user.id, likePattern, likePattern, limit)
      .all(),
    env.DB.prepare(
      `SELECT id, plan_tier, lifecycle_state, status, amount_cents, currency, created_at
       FROM payment_orders
       WHERE user_id = ? AND (id LIKE ? ESCAPE '\\' OR plan_tier LIKE ? ESCAPE '\\')
       ORDER BY created_at DESC LIMIT ?`
    )
      .bind(user.id, likePattern, likePattern, limit)
      .all(),
    env.DB.prepare(
      `SELECT id, subject, category, state, updated_at
       FROM v12b_support_tickets
       WHERE user_id = ? AND subject LIKE ? ESCAPE '\\'
       ORDER BY updated_at DESC LIMIT ?`
    )
      .bind(user.id, likePattern, limit)
      .all()
  ]);

  return {
    ok: true,
    status: 200,
    as_of: new Date().toISOString(),
    schema_version: WORKSPACE_SCHEMA_VERSION,
    query: sanitizePlainText(rawQ, 160),
    results: {
      threads: threadsRes.results || [],
      messages: (messagesRes.results || []).map((m) => ({
        id: m.id,
        thread_id: m.thread_id,
        seq: Number(m.seq),
        kind: m.kind,
        author_kind: m.author_kind,
        snippet: sanitizePlainText(m.safe_text, 220),
        created_at: toIsoDateTime(m.created_at)
      })),
      campaigns: campaignsRes.results || [],
      orders: ordersRes.results || [],
      support_tickets: ticketsRes.results || []
    }
  };
}

// ============================================================================
// 8. Scheduled Retention Pruning (Owner Decision O02 — 30d Drafts / 180d Events & Messages)
// ============================================================================
// HARD INVARIANT: NEVER deletes workspace_action_receipts, workspace_threads,
// payment_orders, order_settlement_receipts, payment_fulfillments, service_entitlements,
// campaign_entitlements, qa_runs, qa_artifacts, evidence_records, or campaigns.

export async function pruneWorkspaceRetentionV13(env, { nowIso, batchLimit = 500 } = {}) {
  const parsedNow = nowIso ? Date.parse(toIsoDateTime(nowIso, "")) : Date.now();
  const nowMs = Number.isFinite(parsedNow) ? parsedNow : Date.now();
  const effectiveNowIso = new Date(nowMs).toISOString();
  const boundedLimit = Math.max(1, Math.min(5000, Math.trunc(Number(batchLimit) || 500)));

  const cutoffDraftIso = new Date(nowMs - DEFAULT_DRAFT_TTL_DAYS * 86400 * 1000).toISOString();
  const cutoffEventIso = new Date(nowMs - WORKSPACE_EVENT_RETENTION_DAYS * 86400 * 1000).toISOString();
  const cutoffMessageIso = new Date(nowMs - WORKSPACE_MESSAGE_RETENTION_DAYS * 86400 * 1000).toISOString();

  if (!env?.DB) {
    return {
      ok: true,
      skipped: true,
      reason: "NO_DB_BINDING",
      now_iso: effectiveNowIso,
      cutoff_draft_30d_iso: cutoffDraftIso,
      cutoff_event_180d_iso: cutoffEventIso,
      cutoff_message_180d_iso: cutoffMessageIso,
      deleted_drafts: 0,
      deleted_events: 0,
      deleted_messages: 0
    };
  }

  const schemaRow = await env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'workspace_threads' LIMIT 1"
  ).first();
  if (!schemaRow?.name) {
    return {
      ok: true,
      skipped: true,
      reason: "SCHEMA_NOT_MIGRATED",
      now_iso: effectiveNowIso,
      cutoff_draft_30d_iso: cutoffDraftIso,
      cutoff_event_180d_iso: cutoffEventIso,
      cutoff_message_180d_iso: cutoffMessageIso,
      deleted_drafts: 0,
      deleted_events: 0,
      deleted_messages: 0
    };
  }

  // 1. Delete expired safe workflow drafts (expires_at <= nowIso OR updated_at < cutoff30d)
  const draftDel = await env.DB.prepare(
    `DELETE FROM workspace_drafts
      WHERE rowid IN (
        SELECT rowid
          FROM workspace_drafts
         WHERE julianday(expires_at) <= julianday(?)
            OR julianday(updated_at) < julianday(?)
         ORDER BY updated_at ASC
         LIMIT ?
      )`
  )
    .bind(effectiveNowIso, cutoffDraftIso, boundedLimit)
    .run();
  const deletedDrafts = Number(draftDel?.meta?.changes || 0);

  // 2. Delete aged workspace_events (> 180 days) BEFORE aged workspace_messages
  const eventDel = await env.DB.prepare(
    `DELETE FROM workspace_events
      WHERE cursor IN (
        SELECT cursor
          FROM workspace_events
         WHERE julianday(created_at) < julianday(?)
         ORDER BY cursor ASC
         LIMIT ?
      )`
  )
    .bind(cutoffEventIso, boundedLimit)
    .run();
  const deletedEvents = Number(eventDel?.meta?.changes || 0);

  // 3. Delete aged workspace_messages (> 180 days), strictly respecting ON DELETE RESTRICT
  //    on workspace_messages(supersedes_id) and skipping any message referenced by an
  //    immutable workspace_action_receipts row.
  let deletedMessages = 0;
  let remainingMsgBudget = boundedLimit;
  for (let pass = 0; pass < 4 && remainingMsgBudget > 0; pass += 1) {
    const msgDel = await env.DB.prepare(
      `DELETE FROM workspace_messages
        WHERE id IN (
          SELECT m.id
            FROM workspace_messages m
           WHERE julianday(m.created_at) < julianday(?)
             AND NOT EXISTS (
               SELECT 1 FROM workspace_messages child
                WHERE child.supersedes_id = m.id
             )
             AND NOT EXISTS (
               SELECT 1 FROM workspace_action_receipts r
                WHERE r.user_id = m.user_id AND r.entity_id = m.id
             )
           ORDER BY m.created_at ASC, m.seq DESC
           LIMIT ?
        )`
    )
      .bind(cutoffMessageIso, remainingMsgBudget)
      .run();
    const passDeleted = Number(msgDel?.meta?.changes || 0);
    deletedMessages += passDeleted;
    remainingMsgBudget -= passDeleted;
    if (passDeleted === 0) break;
  }

  if (deletedDrafts > 0 || deletedEvents > 0 || deletedMessages > 0) {
    logStructured("info", "v13.retention_pruned", {
      deleted_drafts: deletedDrafts,
      deleted_events: deletedEvents,
      deleted_messages: deletedMessages,
      cutoff_draft_30d_iso: cutoffDraftIso,
      cutoff_event_180d_iso: cutoffEventIso,
      cutoff_message_180d_iso: cutoffMessageIso
    });
  }

  return {
    ok: true,
    skipped: false,
    now_iso: effectiveNowIso,
    cutoff_draft_30d_iso: cutoffDraftIso,
    cutoff_event_180d_iso: cutoffEventIso,
    cutoff_message_180d_iso: cutoffMessageIso,
    deleted_drafts: deletedDrafts,
    deleted_events: deletedEvents,
    deleted_messages: deletedMessages
  };
}
