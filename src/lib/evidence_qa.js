/**
 * src/lib/evidence_qa.js — GOOtester V12 Real QA Evidence, Campaigns, CI Releases & Honest Reporting
 * --------------------------------------------------------------------------------------------------
 * Enforces WP4 + B04 + B05 invariants:
 * - Zero fabricated metrics, zero synthetic flagship fleet tables, zero default 83.4 MB / 4.2% jank.
 * - Launch requires active campaign_entitlements + confirmed setup; creates pending/queued job only.
 * - Public Play Store HTTP 404 or network failure is strictly `not_listed_or_unverified` / `unknown`.
 * - Separates execution `outcome` (passed/failed/inconclusive) from `evidence_status` (verified/rejected/not_measured).
 * - Separates `verified_human_testers` (human_tester_enrollments) from `automated_device_runs` (qa_runs).
 * - Preserves `legacy_unverified` records read-only and EXCLUDES them from verified aggregates.
 * - Disables synthetic admin `advance_day` verification (`403 UNSUPPORTED_SYNTHETIC_EVIDENCE`).
 */

import { decryptCredentialPayload, encryptCredentialPayload } from "./account_pool_v12d.js";
import { redactString } from "./crypto_utils.js";

function withFetchTimeout(init = {}, ms = 10_000) {
  const base = init && typeof init === "object" ? init : {};
  if (base.signal || typeof AbortSignal === "undefined" || typeof AbortSignal.timeout !== "function") {
    return base;
  }
  return { ...base, signal: AbortSignal.timeout(ms) };
}

const LAUNCH_ISO_COUNTRY_RE = /^[A-Z]{2}$/;

function normalizeLaunchTargetCountries(rawInput) {
  if (rawInput === undefined || rawInput === null) {
    return { ok: true, provided: false, countries: null };
  }
  let rawList = null;
  if (Array.isArray(rawInput)) {
    rawList = rawInput;
  } else if (typeof rawInput === "string") {
    const trimmed = rawInput.trim();
    if (!trimmed) return { ok: true, provided: false, countries: null };
    try {
      const parsed = JSON.parse(trimmed);
      rawList = Array.isArray(parsed) ? parsed : trimmed.split(",");
    } catch {
      rawList = trimmed.split(",");
    }
  } else {
    return {
      ok: false,
      status: 422,
      code: "INVALID_COUNTRY_LIST",
      error: "target_countries must be an array of ISO-2 country codes or ['ALL']."
    };
  }

  const out = new Set();
  for (const item of rawList) {
    const code = String(item || "").trim().toUpperCase();
    if (!code) continue;
    if (code === "ALL" || code === "GLOBAL" || LAUNCH_ISO_COUNTRY_RE.test(code)) {
      out.add(code);
    } else {
      return {
        ok: false,
        status: 422,
        code: "INVALID_COUNTRY_CODE",
        error: `Invalid country code '${String(item).slice(0, 24)}'. Expected 2-letter ISO code (e.g. US, GB, KR) or ALL.`
      };
    }
  }

  if (out.size === 0) {
    return { ok: true, provided: false, countries: null };
  }
  if (out.has("ALL")) {
    return { ok: true, provided: true, countries: ["ALL"] };
  }
  if (out.has("GLOBAL")) {
    return { ok: true, provided: true, countries: ["GLOBAL"] };
  }
  return { ok: true, provided: true, countries: Array.from(out).sort() };
}

export const MAX_VERSION_CODE = 2100000000;
export const MAX_VERSION_NAME_LEN = 64;
export const MAX_APP_NAME_LEN = 120;
export const MAX_PAGE_LIMIT = 100;
export const DEFAULT_PAGE_LIMIT = 20;
export const MAX_CONCURRENT_CAMPAIGN_JOBS = 3;

export const ALLOWED_METRIC_STATUSES = new Set([
  "measured",
  "not_measured",
  "parse_error",
  "timeout",
  "unsupported",
]);

export const ALLOWED_RUN_OUTCOMES = new Set(["passed", "failed", "inconclusive"]);

export const TERMS_VERSION = "v12-2026-11-25";
export const DEFAULT_GOOGLE_GROUP_FALLBACK = "gootester-community@googlegroups.com";

export async function resolveDefaultGoogleGroup(env) {
  try {
    const row = await env?.DB?.prepare(
      "SELECT value FROM system_settings WHERE key = 'default_google_group' LIMIT 1"
    ).first();
    const val = typeof row?.value === "string" ? row.value.trim() : "";
    if (val) return val;
  } catch {
    // fallback if system_settings table is unavailable
  }
  return DEFAULT_GOOGLE_GROUP_FALLBACK;
}

export const PLAN_CATALOG_V12 = Object.freeze({
  basic: Object.freeze({
    tier: "basic",
    name: "Basic",
    amount_cents: 600,
    price_cents: 600,
    price_usd: 6,
    currency: "USD",
    testers_target: 12,
    target_testers: 12,
    duration_days: 14,
    service_days: 14,
    buffer_days: 0,
    terms_version: TERMS_VERSION,
  }),
  standard: Object.freeze({
    tier: "standard",
    name: "Standard",
    amount_cents: 1200,
    price_cents: 1200,
    price_usd: 12,
    currency: "USD",
    testers_target: 15,
    target_testers: 15,
    duration_days: 14,
    service_days: 14,
    buffer_days: 2,
    terms_version: TERMS_VERSION,
  }),
  premium: Object.freeze({
    tier: "premium",
    name: "Premium",
    amount_cents: 2000,
    price_cents: 2000,
    price_usd: 20,
    currency: "USD",
    testers_target: 25,
    target_testers: 25,
    duration_days: 21,
    service_days: 21,
    buffer_days: 3,
    terms_version: TERMS_VERSION,
  }),
});

const PACKAGE_RE = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
const VERSION_NAME_RE = /^[^\x00-\x1f\x7f]{1,64}$/;

function bytesToHex(bytes) {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
  return bytesToHex(new Uint8Array(buf));
}

export function randomId(prefix, byteLen = 12) {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return `${prefix}${bytesToHex(bytes)}`;
}

function nowIso(nowMs = Date.now()) {
  return new Date(nowMs).toISOString();
}

export function parseUtcMs(ts) {
  if (typeof ts !== "string" || !ts.trim()) return NaN;
  const s = ts.trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(s)) {
    return Date.parse(s.replace(" ", "T") + "Z");
  }
  return Date.parse(s);
}

export function isValidAndroidPackage(pkg) {
  return typeof pkg === "string" && pkg.length >= 3 && pkg.length <= 150 && PACKAGE_RE.test(pkg);
}

export function isValidVersionCode(val) {
  return typeof val === "number" && Number.isInteger(val) && val >= 1 && val <= MAX_VERSION_CODE;
}

export function isValidVersionName(val) {
  return (
    typeof val === "string" &&
    val.trim().length >= 1 &&
    val.trim().length <= MAX_VERSION_NAME_LEN &&
    VERSION_NAME_RE.test(val.trim())
  );
}

export function canonicalPlayOptInUrl(appPackage) {
  return `https://play.google.com/apps/testing/${appPackage}`;
}

export function canonicalPlayStoreUrl(appPackage) {
  return `https://play.google.com/store/apps/details?id=${encodeURIComponent(appPackage)}&hl=en`;
}

/**
 * Validates that an opt-in URL strictly uses HTTPS on play.google.com and matches the exact package.
 */
export function validatePlayOptInUrl(urlStr, expectedPackage) {
  if (!isValidAndroidPackage(expectedPackage)) {
    return { ok: false, code: "INVALID_PACKAGE", error: "Invalid Android package ID." };
  }
  if (typeof urlStr !== "string" || !urlStr.trim()) {
    return { ok: false, code: "INVALID_PLAY_OPTIN_URL", error: "Play opt-in URL is required." };
  }
  let parsed;
  try {
    parsed = new URL(urlStr.trim());
  } catch {
    return { ok: false, code: "INVALID_PLAY_OPTIN_URL", error: "Malformed Play opt-in URL." };
  }
  const expectedPath = `/apps/testing/${expectedPackage}`;
  if (parsed.protocol !== "https:" || parsed.hostname !== "play.google.com") {
    return {
      ok: false,
      code: "INVALID_PLAY_OPTIN_URL",
      error: "Play opt-in URL must use https://play.google.com/apps/testing/<package>.",
    };
  }
  const cleanPathname = parsed.pathname.replace(/\/+$/, "");
  // Accept both "Join on the web" (/apps/testing/<pkg>) and "Join on Android" (/store/apps/details?id=<pkg>)
  // when the package ID matches, normalizing deterministically to /apps/testing/<pkg>.
  if (cleanPathname === expectedPath) {
    return { ok: true, canonical_url: canonicalPlayOptInUrl(expectedPackage) };
  }
  if (cleanPathname === "/store/apps/details") {
    const idParam = (parsed.searchParams.get("id") || "").trim();
    if (idParam === expectedPackage) {
      return { ok: true, canonical_url: canonicalPlayOptInUrl(expectedPackage) };
    }
    if (idParam) {
      return {
        ok: false,
        code: "PACKAGE_MISMATCH",
        error: `This Play Store link is for package '${idParam}', which does not match this campaign's package '${expectedPackage}'.`,
      };
    }
    return {
      ok: false,
      code: "INVALID_PLAY_OPTIN_URL",
      error: "Play opt-in URL must include your Android package ID.",
    };
  }
  if (cleanPathname.startsWith("/apps/internaltest/")) {
    return {
      ok: false,
      code: "INTERNAL_TESTING_URL_NOT_ELIGIBLE",
      error: "That is a Google Play Internal Testing link (/apps/internaltest/...). Internal Testing does not count toward Google Play's 14-day Closed Testing requirement. Create a Closed Testing track and paste its https://play.google.com/apps/testing/<package> link instead.",
    };
  }
  if (cleanPathname.startsWith("/apps/testing/")) {
    const pathPkg = cleanPathname.slice("/apps/testing/".length).trim();
    return {
      ok: false,
      code: "PACKAGE_MISMATCH",
      error: `This opt-in link is for package '${pathPkg}', which does not match this campaign's package '${expectedPackage}'.`,
    };
  }
  return {
    ok: false,
    code: "INVALID_PLAY_OPTIN_URL",
    error: `Play opt-in URL must use https://play.google.com/apps/testing/${expectedPackage}.`,
  };
}

/**
 * Smart parser for Android package ID, Play Store URL, Capacitor/Expo JSON, or Gradle/Manifest snippets.
 */
