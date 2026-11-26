/**
 * GOOtester V12 — Cryptographic Primitives, Adaptive Password KDF,
 * Standard Webhooks Raw-Byte Verifier, Structured Redacted Logging & Error Envelopes.
 *
 * Uses strictly Web Standard APIs (Web Crypto, TextEncoder/Decoder, Response/Headers)
 * so this module runs identically on Cloudflare Workers and Node.js 22+/25+.
 */

const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder("utf-8", { fatal: true });

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_BYTES = 128;
export const PBKDF2_V2_ITERATIONS = 100000;
export const PBKDF2_MIN_LEGACY_ITERATIONS = 10000;
export const PBKDF2_MAX_ITERATIONS = 100000; // Cloudflare Workers WebCrypto upper limit

export const CSP_HEADER =
  "default-src 'self'; " +
  "script-src 'self'; " +
  "style-src 'self' https://fonts.googleapis.com; " +
  "font-src 'self' https://fonts.gstatic.com; " +
  "img-src 'self' data: blob:; " +
  "connect-src 'self'; " +
  "object-src 'none'; " +
  "base-uri 'self'; " +
  "frame-ancestors 'none'; " +
  "form-action 'self'";

export const SECURITY_HEADERS = Object.freeze({
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Content-Security-Policy": CSP_HEADER
});

// ============================================================================
// Encoding / Byte Conversion Helpers
// ============================================================================

export function bytesToHex(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let out = "";
  for (let i = 0; i < arr.length; i++) {
    out += arr[i].toString(16).padStart(2, "0");
  }
  return out;
}

export function hexToBytes(hex) {
  if (typeof hex !== "string" || hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    throw new TypeError("Invalid hex string");
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToBase64(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (let i = 0; i < arr.length; i++) {
    binary += String.fromCharCode(arr[i]);
  }
  return btoa(binary);
}

export function base64ToBytes(b64) {
  if (typeof b64 !== "string" || b64.length === 0) {
    throw new TypeError("Invalid base64 input");
  }
  const normalized = b64.trim();
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(normalized) || normalized.length % 4 !== 0) {
    throw new TypeError("Malformed base64 encoding");
  }
  const binary = atob(normalized);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function bytesToBase64Url(bytes) {
  return bytesToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64UrlToBytes(b64url) {
  if (typeof b64url !== "string" || b64url.length === 0 || !/^[A-Za-z0-9_-]+$/.test(b64url)) {
    throw new TypeError("Invalid base64url input");
  }
  const padLen = (4 - (b64url.length % 4)) % 4;
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat(padLen);
  return base64ToBytes(b64);
}

function toUint8Array(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  if (typeof input === "string") return TEXT_ENCODER.encode(input);
  throw new TypeError("Input must be string, Uint8Array, or ArrayBuffer");
}

// ============================================================================
// Core Web Crypto Primitives
// ============================================================================

export async function sha256Bytes(input) {
  const digest = await crypto.subtle.digest("SHA-256", toUint8Array(input));
  return new Uint8Array(digest);
}

export async function sha256Hex(input) {
  return bytesToHex(await sha256Bytes(input));
}

export async function sha256Base64Url(input) {
  return bytesToBase64Url(await sha256Bytes(input));
}

export async function hmacSha256Bytes(keyInput, dataInput) {
  const keyBytes = toUint8Array(keyInput);
  if (keyBytes.byteLength === 0) {
    throw new TypeError("HMAC key must not be empty");
  }
  const dataBytes = toUint8Array(dataInput);
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", cryptoKey, dataBytes);
  return new Uint8Array(sig);
}

export async function hmacSha256Hex(keyInput, dataInput) {
  return bytesToHex(await hmacSha256Bytes(keyInput, dataInput));
}

export function timingSafeEqualBytes(a, b) {
  if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array)) {
    return false;
  }
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    diff |= (a[i] || 0) ^ (b[i] || 0);
  }
  return diff === 0;
}

export function timingSafeEqualStr(a, b) {
  if (typeof a !== "string" || typeof b !== "string") {
    return false;
  }
  return timingSafeEqualBytes(TEXT_ENCODER.encode(a), TEXT_ENCODER.encode(b));
}

export function randomOpaqueToken(prefix = "", byteLen = 32) {
  const size = Math.max(1, Math.min(Number(byteLen) || 32, 128));
  const bytes = new Uint8Array(size);
  crypto.getRandomValues(bytes);
  return `${prefix}${bytesToHex(bytes)}`;
}

