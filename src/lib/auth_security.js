/**
 * GOOtester V12 — Authentication, Identity Separation, Session Hardening,
 * Strict CORS/CSRF, Fail-Closed Atomic Rate Limiting, Input Validation,
 * Scoped API Keys & Admin Step-Up Authorization.
 */

import {
  base64UrlToBytes,
  decodeUtf8Strict,
  generateRequestId,
  hashPasswordV12,
  randomBase64UrlToken,
  randomOpaqueToken,
  redactValue,
  sha256Base64Url,
  sha256Hex,
  timingSafeEqualStr,
  validatePasswordInput,
  verifyPasswordV12
} from "./crypto_utils.js";

const TEXT_ENCODER = new TextEncoder();

function withFetchTimeout(init = {}, ms = 10_000) {
  const base = init && typeof init === "object" ? init : {};
  if (base.signal || typeof AbortSignal === "undefined" || typeof AbortSignal.timeout !== "function") {
    return base;
  }
  return { ...base, signal: AbortSignal.timeout(ms) };
}

const DUMMY_PBKDF2_V2_HASH =
  "pbkdf2_sha256$v2$100000$00112233445566778899aabbccddeeff$00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";

export const PRODUCTION_ALLOWED_ORIGINS = Object.freeze([
  "https://gootester.com",
  "https://www.gootester.com",
  "https://dashboard.gootester.com",
  "https://admin.gootester.com",
  "https://totentung.tech",
  "https://gootester.totentung.tech"
]);

export const LOCAL_TEST_ALLOWED_ORIGINS = Object.freeze([
  "http://127.0.0.1:8787",
  "http://localhost:8787",
  "http://localhost:3000",
  "http://127.0.0.1:3000"
]);

export const AGENT_API_KEY_SCOPES = Object.freeze([
  "agent:campaign:read",
  "agent:campaign:write",
  "agent:release:write",
  "agent:qa:trigger",
  "agent:packet:export"
]);

export const ALLOWED_API_KEY_SCOPES = Object.freeze([
  "ci:release",
  "ci:read",
  "ci:release:write",
  "ci:status:read",
  ...AGENT_API_KEY_SCOPES
]);

const API_KEY_SCOPE_EQUIVALENTS = Object.freeze({
  "agent:campaign:read": Object.freeze(["agent:campaign:read", "ci:status:read", "ci:read"]),
  "ci:read": Object.freeze(["ci:read", "ci:status:read", "agent:campaign:read"]),
  "ci:status:read": Object.freeze(["ci:status:read", "ci:read", "agent:campaign:read"]),
  "agent:release:write": Object.freeze(["agent:release:write", "ci:release:write", "ci:release"]),
  "ci:release": Object.freeze(["ci:release", "ci:release:write", "agent:release:write"]),
  "ci:release:write": Object.freeze(["ci:release:write", "ci:release", "agent:release:write"]),
  "agent:campaign:write": Object.freeze(["agent:campaign:write"]),
  "agent:qa:trigger": Object.freeze(["agent:qa:trigger"]),
  "agent:packet:export": Object.freeze(["agent:packet:export"])
});

export function hasApiKeyScope(grantedScopes, requiredScope) {
  if (!requiredScope) return true;
  if (!Array.isArray(grantedScopes) || grantedScopes.length === 0) return false;
  if (grantedScopes.includes(requiredScope)) return true;
  const equiv = API_KEY_SCOPE_EQUIVALENTS[requiredScope];
  if (!equiv) return false;
  return equiv.some((s) => grantedScopes.includes(s));
}

export function hasAllApiKeyScopes(grantedScopes, requiredScopes = []) {
  const list = Array.isArray(requiredScopes) ? requiredScopes : [requiredScopes];
  for (const req of list) {
    if (req && !hasApiKeyScope(grantedScopes, req)) return false;
  }
  return true;
}
export const SESSION_COOKIE_NAME = "gootester_session";
export const OAUTH_BIND_COOKIE_NAME = "gootester_oauth_bind";
export const CSRF_COOKIE_NAME = "gootester_csrf";

export function getSessionCookieName(env = {}) {
  const configured = typeof env?.SESSION_COOKIE_NAME === "string" ? env.SESSION_COOKIE_NAME.trim() : "";
  if (configured && /^[A-Za-z0-9_-]{3,64}$/.test(configured)) {
    return configured;
  }
  return SESSION_COOKIE_NAME;
}

export const DEFAULT_SESSION_ABSOLUTE_SECONDS = 7 * 24 * 60 * 60; // 7 days
export const DEFAULT_SESSION_IDLE_SECONDS = 24 * 60 * 60; // 24 hours
export const EMAIL_VERIFY_TTL_MINUTES = 10;
export const EMAIL_VERIFY_OTP_TTL_MINUTES = 10;
export const PASSWORD_RESET_TTL_MINUTES = 10;
export const PASSWORD_RESET_OTP_TTL_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 5;
export const LINK_IDENTITY_TTL_MINUTES = 15;
export const OAUTH_STATE_TTL_MINUTES = 10;
export const ADMIN_STEPUP_TTL_MINUTES = 10;

// ============================================================================
// Normalization, Cookie & Origin Helpers
// ============================================================================

export function normalizeEmail(rawEmail) {
  if (typeof rawEmail !== "string") return null;
  const trimmed = rawEmail.trim().toLowerCase();
  if (!trimmed || trimmed.length > 254) return null;
  if (/[\r\n\t\0\s]/.test(trimmed)) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) return null;
  return trimmed;
}

export function isLocalOrTestEnv(env) {
  const appEnv = String(env?.APP_ENV || "").trim().toLowerCase();
  return appEnv === "local" || appEnv === "test";
}

export function getAllowedOrigins(env = {}) {
  const origins = new Set();
  const configured = typeof env?.ALLOWED_ORIGINS === "string" ? env.ALLOWED_ORIGINS.trim() : "";
  if (configured) {
    for (const part of configured.split(",")) {
      const o = part.trim().replace(/\/+$/, "");
      if (o && o !== "*" && /^https?:\/\/[^/\s]+$/i.test(o)) {
        origins.add(o);
      }
    }
  } else {
    for (const o of PRODUCTION_ALLOWED_ORIGINS) {
      origins.add(o);
    }
  }

  for (const key of ["PUBLIC_ORIGIN", "DASHBOARD_ORIGIN", "ADMIN_ORIGIN"]) {
    const val = typeof env?.[key] === "string" ? env[key].trim() : "";
    if (val && /^https?:\/\/[^/\s]+$/i.test(val)) {
      origins.add(val.replace(/\/+$/, ""));
    }
  }

  if (isLocalOrTestEnv(env)) {
    for (const o of LOCAL_TEST_ALLOWED_ORIGINS) {
      origins.add(o);
    }
  }

  // Never allow localhost, 127.0.0.1, or *.workers.dev outside local/test unless explicitly opted in
  if (!isLocalOrTestEnv(env)) {
    const allowWorkersDev = String(env?.ALLOW_WORKERS_DEV || "").toLowerCase() === "true";
    for (const o of Array.from(origins)) {
      if (o.includes("localhost") || o.includes("127.0.0.1") || (!allowWorkersDev && o.endsWith(".workers.dev"))) {
        origins.delete(o);
      }
    }
  }

  return origins;
}

export function parseCookies(request) {
  const map = new Map();
  const raw = request?.headers?.get("Cookie") || "";
  if (!raw) return map;
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      map.set(key, val);
    }
  }
  return map;
}

export function parseCookieValues(request, cookieName) {
  const values = [];
  const raw = request?.headers?.get("Cookie") || "";
  if (!raw || !cookieName) return values;
  const seen = new Set();
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    if (key !== cookieName) continue;
    const val = part.slice(idx + 1).trim();
    if (val && !seen.has(val)) {
      seen.add(val);
      values.push(val);
    }
  }
  return values;
}

function shouldSetSecureCookie(env = {}, requestOrUrl = null) {
  if (!isLocalOrTestEnv(env)) {
    return true;
  }
  const forceFlag = String(env?.FORCE_SECURE_COOKIES || "").trim().toLowerCase();
  if (forceFlag === "true") return true;
  if (forceFlag === "false") return false;
  const rawUrl =
    typeof requestOrUrl === "string"
      ? requestOrUrl
      : requestOrUrl && typeof requestOrUrl.url === "string"
        ? requestOrUrl.url
        : "";
  if (rawUrl) {
    try {
      return new URL(rawUrl).protocol === "https:";
    } catch (_) {
      return false;
    }
  }
  return false;
}

function isAccountStateBlocked(userRow) {
  const st = typeof userRow?.account_state === "string" ? userRow.account_state.trim().toLowerCase() : "";
  return Boolean(st && st !== "active");
}

export function resolveCookieDomain(env = {}, requestOrUrl = null) {
  const configured = typeof env?.COOKIE_DOMAIN === "string" ? env.COOKIE_DOMAIN.trim() : "";
  let rawUrl = "";
  if (typeof requestOrUrl === "string") {
    rawUrl = requestOrUrl;
  } else if (requestOrUrl && typeof requestOrUrl.url === "string") {
    rawUrl = requestOrUrl.url;
  }
  if (rawUrl) {
    try {
      const host = new URL(rawUrl).hostname.toLowerCase();
      if (host === "gootester.com" || host.endsWith(".gootester.com")) {
        return configured || ".gootester.com";
      }
      if (configured) {
        const bare = configured.replace(/^\.+/, "").toLowerCase();
        if (host === bare || host.endsWith(`.${bare}`)) {
          return configured;
        }
      }
      return "";
    } catch (_) {
      return "";
    }
  }
  if (!isLocalOrTestEnv(env) && configured) {
    return configured;
  }
  return "";
}

export function buildHostOnlyCookie(
  name,
  value,
  { maxAge = 0, secure = true, httpOnly = true, sameSite = "Lax", domain = "" } = {}
) {
  const parts = [`${name}=${value}`, "Path=/", `Max-Age=${Math.max(0, Math.floor(maxAge))}`];
  if (domain && typeof domain === "string" && domain.trim()) {
    parts.push(`Domain=${domain.trim()}`);
  }
  if (httpOnly) parts.push("HttpOnly");
  if (secure) parts.push("Secure");
  parts.push(`SameSite=${sameSite}`);
  return parts.join("; ");
}

export function getClientIp(request) {
  return (
    request?.headers?.get("CF-Connecting-IP") ||
    request?.headers?.get("X-Forwarded-For")?.split(",")[0]?.trim() ||
    "0.0.0.0"
  );
}

// ============================================================================
// Strict CORS & CSRF Verification (B03)
// ============================================================================

function getAllowedOriginsForRequest(request, url, env = {}) {
  let reqHost = "";
  if (url && typeof url.hostname === "string") {
    reqHost = url.hostname.toLowerCase();
  } else if (request && typeof request.url === "string") {
    try {
      reqHost = new URL(request.url).hostname.toLowerCase();
    } catch (_) {
      reqHost = "";
    }
  }

  let adminOrigin = "https://admin.gootester.com";
  let adminHost = "admin.gootester.com";
  const configuredAdminOrigin = typeof env?.ADMIN_ORIGIN === "string" ? env.ADMIN_ORIGIN.trim().replace(/\/+$/, "") : "";
  if (configuredAdminOrigin && /^https?:\/\/[^/\s]+$/i.test(configuredAdminOrigin)) {
    try {
      const parsedAdmin = new URL(configuredAdminOrigin);
      adminOrigin = parsedAdmin.origin;
      adminHost = parsedAdmin.hostname.toLowerCase();
    } catch (_) {
      // keep defaults
    }
  }

  // Strict Admin Host Isolation (P1-4): never allow public/marketing/legacy origins to perform
  // credentialed CORS or CSRF mutations against admin.gootester.com.
  if (
    reqHost === "admin.gootester.com" ||
    (adminHost && reqHost === adminHost && adminHost !== "localhost" && adminHost !== "127.0.0.1")
  ) {
    return new Set([adminOrigin]);
  }

  return getAllowedOrigins(env);
}

export function buildCorsHeaders(request, env = {}) {
  const origin = (request?.headers?.get("Origin") || "").trim();
  const allowed = getAllowedOriginsForRequest(request, null, env);
  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, Idempotency-Key, X-CSRF-Token, X-Admin-StepUp-Token, X-Worker-Protocol, X-Worker-Device-Id, X-Worker-Timestamp, X-Worker-Nonce, X-Worker-Signature, webhook-id, webhook-timestamp, webhook-signature",
    "Vary": "Origin"
  };

  if (origin && origin !== "null" && allowed.has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Credentials"] = "true";
  }

  return headers;
}

export function verifyCsrf(request, url, env = {}, options = {}) {
  const method = String(request?.method || "GET").toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return { ok: true };
  }

  const allowedOrigins = getAllowedOriginsForRequest(request, url, env);
  const origin = (request?.headers?.get("Origin") || "").trim();
  const secFetchSite = (request?.headers?.get("Sec-Fetch-Site") || "").trim().toLowerCase();
  const cookies = parseCookies(request);
  const hasSessionCookie = cookies.has(getSessionCookieName(env));
  const requireOrigin = Boolean(options.requireOrigin || hasSessionCookie);

  // Reject cross-site fetch metadata immediately on state mutations
  if (secFetchSite === "cross-site") {
    return {
      ok: false,
      status: 403,
      code: "CSRF_CROSS_SITE_DENIED",
      message: "Cross-site state-changing request rejected."
    };
  }

  // Always reject explicit "null" Origin (e.g. sandboxed iframes / data URLs)
  if (origin === "null") {
    return {
      ok: false,
      status: 403,
      code: "CSRF_ORIGIN_DENIED",
      message: "Untrusted null Origin header rejected."
    };
  }

  if (!origin) {
    if (requireOrigin) {
      return {
        ok: false,
        status: 403,
        code: "CSRF_ORIGIN_MISSING",
        message: "Missing Origin header on cookie-authenticated mutation."
      };
    }
    return { ok: true };
  }

  const originTrusted = allowedOrigins.has(origin);
  if (!originTrusted) {
    return {
      ok: false,
      status: 403,
      code: "CSRF_ORIGIN_DENIED",
      message: "Request Origin is not in the trusted allowlist."
    };
  }

  // Optional double-submit CSRF token check when cookie is set or explicitly required
  const csrfCookie = cookies.get(CSRF_COOKIE_NAME) || "";
  if (options.requireCsrfToken || csrfCookie) {
    const csrfHeader = (request?.headers?.get("X-CSRF-Token") || "").trim();
    if (!csrfCookie || !csrfHeader || !timingSafeEqualStr(csrfCookie, csrfHeader)) {
      return {
        ok: false,
        status: 403,
        code: "CSRF_TOKEN_INVALID",
        message: "Missing or invalid CSRF token."
      };
    }
  }

  return { ok: true };
}

// ============================================================================
// Atomic Fail-Closed Rate Limiter (B02)
// ============================================================================

export async function enforceRateLimit(env, bucketKey, maxHits, windowSeconds, failClosed = true) {
  const limit = Math.max(1, Math.floor(Number(maxHits) || 1));
  const winSec = Math.max(1, Math.floor(Number(windowSeconds) || 60));
  const key = String(bucketKey || "").trim().slice(0, 180);
  if (!key) {
    return {
      allowed: false,
      status: 400,
      code: "INVALID_RATE_LIMIT_KEY",
      message: "Invalid rate limit bucket key."
    };
  }

  try {
    if (!env?.DB || typeof env.DB.prepare !== "function") {
      throw new Error("DB binding unavailable");
    }
    const windowOffset = `-${winSec} seconds`;
    const row = await env.DB.prepare(`
      INSERT INTO rate_limits (bucket_key, hit_count, window_start)
      VALUES (?, 1, datetime('now'))
      ON CONFLICT(bucket_key) DO UPDATE SET
        hit_count = CASE
          WHEN rate_limits.window_start <= datetime('now', ?) THEN 1
          ELSE rate_limits.hit_count + 1
        END,
        window_start = CASE
          WHEN rate_limits.window_start <= datetime('now', ?) THEN datetime('now')
          ELSE rate_limits.window_start
        END
      RETURNING hit_count, window_start
    `).bind(key, windowOffset, windowOffset).first();

    if (!row || typeof row.hit_count !== "number") {
      throw new Error("Rate limit state unavailable");
    }

    if (row.hit_count > limit) {
      return {
        allowed: false,
        status: 429,
        code: "RATE_LIMITED",
        remaining: 0,
        hit_count: row.hit_count,
        retry_after_seconds: winSec,
        message: "Too many requests. Please wait before retrying."
      };
    }

    return {
      allowed: true,
      status: 200,
      remaining: Math.max(0, limit - row.hit_count),
      hit_count: row.hit_count,
      retry_after_seconds: 0
    };
  } catch (_) {
    if (failClosed) {
      return {
        allowed: false,
        status: 503,
        code: "RATE_LIMITER_UNAVAILABLE",
        remaining: 0,
        retry_after_seconds: 10,
        message: "Rate limiting service is temporarily unavailable. Please retry shortly."
      };
    }
    return {
      allowed: true,
      status: 200,
      degraded: true,
      remaining: 1,
      retry_after_seconds: 0
    };
  }
}