export function parseProjectConfigOrPackage(rawInput, explicitAppName = "") {
  const text = typeof rawInput === "string" ? rawInput.trim() : "";
  let pkg = "";
  let detectedName = typeof explicitAppName === "string" ? explicitAppName.trim() : "";
  let versionName = "1.0.0";
  let versionCode = 1;
  let detectedSource = "package_id";

  if (!text) {
    return {
      is_valid: false,
      app_package: "",
      app_name: "",
      version_name: "1.0.0",
      version_code: 1,
      detected_source: "empty",
      play_optin_url: "",
      play_store_url: "",
    };
  }

  if (text.startsWith("{")) {
    try {
      const obj = JSON.parse(text);
      if (obj && typeof obj === "object") {
        if (obj.expo) {
          pkg = String(obj.expo.android?.package || obj.expo.ios?.bundleIdentifier || "").trim();
          detectedName = detectedName || String(obj.expo.name || "").trim();
          if (typeof obj.expo.version === "string" && obj.expo.version.trim()) {
            versionName = obj.expo.version.trim();
          }
          if (obj.expo.android?.versionCode !== undefined) {
            versionCode = Number(obj.expo.android.versionCode);
          }
          detectedSource = "expo_app_json";
        } else if (obj.appId || obj.appName) {
          pkg = String(obj.appId || "").trim();
          detectedName = detectedName || String(obj.appName || "").trim();
          detectedSource = "capacitor_config";
        } else if (obj.android?.package || obj.package) {
          pkg = String(obj.android?.package || obj.package || "").trim();
          detectedName = detectedName || String(obj.name || "").trim();
          detectedSource = "json_config";
        }
      }
    } catch {
      // fall through to regex parsing
    }
  }

  if (!pkg) {
    const appIdMatch =
      text.match(/applicationId\s*[=:]?\s*["']([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)+)["']/) ||
      text.match(/appId\s*[=:]\s*["']([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)+)["']/) ||
      text.match(/namespace\s*[=:]?\s*["']([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)+)["']/) ||
      text.match(/package\s*=\s*["']([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)+)["']/);
    if (appIdMatch) {
      pkg = appIdMatch[1];
      detectedSource = text.includes("appId") ? "capacitor_ts" : "gradle_or_manifest";
    }
    const nameMatch = text.match(/appName\s*[=:]\s*["']([^"']+)["']/);
    if (nameMatch && !detectedName) {
      detectedName = nameMatch[1].trim();
    }
    const vNameMatch = text.match(/versionName\s*[=:]?\s*["']([^"']+)["']/);
    if (vNameMatch) versionName = vNameMatch[1].trim();
    const vCodeMatch = text.match(/versionCode\s*[=:]?\s*(\d+)/);
    if (vCodeMatch) versionCode = Number(vCodeMatch[1]);
  }

  if (!pkg) {
    try {
      if (/^https?:\/\//i.test(text)) {
        const u = new URL(text);
        if (u.hostname === "play.google.com") {
          if (u.pathname.startsWith("/apps/testing/")) {
            pkg = u.pathname.slice("/apps/testing/".length).split("/")[0].trim();
            detectedSource = "play_optin_url";
          } else if (u.searchParams.get("id")) {
            pkg = u.searchParams.get("id").trim();
            detectedSource = "play_store_url";
          }
        }
      }
    } catch {
      // ignore URL parse error
    }
  }

  if (!pkg && !/\s/.test(text) && !text.includes("://")) {
    pkg = text;
  }

  const isValid = isValidAndroidPackage(pkg);
  if (isValid && !detectedName) {
    const parts = pkg.split(".");
    const tail = parts[parts.length - 1] || "App";
    const candidate = tail === "app" && parts.length >= 2 ? parts[parts.length - 2] : tail;
    detectedName = candidate.replace(/^\w/, (c) => c.toUpperCase());
  }

  const cleanVersionCode = isValidVersionCode(versionCode) ? versionCode : 1;
  const cleanVersionName = isValidVersionName(versionName) ? versionName.trim() : "1.0.0";

  return {
    is_valid: isValid,
    app_package: isValid ? pkg : "",
    app_name: detectedName.slice(0, MAX_APP_NAME_LEN),
    version_name: cleanVersionName,
    version_code: cleanVersionCode,
    detected_source: detectedSource,
    play_optin_url: isValid ? canonicalPlayOptInUrl(pkg) : "",
    play_store_url: isValid ? canonicalPlayStoreUrl(pkg) : "",
  };
}

async function writeAuditSafe(env, { userId, actorType, eventType, targetId, ipAddress, metadata, requestId, outcome }) {
  try {
    await env.DB.prepare(
      `INSERT INTO audit_logs (user_id, actor_type, event_type, target_id, ip_address, metadata_json, request_id, outcome)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        userId || null,
        actorType || "system",
        eventType,
        targetId || null,
        ipAddress || "0.0.0.0",
        JSON.stringify(metadata || {}),
        requestId || null,
        outcome || "ok"
      )
      .run();
  } catch {
    // fallback if running against pre-0002 audit_logs without request_id/outcome
    try {
      await env.DB.prepare(
        `INSERT INTO audit_logs (user_id, actor_type, event_type, target_id, ip_address, metadata_json)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
        .bind(
          userId || null,
          actorType || "system",
          eventType,
          targetId || null,
          ipAddress || "0.0.0.0",
          JSON.stringify(metadata || {})
        )
        .run();
    } catch {
      // do not mask caller error
    }
  }
}

/**
 * Clamp pagination inputs safely (`B05`).
 */
export function parsePaginationParams(params = {}) {
  const rawLimit = Number(params.limit);
  const limit = Number.isFinite(rawLimit)
    ? Math.max(1, Math.min(MAX_PAGE_LIMIT, Math.trunc(rawLimit)))
    : DEFAULT_PAGE_LIMIT;

  let offset = 0;
  if (params.cursor !== undefined && params.cursor !== null && String(params.cursor).trim() !== "") {
    const parsedCursor = Number(params.cursor);
    if (Number.isFinite(parsedCursor) && parsedCursor >= 0) {
      offset = Math.trunc(parsedCursor);
    }
  } else if (params.offset !== undefined && params.offset !== null && String(params.offset).trim() !== "") {
    const parsedOffset = Number(params.offset);
    if (Number.isFinite(parsedOffset) && parsedOffset >= 0) {
      offset = Math.trunc(parsedOffset);
    }
  }
  return { limit, offset };
}

/**
 * Create or update an unpaid draft campaign with strictly null/unmeasured vitals and zero fake answers.
 */
export async function createOrUpdateCampaignDraft(env, user, input = {}, ctx = {}) {
  if (!user || !user.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  if (Number(user.email_verified) !== 1) {
    return {
      ok: false,
      status: 403,
      code: "EMAIL_VERIFICATION_REQUIRED",
      error: "Please verify your email address before creating a campaign.",
    };
  }

  const parsed = parseProjectConfigOrPackage(
    input.raw_input || input.app_package || "",
    input.app_name || ""
  );
  if (!parsed.is_valid) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_PACKAGE",
      error: "Provide a valid Android package ID (e.g., com.company.app) or project config.",
    };
  }

  const tierKey = Object.prototype.hasOwnProperty.call(PLAN_CATALOG_V12, input.plan_tier)
    ? input.plan_tier
    : "standard";
  const plan = PLAN_CATALOG_V12[tierKey];
  const appName = String(input.app_name || parsed.app_name || "Android App").trim().slice(0, MAX_APP_NAME_LEN);

  const vName = input.version_name !== undefined ? String(input.version_name).trim() : parsed.version_name;
  if (!isValidVersionName(vName)) {
    return { ok: false, status: 400, code: "INVALID_VERSION_NAME", error: "Invalid version_name." };
  }

  const vCodeRaw = input.version_code !== undefined ? Number(input.version_code) : parsed.version_code;
  if (!isValidVersionCode(vCodeRaw)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_VERSION_CODE",
      error: `version_code must be an integer between 1 and ${MAX_VERSION_CODE}.`,
    };
  }

  const sourceOrigin = String(input.source_origin || parsed.detected_source || "web_console").slice(0, 40);
  const ts = nowIso();

  // Optional developer-selected target countries (NO forced "all countries" requirement!)
  let targetCountries = [];
  const rawCountries = input.target_countries ?? input.allowed_countries;
  if (rawCountries !== undefined && rawCountries !== null) {
    const arr = Array.isArray(rawCountries)
      ? rawCountries
      : typeof rawCountries === "string"
        ? rawCountries.split(",")
        : null;
    if (!Array.isArray(arr)) {
      return { ok: false, status: 422, code: "INVALID_COUNTRY_LIST", error: "target_countries must be an array of ISO country codes." };
    }
    const cleanSet = new Set();
    for (const item of arr) {
      const code = String(item || "").trim().toUpperCase();
      if (!code) continue;
      if (code === "GLOBAL" || /^[A-Z]{2}$/.test(code)) cleanSet.add(code);
      else {
        return { ok: false, status: 422, code: "INVALID_COUNTRY_CODE", error: `Invalid country code '${code.slice(0, 16)}'.` };
      }
    }
    targetCountries = Array.from(cleanSet).sort();
  }
  const targetCountriesJson = JSON.stringify(targetCountries);

  // Command idempotency support (08_API_AND_FRONTEND_BRIDGE.md)
  const rawIdemKey =
    typeof input.idempotency_key === "string" && input.idempotency_key.trim().length > 0
      ? input.idempotency_key.trim().slice(0, 128)
      : null;
  const reqDigest = await sha256Hex(
    JSON.stringify({
      user_id: user.id,
      app_package: parsed.app_package,
      app_name: appName,
      version_name: vName,
      version_code: vCodeRaw,
      plan_tier: plan.tier,
      target_countries: targetCountries,
    })
  );
  if (rawIdemKey) {
    const receipt = await env.DB.prepare(
      `SELECT request_digest, status_code, response_json FROM idempotency_receipts
       WHERE actor_scope = ? AND operation = 'create_campaign_draft' AND key = ? LIMIT 1`
    )
      .bind(user.id, rawIdemKey)
      .first()
      .catch(() => null);
    if (receipt) {
      if (receipt.request_digest === reqDigest && receipt.response_json) {
        try {
          return { ...JSON.parse(receipt.response_json), idempotent_replay: true };
        } catch (_) {}
      }
      return {
        ok: false,
        status: 409,
        code: "IDEMPOTENCY_CONFLICT",
        error: "Idempotency-Key was already used with a different campaign draft payload.",
      };
    }
  }

  // Upsert owner-scoped application identity (`applications` table in 0003)
  let applicationId = null;
  try {
    const existingApp = await env.DB.prepare(
      "SELECT id, allowed_countries_json FROM applications WHERE user_id = ? AND package_id = ? LIMIT 1"
    )
      .bind(user.id, parsed.app_package)
      .first();
    if (existingApp) {
      applicationId = existingApp.id;
      const nextAppCountries = rawCountries !== undefined ? targetCountriesJson : existingApp.allowed_countries_json;
      await env.DB.prepare(
        "UPDATE applications SET display_name = ?, allowed_countries_json = ?, all_countries_required = 0, updated_at = ? WHERE id = ?"
      )
        .bind(appName, nextAppCountries, ts, applicationId)
        .run();
    } else {
      applicationId = randomId("app_", 10);
      await env.DB.prepare(
        `INSERT INTO applications (id, user_id, package_id, display_name, allowed_countries_json, all_countries_required, state, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, 'active', ?, ?)`
      )
        .bind(applicationId, user.id, parsed.app_package, appName, targetCountriesJson, ts, ts)
        .run();
    }
  } catch (_) {
    applicationId = null;
  }

  const nextActionChoosePlan = {
    code: "choose_plan",
    label: "Choose plan & checkout",
    href: "/app",
    enabled: true,
    reason: null,
  };

  const unpaidExisting = await env.DB.prepare(
    `SELECT c.* FROM campaigns c
     LEFT JOIN campaign_entitlements ce ON ce.campaign_id = c.id AND ce.status = 'active'
     WHERE c.user_id = ? AND c.app_package = ? AND c.payment_status = 'unpaid' AND ce.id IS NULL
     ORDER BY c.created_at DESC LIMIT 1`
  )
    .bind(user.id, parsed.app_package)
    .first();

  if (unpaidExisting) {
    const persistedCountriesJson =
      rawCountries !== undefined ? targetCountriesJson : unpaidExisting.target_countries_json || "[]";
    await env.DB.prepare(
      `UPDATE campaigns
       SET app_name = ?, version_name = ?, version_code = ?, plan_tier = ?, price_usd = ?,
           target_days = ?, buffer_days = ?, onboarding_step = 2,
           play_optin_url = ?, application_id = COALESCE(?, application_id),
           target_countries_json = ?, terms_version = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`
    )
      .bind(
        appName,
        vName,
        vCodeRaw,
        plan.tier,
        plan.price_usd,
        plan.duration_days,
        plan.buffer_days,
        parsed.play_optin_url,
        applicationId,
        persistedCountriesJson,
        plan.terms_version,
        ts,
        unpaidExisting.id,
        user.id
      )
      .run();

    const respObj = {
      ok: true,
      status: 200,
      campaign_id: unpaidExisting.id,
      application_id: applicationId || unpaidExisting.application_id || null,
      onboarding_step: 2,
      payment_status: "unpaid",
      app_package: parsed.app_package,
      app_name: appName,
      version_name: vName,
      version_code: vCodeRaw,
      plan_tier: plan.tier,
      target_countries: targetCountries,
      all_countries_required: false,
      play_optin_url: parsed.play_optin_url,
      next_action: nextActionChoosePlan,
    };
    if (rawIdemKey) {
      await env.DB.prepare(
        `INSERT OR IGNORE INTO idempotency_receipts (id, actor_scope, operation, key, request_digest, status_code, result_ref, response_json, expires_at, created_at)
         VALUES (?, ?, 'create_campaign_draft', ?, ?, 200, ?, ?, datetime('now', '+24 hours'), ?)`
      )
        .bind(randomId("idem_", 10), user.id, rawIdemKey, reqDigest, unpaidExisting.id, JSON.stringify(respObj), ts)
        .run()
        .catch(() => {});
    }
    return respObj;
  }

  const campId = randomId("camp_", 10);
  const defaultGoogleGroup = await resolveDefaultGoogleGroup(env);
  await env.DB.prepare(
    `INSERT INTO campaigns (
       id, user_id, application_id, app_package, app_name, version_name, version_code, source_origin,
       plan_tier, price_usd, payment_status, google_group, play_optin_url,
       preflight_status, onboarding_step, group_confirmed, countries_confirmed,
       status, current_day, target_days, buffer_days, testers_assigned, testers_opted_in,
       avg_ram_mb, avg_jank_pct, crash_count, anr_count, production_answers_md,
       provenance, original_status, target_countries_json, terms_version, setup_state, delivery_state,
       created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unpaid', ?, ?, 'unknown', 2, 0, 0,
               'awaiting_payment', 0, ?, ?, 0, 0, NULL, NULL, NULL, NULL, NULL, 'v12_verified', 'awaiting_payment', ?, ?, 'missing', 'draft', ?, ?)`
  )
    .bind(
      campId,
      user.id,
      applicationId,
      parsed.app_package,
      appName,
      vName,
      vCodeRaw,
      sourceOrigin,
      plan.tier,
      plan.price_usd,
      defaultGoogleGroup,
      parsed.play_optin_url,
      plan.duration_days,
      plan.buffer_days,
      targetCountriesJson,
      plan.terms_version,
      ts,
      ts
    )
    .run();

  await writeAuditSafe(env, {
    userId: user.id,
    actorType: "user",
    eventType: "campaign.draft_created",
    targetId: campId,
    ipAddress: ctx.clientIp,
    requestId: ctx.requestId,
    metadata: { app_package: parsed.app_package, plan_tier: plan.tier, source_origin: sourceOrigin, target_countries: targetCountries },
  });

  const respObj = {
    ok: true,
    status: 201,
    campaign_id: campId,
    application_id: applicationId,
    onboarding_step: 2,
    payment_status: "unpaid",
    app_package: parsed.app_package,
    app_name: appName,
    version_name: vName,
    version_code: vCodeRaw,
    plan_tier: plan.tier,
    target_countries: targetCountries,
    all_countries_required: false,
    play_optin_url: parsed.play_optin_url,
    next_action: nextActionChoosePlan,
  };
  if (rawIdemKey) {
    await env.DB.prepare(
      `INSERT OR IGNORE INTO idempotency_receipts (id, actor_scope, operation, key, request_digest, status_code, result_ref, response_json, expires_at, created_at)
       VALUES (?, ?, 'create_campaign_draft', ?, ?, 201, ?, ?, datetime('now', '+24 hours'), ?)`
    )
      .bind(randomId("idem_", 10), user.id, rawIdemKey, reqDigest, campId, JSON.stringify(respObj), ts)
      .run()
      .catch(() => {});
  }
  return respObj;
}

/**
 * E04 — Honest Google Play preflight reachability check.
 * - Validates package matches campaign & canonical https://play.google.com/apps/testing/<pkg>.
 * - Treats HTTP 404 or network error strictly as public_reachability='not_listed_or_unverified',
 *   readiness_status='unknown' — NEVER claims closed-track readiness from HTTP 404!
 */
export function runPreflightCheck(env, user, input = {}, fetchFn = globalThis.fetch) {
  return _runPreflightCheck(env, user, input, fetchFn);
}

async function _runPreflightCheck(env, user, input = {}, fetchFn = globalThis.fetch) {
  if (!user || !user.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  if (Number(user.email_verified) !== 1) {
    return {
      ok: false,
      status: 403,
      code: "EMAIL_VERIFICATION_REQUIRED",
      error: "Please verify your email address before running preflight checks.",
    };
  }

  const t0 = Date.now();
  const campId = typeof input.campaign_id === "string" ? input.campaign_id.trim() : "";
  let camp = null;

  if (campId) {
    camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1").bind(campId).first();
    if (!camp) {
      return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
    }
    if (camp.user_id !== user.id) {
      return { ok: false, status: 403, code: "FORBIDDEN", error: "You do not own this campaign." };
    }
  }

  const requestedPkg =
    typeof input.app_package === "string" && input.app_package.trim()
      ? input.app_package.trim()
      : camp?.app_package || "";

  if (!isValidAndroidPackage(requestedPkg)) {
    return { ok: false, status: 400, code: "INVALID_PACKAGE", error: "Invalid Android package ID." };
  }

  if (camp && requestedPkg !== camp.app_package) {
    return {
      ok: false,
      status: 400,
      code: "PACKAGE_MISMATCH",
      error: `Requested package '${requestedPkg}' does not match campaign package '${camp.app_package}'.`,
    };
  }

  const optinInput =
    typeof input.play_optin_url === "string" && input.play_optin_url.trim()
      ? input.play_optin_url.trim()
      : canonicalPlayOptInUrl(requestedPkg);

  const optinCheck = validatePlayOptInUrl(optinInput, requestedPkg);
  if (!optinCheck.ok) {
    return { ok: false, status: 400, code: optinCheck.code, error: optinCheck.error };
  }

  const playStoreUrl = canonicalPlayStoreUrl(requestedPkg);
  let publicReachability = "not_listed_or_unverified";
  const readinessStatus = "unknown";
  let detectedTitle = null;
  let httpCode = 0;
  let probeError = null;

  try {
    const resp = await fetchFn(playStoreUrl, withFetchTimeout({
      method: "GET",
      headers: { "User-Agent": "GOOtester-Preflight/12.0" },
    }));
    httpCode = Number(resp?.status || 0);
    if (httpCode === 200) {
      publicReachability = "publicly_listed";
      const html = typeof resp.text === "function" ? await resp.text() : "";
      const titleMatch = html.match(/<title>([^<]{1,200})<\/title>/i);
      if (titleMatch) {
        detectedTitle = titleMatch[1].replace(/\s*-\s*Apps on Google Play.*$/i, "").trim() || null;
      }
    } else if (httpCode === 404) {
      // Strictly never infer closed-track readiness from HTTP 404!
      publicReachability = "not_listed_or_unverified";
    } else {
      publicReachability = "not_listed_or_unverified";
      probeError = `HTTP_${httpCode}`;
    }
  } catch {
    publicReachability = "not_listed_or_unverified";
    httpCode = 0;
    probeError = "NETWORK_ERROR";
  }

  const checkedAt = nowIso();
  if (camp) {
    await env.DB.prepare(
      `UPDATE campaigns
       SET preflight_status = ?, preflight_http_code = ?, preflight_checked_at = ?, play_optin_url = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(readinessStatus, httpCode, checkedAt, optinCheck.canonical_url, checkedAt, camp.id)
      .run();
  }

  return {
    ok: true,
    status: 200,
    app_package: requestedPkg,
    play_optin_url: optinCheck.canonical_url,
    play_store_http_status: httpCode,
    http_status: httpCode,
    public_reachability: publicReachability,
    reachability: publicReachability === "publicly_listed" ? "publicly_listed" : "not_publicly_reachable",
    readiness_status: readinessStatus,
    eligibility: "unknown",
    closed_track_verified: false,
    detected_title: detectedTitle,
    probe_error: probeError,
    notice:
      "Unauthenticated Play Store HTTP checks only measure public listing reachability. HTTP 404 or network errors never confirm closed-track opt-in readiness.",
    checked_at: checkedAt,
    observed_at: checkedAt,
    elapsed_ms: Date.now() - t0,
  };
}

/**
 * E01, E02, E03, E05 — Honest, idempotent V12 campaign launch.
 * - Requires active campaign_entitlements ('dodo_paid' or 'admin_waiver') + confirmed setup.
 * - Creates initial app_releases if needed and queues a single `queued` job in `qa_jobs`
 *   ONLY if an active owner-approved registered device exists (else keeps campaign `awaiting_device_capacity`).
 * - NEVER sets verified, NEVER sets opted_in=1, NEVER inserts daily_checkins, NEVER writes fake RAM/jank.
 */
export async function launchCampaignV12(env, user, input = {}, ctx = {}) {
  if (!user || !user.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  if (Number(user.email_verified) !== 1) {
    return {
      ok: false,
      status: 403,
      code: "EMAIL_VERIFICATION_REQUIRED",
      error: "Email verification required.",
    };
  }

  const campId = typeof input.campaign_id === "string" ? input.campaign_id.trim() : "";
  if (!campId) {
    return { ok: false, status: 400, code: "CAMPAIGN_ID_REQUIRED", error: "campaign_id is required." };
  }

  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1").bind(campId).first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }
  if (camp.user_id !== user.id) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "You do not own this campaign." };
  }

  // E03: Require active campaign_entitlements row ('dodo_paid' or 'admin_waiver')
  const entitlement = await env.DB.prepare(
    `SELECT * FROM campaign_entitlements
     WHERE campaign_id = ? AND status = 'active' AND source_type IN ('dodo_paid', 'admin_waiver')
     LIMIT 1`
  )
    .bind(camp.id)
    .first();

  if (!entitlement) {
    return {
      ok: false,
      status: 402,
      code: "ENTITLEMENT_REQUIRED",
      needs_payment: true,
      error: "Active paid or waived entitlement is required before launching QA.",
    };
  }

  // Require explicit Google Group setup confirmation (accept both legacy group_confirmed & V12-B group_saved_attested).
  // Countries attestation is optional when omitted or submitted via countries_saved_attested or target_countries;
  // explicit countries_confirmed === false still returns 400.
  const targetCountriesNorm = normalizeLaunchTargetCountries(input.target_countries);
  if (!targetCountriesNorm.ok) {
    return {
      ok: false,
      status: targetCountriesNorm.status || 422,
      code: targetCountriesNorm.code,
      error: targetCountriesNorm.error,
    };
  }
  const targetCountries = targetCountriesNorm.countries;
  const targetCountriesJson = targetCountriesNorm.provided ? JSON.stringify(targetCountries) : null;

  const groupConfirmed = input.group_confirmed === true || input.group_saved_attested === true;
  const countriesConfirmed =
    input.countries_confirmed === true ||
    input.countries_saved_attested === true ||
    targetCountriesNorm.provided;
  if (!groupConfirmed || input.countries_confirmed === false) {
    return {
      ok: false,
      status: 400,
      code: "SETUP_INCOMPLETE",
      error: "Confirm Google Group access in Play Console before launching.",
    };
  }

  const playChangesSentForReview =
    typeof input.play_changes_sent_for_review === "boolean" ? input.play_changes_sent_for_review : null;

  const optinUrlInput =
    typeof input.play_optin_url === "string" && input.play_optin_url.trim()
      ? input.play_optin_url.trim()
      : camp.play_optin_url || canonicalPlayOptInUrl(camp.app_package);
  const optinCheck = validatePlayOptInUrl(optinUrlInput, camp.app_package);
  if (!optinCheck.ok) {
    return { ok: false, status: 400, code: optinCheck.code, error: optinCheck.error };
  }

  // Optional inline tester_brief upsert on launch (validated before mutating campaign state!)
  let savedTesterBrief = null;
  if (input.tester_brief !== undefined && input.tester_brief !== null) {
    if (typeof input.tester_brief !== "object" || Array.isArray(input.tester_brief)) {
      return {
        ok: false,
        status: 422,
        code: "INVALID_TESTER_BRIEF",
        error: "tester_brief must be a JSON object.",
      };
    }
    const briefRes = await upsertCampaignTesterBrief(env, user, camp.id, input.tester_brief, {
      clientIp: ctx.clientIp,
      requestId: ctx.requestId,
    });
    if (!briefRes.ok) {
      return briefRes;
    }
    savedTesterBrief = briefRes.tester_brief || briefRes.brief || null;
  }

  const ts = nowIso();
  const vCode = isValidVersionCode(Number(camp.version_code)) ? Number(camp.version_code) : 1;
  const vName = isValidVersionName(camp.version_name) ? camp.version_name.trim() : "1.0.0";

  // Idempotently ensure initial immutable app_releases record exists
  const releaseIdCandidate = randomId("rel_", 10);
  const releaseIdemKey = `launch_rel:${camp.id}:${vCode}:${vName}`;
  const releasePayloadHash = await sha256Hex(
    JSON.stringify({
      campaign_id: camp.id,
      app_package: camp.app_package,
      version_code: vCode,
      version_name: vName,
    })
  );

  await env.DB.prepare(
    `INSERT INTO app_releases (
       id, campaign_id, app_package, version_name, version_code,
       source_origin, idempotency_key, payload_sha256, created_by, created_at
     ) VALUES (?, ?, ?, ?, ?, 'campaign_launch', ?, ?, ?, ?)
     ON CONFLICT(campaign_id, version_code, version_name) DO NOTHING`
  )
    .bind(
      releaseIdCandidate,
      camp.id,
      camp.app_package,
      vName,
      vCode,
      releaseIdemKey,
      releasePayloadHash,
      user.id,
      ts
    )
    .run();

  let release = await env.DB.prepare(
    `SELECT * FROM app_releases
     WHERE campaign_id = ? AND version_code = ? AND version_name = ?
     LIMIT 1`
  )
    .bind(camp.id, vCode, vName)
    .first();

  // BP-03: If the matched release lacks an uploaded R2 APK, prefer the latest release for this campaign that HAS one
  if (release && !release.apk_r2_key) {
    const releaseWithApk = await env.DB.prepare(
      `SELECT * FROM app_releases
       WHERE campaign_id = ? AND apk_r2_key IS NOT NULL AND TRIM(apk_r2_key) != ''
       ORDER BY created_at DESC, version_code DESC
       LIMIT 1`
    )
      .bind(camp.id)
      .first()
      .catch(() => null);
    if (releaseWithApk) release = releaseWithApk;
  }

  if (String(env?.CAMPAIGN_LAUNCH_ENABLED || "").trim().toLowerCase() === "false") {
    return {
      ok: false,
      status: 503,
      code: "LAUNCH_PAUSED",
      error: "Campaign launch is temporarily paused by operations; your paid entitlement remains intact.",
    };
  }

  // E05: Check actual observed registered active + approved hardware capacity (ZERO hardcoded serials!)
  const hardwareEnabled = String(env?.HARDWARE_DISPATCH_ENABLED || "").trim().toLowerCase() !== "false";
  const devCap = await env.DB.prepare(
    `SELECT COUNT(*) AS active_approved_count
     FROM registered_devices
     WHERE status = 'active' AND owner_approved = 1`
  ).first();
  const activeApprovedDevices = hardwareEnabled ? Number(devCap?.active_approved_count || 0) : 0;

  let job = null;
  let createdJob = false;
  let nextCampaignStatus = "awaiting_device_capacity";

  if (activeApprovedDevices > 0) {
    nextCampaignStatus = "queued";
    const jobIdCandidate = randomId("job_", 10);
    const launchJobIdemKey = `launch:${camp.id}:${release.id}`;

    // Wave 2 + V18 (BP-04): Inspect campaign `qa_account_pool` & `campaign_qa_config` to resolve the real
    // login recipe (`ui_credential_form` / `deeplink_token_auth` / `intent_qa_fixture`) instead of hardcoding!
    // Only fall back to `anonymous_guest_flow` when 0 pool accounts exist (NEVER counts as human testers!).
    let activePoolCount = 0;
    let poolPrimaryRecipe = null;
    try {
      const poolStats = await env.DB.prepare(
        `SELECT login_recipe_mode, COUNT(*) AS cnt
         FROM qa_account_pool
         WHERE campaign_id = ? AND status IN ('available', 'leased', 'cooldown')
         GROUP BY login_recipe_mode
         ORDER BY cnt DESC`
      )
        .bind(camp.id)
        .all();
      const rows = poolStats?.results || [];
      activePoolCount = rows.reduce((sum, r) => sum + Number(r.cnt || 0), 0);
      poolPrimaryRecipe = rows[0]?.login_recipe_mode || null;
    } catch {
      activePoolCount = 0;
    }
    let qaConfig = null;
    try {
      qaConfig = await env.DB.prepare("SELECT * FROM campaign_qa_config WHERE campaign_id = ? LIMIT 1")
        .bind(camp.id)
        .first();
    } catch {
      qaConfig = null;
    }
    const configuredRecipe =
      qaConfig?.login_recipe_mode && qaConfig.login_recipe_mode !== "auto" && qaConfig.login_recipe_mode !== "android_multi_user"
        ? qaConfig.login_recipe_mode
        : null;
    const allowAnonSmoke = activePoolCount === 0 && configuredRecipe !== "intent_qa_fixture" ? 1 : 0;
    const launchLoginRecipe =
      allowAnonSmoke === 1
        ? "anonymous_guest_flow"
        : configuredRecipe || poolPrimaryRecipe || "ui_credential_form";

    let insertRes;
    try {
      insertRes = await env.DB.prepare(
        `INSERT INTO qa_jobs (
           id, campaign_id, release_id, app_package, operation_type, idempotency_key,
           status, assigned_device_id, attempt_no, max_attempts,
           requested_identities_json, allow_anonymous_smoke, login_recipe_mode,
           apk_r2_key, apk_sha256,
           created_at, updated_at
         ) VALUES (?, ?, ?, ?, 'launch_smoke_tour', ?, 'queued', NULL, 0, 3, NULL, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(idempotency_key) DO NOTHING`
      )
        .bind(
          jobIdCandidate,
          camp.id,
          release.id,
          camp.app_package,
          launchJobIdemKey,
          allowAnonSmoke,
          launchLoginRecipe,
          release.apk_r2_key || null,
          release.apk_sha256 || null,
          ts,
          ts
        )
        .run();
    } catch {
      try {
        insertRes = await env.DB.prepare(
          `INSERT INTO qa_jobs (
             id, campaign_id, release_id, app_package, operation_type, idempotency_key,
             status, assigned_device_id, attempt_no, max_attempts,
             requested_identities_json, allow_anonymous_smoke,
             created_at, updated_at
           ) VALUES (?, ?, ?, ?, 'launch_smoke_tour', ?, 'queued', NULL, 0, 3, NULL, ?, ?, ?)
           ON CONFLICT(idempotency_key) DO NOTHING`
        )
          .bind(jobIdCandidate, camp.id, release.id, camp.app_package, launchJobIdemKey, allowAnonSmoke, ts, ts)
          .run();
      } catch {
        insertRes = await env.DB.prepare(
          `INSERT INTO qa_jobs (
             id, campaign_id, release_id, app_package, operation_type, idempotency_key,
             status, assigned_device_id, attempt_no, max_attempts, created_at, updated_at
           ) VALUES (?, ?, ?, ?, 'launch_smoke_tour', ?, 'queued', NULL, 0, 3, ?, ?)
           ON CONFLICT(idempotency_key) DO NOTHING`
        )
          .bind(jobIdCandidate, camp.id, release.id, camp.app_package, launchJobIdemKey, ts, ts)
          .run();
      }
    }

    createdJob = Number(insertRes?.meta?.changes ?? insertRes?.changes ?? 0) === 1;
    job = await env.DB.prepare("SELECT * FROM qa_jobs WHERE idempotency_key = ? LIMIT 1")
      .bind(launchJobIdemKey)
      .first();
  }

  // Check if human capacity shortfall blocked this campaign (`blocked_capacity` preserved)
  const capRes = await env.DB.prepare(
    "SELECT status FROM capacity_reservations WHERE campaign_id = ? ORDER BY created_at DESC LIMIT 1"
  )
    .bind(camp.id)
    .first()
    .catch(() => null);
  const nextDeliveryState =
    capRes?.status === "blocked_shortfall" || camp.delivery_state === "blocked_capacity"
      ? "blocked_capacity"
      : ["ongoing", "service_window_ended", "completed"].includes(camp.delivery_state)
        ? camp.delivery_state
        : "recruiting";

  const defaultGoogleGroup = await resolveDefaultGoogleGroup(env);
  const resolvedGoogleGroup =
    typeof camp.google_group === "string" && camp.google_group.trim()
      ? camp.google_group.trim()
      : defaultGoogleGroup;

  const optInUrlChanged =
    Boolean(camp.play_optin_url) &&
    String(camp.play_optin_url).trim() !== String(optinCheck.canonical_url).trim();

  // Update campaign setup & status ONLY — NEVER touch current_day, testers_opted_in, daily_checkins, avg_ram_mb, avg_jank_pct, or preflight_status='verified'!
  await env.DB.prepare(
    `UPDATE campaigns
     SET onboarding_step = 4,
         group_confirmed = 1,
         countries_confirmed = ?,
         target_countries_json = COALESCE(?, target_countries_json),
         google_group = ?,
         play_optin_url = ?,
         setup_state = CASE
           WHEN ? = 1 THEN 'attested'
           WHEN setup_state = 'ready_for_recruitment' THEN 'ready_for_recruitment'
           ELSE 'attested'
         END,
         setup_attested_at = COALESCE(setup_attested_at, ?),
         setup_attested_by = COALESCE(setup_attested_by, ?),
         delivery_state = ?,
         revision = revision + 1,
         status = CASE
           WHEN status IN ('active', 'queued') AND ? = 'queued' THEN status
           ELSE ?
         END,
         updated_at = ?
     WHERE id = ?`
  )
    .bind(
      countriesConfirmed ? 1 : 0,
      targetCountriesJson,
      resolvedGoogleGroup,
      optinCheck.canonical_url,
      optInUrlChanged ? 1 : 0,
      ts,
      user.id,
      nextDeliveryState,
      nextCampaignStatus,
      nextCampaignStatus,
      ts,
      camp.id
    )
    .run();

  // Sync V12-B campaign_setup_reviews so Admin Setup Queue always reflects manual & API setup submissions
  try {
    await env.DB.prepare(
      `INSERT INTO campaign_setup_reviews (
         id, campaign_id, group_saved_attested, countries_saved_attested, admin_review_state, updated_at
       ) VALUES (?, ?, 1, ?, 'pending', ?)
       ON CONFLICT(campaign_id) DO UPDATE SET
         group_saved_attested = 1,
         countries_saved_attested = excluded.countries_saved_attested,
         admin_review_state = CASE
           WHEN ? = 1 THEN 'pending'
           WHEN campaign_setup_reviews.admin_review_state = 'accepted' THEN 'accepted'
           ELSE 'pending'
         END,
         updated_at = excluded.updated_at`
    )
      .bind(randomId("srw_", 10), camp.id, countriesConfirmed ? 1 : 0, ts, optInUrlChanged ? 1 : 0)
      .run();
  } catch {
    // graceful fallback on minimal pre-0004 fixtures
  }

  // BP-02: Auto-open active service_windows immediately upon valid setup launch so the Day 1..N
  // contract clock, daily patrols, milestones & auto-stop run autonomously without waiting on manual Admin review.
  // Respect explicit prior operator deferral (`setup_state === 'ready_for_recruitment'` from `review_setup` with `auto_orchestrate: false`).
  let autoServiceWindow = null;
  const autoStartEnabled = String(env?.AUTO_START_SERVICE_WINDOW || "true").trim().toLowerCase() !== "false";
  const operatorManuallyDeferred = camp.setup_state === "ready_for_recruitment";
  if (autoStartEnabled && !optInUrlChanged && !operatorManuallyDeferred && nextDeliveryState !== "blocked_capacity") {
    try {
      const existingWin = await env.DB.prepare(
        "SELECT * FROM service_windows WHERE campaign_id = ? ORDER BY attempt_no DESC LIMIT 1"
      )
        .bind(camp.id)
        .first()
        .catch(() => null);

      const tierKey = ["basic", "standard", "premium"].includes(String(camp.plan_tier || "").toLowerCase())
        ? String(camp.plan_tier).toLowerCase()
        : "standard";
      const tierDefaults =
        tierKey === "basic"
          ? { testers: 12, days: 14, buffer: 0 }
          : tierKey === "premium"
            ? { testers: 25, days: 21, buffer: 3 }
            : { testers: 15, days: 14, buffer: 2 };
      const resolvedDays = Math.max(1, Number(entitlement?.duration_days || camp.target_days || tierDefaults.days));
      const resolvedBuffer = Math.max(0, Number(entitlement?.buffer_days ?? tierDefaults.buffer));
      const resolvedTesters = Math.min(25, Math.max(1, Number(entitlement?.testers_target || tierDefaults.testers)));
      const termsVer = String(entitlement?.terms_version || "v12-2026-11-25");

      if (!existingWin) {
        const startMs = Date.parse(ts) || Date.now();
        const serviceEndAt = new Date(startMs + resolvedDays * 24 * 60 * 60 * 1000).toISOString();
        const bufferEndAt = new Date(startMs + (resolvedDays + resolvedBuffer) * 24 * 60 * 60 * 1000).toISOString();
        const newWinId = randomId("swin_", 10);
        await env.DB.prepare(
          `INSERT INTO service_windows (
             id, campaign_id, attempt_no, plan_tier, service_days, buffer_days, terms_version,
             status, setup_ready_at, recruitment_started_at, started_at, service_end_at, buffer_end_at,
             started_by, created_at, updated_at
           ) VALUES (?, ?, 1, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            newWinId,
            camp.id,
            tierKey,
            resolvedDays,
            resolvedBuffer,
            termsVer,
            ts,
            ts,
            ts,
            serviceEndAt,
            bufferEndAt,
            user.id,
            ts,
            ts
          )
          .run();
        autoServiceWindow = {
          id: newWinId,
          attempt_no: 1,
          status: "active",
          started_at: ts,
          service_end_at: serviceEndAt,
          buffer_end_at: bufferEndAt,
          service_days: resolvedDays,
          buffer_days: resolvedBuffer,
        };
      } else {
        autoServiceWindow = existingWin;
      }

      // Advance bound service_entitlement to in_service and ensure default autonomous QA config exists
      await env.DB.prepare(
        `UPDATE service_entitlements
         SET state = 'in_service', updated_at = datetime('now')
         WHERE id IN (SELECT entitlement_id FROM entitlement_bindings WHERE campaign_id = ?)
           AND state IN ('available', 'bound')`
      )
        .bind(camp.id)
        .run()
        .catch(() => {});

      await env.DB.prepare(
        `INSERT INTO campaign_qa_config (
           campaign_id, login_recipe_mode, target_accounts_per_day, created_at, updated_at
         ) VALUES (?, 'auto', ?, ?, ?)
         ON CONFLICT(campaign_id) DO NOTHING`
      )
        .bind(camp.id, resolvedTesters, ts, ts)
        .run()
        .catch(() => {});
    } catch {
      // Non-fatal on minimal pre-0003/pre-0014 test fixtures
    }
  }

  await writeAuditSafe(env, {
    userId: user.id,
    actorType: "user",
    eventType: "campaign.launched_v12",
    targetId: camp.id,
    ipAddress: ctx.clientIp,
    requestId: ctx.requestId,
    metadata: {
      release_id: release.id,
      job_id: job?.id || null,
      created_job: createdJob,
      active_approved_devices: activeApprovedDevices,
      campaign_status: nextCampaignStatus,
      delivery_state: nextDeliveryState,
      target_countries: targetCountries,
      countries_confirmed: countriesConfirmed,
      play_changes_sent_for_review: playChangesSentForReview,
      tester_brief_saved: Boolean(savedTesterBrief),
      allow_anonymous_smoke: job ? Number(job.allow_anonymous_smoke || 0) === 1 : null,
      auto_service_window_id: autoServiceWindow?.id || null,
      apk_r2_attached: Boolean(release?.apk_r2_key),
    },
  });

  return {
    ok: true,
    status: 200,
    service_window: autoServiceWindow,
    campaign_id: camp.id,
    onboarding_step: 4,
    campaign_status: nextCampaignStatus,
    delivery_state: nextDeliveryState,
    setup_state: camp.setup_state === "ready_for_recruitment" ? "ready_for_recruitment" : "attested",
    countries_confirmed: countriesConfirmed ? 1 : 0,
    target_countries: targetCountries,
    play_changes_sent_for_review: playChangesSentForReview,
    ...(playChangesSentForReview === false
      ? {
          play_review_notice:
            "Open Google Play Console -> Publishing overview -> click 'Send changes for review' so Google activates your Closed Testing track."
        }
      : {}),
    ...(savedTesterBrief ? { tester_brief: savedTesterBrief } : {}),
    release_id: release.id,
    job_id: job?.id || null,
    job_status: job?.status || null,
    job_queued: Boolean(job),
    allow_anonymous_smoke: job ? Number(job.allow_anonymous_smoke || 0) === 1 : false,
    already_launched: activeApprovedDevices > 0 ? !createdJob : false,
    active_approved_devices: activeApprovedDevices,
    verified_runs: 0,
    service_window_started: false,
  };
}

/**
 * S02, B04, E10, Q08 — Immutable CI release creation/sync.
 * - Strictly requires `ci:release` scope and campaign/tenant ownership (no admin cross-tenant bypass!).
 * - Validates version_code (1..2100000000) and bounded version_name.
 * - Idempotency key: same key + same payload -> original release; same key + different payload -> 409 IDEMPOTENCY_CONFLICT.
 * - Rejects downgrade version_code unless `allow_downgrade_test === true`.
 * - Preserves all prior release `qa_runs` intact.
 * - Queues a `qa_jobs` row ONLY when active entitlement + approved device capacity exist.
 */
export async function createOrSyncCiRelease(env, apiKeyCtx, input = {}, ctx = {}) {
  if (!apiKeyCtx || !apiKeyCtx.user_id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Valid Developer API Key required." };
  }

  let scopes = [];
  if (Array.isArray(apiKeyCtx.scopes)) {
    scopes = apiKeyCtx.scopes;
  } else if (typeof apiKeyCtx.scopes_json === "string") {
    try {
      const parsedScopes = JSON.parse(apiKeyCtx.scopes_json);
      if (Array.isArray(parsedScopes)) scopes = parsedScopes;
    } catch {
      scopes = [];
    }
  }

  if (!scopes.includes("ci:release")) {
    return {
      ok: false,
      status: 403,
      code: "INSUFFICIENT_SCOPE",
      error: "API key does not include required scope 'ci:release'.",
    };
  }

  if (apiKeyCtx.revoked_at) {
    return { ok: false, status: 401, code: "API_KEY_REVOKED", error: "API key has been revoked." };
  }
  if (apiKeyCtx.expires_at && Date.parse(apiKeyCtx.expires_at) <= Date.now()) {
    return { ok: false, status: 401, code: "API_KEY_EXPIRED", error: "API key has expired." };
  }

  const parsed = parseProjectConfigOrPackage(
    input.config_raw || input.app_package || input.play_url || "",
    input.app_name || ""
  );
  if (!parsed.is_valid) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_PACKAGE",
      error: "Valid Android package ID is required.",
    };
  }

  // Strict version_code and version_name validation (do not coerce invalid inputs silently)
  const vCodeRaw = input.version_code;
  const vNameRaw = input.version_name;
  const vCode = vCodeRaw !== undefined ? vCodeRaw : parsed.version_code;
  const vName = typeof vNameRaw === "string" ? vNameRaw.trim() : parsed.version_name;

  if (!isValidVersionCode(vCode)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_VERSION_CODE",
      error: `version_code must be a positive integer <= ${MAX_VERSION_CODE}.`,
    };
  }
  if (!isValidVersionName(vName)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_VERSION_NAME",
      error: `version_name must be a non-empty string up to ${MAX_VERSION_NAME_LEN} chars without control characters.`,
    };
  }

  const allowDowngradeTest = input.allow_downgrade_test === true;
  const rawIdemKey =
    typeof input.idempotency_key === "string" && input.idempotency_key.trim()
      ? input.idempotency_key.trim()
      : null;
  if (rawIdemKey && rawIdemKey.length > 128) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_IDEMPOTENCY_KEY",
      error: "idempotency_key must be 128 characters or fewer.",
    };
  }

  // Strictly enforce tenant ownership (even if key owner is admin — B04 / S02!)
  const requestedCampaignId = typeof input.campaign_id === "string" ? input.campaign_id.trim() : "";
  if (apiKeyCtx.campaign_id && requestedCampaignId && apiKeyCtx.campaign_id !== requestedCampaignId) {
    return {
      ok: false,
      status: 403,
      code: "CAMPAIGN_SCOPE_MISMATCH",
      error: "API key is scoped to a different campaign.",
    };
  }

  const targetCampaignId = requestedCampaignId || apiKeyCtx.campaign_id || "";
  let camp = null;
  if (targetCampaignId) {
    camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? AND user_id = ? LIMIT 1")
      .bind(targetCampaignId, apiKeyCtx.user_id)
      .first();
    if (!camp) {
      return {
        ok: false,
        status: 404,
        code: "CAMPAIGN_NOT_FOUND",
        error: "Campaign not found for this API key owner.",
      };
    }
    if (camp.app_package !== parsed.app_package) {
      return {
        ok: false,
        status: 400,
        code: "PACKAGE_MISMATCH",
        error: `Package '${parsed.app_package}' does not match campaign package '${camp.app_package}'.`,
      };
    }
  } else {
    camp = await env.DB.prepare(
      "SELECT * FROM campaigns WHERE app_package = ? AND user_id = ? ORDER BY created_at DESC LIMIT 1"
    )
      .bind(parsed.app_package, apiKeyCtx.user_id)
      .first();
  }

  const ts = nowIso();
  let createdCampaign = false;
  if (!camp) {
    const tierKey = Object.prototype.hasOwnProperty.call(PLAN_CATALOG_V12, input.plan_tier)
      ? input.plan_tier
      : "standard";
    const plan = PLAN_CATALOG_V12[tierKey];
    const campId = randomId("camp_", 10);
    const defaultGoogleGroup = await resolveDefaultGoogleGroup(env);
    const appName = String(input.app_name || parsed.app_name || "Android App").trim().slice(0, MAX_APP_NAME_LEN);
    await env.DB.prepare(
      `INSERT INTO campaigns (
         id, user_id, app_package, app_name, version_name, version_code, source_origin,
         plan_tier, price_usd, payment_status, google_group, play_optin_url,
         preflight_status, onboarding_step, group_confirmed, countries_confirmed,
         status, current_day, target_days, buffer_days, testers_assigned, testers_opted_in,
         avg_ram_mb, avg_jank_pct, crash_count, anr_count, production_answers_md,
         provenance, original_status, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, 'ci_api', ?, ?, 'unpaid', ?, ?, 'unknown', 2, 0, 0,
                 'awaiting_payment', 0, ?, ?, 0, 0, NULL, NULL, NULL, NULL, NULL, 'v12_verified', 'awaiting_payment', ?, ?)`
    )
      .bind(
        campId,
        apiKeyCtx.user_id,
        parsed.app_package,
        appName,
        vName,
        vCode,
        plan.tier,
        plan.price_usd,
        defaultGoogleGroup,
        parsed.play_optin_url,
        plan.duration_days,
        plan.buffer_days,
        ts,
        ts
      )
      .run();
    camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1").bind(campId).first();
    createdCampaign = true;
  }

  const payloadSha256 = await sha256Hex(
    JSON.stringify({
      campaign_id: camp.id,
      app_package: camp.app_package,
      version_code: vCode,
      version_name: vName,
      allow_downgrade_test: allowDowngradeTest,
    })
  );

  // Idempotency key semantics
  if (rawIdemKey) {
    const existingByKey = await env.DB.prepare(
      `SELECT * FROM app_releases WHERE campaign_id = ? AND idempotency_key = ? LIMIT 1`
    )
      .bind(camp.id, rawIdemKey)
      .first();

    if (existingByKey) {
      if (existingByKey.payload_sha256 === payloadSha256) {
        const existingJob = await env.DB.prepare(
          `SELECT id, status FROM qa_jobs WHERE campaign_id = ? AND release_id = ? ORDER BY created_at DESC LIMIT 1`
        )
          .bind(camp.id, existingByKey.id)
          .first();

        return {
          ok: true,
          status: 200,
          idempotent_replay: true,
          campaign_id: camp.id,
          release: existingByKey,
          job_id: existingJob?.id || null,
          job_queued: Boolean(existingJob),
        };
      }
      return {
        ok: false,
        status: 409,
        code: "IDEMPOTENCY_CONFLICT",
        error: "Idempotency-Key was already used with a different release payload.",
      };
    }
  }

  // Enforce unique release identity & monotonic version_code unless allow_downgrade_test === true
  const exactExisting = await env.DB.prepare(
    `SELECT * FROM app_releases WHERE campaign_id = ? AND version_code = ? AND version_name = ? LIMIT 1`
  )
    .bind(camp.id, vCode, vName)
    .first();

  if (exactExisting) {
    return {
      ok: false,
      status: 409,
      code: "RELEASE_ALREADY_EXISTS",
      error: `Release ${vName} (${vCode}) already exists for this campaign.`,
    };
  }

  const sameCodeExisting = await env.DB.prepare(
    `SELECT id, version_name FROM app_releases WHERE campaign_id = ? AND version_code = ? LIMIT 1`
  )
    .bind(camp.id, vCode)
    .first();

  if (sameCodeExisting) {
    return {
      ok: false,
      status: 409,
      code: "RELEASE_VERSION_CODE_CONFLICT",
      error: `version_code ${vCode} is already registered under version_name '${sameCodeExisting.version_name}'.`,
    };
  }

  const maxRow = await env.DB.prepare(
    `SELECT MAX(version_code) AS max_vc FROM app_releases WHERE campaign_id = ?`
  )
    .bind(camp.id)
    .first();

  if (maxRow && maxRow.max_vc !== null && vCode < Number(maxRow.max_vc) && !allowDowngradeTest) {
    return {
      ok: false,
      status: 409,
      code: "VERSION_DOWNGRADE_REJECTED",
      error: `version_code ${vCode} is lower than latest release (${maxRow.max_vc}). Pass allow_downgrade_test=true only for authorized downgrade tests.`,
    };
  }

  const releaseId = randomId("rel_", 10);
  const sourceOrigin = allowDowngradeTest ? "ci_downgrade_test" : "ci_api";
  try {
    await env.DB.prepare(
      `INSERT INTO app_releases (
         id, campaign_id, app_package, version_name, version_code,
         source_origin, idempotency_key, payload_sha256, created_by, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        releaseId,
        camp.id,
        camp.app_package,
        vName,
        vCode,
        sourceOrigin,
        rawIdemKey,
        payloadSha256,
        apiKeyCtx.user_id,
        ts
      )
      .run();
  } catch (err) {
    // Handle concurrent race on identical idempotency key or unique release
    if (rawIdemKey) {
      const raced = await env.DB.prepare(
        `SELECT * FROM app_releases WHERE campaign_id = ? AND idempotency_key = ? LIMIT 1`
      )
        .bind(camp.id, rawIdemKey)
        .first();
      if (raced && raced.payload_sha256 === payloadSha256) {
        return {
          ok: true,
          status: 200,
          idempotent_replay: true,
          campaign_id: camp.id,
          release: raced,
          job_queued: false,
        };
      }
      if (raced) {
        return {
          ok: false,
          status: 409,
          code: "IDEMPOTENCY_CONFLICT",
          error: "Idempotency-Key was already used with a different release payload.",
        };
      }
    }
    return {
      ok: false,
      status: 409,
      code: "RELEASE_CONFLICT",
      error: "Concurrent release conflict detected.",
    };
  }

  const release = await env.DB.prepare("SELECT * FROM app_releases WHERE id = ? LIMIT 1")
    .bind(releaseId)
    .first();

  // Update campaign's latest version pointer ONLY (never rewrite prior qa_runs or synthesize answers!)
  if (!allowDowngradeTest) {
    await env.DB.prepare(
      `UPDATE campaigns SET version_name = ?, version_code = ?, updated_at = ? WHERE id = ?`
    )
      .bind(vName, vCode, ts, camp.id)
      .run();
  }

  // Queue a qa_jobs entry ONLY if campaign has active entitlement + confirmed setup + device capacity + bounded concurrency
  const entitlement = await env.DB.prepare(
    `SELECT id FROM campaign_entitlements
     WHERE campaign_id = ? AND status = 'active' AND source_type IN ('dodo_paid', 'admin_waiver')
     LIMIT 1`
  )
    .bind(camp.id)
    .first();

  let job = null;
  let jobQueued = false;
  let queueSkipReason = null;

  if (!entitlement) {
    queueSkipReason = "entitlement_required";
  } else if (Number(camp.group_confirmed) !== 1) {
    queueSkipReason = "setup_incomplete";
  } else {
    const devCap = await env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM registered_devices WHERE status = 'active' AND owner_approved = 1`
    ).first();
    const activeJobsRow = await env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM qa_jobs WHERE campaign_id = ? AND status IN ('queued', 'leased', 'running', 'evidence_validation')`
    )
      .bind(camp.id)
      .first();

    if (Number(devCap?.cnt || 0) <= 0) {
      queueSkipReason = "awaiting_device_capacity";
    } else if (Number(activeJobsRow?.cnt || 0) >= MAX_CONCURRENT_CAMPAIGN_JOBS) {
      queueSkipReason = "campaign_queue_capacity_limit";
    } else {
      const jobIdCandidate = randomId("job_", 10);
      const jobIdemKey = `ci_release:${camp.id}:${release.id}`;
      await env.DB.prepare(
        `INSERT INTO qa_jobs (
           id, campaign_id, release_id, app_package, operation_type, idempotency_key,
           status, assigned_device_id, attempt_no, max_attempts, created_at, updated_at
         ) VALUES (?, ?, ?, ?, 'version_update_patrol', ?, 'queued', NULL, 0, 3, ?, ?)
         ON CONFLICT(idempotency_key) DO NOTHING`
      )
        .bind(jobIdCandidate, camp.id, release.id, camp.app_package, jobIdemKey, ts, ts)
        .run();
      job = await env.DB.prepare("SELECT * FROM qa_jobs WHERE idempotency_key = ? LIMIT 1")
        .bind(jobIdemKey)
        .first();
      jobQueued = Boolean(job);
    }
  }

  await writeAuditSafe(env, {
    userId: apiKeyCtx.user_id,
    actorType: "ci_api",
    eventType: "ci.release_created",
    targetId: release.id,
    ipAddress: ctx.clientIp,
    requestId: ctx.requestId,
    metadata: {
      campaign_id: camp.id,
      version_code: vCode,
      version_name: vName,
      allow_downgrade_test: allowDowngradeTest,
      job_queued: jobQueued,
      queue_skip_reason: queueSkipReason,
    },
  });

  return {
    ok: true,
    status: createdCampaign ? 201 : 200,
    mode: createdCampaign ? "created_campaign_and_release" : "created_release",
    idempotent_replay: false,
    campaign_id: camp.id,
    release,
    job_id: job?.id || null,
    job_queued: jobQueued,
    queue_skip_reason: queueSkipReason,
  };
}

/**
 * Normalizes and validates one telemetry metric + status pair.
 * Unmeasured statuses MUST keep value === null (NEVER 0 or synthetic default!).
 */
function normalizeMetric(rawVal, rawStatus, { integerOnly = false } = {}) {
  const status = typeof rawStatus === "string" ? rawStatus.trim() : "not_measured";
  if (!ALLOWED_METRIC_STATUSES.has(status)) {
    return { valid: false, reason: `INVALID_METRIC_STATUS:${status}`, value: null, status: "not_measured" };
  }
  if (status !== "measured") {
    if (rawVal !== null && rawVal !== undefined) {
      return {
        valid: false,
        reason: "NON_NULL_VALUE_FOR_UNMEASURED_METRIC",
        value: null,
        status,
      };
    }
    return { valid: true, value: null, status };
  }
  if (typeof rawVal !== "number" || !Number.isFinite(rawVal) || rawVal < 0) {
    return { valid: false, reason: "INVALID_MEASURED_METRIC_VALUE", value: null, status: "not_measured" };
  }
  if (integerOnly && !Number.isInteger(rawVal)) {
    return { valid: false, reason: "NON_INTEGER_COUNT_METRIC", value: null, status: "not_measured" };
  }
  return { valid: true, value: rawVal, status: "measured" };
}

/**
 * Pure validation helper used by both `validateAndRecordRunEvidence` and `hardware_queue.js` complete flow.
 * Separates execution `outcome` from `evidence_status`.
 */
export function evaluateRunEvidence(job, release, device, payload) {
  const outcome = typeof payload.outcome === "string" ? payload.outcome.trim() : "";
  if (!ALLOWED_RUN_OUTCOMES.has(outcome)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_OUTCOME",
      error: "outcome must be one of 'passed', 'failed', or 'inconclusive'.",
    };
  }

  const metricsObj = payload.metrics && typeof payload.metrics === "object" ? payload.metrics : payload;
  const ram = normalizeMetric(metricsObj.ram_pss_mb, metricsObj.ram_status, { integerOnly: false });
  const jank = normalizeMetric(metricsObj.jank_pct, metricsObj.jank_status, { integerOnly: false });
  const crash = normalizeMetric(metricsObj.crash_count, metricsObj.crash_status, { integerOnly: true });
  const anr = normalizeMetric(metricsObj.anr_count, metricsObj.anr_status, { integerOnly: true });

  const steps = Array.isArray(payload.steps) ? payload.steps : [];
  const manifestSha = typeof payload.manifest_sha256 === "string" ? payload.manifest_sha256.trim().toLowerCase() : "";
  const observedPkg =
    typeof payload.observed_package === "string" && payload.observed_package.trim()
      ? payload.observed_package.trim()
      : null;
  const observedVerCode =
    payload.observed_version_code !== null && payload.observed_version_code !== undefined
      ? Number(payload.observed_version_code)
      : null;
  const observedVerName =
    typeof payload.observed_version_name === "string" && payload.observed_version_name.trim()
      ? payload.observed_version_name.trim().slice(0, MAX_VERSION_NAME_LEN)
      : null;
  const reasonCode = typeof payload.reason_code === "string" ? payload.reason_code.trim().slice(0, 80) : "";

  let evidenceStatus = "verified";
  let rejectionReason = null;

  if (!device || device.status !== "active" || Number(device.owner_approved) !== 1) {
    evidenceStatus = "rejected";
    rejectionReason = "UNTRUSTED_OR_INACTIVE_DEVICE";
  } else if (!SHA256_HEX_RE.test(manifestSha)) {
    evidenceStatus = "rejected";
    rejectionReason = "INVALID_MANIFEST_SHA256";
  } else if (!ram.valid || !jank.valid || !crash.valid || !anr.valid) {
    evidenceStatus = "rejected";
    rejectionReason = ram.reason || jank.reason || crash.reason || anr.reason || "INVALID_METRIC_PAYLOAD";
  } else if (outcome === "passed") {
    if (observedPkg !== job.app_package) {
      evidenceStatus = "rejected";
      rejectionReason = "OBSERVED_PACKAGE_MISMATCH";
    } else if (
      release &&
      release.version_code !== null &&
      release.version_code !== undefined &&
      observedVerCode !== Number(release.version_code)
    ) {
      evidenceStatus = "rejected";
      rejectionReason = "OBSERVED_VERSION_MISMATCH";
    } else if (
      (crash.status === "measured" && crash.value > 0) ||
      (anr.status === "measured" && anr.value > 0)
    ) {
      evidenceStatus = "rejected";
      rejectionReason = "PASSED_OUTCOME_CONTRADICTS_CRASH_OR_ANR";
    } else if (
      ram.status !== "measured" &&
      jank.status !== "measured" &&
      crash.status !== "measured" &&
      anr.status !== "measured" &&
      steps.length === 0
    ) {
      evidenceStatus = "not_measured";
      rejectionReason = "NO_MEASURED_TELEMETRY_OR_ASSERTIONS";
    }
  } else if (outcome === "failed") {
    // E09: A genuine failing run (crash > 0, app not installed, wrong version, assertion failed)
    // with valid device binding & telemetry is stored as outcome='failed', evidence_status='verified'!
    const allowedMismatchReasons = new Set([
      "APP_NOT_INSTALLED",
      "VERSION_MISMATCH",
      "FOREGROUND_VERIFICATION_FAILED",
      "PACKAGE_MISMATCH",
      "UNAUTHORIZED_PACKAGE",
    ]);
    if (observedPkg && observedPkg !== job.app_package && !allowedMismatchReasons.has(reasonCode)) {
      evidenceStatus = "rejected";
      rejectionReason = "OBSERVED_PACKAGE_MISMATCH";
    }
  } else if (outcome === "inconclusive") {
    const anyMeasured =
      ram.status === "measured" ||
      jank.status === "measured" ||
      crash.status === "measured" ||
      anr.status === "measured";
    evidenceStatus = anyMeasured ? "verified" : "not_measured";
  }

  // Validate artifacts list if provided (QA-08: reject invalid SHA-256, digest mismatch, or zero/missing bytes)
  const rawArtifacts = Array.isArray(payload.artifacts) ? payload.artifacts : [];
  const artifacts = [];
  for (const a of rawArtifacts) {
    if (!a || typeof a !== "object") continue;
    const sha = typeof a.sha256 === "string" ? a.sha256.trim().toLowerCase() : "";
    const expectedSha = typeof a.expected_sha256 === "string" ? a.expected_sha256.trim().toLowerCase() : "";
    const byteSize = Number(a.byte_size);
    if (!SHA256_HEX_RE.test(sha)) {
      evidenceStatus = "rejected";
      rejectionReason = rejectionReason || "INVALID_ARTIFACT_DIGEST";
      continue;
    }
    if (a.digest_verified === false || (expectedSha && expectedSha !== sha)) {
      evidenceStatus = "rejected";
      rejectionReason = rejectionReason || "ARTIFACT_DIGEST_MISMATCH";
      continue;
    }
    if (!Number.isInteger(byteSize) || byteSize <= 0) {
      evidenceStatus = "rejected";
      rejectionReason = rejectionReason || "ARTIFACT_MISSING_BYTES";
      continue;
    }
    artifacts.push({
      kind: String(a.kind || "manifest").slice(0, 48),
      storage_ref: String(a.storage_ref || "").slice(0, 256),
      sha256: sha,
      byte_size: byteSize,
      redacted: a.redacted === false ? 0 : 1,
    });
  }

  const jobStatus =
    evidenceStatus === "rejected"
      ? "failed"
      : outcome === "passed"
      ? "succeeded"
      : outcome === "failed"
      ? "failed"
      : "inconclusive";

  return {
    ok: true,
    outcome,
    evidence_status: evidenceStatus,
    rejection_reason: rejectionReason,
    job_status: jobStatus,
    observed_package: observedPkg,
    observed_version_code: Number.isInteger(observedVerCode) ? observedVerCode : null,
    observed_version_name: observedVerName,
    ram_pss_mb: ram.valid ? ram.value : null,
    ram_status: ram.status,
    jank_pct: jank.valid ? jank.value : null,
    jank_status: jank.status,
    crash_count: crash.valid ? crash.value : null,
    crash_status: crash.status,
    anr_count: anr.valid ? anr.value : null,
    anr_status: anr.status,
    steps,
    manifest_sha256: manifestSha,
    artifacts,
    reason_code: reasonCode || null,
  };
}

/**
 * E09 — Validates a run payload against a leased qa_jobs row + registered_devices row and atomically records qa_runs + qa_artifacts.
 */
export async function validateAndRecordRunEvidence(env, validatedPayload) {
  const jobId = typeof validatedPayload?.job_id === "string" ? validatedPayload.job_id.trim() : "";
  const deviceId = typeof validatedPayload?.device_id === "string" ? validatedPayload.device_id.trim() : "";
  const attemptNo = Number(validatedPayload?.attempt_no);

  if (!jobId || !deviceId || !Number.isInteger(attemptNo) || attemptNo < 1) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_RUN_BINDING",
      error: "job_id, device_id, and positive integer attempt_no are required.",
    };
  }

  const [job, device] = await Promise.all([
    env.DB.prepare("SELECT * FROM qa_jobs WHERE id = ? LIMIT 1").bind(jobId).first(),
    env.DB.prepare("SELECT * FROM registered_devices WHERE device_id = ? LIMIT 1").bind(deviceId).first(),
  ]);

  if (!job) {
    return { ok: false, status: 404, code: "JOB_NOT_FOUND", error: "QA job not found." };
  }
  if (validatedPayload.campaign_id && validatedPayload.campaign_id !== job.campaign_id) {
    return { ok: false, status: 403, code: "CAMPAIGN_MISMATCH", error: "campaign_id does not match job." };
  }
  if (validatedPayload.release_id && validatedPayload.release_id !== job.release_id) {
    return { ok: false, status: 403, code: "RELEASE_MISMATCH", error: "release_id does not match job." };
  }
  if (job.assigned_device_id !== deviceId) {
    return { ok: false, status: 403, code: "WRONG_DEVICE_FOR_JOB", error: "Job is not leased to this device." };
  }
  if (Number(job.attempt_no) !== attemptNo) {
    return { ok: false, status: 409, code: "ATTEMPT_MISMATCH", error: "attempt_no does not match active lease." };
  }
  if (!["leased", "running", "evidence_validation"].includes(job.status)) {
    return {
      ok: false,
      status: 409,
      code: "JOB_NOT_ACTIVE",
      error: `Job status '${job.status}' cannot accept new run evidence.`,
    };
  }
  const nowMs = Date.now();
  if (job.leased_until) {
    const leaseExpMs = parseUtcMs(job.leased_until);
    if (Number.isFinite(leaseExpMs) && leaseExpMs <= nowMs) {
      return {
        ok: false,
        status: 409,
        code: "LEASE_EXPIRED",
        error: "Job lease has expired; stale run evidence rejected.",
      };
    }
  }

  const release = job.release_id
    ? await env.DB.prepare("SELECT * FROM app_releases WHERE id = ? LIMIT 1").bind(job.release_id).first()
    : null;

  const evalRes = evaluateRunEvidence(job, release, device, validatedPayload);
  if (!evalRes.ok) return evalRes;

  const ts = nowIso();
  const runId = randomId("run_", 10);
  const startedAt =
    typeof validatedPayload.started_at === "string" && validatedPayload.started_at.trim()
      ? validatedPayload.started_at.trim()
      : job.lease_started_at || ts;
  const completedAt =
    typeof validatedPayload.completed_at === "string" && validatedPayload.completed_at.trim()
      ? validatedPayload.completed_at.trim()
      : ts;

  const stmts = [
    env.DB.prepare(
      `INSERT INTO qa_runs (
         id, job_id, attempt_no, campaign_id, release_id, device_id,
         observed_package, observed_version_code, observed_version_name,
         outcome, evidence_status, rejection_reason,
         ram_pss_mb, ram_status, jank_pct, jank_status,
         crash_count, crash_status, anr_count, anr_status,
         steps_json, manifest_sha256, started_at, completed_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      runId,
      job.id,
      attemptNo,
      job.campaign_id,
      job.release_id,
      deviceId,
      evalRes.observed_package,
      evalRes.observed_version_code,
      evalRes.observed_version_name,
      evalRes.outcome,
      evalRes.evidence_status,
      evalRes.rejection_reason,
      evalRes.ram_pss_mb,
      evalRes.ram_status,
      evalRes.jank_pct,
      evalRes.jank_status,
      evalRes.crash_count,
      evalRes.crash_status,
      evalRes.anr_count,
      evalRes.anr_status,
      JSON.stringify(evalRes.steps),
      evalRes.manifest_sha256,
      startedAt,
      completedAt
    ),
    env.DB.prepare(
      `UPDATE qa_jobs
       SET status = ?,
           leased_until = NULL,
           last_error_code = ?,
           last_error_message = ?,
           updated_at = ?,
           completed_at = ?
       WHERE id = ? AND attempt_no = ? AND assigned_device_id = ?`
    ).bind(
      evalRes.job_status,
      evalRes.rejection_reason || evalRes.reason_code || null,
      typeof validatedPayload.error_message === "string"
        ? validatedPayload.error_message.slice(0, 240)
        : evalRes.rejection_reason || null,
      ts,
      completedAt,
      job.id,
      attemptNo,
      deviceId
    ),
  ];

  for (const art of evalRes.artifacts) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO qa_artifacts (id, run_id, kind, storage_ref, sha256, byte_size, redacted, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        randomId("art_", 10),
        runId,
        art.kind,
        art.storage_ref,
        art.sha256,
        art.byte_size,
        art.redacted,
        ts
      )
    );
  }

  await env.DB.batch(stmts);

  return {
    ok: true,
    status: 200,
    run_id: runId,
    job_id: job.id,
    attempt_no: attemptNo,
    campaign_id: job.campaign_id,
    release_id: job.release_id,
    outcome: evalRes.outcome,
    evidence_status: evalRes.evidence_status,
    rejection_reason: evalRes.rejection_reason,
    job_status: evalRes.job_status,
    manifest_sha256: evalRes.manifest_sha256,
    metrics: {
      ram_pss_mb: evalRes.ram_pss_mb,
      ram_status: evalRes.ram_status,
      jank_pct: evalRes.jank_pct,
      jank_status: evalRes.jank_status,
      crash_count: evalRes.crash_count,
      crash_status: evalRes.crash_status,
      anr_count: evalRes.anr_count,
      anr_status: evalRes.anr_status,
    },
  };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