export function randomBase64UrlToken(byteLen = 32) {
  const size = Math.max(1, Math.min(Number(byteLen) || 32, 128));
  const bytes = new Uint8Array(size);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

export function generateRequestId() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return `req_${bytesToHex(bytes)}`;
}

// ============================================================================
// Versioned Adaptive Password KDF (V12 PBKDF2-SHA256 + Legacy V11 Verify)
// ============================================================================

export function validatePasswordInput(password) {
  if (typeof password !== "string") {
    return { ok: false, code: "INVALID_PASSWORD_TYPE", message: "Password must be a string." };
  }
  if (password.includes("\0")) {
    return { ok: false, code: "INVALID_PASSWORD_CHAR", message: "Password contains invalid characters." };
  }
  const encoded = TEXT_ENCODER.encode(password);
  if (password.length < PASSWORD_MIN_LENGTH) {
    return {
      ok: false,
      code: "PASSWORD_TOO_SHORT",
      message: `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`
    };
  }
  if (encoded.byteLength > PASSWORD_MAX_BYTES) {
    return {
      ok: false,
      code: "PASSWORD_TOO_LONG",
      message: `Password must not exceed ${PASSWORD_MAX_BYTES} bytes.`
    };
  }
  return { ok: true, bytes: encoded };
}

async function derivePbkdf2Sha256Hex(passwordBytes, saltBytes, iterations) {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    passwordBytes,
    { name: "PBKDF2" },
    false,
    ["deriveBits"]
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: saltBytes,
      iterations,
      hash: "SHA-256"
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(derivedBits));
}

/**
 * Produces V12 self-describing PBKDF2 hash:
 *   pbkdf2_sha256$v2$100000$<saltHex>$<hashHex>
 */
export async function hashPasswordV12(password) {
  const check = validatePasswordInput(password);
  if (!check.ok) {
    const err = new Error(check.message);
    err.code = check.code;
    throw err;
  }
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const saltHex = bytesToHex(saltBytes);
  const hashHex = await derivePbkdf2Sha256Hex(check.bytes, saltBytes, PBKDF2_V2_ITERATIONS);
  return `pbkdf2_sha256$v2$${PBKDF2_V2_ITERATIONS}$${saltHex}$${hashHex}`;
}

/**
 * Verifies a password against V12 (`pbkdf2_sha256$v2$...`) or legacy V11 (`pbkdf2:100000:...` + legacySalt).
 * Never uses weak fallbacks; enforces type & max-byte resource cap.
 */