// ============================================================================
// Strict JSON Input Validator (B01)
// ============================================================================

const FORBIDDEN_PROTO_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function containsForbiddenKeys(val, depth = 0) {
  if (depth > 12 || val === null || typeof val !== "object") return false;
  if (Array.isArray(val)) {
    for (const item of val) {
      if (containsForbiddenKeys(item, depth + 1)) return true;
    }
    return false;
  }
  for (const key of Object.keys(val)) {
    if (FORBIDDEN_PROTO_KEYS.has(key)) return true;
    if (containsForbiddenKeys(val[key], depth + 1)) return true;
  }
  return false;
}

export async function readValidatedJson(request, maxBytes = 32768, options = {}) {
  const limit = Math.max(64, Math.floor(Number(maxBytes) || 32768));
  const contentType = (request?.headers?.get("Content-Type") || "").trim().toLowerCase();
  const mimeType = contentType.split(";")[0].trim();

  if (mimeType !== "application/json") {
    return {
      ok: false,
      status: 415,
      code: "UNSUPPORTED_MEDIA_TYPE",
      message: "Content-Type header must be application/json."
    };
  }

  const contentLengthRaw = request?.headers?.get("Content-Length");
  if (contentLengthRaw !== null && contentLengthRaw !== undefined && contentLengthRaw !== "") {
    const declaredLen = Number(contentLengthRaw);
    if (!Number.isFinite(declaredLen) || declaredLen < 0) {
      return {
        ok: false,
        status: 400,
        code: "INVALID_CONTENT_LENGTH",
        message: "Invalid Content-Length header."
      };
    }
    if (declaredLen > limit) {
      return {
        ok: false,
        status: 413,
        code: "PAYLOAD_TOO_LARGE",
        message: `Request body exceeds maximum size of ${limit} bytes.`
      };
    }
  }

  let rawBytes;
  try {
    if (request.body && typeof request.body.getReader === "function") {
      const reader = request.body.getReader();
      const chunks = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
        total += chunk.byteLength;
        if (total > limit) {
          try { await reader.cancel(); } catch (_) {}
          return {
            ok: false,
            status: 413,
            code: "PAYLOAD_TOO_LARGE",
            message: `Request body exceeds maximum size of ${limit} bytes.`
          };
        }
        chunks.push(chunk);
      }
      rawBytes = new Uint8Array(total);
      let offset = 0;
      for (const c of chunks) {
        rawBytes.set(c, offset);
        offset += c.byteLength;
      }
    } else {
      const buf = await request.arrayBuffer();
      if (buf.byteLength > limit) {
        return {
          ok: false,
          status: 413,
          code: "PAYLOAD_TOO_LARGE",
          message: `Request body exceeds maximum size of ${limit} bytes.`
        };
      }
      rawBytes = new Uint8Array(buf);
    }
  } catch (_) {
    return {
      ok: false,
      status: 400,
      code: "BODY_READ_FAILED",
      message: "Unable to read request body."
    };
  }

  if (rawBytes.byteLength === 0) {
    if (options.allowEmpty) {
      return { ok: true, data: {}, rawBytes };
    }
    return {
      ok: false,
      status: 400,
      code: "EMPTY_BODY",
      message: "JSON request body is required."
    };
  }

  let text;
  try {
    text = decodeUtf8Strict(rawBytes);
  } catch (_) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_UTF8",
      message: "Request body must be valid UTF-8."
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (_) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_JSON",
      message: "Malformed JSON payload."
    };
  }

  if (parsed === null || typeof parsed !== "object" || (!options.allowArray && Array.isArray(parsed))) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_JSON_OBJECT",
      message: "JSON body must be an object."
    };
  }

  if (containsForbiddenKeys(parsed)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_INPUT_KEYS",
      message: "Request body contains prohibited property names."
    };
  }

  return { ok: true, data: parsed, rawBytes };
}

// ============================================================================
// Redacted Audit Logging
// ============================================================================

export async function writeRedactedAuditLog(
  env,
  {
    userId = null,
    actorType = "system",
    eventType,
    targetId = null,
    ipAddress = "0.0.0.0",
    metadata = {},
    requestId = null,
    outcome = "success"
  }
) {
  const safeMeta = redactValue(metadata || {});
  const reqId = requestId || generateRequestId();
  try {
    await env.DB.prepare(`
      INSERT INTO audit_logs (user_id, actor_type, event_type, target_id, ip_address, metadata_json, request_id, outcome)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      userId,
      String(actorType || "system").slice(0, 40),
      String(eventType || "unknown").slice(0, 120),
      targetId ? String(targetId).slice(0, 120) : null,
      String(ipAddress || "0.0.0.0").slice(0, 64),
      JSON.stringify(safeMeta),
      reqId,
      String(outcome || "success").slice(0, 32)
    ).run();
  } catch (_) {
    // Audit write failures should never expose secrets or crash caller unexpectedly
  }
}

// ============================================================================
// Hashed Session Engine (A05)
// ============================================================================

export function buildSessionCookieHeader(
  rawToken,
  env = {},
  maxAge = DEFAULT_SESSION_ABSOLUTE_SECONDS,
  requestOrUrl = null
) {
  const secure = shouldSetSecureCookie(env, requestOrUrl);
  const domain = resolveCookieDomain(env, requestOrUrl);
  return buildHostOnlyCookie(getSessionCookieName(env), rawToken, {
    maxAge,
    secure,
    httpOnly: true,
    sameSite: "Lax",
    domain
  });
}

export function buildSessionCookieHeaders(
  rawToken,
  env = {},
  maxAge = DEFAULT_SESSION_ABSOLUTE_SECONDS,
  requestOrUrl = null
) {
  const primary = buildSessionCookieHeader(rawToken, env, maxAge, requestOrUrl);
  const domain = resolveCookieDomain(env, requestOrUrl);
  if (!domain) {
    return [primary];
  }
  const hostOnlyClear = buildHostOnlyCookie(getSessionCookieName(env), "", {
    maxAge: 0,
    secure: shouldSetSecureCookie(env, requestOrUrl),
    httpOnly: true,
    sameSite: "Lax"
  });
  return [primary, hostOnlyClear];
}

export function buildClearSessionCookieHeader(env = {}, requestOrUrl = null) {
  const secure = shouldSetSecureCookie(env, requestOrUrl);
  const domain = resolveCookieDomain(env, requestOrUrl);
  return buildHostOnlyCookie(getSessionCookieName(env), "", {
    maxAge: 0,
    secure,
    httpOnly: true,
    sameSite: "Lax",
    domain
  });
}

export function buildClearSessionCookieHeaders(env = {}, requestOrUrl = null) {
  const secure = shouldSetSecureCookie(env, requestOrUrl);
  const domain = resolveCookieDomain(env, requestOrUrl);
  const primary = buildClearSessionCookieHeader(env, requestOrUrl);
  if (!domain) {
    return [primary];
  }
  const hostOnlyClear = buildHostOnlyCookie(getSessionCookieName(env), "", {
    maxAge: 0,
    secure,
    httpOnly: true,
    sameSite: "Lax"
  });
  return [primary, hostOnlyClear];
}

/**
 * Creates a new V12 hashed session. Raw token is NEVER stored in DB or returned in JSON responses.
 */
export async function createSessionForUserV12(env, userId, request, options = {}) {
  const absSeconds = Math.max(
    60,
    Math.min(Number(options.absoluteTtlSeconds) || DEFAULT_SESSION_ABSOLUTE_SECONDS, 30 * 24 * 3600)
  );
  const idleSeconds = Math.max(
    60,
    Math.min(Number(options.idleTtlSeconds) || DEFAULT_SESSION_IDLE_SECONDS, absSeconds)
  );

  const rawToken = randomOpaqueToken("gts_", 32);
  const sessionHash = await sha256Hex(rawToken);
  const dbTokenKey = `v12:${sessionHash}`;
  const ip = getClientIp(request);
  const ua = (request?.headers?.get("User-Agent") || "").slice(0, 180);
  const stepUpExpr = options.stepUpAtNow === true ? "datetime('now')" : "NULL";

  await env.DB.prepare(`
    INSERT INTO sessions (token, session_hash, user_id, ip_address, user_agent, expires_at, idle_expires_at, revoked_at, step_up_at)
    VALUES (?, ?, ?, ?, ?, datetime('now', ?), datetime('now', ?), NULL, ${stepUpExpr})
  `).bind(
    dbTokenKey,
    sessionHash,
    userId,
    ip,
    ua,
    `+${absSeconds} seconds`,
    `+${idleSeconds} seconds`
  ).run();

  const setCookieHeaders = buildSessionCookieHeaders(rawToken, env, absSeconds, request);
  return {
    rawToken,
    sessionHash,
    setCookieHeader: setCookieHeaders[0],
    setCookieHeaders
  };
}

/**
 * Authenticates a request via `gootester_session` cookie using ONLY `session_hash`.
 * Tries all candidate cookies if host-only shadowing duplicates exist, enforces `account_state`,
 * and throttles sliding `idle_expires_at` writes to once every 5 minutes (P1-4, P1-8, P2-4).
 */
export async function getAuthenticatedUserV12(request, env, options = {}) {
  const sessionCookieName = getSessionCookieName(env);
  const candidateTokens = parseCookieValues(request, sessionCookieName)
    .filter((tok) => tok.length >= 16 && tok.length <= 256)
    .slice(0, 8);
  if (candidateTokens.length === 0) {
    return null;
  }

  const idleSeconds = Math.max(60, Number(options.idleTtlSeconds) || DEFAULT_SESSION_IDLE_SECONDS);
  const staleWindowSeconds = Math.min(300, Math.floor(idleSeconds / 2));
  const staleThresholdOffset = `+${Math.max(0, idleSeconds - staleWindowSeconds)} seconds`;

  let matchedRow = null;
  let matchedSessionHash = "";

  for (const rawToken of candidateTokens) {
    const sessionHash = await sha256Hex(rawToken);
    const row = await env.DB.prepare(`
      SELECT s.session_hash, s.expires_at, s.idle_expires_at, s.revoked_at, s.step_up_at,
             (s.step_up_at IS NOT NULL AND s.step_up_at >= datetime('now', '-300 seconds')) AS fresh_idp_stepup_int,
             CASE
               WHEN s.idle_expires_at IS NULL THEN 1
               WHEN julianday(s.idle_expires_at) < julianday(s.expires_at)
                    AND julianday(s.idle_expires_at) <= julianday('now', ?) THEN 1
               ELSE 0
             END AS should_touch_idle,
             (u.password_hash IS NOT NULL AND u.password_hash != '') AS has_password_int,
             u.id, u.email, u.name, u.avatar_url, u.auth_provider, u.email_verified, u.credits, u.role, u.account_state
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.session_hash = ?
        AND s.revoked_at IS NULL
        AND s.expires_at > datetime('now')
        AND (s.idle_expires_at IS NULL OR s.idle_expires_at > datetime('now'))
      LIMIT 1
    `).bind(staleThresholdOffset, sessionHash).first();

    if (row) {
      if (isAccountStateBlocked(row)) {
        return null;
      }
      matchedRow = row;
      matchedSessionHash = sessionHash;
      break;
    }
  }

  if (!matchedRow) {
    return null;
  }

  if (Number(matchedRow.should_touch_idle) === 1) {
    if (options.touchIdle === false) {
      if (typeof options.backgroundWaitUntil === "function") {
        options.backgroundWaitUntil(
          env.DB.prepare(`
            UPDATE sessions
            SET idle_expires_at = MIN(expires_at, datetime('now', ?))
            WHERE session_hash = ? AND revoked_at IS NULL
          `)
            .bind(`+${idleSeconds} seconds`, matchedSessionHash)
            .run()
            .catch(() => {})
        );
      }
    } else {
      await env.DB.prepare(`
        UPDATE sessions
        SET idle_expires_at = MIN(expires_at, datetime('now', ?))
        WHERE session_hash = ? AND revoked_at IS NULL
      `).bind(`+${idleSeconds} seconds`, matchedSessionHash).run();
    }
  }

  return {
    id: matchedRow.id,
    email: matchedRow.email,
    name: matchedRow.name,
    avatar_url: matchedRow.avatar_url || null,
    auth_provider: matchedRow.auth_provider,
    email_verified: Number(matchedRow.email_verified || 0),
    credits: Number(matchedRow.credits || 0),
    role: matchedRow.role,
    account_state: matchedRow.account_state || "active",
    has_password: Boolean(Number(matchedRow.has_password_int || 0)),
    fresh_idp_stepup_available: Boolean(Number(matchedRow.fresh_idp_stepup_int || 0)),
    session_hash_prefix: matchedSessionHash.slice(0, 12)
  };
}

export async function revokeAllUserSessions(env, userId) {
  const res = await env.DB.prepare(`
    UPDATE sessions
    SET revoked_at = datetime('now')
    WHERE user_id = ? AND revoked_at IS NULL
  `).bind(userId).run();
  return Number(res?.meta?.changes || 0);
}

export async function logoutCurrentSession(request, env, reqMeta = {}) {
  const candidateTokens = parseCookieValues(request, getSessionCookieName(env))
    .filter((tok) => tok.length >= 16 && tok.length <= 256)
    .slice(0, 8);
  let revokedUserId = null;

  for (const rawToken of candidateTokens) {
    const sessionHash = await sha256Hex(rawToken);
    const existing = await env.DB.prepare(
      "SELECT user_id FROM sessions WHERE session_hash = ? AND revoked_at IS NULL LIMIT 1"
    ).bind(sessionHash).first();
    if (existing) {
      if (!revokedUserId) revokedUserId = existing.user_id;
      await env.DB.prepare(
        "UPDATE sessions SET revoked_at = datetime('now') WHERE session_hash = ? AND revoked_at IS NULL"
      ).bind(sessionHash).run();
    }
  }

  await writeRedactedAuditLog(env, {
    userId: revokedUserId,
    actorType: "user",
    eventType: "auth.logout_current",
    targetId: revokedUserId,
    ipAddress: reqMeta.ipAddress || getClientIp(request),
    requestId: reqMeta.requestId,
    outcome: "success"
  });

  return {
    ok: true,
    setCookieHeader: buildClearSessionCookieHeader(env, request),
    setCookieHeaders: buildClearSessionCookieHeaders(env, request)
  };
}

export async function logoutAllSessions(env, user, reqMeta = {}) {
  const count = await revokeAllUserSessions(env, user.id);
  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "user",
    eventType: "auth.logout_all",
    targetId: user.id,
    ipAddress: reqMeta.ipAddress || "0.0.0.0",
    requestId: reqMeta.requestId,
    metadata: { revoked_sessions: count },
    outcome: "success"
  });
  return {
    ok: true,
    revoked_sessions: count,
    setCookieHeader: buildClearSessionCookieHeader(env, reqMeta.request || null),
    setCookieHeaders: buildClearSessionCookieHeaders(env, reqMeta.request || null)
  };
}

// ============================================================================
// Purpose-Bound Single-Use Auth Tokens & 6-Digit OTPs (A01, A04, A06)
// ============================================================================

/**
 * Generates a cryptographically uniform numeric OTP using rejection sampling
 * (zero modulo bias) backed by Web Crypto CSPRNG.
 */
export function generateNumericOtp(digits = 6) {
  const len = Math.max(4, Math.min(8, Math.floor(digits)));
  const max = 10 ** len;
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  while (true) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) {
      return String(buf[0] % max).padStart(len, "0");
    }
  }
}

export function normalizeOtpCode(rawCode) {
  if (typeof rawCode !== "string" && typeof rawCode !== "number") return "";
  const cleaned = String(rawCode).trim().replace(/[\s-]+/g, "");
  return /^\d{6}$/.test(cleaned) ? cleaned : "";
}

export async function hashAuthOtp(purpose, userId, otpCode) {
  return sha256Hex(`otp:v1:${purpose}:${userId}:${otpCode}`);
}

function safeParseJsonObject(raw) {
  if (typeof raw !== "string" || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

async function issueAuthToken(env, { userId, purpose, ttlMinutes, metadata = {}, withOtp = false }) {
  const rawToken = randomOpaqueToken("tok_", 32);
  const tokenHash = await sha256Hex(rawToken);
  const tokenId = `atok_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
  let otpCode = null;
  const mergedMeta = { ...(metadata || {}) };
  if (withOtp) {
    otpCode = generateNumericOtp(6);
    mergedMeta.otp_hash = await hashAuthOtp(purpose, userId, otpCode);
    mergedMeta.otp_attempts = 0;
    mergedMeta.otp_max_attempts = OTP_MAX_ATTEMPTS;
    mergedMeta.delivery_mode = "otp_6";
  }
  await env.DB.prepare(`
    INSERT INTO auth_tokens (id, user_id, purpose, token_hash, metadata_json, expires_at, consumed_at)
    VALUES (?, ?, ?, ?, ?, datetime('now', ?), NULL)
  `).bind(
    tokenId,
    userId,
    purpose,
    tokenHash,
    JSON.stringify(mergedMeta),
    `+${Math.max(1, Math.floor(ttlMinutes))} minutes`
  ).run();
  return { tokenId, rawToken, tokenHash, otpCode };
}

async function consumeAuthOtp(env, { email, code, purpose }) {
  const normalizedEmail = normalizeEmail(email);
  const normalizedCode = normalizeOtpCode(code);
  if (!normalizedEmail) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_EMAIL",
      message: "Please enter a valid email address."
    };
  }
  if (!normalizedCode) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_OTP_FORMAT",
      message: "Enter the 6-digit verification code sent to your email."
    };
  }

  const user = await env.DB.prepare("SELECT * FROM users WHERE email = ? LIMIT 1")
    .bind(normalizedEmail)
    .first();

  if (!user) {
    // Perform dummy hash work so timing stays uniform
    await hashAuthOtp(purpose, "usr_dummy_timing", normalizedCode);
    return {
      ok: false,
      status: 400,
      code: "INVALID_OR_EXPIRED_OTP",
      message: "This 6-digit code is invalid or has expired. Request a new code."
    };
  }

  const activeToken = await env.DB.prepare(`
    SELECT id, user_id, purpose, metadata_json, expires_at
    FROM auth_tokens
    WHERE user_id = ?
      AND purpose = ?
      AND consumed_at IS NULL
      AND expires_at > datetime('now')
    ORDER BY created_at DESC, rowid DESC
    LIMIT 1
  `)
    .bind(user.id, purpose)
    .first();

  if (!activeToken) {
    await hashAuthOtp(purpose, user.id, normalizedCode);
    return {
      ok: false,
      status: 400,
      code: "INVALID_OR_EXPIRED_OTP",
      message: "This 6-digit code is invalid or has expired. Request a new code."
    };
  }

  const meta = safeParseJsonObject(activeToken.metadata_json);
  const storedOtpHash = typeof meta.otp_hash === "string" ? meta.otp_hash : "";
  const attempts = Math.max(0, Number(meta.otp_attempts || 0));
  const maxAttempts = Math.max(1, Number(meta.otp_max_attempts || OTP_MAX_ATTEMPTS));

  if (!storedOtpHash) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_OR_EXPIRED_OTP",
      message: "This verification request predates 6-digit codes. Request a fresh 6-digit code."
    };
  }

  if (attempts >= maxAttempts) {
    await env.DB.prepare(`
      UPDATE auth_tokens
      SET consumed_at = datetime('now')
      WHERE id = ? AND consumed_at IS NULL
    `)
      .bind(activeToken.id)
      .run();
    return {
      ok: false,
      status: 429,
      code: "OTP_ATTEMPTS_EXCEEDED",
      message: "Too many incorrect code attempts. Request a new 6-digit code."
    };
  }

  const candidateHash = await hashAuthOtp(purpose, user.id, normalizedCode);
  const matched = timingSafeEqualStr(candidateHash, storedOtpHash);

  if (!matched) {
    // Atomic SQL increment eliminates read-modify-write brute-force race (P1-5)
    const incRow = await env.DB.prepare(`
      UPDATE auth_tokens
      SET metadata_json = json_set(
        COALESCE(metadata_json, '{}'),
        '$.otp_attempts',
        COALESCE(json_extract(metadata_json, '$.otp_attempts'), 0) + 1
      )
      WHERE id = ? AND consumed_at IS NULL
      RETURNING metadata_json
    `)
      .bind(activeToken.id)
      .first();

    if (!incRow) {
      return {
        ok: false,
        status: 400,
        code: "INVALID_OR_EXPIRED_OTP",
        user_id: user.id,
        message: "This 6-digit code is invalid or has expired. Request a new code."
      };
    }

    const updatedMeta = safeParseJsonObject(incRow.metadata_json);
    const nextAttempts = Math.max(1, Number(updatedMeta.otp_attempts || 1));
    const remaining = Math.max(0, maxAttempts - nextAttempts);

    if (nextAttempts >= maxAttempts) {
      await env.DB.prepare(`
        UPDATE auth_tokens
        SET consumed_at = datetime('now')
        WHERE id = ? AND consumed_at IS NULL
      `)
        .bind(activeToken.id)
        .run();
      return {
        ok: false,
        status: 429,
        code: "OTP_ATTEMPTS_EXCEEDED",
        remaining_attempts: 0,
        user_id: user.id,
        message: "Too many incorrect code attempts. Request a new 6-digit code."
      };
    }

    return {
      ok: false,
      status: 400,
      code: "INVALID_OR_EXPIRED_OTP",
      remaining_attempts: remaining,
      user_id: user.id,
      message:
        remaining === 1
          ? "Incorrect 6-digit code. 1 attempt remaining before this code expires."
          : `Incorrect 6-digit code. ${remaining} attempts remaining.`
    };
  }

  // Atomic single-use consumption prevents concurrent replay and attempt-limit races
  const consumed = await env.DB.prepare(`
    UPDATE auth_tokens
    SET consumed_at = datetime('now')
    WHERE id = ?
      AND user_id = ?
      AND purpose = ?
      AND consumed_at IS NULL
      AND expires_at > datetime('now')
      AND COALESCE(json_extract(metadata_json, '$.otp_attempts'), 0) < ?
    RETURNING id, user_id, purpose, metadata_json
  `)
    .bind(activeToken.id, user.id, purpose, maxAttempts)
    .first();

  if (!consumed) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_OR_EXPIRED_OTP",
      message: "This 6-digit code has already been used or expired. Request a new code."
    };
  }

  return { ok: true, user, consumed };
}