/**
 * R2-API-01: Merge Rev 2 human tester assignments, observations (honoring supersedes_event_id),
 * and structured tester_feedback with any non-legacy Rev 1 human_tester_enrollments.
 * Strictly pseudonymous (never exposes personal emails or raw identifiers) and excludes legacy_unverified.
 */
async function loadMergedHumanTestingData(env, campaignId, targetCount = 12, limit = 100) {
  const [humanRes, assignRes, optinRes, fbRes, winRow] = await Promise.all([
    env.DB.prepare(
      `SELECT id, campaign_id, participant_ref, consent_recorded_at, enrollment_status,
              provenance, feedback_summary, recorded_at
       FROM human_tester_enrollments
       WHERE campaign_id = ?
       ORDER BY recorded_at ASC`
    )
      .bind(campaignId)
      .all()
      .catch(() => ({ results: [] })),
    env.DB.prepare(
      `SELECT ta.id, ta.campaign_id, ta.attempt_no, ta.tester_id, ta.pseudonym_alias, ta.matched_region,
              ta.state, ta.replaced_assignment_id, ta.assigned_at, ta.ended_at, ta.updated_at,
              t.consented_at, t.provenance AS tester_provenance
       FROM tester_assignments ta
       JOIN testers t ON t.id = ta.tester_id
       WHERE ta.campaign_id = ?
       ORDER BY ta.assigned_at ASC, ta.id ASC`
    )
      .bind(campaignId)
      .all()
      .catch(() => ({ results: [] })),
    env.DB.prepare(
      `SELECT id, assignment_id, tester_id, event_type, observed_at, received_at,
              source, verification_state, provenance, supersedes_event_id, created_at
       FROM tester_optin_events
       WHERE campaign_id = ?
         AND provenance <> 'legacy_unverified'
         AND verification_state NOT IN ('invalidated', 'legacy_unverified')
       ORDER BY observed_at ASC, received_at ASC, id ASC`
    )
      .bind(campaignId)
      .all()
      .catch(() => ({ results: [] })),
    env.DB.prepare(
      `SELECT id, assignment_id, pseudonym_alias, release_id, fix_release_id, severity,
              content, issue_status, developer_note, provenance, created_at
       FROM tester_feedback
       WHERE campaign_id = ?
         AND provenance <> 'legacy_unverified'
       ORDER BY created_at ASC, id ASC`
    )
      .bind(campaignId)
      .all()
      .catch(() => ({ results: [] })),
    env.DB.prepare(
      `SELECT id, attempt_no, status, started_at, service_end_at, service_days
       FROM service_windows
       WHERE campaign_id = ?
       ORDER BY attempt_no DESC
       LIMIT 1`
    )
      .bind(campaignId)
      .first()
      .catch(() => null),
  ]);

  const rawLegacyTableHumans = humanRes.results || [];
  const rawAssignmentsAll = assignRes.results || [];
  const rawEvents = optinRes.results || [];
  const rawFeedbacks = fbRes.results || [];

  // Scope Rev 2 assignments strictly to the campaign's latest attempt_no (R2-API-05)
  const maxAssignAttempt = rawAssignmentsAll.reduce(
    (mx, row) => Math.max(mx, Number(row.attempt_no || 1)),
    1
  );
  const latestAttemptNo =
    winRow && Number.isInteger(Number(winRow.attempt_no)) && Number(winRow.attempt_no) >= 1
      ? Number(winRow.attempt_no)
      : maxAssignAttempt;
  const rawAssignments = rawAssignmentsAll.filter(
    (a) => Number(a.attempt_no || 1) === latestAttemptNo
  );

  const supersededIds = new Set();
  for (const ev of rawEvents) {
    if (typeof ev.supersedes_event_id === "string" && ev.supersedes_event_id.trim()) {
      supersededIds.add(ev.supersedes_event_id.trim());
    }
  }
  const activeEvents = rawEvents.filter((ev) => !supersededIds.has(String(ev.id || "")));

  const eventsByAssignment = new Map();
  for (const ev of activeEvents) {
    const arr = eventsByAssignment.get(ev.assignment_id) || [];
    arr.push(ev);
    eventsByAssignment.set(ev.assignment_id, arr);
  }

  const feedbackByAssignment = new Map();
  for (const fb of rawFeedbacks) {
    const arr = feedbackByAssignment.get(fb.assignment_id) || [];
    arr.push(fb);
    feedbackByAssignment.set(fb.assignment_id, arr);
  }

  function isVerifiedSourceEvent(ev) {
    return (
      ev.verification_state === "verified_source" &&
      (ev.source === "play_console_export" ||
        ev.source === "authorized_provider" ||
        ev.source === "operator_observed")
    );
  }

  let continuityGapsCount = 0;
  let rev2LegacyCount = 0;
  const rev2Enrollments = [];

  for (const a of rawAssignments) {
    if (a.tester_provenance === "legacy_unverified") {
      rev2LegacyCount++;
      continue;
    }
    const evs = eventsByAssignment.get(a.id) || [];
    const fbs = feedbackByAssignment.get(a.id) || [];
    const latestEv = evs.length > 0 ? evs[evs.length - 1] : null;
    const latestFb = fbs.length > 0 ? fbs[fbs.length - 1] : null;

    let isCurrentlyOptedIn = false;
    let currentIntervalVerified = false;
    let currentIntervalVerifiedStartMs = null;
    let currentIntervalLatestVerifiedMs = null;
    let hadOptOut = false;

    for (const ev of evs) {
      const obsMs = parseUtcMs(ev.observed_at);
      if (ev.event_type === "opt_in") {
        if (!isCurrentlyOptedIn) {
          currentIntervalVerified = false;
          currentIntervalVerifiedStartMs = null;
          currentIntervalLatestVerifiedMs = null;
        }
        isCurrentlyOptedIn = true;
        if (isVerifiedSourceEvent(ev)) {
          currentIntervalVerified = true;
          if (Number.isFinite(obsMs)) {
            if (currentIntervalVerifiedStartMs === null) currentIntervalVerifiedStartMs = obsMs;
            currentIntervalLatestVerifiedMs = Math.max(currentIntervalLatestVerifiedMs ?? obsMs, obsMs);
          }
        }
      } else if (ev.event_type === "participation" || ev.event_type === "feedback") {
        if (isCurrentlyOptedIn && currentIntervalVerified && isVerifiedSourceEvent(ev) && Number.isFinite(obsMs)) {
          currentIntervalLatestVerifiedMs = Math.max(currentIntervalLatestVerifiedMs ?? obsMs, obsMs);
        }
      } else if (ev.event_type === "opt_out") {
        isCurrentlyOptedIn = false;
        currentIntervalVerified = false;
        currentIntervalVerifiedStartMs = null;
        currentIntervalLatestVerifiedMs = null;
        hadOptOut = true;
      }
    }

    const terminalExited = a.state === "withdrawn" || a.state === "declined" || a.state === "ended";
    if (hadOptOut || a.state === "opted_out_reported" || a.state === "withdrawn") {
      continuityGapsCount++;
    }

    const continuousVerifiedDays =
      !terminalExited &&
      isCurrentlyOptedIn &&
      currentIntervalVerified &&
      Number.isFinite(currentIntervalVerifiedStartMs) &&
      Number.isFinite(currentIntervalLatestVerifiedMs) &&
      currentIntervalLatestVerifiedMs >= currentIntervalVerifiedStartMs
        ? round2((currentIntervalLatestVerifiedMs - currentIntervalVerifiedStartMs) / 86_400_000)
        : 0;

    let enrollmentStatus = "assigned";
    if (terminalExited) {
      enrollmentStatus = a.state;
    } else if (isCurrentlyOptedIn) {
      enrollmentStatus = currentIntervalVerified ? "opted_in_verified" : "opted_in_reported";
    } else if (hadOptOut || a.state === "opted_out_reported") {
      enrollmentStatus = "opted_out_reported";
    } else {
      enrollmentStatus = "assigned";
    }

    rev2Enrollments.push({
      id: a.id,
      campaign_id: a.campaign_id,
      attempt_no: Number(a.attempt_no || 1),
      participant_ref: a.pseudonym_alias,
      consent_recorded_at: a.consented_at || null,
      enrollment_status: enrollmentStatus,
      assignment_state: a.state,
      matched_region: a.matched_region || null,
      continuous_verified_days: continuousVerifiedDays,
      provenance: latestEv?.provenance || a.tester_provenance || "operator_verified",
      feedback_summary: latestFb ? String(latestFb.content || "").trim() : null,
      recorded_at: latestEv?.observed_at || a.assigned_at,
    });
  }

  const rev1NonLegacy = rawLegacyTableHumans.filter((h) => h.provenance !== "legacy_unverified");
  const rev1Legacy = rawLegacyTableHumans.filter((h) => h.provenance === "legacy_unverified");

  // Deduplicate by participant_ref: Rev 2 tester_assignments take precedence over legacy enrollment mirrors
  const seenRefs = new Set(rev2Enrollments.map((h) => String(h.participant_ref || "")));
  const mergedNonLegacy = [
    ...rev2Enrollments,
    ...rev1NonLegacy.filter((h) => !seenRefs.has(String(h.participant_ref || ""))),
  ];

  const verifiedHumans = mergedNonLegacy.filter((h) => h.enrollment_status === "opted_in_verified");
  const reportedHumans = mergedNonLegacy.filter((h) => h.enrollment_status === "opted_in_reported");
  const assignedHumans =
    rev2Enrollments.length > 0
      ? mergedNonLegacy.filter((h) => !["withdrawn", "declined", "ended"].includes(h.enrollment_status))
      : mergedNonLegacy.filter((h) => h.enrollment_status === "assigned");

  // Merge Rev 2 structured tester_feedback with any non-legacy human_tester_enrollments.feedback_summary
  const rev2FbItems = rawFeedbacks.map((f) => ({
    feedback_id: f.id,
    enrollment_id: f.assignment_id,
    participant_ref: f.pseudonym_alias,
    release_id: f.release_id || null,
    fix_release_id: f.fix_release_id || null,
    severity: f.severity || null,
    issue_status: f.issue_status || "open",
    developer_note: f.developer_note || null,
    provenance: f.provenance,
    feedback_summary: String(f.content || "").trim(),
    recorded_at: f.created_at,
  }));
  const seenFbKeys = new Set(rev2FbItems.map((f) => `${f.participant_ref}::${f.feedback_summary}`));
  const rev1FbItems = rev1NonLegacy
    .filter((h) => typeof h.feedback_summary === "string" && h.feedback_summary.trim().length > 0)
    .map((h) => ({
      enrollment_id: h.id,
      participant_ref: h.participant_ref,
      enrollment_status: h.enrollment_status,
      provenance: h.provenance,
      feedback_summary: h.feedback_summary.trim(),
      recorded_at: h.recorded_at,
    }))
    .filter((item) => !seenFbKeys.has(`${item.participant_ref}::${item.feedback_summary}`));
  const feedbackItems = [...rev2FbItems, ...rev1FbItems];

  const requiredServiceDays = Number(winRow?.service_days || 14);
  const fullyContinuousVerifiedCount = verifiedHumans.filter(
    (h) => Number(h.continuous_verified_days || 0) >= requiredServiceDays
  ).length;

  let continuityStatus = "unknown";
  if (
    rev2Enrollments.length > 0 &&
    fullyContinuousVerifiedCount >= targetCount &&
    targetCount > 0 &&
    continuityGapsCount === 0 &&
    winRow &&
    ["active", "ended", "completed"].includes(winRow.status)
  ) {
    continuityStatus = "verified_by_play_export";
  } else if (
    rev2Enrollments.length > 0 &&
    (verifiedHumans.length > 0 || reportedHumans.length > 0 || (winRow && winRow.started_at !== null))
  ) {
    continuityStatus = "in_progress";
  }

  return {
    mergedNonLegacy,
    dashboardEnrollments: [...mergedNonLegacy, ...rev1Legacy].slice(0, limit),
    verifiedHumans,
    reportedHumans,
    assignedHumans,
    legacyHumansCount: rev1Legacy.length + rev2LegacyCount,
    continuityStatus,
    continuityGapsCount,
    feedbackItems,
  };
}