export async function verifyPasswordV12(password, storedHash, legacySalt = null) {
  if (typeof password !== "string" || typeof storedHash !== "string" || storedHash.length === 0) {
    return { valid: false, needsRehash: false, version: "unknown", reason: "INVALID_INPUT" };
  }
  if (password.includes("\0")) {
    return { valid: false, needsRehash: false, version: "unknown", reason: "INVALID_INPUT" };
  }
  const passwordBytes = TEXT_ENCODER.encode(password);
  if (password.length < PASSWORD_MIN_LENGTH || passwordBytes.byteLength > PASSWORD_MAX_BYTES) {
    return { valid: false, needsRehash: false, version: "unknown", reason: "PASSWORD_BOUNDS" };
  }

  // 1. V12 Format: pbkdf2_sha256$v2$<iterations>$<saltHex>$<hashHex>
  if (storedHash.startsWith("pbkdf2_sha256$")) {
    const parts = storedHash.split("$");
    if (parts.length !== 5 || parts[0] !== "pbkdf2_sha256" || parts[1] !== "v2") {
      return { valid: false, needsRehash: false, version: "unknown", reason: "MALFORMED_HASH" };
    }
    const iterStr = parts[2];
    const saltHex = parts[3];
    const expectedHex = parts[4];
    if (!/^\d+$/.test(iterStr)) {
      return { valid: false, needsRehash: false, version: "unknown", reason: "MALFORMED_ITERATIONS" };
    }
    const iterations = Number(iterStr);
    if (iterations < PBKDF2_MIN_LEGACY_ITERATIONS || iterations > PBKDF2_MAX_ITERATIONS) {
      return { valid: false, needsRehash: false, version: "unknown", reason: "ITERATIONS_OUT_OF_RANGE" };
    }
    if (!/^[0-9a-fA-F]{32,128}$/.test(saltHex) || !/^[0-9a-fA-F]{64}$/.test(expectedHex)) {
      return { valid: false, needsRehash: false, version: "unknown", reason: "MALFORMED_HEX" };
    }
    const saltBytes = hexToBytes(saltHex);
    const derivedHex = await derivePbkdf2Sha256Hex(passwordBytes, saltBytes, iterations);
    const valid = timingSafeEqualStr(derivedHex.toLowerCase(), expectedHex.toLowerCase());
    return {
      valid,
      needsRehash: valid && iterations < PBKDF2_V2_ITERATIONS,
      version: "v2"
    };
  }

  // 2. Legacy V11 Format: pbkdf2:<iterations>:<hashHex> with UTF-8 encoded legacySalt
  if (storedHash.startsWith("pbkdf2:")) {
    if (typeof legacySalt !== "string" || legacySalt.length === 0 || legacySalt.length > 256) {
      return { valid: false, needsRehash: false, version: "v1_legacy", reason: "MISSING_LEGACY_SALT" };
    }
    const parts = storedHash.split(":");
    if (parts.length !== 3 || parts[0] !== "pbkdf2" || !/^\d+$/.test(parts[1])) {
      return { valid: false, needsRehash: false, version: "v1_legacy", reason: "MALFORMED_LEGACY_HASH" };
    }
    const iterations = Number(parts[1]);
    const expectedHex = parts[2];
    if (
      iterations < PBKDF2_MIN_LEGACY_ITERATIONS ||
      iterations > PBKDF2_MAX_ITERATIONS ||
      !/^[0-9a-fA-F]{64}$/.test(expectedHex)
    ) {
      return { valid: false, needsRehash: false, version: "v1_legacy", reason: "INVALID_LEGACY_PARAMS" };
    }
    const derivedHex = await derivePbkdf2Sha256Hex(passwordBytes, TEXT_ENCODER.encode(legacySalt), iterations);
    const valid = timingSafeEqualStr(derivedHex.toLowerCase(), expectedHex.toLowerCase());
    return {
      valid,
      needsRehash: valid, // Always upgrade legacy V11 hashes on successful verification
      version: "v1_legacy"
    };
  }

  return { valid: false, needsRehash: false, version: "unknown", reason: "UNSUPPORTED_HASH_SCHEME" };
}

// ============================================================================
// Standard Webhooks (whsec_) Raw-Byte HMAC-SHA256 Verifier & Signer
// ============================================================================

function getHeaderCaseInsensitive(headers, name) {
  if (!headers) return "";
  if (typeof headers.get === "function") {
    return headers.get(name) || "";
  }
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) {
      return typeof v === "string" ? v : "";
    }
  }
  return "";
}

function decodeStandardWebhookKey(whsecSecret) {
  if (typeof whsecSecret !== "string") {
    return { ok: false, code: "WEBHOOK_SECRET_MISSING", reason: "Webhook signing secret is not configured." };
  }
  const clean = whsecSecret.trim();
  if (!clean) {
    return { ok: false, code: "WEBHOOK_SECRET_MISSING", reason: "Webhook signing secret is not configured." };
  }
  if (!clean.startsWith("whsec_")) {
    return { ok: false, code: "WEBHOOK_SECRET_INVALID", reason: "Webhook signing secret must use whsec_ format." };
  }
  const b64Part = clean.slice(6);
  try {
    const keyBytes = base64ToBytes(b64Part);
    if (keyBytes.byteLength < 16) {
      return { ok: false, code: "WEBHOOK_SECRET_TOO_SHORT", reason: "Webhook signing key is too short." };
    }
    return { ok: true, keyBytes };
  } catch (_) {
    return { ok: false, code: "WEBHOOK_SECRET_INVALID", reason: "Webhook signing secret has invalid base64 payload." };
  }
}

function buildStandardWebhookSignedBytes(webhookId, webhookTimestamp, rawBodyBytes) {
  const bodyBytes = toUint8Array(rawBodyBytes);
  const prefixBytes = TEXT_ENCODER.encode(`${webhookId}.${webhookTimestamp}.`);
  const combined = new Uint8Array(prefixBytes.byteLength + bodyBytes.byteLength);
  combined.set(prefixBytes, 0);
  combined.set(bodyBytes, prefixBytes.byteLength);
  return { combined, bodyBytes };
}

export async function signStandardWebhookRaw(whsecSecret, webhookId, webhookTimestamp, rawBodyBytes) {
  const decoded = decodeStandardWebhookKey(whsecSecret);
  if (!decoded.ok) {
    throw new Error(decoded.reason);
  }
  const { combined } = buildStandardWebhookSignedBytes(String(webhookId), String(webhookTimestamp), rawBodyBytes);
  const sigBytes = await hmacSha256Bytes(decoded.keyBytes, combined);
  return `v1,${bytesToBase64(sigBytes)}`;
}