async function consumeAuthToken(env, { rawToken, purpose, expectedUserId = null }) {
  if (typeof rawToken !== "string" || rawToken.length < 16 || rawToken.length > 256) {
    return null;
  }
  const tokenHash = await sha256Hex(rawToken);
  const sql = expectedUserId
    ? `
      UPDATE auth_tokens
      SET consumed_at = datetime('now')
      WHERE token_hash = ?
        AND purpose = ?
        AND user_id = ?
        AND consumed_at IS NULL
        AND expires_at > datetime('now')
      RETURNING id, user_id, purpose, metadata_json
    `
    : `
      UPDATE auth_tokens
      SET consumed_at = datetime('now')
      WHERE token_hash = ?
        AND purpose = ?
        AND consumed_at IS NULL
        AND expires_at > datetime('now')
      RETURNING id, user_id, purpose, metadata_json
    `;

  const stmt = expectedUserId
    ? env.DB.prepare(sql).bind(tokenHash, purpose, expectedUserId)
    : env.DB.prepare(sql).bind(tokenHash, purpose);

  return (await stmt.first()) || null;
}

// ============================================================================
// Email Registration, Verification, Login & Password Reset (A01, A04, A06)
// ============================================================================

export function requireVerifiedCustomer(user) {
  if (!user) {
    return {
      ok: false,
      status: 401,
      code: "AUTHENTICATION_REQUIRED",
      message: "Authentication is required."
    };
  }
  if (Number(user.email_verified) !== 1) {
    return {
      ok: false,
      status: 403,
      code: "EMAIL_VERIFICATION_REQUIRED",
      message: "Email verification is required before accessing protected developer features."
    };
  }
  return { ok: true };
}

/**
 * Registers an email/password account in pending unverified state (`email_verified = 0`, `role = 'customer'`).
 * Never issues a verified session before proof of email ownership, and returns non-enumerating response on duplicate emails.
 */