/**
 * E06, E07, E08, E09, E10 — Fact-driven honest evidence report replacing buildProductionAnswersStructured().
 * - Never fabricates metrics, device names, feedback stories, or approval guarantees.
 * - Excludes `legacy_unverified` records from verified aggregates while keeping them transparently readable.
 * - Strictly separates `human_testing.verified_human_testers` from `automated_device_runs`.
 */
export async function buildHonestEvidenceReport(env, campaignId) {
  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1").bind(campaignId).first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }

  const planMeta = PLAN_CATALOG_V12[camp.plan_tier] || PLAN_CATALOG_V12.standard;
  const [entitlement, releasesRes, runsRes, jobsRes, mergedHuman, legacyCheckinsRes] = await Promise.all([
    env.DB.prepare("SELECT * FROM campaign_entitlements WHERE campaign_id = ? LIMIT 1").bind(campaignId).first(),
    env.DB.prepare("SELECT * FROM app_releases WHERE campaign_id = ? ORDER BY created_at ASC").bind(campaignId).all(),
    env.DB.prepare("SELECT * FROM qa_runs WHERE campaign_id = ? ORDER BY started_at ASC, id ASC").bind(campaignId).all(),
    env.DB.prepare("SELECT * FROM qa_jobs WHERE campaign_id = ? ORDER BY created_at ASC").bind(campaignId).all(),
    loadMergedHumanTestingData(env, campaignId, planMeta.target_testers, 200),
    env.DB.prepare(
      `SELECT id, day_number, date_str, version_code, testers_active, avg_ram_mb, avg_jank_pct,
              crash_count, anr_count, proof_sha256, status, provenance, original_status
       FROM daily_checkins
       WHERE campaign_id = ?
       ORDER BY day_number ASC`
    )
      .bind(campaignId)
      .all()
      .catch(() => ({ results: [] })),
  ]);

  const releases = releasesRes.results || [];
  const allRuns = runsRes.results || [];
  const allJobs = jobsRes.results || [];
  const legacyCheckins = (legacyCheckinsRes.results || []).map((row) => ({
    ...row,
    provenance: row.provenance || "legacy_unverified",
  }));

  // Partition runs strictly by evidence_status (E08, E09)
  const verifiedRuns = allRuns.filter((r) => r.evidence_status === "verified");
  const legacyRuns = allRuns.filter((r) => r.evidence_status === "legacy_unverified");
  const rejectedRuns = allRuns.filter((r) => r.evidence_status === "rejected");
  const notMeasuredRuns = allRuns.filter((r) => r.evidence_status === "not_measured");

  const passedRuns = verifiedRuns.filter((r) => r.outcome === "passed");
  const failedRuns = verifiedRuns.filter((r) => r.outcome === "failed");
  const inconclusiveRuns = verifiedRuns.filter((r) => r.outcome === "inconclusive");

  // Observed UTC date range over verified runs ONLY
  const observedDatesSet = new Set();
  for (const r of verifiedRuns) {
    const ts = r.completed_at || r.started_at || "";
    if (ts.length >= 10) observedDatesSet.add(ts.slice(0, 10));
  }
  const distinctObservedDates = Array.from(observedDatesSet).sort();

  // Per-metric measured averages / sums strictly over verified runs where *_status === 'measured' and non-null
  const ramSamples = verifiedRuns
    .filter((r) => r.ram_status === "measured" && typeof r.ram_pss_mb === "number" && Number.isFinite(r.ram_pss_mb))
    .map((r) => r.ram_pss_mb);
  const jankSamples = verifiedRuns
    .filter((r) => r.jank_status === "measured" && typeof r.jank_pct === "number" && Number.isFinite(r.jank_pct))
    .map((r) => r.jank_pct);
  const crashSamples = verifiedRuns
    .filter((r) => r.crash_status === "measured" && typeof r.crash_count === "number" && Number.isFinite(r.crash_count))
    .map((r) => r.crash_count);
  const anrSamples = verifiedRuns
    .filter((r) => r.anr_status === "measured" && typeof r.anr_count === "number" && Number.isFinite(r.anr_count))
    .map((r) => r.anr_count);

  const avgRam = ramSamples.length > 0 ? round2(ramSamples.reduce((a, b) => a + b, 0) / ramSamples.length) : null;
  const avgJank = jankSamples.length > 0 ? round2(jankSamples.reduce((a, b) => a + b, 0) / jankSamples.length) : null;
  const totalCrashes = crashSamples.length > 0 ? crashSamples.reduce((a, b) => a + b, 0) : null;
  const totalAnrs = anrSamples.length > 0 ? anrSamples.reduce((a, b) => a + b, 0) : null;

  const measuredMetrics = {
    ram_pss_mb: {
      avg: avgRam,
      sample_count: ramSamples.length,
      unit: "MB",
      status: ramSamples.length > 0 ? "measured" : "not_measured",
      display: avgRam !== null ? `${avgRam.toFixed(2)} MB (n=${ramSamples.length})` : "Not measured",
    },
    jank_pct: {
      avg: avgJank,
      sample_count: jankSamples.length,
      unit: "%",
      status: jankSamples.length > 0 ? "measured" : "not_measured",
      display: avgJank !== null ? `${avgJank.toFixed(2)}% (n=${jankSamples.length})` : "Not measured",
    },
    crash_count: {
      total: totalCrashes,
      sample_count: crashSamples.length,
      status: crashSamples.length > 0 ? "measured" : "not_measured",
      display: totalCrashes !== null ? `${totalCrashes} across ${crashSamples.length} measured runs` : "Not measured",
    },
    anr_count: {
      total: totalAnrs,
      sample_count: anrSamples.length,
      status: anrSamples.length > 0 ? "measured" : "not_measured",
      display: totalAnrs !== null ? `${totalAnrs} across ${anrSamples.length} measured runs` : "Not measured",
    },
  };

  // Releases tested with isolated per-release run summaries (E10)
  const releasesTested = releases.map((rel) => {
    const relVerified = verifiedRuns.filter((r) => r.release_id === rel.id);
    return {
      release_id: rel.id,
      version_name: rel.version_name,
      version_code: rel.version_code,
      source_origin: rel.source_origin,
      created_at: rel.created_at,
      verified_runs: relVerified.length,
      passed_runs: relVerified.filter((r) => r.outcome === "passed").length,
      failed_runs: relVerified.filter((r) => r.outcome === "failed").length,
      inconclusive_runs: relVerified.filter((r) => r.outcome === "inconclusive").length,
      evidence_run_ids: relVerified.map((r) => r.id),
    };
  });

  // Human tester enrollments & Rev 2 tester assignments strictly separated from automated runs (E06, R2-API-01)
  const nonLegacyHumans = mergedHuman.mergedNonLegacy;
  const legacyHumansCount = mergedHuman.legacyHumansCount;
  const verifiedHumans = mergedHuman.verifiedHumans;
  const reportedHumans = mergedHuman.reportedHumans;
  const assignedHumans = mergedHuman.assignedHumans;
  const feedbackItems = mergedHuman.feedbackItems;
  const continuityStatus = mergedHuman.continuityStatus;
  const continuityGapsCount = mergedHuman.continuityGapsCount;

  // Missing prerequisites checklist (E07)
  const missingPrerequisites = [];
  if (!entitlement || entitlement.status !== "active") {
    missingPrerequisites.push("Active campaign entitlement (paid order or audited admin waiver) is missing.");
  }
  if (Number(camp.group_confirmed) !== 1) {
    missingPrerequisites.push("Play Console closed-track setup confirmation (Google Group) is incomplete.");
  }
  if (verifiedRuns.length === 0) {
    missingPrerequisites.push("No verified automated device QA runs have been recorded yet.");
  }
  if (failedRuns.length > 0) {
    missingPrerequisites.push(`${failedRuns.length} verified automated QA run(s) failed and require investigation.`);
  }
  if (ramSamples.length === 0 || jankSamples.length === 0 || crashSamples.length === 0 || anrSamples.length === 0) {
    missingPrerequisites.push("One or more Android Vitals telemetry metrics are currently 'Not measured'.");
  }
  if (verifiedHumans.length === 0) {
    if (reportedHumans.length > 0) {
      missingPrerequisites.push(
        `${reportedHumans.length} human tester opt-in(s) are self-reported only; Play Console verified-source continuity proof is still pending.`
      );
    } else {
      missingPrerequisites.push(
        "No verified human closed-track tester opt-ins are recorded (automated device runs do not substitute for human Play Console closed testers)."
      );
    }
  }
  if (continuityGapsCount > 0) {
    missingPrerequisites.push(`${continuityGapsCount} human tester opt-out/withdrawal continuity gap(s) observed.`);
  }
  if (feedbackItems.length === 0) {
    missingPrerequisites.push("No verified human tester feedback recorded yet.");
  }

  // Distinct observed devices used in verified runs
  const observedDeviceIds = Array.from(new Set(verifiedRuns.map((r) => r.device_id).filter(Boolean)));

  // Factual draft notes (NEVER invent devices, feedback stories, or 100% crash-free claims!)
  const q1 =
    verifiedHumans.length > 0
      ? `Recorded human closed-testing participants: ${verifiedHumans.length} verified opt-in(s) and ${reportedHumans.length} reported opt-in(s) (continuity status: ${continuityStatus}, continuity gaps: ${continuityGapsCount}). Separately, ${verifiedRuns.length} verified automated QA run(s) executed across ${observedDeviceIds.length} registered device(s) on ${distinctObservedDates.length} observed UTC date(s).`
      : `No verified-source human closed-track tester opt-ins are recorded in GOOtester for ${camp.app_package} yet (${assignedHumans.length} assigned, ${reportedHumans.length} self-reported, continuity status: ${continuityStatus}). Separately, ${verifiedRuns.length} verified automated device QA run(s) have been recorded across ${observedDeviceIds.length} registered device(s). Automated runs are not human testers; developer must verify human tester recruitment and continuous opt-in directly in Google Play Console.`;

  const q2 =
    feedbackItems.length > 0
      ? `Recorded human tester feedback (${feedbackItems.length} item(s)): ` +
        feedbackItems.map((f) => `[${f.participant_ref}] ${f.feedback_summary}`).join("; ")
      : "No verified human tester feedback recorded yet.";

  const q3 =
    verifiedRuns.length > 0
      ? `Verified automated QA evidence for ${camp.app_name} (${camp.app_package}): ${verifiedRuns.length} verified run(s) (${passedRuns.length} passed, ${failedRuns.length} failed, ${inconclusiveRuns.length} inconclusive; ${rejectedRuns.length} rejected, ${notMeasuredRuns.length} not_measured). Measured metrics: RAM PSS ${measuredMetrics.ram_pss_mb.display}; Frame Jank ${measuredMetrics.jank_pct.display}; Crashes ${measuredMetrics.crash_count.display}; ANRs ${measuredMetrics.anr_count.display}. Developer review is required before submitting any production access request to Google Play.`
      : `No verified automated QA evidence has been recorded for ${camp.app_name} (${camp.app_package}) yet. All telemetry metrics are currently 'Not measured'. Developer review and verified testing evidence are required before applying for Google Play production access.`;

  const markdown = [
    `# Honest QA & Closed-Testing Evidence Summary — ${camp.app_name} (${camp.app_package})`,
    `> Notice: Developer review required. GOOtester does not guarantee Google Play production approval and does not submit answers automatically.`,
    ``,
    `## 1. Tester Enrollment & Automated Run Coverage`,
    q1,
    ``,
    `## 2. Recorded Human Tester Feedback`,
    q2,
    ``,
    `## 3. Observed Automated QA Telemetry`,
    q3,
  ].join("\n");

  const firstVerifiedRunAt = verifiedRuns.length > 0 ? (verifiedRuns[0].completed_at || verifiedRuns[0].started_at || null) : null;
  const lastVerifiedRunAt = verifiedRuns.length > 0 ? (verifiedRuns[verifiedRuns.length - 1].completed_at || verifiedRuns[verifiedRuns.length - 1].started_at || null) : null;
  const latestRun = verifiedRuns.length > 0 ? verifiedRuns[verifiedRuns.length - 1] : null;
  const latestObservedRelease = latestRun
    ? {
        release_id: latestRun.release_id || null,
        observed_package: latestRun.observed_package || null,
        observed_version_code: latestRun.observed_version_code ?? null,
        observed_version_name: latestRun.observed_version_name || null,
      }
    : null;
  const qaSummary = {
    requested_runs: allJobs.length,
    completed_runs: verifiedRuns.length,
    passed_runs: passedRuns.length,
    failed_runs: failedRuns.length,
    inconclusive_runs: inconclusiveRuns.length,
    last_run_id: latestRun ? latestRun.id : null,
    latest_observed_release: latestObservedRelease,
    sample_coverage: {
      ram_pss_mb: ramSamples.length,
      jank_pct: jankSamples.length,
      crash_count: crashSamples.length,
      anr_count: anrSamples.length,
    },
    measurements: [
      {
        name: "ram_pss_mb",
        value: avgRam,
        unit: "MB",
        sample_count: ramSamples.length,
        validity: ramSamples.length > 0 ? "valid" : "unknown",
        reason: ramSamples.length > 0 ? null : "NO_SAMPLE",
        source: "adb_dumpsys_meminfo",
        observed_at: lastVerifiedRunAt,
      },
      {
        name: "jank_pct",
        value: avgJank,
        unit: "%",
        sample_count: jankSamples.length,
        validity: jankSamples.length > 0 ? "valid" : "unknown",
        reason: jankSamples.length > 0 ? null : "NO_SAMPLE",
        source: "adb_dumpsys_gfxinfo",
        observed_at: lastVerifiedRunAt,
      },
      {
        name: "crash_count",
        value: totalCrashes,
        unit: "count",
        sample_count: crashSamples.length,
        validity: crashSamples.length > 0 ? "valid" : "unknown",
        reason: crashSamples.length > 0 ? null : "NO_SAMPLE",
        source: "adb_logcat_crash",
        observed_at: lastVerifiedRunAt,
      },
      {
        name: "anr_count",
        value: totalAnrs,
        unit: "count",
        sample_count: anrSamples.length,
        validity: anrSamples.length > 0 ? "valid" : "unknown",
        reason: anrSamples.length > 0 ? null : "NO_SAMPLE",
        source: "adb_logcat_anr",
        observed_at: lastVerifiedRunAt,
      },
    ],
  };
  const legacyExcludedTotal = legacyCheckins.length + legacyRuns.length + legacyHumansCount;

  return {
    ok: true,
    status: 200,
    campaign_id: camp.id,
    app_package: camp.app_package,
    app_name: camp.app_name,
    campaign_status: camp.status,
    entitlement_status: entitlement ? `${entitlement.source_type}:${entitlement.status}` : "none",
    timezone: "UTC",
    requires_developer_review: true,
    approval_guarantee: false,
    auto_submit_supported: false,
    observed_window: {
      first_verified_run_at: firstVerifiedRunAt,
      last_verified_run_at: lastVerifiedRunAt,
    },
    observed_date_range: {
      start: distinctObservedDates[0] || null,
      end: distinctObservedDates[distinctObservedDates.length - 1] || null,
      distinct_observed_utc_dates: distinctObservedDates,
      continuity_disclaimer: "Observed automated run dates do not prove consecutive human Play Console opt-in.",
    },
    releases_tested: releasesTested,
    qa_summary: qaSummary,
    automated_qa_summary: {
      verified_runs_total: verifiedRuns.length,
      passed_runs: passedRuns.length,
      failed_runs: failedRuns.length,
      inconclusive_runs: inconclusiveRuns.length,
      avg_ram_pss_mb: { value: avgRam, status: measuredMetrics.ram_pss_mb.status, sample_count: ramSamples.length },
      avg_jank_pct: { value: avgJank, status: measuredMetrics.jank_pct.status, sample_count: jankSamples.length },
      total_crashes: { value: totalCrashes, status: measuredMetrics.crash_count.status, sample_count: crashSamples.length },
      total_anrs: { value: totalAnrs, status: measuredMetrics.anr_count.status, sample_count: anrSamples.length },
    },
    automated_device_runs: {
      total_verified_runs: verifiedRuns.length,
      passed_runs: passedRuns.length,
      failed_runs: failedRuns.length,
      inconclusive_runs: inconclusiveRuns.length,
      rejected_runs: rejectedRuns.length,
      not_measured_runs: notMeasuredRuns.length,
      observed_device_ids: observedDeviceIds,
      queued_or_active_jobs: allJobs.filter((j) => ["queued", "leased", "running", "evidence_validation"].includes(j.status)).length,
      dead_letter_jobs: allJobs.filter((j) => j.status === "dead_letter").length,
    },
    measured_metrics: measuredMetrics,
    human_testing_summary: {
      verified_human_testers: verifiedHumans.length,
      reported_human_testers: reportedHumans.length,
      assigned_human_testers: assignedHumans.length,
      continuity_status: continuityStatus,
      continuity_gaps_count: continuityGapsCount,
      feedback_items: feedbackItems,
    },
    human_testing: {
      total_enrollments: nonLegacyHumans.length,
      verified_human_testers: verifiedHumans.length,
      reported_human_testers: reportedHumans.length,
      assigned_human_testers: assignedHumans.length,
      continuity_status: continuityStatus,
      continuity_gaps_count: continuityGapsCount,
      feedback_items: feedbackItems,
      feedback_note:
        feedbackItems.length > 0
          ? `${feedbackItems.length} recorded human tester feedback item(s).`
          : "No verified human tester feedback recorded yet",
      legacy_human_records_excluded: legacyHumansCount,
    },
    legacy_unverified_excluded_count: legacyExcludedTotal,
    evidence_traceability: verifiedRuns.map((r) => ({
      run_id: r.id,
      job_id: r.job_id,
      release_id: r.release_id,
      device_id: r.device_id,
      observed_version_code: r.observed_version_code,
      observed_version_name: r.observed_version_name,
      outcome: r.outcome,
      evidence_status: r.evidence_status,
      manifest_sha256: r.manifest_sha256,
      completed_at: r.completed_at,
    })),
    legacy_records: {
      excluded_from_verified_aggregates: true,
      provenance: "legacy_unverified",
      legacy_daily_checkins_count: legacyCheckins.length,
      legacy_qa_runs_count: legacyRuns.length,
      legacy_daily_checkins: legacyCheckins,
      legacy_qa_runs: legacyRuns.map((r) => ({
        run_id: r.id,
        outcome: r.outcome,
        evidence_status: r.evidence_status,
        completed_at: r.completed_at,
      })),
    },
    missing_prerequisites: missingPrerequisites,
    draft_notes: {
      q1_recruitment_and_engagement: q1,
      q2_feedback_and_changes: q2,
      q3_readiness_verification: q3,
      markdown,
    },
  };
}