/**
 * Verifies Standard Webhooks (Dodo Payments / Svix) HMAC-SHA256 signature over EXACT raw body bytes.
 */
export async function verifyStandardWebhookRaw(
  headers,
  rawBodyBytes,
  whsecSecret,
  nowSec = Math.floor(Date.now() / 1000),
  toleranceSec = 300
) {
  const decoded = decodeStandardWebhookKey(whsecSecret);
  if (!decoded.ok) {
    return { ok: false, code: decoded.code, reason: decoded.reason };
  }

  const webhookId = getHeaderCaseInsensitive(headers, "webhook-id").trim();
  const webhookTimestamp = getHeaderCaseInsensitive(headers, "webhook-timestamp").trim();
  const webhookSignature = getHeaderCaseInsensitive(headers, "webhook-signature").trim();

  if (!webhookId || !webhookTimestamp || !webhookSignature) {
    return { ok: false, code: "MISSING_WEBHOOK_HEADERS", reason: "Missing Standard Webhooks signature headers." };
  }
  if (webhookId.length > 256 || !/^[A-Za-z0-9_.-]+$/.test(webhookId)) {
    return { ok: false, code: "INVALID_WEBHOOK_ID", reason: "Malformed webhook-id header." };
  }
  if (!/^\d{9,13}$/.test(webhookTimestamp)) {
    return { ok: false, code: "INVALID_WEBHOOK_TIMESTAMP", reason: "Malformed webhook-timestamp header." };
  }

  const tsNum = Number(webhookTimestamp);
  const currentSec = Number.isFinite(nowSec) ? nowSec : Math.floor(Date.now() / 1000);
  const maxSkew = Math.max(1, Number(toleranceSec) || 300);
  if (!Number.isSafeInteger(tsNum) || Math.abs(currentSec - tsNum) > maxSkew) {
    return { ok: false, code: "STALE_WEBHOOK_TIMESTAMP", reason: "Webhook timestamp outside allowed tolerance window." };
  }

  let bodyBytes;
  let combined;
  try {
    ({ combined, bodyBytes } = buildStandardWebhookSignedBytes(webhookId, webhookTimestamp, rawBodyBytes));
  } catch (_) {
    return { ok: false, code: "INVALID_RAW_BODY", reason: "Invalid webhook raw body bytes." };
  }

  const expectedSigBytes = await hmacSha256Bytes(decoded.keyBytes, combined);
  const expectedSigStr = `v1,${bytesToBase64(expectedSigBytes)}`;

  const candidates = webhookSignature
    .split(/\s+/)
    .map((s) => s.trim())
    .filter((s) => s.startsWith("v1,"));

  if (candidates.length === 0) {
    return { ok: false, code: "INVALID_WEBHOOK_SIGNATURE", reason: "No supported v1 signature found." };
  }

  let matched = false;
  for (const cand of candidates) {
    if (timingSafeEqualStr(cand, expectedSigStr)) {
      matched = true;
    }
  }

  if (!matched) {
    return { ok: false, code: "INVALID_WEBHOOK_SIGNATURE", reason: "Webhook signature verification failed." };
  }

  const payloadSha256 = await sha256Hex(bodyBytes);
  return {
    ok: true,
    webhook_id: webhookId,
    webhook_timestamp: tsNum,
    payload_sha256: payloadSha256
  };
}

// ============================================================================
// Structured Redaction, Logging & Standard Error Envelopes
// ============================================================================

const SENSITIVE_KEY_RE =
  /secret|password|passwd|pwd|token|authorization|cookie|api[_-]?key|private[_-]?key|session|code_verifier|lease_token|whsec|client_secret|access_token|refresh_token|salt|credential/i;

const EMAIL_KEY_RE = /(^|_)email$/i;

export function redactEmail(email) {
  if (typeof email !== "string" || !email.includes("@")) return "[REDACTED_EMAIL]";
  const [local, domain] = email.split("@");
  const prefix = local.length > 1 ? `${local[0]}***` : "***";
  return `${prefix}@${domain}`;
}