export async function registerEmailUser(env, input, reqMeta = {}) {
  const email = normalizeEmail(input?.email);
  if (!email) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_EMAIL",
      message: "Please enter a valid email address."
    };
  }

  const pwdCheck = validatePasswordInput(input?.password);
  if (!pwdCheck.ok) {
    return {
      ok: false,
      status: 400,
      code: pwdCheck.code,
      message: pwdCheck.message
    };
  }

  const rawName = typeof input?.name === "string" ? input.name.trim() : "";
  const safeName = (rawName || email.split("@")[0] || "Developer").slice(0, 100);

  const genericMessage =
    "If this email is eligible for registration, a 6-digit verification code has been sent to your inbox.";

  const existing = await env.DB.prepare("SELECT id, email_verified FROM users WHERE email = ? LIMIT 1")
    .bind(email)
    .first();

  if (existing) {
    // Non-enumerating response (A06): do NOT reveal existence or overwrite existing credentials
    await writeRedactedAuditLog(env, {
      userId: existing.id,
      actorType: "anonymous",
      eventType: "auth.register_duplicate_suppressed",
      targetId: existing.id,
      ipAddress: reqMeta.ipAddress || "0.0.0.0",
      requestId: reqMeta.requestId,
      outcome: "suppressed"
    });
    return {
      ok: true,
      status: 202,
      verification_required: true,
      verification_mode: "otp_6",
      expires_in_minutes: EMAIL_VERIFY_OTP_TTL_MINUTES,
      message: genericMessage
    };
  }

  const userId = `usr_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
  const identityId = `idn_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
  const passHash = await hashPasswordV12(input.password);
  const rawVerifyToken = randomOpaqueToken("ver_", 32);
  const verifyTokenHash = await sha256Hex(rawVerifyToken);
  const otpCode = generateNumericOtp(6);
  const otpHash = await hashAuthOtp("verify_email", userId, otpCode);
  const tokenId = `atok_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;

  await env.DB.batch([
    env.DB.prepare(`
      INSERT INTO users (id, email, name, avatar_url, auth_provider, email_verified, password_hash, password_salt, credits, role)
      VALUES (?, ?, ?, NULL, 'email', 0, ?, NULL, 0, 'customer')
    `).bind(userId, email, safeName, passHash),
    env.DB.prepare(`
      INSERT INTO user_identities (id, user_id, provider, provider_subject, provider_email, email_verified)
      VALUES (?, ?, 'email', ?, ?, 0)
    `).bind(identityId, userId, email, email),
    env.DB.prepare(`
      INSERT INTO auth_tokens (id, user_id, purpose, token_hash, metadata_json, expires_at, consumed_at)
      VALUES (?, ?, 'verify_email', ?, ?, datetime('now', ?), NULL)
    `).bind(
      tokenId,
      userId,
      verifyTokenHash,
      JSON.stringify({
        identity_id: identityId,
        otp_hash: otpHash,
        otp_attempts: 0,
        otp_max_attempts: OTP_MAX_ATTEMPTS,
        delivery_mode: "otp_6"
      }),
      `+${EMAIL_VERIFY_OTP_TTL_MINUTES} minutes`
    )
  ]);

  await writeRedactedAuditLog(env, {
    userId,
    actorType: "user",
    eventType: "auth.register_email_pending",
    targetId: userId,
    ipAddress: reqMeta.ipAddress || "0.0.0.0",
    requestId: reqMeta.requestId,
    metadata: { auth_provider: "email", email_verified: 0, verification_mode: "otp_6" },
    outcome: "success"
  });

  return {
    ok: true,
    status: 202,
    verification_required: true,
    verification_mode: "otp_6",
    expires_in_minutes: EMAIL_VERIFY_OTP_TTL_MINUTES,
    message: genericMessage,
    user: {
      id: userId,
      name: safeName,
      auth_provider: "email",
      email_verified: 0,
      role: "customer"
    },
    // Internal delivery fields for outbound mailer / isolated test harness — NEVER echo in production HTTP JSON!
    verification_token_for_delivery: rawVerifyToken,
    verification_otp_for_delivery: otpCode,
    recipient_name: safeName
  };
}

export async function verifyEmailOtp(env, request, { email, code }, reqMeta = {}) {
  const otpCheck = await consumeAuthOtp(env, { email, code, purpose: "verify_email" });
  if (!otpCheck.ok) {
    await writeRedactedAuditLog(env, {
      userId: otpCheck.user_id || null,
      actorType: "anonymous",
      eventType: "auth.verify_email_otp_failed",
      targetId: otpCheck.user_id || null,
      ipAddress: reqMeta.ipAddress || "0.0.0.0",
      requestId: reqMeta.requestId,
      metadata: {
        code: otpCheck.code,
        remaining_attempts: otpCheck.remaining_attempts ?? null
      },
      outcome: "denied"
    });
    return {
      ok: false,
      status: otpCheck.status || 400,
      code: otpCheck.code || "INVALID_OR_EXPIRED_OTP",
      remaining_attempts: otpCheck.remaining_attempts,
      message: otpCheck.message || "Verification code is invalid or expired."
    };
  }

  const user = otpCheck.user;
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET email_verified = 1, last_login_at = datetime('now') WHERE id = ?").bind(user.id),
    env.DB.prepare(`
      UPDATE user_identities
      SET email_verified = 1
      WHERE user_id = ? AND provider = 'email' AND revoked_at IS NULL
    `).bind(user.id)
  ]);

  let session = null;
  if (request) {
    session = await createSessionForUserV12(env, user.id, request);
  }

  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "user",
    eventType: "auth.email_verified",
    targetId: user.id,
    ipAddress: reqMeta.ipAddress || (request ? getClientIp(request) : "0.0.0.0"),
    requestId: reqMeta.requestId,
    metadata: { method: "otp_6", auto_login: Boolean(session) },
    outcome: "success"
  });

  return {
    ok: true,
    status: 200,
    verified: true,
    user_id: user.id,
    email_verified: 1,
    ...(session
      ? {
          setCookieHeader: session.setCookieHeader,
          ...(session.setCookieHeaders.length > 1 ? { setCookieHeaders: session.setCookieHeaders } : {})
        }
      : {}),
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      avatar_url: user.avatar_url || null,
      auth_provider: user.auth_provider,
      email_verified: 1,
      credits: Number(user.credits || 0),
      role: user.role
    },
    message: session
      ? "Email verified! Your developer workspace is ready."
      : "Email verified successfully. You may now sign in."
  };
}

export async function verifyEmailToken(env, rawToken, reqMeta = {}) {
  const consumed = await consumeAuthToken(env, { rawToken, purpose: "verify_email" });
  if (!consumed) {
    await writeRedactedAuditLog(env, {
      actorType: "anonymous",
      eventType: "auth.verify_email_failed",
      ipAddress: reqMeta.ipAddress || "0.0.0.0",
      requestId: reqMeta.requestId,
      outcome: "denied"
    });
    return {
      ok: false,
      status: 400,
      code: "INVALID_OR_EXPIRED_TOKEN",
      message: "Verification token is invalid, expired, or already used."
    };
  }

  await env.DB.batch([
    env.DB.prepare("UPDATE users SET email_verified = 1 WHERE id = ?").bind(consumed.user_id),
    env.DB.prepare(`
      UPDATE user_identities
      SET email_verified = 1
      WHERE user_id = ? AND provider = 'email' AND revoked_at IS NULL
    `).bind(consumed.user_id)
  ]);

  await writeRedactedAuditLog(env, {
    userId: consumed.user_id,
    actorType: "user",
    eventType: "auth.email_verified",
    targetId: consumed.user_id,
    ipAddress: reqMeta.ipAddress || "0.0.0.0",
    requestId: reqMeta.requestId,
    outcome: "success"
  });

  return {
    ok: true,
    status: 200,
    user_id: consumed.user_id,
    email_verified: 1,
    message: "Email verified successfully. You may now sign in."
  };
}

export async function requestEmailVerificationResend(env, rawEmail, reqMeta = {}) {
  const email = normalizeEmail(rawEmail);
  const genericResponse = {
    ok: true,
    status: 200,
    verification_mode: "otp_6",
    expires_in_minutes: EMAIL_VERIFY_OTP_TTL_MINUTES,
    message: "If an unverified account exists for that email, a fresh 6-digit verification code has been sent."
  };

  if (!email) {
    return genericResponse;
  }

  const user = await env.DB.prepare("SELECT id, name, email_verified FROM users WHERE email = ? LIMIT 1")
    .bind(email)
    .first();

  if (!user || Number(user.email_verified) === 1) {
    return genericResponse;
  }

  // Invalidate prior unconsumed verification tokens/OTPs for this user
  await env.DB.prepare(`
    UPDATE auth_tokens
    SET consumed_at = datetime('now')
    WHERE user_id = ? AND purpose = 'verify_email' AND consumed_at IS NULL
  `).bind(user.id).run();

  const { rawToken, otpCode } = await issueAuthToken(env, {
    userId: user.id,
    purpose: "verify_email",
    ttlMinutes: EMAIL_VERIFY_OTP_TTL_MINUTES,
    withOtp: true
  });

  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "anonymous",
    eventType: "auth.verify_email_resent",
    targetId: user.id,
    ipAddress: reqMeta.ipAddress || "0.0.0.0",
    requestId: reqMeta.requestId,
    metadata: { verification_mode: "otp_6" },
    outcome: "success"
  });

  return {
    ...genericResponse,
    verification_token_for_delivery: rawToken,
    verification_otp_for_delivery: otpCode,
    recipient_name: user.name || ""
  };
}

export async function loginEmailUser(env, request, input, reqMeta = {}) {
  const email = normalizeEmail(input?.email);
  const password = input?.password;

  if (!email || typeof password !== "string" || password.length === 0) {
    return {
      ok: false,
      status: 400,
      code: "MISSING_CREDENTIALS",
      message: "Please provide both email and password."
    };
  }

  const user = await env.DB.prepare("SELECT * FROM users WHERE email = ? LIMIT 1").bind(email).first();
  if (!user || !user.password_hash) {
    // Perform dummy KDF work to mitigate user-existence timing side-channel
    await verifyPasswordV12(password, DUMMY_PBKDF2_V2_HASH);
    await writeRedactedAuditLog(env, {
      actorType: "anonymous",
      eventType: "auth.login_failed",
      ipAddress: reqMeta.ipAddress || getClientIp(request),
      requestId: reqMeta.requestId,
      outcome: "denied"
    });
    return {
      ok: false,
      status: 401,
      code: "INVALID_CREDENTIALS",
      message: "Invalid email or password."
    };
  }

  const verifyRes = await verifyPasswordV12(password, user.password_hash, user.password_salt);
  if (!verifyRes.valid) {
    await writeRedactedAuditLog(env, {
      userId: user.id,
      actorType: "user",
      eventType: "auth.login_failed",
      targetId: user.id,
      ipAddress: reqMeta.ipAddress || getClientIp(request),
      requestId: reqMeta.requestId,
      outcome: "denied"
    });
    return {
      ok: false,
      status: 401,
      code: "INVALID_CREDENTIALS",
      message: "Invalid email or password."
    };
  }

  // Transparently upgrade legacy V11 hash to V12 hash on valid password verification
  if (verifyRes.needsRehash) {
    const upgradedHash = await hashPasswordV12(password);
    await env.DB.prepare("UPDATE users SET password_hash = ?, password_salt = NULL WHERE id = ?")
      .bind(upgradedHash, user.id)
      .run();
  }

  // Block suspended/disabled accounts (P2-4)
  if (isAccountStateBlocked(user)) {
    await writeRedactedAuditLog(env, {
      userId: user.id,
      actorType: "user",
      eventType: "auth.login_blocked_account_state",
      targetId: user.id,
      ipAddress: reqMeta.ipAddress || getClientIp(request),
      requestId: reqMeta.requestId,
      metadata: { account_state: user.account_state },
      outcome: "denied"
    });
    return {
      ok: false,
      status: 403,
      code: "ACCOUNT_SUSPENDED",
      message: "This account is currently inactive or suspended. Contact support for assistance."
    };
  }

  // Block unverified email accounts (A01)
  if (Number(user.email_verified) !== 1) {
    await writeRedactedAuditLog(env, {
      userId: user.id,
      actorType: "user",
      eventType: "auth.login_blocked_unverified",
      targetId: user.id,
      ipAddress: reqMeta.ipAddress || getClientIp(request),
      requestId: reqMeta.requestId,
      outcome: "denied"
    });
    return {
      ok: false,
      status: 403,
      code: "EMAIL_VERIFICATION_REQUIRED",
      message: "Please verify your email address before signing in."
    };
  }

  await env.DB.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").bind(user.id).run();
  const session = await createSessionForUserV12(env, user.id, request);

  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "user",
    eventType: "auth.login_success",
    targetId: user.id,
    ipAddress: reqMeta.ipAddress || getClientIp(request),
    requestId: reqMeta.requestId,
    metadata: { rehashed: verifyRes.needsRehash },
    outcome: "success"
  });

  return {
    ok: true,
    status: 200,
    setCookieHeader: session.setCookieHeader,
    ...(session.setCookieHeaders.length > 1 ? { setCookieHeaders: session.setCookieHeaders } : {}),
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      avatar_url: user.avatar_url || null,
      auth_provider: user.auth_provider,
      email_verified: 1,
      credits: Number(user.credits || 0),
      role: user.role
    }
  };
}

export async function requestPasswordReset(env, rawEmail, reqMeta = {}) {
  const email = normalizeEmail(rawEmail);
  const genericResponse = {
    ok: true,
    status: 200,
    verification_mode: "otp_6",
    expires_in_minutes: PASSWORD_RESET_OTP_TTL_MINUTES,
    message: "If an account exists for that email, a 6-digit password reset code has been sent."
  };

  if (!email) {
    return genericResponse;
  }

  const user = await env.DB.prepare("SELECT id, name FROM users WHERE email = ? LIMIT 1").bind(email).first();
  if (!user) {
    return genericResponse;
  }

  // Revoke previous unconsumed reset tokens/OTPs for this user
  await env.DB.prepare(`
    UPDATE auth_tokens
    SET consumed_at = datetime('now')
    WHERE user_id = ? AND purpose = 'reset_password' AND consumed_at IS NULL
  `).bind(user.id).run();

  const { rawToken, otpCode } = await issueAuthToken(env, {
    userId: user.id,
    purpose: "reset_password",
    ttlMinutes: PASSWORD_RESET_OTP_TTL_MINUTES,
    withOtp: true
  });

  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "anonymous",
    eventType: "auth.password_reset_requested",
    targetId: user.id,
    ipAddress: reqMeta.ipAddress || "0.0.0.0",
    requestId: reqMeta.requestId,
    metadata: { verification_mode: "otp_6" },
    outcome: "success"
  });

  return {
    ...genericResponse,
    reset_token_for_delivery: rawToken,
    reset_otp_for_delivery: otpCode,
    recipient_name: user.name || ""
  };
}

export async function confirmPasswordReset(env, { token, email, code, otp, new_password }, reqMeta = {}) {
  const pwdCheck = validatePasswordInput(new_password);
  if (!pwdCheck.ok) {
    return {
      ok: false,
      status: 400,
      code: pwdCheck.code,
      message: pwdCheck.message
    };
  }

  const rawOtp = code ?? otp;
  let targetUserId = null;
  let method = "token";

  if (rawOtp !== undefined && rawOtp !== null && String(rawOtp).trim() !== "") {
    method = "otp_6";
    const otpCheck = await consumeAuthOtp(env, { email, code: rawOtp, purpose: "reset_password" });
    if (!otpCheck.ok) {
      await writeRedactedAuditLog(env, {
        userId: otpCheck.user_id || null,
        actorType: "anonymous",
        eventType: "auth.password_reset_failed",
        targetId: otpCheck.user_id || null,
        ipAddress: reqMeta.ipAddress || "0.0.0.0",
        requestId: reqMeta.requestId,
        metadata: { method: "otp_6", code: otpCheck.code, remaining_attempts: otpCheck.remaining_attempts ?? null },
        outcome: "denied"
      });
      return {
        ok: false,
        status: otpCheck.status || 400,
        code: otpCheck.code || "INVALID_OR_EXPIRED_OTP",
        remaining_attempts: otpCheck.remaining_attempts,
        message: otpCheck.message || "Password reset code is invalid or expired."
      };
    }
    targetUserId = otpCheck.user.id;
  } else {
    const consumed = await consumeAuthToken(env, { rawToken: token, purpose: "reset_password" });
    if (!consumed) {
      await writeRedactedAuditLog(env, {
        actorType: "anonymous",
        eventType: "auth.password_reset_failed",
        ipAddress: reqMeta.ipAddress || "0.0.0.0",
        requestId: reqMeta.requestId,
        metadata: { method: "token" },
        outcome: "denied"
      });
      return {
        ok: false,
        status: 400,
        code: "INVALID_OR_EXPIRED_TOKEN",
        message: "Password reset token is invalid, expired, or already used."
      };
    }
    targetUserId = consumed.user_id;
  }

  const newHash = await hashPasswordV12(new_password);
  const resetStmts =
    method === "otp_6"
      ? [
          env.DB.prepare("UPDATE users SET password_hash = ?, password_salt = NULL, email_verified = 1 WHERE id = ?")
            .bind(newHash, targetUserId),
          env.DB.prepare(`
            UPDATE user_identities
            SET email_verified = 1
            WHERE user_id = ? AND provider = 'email' AND revoked_at IS NULL
          `).bind(targetUserId),
          env.DB.prepare("UPDATE sessions SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL")
            .bind(targetUserId)
        ]
      : [
          env.DB.prepare("UPDATE users SET password_hash = ?, password_salt = NULL WHERE id = ?")
            .bind(newHash, targetUserId),
          env.DB.prepare("UPDATE sessions SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL")
            .bind(targetUserId)
        ];
  await env.DB.batch(resetStmts);

  await writeRedactedAuditLog(env, {
    userId: targetUserId,
    actorType: "user",
    eventType: "auth.password_reset_completed",
    targetId: targetUserId,
    ipAddress: reqMeta.ipAddress || "0.0.0.0",
    requestId: reqMeta.requestId,
    metadata: { sessions_revoked: true, method, email_verified_via_otp: method === "otp_6" },
    outcome: "success"
  });

  return {
    ok: true,
    status: 200,
    user_id: targetUserId,
    sessions_revoked: true,
    ...(method === "otp_6" ? { email_verified: 1 } : {}),
    message: "Password updated and all prior sessions revoked. Please sign in again."
  };
}

// ============================================================================
// OAuth 2.0 + PKCE (S256), One-Time State & Safe Identity Linking (A02, A03)
// ============================================================================

export function sanitizeNextPath(nextPath) {
  if (typeof nextPath !== "string") return "";
  const trimmed = nextPath.trim();
  if (!trimmed || trimmed.length > 512) return "";
  if (trimmed.includes("..") || trimmed.includes("//") || /[\r\n\0\\]/.test(trimmed)) return "";
  if (/^\/(?:admin|app)(?:\/[a-zA-Z0-9._~/-]*)?(?:\?[a-zA-Z0-9._~=&%-]*)?$/.test(trimmed)) {
    return trimmed;
  }
  return "";
}

function sanitizePlanTier(planTier) {
  if (planTier === "basic" || planTier === "standard" || planTier === "premium") {
    return planTier;
  }
  return "";
}

function parseJwtPayloadUnverified(jwtStr) {
  const parts = String(jwtStr || "").split(".");
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(decodeUtf8Strict(base64UrlToBytes(parts[0])));
    const payload = JSON.parse(decodeUtf8Strict(base64UrlToBytes(parts[1])));
    return { header, payload, signingInput: `${parts[0]}.${parts[1]}`, sigBytes: base64UrlToBytes(parts[2]) };
  } catch (_) {
    return null;
  }
}

export function resolveOAuthCallbackUri(env, provider, cleanOrigin) {
  if (provider === "github" && resolveCookieDomain(env, cleanOrigin) === ".gootester.com") {
    const pubBase = String(env?.PUBLIC_ORIGIN || "https://gootester.com")
      .trim()
      .replace(/\/+$/, "");
    return `${pubBase}/api/auth/github/callback`;
  }
  return `${cleanOrigin}/api/auth/${provider}/callback`;
}

export async function startOAuthFlow(
  env,
  provider,
  { origin, nextPath = "", planTier = "", linkUserId = null } = {},
  reqMeta = {}
) {
  if (provider !== "google" && provider !== "github") {
    return { ok: false, status: 400, code: "UNSUPPORTED_OAUTH_PROVIDER", message: "Unsupported OAuth provider." };
  }

  const allowedOrigins = getAllowedOrigins(env);
  const cleanOrigin = String(origin || "").trim().replace(/\/+$/, "");
  if (!cleanOrigin || !allowedOrigins.has(cleanOrigin)) {
    return { ok: false, status: 400, code: "UNTRUSTED_OAUTH_ORIGIN", message: "Untrusted OAuth redirect origin." };
  }

  const clientId = provider === "google" ? env?.GOOGLE_CLIENT_ID : env?.GITHUB_CLIENT_ID;
  if (!clientId) {
    return {
      ok: false,
      status: 503,
      code: "OAUTH_NOT_CONFIGURED",
      message: `${provider} OAuth is not configured on this environment.`
    };
  }

  const state = randomBase64UrlToken(32);
  const stateHash = await sha256Hex(state);
  const codeVerifier = randomBase64UrlToken(32);
  const codeChallenge = await sha256Base64Url(codeVerifier);
  const browserNonce = randomBase64UrlToken(24);
  const browserBindingHash = await sha256Hex(browserNonce);
  const safeNext = sanitizeNextPath(nextPath);
  const safePlan = sanitizePlanTier(planTier);

  await env.DB.prepare(`
    INSERT INTO oauth_states (
      state_hash, provider, code_verifier, browser_binding_hash,
      next_path, plan_tier, link_user_id, expires_at, consumed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now', ?), NULL)
  `).bind(
    stateHash,
    provider,
    codeVerifier,
    browserBindingHash,
    safeNext,
    safePlan,
    linkUserId || null,
    `+${OAUTH_STATE_TTL_MINUTES} minutes`
  ).run();

  const redirectUri = resolveOAuthCallbackUri(env, provider, cleanOrigin);
  let authUrl;
  if (provider === "google") {
    authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    authUrl.searchParams.set("client_id", clientId);
    authUrl.searchParams.set("redirect_uri", redirectUri);
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("scope", "openid email profile");
    authUrl.searchParams.set("state", state);
    authUrl.searchParams.set("code_challenge", codeChallenge);
    authUrl.searchParams.set("code_challenge_method", "S256");
    authUrl.searchParams.set("prompt", "select_account");
  } else {
    authUrl = new URL("https://github.com/login/oauth/authorize");
    authUrl.searchParams.set("client_id", clientId);
    authUrl.searchParams.set("redirect_uri", redirectUri);
    authUrl.searchParams.set("scope", "read:user user:email");
    authUrl.searchParams.set("state", state);
    authUrl.searchParams.set("code_challenge", codeChallenge);
    authUrl.searchParams.set("code_challenge_method", "S256");
  }

  const secure = shouldSetSecureCookie(env, cleanOrigin);
  const setCookieHeader = buildHostOnlyCookie(OAUTH_BIND_COOKIE_NAME, browserNonce, {
    maxAge: OAUTH_STATE_TTL_MINUTES * 60,
    secure,
    httpOnly: true,
    sameSite: "Lax",
    domain: resolveCookieDomain(env, cleanOrigin)
  });

  await writeRedactedAuditLog(env, {
    userId: linkUserId || null,
    actorType: linkUserId ? "user" : "anonymous",
    eventType: `auth.oauth_${provider}_started`,
    ipAddress: reqMeta.ipAddress || "0.0.0.0",
    requestId: reqMeta.requestId,
    outcome: "success"
  });

  return {
    ok: true,
    status: 302,
    redirect_url: authUrl.toString(),
    state,
    code_challenge: codeChallenge,
    browser_nonce: browserNonce,
    setCookieHeader
  };
}

/**
 * Completes OAuth callback with PKCE verification, one-time browser-bound state consumption,
 * immutable provider_subject enforcement, verified-email enforcement (rejecting GitHub noreply),
 * zero hardcoded admin elevation, and safe collision handling (A02, A03).
 */
export async function completeOAuthCallback(
  env,
  provider,
  request,
  { code, state, origin, fetchFn = fetch } = {},
  reqMeta = {}
) {
  if (provider !== "google" && provider !== "github") {
    return { ok: false, status: 400, code: "UNSUPPORTED_OAUTH_PROVIDER", message: "Unsupported OAuth provider." };
  }

  const allowedOrigins = getAllowedOrigins(env);
  const cleanOrigin = String(origin || "").trim().replace(/\/+$/, "");
  if (!cleanOrigin || !allowedOrigins.has(cleanOrigin)) {
    return { ok: false, status: 400, code: "UNTRUSTED_OAUTH_ORIGIN", message: "Untrusted OAuth callback origin." };
  }

  if (typeof code !== "string" || !code.trim() || typeof state !== "string" || !state.trim()) {
    return { ok: false, status: 400, code: "INVALID_OAUTH_CALLBACK", message: "Missing OAuth authorization code or state." };
  }

  const cookies = parseCookies(request);
  const browserNonce = cookies.get(OAUTH_BIND_COOKIE_NAME) || "";
  if (!browserNonce) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_OAUTH_STATE",
      message: "Missing browser OAuth binding cookie."
    };
  }

  const stateHash = await sha256Hex(state.trim());
  const browserBindingHash = await sha256Hex(browserNonce);

  // Atomically consume state ONCE (prevents replay & cross-browser CSRF, A03)
  const consumedState = await env.DB.prepare(`
    UPDATE oauth_states
    SET consumed_at = datetime('now')
    WHERE state_hash = ?
      AND provider = ?
      AND browser_binding_hash = ?
      AND consumed_at IS NULL
      AND expires_at > datetime('now')
    RETURNING provider, code_verifier, next_path, plan_tier, link_user_id
  `).bind(stateHash, provider, browserBindingHash).first();

  if (!consumedState) {
    await writeRedactedAuditLog(env, {
      actorType: "anonymous",
      eventType: `auth.oauth_${provider}_state_invalid`,
      ipAddress: reqMeta.ipAddress || getClientIp(request),
      requestId: reqMeta.requestId,
      outcome: "denied"
    });
    return {
      ok: false,
      status: 400,
      code: "INVALID_OAUTH_STATE",
      message: "OAuth state is invalid, expired, mismatched, or already consumed."
    };
  }

  const redirectUri = resolveOAuthCallbackUri(env, provider, cleanOrigin);
  let providerSubject = "";
  let verifiedEmail = "";
  let displayName = "";

  if (provider === "google") {
    const tokenResp = await fetchFn("https://oauth2.googleapis.com/token", withFetchTimeout({
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: code.trim(),
        client_id: env.GOOGLE_CLIENT_ID || "",
        client_secret: env.GOOGLE_CLIENT_SECRET || "",
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
        code_verifier: consumedState.code_verifier
      }).toString()
    }));
    const tokenData = await tokenResp.json().catch(() => ({}));
    if (!tokenResp.ok || !tokenData.access_token) {
      return {
        ok: false,
        status: 502,
        code: "OAUTH_TOKEN_EXCHANGE_FAILED",
        message: "Failed to exchange Google OAuth authorization code."
      };
    }

    const userResp = await fetchFn("https://www.googleapis.com/oauth2/v3/userinfo", withFetchTimeout({
      headers: { Authorization: `Bearer ${tokenData.access_token}` }
    }));
    const profile = await userResp.json().catch(() => ({}));
    if (!userResp.ok || !profile || typeof profile.sub !== "string" || !profile.sub.trim()) {
      return {
        ok: false,
        status: 403,
        code: "OAUTH_SUBJECT_MISSING",
        message: "Google OAuth profile is missing an immutable subject identifier."
      };
    }
    if (profile.email_verified !== true) {
      return {
        ok: false,
        status: 403,
        code: "OAUTH_EMAIL_UNVERIFIED",
        message: "Google account email must be strictly verified."
      };
    }

    // If OIDC id_token is returned, validate iss, aud, exp, and sub consistency
    if (typeof tokenData.id_token === "string" && tokenData.id_token.length > 0) {
      const parsedId = parseJwtPayloadUnverified(tokenData.id_token);
      const nowSec = Math.floor(Date.now() / 1000);
      const validIss =
        parsedId?.payload?.iss === "https://accounts.google.com" ||
        parsedId?.payload?.iss === "accounts.google.com";
      const validAud = !env.GOOGLE_CLIENT_ID || parsedId?.payload?.aud === env.GOOGLE_CLIENT_ID;
      const validExp = Number(parsedId?.payload?.exp || 0) > nowSec;
      const validSub = parsedId?.payload?.sub === profile.sub;
      const validVerified = parsedId?.payload?.email_verified !== false;
      if (!parsedId || !validIss || !validAud || !validExp || !validSub || !validVerified) {
        return {
          ok: false,
          status: 403,
          code: "OAUTH_ID_TOKEN_INVALID",
          message: "Google OIDC ID token validation failed."
        };
      }
    }

    const normEmail = normalizeEmail(profile.email);
    if (!normEmail) {
      return {
        ok: false,
        status: 403,
        code: "OAUTH_EMAIL_INVALID",
        message: "Google profile did not provide a valid email address."
      };
    }

    providerSubject = profile.sub.trim();
    verifiedEmail = normEmail;
    displayName = String(profile.name || normEmail.split("@")[0] || "Developer").trim().slice(0, 100);
  } else {
    // GitHub OAuth
    const tokenResp = await fetchFn("https://github.com/login/oauth/access_token", withFetchTimeout({
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "User-Agent": "GOOtester-V12-Worker"
      },
      body: JSON.stringify({
        client_id: env.GITHUB_CLIENT_ID || "",
        client_secret: env.GITHUB_CLIENT_SECRET || "",
        code: code.trim(),
        redirect_uri: redirectUri,
        code_verifier: consumedState.code_verifier
      })
    }));
    const tokenData = await tokenResp.json().catch(() => ({}));
    if (!tokenResp.ok || !tokenData.access_token) {
      return {
        ok: false,
        status: 502,
        code: "OAUTH_TOKEN_EXCHANGE_FAILED",
        message: "Failed to exchange GitHub OAuth authorization code."
      };
    }

    const ghHeaders = {
      Authorization: `Bearer ${tokenData.access_token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "GOOtester-V12-Worker"
    };
    const [userResp, emailsResp] = await Promise.all([
      fetchFn("https://api.github.com/user", withFetchTimeout({ headers: ghHeaders })),
      fetchFn("https://api.github.com/user/emails", withFetchTimeout({ headers: ghHeaders }))
    ]);
    const ghUser = await userResp.json().catch(() => ({}));
    const ghEmails = await emailsResp.json().catch(() => []);

    // MUST use immutable numeric ghUser.id — NEVER mutable ghUser.login!
    if (
      !userResp.ok ||
      ghUser?.id === undefined ||
      ghUser?.id === null ||
      !/^\d+$/.test(String(ghUser.id))
    ) {
      return {
        ok: false,
        status: 403,
        code: "OAUTH_SUBJECT_MISSING",
        message: "GitHub profile is missing an immutable numeric user ID."
      };
    }

    // Strictly require a real verified email — NEVER accept synthetic @users.noreply.github.com!
    let candidateEmail = null;
    if (Array.isArray(ghEmails)) {
      const realVerified = ghEmails.filter((e) => {
        if (e?.verified !== true) return false;
        const norm = normalizeEmail(e?.email);
        if (!norm) return false;
        if (norm.endsWith("@users.noreply.github.com")) return false;
        return true;
      });
      const primary = realVerified.find((e) => e.primary === true) || realVerified[0];
      if (primary) {
        candidateEmail = normalizeEmail(primary.email);
      }
    }

    if (!candidateEmail) {
      return {
        ok: false,
        status: 403,
        code: "OAUTH_EMAIL_UNVERIFIED",
        message: "GitHub account must have a verified non-noreply email address."
      };
    }

    providerSubject = String(ghUser.id);
    verifiedEmail = candidateEmail;
    displayName = String(ghUser.name || ghUser.login || candidateEmail.split("@")[0] || "Developer")
      .trim()
      .slice(0, 100);
  }

  const clearBindCookie = buildHostOnlyCookie(OAUTH_BIND_COOKIE_NAME, "", {
    maxAge: 0,
    secure: shouldSetSecureCookie(env, request || cleanOrigin),
    httpOnly: true,
    sameSite: "Lax",
    domain: resolveCookieDomain(env, request || cleanOrigin)
  });

  // 1. Check existing active identity by immutable (provider, provider_subject)
  const existingIdentity = await env.DB.prepare(`
    SELECT i.id AS identity_id, u.*
    FROM user_identities i
    JOIN users u ON u.id = i.user_id
    WHERE i.provider = ? AND i.provider_subject = ? AND i.revoked_at IS NULL
    LIMIT 1
  `).bind(provider, providerSubject).first();

  if (existingIdentity) {
    if (isAccountStateBlocked(existingIdentity)) {
      await writeRedactedAuditLog(env, {
        userId: existingIdentity.id,
        actorType: "user",
        eventType: `auth.oauth_${provider}_blocked_account_state`,
        targetId: existingIdentity.id,
        ipAddress: reqMeta.ipAddress || getClientIp(request),
        requestId: reqMeta.requestId,
        metadata: { account_state: existingIdentity.account_state },
        outcome: "denied"
      });
      return {
        ok: false,
        status: 403,
        code: "ACCOUNT_SUSPENDED",
        message: "This account is currently inactive or suspended. Contact support for assistance.",
        setCookieHeaders: [clearBindCookie]
      };
    }

    // Existing linked identity — preserve stored role (NEVER hardcoded elevation!)
    await env.DB.prepare(`
      UPDATE users SET name = ?, last_login_at = datetime('now') WHERE id = ?
    `).bind(displayName || existingIdentity.name, existingIdentity.id).run();

    const session = await createSessionForUserV12(env, existingIdentity.id, request, { stepUpAtNow: true });
    await writeRedactedAuditLog(env, {
      userId: existingIdentity.id,
      actorType: "user",
      eventType: `auth.oauth_${provider}_login`,
      targetId: existingIdentity.id,
      ipAddress: reqMeta.ipAddress || getClientIp(request),
      requestId: reqMeta.requestId,
      outcome: "success"
    });

    return {
      ok: true,
      status: 200,
      action: "logged_in",
      user: {
        id: existingIdentity.id,
        email: existingIdentity.email,
        name: displayName || existingIdentity.name,
        avatar_url: existingIdentity.avatar_url || null,
        auth_provider: existingIdentity.auth_provider,
        email_verified: Number(existingIdentity.email_verified || 1),
        credits: Number(existingIdentity.credits || 0),
        role: existingIdentity.role
      },
      next_path: consumedState.next_path || "",
      plan_tier: consumedState.plan_tier || "",
      setCookieHeaders: [...session.setCookieHeaders, clearBindCookie]
    };
  }

  // 2. Check if another user row already owns this email (COLLISION PROTECTION, A02)
  const collisionUser = await env.DB.prepare("SELECT * FROM users WHERE email = ? LIMIT 1")
    .bind(verifiedEmail)
    .first();

  if (collisionUser) {
    if (isAccountStateBlocked(collisionUser)) {
      await writeRedactedAuditLog(env, {
        userId: collisionUser.id,
        actorType: "anonymous",
        eventType: `auth.oauth_${provider}_blocked_account_state`,
        targetId: collisionUser.id,
        ipAddress: reqMeta.ipAddress || getClientIp(request),
        requestId: reqMeta.requestId,
        metadata: { account_state: collisionUser.account_state },
        outcome: "denied"
      });
      return {
        ok: false,
        status: 403,
        code: "ACCOUNT_SUSPENDED",
        message: "This account is currently inactive or suspended. Contact support for assistance.",
        setCookieHeaders: [clearBindCookie]
      };
    }

    // Explicit authenticated link flow: ONLY if oauth_states.link_user_id matches the verified target user
    if (consumedState.link_user_id && consumedState.link_user_id === collisionUser.id && Number(collisionUser.email_verified) === 1) {
      const identityId = `idn_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
      await env.DB.batch([
        env.DB.prepare(`
          INSERT INTO user_identities (id, user_id, provider, provider_subject, provider_email, email_verified)
          VALUES (?, ?, ?, ?, ?, 1)
        `).bind(identityId, collisionUser.id, provider, providerSubject, verifiedEmail),
        env.DB.prepare("UPDATE sessions SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL")
          .bind(collisionUser.id)
      ]);

      const session = await createSessionForUserV12(env, collisionUser.id, request, { stepUpAtNow: true });
      await writeRedactedAuditLog(env, {
        userId: collisionUser.id,
        actorType: "user",
        eventType: `auth.oauth_${provider}_linked_explicit`,
        targetId: identityId,
        ipAddress: reqMeta.ipAddress || getClientIp(request),
        requestId: reqMeta.requestId,
        outcome: "success"
      });

      return {
        ok: true,
        status: 200,
        action: "linked",
        user: {
          id: collisionUser.id,
          email: collisionUser.email,
          name: collisionUser.name,
          avatar_url: collisionUser.avatar_url || null,
          auth_provider: collisionUser.auth_provider,
          email_verified: 1,
          credits: Number(collisionUser.credits || 0),
          role: collisionUser.role
        },
        next_path: consumedState.next_path || "",
        plan_tier: consumedState.plan_tier || "",
        setCookieHeaders: [...session.setCookieHeaders, clearBindCookie]
      };
    }

    // NEVER auto-link OAuth to an existing unverified account! (A02 pre-hijacking prevention)
    if (Number(collisionUser.email_verified) !== 1) {
      await writeRedactedAuditLog(env, {
        userId: collisionUser.id,
        actorType: "anonymous",
        eventType: "auth.oauth_collision_unverified_blocked",
        targetId: collisionUser.id,
        ipAddress: reqMeta.ipAddress || getClientIp(request),
        requestId: reqMeta.requestId,
        metadata: { provider, reason: "existing_local_account_unverified" },
        outcome: "denied"
      });
      return {
        ok: false,
        status: 409,
        code: "OAUTH_EMAIL_COLLISION_UNVERIFIED",
        message:
          "An unverified account already exists for this email. Silent OAuth linking is blocked; verify email ownership or contact support.",
        setCookieHeaders: [clearBindCookie]
      };
    }

    // Legacy V11 OAuth-only migration continuity (LEGACY_OAUTH_MISSING_SUBJECT):
    // Allow first-time subject binding ONLY when all 5 narrow conditions hold:
    //  1) same OAuth provider, 2) passwordless account, 3) email_verified = 1,
    //  4) quarantined with LEGACY_OAUTH_MISSING_SUBJECT in legacy_quarantine,
    //  5) ZERO rows exist in user_identities for (user_id, provider).
    if (
      collisionUser.auth_provider === provider &&
      !collisionUser.password_hash &&
      Number(collisionUser.email_verified) === 1
    ) {
      const legacyQuarantineRow = await env.DB.prepare(`
        SELECT id
        FROM legacy_quarantine
        WHERE source_table = 'users'
          AND source_pk = ?
          AND anomaly_code = 'LEGACY_OAUTH_MISSING_SUBJECT'
        LIMIT 1
      `).bind(collisionUser.id).first();

      const existingProviderIdentity = legacyQuarantineRow
        ? await env.DB.prepare(`
            SELECT id
            FROM user_identities
            WHERE user_id = ? AND provider = ?
            LIMIT 1
          `).bind(collisionUser.id, provider).first()
        : null;

      if (legacyQuarantineRow && !existingProviderIdentity) {
        const identityId = `idn_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
        const [insertRes] = await env.DB.batch([
          env.DB.prepare(`
            INSERT INTO user_identities (id, user_id, provider, provider_subject, provider_email, email_verified)
            SELECT ?, ?, ?, ?, ?, 1
            WHERE NOT EXISTS (
              SELECT 1 FROM user_identities WHERE user_id = ? AND provider = ?
            )
          `).bind(
            identityId,
            collisionUser.id,
            provider,
            providerSubject,
            verifiedEmail,
            collisionUser.id,
            provider
          ),
          env.DB.prepare(`
            UPDATE sessions
            SET revoked_at = datetime('now')
            WHERE user_id = ?
              AND revoked_at IS NULL
              AND EXISTS (SELECT 1 FROM user_identities WHERE id = ?)
          `).bind(collisionUser.id, identityId),
          env.DB.prepare(`
            UPDATE users
            SET name = ?, last_login_at = datetime('now')
            WHERE id = ?
              AND EXISTS (SELECT 1 FROM user_identities WHERE id = ?)
          `).bind(displayName || collisionUser.name, collisionUser.id, identityId)
        ]);

        if (Number(insertRes?.meta?.changes || 0) === 1) {
          const session = await createSessionForUserV12(env, collisionUser.id, request, { stepUpAtNow: true });
          await writeRedactedAuditLog(env, {
            userId: collisionUser.id,
            actorType: "user",
            eventType: `auth.oauth_${provider}_legacy_subject_bound`,
            targetId: identityId,
            ipAddress: reqMeta.ipAddress || getClientIp(request),
            requestId: reqMeta.requestId,
            metadata: { provider, legacy_quarantine_id: legacyQuarantineRow.id },
            outcome: "success"
          });

          return {
            ok: true,
            status: 200,
            action: "legacy_bound",
            user: {
              id: collisionUser.id,
              email: collisionUser.email,
              name: displayName || collisionUser.name,
              avatar_url: collisionUser.avatar_url || null,
              auth_provider: collisionUser.auth_provider,
              email_verified: 1,
              credits: Number(collisionUser.credits || 0),
              role: collisionUser.role
            },
            next_path: consumedState.next_path || "",
            plan_tier: consumedState.plan_tier || "",
            setCookieHeaders: [...session.setCookieHeaders, clearBindCookie]
          };
        }
      }
    }

    // Existing VERIFIED account collision: require explicit fresh auth + link_identity confirmation token
    const { rawToken: linkToken } = await issueAuthToken(env, {
      userId: collisionUser.id,
      purpose: "link_identity",
      ttlMinutes: LINK_IDENTITY_TTL_MINUTES,
      metadata: {
        provider,
        provider_subject: providerSubject,
        provider_email: verifiedEmail
      }
    });

    await writeRedactedAuditLog(env, {
      userId: collisionUser.id,
      actorType: "anonymous",
      eventType: "auth.oauth_collision_link_confirmation_required",
      targetId: collisionUser.id,
      ipAddress: reqMeta.ipAddress || getClientIp(request),
      requestId: reqMeta.requestId,
      metadata: { provider },
      outcome: "pending_confirmation"
    });

    return {
      ok: false,
      status: 409,
      code: "LINK_CONFIRMATION_REQUIRED",
      message:
        "An account with this email already exists. Sign in with your existing credentials and confirm linking to connect this provider.",
      link_token_for_confirmation: linkToken,
      setCookieHeaders: [clearBindCookie]
    };
  }

  // 3. Brand new OAuth user: ALWAYS created as 'customer' (zero hardcoded admin list!)
  const userId = `usr_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
  const identityId = `idn_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;

  await env.DB.batch([
    env.DB.prepare(`
      INSERT INTO users (id, email, name, avatar_url, auth_provider, email_verified, credits, role)
      VALUES (?, ?, ?, NULL, ?, 1, 0, 'customer')
    `).bind(userId, verifiedEmail, displayName, provider),
    env.DB.prepare(`
      INSERT INTO user_identities (id, user_id, provider, provider_subject, provider_email, email_verified)
      VALUES (?, ?, ?, ?, ?, 1)
    `).bind(identityId, userId, provider, providerSubject, verifiedEmail)
  ]);

  const session = await createSessionForUserV12(env, userId, request);
  await writeRedactedAuditLog(env, {
    userId,
    actorType: "user",
    eventType: `auth.oauth_${provider}_registered`,
    targetId: userId,
    ipAddress: reqMeta.ipAddress || getClientIp(request),
    requestId: reqMeta.requestId,
    outcome: "success"
  });

  return {
    ok: true,
    status: 200,
    action: "registered",
    user: {
      id: userId,
      email: verifiedEmail,
      name: displayName,
      avatar_url: null,
      auth_provider: provider,
      email_verified: 1,
      credits: 0,
      role: "customer"
    },
    next_path: consumedState.next_path || "",
    plan_tier: consumedState.plan_tier || "",
    setCookieHeaders: [...session.setCookieHeaders, clearBindCookie]
  };
}