/**
 * E05 — Observed registered device inventory ONLY (zero synthetic flagship fleet profiles).
 */
export async function getDeviceInventory(env, pagination = {}) {
  const { limit, offset } = parsePaginationParams(pagination);
  const [devicesRes, countRow] = await Promise.all([
    env.DB.prepare(
      `SELECT device_id, label, key_version, status, observed_model, observed_android_ver,
              capabilities_json, owner_approved, last_heartbeat_at, created_at
       FROM registered_devices
       ORDER BY created_at DESC, device_id ASC
       LIMIT ? OFFSET ?`
    )
      .bind(limit, offset)
      .all(),
    env.DB.prepare(
      `SELECT COUNT(*) AS total_count,
              SUM(CASE WHEN status = 'active' AND owner_approved = 1 THEN 1 ELSE 0 END) AS active_approved_count
       FROM registered_devices`
    ).first(),
  ]);

  const observedDevices = (devicesRes.results || []).map((d) => {
    let capabilities = null;
    if (d.capabilities_json) {
      try {
        capabilities = JSON.parse(d.capabilities_json);
      } catch {
        capabilities = null;
      }
    }
    const hbMs = parseUtcMs(d.last_heartbeat_at);
    const ageSec = Number.isFinite(hbMs) ? Math.max(0, Math.floor((Date.now() - hbMs) / 1000)) : null;
    const health =
      d.status === "revoked"
        ? "revoked"
        : d.status === "maintenance"
          ? "maintenance"
          : ageSec === null
            ? "never_seen"
            : ageSec <= 180
              ? "online"
              : "stale_offline";
    return {
      id: d.device_id,
      device_id: d.device_id,
      label: d.label,
      key_version: d.key_version,
      status: d.status,
      model: d.observed_model || null,
      os: d.observed_android_ver || null,
      observed_model: d.observed_model || null,
      observed_android_ver: d.observed_android_ver || null,
      capabilities,
      owner_approved: Number(d.owner_approved) === 1,
      last_seen: d.last_heartbeat_at || null,
      last_heartbeat_at: d.last_heartbeat_at || null,
      health,
      created_at: d.created_at,
    };
  });

  const totalCount = Number(countRow?.total_count || 0);
  const activeApprovedCount = Number(countRow?.active_approved_count || 0);

  return {
    ok: true,
    observed_devices: observedDevices,
    active_approved_count: activeApprovedCount,
    total_registered_count: totalCount,
    pagination: {
      limit,
      offset,
      next_cursor: offset + observedDevices.length < totalCount ? String(offset + observedDevices.length) : null,
    },
    capacity_disclaimer:
      "Lists observed registered devices only. Planned tier targets do not imply active hardware devices or verified human testers.",
  };
}