export function redactString(input, maxLen = 500) {
  if (typeof input !== "string") return "";
  let s = input.length > maxLen ? `${input.slice(0, maxLen)}...[TRUNCATED]` : input;
  s = s.replace(/gt_live_[A-Za-z0-9_-]+/g, "[REDACTED_API_KEY]");
  s = s.replace(/gts_[A-Za-z0-9_-]+/g, "[REDACTED_SESSION]");
  s = s.replace(/whsec_[A-Za-z0-9+/=_-]+/g, "[REDACTED_WEBHOOK_SECRET]");
  s = s.replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]");
  s = s.replace(/pbkdf2(?:_sha256)?[:$][A-Za-z0-9$:_]+/gi, "[REDACTED_HASH]");
  s = s.replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[REDACTED_JWT]");
  s = s.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[REDACTED_EMAIL]");
  return s;
}

export function redactValue(value, depth = 0, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;
  if (typeof value === "boolean" || typeof value === "number") return value;
  if (typeof value === "string") return redactString(value);
  if (depth > 6) return "[MAX_DEPTH]";
  if (value instanceof Error) {
    return { name: value.name, code: value.code || "ERROR" };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => redactValue(item, depth + 1, seen));
  }
  if (typeof value === "object") {
    if (seen.has(value)) return "[CIRCULAR]";
    seen.add(value);
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_RE.test(k)) {
        out[k] = "[REDACTED]";
      } else if (EMAIL_KEY_RE.test(k)) {
        out[k] = "[REDACTED_EMAIL]";
      } else {
        out[k] = redactValue(v, depth + 1, seen);
      }
    }
    return out;
  }
  return "[UNSUPPORTED]";
}

export function logStructured(level, event, fields = {}, sink = null) {
  const entry = {
    ts: new Date().toISOString(),
    level: String(level || "info").toLowerCase(),
    event: String(event || "unknown"),
    request_id: typeof fields?.request_id === "string" ? fields.request_id : generateRequestId(),
    ...redactValue(fields || {})
  };
  const line = JSON.stringify(entry);
  if (typeof sink === "function") {
    sink(line, entry);
  } else if (entry.level === "error" || entry.level === "warn") {
    console.error(line);
  } else {
    console.log(line);
  }
  return entry;
}

const INTERNAL_ERROR_LEAK_RE =
  /SQLITE_|D1_ERROR|FOREIGN KEY constraint|UNIQUE constraint|CHECK constraint|no such table|no such column|syntax error|TypeError:|ReferenceError:|RangeError:|at\s+\S+\s+\(/i;

function sanitizeClientErrorMessage(status, message) {
  if (status >= 500) {
    return "An internal server error occurred. Please retry and reference the request_id if the issue persists.";
  }
  if (typeof message !== "string" || !message.trim()) {
    return "Request could not be completed.";
  }
  if (INTERNAL_ERROR_LEAK_RE.test(message)) {
    return "Request could not be processed due to an internal validation error.";
  }
  return redactString(message.trim(), 300);
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Standard V12 Error Envelope:
 *   { ok: false, error: { code, message, request_id, field_errors? } }
 * Never exposes stack traces, SQL errors, secrets, or raw internal exception strings.
 */
export function errorEnvelope(
  request,
  status,
  code,
  message,
  requestId = null,
  extraHeaders = {},
  fieldErrors = null,
  safeExtras = null
) {
  const reqId = requestId || generateRequestId();
  const safeStatus = Number.isInteger(status) && status >= 400 && status <= 599 ? status : 500;
  const safeCode = typeof code === "string" && /^[A-Z0-9_]+$/.test(code) ? code : "INTERNAL_ERROR";
  const safeMessage = sanitizeClientErrorMessage(safeStatus, message);

  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Request-Id": reqId,
    ...SECURITY_HEADERS
  });

  if (extraHeaders) {
    if (extraHeaders instanceof Headers) {
      for (const [k, v] of extraHeaders.entries()) {
        if (k.toLowerCase() === "set-cookie") headers.append(k, v);
        else headers.set(k, v);
      }
    } else {
      for (const [k, v] of Object.entries(extraHeaders)) {
        if (Array.isArray(v)) {
          for (const item of v) headers.append(k, item);
        } else if (v !== undefined && v !== null) {
          headers.set(k, String(v));
        }
      }
    }
  }

  const errorObj = {
    code: safeCode,
    message: safeMessage,
    request_id: reqId
  };
  if (fieldErrors && typeof fieldErrors === "object" && !Array.isArray(fieldErrors) && Object.keys(fieldErrors).length > 0) {
    const safeFields = {};
    for (const [fk, fv] of Object.entries(fieldErrors)) {
      if (typeof fk === "string" && fk.length <= 80) {
        safeFields[fk] = sanitizeClientErrorMessage(400, String(fv ?? "Invalid value."));
      }
    }
    if (Object.keys(safeFields).length > 0) {
      errorObj.field_errors = safeFields;
    }
  }

  const bodyObj = {
    ok: false,
    error: errorObj
  };
  if (safeExtras && typeof safeExtras === "object" && !Array.isArray(safeExtras)) {
    const SAFE_EXTRA_KEYS = [
      "order_id",
      "current_quote",
      "current_terms_version",
      "current_revision",
      "lifecycle_state",
      "availability_mode",
      "reset_required",
      "earliest_cursor",
      "latest_cursor",
      "snapshot_version",
      "fallback_route",
      "flags",
      "current_safe_fields",
      "retry_after_sec",
      "partial",
      "degraded_sources"
    ];
    for (const k of SAFE_EXTRA_KEYS) {
      if (safeExtras[k] !== undefined) {
        bodyObj[k] = safeExtras[k];
      }
    }
  }

  return new Response(
    JSON.stringify(bodyObj),
    { status: safeStatus, headers }
  );
}