/**
 * Confirms explicit OAuth identity linking and revokes all prior sessions.
 * Supports two verified modes:
 *   1. Authenticated verified user passing `rawLinkToken` (or `{ token }`).
 *   2. Unauthenticated OAuth collision flow (`authenticatedUser === null`) passing
 *      `{ token | link_token, email, password }`, which verifies fresh password credentials
 *      against the link token's verified target user before consuming the token and issuing a fresh session.
 */
export async function confirmIdentityLink(env, authenticatedUser, tokenOrInput, request, reqMeta = {}) {
  const isObjInput = tokenOrInput !== null && typeof tokenOrInput === "object";
  const rawLinkToken = isObjInput
    ? String(tokenOrInput.token || tokenOrInput.link_token || "").trim()
    : String(tokenOrInput || "").trim();

  if (!rawLinkToken || rawLinkToken.length < 16 || rawLinkToken.length > 256) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_OR_EXPIRED_TOKEN",
      message: "Identity link token is invalid, expired, or missing."
    };
  }

  let targetUser = authenticatedUser || null;

  if (targetUser) {
    const verifiedCheck = requireVerifiedCustomer(targetUser);
    if (!verifiedCheck.ok) return verifiedCheck;
  } else {
    // Unauthenticated explicit link confirmation: MUST verify fresh email + password against token's verified target user
    if (!isObjInput) {
      return {
        ok: false,
        status: 401,
        code: "AUTHENTICATION_REQUIRED",
        message: "Sign in or provide your account email and password to confirm identity linking."
      };
    }

    const email = normalizeEmail(tokenOrInput.email);
    const password = tokenOrInput.password;
    if (!email || typeof password !== "string" || password.length === 0) {
      return {
        ok: false,
        status: 400,
        code: "MISSING_CREDENTIALS",
        message: "Account email and password are required to confirm identity linking."
      };
    }

    const tokenHash = await sha256Hex(rawLinkToken);
    const pendingRow = await env.DB.prepare(`
      SELECT t.id AS token_id, t.user_id, t.metadata_json,
             u.id, u.email, u.name, u.avatar_url, u.auth_provider,
             u.email_verified, u.password_hash, u.password_salt, u.credits, u.role
      FROM auth_tokens t
      JOIN users u ON u.id = t.user_id
      WHERE t.token_hash = ?
        AND t.purpose = 'link_identity'
        AND t.consumed_at IS NULL
        AND t.expires_at > datetime('now')
      LIMIT 1
    `).bind(tokenHash).first();

    if (!pendingRow || normalizeEmail(pendingRow.email) !== email || Number(pendingRow.email_verified) !== 1 || !pendingRow.password_hash) {
      await verifyPasswordV12(password, DUMMY_PBKDF2_V2_HASH);
      await writeRedactedAuditLog(env, {
        userId: pendingRow?.user_id || null,
        actorType: "anonymous",
        eventType: "auth.identity_link_auth_failed",
        targetId: pendingRow?.user_id || null,
        ipAddress: reqMeta.ipAddress || getClientIp(request),
        requestId: reqMeta.requestId,
        outcome: "denied"
      });
      return {
        ok: false,
        status: 403,
        code: "INVALID_CREDENTIALS",
        message: "Unable to verify account ownership for identity linking."
      };
    }

    const pwdCheck = await verifyPasswordV12(password, pendingRow.password_hash, pendingRow.password_salt);
    if (!pwdCheck.valid) {
      await writeRedactedAuditLog(env, {
        userId: pendingRow.user_id,
        actorType: "anonymous",
        eventType: "auth.identity_link_invalid_password",
        targetId: pendingRow.user_id,
        ipAddress: reqMeta.ipAddress || getClientIp(request),
        requestId: reqMeta.requestId,
        outcome: "denied"
      });
      return {
        ok: false,
        status: 403,
        code: "INVALID_CREDENTIALS",
        message: "Invalid email or password for identity link confirmation."
      };
    }

    if (pwdCheck.needsRehash) {
      const upgradedHash = await hashPasswordV12(password);
      await env.DB.prepare("UPDATE users SET password_hash = ?, password_salt = NULL WHERE id = ?")
        .bind(upgradedHash, pendingRow.user_id)
        .run();
    }

    targetUser = {
      id: pendingRow.id,
      email: pendingRow.email,
      name: pendingRow.name,
      avatar_url: pendingRow.avatar_url || null,
      auth_provider: pendingRow.auth_provider,
      email_verified: 1,
      credits: Number(pendingRow.credits || 0),
      role: pendingRow.role
    };
  }

  const consumed = await consumeAuthToken(env, {
    rawToken: rawLinkToken,
    purpose: "link_identity",
    expectedUserId: targetUser.id
  });
  if (!consumed) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_OR_EXPIRED_TOKEN",
      message: "Identity link token is invalid, expired, or does not belong to this account."
    };
  }

  let meta;
  try {
    meta = JSON.parse(consumed.metadata_json || "{}");
  } catch (_) {
    meta = {};
  }
  if (!meta.provider || !meta.provider_subject) {
    return { ok: false, status: 400, code: "INVALID_LINK_METADATA", message: "Malformed link token metadata." };
  }

  const identityId = `idn_${Date.now().toString(36)}_${randomOpaqueToken("", 6)}`;
  await env.DB.batch([
    env.DB.prepare(`
      INSERT INTO user_identities (id, user_id, provider, provider_subject, provider_email, email_verified)
      VALUES (?, ?, ?, ?, ?, 1)
    `).bind(identityId, targetUser.id, meta.provider, meta.provider_subject, meta.provider_email || targetUser.email),
    env.DB.prepare("UPDATE sessions SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL")
      .bind(targetUser.id)
  ]);

  const newSession = await createSessionForUserV12(env, targetUser.id, request);
  await writeRedactedAuditLog(env, {
    userId: targetUser.id,
    actorType: "user",
    eventType: "auth.identity_linked",
    targetId: identityId,
    ipAddress: reqMeta.ipAddress || getClientIp(request),
    requestId: reqMeta.requestId,
    metadata: { provider: meta.provider, sessions_revoked: true },
    outcome: "success"
  });

  return {
    ok: true,
    status: 200,
    identity_id: identityId,
    provider: meta.provider,
    user: targetUser,
    sessions_revoked: true,
    setCookieHeader: newSession.setCookieHeader,
    ...(newSession.setCookieHeaders.length > 1 ? { setCookieHeaders: newSession.setCookieHeaders } : {})
  };
}

