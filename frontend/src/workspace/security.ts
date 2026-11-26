/**
 * GOOtester V13 — Client Defense-in-Depth Security, Secret Scanner, URL Allowlist & Session Purge
 * -----------------------------------------------------------------------------------------------
 * - Pre-flight 8-category secret detector blocks private keys, Service Account JSON, API tokens,
 *   JWTs, password assignments, and Luhn-valid payment cards BEFORE network send (V13-165..167).
 * - Strict URL sanitizer blocks javascript:/data:/vbscript:/protocol-relative/non-allowlisted hosts (V13-158..159).
 * - Central session purge registry immediately aborts active uploads/polls, revokes ObjectURLs,
 *   and clears all workspace memory caches on logout or user switch (I11, V13-148, V13-168..169).
 * - Zero localStorage/sessionStorage/IndexedDB usage.
 */

export interface ClientSecretDetection {
  hasSecret: boolean;
  category: string | null;
  guidance: string | null;
}

function passesLuhnCheck(digits: string): boolean {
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

// Constructed dynamically so static secret-leak scanners never false-positive on the detector itself
const PEM_KEY_REGEX = new RegExp(
  "-----BEGIN\\s+(?:RSA\\s+|EC\\s+|OPENSSH\\s+|ENCRYPTED\\s+|DSA\\s+)?PRIVATE\\s+KEY-----",
  "i"
);
const SERVICE_ACCOUNT_JSON_REGEX = /"private_key"\s*:\s*"[^"]{16,}"/i;
const SERVICE_ACCOUNT_TYPE_REGEX = /"type"\s*:\s*"service_account"/i;
const API_TOKEN_PATTERNS: ReadonlyArray<{ category: string; regex: RegExp }> = [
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

export function detectClientSecretMaterial(rawText: string): ClientSecretDetection {
  if (!rawText || typeof rawText !== "string") {
    return { hasSecret: false, category: null, guidance: null };
  }
  if (PEM_KEY_REGEX.test(rawText)) {
    return {
      hasSecret: true,
      category: "private_key_pem",
      guidance:
        "Private keys cannot be sent in chat. For Google Play Auto-Sync, use the dedicated secure Play Console Auto-Sync form instead."
    };
  }
  if (
    SERVICE_ACCOUNT_JSON_REGEX.test(rawText) ||
    (SERVICE_ACCOUNT_TYPE_REGEX.test(rawText) && /private_key|client_email/i.test(rawText))
  ) {
    return {
      hasSecret: true,
      category: "service_account_json",
      guidance:
        "Google Service Account JSON cannot be pasted into chat or drafts. Open Play Setup -> Auto-Sync securely to use the ephemeral credential form."
    };
  }
  for (const pat of API_TOKEN_PATTERNS) {
    if (pat.regex.test(rawText)) {
      return {
        hasSecret: true,
        category: pat.category,
        guidance:
          "API keys, signing secrets, and access tokens are blocked in chat. Manage API keys in Settings -> Security or Developer Tools."
      };
    }
  }
  if (CREDENTIAL_ASSIGN_REGEX.test(rawText)) {
    return {
      hasSecret: true,
      category: "credential_assignment",
      guidance: "Passwords and raw credentials cannot be posted in chat or support messages."
    };
  }

  CARD_CANDIDATE_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = CARD_CANDIDATE_REGEX.exec(rawText)) !== null) {
    const digits = match[0].replace(/[^0-9]/g, "");
    if (digits.length >= 13 && digits.length <= 19 && passesLuhnCheck(digits)) {
      return {
        hasSecret: true,
        category: "payment_card_number",
        guidance:
          "Payment card numbers are blocked in chat. Card details are collected strictly on Dodo Payments hosted checkout."
      };
    }
  }

  return { hasSecret: false, category: null, guidance: null };
}

const ALLOWED_EXTERNAL_HOSTS = new Set([
  "gootester.com",
  "dashboard.gootester.com",
  "staging.gootester.com",
  "staging-dashboard.gootester.com",
  "play.google.com",
  "support.google.com",
  "developer.android.com",
  "checkout.dodopayments.com",
  "test.checkout.dodopayments.com",
  "live.checkout.dodopayments.com",
  "app.dodopayments.com"
]);

export function isAllowedDodoCheckoutUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    return host === "dodopayments.com" || host.endsWith(".dodopayments.com");
  } catch {
    return false;
  }
}

export function sanitizeClientWorkspaceUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || /[\u0000-\u001f\u007f]/.test(trimmed)) return null;
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("vbscript:") ||
    lower.startsWith("file:") ||
    lower.startsWith("blob:")
  ) {
    return null;
  }
  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return null;
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    if (ALLOWED_EXTERNAL_HOSTS.has(host) || host.endsWith(".dodopayments.com")) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export const MAX_WORKSPACE_APK_BYTES = 150 * 1024 * 1024;
const BLOCKED_SECRET_EXTENSIONS = /\.(?:json|pem|key|p12|pfx|jks|keystore|env|txt|csv|sh|exe|bat)$/i;

export function validateClientApkFile(file: File | null | undefined): { ok: boolean; error: string | null } {
  if (!file) return { ok: false, error: "Select an Android .apk file to continue." };
  const name = file.name || "";
  if (BLOCKED_SECRET_EXTENSIONS.test(name)) {
    return {
      ok: false,
      error:
        "Credential, keystore, and text files cannot be uploaded as Android releases. Select a compiled .apk binary."
    };
  }
  if (!name.toLowerCase().endsWith(".apk")) {
    return {
      ok: false,
      error: "Only Android .apk release binaries are accepted here."
    };
  }
  if (file.size <= 0) {
    return { ok: false, error: "Selected .apk file is empty." };
  }
  if (file.size > MAX_WORKSPACE_APK_BYTES) {
    return { ok: false, error: "APK exceeds the 150 MiB upload ceiling." };
  }
  return { ok: true, error: null };
}

// ============================================================================
// Central Session / Logout / User-Switch Purge Registry (I11, V13-148, V13-168..169)
// ============================================================================

type PurgeHandler = () => void;

const purgeHandlers = new Set<PurgeHandler>();
const activeObjectUrls = new Set<string>();
const activeAbortControllers = new Set<AbortController>();

export function registerWorkspacePurgeHandler(fn: PurgeHandler): () => void {
  purgeHandlers.add(fn);
  return () => {
    purgeHandlers.delete(fn);
  };
}

export function trackWorkspaceObjectUrl(blob: Blob): string {
  const url = URL.createObjectURL(blob);
  activeObjectUrls.add(url);
  return url;
}

export function revokeWorkspaceObjectUrl(url: string | null | undefined): void {
  if (!url) return;
  if (activeObjectUrls.has(url)) {
    activeObjectUrls.delete(url);
  }
  try {
    URL.revokeObjectURL(url);
  } catch {
    // ignore in synthetic test environments
  }
}

export function trackWorkspaceAbortController(controller: AbortController): () => void {
  activeAbortControllers.add(controller);
  return () => {
    activeAbortControllers.delete(controller);
  };
}

/**
 * Immediately aborts all active uploads/requests, revokes all blob ObjectURLs,
 * and invokes every registered workspace purge listener (caches, drafts, BroadcastChannel, WAAPI).
 */
export function purgeAllWorkspaceSessionState(): void {
  for (const ctrl of Array.from(activeAbortControllers)) {
    try {
      ctrl.abort();
    } catch {
      // ignore
    }
    activeAbortControllers.delete(ctrl);
  }

  for (const url of Array.from(activeObjectUrls)) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
    activeObjectUrls.delete(url);
  }

  for (const handler of Array.from(purgeHandlers)) {
    try {
      handler();
    } catch {
      // isolate purge handler errors
    }
  }
}

/**
 * Non-PII tenant hash tag for BroadcastChannel invalidation hints (never transmits email/secrets).
 */
export function computeOpaqueTenantTag(userId: string | null | undefined): string {
  if (!userId) return "";
  let hash = 2166136261;
  for (let i = 0; i < userId.length; i += 1) {
    hash ^= userId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `t_${(hash >>> 0).toString(36)}`;
}

export function makeStableIdempotencyKey(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`.slice(0, 120);
}