/**
 * E10 — Admin campaign actions with synthetic `advance_day` permanently disabled.
 */
export async function handleAdminCampaignActionV12(env, adminUser, input = {}, ctx = {}) {
  if (!adminUser || adminUser.role !== "admin") {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "Admin privileges required." };
  }

  const action = typeof input.action === "string" ? input.action.trim() : "";
  const campId = typeof input.campaign_id === "string" ? input.campaign_id.trim() : "";

  if (action === "advance_day") {
    await writeAuditSafe(env, {
      userId: adminUser.id,
      actorType: "admin",
      eventType: "admin.blocked_synthetic_advance_day",
      targetId: campId || null,
      ipAddress: ctx.clientIp,
      requestId: ctx.requestId,
      outcome: "denied",
      metadata: { reason: "UNSUPPORTED_SYNTHETIC_EVIDENCE" },
    });
    return {
      ok: false,
      status: 403,
      code: "UNSUPPORTED_SYNTHETIC_EVIDENCE",
      error:
        "Synthetic advance_day verification is disabled in V12. Verified evidence can only originate from authenticated device runs or attested human enrollment records.",
    };
  }

  if (action === "dispatch_p780") {
    return {
      ok: false,
      status: 403,
      code: "HARDCODED_DEVICE_DISPATCH_DISABLED",
      error: "Hardcoded single-serial dispatch is disabled in V12. Use device-agnostic QA job queueing.",
    };
  }

  return {
    ok: false,
    status: 400,
    code: "UNSUPPORTED_ADMIN_ACTION",
    error: `Unsupported campaign action '${action}'.`,
  };
}