/**
 * Unlinks an identity from a user and atomically revokes ALL existing sessions (A04).
 */
export async function unlinkUserIdentity(env, authenticatedUser, identityId, reqMeta = {}) {
  const verifiedCheck = requireVerifiedCustomer(authenticatedUser);
  if (!verifiedCheck.ok) return verifiedCheck;

  const activeIdentities = await env.DB.prepare(`
    SELECT id, provider FROM user_identities
    WHERE user_id = ? AND revoked_at IS NULL
  `).bind(authenticatedUser.id).all();

  const rows = activeIdentities.results || [];
  const target = rows.find((r) => r.id === identityId);
  if (!target) {
    return { ok: false, status: 404, code: "IDENTITY_NOT_FOUND", message: "Active identity not found." };
  }
  if (rows.length <= 1) {
    return {
      ok: false,
      status: 409,
      code: "LAST_IDENTITY_PROTECTED",
      message: "Cannot unlink the only remaining authentication method on this account."
    };
  }

  await env.DB.batch([
    env.DB.prepare("UPDATE user_identities SET revoked_at = datetime('now') WHERE id = ? AND user_id = ?")
      .bind(identityId, authenticatedUser.id),
    env.DB.prepare("UPDATE sessions SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL")
      .bind(authenticatedUser.id)
  ]);

  await writeRedactedAuditLog(env, {
    userId: authenticatedUser.id,
    actorType: "user",
    eventType: "auth.identity_unlinked",
    targetId: identityId,
    ipAddress: reqMeta.ipAddress || "0.0.0.0",
    requestId: reqMeta.requestId,
    metadata: { provider: target.provider, sessions_revoked: true },
    outcome: "success"
  });

  return {
    ok: true,
    status: 200,
    unlinked_identity_id: identityId,
    sessions_revoked: true,
    setCookieHeader: buildClearSessionCookieHeader(env, reqMeta.request || null),
    setCookieHeaders: buildClearSessionCookieHeaders(env, reqMeta.request || null)
  };
}

// ============================================================================
// Admin Step-Up (Cloudflare Access JWT + Fresh admin_stepup Token) & Roles (A04)
// ============================================================================

async function verifyCloudflareAccessJwt(jwtStr, adminUser, env, fetchFn = fetch) {
  const aud = (env?.CF_ACCESS_AUD || "").trim();
  if (!aud) {
    return { ok: false, code: "CF_ACCESS_MISCONFIGURED", message: "CF_ACCESS_AUD is not configured." };
  }
  const parsed = parseJwtPayloadUnverified(jwtStr);
  if (!parsed || parsed.header?.alg !== "RS256" || !parsed.header?.kid) {
    return { ok: false, code: "CF_ACCESS_JWT_INVALID", message: "Invalid Cloudflare Access JWT header." };
  }

  let keys = [];
  if (typeof env?.CF_ACCESS_JWKS_JSON === "string" && env.CF_ACCESS_JWKS_JSON.trim()) {
    try {
      const jwks = JSON.parse(env.CF_ACCESS_JWKS_JSON);
      keys = Array.isArray(jwks?.keys) ? jwks.keys : [];
    } catch (_) {
      return { ok: false, code: "CF_ACCESS_MISCONFIGURED", message: "Invalid CF_ACCESS_JWKS_JSON configuration." };
    }
  } else if (typeof env?.CF_ACCESS_TEAM_DOMAIN === "string" && env.CF_ACCESS_TEAM_DOMAIN.trim()) {
    try {
      const domain = env.CF_ACCESS_TEAM_DOMAIN.trim().replace(/\/+$/, "");
      const resp = await fetchFn(`${domain}/cdn-cgi/access/certs`, withFetchTimeout());
      if (!resp.ok) throw new Error("Failed fetching CF Access certs");
      const jwks = await resp.json();
      keys = Array.isArray(jwks?.keys) ? jwks.keys : [];
    } catch (_) {
      return { ok: false, code: "CF_ACCESS_CERTS_UNAVAILABLE", message: "Unable to verify Cloudflare Access certificates." };
    }
  } else {
    return { ok: false, code: "CF_ACCESS_MISCONFIGURED", message: "No Cloudflare Access JWKS source configured." };
  }

  const jwk = keys.find((k) => k.kid === parsed.header.kid && k.kty === "RSA");
  if (!jwk) {
    return { ok: false, code: "CF_ACCESS_KEY_NOT_FOUND", message: "Matching Cloudflare Access signing key not found." };
  }

  let verifiedSig = false;
  try {
    const pubKey = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"]
    );
    verifiedSig = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      pubKey,
      parsed.sigBytes,
      TEXT_ENCODER.encode(parsed.signingInput)
    );
  } catch (_) {
    verifiedSig = false;
  }

  if (!verifiedSig) {
    return { ok: false, code: "CF_ACCESS_SIGNATURE_INVALID", message: "Cloudflare Access JWT signature verification failed." };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const payload = parsed.payload || {};
  if (!Number.isFinite(payload.exp) || payload.exp <= nowSec) {
    return { ok: false, code: "CF_ACCESS_JWT_EXPIRED", message: "Cloudflare Access JWT has expired." };
  }
  if (Number.isFinite(payload.nbf) && payload.nbf > nowSec + 30) {
    return { ok: false, code: "CF_ACCESS_JWT_NOT_YET_VALID", message: "Cloudflare Access JWT not yet valid." };
  }
  const audList = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audList.includes(aud)) {
    return { ok: false, code: "CF_ACCESS_AUD_MISMATCH", message: "Cloudflare Access JWT audience mismatch." };
  }
  if (env?.CF_ACCESS_TEAM_DOMAIN) {
    const expectedIss = env.CF_ACCESS_TEAM_DOMAIN.trim().replace(/\/+$/, "");
    if (String(payload.iss || "").replace(/\/+$/, "") !== expectedIss) {
      return { ok: false, code: "CF_ACCESS_ISS_MISMATCH", message: "Cloudflare Access JWT issuer mismatch." };
    }
  }
  const jwtEmail = normalizeEmail(payload.email);
  if (!jwtEmail || jwtEmail !== normalizeEmail(adminUser?.email)) {
    return { ok: false, code: "CF_ACCESS_IDENTITY_MISMATCH", message: "Cloudflare Access JWT email does not match admin user." };
  }

  return { ok: true, method: "cloudflare_access_jwt" };
}