function buildJsonHeaders(reqId, extraHeaders = {}) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Request-Id": reqId,
    ...SECURITY_HEADERS
  });
  if (extraHeaders) {
    if (extraHeaders instanceof Headers) {
      for (const [k, v] of extraHeaders.entries()) {
        if (k.toLowerCase() === "set-cookie") headers.append(k, v);
        else headers.set(k, v);
      }
    } else {
      for (const [k, v] of Object.entries(extraHeaders)) {
        if (Array.isArray(v)) {
          for (const item of v) headers.append(k, item);
        } else if (v !== undefined && v !== null) {
          headers.set(k, String(v));
        }
      }
    }
  }
  return headers;
}

/**
 * Canonical V12-A Revision 2 JSON envelope:
 *   { ok: true, data: <typed DTO>, meta: { request_id, as_of, next_cursor? }, request_id, ...compatibleFields }
 * Retains accurate top-level compatibility fields documented in 08_API_AND_FRONTEND_BRIDGE.md.
 */
export function jsonEnvelope(request, data, status = 200, requestId = null, extraHeaders = {}, metaExtra = null) {
  const reqId = requestId || generateRequestId();
  const headers = buildJsonHeaders(reqId, extraHeaders);
  const cleanPayload =
    data && typeof data === "object" && !Array.isArray(data) ? { ...data } : { value: data ?? null };
  delete cleanPayload.ok;
  delete cleanPayload.meta;

  const asOf = metaExtra?.as_of || (typeof cleanPayload.as_of === "string" ? cleanPayload.as_of : new Date().toISOString());
  const nextCursor =
    metaExtra?.next_cursor !== undefined
      ? metaExtra.next_cursor
      : cleanPayload.pagination?.next_cursor ?? cleanPayload.next_cursor ?? undefined;

  const meta = {
    request_id: reqId,
    as_of: asOf
  };
  if (nextCursor !== undefined && nextCursor !== null) {
    meta.next_cursor = String(nextCursor);
  }

  return new Response(
    JSON.stringify({
      ok: true,
      data: cleanPayload,
      meta,
      request_id: reqId,
      ...cleanPayload
    }),
    {
      status,
      headers
    }
  );
}

/**
 * Explicit typed DTO envelope when `data` differs from accurate top-level legacy compatibility aliases.
 */
export function dtoEnvelope(
  request,
  dto,
  legacyTopLevel = {},
  status = 200,
  requestId = null,
  extraHeaders = {},
  metaExtra = null
) {
  const reqId = requestId || generateRequestId();
  const headers = buildJsonHeaders(reqId, extraHeaders);
  const asOf = metaExtra?.as_of || new Date().toISOString();
  const meta = {
    request_id: reqId,
    as_of: asOf
  };
  if (metaExtra?.next_cursor !== undefined && metaExtra?.next_cursor !== null) {
    meta.next_cursor = String(metaExtra.next_cursor);
  }
  const safeLegacy =
    legacyTopLevel && typeof legacyTopLevel === "object" && !Array.isArray(legacyTopLevel)
      ? { ...legacyTopLevel }
      : {};
  delete safeLegacy.ok;
  delete safeLegacy.data;
  delete safeLegacy.meta;
  return new Response(
    JSON.stringify({
      ok: true,
      data: dto,
      meta,
      request_id: reqId,
      ...safeLegacy
    }),
    { status, headers }
  );
}

export function decodeUtf8Strict(bytes) {
  return TEXT_DECODER.decode(toUint8Array(bytes));
}