function redactTextDefenseInDepth(raw) {
  if (typeof raw !== "string" || !raw) return raw ?? null;
  return raw
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[REDACTED_EMAIL]")
    .replace(/Bearer\s+[A-Za-z0-9._\-+/=]+/gi, "Bearer [REDACTED_TOKEN]")
    .replace(/\b(?:gt_live|gts|whsec|lease)_[A-Za-z0-9_\-+/=]{6,}\b/g, "[REDACTED_SECRET]");
}

/**
 * B05 — Paginated, tenant-isolated developer dashboard data with honest aggregates and redacted private fields.
 */
export async function getDashboardDataV12(env, user, queryParams = {}) {
  if (!user || !user.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  if (Number(user.email_verified) !== 1) {
    return {
      ok: false,
      status: 403,
      code: "EMAIL_VERIFICATION_REQUIRED",
      error: "Please verify your email address before accessing the developer dashboard.",
    };
  }

  const { limit, offset } = parsePaginationParams(queryParams);
  const requestedCampaignId =
    typeof queryParams.campaign_id === "string" ? queryParams.campaign_id.trim() : "";

  // Strict tenant isolation: developer dashboard ALWAYS filters by user_id = user.id
  const [campaignsRes, countRow] = await Promise.all([
    env.DB.prepare(
      `SELECT id, user_id, application_id, app_package, app_name, version_name, version_code, source_origin,
              plan_tier, plan_snapshot_id, terms_version, price_usd, payment_status, google_group, play_optin_url,
              preflight_status, preflight_http_code, preflight_checked_at, onboarding_step,
              group_confirmed, countries_confirmed, target_countries_json, setup_state, delivery_state, revision,
              status, target_days, buffer_days, testers_assigned, provenance, original_status, created_at, updated_at
       FROM campaigns
       WHERE user_id = ?
       ORDER BY created_at DESC, id DESC
       LIMIT ? OFFSET ?`
    )
      .bind(user.id, limit, offset)
      .all(),
    env.DB.prepare("SELECT COUNT(*) AS cnt FROM campaigns WHERE user_id = ?").bind(user.id).first(),
  ]);

  const campaigns = campaignsRes.results || [];
  const totalCampaigns = Number(countRow?.cnt || 0);

  let activeCampaign = campaigns[0] || null;
  if (requestedCampaignId) {
    const ownedCamp = await env.DB.prepare(
      `SELECT id, user_id, application_id, app_package, app_name, version_name, version_code, source_origin,
              plan_tier, plan_snapshot_id, terms_version, price_usd, payment_status, google_group, play_optin_url,
              preflight_status, preflight_http_code, preflight_checked_at, onboarding_step,
              group_confirmed, countries_confirmed, target_countries_json, setup_state, delivery_state, revision,
              status, target_days, buffer_days, testers_assigned, provenance, original_status, created_at, updated_at
       FROM campaigns
       WHERE id = ? AND user_id = ?
       LIMIT 1`
    )
      .bind(requestedCampaignId, user.id)
      .first();
    if (!ownedCamp) {
      return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
    }
    activeCampaign = ownedCamp;
  }

  let honestReport = null;
  let releases = [];
  let qaJobs = [];
  let qaRuns = [];
  let humanEnrollments = [];
  let entitlement = null;

  if (activeCampaign) {
    const activePlan = PLAN_CATALOG_V12[activeCampaign.plan_tier] || PLAN_CATALOG_V12.standard;
    const [rep, relRes, jobRes, runRes, mergedHum, entRow] = await Promise.all([
      buildHonestEvidenceReport(env, activeCampaign.id),
      env.DB.prepare(
        `SELECT id, campaign_id, app_package, version_name, version_code, source_origin, created_at
         FROM app_releases WHERE campaign_id = ? ORDER BY created_at DESC LIMIT ?`
      )
        .bind(activeCampaign.id, limit)
        .all(),
      env.DB.prepare(
        `SELECT id, campaign_id, release_id, app_package, operation_type, status,
                assigned_device_id, attempt_no, max_attempts, leased_until, next_retry_at,
                last_error_code, last_error_message, created_at, updated_at, completed_at
         FROM qa_jobs WHERE campaign_id = ? ORDER BY created_at DESC LIMIT ?`
      )
        .bind(activeCampaign.id, limit)
        .all(),
      env.DB.prepare(
        `SELECT id, job_id, attempt_no, campaign_id, release_id, device_id,
                observed_package, observed_version_code, observed_version_name,
                outcome, evidence_status, rejection_reason,
                ram_pss_mb, ram_status, jank_pct, jank_status,
                crash_count, crash_status, anr_count, anr_status,
                manifest_sha256, started_at, completed_at
         FROM qa_runs WHERE campaign_id = ? ORDER BY started_at DESC LIMIT ?`
      )
        .bind(activeCampaign.id, limit)
        .all(),
      loadMergedHumanTestingData(env, activeCampaign.id, activePlan.target_testers, limit),
      env.DB.prepare(
        `SELECT id, source_type, order_id, plan_tier, plan_snapshot_id, testers_target, duration_days,
                buffer_days, terms_version, status, reason, created_at, updated_at
         FROM campaign_entitlements WHERE campaign_id = ? LIMIT 1`
      )
        .bind(activeCampaign.id)
        .first(),
    ]);
    honestReport = rep.ok ? rep : null;
    releases = relRes.results || [];
    qaJobs = jobRes.results || [];
    qaRuns = runRes.results || [];
    humanEnrollments = mergedHum.dashboardEnrollments || [];
    entitlement = entRow || null;
  }

  const [ordersRes, keysRes] = await Promise.all([
    env.DB.prepare(
      `SELECT id, campaign_id, plan_tier, plan_snapshot_id, terms_version,
              target_testers_snapshot, service_days_snapshot, buffer_days_snapshot,
              amount_usd, amount_cents, currency, provider, environment,
              status, lifecycle_state, fulfillment_state, checkout_url, review_reason, created_at, paid_at
       FROM payment_orders
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`
    )
      .bind(user.id, limit, offset)
      .all(),
    env.DB.prepare(
      `SELECT id, key_prefix, label, scopes_json, campaign_id, expires_at, revoked_at, last_used_at, created_at
       FROM api_keys
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`
    )
      .bind(user.id, limit, offset)
      .all(),
  ]);

  return {
    ok: true,
    status: 200,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      auth_provider: user.auth_provider,
      email_verified: Number(user.email_verified) === 1,
      role: user.role,
    },
    campaigns,
    active_campaign: activeCampaign,
    entitlement,
    releases,
    qa_jobs: qaJobs,
    qa_runs: qaRuns,
    human_tester_enrollments: humanEnrollments,
    human_enrollments: humanEnrollments,
    legacy_records: honestReport?.legacy_records?.legacy_daily_checkins || [],
    honest_report: honestReport,
    orders: ordersRes.results || [],
    api_keys: keysRes.results || [],
    pricing: PLAN_CATALOG_V12,
    pagination: {
      limit,
      offset,
      total: totalCampaigns,
      next_cursor: offset + campaigns.length < totalCampaigns ? String(offset + campaigns.length) : null,
    },
  };
}

/**
 * B05 — Paginated, redacted admin evidence & queue overview (strips secret hashes, password hashes, internal PII).
 */
export async function getAdminOverviewV12(env, queryParams = {}) {
  const { limit, offset } = parsePaginationParams(queryParams);
  const [campaignsRes, jobsRes, runsRes, devicesInv, auditRes, quarantineRes] = await Promise.all([
    env.DB.prepare(
      `SELECT c.id, c.user_id, c.app_package, c.app_name, c.version_name, c.version_code,
              c.plan_tier, c.payment_status, c.status, c.provenance, c.created_at, c.updated_at,
              ce.source_type AS entitlement_source, ce.status AS entitlement_status
       FROM campaigns c
       LEFT JOIN campaign_entitlements ce ON ce.campaign_id = c.id
       ORDER BY c.created_at DESC
       LIMIT ? OFFSET ?`
    )
      .bind(limit, offset)
      .all(),
    env.DB.prepare(
      `SELECT id, campaign_id, release_id, app_package, operation_type, status,
              assigned_device_id, attempt_no, max_attempts, leased_until, next_retry_at,
              last_error_code, last_error_message, created_at, updated_at, completed_at
       FROM qa_jobs
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`
    )
      .bind(limit, offset)
      .all(),
    env.DB.prepare(
      `SELECT id, job_id, attempt_no, campaign_id, release_id, device_id,
              observed_package, observed_version_code, outcome, evidence_status,
              rejection_reason, ram_pss_mb, ram_status, jank_pct, jank_status,
              crash_count, crash_status, anr_count, anr_status, manifest_sha256, started_at, completed_at
       FROM qa_runs
       ORDER BY started_at DESC
       LIMIT ? OFFSET ?`
    )
      .bind(limit, offset)
      .all(),
    getDeviceInventory(env, { limit, offset }),
    env.DB.prepare(
      `SELECT id, user_id, actor_type, event_type, target_id, metadata_json, request_id, outcome, created_at
       FROM audit_logs
       ORDER BY id DESC
       LIMIT ? OFFSET ?`
    )
      .bind(limit, offset)
      .all()
      .catch(() => ({ results: [] })),
    env.DB.prepare(
      `SELECT id, source_table, source_pk, anomaly_code, snapshot_redacted_json, quarantined_at
       FROM legacy_quarantine
       ORDER BY id DESC
       LIMIT ? OFFSET ?`
    )
      .bind(limit, offset)
      .all()
      .catch(() => ({ results: [] })),
  ]);

  const safeAudits = (auditRes.results || []).map((row) => ({
    ...row,
    metadata_json: redactTextDefenseInDepth(row.metadata_json),
  }));
  const safeQuarantine = (quarantineRes.results || []).map((row) => ({
    ...row,
    snapshot_redacted_json: redactTextDefenseInDepth(row.snapshot_redacted_json),
  }));

  return {
    ok: true,
    status: 200,
    campaigns: campaignsRes.results || [],
    qa_jobs: jobsRes.results || [],
    qa_runs: runsRes.results || [],
    devices: devicesInv.observed_devices,
    device_capacity: {
      active_approved_count: devicesInv.active_approved_count,
      total_registered_count: devicesInv.total_registered_count,
    },
    audit_logs: safeAudits,
    legacy_quarantine: safeQuarantine,
    pagination: { limit, offset },
  };
}

/**
 * S02 / B04 / E07 — Scoped CI status lookup returning honest evidence report instead of fabricated claims.
 */
export async function getCiStatusV12(env, apiKeyCtx, queryParams = {}) {
  if (!apiKeyCtx || !apiKeyCtx.user_id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Valid Developer API Key required." };
  }
  let scopes = [];
  if (Array.isArray(apiKeyCtx.scopes)) {
    scopes = apiKeyCtx.scopes;
  } else if (typeof apiKeyCtx.scopes_json === "string") {
    try {
      const parsed = JSON.parse(apiKeyCtx.scopes_json);
      if (Array.isArray(parsed)) scopes = parsed;
    } catch {
      scopes = [];
    }
  }
  if (!scopes.includes("ci:read") && !scopes.includes("ci:release")) {
    return { ok: false, status: 403, code: "INSUFFICIENT_SCOPE", error: "API key lacks 'ci:read' scope." };
  }
  if (apiKeyCtx.revoked_at) {
    return { ok: false, status: 401, code: "API_KEY_REVOKED", error: "API key has been revoked." };
  }
  if (apiKeyCtx.expires_at && Date.parse(apiKeyCtx.expires_at) <= Date.now()) {
    return { ok: false, status: 401, code: "API_KEY_EXPIRED", error: "API key has expired." };
  }

  const reqCampId = typeof queryParams.campaign_id === "string" ? queryParams.campaign_id.trim() : "";
  const reqPkg = typeof queryParams.app_package === "string" ? queryParams.app_package.trim() : "";

  if (apiKeyCtx.campaign_id && reqCampId && apiKeyCtx.campaign_id !== reqCampId) {
    return { ok: false, status: 403, code: "CAMPAIGN_SCOPE_MISMATCH", error: "API key scoped to another campaign." };
  }

  const targetCampId = reqCampId || apiKeyCtx.campaign_id || "";
  const camp = targetCampId
    ? await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? AND user_id = ? LIMIT 1")
        .bind(targetCampId, apiKeyCtx.user_id)
        .first()
    : await env.DB.prepare(
        "SELECT * FROM campaigns WHERE app_package = ? AND user_id = ? ORDER BY created_at DESC LIMIT 1"
      )
        .bind(reqPkg, apiKeyCtx.user_id)
        .first();

  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found for this API key." };
  }

  const report = await buildHonestEvidenceReport(env, camp.id);
  return {
    ok: true,
    status: 200,
    campaign: {
      id: camp.id,
      app_package: camp.app_package,
      app_name: camp.app_name,
      version_name: camp.version_name,
      version_code: camp.version_code,
      plan_tier: camp.plan_tier,
      payment_status: camp.payment_status,
      status: camp.status,
      onboarding_step: camp.onboarding_step,
    },
    qa_summary: report.ok ? report.qa_summary : null,
    honest_report: report.ok ? report : null,
  };
}

/**
 * QA-09 — Tenant-isolated customer artifact & evidence lookup (denies cross-tenant artifact reads).
 */