/**
 * Issues a short-lived `admin_stepup` token after fresh authentication proof
 * (re-entered password or verified Cloudflare Access JWT).
 */
export async function issueAdminStepUpToken(env, adminUser, proof = {}, reqMeta = {}) {
  if (!adminUser || adminUser.role !== "admin" || Number(adminUser.email_verified) !== 1) {
    return { ok: false, status: 403, code: "ADMIN_REQUIRED", message: "Verified administrator privileges required." };
  }

  let verifiedMethod = null;

  if (proof.cfAccessJwt) {
    const cfRes = await verifyCloudflareAccessJwt(proof.cfAccessJwt, adminUser, env, proof.fetchFn || fetch);
    if (!cfRes.ok) {
      return { ok: false, status: 403, code: cfRes.code, message: cfRes.message };
    }
    verifiedMethod = "cloudflare_access_jwt";
  } else if (typeof proof.password === "string" && proof.password.length > 0) {
    const dbUser = await env.DB.prepare("SELECT password_hash, password_salt FROM users WHERE id = ? LIMIT 1")
      .bind(adminUser.id)
      .first();
    if (!dbUser?.password_hash) {
      return {
        ok: false,
        status: 403,
        code: "STEPUP_PROOF_UNAVAILABLE",
        message: "Password step-up is unavailable for this admin account; use Cloudflare Access or fresh IdP re-authentication."
      };
    }
    const check = await verifyPasswordV12(proof.password, dbUser.password_hash, dbUser.password_salt);
    if (!check.valid) {
      await writeRedactedAuditLog(env, {
        userId: adminUser.id,
        actorType: "admin",
        eventType: "admin.stepup_failed",
        targetId: adminUser.id,
        ipAddress: reqMeta.ipAddress || "0.0.0.0",
        requestId: reqMeta.requestId,
        outcome: "denied"
      });
      return { ok: false, status: 403, code: "INVALID_STEPUP_CREDENTIALS", message: "Re-authentication failed." };
    }
    verifiedMethod = "password_reauth";
  } else if (proof.oauthFreshSession === true) {
    const candidateSessionTokens = parseCookieValues(proof.request, getSessionCookieName(env))
      .filter((tok) => tok.length >= 16 && tok.length <= 256)
      .slice(0, 8);
    if (candidateSessionTokens.length === 0) {
      await writeRedactedAuditLog(env, {
        userId: adminUser.id,
        actorType: "admin",
        eventType: "admin.stepup_failed",
        targetId: adminUser.id,
        ipAddress: reqMeta.ipAddress || "0.0.0.0",
        requestId: reqMeta.requestId,
        metadata: { reason: "missing_session_cookie" },
        outcome: "denied"
      });
      return {
        ok: false,
        status: 403,
        code: "STEPUP_REAUTH_REQUIRED",
        message: "Fresh Google or GitHub re-authentication is required to issue an admin step-up token."
      };
    }

    const activeOAuthIdentity = await env.DB.prepare(`
      SELECT id, provider
      FROM user_identities
      WHERE user_id = ?
        AND provider IN ('google', 'github')
        AND revoked_at IS NULL
        AND email_verified = 1
      LIMIT 1
    `).bind(adminUser.id).first();

    if (!activeOAuthIdentity) {
      await writeRedactedAuditLog(env, {
        userId: adminUser.id,
        actorType: "admin",
        eventType: "admin.stepup_failed",
        targetId: adminUser.id,
        ipAddress: reqMeta.ipAddress || "0.0.0.0",
        requestId: reqMeta.requestId,
        metadata: { reason: "no_verified_oauth_identity" },
        outcome: "denied"
      });
      return {
        ok: false,
        status: 403,
        code: "STEPUP_REAUTH_REQUIRED",
        message: "Active verified Google or GitHub identity is required for OAuth step-up."
      };
    }

    let consumedFreshSession = false;
    for (const rawSessionToken of candidateSessionTokens) {
      const sessionHash = await sha256Hex(rawSessionToken);
      const consumeRes = await env.DB.prepare(`
        UPDATE sessions
        SET step_up_at = NULL
        WHERE session_hash = ?
          AND user_id = ?
          AND revoked_at IS NULL
          AND expires_at > datetime('now')
          AND (idle_expires_at IS NULL OR idle_expires_at > datetime('now'))
          AND step_up_at IS NOT NULL
          AND step_up_at >= datetime('now', '-300 seconds')
      `).bind(sessionHash, adminUser.id).run();
      if (Number(consumeRes?.meta?.changes || 0) === 1) {
        consumedFreshSession = true;
        break;
      }
    }

    if (!consumedFreshSession) {
      await writeRedactedAuditLog(env, {
        userId: adminUser.id,
        actorType: "admin",
        eventType: "admin.stepup_failed",
        targetId: adminUser.id,
        ipAddress: reqMeta.ipAddress || "0.0.0.0",
        requestId: reqMeta.requestId,
        metadata: { reason: "fresh_oauth_window_expired_or_consumed" },
        outcome: "denied"
      });
      return {
        ok: false,
        status: 403,
        code: "STEPUP_REAUTH_REQUIRED",
        message: "Your OAuth re-authentication window expired or was already used. Re-authenticate via Google or GitHub to continue."
      };
    }

    verifiedMethod = "oauth_idp_reauth";
  } else {
    return {
      ok: false,
      status: 403,
      code: "STEPUP_PROOF_REQUIRED",
      message: "Fresh authentication proof (password, fresh OAuth re-authentication, or Cloudflare Access assertion) is required."
    };
  }

  // Revoke prior unconsumed step-up tokens for this admin
  await env.DB.prepare(`
    UPDATE auth_tokens
    SET consumed_at = datetime('now')
    WHERE user_id = ? AND purpose = 'admin_stepup' AND consumed_at IS NULL
  `).bind(adminUser.id).run();

  const { rawToken } = await issueAuthToken(env, {
    userId: adminUser.id,
    purpose: "admin_stepup",
    ttlMinutes: ADMIN_STEPUP_TTL_MINUTES,
    metadata: { method: verifiedMethod }
  });

  await writeRedactedAuditLog(env, {
    userId: adminUser.id,
    actorType: "admin",
    eventType: "admin.stepup_issued",
    targetId: adminUser.id,
    ipAddress: reqMeta.ipAddress || "0.0.0.0",
    requestId: reqMeta.requestId,
    metadata: { method: verifiedMethod },
    outcome: "success"
  });

  return {
    ok: true,
    status: 200,
    stepup_token: rawToken,
    expires_in_seconds: ADMIN_STEPUP_TTL_MINUTES * 60,
    method: verifiedMethod
  };
}

/**
 * Verifies admin step-up via Cloudflare Access JWT (fail-closed if configured/required)
 * OR a valid fresh `admin_stepup` token in `auth_tokens`.
 */
export async function verifyAdminStepUp(env, adminUser, requestOrToken, options = {}) {
  if (!adminUser || adminUser.role !== "admin" || Number(adminUser.email_verified) !== 1) {
    return { ok: false, status: 403, code: "ADMIN_REQUIRED", message: "Verified administrator privileges required." };
  }

  const cfRequired = String(env?.CF_ACCESS_REQUIRED || "").toLowerCase() === "true";
  const hasCfConfig = Boolean((env?.CF_ACCESS_AUD || "").trim());

  let cfJwt = "";
  let stepUpToken = "";
  if (typeof requestOrToken === "string") {
    stepUpToken = requestOrToken.trim();
  } else if (requestOrToken && typeof requestOrToken === "object") {
    if (typeof requestOrToken.headers?.get === "function") {
      cfJwt = (requestOrToken.headers.get("Cf-Access-Jwt-Assertion") || "").trim();
      stepUpToken = (requestOrToken.headers.get("X-Admin-StepUp-Token") || "").trim();
    } else {
      cfJwt = String(requestOrToken.cfAccessJwt || "").trim();
      stepUpToken = String(requestOrToken.stepUpToken || "").trim();
    }
  }

  // If CF Access is required, fail closed even if misconfigured!
  if (cfRequired) {
    if (!cfJwt) {
      return {
        ok: false,
        status: 403,
        code: "CF_ACCESS_REQUIRED",
        message: "Cloudflare Access assertion header is required for admin operations."
      };
    }
    const cfRes = await verifyCloudflareAccessJwt(cfJwt, adminUser, env, options.fetchFn || fetch);
    if (!cfRes.ok) {
      return { ok: false, status: 403, code: cfRes.code, message: cfRes.message };
    }
    return { ok: true, method: cfRes.method };
  }

  // If CF Access JWT is presented and configured, verify it strictly
  if (cfJwt && hasCfConfig) {
    const cfRes = await verifyCloudflareAccessJwt(cfJwt, adminUser, env, options.fetchFn || fetch);
    if (cfRes.ok) {
      return { ok: true, method: cfRes.method };
    }
    return { ok: false, status: 403, code: cfRes.code, message: cfRes.message };
  }

  if (!stepUpToken) {
    return {
      ok: false,
      status: 403,
      code: "ADMIN_STEPUP_REQUIRED",
      message: "Fresh admin step-up verification is required for this sensitive action."
    };
  }

  if (options.consume !== false) {
    const consumed = await consumeAuthToken(env, {
      rawToken: stepUpToken,
      purpose: "admin_stepup",
      expectedUserId: adminUser.id
    });
    if (!consumed) {
      return {
        ok: false,
        status: 403,
        code: "ADMIN_STEPUP_INVALID",
        message: "Admin step-up token is invalid, expired, or already used."
      };
    }
    return { ok: true, method: "admin_stepup_token", consumed: true };
  }

  const tokenHash = await sha256Hex(stepUpToken);
  const active = await env.DB.prepare(`
    SELECT id FROM auth_tokens
    WHERE token_hash = ? AND user_id = ? AND purpose = 'admin_stepup'
      AND consumed_at IS NULL AND expires_at > datetime('now')
    LIMIT 1
  `).bind(tokenHash, adminUser.id).first();

  if (!active) {
    return {
      ok: false,
      status: 403,
      code: "ADMIN_STEPUP_INVALID",
      message: "Admin step-up token is invalid or expired."
    };
  }
  return { ok: true, method: "admin_stepup_token", consumed: false };
}

/**
 * Controlled offline initial-admin bootstrap helper.
 * Succeeds ONLY when zero admins currently exist and target user is verified.
 */
export async function bootstrapInitialAdmin(env, { userId, approvalRef, actorLabel = "offline_bootstrap" }) {
  if (!userId || typeof approvalRef !== "string" || approvalRef.trim().length < 5) {
    return {
      ok: false,
      status: 400,
      code: "BOOTSTRAP_APPROVAL_REQUIRED",
      message: "Bootstrap requires target userId and an explicit owner approval reference."
    };
  }

  const adminCountRow = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'").first();
  if (Number(adminCountRow?.cnt || 0) > 0) {
    return {
      ok: false,
      status: 409,
      code: "ADMIN_ALREADY_BOOTSTRAPPED",
      message: "Initial admin bootstrap is disabled once an administrator already exists."
    };
  }

  const target = await env.DB.prepare("SELECT id, email_verified, role FROM users WHERE id = ? LIMIT 1")
    .bind(userId)
    .first();
  if (!target) {
    return { ok: false, status: 404, code: "USER_NOT_FOUND", message: "Target user not found." };
  }
  if (Number(target.email_verified) !== 1) {
    return {
      ok: false,
      status: 400,
      code: "TARGET_UNVERIFIED",
      message: "Cannot bootstrap an unverified user as administrator."
    };
  }

  await env.DB.batch([
    env.DB.prepare("UPDATE users SET role = 'admin' WHERE id = ?").bind(target.id),
    env.DB.prepare("UPDATE sessions SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL")
      .bind(target.id)
  ]);

  await writeRedactedAuditLog(env, {
    userId: target.id,
    actorType: "system",
    eventType: "admin.bootstrap_initial_admin",
    targetId: target.id,
    metadata: { actor_label: actorLabel, approval_ref: approvalRef.trim(), sessions_revoked: true },
    outcome: "success"
  });

  return { ok: true, status: 200, user_id: target.id, role: "admin", sessions_revoked: true };
}

/**
 * Authorized admin role elevation/demotion with step-up check, self-change block,
 * last-admin protection, atomic session revocation on target user, and audit logging (A04).
 */
export async function updateUserRoleV12(
  env,
  actorAdmin,
  { targetUserId, newRole, reason = "", stepUp },
  reqMeta = {}
) {
  if (!actorAdmin || actorAdmin.role !== "admin" || Number(actorAdmin.email_verified) !== 1) {
    return { ok: false, status: 403, code: "FORBIDDEN", message: "Administrator privileges required." };
  }

  if (newRole !== "admin" && newRole !== "customer") {
    return { ok: false, status: 400, code: "INVALID_ROLE", message: "Role must be 'admin' or 'customer'." };
  }

  if (!targetUserId || typeof targetUserId !== "string") {
    return { ok: false, status: 400, code: "INVALID_TARGET_USER", message: "targetUserId is required." };
  }

  // Prevent self-elevation and self-role manipulation
  if (actorAdmin.id === targetUserId) {
    await writeRedactedAuditLog(env, {
      userId: actorAdmin.id,
      actorType: "admin",
      eventType: "admin.self_role_change_blocked",
      targetId: targetUserId,
      ipAddress: reqMeta.ipAddress || "0.0.0.0",
      requestId: reqMeta.requestId,
      metadata: { requested_role: newRole },
      outcome: "denied"
    });
    return {
      ok: false,
      status: 403,
      code: "SELF_ROLE_CHANGE_FORBIDDEN",
      message: "Administrators cannot modify their own role."
    };
  }

  const stepUpCheck = await verifyAdminStepUp(env, actorAdmin, stepUp, { consume: true });
  if (!stepUpCheck.ok) {
    return stepUpCheck;
  }

  const target = await env.DB.prepare("SELECT id, role, email_verified FROM users WHERE id = ? LIMIT 1")
    .bind(targetUserId)
    .first();
  if (!target) {
    return { ok: false, status: 404, code: "USER_NOT_FOUND", message: "Target user not found." };
  }

  if (newRole === "admin" && Number(target.email_verified) !== 1) {
    return {
      ok: false,
      status: 400,
      code: "TARGET_UNVERIFIED",
      message: "Cannot elevate an unverified user account to administrator."
    };
  }

  // Protect last admin from demotion
  if (target.role === "admin" && newRole !== "admin") {
    const adminCountRow = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'").first();
    if (Number(adminCountRow?.cnt || 0) <= 1) {
      return {
        ok: false,
        status: 409,
        code: "LAST_ADMIN_PROTECTED",
        message: "Cannot demote the last remaining administrator."
      };
    }
  }

  await env.DB.batch([
    env.DB.prepare("UPDATE users SET role = ? WHERE id = ?").bind(newRole, target.id),
    env.DB.prepare("UPDATE sessions SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL")
      .bind(target.id)
  ]);

  await writeRedactedAuditLog(env, {
    userId: actorAdmin.id,
    actorType: "admin",
    eventType: "admin.user_role_changed",
    targetId: target.id,
    ipAddress: reqMeta.ipAddress || "0.0.0.0",
    requestId: reqMeta.requestId,
    metadata: {
      old_role: target.role,
      new_role: newRole,
      reason: String(reason || "").slice(0, 200),
      stepup_method: stepUpCheck.method,
      sessions_revoked: true
    },
    outcome: "success"
  });

  return {
    ok: true,
    status: 200,
    user_id: target.id,
    old_role: target.role,
    new_role: newRole,
    sessions_revoked: true
  };
}

// ============================================================================
// Scoped Developer API Keys (S02)
// ============================================================================

export async function createScopedApiKey(
  env,
  user,
  { label = "AI Studio & CI Key", scopes = ["ci:release", "ci:read"], campaignId = null, expiresInDays = 90 } = {},
  reqMeta = {}
) {
  const verifiedCheck = requireVerifiedCustomer(user);
  if (!verifiedCheck.ok) return verifiedCheck;

  if (!Array.isArray(scopes) || scopes.length === 0) {
    return { ok: false, status: 400, code: "INVALID_SCOPES", message: "At least one valid API key scope is required." };
  }

  const uniqueScopes = Array.from(new Set(scopes.map((s) => String(s || "").trim())));
  for (const s of uniqueScopes) {
    if (!ALLOWED_API_KEY_SCOPES.includes(s)) {
      return {
        ok: false,
        status: 400,
        code: "INVALID_SCOPE",
        message: `Unsupported or prohibited scope '${s}'. Allowed scopes: ${ALLOWED_API_KEY_SCOPES.join(", ")}.`
      };
    }
  }

  const days = Number(expiresInDays);
  if (!Number.isInteger(days) || days < 1 || days > 365) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_EXPIRY",
      message: "API key expiration must be an integer between 1 and 365 days."
    };
  }

  let scopedCampaignId = null;
  if (campaignId !== null && campaignId !== undefined && String(campaignId).trim() !== "") {
    scopedCampaignId = String(campaignId).trim();
    const ownedCamp = await env.DB.prepare("SELECT id FROM campaigns WHERE id = ? AND user_id = ? LIMIT 1")
      .bind(scopedCampaignId, user.id)
      .first();
    if (!ownedCamp) {
      return {
        ok: false,
        status: 403,
        code: "CAMPAIGN_OWNERSHIP_REQUIRED",
        message: "API key can only be scoped to a campaign owned by your account."
      };
    }
  }

  const cleanLabel = String(label || "AI Studio & CI Key").trim().slice(0, 60) || "AI Studio & CI Key";
  const rawKey = randomOpaqueToken("gt_live_", 24);
  const keyPrefix = `${rawKey.slice(0, 14)}...`;
  const keyHash = await sha256Hex(rawKey);
  const keyId = `key_${Date.now().toString(36)}_${randomOpaqueToken("", 5)}`;

  await env.DB.prepare(`
    INSERT INTO api_keys (id, user_id, key_prefix, key_hash, label, scopes_json, campaign_id, expires_at, revoked_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now', ?), NULL)
  `).bind(
    keyId,
    user.id,
    keyPrefix,
    keyHash,
    cleanLabel,
    JSON.stringify(uniqueScopes),
    scopedCampaignId,
    `+${days} days`
  ).run();

  const row = await env.DB.prepare("SELECT expires_at, created_at FROM api_keys WHERE id = ? LIMIT 1")
    .bind(keyId)
    .first();

  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "user",
    eventType: "apikey.created",
    targetId: keyId,
    ipAddress: reqMeta.ipAddress || "0.0.0.0",
    requestId: reqMeta.requestId,
    metadata: { key_prefix: keyPrefix, scopes: uniqueScopes, campaign_id: scopedCampaignId, expires_in_days: days },
    outcome: "success"
  });

  return {
    ok: true,
    status: 201,
    id: keyId,
    label: cleanLabel,
    key_prefix: keyPrefix,
    scopes: uniqueScopes,
    campaign_id: scopedCampaignId,
    expires_at: row?.expires_at || null,
    created_at: row?.created_at || null,
    raw_key: rawKey // Shown ONCE to caller; NEVER stored in DB
  };
}

/**
 * Authenticates a `Bearer gt_live_...` developer API key with strict scope, campaign,
 * expiry, revocation, and zero-admin-inheritance checks (S02).
 */
export async function authenticateApiKeyV12(
  request,
  env,
  { requiredScope = null, requiredScopes = null, targetCampaignId = null } = {}
) {
  const authHeader = (request?.headers?.get("Authorization") || "").trim();
  if (!authHeader.startsWith("Bearer gt_live_")) {
    return {
      ok: false,
      status: 401,
      code: "MISSING_API_KEY",
      message: "Valid Bearer gt_live_ API key required."
    };
  }

  const rawKey = authHeader.slice(7).trim();
  if (rawKey.length < 24 || rawKey.length > 256) {
    return { ok: false, status: 401, code: "INVALID_API_KEY", message: "Invalid API key." };
  }

  const keyHash = await sha256Hex(rawKey);
  const row = await env.DB.prepare(`
    SELECT k.id AS api_key_id, k.user_id, k.key_prefix, k.label, k.scopes_json,
           k.campaign_id AS scoped_campaign_id, k.expires_at, k.revoked_at, k.last_used_at,
           u.email, u.name, u.email_verified, u.account_state,
           CASE WHEN k.expires_at IS NOT NULL AND k.expires_at <= datetime('now') THEN 1 ELSE 0 END AS is_expired,
           CASE WHEN k.last_used_at IS NULL OR k.last_used_at < datetime('now', '-60 seconds') THEN 1 ELSE 0 END AS should_touch
    FROM api_keys k
    JOIN users u ON u.id = k.user_id
    WHERE k.key_hash = ?
    LIMIT 1
  `).bind(keyHash).first();

  if (!row) {
    return { ok: false, status: 401, code: "INVALID_API_KEY", message: "Invalid API key." };
  }
  if (row.revoked_at) {
    return { ok: false, status: 401, code: "API_KEY_REVOKED", message: "This API key has been revoked." };
  }
  if (!row.expires_at || Number(row.is_expired) === 1) {
    return { ok: false, status: 401, code: "API_KEY_EXPIRED", message: "This API key has expired." };
  }
  if (Number(row.email_verified) !== 1) {
    return {
      ok: false,
      status: 403,
      code: "EMAIL_VERIFICATION_REQUIRED",
      message: "Account email must be verified to use developer API keys."
    };
  }
  if (isAccountStateBlocked(row)) {
    return {
      ok: false,
      status: 403,
      code: "ACCOUNT_SUSPENDED",
      message: "This account is currently inactive or suspended and cannot use developer API keys."
    };
  }

  let scopes = [];
  try {
    const parsed = JSON.parse(row.scopes_json || "[]");
    if (Array.isArray(parsed)) {
      scopes = parsed.filter((s) => ALLOWED_API_KEY_SCOPES.includes(s));
    }
  } catch (_) {
    scopes = [];
  }

  const requiredList = [];
  if (requiredScope) requiredList.push(requiredScope);
  if (Array.isArray(requiredScopes)) {
    for (const s of requiredScopes) {
      if (s && !requiredList.includes(s)) requiredList.push(s);
    }
  }

  for (const reqScope of requiredList) {
    if (!hasApiKeyScope(scopes, reqScope)) {
      return {
        ok: false,
        status: 403,
        code: "INSUFFICIENT_SCOPE",
        message: `API key lacks required scope '${reqScope}'.`
      };
    }
  }

  if (targetCampaignId && row.scoped_campaign_id && row.scoped_campaign_id !== targetCampaignId) {
    return {
      ok: false,
      status: 403,
      code: "CAMPAIGN_SCOPE_MISMATCH",
      message: "API key is not authorized for the requested campaign."
    };
  }

  // Bounded last_used_at update (at most once per 60s)
  if (Number(row.should_touch) === 1) {
    await env.DB.prepare("UPDATE api_keys SET last_used_at = datetime('now') WHERE id = ?")
      .bind(row.api_key_id)
      .run();
  }

  // SECURITY INVARIANT (S02): NEVER inherit admin role onto CI API keys!
  return {
    ok: true,
    apiKey: {
      id: row.api_key_id,
      user_id: row.user_id,
      key_prefix: row.key_prefix,
      label: row.label,
      scopes,
      campaign_id: row.scoped_campaign_id || null,
      expires_at: row.expires_at,
      role: "ci_client",
      is_admin: false
    }
  };
}

export async function revokeApiKeyV12(env, user, keyId, reqMeta = {}) {
  const verifiedCheck = requireVerifiedCustomer(user);
  if (!verifiedCheck.ok) return verifiedCheck;

  const res = await env.DB.prepare(`
    UPDATE api_keys
    SET revoked_at = datetime('now')
    WHERE id = ? AND user_id = ? AND revoked_at IS NULL
  `).bind(keyId, user.id).run();

  if (Number(res?.meta?.changes || 0) === 0) {
    return { ok: false, status: 404, code: "API_KEY_NOT_FOUND", message: "Active API key not found for this account." };
  }

  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "user",
    eventType: "apikey.revoked",
    targetId: keyId,
    ipAddress: reqMeta.ipAddress || "0.0.0.0",
    requestId: reqMeta.requestId,
    outcome: "success"
  });

  return { ok: true, status: 200, revoked_id: keyId };
}

export async function rotateApiKeyV12(env, user, keyId, { expiresInDays = 90 } = {}, reqMeta = {}) {
  const verifiedCheck = requireVerifiedCustomer(user);
  if (!verifiedCheck.ok) return verifiedCheck;

  const existing = await env.DB.prepare(`
    SELECT id, label, scopes_json, campaign_id
    FROM api_keys
    WHERE id = ? AND user_id = ? AND revoked_at IS NULL
    LIMIT 1
  `).bind(keyId, user.id).first();

  if (!existing) {
    return { ok: false, status: 404, code: "API_KEY_NOT_FOUND", message: "Active API key not found for this account." };
  }

  let scopes = ["ci:release", "ci:read"];
  try {
    const parsed = JSON.parse(existing.scopes_json || "[]");
    const filtered = Array.isArray(parsed) ? parsed.filter((s) => ALLOWED_API_KEY_SCOPES.includes(s)) : [];
    if (filtered.length > 0) scopes = filtered;
  } catch (_) {}

  const days = Number(expiresInDays);
  if (!Number.isInteger(days) || days < 1 || days > 365) {
    return { ok: false, status: 400, code: "INVALID_EXPIRY", message: "Expiry must be between 1 and 365 days." };
  }

  const rawKey = randomOpaqueToken("gt_live_", 24);
  const keyPrefix = `${rawKey.slice(0, 14)}...`;
  const keyHash = await sha256Hex(rawKey);
  const newKeyId = `key_${Date.now().toString(36)}_${randomOpaqueToken("", 5)}`;

  await env.DB.batch([
    env.DB.prepare("UPDATE api_keys SET revoked_at = datetime('now') WHERE id = ? AND user_id = ?")
      .bind(existing.id, user.id),
    env.DB.prepare(`
      INSERT INTO api_keys (id, user_id, key_prefix, key_hash, label, scopes_json, campaign_id, expires_at, revoked_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now', ?), NULL)
    `).bind(
      newKeyId,
      user.id,
      keyPrefix,
      keyHash,
      existing.label,
      JSON.stringify(scopes),
      existing.campaign_id || null,
      `+${days} days`
    )
  ]);

  await writeRedactedAuditLog(env, {
    userId: user.id,
    actorType: "user",
    eventType: "apikey.rotated",
    targetId: newKeyId,
    ipAddress: reqMeta.ipAddress || "0.0.0.0",
    requestId: reqMeta.requestId,
    metadata: { replaced_key_id: existing.id, key_prefix: keyPrefix, scopes },
    outcome: "success"
  });

  return {
    ok: true,
    status: 200,
    id: newKeyId,
    replaced_id: existing.id,
    label: existing.label,
    key_prefix: keyPrefix,
    scopes,
    campaign_id: existing.campaign_id || null,
    raw_key: rawKey
  };
}

// ============================================================================
// Tenant Ownership & Route Authorization Helpers (S01)
// ============================================================================

export async function assertTenantCampaignAccess(env, actor, campaignId) {
  if (!actor || !actor.id) {
    return { ok: false, status: 401, code: "AUTHENTICATION_REQUIRED", message: "Authentication required." };
  }
  if (!campaignId || typeof campaignId !== "string") {
    return { ok: false, status: 400, code: "INVALID_CAMPAIGN_ID", message: "Campaign ID is required." };
  }
  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? AND user_id = ? LIMIT 1")
    .bind(campaignId.trim(), actor.id)
    .first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", message: "Campaign not found." };
  }
  return { ok: true, campaign: camp };
}

export function isAdminRoutePath(pathname) {
  const normalized = String(pathname || "").toLowerCase().replace(/\/+$/, "") || "/";
  return (
    normalized === "/admin" ||
    normalized === "/admin.html" ||
    normalized.startsWith("/admin/") ||
    normalized.startsWith("/api/admin/") ||
    normalized === "/api/admin"
  );
}

export function isCustomerRoutePath(pathname) {
  const normalized = String(pathname || "").toLowerCase().replace(/\/+$/, "") || "/";
  return (
    normalized === "/app" ||
    normalized === "/app.html" ||
    normalized === "/dashboard" ||
    normalized === "/console" ||
    normalized === "/console.html" ||
    normalized.startsWith("/app/") ||
    normalized.startsWith("/api/app/") ||
    normalized === "/api/app"
  );
}

// ============================================================================
// Scheduled Ephemeral Security Table Pruning (P2-1)
// ============================================================================

async function safePruneCount(fn) {
  try {
    const res = await fn();
    return Number(res?.meta?.changes ?? res?.changes ?? 0);
  } catch (_) {
    return 0;
  }
}

/**
 * Safely prunes expired rows from high-churn ephemeral security tables and expires stale
 * `purchase_intents` (`open` / `consuming` older than 2 hours). Intended for scheduled cron sweeps.
 */
export async function pruneEphemeralSecurityTables(
  env,
  { rateLimitMaxAgeMinutes = 60, intentStaleHours = 2 } = {}
) {
  if (!env?.DB || typeof env.DB.prepare !== "function") {
    return { ok: false, code: "DB_UNAVAILABLE", counts: {}, total_affected: 0 };
  }

  const rlMod = `-${Math.max(5, Math.floor(Number(rateLimitMaxAgeMinutes) || 60))} minutes`;
  const intentMod = `-${Math.max(1, Math.floor(Number(intentStaleHours) || 2))} hours`;

  const [
    rateLimitsDeleted,
    authTokensDeleted,
    oauthStatesDeleted,
    sessionsDeleted,
    idempotencyReceiptsDeleted,
    purchaseIntentsExpired
  ] = await Promise.all([
    safePruneCount(() =>
      env.DB.prepare(
        `DELETE FROM rate_limits
         WHERE julianday(window_start) <= julianday('now', ?)`
      )
        .bind(rlMod)
        .run()
    ),
    safePruneCount(() =>
      env.DB.prepare(
        `DELETE FROM auth_tokens
         WHERE julianday(expires_at) <= julianday('now')
            OR (consumed_at IS NOT NULL AND julianday(consumed_at) <= julianday('now', '-24 hours'))`
      ).run()
    ),
    safePruneCount(() =>
      env.DB.prepare(
        `DELETE FROM oauth_states
         WHERE julianday(expires_at) <= julianday('now')
            OR (consumed_at IS NOT NULL AND julianday(consumed_at) <= julianday('now', '-24 hours'))`
      ).run()
    ),
    safePruneCount(() =>
      env.DB.prepare(
        `DELETE FROM sessions
         WHERE julianday(expires_at) <= julianday('now')
            OR (idle_expires_at IS NOT NULL AND julianday(idle_expires_at) <= julianday('now'))
            OR (revoked_at IS NOT NULL AND julianday(revoked_at) <= julianday('now', '-7 days'))`
      ).run()
    ),
    safePruneCount(() =>
      env.DB.prepare(
        `DELETE FROM idempotency_receipts
         WHERE julianday(expires_at) <= julianday('now')`
      ).run()
    ),
    safePruneCount(() =>
      env.DB.prepare(
        `UPDATE purchase_intents
         SET status = 'expired',
             updated_at = datetime('now')
         WHERE status IN ('open', 'consuming')
           AND (
             julianday(created_at) <= julianday('now', ?)
             OR julianday(updated_at) <= julianday('now', ?)
           )`
      )
        .bind(intentMod, intentMod)
        .run()
    )
  ]);

  const counts = {
    rate_limits: rateLimitsDeleted,
    auth_tokens: authTokensDeleted,
    oauth_states: oauthStatesDeleted,
    sessions: sessionsDeleted,
    idempotency_receipts: idempotencyReceiptsDeleted,
    purchase_intents_expired: purchaseIntentsExpired
  };
  const totalAffected = Object.values(counts).reduce((acc, n) => acc + n, 0);

  return {
    ok: true,
    pruned_at: new Date().toISOString(),
    counts,
    total_affected: totalAffected
  };
}