export async function getEvidenceArtifactForUser(env, user, artifactId) {
  if (!user || !user.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  if (Number(user.email_verified) !== 1) {
    return { ok: false, status: 403, code: "EMAIL_VERIFICATION_REQUIRED", error: "Email verification required." };
  }
  const cleanId = typeof artifactId === "string" ? artifactId.trim() : "";
  if (!cleanId) {
    return { ok: false, status: 400, code: "ARTIFACT_ID_REQUIRED", error: "artifact_id is required." };
  }
  const row = await env.DB.prepare(
    `SELECT a.id, a.run_id, a.kind, a.storage_ref, a.sha256, a.byte_size, a.redacted, a.created_at,
            r.campaign_id, r.release_id, r.outcome, r.evidence_status, r.rejection_reason,
            r.started_at, r.completed_at, c.user_id AS owner_id
     FROM qa_artifacts a
     JOIN qa_runs r ON r.id = a.run_id
     JOIN campaigns c ON c.id = r.campaign_id
     WHERE a.id = ?
     LIMIT 1`
  )
    .bind(cleanId)
    .first();

  if (!row || row.owner_id !== user.id) {
    return { ok: false, status: 404, code: "ARTIFACT_NOT_FOUND", error: "Artifact not found for this account." };
  }
  return {
    ok: true,
    status: 200,
    evidence: {
      id: row.id,
      subject_kind: "qa_run",
      subject_id: row.run_id,
      campaign_id: row.campaign_id,
      release_id: row.release_id || null,
      source_type: `automated_device_qa:${row.kind}`,
      observed_at: row.completed_at || row.started_at || row.created_at,
      received_at: row.created_at,
      verification_state: row.evidence_status || "not_measured",
      validation_reason: row.rejection_reason || null,
      artifact: {
        id: row.id,
        kind: row.kind,
        storage_ref: row.storage_ref,
        sha256: row.sha256,
        byte_size: row.byte_size,
        redacted: Number(row.redacted) === 1,
      },
      supersession: null,
    },
  };
}

/**
 * Operator evidence listing & non-destructive review (INV-08: never overwrites or deletes original run outcome).
 */
export async function listEvidenceForAdmin(env, queryParams = {}) {
  const { limit, offset } = parsePaginationParams(queryParams);
  const campaignId = typeof queryParams.campaign_id === "string" ? queryParams.campaign_id.trim() : "";
  const sql = campaignId
    ? `SELECT r.id AS run_id, r.campaign_id, r.release_id, r.device_id, r.outcome, r.evidence_status,
              r.rejection_reason, r.manifest_sha256, r.started_at, r.completed_at,
              a.id AS artifact_id, a.kind AS artifact_kind, a.storage_ref, a.sha256 AS artifact_sha256,
              a.byte_size, a.redacted, a.created_at AS artifact_created_at
       FROM qa_runs r
       LEFT JOIN qa_artifacts a ON a.run_id = r.id
       WHERE r.campaign_id = ?
       ORDER BY r.started_at DESC, r.id DESC
       LIMIT ? OFFSET ?`
    : `SELECT r.id AS run_id, r.campaign_id, r.release_id, r.device_id, r.outcome, r.evidence_status,
              r.rejection_reason, r.manifest_sha256, r.started_at, r.completed_at,
              a.id AS artifact_id, a.kind AS artifact_kind, a.storage_ref, a.sha256 AS artifact_sha256,
              a.byte_size, a.redacted, a.created_at AS artifact_created_at
       FROM qa_runs r
       LEFT JOIN qa_artifacts a ON a.run_id = r.id
       ORDER BY r.started_at DESC, r.id DESC
       LIMIT ? OFFSET ?`;

  const res = campaignId
    ? await env.DB.prepare(sql).bind(campaignId, limit, offset).all()
    : await env.DB.prepare(sql).bind(limit, offset).all();

  const items = (res.results || []).map((row) => ({
    id: row.artifact_id || row.run_id,
    subject_kind: row.artifact_id ? "qa_artifact" : "qa_run",
    subject_id: row.run_id,
    campaign_id: row.campaign_id,
    release_id: row.release_id || null,
    source_type: row.artifact_kind ? `automated_device_qa:${row.artifact_kind}` : "automated_device_qa",
    observed_at: row.completed_at || row.started_at || row.artifact_created_at || null,
    received_at: row.artifact_created_at || row.completed_at || row.started_at || null,
    verification_state: row.evidence_status || "not_measured",
    validation_reason: row.rejection_reason || null,
    outcome: row.outcome || "unknown",
    artifact_refs: row.artifact_id
      ? [
          {
            id: row.artifact_id,
            kind: row.artifact_kind,
            storage_ref: row.storage_ref,
            sha256: row.artifact_sha256,
            byte_size: row.byte_size,
            redacted: Number(row.redacted) === 1,
          },
        ]
      : [],
    supersession: null,
  }));

  return {
    ok: true,
    status: 200,
    evidence: items,
    pagination: {
      limit,
      offset,
      next_cursor: items.length === limit ? String(offset + items.length) : null,
    },
  };
}

export async function reviewEvidenceRecord(env, adminUser, input = {}, ctx = {}) {
  if (!adminUser || adminUser.role !== "admin") {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "Admin privileges required." };
  }
  if (input.outcome !== undefined || input.evidence_status !== undefined) {
    return {
      ok: false,
      status: 403,
      code: "EVIDENCE_IMMUTABLE",
      error: "Original QA run outcome and evidence_status cannot be overwritten; submit an append-only review decision instead.",
    };
  }
  const runId = typeof input.run_id === "string" ? input.run_id.trim() : "";
  const decision = typeof input.decision === "string" ? input.decision.trim().toLowerCase() : "";
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  const allowedDecisions = new Set(["reviewed_valid", "flagged_invalid", "needs_more_info"]);

  if (!runId) {
    return { ok: false, status: 400, code: "RUN_ID_REQUIRED", error: "run_id is required." };
  }
  if (!allowedDecisions.has(decision)) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_REVIEW_DECISION",
      error: "decision must be one of: reviewed_valid, flagged_invalid, needs_more_info.",
    };
  }
  if (reason.length < 5 || reason.length > 500) {
    return { ok: false, status: 422, code: "REVIEW_REASON_REQUIRED", error: "Audit reason (5-500 chars) is required." };
  }

  const run = await env.DB.prepare("SELECT id, campaign_id, outcome, evidence_status FROM qa_runs WHERE id = ? LIMIT 1")
    .bind(runId)
    .first();
  if (!run) {
    return { ok: false, status: 404, code: "EVIDENCE_NOT_FOUND", error: "QA run evidence record not found." };
  }

  // INV-08: Append-only audit review — NEVER overwrite or delete the original run outcome or promote legacy rows!
  if (run.evidence_status === "legacy_unverified" && decision === "reviewed_valid") {
    return {
      ok: false,
      status: 409,
      code: "LEGACY_PROMOTION_FORBIDDEN",
      error: "Legacy unverified evidence cannot be promoted to verified via review without independent artifact proof.",
    };
  }

  const reviewedAt = nowIso();
  const reviewId = randomId("evr_", 10);
  await writeAuditSafe(env, {
    userId: adminUser.id,
    actorType: "admin",
    eventType: "evidence.reviewed",
    targetId: run.id,
    ipAddress: ctx.clientIp,
    requestId: ctx.requestId,
    outcome: "success",
    metadata: {
      review_id: reviewId,
      campaign_id: run.campaign_id,
      decision,
      reason,
      original_outcome: run.outcome,
      original_evidence_status: run.evidence_status,
      reviewed_at: reviewedAt,
    },
  });

  return {
    ok: true,
    status: 201,
    review_id: reviewId,
    run_id: run.id,
    campaign_id: run.campaign_id,
    decision,
    reason,
    original_outcome_preserved: run.outcome,
    original_evidence_status_preserved: run.evidence_status,
    reviewed_at: reviewedAt,
  };
}

// ============================================================================
// Wave 2: Campaign Tester Access Brief (AES-256-GCM Encrypted at Rest)
// ============================================================================

const VALID_BRIEF_PRICING_TYPES = new Set(["free", "paid", "freemium_paywall"]);
const VALID_BRIEF_LOGIN_TYPES = new Set([
  "none",
  "email_password",
  "google_signin",
  "phone_otp",
  "magic_link",
  "invite_code",
  "other",
]);

function normalizeBriefPricingType(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === "") return "free";
  const clean = String(raw).trim().toLowerCase();
  if (clean === "paid_promo_codes" || clean === "paid_with_promo") return "paid";
  return VALID_BRIEF_PRICING_TYPES.has(clean) ? clean : null;
}

function normalizeBriefLoginType(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === "") return "none";
  const clean = String(raw).trim().toLowerCase();
  if (clean === "phone_sms_otp") return "phone_otp";
  return VALID_BRIEF_LOGIN_TYPES.has(clean) ? clean : null;
}

function normalizeBriefPromoCodes(raw) {
  if (raw === undefined) return { provided: false, codes: null };
  if (raw === null || raw === "") return { provided: true, codes: [] };
  let rawArr = [];
  if (Array.isArray(raw)) {
    rawArr = raw;
  } else if (typeof raw === "string") {
    rawArr = raw.split(/[\r\n,;]+/);
  } else {
    return { provided: true, error: "promo_codes must be an array of strings or newline-separated text." };
  }
  const seen = new Set();
  const out = [];
  for (const item of rawArr) {
    const code = String(item || "").trim();
    if (!code) continue;
    if (code.length > 64) {
      return { provided: true, error: "Each promo code must be 64 characters or fewer." };
    }
    if (!seen.has(code)) {
      seen.add(code);
      out.push(code);
    }
    if (out.length >= 100) break;
  }
  return { provided: true, codes: out };
}

function buildSafeRedactedPreview(text, maxLen = 160) {
  const clean = String(text || "").trim();
  if (!clean) return null;
  const masked = clean
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[redacted-email]")
    .replace(/(password|passcode|pin|otp|secret|token|code)\s*[:=]\s*\S+/gi, "$1=[redacted]");
  return redactString(masked, maxLen);
}

function hasVaultMasterKey(env) {
  const rawMaster = String(env?.QA_VAULT_MASTER_KEY || env?.WORKER_HMAC_SECRET || "").trim();
  return rawMaster.length >= 16;
}

function buildBriefFieldAad(campaignId, fieldName) {
  return `brief:${campaignId}|field:${fieldName}`;
}

async function formatCampaignTesterBriefDto(env, row) {
  if (!row) return null;
  let decryptedAccessNotes = null;
  let decryptedPromoCodes = [];

  if (row.access_notes_cipher_b64 && row.access_notes_iv_b64) {
    try {
      const dec = await decryptCredentialPayload(
        env,
        { ciphertext_b64: row.access_notes_cipher_b64, iv_b64: row.access_notes_iv_b64, key_version: 1 },
        { aad: buildBriefFieldAad(row.campaign_id, "access_notes") }
      );
      if (typeof dec?.access_notes === "string") {
        decryptedAccessNotes = dec.access_notes;
      }
    } catch {
      decryptedAccessNotes = row.access_notes_preview || null;
    }
  } else if (row.access_notes_preview) {
    decryptedAccessNotes = row.access_notes_preview;
  }

  if (row.promo_codes_cipher_b64 && row.promo_codes_iv_b64) {
    try {
      const dec = await decryptCredentialPayload(
        env,
        { ciphertext_b64: row.promo_codes_cipher_b64, iv_b64: row.promo_codes_iv_b64, key_version: 1 },
        { aad: buildBriefFieldAad(row.campaign_id, "promo_codes") }
      );
      if (Array.isArray(dec?.promo_codes)) {
        decryptedPromoCodes = dec.promo_codes.map((c) => String(c));
      }
    } catch {
      decryptedPromoCodes = [];
    }
  }

  const pricingType = row.app_pricing_type || "free";
  const loginType = row.login_type || "none";
  const releaseNotes = row.release_notes_for_testers || null;

  return {
    campaign_id: row.campaign_id,
    app_pricing_type: pricingType,
    app_pricing: pricingType === "paid" ? "paid_promo_codes" : pricingType,
    login_type: loginType,
    login_method: loginType === "phone_otp" ? "phone_sms_otp" : loginType,
    has_access_notes: Boolean(row.access_notes_cipher_b64 || row.access_notes_preview),
    access_notes_encrypted: Boolean(row.access_notes_cipher_b64 && row.access_notes_iv_b64),
    access_notes_preview: row.access_notes_preview || null,
    access_notes: decryptedAccessNotes,
    demo_instructions: decryptedAccessNotes || "",
    has_promo_codes: Number(row.promo_codes_count || 0) > 0,
    promo_codes_encrypted: Boolean(row.promo_codes_cipher_b64 && row.promo_codes_iv_b64),
    promo_codes_count: Number(row.promo_codes_count || 0),
    promo_codes: decryptedPromoCodes,
    promo_codes_text: decryptedPromoCodes.join("\n"),
    release_notes_for_testers: releaseNotes,
    release_notes: releaseNotes || "",
    updated_by: row.updated_by || null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/**
 * Retrieve a campaign's tester access brief (strictly owner or verified admin).
 * Decrypts AES-256-GCM access notes & promo codes on authorized reads; NEVER returns raw ciphertext/IVs.
 */
export async function getCampaignTesterBrief(env, actorUser, campaignId) {
  if (!actorUser || !actorUser.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  const cleanCampId = typeof campaignId === "string" ? campaignId.trim() : "";
  if (!cleanCampId) {
    return { ok: false, status: 400, code: "CAMPAIGN_ID_REQUIRED", error: "campaign_id is required." };
  }
  const camp = await env.DB.prepare("SELECT id, user_id FROM campaigns WHERE id = ? LIMIT 1")
    .bind(cleanCampId)
    .first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }
  if (actorUser.role !== "admin" && camp.user_id !== actorUser.id) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "You do not own this campaign." };
  }

  let row = null;
  try {
    row = await env.DB.prepare("SELECT * FROM campaign_tester_briefs WHERE campaign_id = ? LIMIT 1")
      .bind(camp.id)
      .first();
  } catch {
    // Graceful fallback on minimal pre-0012 fixtures
    return { ok: true, status: 200, campaign_id: camp.id, tester_brief: null, brief: null };
  }

  const dto = await formatCampaignTesterBriefDto(env, row);
  return {
    ok: true,
    status: 200,
    campaign_id: camp.id,
    tester_brief: dto,
    brief: dto,
  };
}

/**
 * Create or update a campaign's tester access brief (strictly owner or admin).
 * Encrypts sensitive `access_notes` and `promo_codes` at rest using AES-256-GCM when a vault master
 * key is configured, falling back safely to redacted previews (zero plaintext secrets) in minimal fixtures.
 */
export async function upsertCampaignTesterBrief(
  env,
  actorUser,
  campaignId,
  body = {},
  { clientIp = "0.0.0.0", requestId = null } = {}
) {
  if (!actorUser || !actorUser.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  const cleanCampId = typeof campaignId === "string" ? campaignId.trim() : "";
  if (!cleanCampId) {
    return { ok: false, status: 400, code: "CAMPAIGN_ID_REQUIRED", error: "campaign_id is required." };
  }
  const camp = await env.DB.prepare("SELECT id, user_id FROM campaigns WHERE id = ? LIMIT 1")
    .bind(cleanCampId)
    .first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }
  if (actorUser.role !== "admin" && camp.user_id !== actorUser.id) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "You do not own this campaign." };
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, status: 400, code: "INVALID_BODY", error: "Request body must be a JSON object." };
  }

  let existing = null;
  try {
    existing = await env.DB.prepare("SELECT * FROM campaign_tester_briefs WHERE campaign_id = ? LIMIT 1")
      .bind(camp.id)
      .first();
  } catch {
    return {
      ok: false,
      status: 503,
      code: "TESTER_BRIEFS_UNAVAILABLE",
      error: "campaign_tester_briefs table is not available; apply migration 0012 first.",
    };
  }

  const rawPricing = body.app_pricing_type !== undefined ? body.app_pricing_type : body.app_pricing;
  const appPricingType =
    rawPricing !== undefined
      ? normalizeBriefPricingType(rawPricing)
      : existing?.app_pricing_type || "free";
  if (!appPricingType) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_APP_PRICING_TYPE",
      error: "app_pricing_type must be one of: free, paid, freemium_paywall.",
    };
  }

  const rawLogin = body.login_type !== undefined ? body.login_type : body.login_method;
  const loginType =
    rawLogin !== undefined ? normalizeBriefLoginType(rawLogin) : existing?.login_type || "none";
  if (!loginType) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_LOGIN_TYPE",
      error: "login_type must be one of: none, email_password, google_signin, phone_otp, magic_link, invite_code, other.",
    };
  }

  const vaultConfigured = hasVaultMasterKey(env);

  // Access notes / demo instructions
  const accessNotesProvided = body.access_notes !== undefined || body.demo_instructions !== undefined;
  let accessNotesCipher = existing?.access_notes_cipher_b64 ?? null;
  let accessNotesIv = existing?.access_notes_iv_b64 ?? null;
  let accessNotesPreview = existing?.access_notes_preview ?? null;

  if (accessNotesProvided) {
    const rawAccess = body.access_notes !== undefined ? body.access_notes : body.demo_instructions;
    const cleanAccess = typeof rawAccess === "string" ? rawAccess.trim().slice(0, 4000) : "";
    if (!cleanAccess) {
      accessNotesCipher = null;
      accessNotesIv = null;
      accessNotesPreview = null;
    } else if (vaultConfigured) {
      const enc = await encryptCredentialPayload(
        env,
        { access_notes: cleanAccess },
        { keyVersion: 1, aad: buildBriefFieldAad(camp.id, "access_notes") }
      );
      accessNotesCipher = enc.ciphertext_b64;
      accessNotesIv = enc.iv_b64;
      accessNotesPreview = `Encrypted tester access instructions (${cleanAccess.length} chars)`;
    } else {
      accessNotesCipher = null;
      accessNotesIv = null;
      accessNotesPreview = buildSafeRedactedPreview(cleanAccess, 160);
    }
  }

  // Promo codes for paid/paywalled apps
  const promoNorm = normalizeBriefPromoCodes(body.promo_codes);
  if (promoNorm.error) {
    return { ok: false, status: 422, code: "INVALID_PROMO_CODES", error: promoNorm.error };
  }
  let promoCipher = existing?.promo_codes_cipher_b64 ?? null;
  let promoIv = existing?.promo_codes_iv_b64 ?? null;
  let promoCount = Number(existing?.promo_codes_count || 0);

  if (promoNorm.provided) {
    const codes = promoNorm.codes || [];
    promoCount = codes.length;
    if (codes.length === 0) {
      promoCipher = null;
      promoIv = null;
    } else if (vaultConfigured) {
      const enc = await encryptCredentialPayload(
        env,
        { promo_codes: codes },
        { keyVersion: 1, aad: buildBriefFieldAad(camp.id, "promo_codes") }
      );
      promoCipher = enc.ciphertext_b64;
      promoIv = enc.iv_b64;
    } else {
      // Never persist plaintext promo codes in D1 when vault master key is unconfigured
      promoCipher = null;
      promoIv = null;
    }
  }

  // Release notes / testing focus (non-secret)
  const releaseNotesProvided =
    body.release_notes_for_testers !== undefined ||
    body.release_notes !== undefined ||
    body.testing_focus !== undefined;
  let releaseNotesForTesters = existing?.release_notes_for_testers ?? null;
  if (releaseNotesProvided) {
    const baseNotesRaw =
      body.release_notes_for_testers !== undefined ? body.release_notes_for_testers : body.release_notes;
    const baseNotes = typeof baseNotesRaw === "string" ? baseNotesRaw.trim() : "";
    const focus = typeof body.testing_focus === "string" ? body.testing_focus.trim() : "";
    const combined =
      baseNotes && focus ? `${baseNotes}\n\nTesting focus: ${focus}` : baseNotes || focus;
    releaseNotesForTesters = combined ? combined.slice(0, 4000) : null;
  }

  const ts = nowIso();
  await env.DB.prepare(
    `INSERT INTO campaign_tester_briefs (
       campaign_id, app_pricing_type, login_type,
       access_notes_cipher_b64, access_notes_iv_b64, access_notes_preview,
       promo_codes_cipher_b64, promo_codes_iv_b64, promo_codes_count,
       release_notes_for_testers, updated_by, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(campaign_id) DO UPDATE SET
       app_pricing_type = excluded.app_pricing_type,
       login_type = excluded.login_type,
       access_notes_cipher_b64 = excluded.access_notes_cipher_b64,
       access_notes_iv_b64 = excluded.access_notes_iv_b64,
       access_notes_preview = excluded.access_notes_preview,
       promo_codes_cipher_b64 = excluded.promo_codes_cipher_b64,
       promo_codes_iv_b64 = excluded.promo_codes_iv_b64,
       promo_codes_count = excluded.promo_codes_count,
       release_notes_for_testers = excluded.release_notes_for_testers,
       updated_by = excluded.updated_by,
       updated_at = excluded.updated_at`
  )
    .bind(
      camp.id,
      appPricingType,
      loginType,
      accessNotesCipher,
      accessNotesIv,
      accessNotesPreview,
      promoCipher,
      promoIv,
      promoCount,
      releaseNotesForTesters,
      actorUser.id,
      ts,
      ts
    )
    .run();

  const savedRow = await env.DB.prepare("SELECT * FROM campaign_tester_briefs WHERE campaign_id = ? LIMIT 1")
    .bind(camp.id)
    .first();

  await writeAuditSafe(env, {
    userId: actorUser.id,
    actorType: actorUser.role === "admin" ? "admin" : "user",
    eventType: "campaign.tester_brief_upserted",
    targetId: camp.id,
    ipAddress: clientIp,
    requestId,
    outcome: "success",
    metadata: {
      app_pricing_type: appPricingType,
      login_type: loginType,
      promo_codes_count: promoCount,
      has_access_notes: Boolean(accessNotesCipher || accessNotesPreview),
      encrypted_at_rest: Boolean(vaultConfigured),
    },
  });

  const dto = await formatCampaignTesterBriefDto(env, savedRow);
  return {
    ok: true,
    status: existing ? 200 : 201,
    campaign_id: camp.id,
    tester_brief: dto,
    brief: dto,
  };
}

