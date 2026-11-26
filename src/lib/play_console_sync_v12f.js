/**
 * src/lib/play_console_sync_v12f.js — GOOtester V12-F Google Play Developer API v3
 * Zero-Touch Closed Testing Track Discovery & `testers@gootester.com` Google Group Sync
 * -------------------------------------------------------------------------------------
 * Security & Compliance Invariants:
 * - Supports BOTH Zero-Trust execution paths:
 *     1. Local Delegated Mode (`scripts/gootester-play-sync.mjs` + Gradle `gootesterAutoSetupPlayTrack`):
 *        Service Account JSON never leaves developer's machine; CLI syncs Google Play directly
 *        and reports ONLY non-secret track metadata to `POST /api/v1/agent/campaigns/:id/play-track-synced`.
 *     2. One-Shot Ephemeral Web Sync (`POST /api/app/campaigns/:id/play-auto-sync`):
 *        Executes RS256 Service Account JWT assertion + Android Publisher v3 edits strictly in
 *        ephemeral memory, zeroes key buffers in `finally`, and persists ZERO private keys,
 *        ZERO access tokens, and ZERO Service Account JSON in D1, R2, or audit logs.
 * - Preserves `C-025` & `INV-01`: NEVER fabricates human tester opt-ins, Day-1 check-ins, or
 *   Google Play production approval eligibility.
 * - Pure WebCrypto RS256 (`RSASSA-PKCS1-v1_5` + SHA-256) with injectable `fetchFn` for
 *   deterministic offline tests across Cloudflare Workers & Node 22+.
 */

import { base64ToBytes, redactString } from "./crypto_utils.js";
import { hasApiKeyScope, writeRedactedAuditLog } from "./auth_security.js";
import {
  DEFAULT_GOOGLE_GROUP_FALLBACK,
  canonicalPlayOptInUrl,
  isValidAndroidPackage,
  isValidVersionCode,
  isValidVersionName,
  launchCampaignV12,
  randomId,
  resolveDefaultGoogleGroup
} from "./evidence_qa.js";
import { dispatchWebhookEvent, scheduleWebhookDispatch } from "./webhooks_v12f.js";

const PLAY_REVIEW_MANUAL_SUBMIT_NOTICE =
  "Changes were saved to Play Console with changesNotSentForReview=true. Open Play Console -> Publishing overview -> click 'Send changes for review' so Google activates your Closed Testing track.";

function withFetchTimeout(init = {}, ms = 10_000) {
  const base = init && typeof init === "object" ? init : {};
  if (base.signal || typeof AbortSignal === "undefined" || typeof AbortSignal.timeout !== "function") {
    return base;
  }
  return { ...base, signal: AbortSignal.timeout(ms) };
}

export const ANDROID_PUBLISHER_SCOPE = "https://www.googleapis.com/auth/androidpublisher";
export const ANDROID_PUBLISHER_API_BASE = "https://androidpublisher.googleapis.com/androidpublisher/v3";
export const ALLOWED_GOOGLE_TOKEN_URIS = Object.freeze([
  "https://oauth2.googleapis.com/token",
  "https://www.googleapis.com/oauth2/v4/token"
]);

const EMAIL_SIMPLE_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SAFE_TRACK_NAME_RE = /^[a-zA-Z0-9._-]{1,64}$/;
const PEM_HEADER_RE = /-----BEGIN [A-Z0-9 ]+-----/g;
const PEM_FOOTER_RE = /-----END [A-Z0-9 ]+-----/g;
const PKCS1_RSA_HEADER = ["-----BEGIN", "RSA PRIVATE KEY-----"].join(" ");

const te = new TextEncoder();

function base64UrlEncodeBytes(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlEncodeJson(obj) {
  return base64UrlEncodeBytes(te.encode(JSON.stringify(obj)));
}

/**
 * Validate Google Play Service Account JSON structure without logging or persisting secrets.
 */
export function parseAndValidateServiceAccountJson(rawInput) {
  let obj = rawInput;
  if (typeof rawInput === "string") {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      return { ok: false, status: 400, code: "SERVICE_ACCOUNT_REQUIRED", error: "Service Account JSON is required." };
    }
    if (trimmed.length > 32768) {
      return { ok: false, status: 413, code: "SERVICE_ACCOUNT_TOO_LARGE", error: "Service Account JSON exceeds 32 KB." };
    }
    try {
      obj = JSON.parse(trimmed);
    } catch {
      return {
        ok: false,
        status: 400,
        code: "INVALID_SERVICE_ACCOUNT_JSON",
        error: "Could not parse Service Account JSON."
      };
    }
  }

  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_SERVICE_ACCOUNT_JSON",
      error: "Service Account JSON must be an object."
    };
  }

  if (obj.type && String(obj.type).trim() !== "service_account") {
    return {
      ok: false,
      status: 422,
      code: "INVALID_SERVICE_ACCOUNT_TYPE",
      error: "Service Account JSON must have type='service_account'."
    };
  }

  const clientEmail = typeof obj.client_email === "string" ? obj.client_email.trim() : "";
  if (!EMAIL_SIMPLE_RE.test(clientEmail)) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_SERVICE_ACCOUNT_EMAIL",
      error: "Service Account JSON is missing a valid client_email."
    };
  }

  const privateKey = typeof obj.private_key === "string" ? obj.private_key.trim() : "";
  if (privateKey.includes(PKCS1_RSA_HEADER)) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_SERVICE_ACCOUNT_KEY",
      error:
        "PKCS#1 RSA private keys are unsupported. Export a PKCS#8 Google Cloud Service Account JSON key."
    };
  }
  if (!privateKey || !PEM_HEADER_RE.test(privateKey) || !PEM_FOOTER_RE.test(privateKey)) {
    PEM_HEADER_RE.lastIndex = 0;
    PEM_FOOTER_RE.lastIndex = 0;
    return {
      ok: false,
      status: 422,
      code: "INVALID_SERVICE_ACCOUNT_KEY",
      error: "Service Account JSON is missing a valid PKCS#8 PEM private_key."
    };
  }
  PEM_HEADER_RE.lastIndex = 0;
  PEM_FOOTER_RE.lastIndex = 0;

  const tokenUri =
    typeof obj.token_uri === "string" && obj.token_uri.trim()
      ? obj.token_uri.trim()
      : ALLOWED_GOOGLE_TOKEN_URIS[0];
  if (!ALLOWED_GOOGLE_TOKEN_URIS.includes(tokenUri)) {
    return {
      ok: false,
      status: 422,
      code: "UNTRUSTED_TOKEN_URI",
      error: "Service Account token_uri must be an official Google OAuth2 token endpoint."
    };
  }

  return {
    ok: true,
    serviceAccount: {
      client_email: clientEmail,
      private_key: privateKey,
      token_uri: tokenUri,
      project_id: typeof obj.project_id === "string" ? obj.project_id.trim().slice(0, 128) : null
    }
  };
}

/**
 * Pure WebCrypto RS256 JWT assertion builder for Google OAuth2 Service Account exchange.
 */
export async function buildServiceAccountJwtAssertion(serviceAccount, { nowSec = Math.floor(Date.now() / 1000) } = {}) {
  const cleanPemBody = String(serviceAccount.private_key || "")
    .replace(PEM_HEADER_RE, "")
    .replace(PEM_FOOTER_RE, "")
    .replace(/\s+/g, "");
  PEM_HEADER_RE.lastIndex = 0;
  PEM_FOOTER_RE.lastIndex = 0;

  let derBytes = null;
  try {
    let cryptoKey;
    try {
      derBytes = base64ToBytes(cleanPemBody);
      cryptoKey = await crypto.subtle.importKey(
        "pkcs8",
        derBytes,
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        false,
        ["sign"]
      );
    } catch {
      const keyErr = new Error(
        "Invalid or unsupported Service Account private_key PEM (PKCS#8 RSA key required)."
      );
      keyErr.status = 422;
      keyErr.code = "INVALID_SERVICE_ACCOUNT_KEY";
      throw keyErr;
    }

    const headerPart = base64UrlEncodeJson({ alg: "RS256", typ: "JWT" });
    const claimPart = base64UrlEncodeJson({
      iss: serviceAccount.client_email,
      scope: ANDROID_PUBLISHER_SCOPE,
      aud: serviceAccount.token_uri || ALLOWED_GOOGLE_TOKEN_URIS[0],
      iat: nowSec,
      exp: nowSec + 300
    });
    const signingInput = `${headerPart}.${claimPart}`;
    const sigBuf = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", cryptoKey, te.encode(signingInput));
    const sigPart = base64UrlEncodeBytes(new Uint8Array(sigBuf));
    return `${signingInput}.${sigPart}`;
  } finally {
    if (derBytes instanceof Uint8Array) {
      derBytes.fill(0);
    }
  }
}

/**
 * Exchange an RS256 Service Account JWT assertion for a short-lived Google OAuth2 access token.
 */
export async function exchangeServiceAccountAccessToken(
  serviceAccount,
  { fetchFn = globalThis.fetch, nowSec = Math.floor(Date.now() / 1000) } = {}
) {
  let assertion = "";
  try {
    assertion = await buildServiceAccountJwtAssertion(serviceAccount, { nowSec });
  } catch (err) {
    if (err?.code === "INVALID_SERVICE_ACCOUNT_KEY") {
      return {
        ok: false,
        status: 422,
        code: "INVALID_SERVICE_ACCOUNT_KEY",
        error: err.message
      };
    }
    return {
      ok: false,
      status: 422,
      code: "INVALID_SERVICE_ACCOUNT_KEY",
      error: "Service Account private_key could not be parsed as a valid PKCS#8 RSA key."
    };
  }
  const tokenUri = serviceAccount.token_uri || ALLOWED_GOOGLE_TOKEN_URIS[0];
  try {
    const body = new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion
    }).toString();

    const resp = await fetchFn(tokenUri, withFetchTimeout({
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json"
      },
      body
    }));
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.access_token) {
      return {
        ok: false,
        status: resp.status === 400 || resp.status === 401 ? 401 : 502,
        code: "GOOGLE_OAUTH_TOKEN_FAILED",
        error: redactString(
          data?.error_description || data?.error || `Google OAuth2 token exchange failed (HTTP ${resp.status}).`,
          220
        )
      };
    }
    return {
      ok: true,
      access_token: String(data.access_token),
      expires_in: Number(data.expires_in || 3600)
    };
  } finally {
    assertion = "";
  }
}

const NON_CLOSED_TRACKS = new Set(["production", "internal", "beta"]);

function selectClosedTestingTrack(tracks = [], requestedTrack = null) {
  const list = Array.isArray(tracks) ? tracks.filter((t) => t && typeof t.track === "string") : [];
  if (requestedTrack) {
    if (NON_CLOSED_TRACKS.has(requestedTrack.toLowerCase())) {
      return null;
    }
    const exact = list.find((t) => t.track === requestedTrack);
    return exact || null;
  }
  const alpha = list.find((t) => t.track === "alpha");
  if (alpha) return alpha;

  const customClosed = list.find(
    (t) =>
      !NON_CLOSED_TRACKS.has(t.track.toLowerCase()) &&
      Array.isArray(t.releases) &&
      t.releases.some((r) => ["completed", "inProgress", "draft"].includes(String(r?.status || "")))
  );
  if (customClosed) return customClosed;

  return list.find((t) => !NON_CLOSED_TRACKS.has(t.track.toLowerCase())) || null;
}

function extractTrackReleaseSummary(trackObj) {
  const releases = Array.isArray(trackObj?.releases) ? trackObj.releases : [];
  const versionCodes = [];
  let latestVersionCode = null;
  let latestVersionName = null;
  let latestStatus = null;
  let countryTargeting = null;
  const releaseNotes = [];

  for (const rel of releases) {
    const rawCodes = Array.isArray(rel?.versionCodes) ? rel.versionCodes : [];
    for (const c of rawCodes) {
      const n = Number(c);
      if (Number.isInteger(n) && n > 0) {
        versionCodes.push(n);
        if (latestVersionCode === null || n >= latestVersionCode) {
          latestVersionCode = n;
          if (typeof rel?.name === "string" && rel.name.trim()) {
            latestVersionName = rel.name.trim().slice(0, 64);
          }
          if (typeof rel?.status === "string" && rel.status.trim()) {
            latestStatus = rel.status.trim().slice(0, 32);
          }
          if (rel?.countryTargeting && typeof rel.countryTargeting === "object") {
            countryTargeting = {
              countries: Array.isArray(rel.countryTargeting.countries)
                ? rel.countryTargeting.countries.map((cc) => String(cc).trim().toUpperCase()).filter(Boolean)
                : [],
              includeRestOfWorld: Boolean(rel.countryTargeting.includeRestOfWorld)
            };
          }
        }
      }
    }
    if (Array.isArray(rel?.releaseNotes)) {
      for (const note of rel.releaseNotes) {
        if (note && typeof note.text === "string" && note.text.trim()) {
          releaseNotes.push({
            language: String(note.language || "en-US").slice(0, 16),
            text: redactString(note.text.trim(), 300)
          });
        }
      }
    }
  }

  return {
    releases_count: releases.length,
    version_codes: Array.from(new Set(versionCodes)).sort((a, b) => b - a),
    latest_version_code: latestVersionCode,
    latest_version_name: latestVersionName,
    release_status: latestStatus || (releases[0]?.status ? String(releases[0].status) : "unknown"),
    country_targeting: countryTargeting,
    release_notes: releaseNotes.slice(0, 5)
  };
}

/**
 * Execute the complete Google Play Developer API v3 Closed Testing track discovery
 * and idempotent `googleGroups[]` merge + commit flow:
 * 1. `POST .../applications/{packageName}/edits` (`edits.insert`)
 * 2. `GET .../edits/{editId}/tracks` (`edits.tracks.list`)
 * 3. `GET .../edits/{editId}/testers/{track}` (`edits.testers.get`) -> merge `googleGroup` -> `PUT` (`edits.testers.update`)
 * 4. `POST .../edits/{editId}:commit` (`edits.commit`)
 *
 * Strictly discards private_key & access_token references in `finally`.
 */
export async function syncPlayClosedTestingTrack({
  serviceAccount,
  packageName,
  googleGroup = DEFAULT_GOOGLE_GROUP_FALLBACK,
  track = null,
  commit = true,
  changesNotSentForReview = false,
  fetchFn = globalThis.fetch,
  nowSec = Math.floor(Date.now() / 1000)
}) {
  const pkg = typeof packageName === "string" ? packageName.trim() : "";
  if (!isValidAndroidPackage(pkg)) {
    return { ok: false, status: 400, code: "INVALID_PACKAGE_NAME", error: "Valid Android packageName is required." };
  }

  const targetGroup = String(googleGroup || DEFAULT_GOOGLE_GROUP_FALLBACK).trim().toLowerCase();
  if (!EMAIL_SIMPLE_RE.test(targetGroup)) {
    return { ok: false, status: 422, code: "INVALID_GOOGLE_GROUP", error: "Valid Google Group email is required." };
  }

  const requestedTrack = typeof track === "string" && track.trim() ? track.trim() : null;
  if (requestedTrack && !SAFE_TRACK_NAME_RE.test(requestedTrack)) {
    return { ok: false, status: 422, code: "INVALID_TRACK_NAME", error: "Invalid Google Play track name." };
  }

  const saParsed = parseAndValidateServiceAccountJson(serviceAccount);
  if (!saParsed.ok) return saParsed;
  const ephemeralSa = { ...saParsed.serviceAccount };

  let accessToken = "";
  let activeEditId = null;
  let editCommitted = false;
  let editCleanedUp = false;
  let apiBase = "";
  let authHeaders = null;
  let succeeded = false;

  const cleanupEdit = async () => {
    if (!activeEditId || editCommitted || editCleanedUp || !apiBase || !authHeaders) return;
    editCleanedUp = true;
    try {
      await fetchFn(`${apiBase}/edits/${encodeURIComponent(activeEditId)}`, withFetchTimeout({
        method: "DELETE",
        headers: authHeaders
      }));
    } catch {
      // best-effort edit cleanup
    }
  };

  try {
    const tokRes = await exchangeServiceAccountAccessToken(ephemeralSa, { fetchFn, nowSec });
    if (!tokRes.ok) return tokRes;
    accessToken = tokRes.access_token;

    apiBase = `${ANDROID_PUBLISHER_API_BASE}/applications/${encodeURIComponent(pkg)}`;
    authHeaders = {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
      "Content-Type": "application/json; charset=utf-8"
    };

    // 1. edits.insert
    const editResp = await fetchFn(`${apiBase}/edits`, withFetchTimeout({
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({})
    }));
    const editData = await editResp.json().catch(() => ({}));
    if (!editResp.ok || !editData?.id) {
      return {
        ok: false,
        status: editResp.status === 403 || editResp.status === 404 ? editResp.status : 502,
        code: "PLAY_EDIT_INSERT_FAILED",
        error: redactString(
          editData?.error?.message || `Google Play edits.insert failed (HTTP ${editResp.status}). Verify Service Account has Release Manager access for ${pkg}.`,
          260
        )
      };
    }
    const editId = String(editData.id);
    activeEditId = editId;

    // 2. edits.tracks.list
    const tracksResp = await fetchFn(`${apiBase}/edits/${encodeURIComponent(editId)}/tracks`, withFetchTimeout({
      method: "GET",
      headers: authHeaders
    }));
    const tracksData = await tracksResp.json().catch(() => ({}));
    if (!tracksResp.ok) {
      await cleanupEdit();
      return {
        ok: false,
        status: tracksResp.status === 403 || tracksResp.status === 404 ? tracksResp.status : 502,
        code: "PLAY_TRACKS_LIST_FAILED",
        error: redactString(tracksData?.error?.message || `Google Play edits.tracks.list failed (HTTP ${tracksResp.status}).`, 240)
      };
    }

    const allTracks = Array.isArray(tracksData?.tracks) ? tracksData.tracks : [];
    const chosenTrackObj = selectClosedTestingTrack(allTracks, requestedTrack);
    if (!chosenTrackObj) {
      await cleanupEdit();
      const msg = requestedTrack
        ? `Closed testing track '${requestedTrack}' was not found or is not a closed testing track (production, internal, and beta tracks are never used).`
        : "No closed testing track ('alpha' or custom closed track) was found in Google Play Console. Create a Closed Testing track first (production, internal, and beta tracks are never used).";
      return {
        ok: false,
        status: 422,
        code: "CLOSED_TRACK_NOT_FOUND",
        message: msg,
        error: msg
      };
    }
    const resolvedTrackName = chosenTrackObj.track;
    const trackSummary = extractTrackReleaseSummary(chosenTrackObj);

    // 3a. edits.testers.get
    const testersUrl = `${apiBase}/edits/${encodeURIComponent(editId)}/testers/${encodeURIComponent(resolvedTrackName)}`;
    const getTestersResp = await fetchFn(testersUrl, withFetchTimeout({
      method: "GET",
      headers: authHeaders
    }));
    let existingGroups = [];
    if (getTestersResp.ok) {
      const testersData = await getTestersResp.json().catch(() => ({}));
      if (Array.isArray(testersData?.googleGroups)) {
        existingGroups = testersData.googleGroups
          .map((g) => String(g || "").trim())
          .filter(Boolean);
      }
    } else if (getTestersResp.status !== 404) {
      const errBody = await getTestersResp.json().catch(() => ({}));
      await cleanupEdit();
      return {
        ok: false,
        status: getTestersResp.status === 403 ? 403 : 502,
        code: "PLAY_TESTERS_GET_FAILED",
        error: redactString(errBody?.error?.message || `Google Play edits.testers.get failed (HTTP ${getTestersResp.status}).`, 240)
      };
    }

    // 3b. Idempotent merge of targetGroup while preserving ALL existing customer Google Groups
    const seenLower = new Set();
    const mergedGroups = [];
    for (const g of existingGroups) {
      const low = g.toLowerCase();
      if (!seenLower.has(low)) {
        seenLower.add(low);
        mergedGroups.push(g);
      }
    }
    const alreadyPresent = seenLower.has(targetGroup);
    if (!alreadyPresent) {
      mergedGroups.push(targetGroup);
      seenLower.add(targetGroup);
    }

    // 3c. edits.testers.update (PUT)
    const putTestersResp = await fetchFn(testersUrl, withFetchTimeout({
      method: "PUT",
      headers: authHeaders,
      body: JSON.stringify({ googleGroups: mergedGroups })
    }));
    const putTestersData = await putTestersResp.json().catch(() => ({}));
    if (!putTestersResp.ok) {
      await cleanupEdit();
      return {
        ok: false,
        status: putTestersResp.status === 403 ? 403 : 502,
        code: "PLAY_TESTERS_UPDATE_FAILED",
        error: redactString(
          putTestersData?.error?.message || `Google Play edits.testers.update failed (HTTP ${putTestersResp.status}).`,
          240
        )
      };
    }

    // 4. edits.commit (supports draft/unpublished apps & Managed Publishing via changesNotSentForReview=true)
    let committed = false;
    let changesNotSentForReviewUsed = false;
    if (commit !== false) {
      const baseCommitUrl = `${apiBase}/edits/${encodeURIComponent(editId)}:commit`;
      const preferNotSent =
        changesNotSentForReview === true || String(trackSummary.release_status || "").toLowerCase() === "draft";
      const firstCommitUrl = preferNotSent ? `${baseCommitUrl}?changesNotSentForReview=true` : baseCommitUrl;

      let commitResp = await fetchFn(firstCommitUrl, withFetchTimeout({
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({})
      }));
      let commitData = await commitResp.json().catch(() => ({}));

      if (commitResp.ok) {
        committed = true;
        editCommitted = true;
        changesNotSentForReviewUsed = preferNotSent;
      } else if (!preferNotSent && commitResp.status === 400) {
        // Automatic retry with ?changesNotSentForReview=true for draft / unpublished / Managed Publishing apps
        commitResp = await fetchFn(`${baseCommitUrl}?changesNotSentForReview=true`, withFetchTimeout({
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({})
        }));
        commitData = await commitResp.json().catch(() => ({}));
        if (commitResp.ok) {
          committed = true;
          editCommitted = true;
          changesNotSentForReviewUsed = true;
        }
      }

      if (!committed) {
        await cleanupEdit();
        return {
          ok: false,
          status: commitResp.status === 403 || commitResp.status === 400 ? commitResp.status : 502,
          code: "PLAY_EDIT_COMMIT_FAILED",
          error: redactString(
            commitData?.error?.message || `Google Play edits.commit failed (HTTP ${commitResp.status}).`,
            240
          )
        };
      }
    }

    const finalGroups = Array.isArray(putTestersData?.googleGroups)
      ? putTestersData.googleGroups.map((g) => String(g))
      : mergedGroups;

    const requiresManualPublishOverviewSubmit = Boolean(changesNotSentForReviewUsed);
    const playReviewNotice = requiresManualPublishOverviewSubmit ? PLAY_REVIEW_MANUAL_SUBMIT_NOTICE : null;

    succeeded = true;
    return {
      ok: true,
      status: 200,
      package_name: pkg,
      edit_id: editId,
      track: resolvedTrackName,
      available_tracks: allTracks.map((t) => t.track),
      google_group_target: targetGroup,
      google_group_already_present: alreadyPresent,
      google_group_added: !alreadyPresent,
      google_groups: finalGroups,
      google_groups_count: finalGroups.length,
      edit_committed: committed,
      changes_not_sent_for_review: changesNotSentForReviewUsed,
      requires_manual_publish_overview_submit: requiresManualPublishOverviewSubmit,
      play_review_notice: playReviewNotice,
      play_optin_url: canonicalPlayOptInUrl(pkg),
      ...trackSummary,
      zero_key_retention: true
    };
  } finally {
    if (!succeeded && activeEditId && !editCommitted) {
      await cleanupEdit();
    }
    // Zero/discard ephemeral secret references immediately
    ephemeralSa.private_key = "";
    ephemeralSa.client_email = "";
    accessToken = "";
  }
}

/**
 * Persist sanitized Play track sync observations (ZERO private keys/tokens!) onto a campaign
 * and optionally launch the campaign automatically when entitled.
 */
export async function recordPlayTrackSyncAndLaunch(
  env,
  actorUser,
  campaignId,
  syncSummary = {},
  {
    autoLaunch = true,
    source = "play_developer_api_v3",
    clientIp = null,
    requestId = null,
    nowMs = Date.now(),
    fetchFn = globalThis.fetch,
    allowLocalhostWebhooks = false,
    onSyncedHook = null,
    ctx = null,
    waitUntil = null
  } = {}
) {
  if (!actorUser || !actorUser.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  const cleanCampId = typeof campaignId === "string" ? campaignId.trim() : "";
  if (!cleanCampId) {
    return { ok: false, status: 400, code: "CAMPAIGN_ID_REQUIRED", error: "campaign_id is required." };
  }

  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1").bind(cleanCampId).first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }
  if (actorUser.role !== "admin" && camp.user_id !== actorUser.id) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "You do not own this campaign." };
  }

  const nowIso = new Date(nowMs).toISOString();
  const trackName =
    typeof syncSummary.track === "string" && SAFE_TRACK_NAME_RE.test(syncSummary.track.trim())
      ? syncSummary.track.trim()
      : "alpha";
  const optinUrl = canonicalPlayOptInUrl(camp.app_package);
  const defaultGoogleGroup = await resolveDefaultGoogleGroup(env);
  const googleGroup =
    typeof syncSummary.google_group_target === "string" && EMAIL_SIMPLE_RE.test(syncSummary.google_group_target.trim())
      ? syncSummary.google_group_target.trim().toLowerCase()
      : (typeof camp.google_group === "string" && camp.google_group.trim()) || defaultGoogleGroup;

  const discoveredVCode = isValidVersionCode(Number(syncSummary.latest_version_code))
    ? Number(syncSummary.latest_version_code)
    : null;
  const discoveredVName =
    typeof syncSummary.latest_version_name === "string" && isValidVersionName(syncSummary.latest_version_name.trim())
      ? syncSummary.latest_version_name.trim()
      : null;

  const nextVCode = discoveredVCode && discoveredVCode > Number(camp.version_code || 0) ? discoveredVCode : Number(camp.version_code || 1);
  const nextVName = discoveredVName || camp.version_name || "1.0.0";
  const countriesList = Array.isArray(syncSummary.country_targeting?.countries)
    ? syncSummary.country_targeting.countries.slice(0, 250)
    : null;

  await env.DB.prepare(
    `UPDATE campaigns
     SET play_optin_url = ?,
         google_group = ?,
         version_code = ?,
         version_name = ?,
         group_confirmed = 1,
         countries_confirmed = 1,
         target_countries_json = COALESCE(?, target_countries_json),
         setup_state = CASE WHEN setup_state = 'ready_for_recruitment' THEN 'ready_for_recruitment' ELSE 'attested' END,
         setup_attested_at = COALESCE(setup_attested_at, ?),
         setup_attested_by = COALESCE(setup_attested_by, ?),
         updated_at = ?
     WHERE id = ?`
  )
    .bind(
      optinUrl,
      googleGroup,
      nextVCode,
      nextVName,
      countriesList ? JSON.stringify(countriesList) : null,
      nowIso,
      actorUser.id,
      nowIso,
      camp.id
    )
    .run();

  // Record append-only setup_observations row (strictly honoring existing CHECK constraint on `source`)
  const obsId = randomId("sobs_", 10);
  const safeNotes = redactString(
    `Play Developer API v3 sync (${source}): track=${trackName}, google_group=${googleGroup}, latest_version_code=${discoveredVCode ?? "unknown"}, committed=${Boolean(syncSummary.edit_committed)}`,
    300
  );
  try {
    await env.DB.prepare(
      `INSERT INTO setup_observations (
         id, campaign_id, source, kind, http_status, reachability_status,
         eligibility_status, observed_at, review_state, actor_id, notes
       ) VALUES (?, ?, 'customer_attestation', 'play_developer_api_v3_sync', 200, 'api_synced', 'unverified', ?, 'pending', ?, ?)`
    )
      .bind(obsId, camp.id, nowIso, actorUser.id, safeNotes)
      .run();
  } catch {
    // non-fatal on minimal fixtures
  }

  // Record dedicated play_track_sync_events row when migration 0009 is applied
  const syncEventId = randomId("psync_", 10);
  try {
    await env.DB.prepare(
      `INSERT INTO play_track_sync_events (
         id, campaign_id, user_id, app_package, sync_mode, track_name,
         google_group, google_groups_count, latest_version_code, latest_version_name,
         release_status, edit_committed, country_targeting_json, synced_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        syncEventId,
        camp.id,
        actorUser.id,
        camp.app_package,
        String(source).slice(0, 48),
        trackName,
        googleGroup,
        Number(syncSummary.google_groups_count || 1),
        discoveredVCode,
        discoveredVName,
        typeof syncSummary.release_status === "string" ? syncSummary.release_status.slice(0, 32) : "unknown",
        syncSummary.edit_committed ? 1 : 0,
        syncSummary.country_targeting ? JSON.stringify(syncSummary.country_targeting).slice(0, 2000) : null,
        nowIso
      )
      .run();
  } catch {
    // graceful fallback before migration 0009
  }

  // Persist V12-B campaign_setup_reviews row so Admin Setup Queue can review & accept Play Auto-Sync setups
  try {
    await env.DB.prepare(
      `INSERT INTO campaign_setup_reviews (
         id, campaign_id, group_saved_attested, countries_saved_attested, admin_review_state, updated_at
       ) VALUES (?, ?, 1, 1, 'pending', ?)
       ON CONFLICT(campaign_id) DO UPDATE SET
         group_saved_attested = 1,
         countries_saved_attested = 1,
         admin_review_state = CASE
           WHEN campaign_setup_reviews.admin_review_state = 'accepted' THEN 'accepted'
           ELSE 'pending'
         END,
         updated_at = excluded.updated_at`
    )
      .bind(randomId("srw_", 10), camp.id, nowIso)
      .run();
  } catch {
    // graceful fallback on minimal pre-0004 fixtures
  }

  // Optionally auto-launch campaign when entitled & NOT under refund/dispute/revoked hold
  let launchResult = null;
  if (autoLaunch) {
    const heldEnt = await env.DB.prepare(
      `SELECT se.state, se.hold_state, se.hold_reason
       FROM entitlement_bindings eb
       INNER JOIN service_entitlements se ON se.id = eb.entitlement_id
       WHERE eb.campaign_id = ?
       LIMIT 1`
    )
      .bind(camp.id)
      .first()
      .catch(() => null);

    if (
      heldEnt &&
      (heldEnt.hold_state !== "none" || heldEnt.state === "revoked" || heldEnt.state === "expired")
    ) {
      launchResult = {
        ok: false,
        status: 409,
        code: "ENTITLEMENT_HELD_OR_REVOKED",
        error: "Campaign launch is blocked while this entitlement is refunded, disputed, revoked, or under refund hold."
      };
    } else {
      const ent = await env.DB.prepare(
        `SELECT id FROM campaign_entitlements
         WHERE campaign_id = ? AND status = 'active' AND source_type IN ('dodo_paid', 'admin_waiver')
         LIMIT 1`
      )
        .bind(camp.id)
        .first();
      if (ent) {
        const ownerForLaunch = {
          id: camp.user_id,
          email_verified: 1,
          role: actorUser.role || "customer"
        };
        launchResult = await launchCampaignV12(
          env,
          ownerForLaunch,
          {
            campaign_id: camp.id,
            play_optin_url: optinUrl,
            group_confirmed: true,
            countries_confirmed: true
          },
          { clientIp, requestId }
        );
      } else {
        launchResult = {
          ok: false,
          status: 402,
          code: "ENTITLEMENT_REQUIRED",
          error: "Active paid or waived entitlement is required before launching."
        };
      }
    }
  }

  await writeRedactedAuditLog(env, {
    userId: actorUser.id,
    actorType: actorUser.role === "admin" ? "admin" : "user",
    eventType: "play.track_synced_v12f",
    targetId: camp.id,
    ipAddress: clientIp,
    requestId,
    outcome: "success",
    metadata: {
      source,
      track: trackName,
      google_group: googleGroup,
      latest_version_code: discoveredVCode,
      edit_committed: Boolean(syncSummary.edit_committed),
      launched: Boolean(launchResult?.ok)
    }
  });

  const changesNotSentForReview = Boolean(
    syncSummary.changes_not_sent_for_review || syncSummary.requires_manual_publish_overview_submit
  );
  const playReviewNotice = changesNotSentForReview
    ? syncSummary.play_review_notice || PLAY_REVIEW_MANUAL_SUBMIT_NOTICE
    : null;

  const resultPayload = {
    ok: true,
    status: 200,
    sync_event_id: syncEventId,
    observation_id: obsId,
    campaign_id: camp.id,
    app_package: camp.app_package,
    track: trackName,
    google_group: googleGroup,
    google_groups_count: Number(syncSummary.google_groups_count || 1),
    google_group_added: Boolean(syncSummary.google_group_added),
    latest_version_code: discoveredVCode,
    latest_version_name: discoveredVName,
    release_status: syncSummary.release_status || "unknown",
    country_targeting: syncSummary.country_targeting || null,
    edit_committed: Boolean(syncSummary.edit_committed),
    changes_not_sent_for_review: changesNotSentForReview,
    requires_manual_publish_overview_submit: changesNotSentForReview,
    play_review_notice: playReviewNotice,
    play_optin_url: optinUrl,
    launched: Boolean(launchResult?.ok),
    launch_status: launchResult?.ok ? launchResult.campaign_status || launchResult.status || "queued" : null,
    launch_error_code: launchResult && !launchResult.ok ? launchResult.code || "LAUNCH_FAILED" : null,
    launch_error: launchResult && !launchResult.ok ? launchResult.error || "Campaign launch did not complete." : null,
    zero_key_retention: true,
    counts_toward_human_testers: false,
    synced_at: nowIso
  };

  // V12-F (WP-F4) + Wave 2: Non-blocking dispatch of signed outbound webhook `setup.play_track.synced`
  // via `ctx.waitUntil(...)` / `waitUntil(...)` when available; awaits deterministically when absent.
  await scheduleWebhookDispatch(
    env,
    {
      userId: camp.user_id,
      campaignId: camp.id,
      eventType: "setup.play_track.synced",
      payload: {
        sync_event_id: syncEventId,
        app_package: camp.app_package,
        track: trackName,
        google_group: googleGroup,
        google_groups_count: Number(syncSummary.google_groups_count || 1),
        latest_version_code: discoveredVCode,
        latest_version_name: discoveredVName,
        edit_committed: Boolean(syncSummary.edit_committed),
        changes_not_sent_for_review: changesNotSentForReview,
        requires_manual_publish_overview_submit: changesNotSentForReview,
        play_optin_url: optinUrl,
        launched: Boolean(launchResult?.ok)
      },
      fetchFn,
      allowLocalhost: allowLocalhostWebhooks,
      nowMs
    },
    { ctx, waitUntil }
  );

  if (typeof onSyncedHook === "function") {
    try {
      await onSyncedHook(resultPayload);
    } catch {
      // non-fatal webhook dispatch hook
    }
  }

  return resultPayload;
}

/**
 * One-Shot Ephemeral Web Sync (`POST /api/app/campaigns/:id/play-auto-sync`):
 * Runs `syncPlayClosedTestingTrack` strictly in ephemeral memory, zeroes/discards key material,
 * updates campaign metadata + `setup_observations`, and auto-launches when entitled.
 */
export async function ephemeralWebPlayAutoSync(
  env,
  user,
  campaignId,
  input = {},
  {
    fetchFn = globalThis.fetch,
    clientIp = null,
    requestId = null,
    nowMs = Date.now(),
    onSyncedHook = null,
    ctx = null,
    waitUntil = null,
    allowLocalhostWebhooks = false
  } = {}
) {
  if (!user || !user.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1").bind(campaignId).first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }
  if (user.role !== "admin" && camp.user_id !== user.id) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "You do not own this campaign." };
  }

  const defaultGroup = await resolveDefaultGoogleGroup(env);
  const assignedGroup = (typeof camp.google_group === "string" && camp.google_group.trim()) || defaultGroup;
  const saInput = input.service_account_json ?? input.service_account;
  const syncRes = await syncPlayClosedTestingTrack({
    serviceAccount: saInput,
    packageName: camp.app_package,
    googleGroup: assignedGroup,
    track: typeof input.track === "string" && input.track.trim() ? input.track.trim() : null,
    commit: input.commit !== false,
    changesNotSentForReview: input.changes_not_sent_for_review === true,
    fetchFn,
    nowSec: Math.floor(nowMs / 1000)
  });
  if (!syncRes.ok) return syncRes;

  return recordPlayTrackSyncAndLaunch(env, user, camp.id, syncRes, {
    autoLaunch: input.auto_launch !== false,
    source: "ephemeral_web_play_api_v3",
    clientIp,
    requestId,
    nowMs,
    fetchFn,
    allowLocalhostWebhooks,
    onSyncedHook,
    ctx,
    waitUntil
  });
}

export const autoSyncPlayTrackEphemeral = ephemeralWebPlayAutoSync;

/**
 * Local Delegated Mode Reporter (`POST /api/v1/agent/campaigns/:id/play-track-synced`):
 * Receives ONLY non-secret sync metadata verified locally by `scripts/gootester-play-sync.mjs`
 * or Gradle `gootesterAutoSetupPlayTrack`. Strictly rejects any payload containing private keys!
 */
export async function agentReportPlayTrackSynced(
  env,
  apiKeyCtx,
  campaignId,
  input = {},
  {
    clientIp = null,
    requestId = null,
    nowMs = Date.now(),
    fetchFn = globalThis.fetch,
    onSyncedHook = null,
    ctx = null,
    waitUntil = null,
    allowLocalhostWebhooks = false
  } = {}
) {
  if (!apiKeyCtx || !apiKeyCtx.user_id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Valid API key is required." };
  }
  if (!hasApiKeyScope(apiKeyCtx.scopes || [], "agent:campaign:write")) {
    return {
      ok: false,
      status: 403,
      code: "INSUFFICIENT_SCOPE",
      error: "API key lacks required scope 'agent:campaign:write'."
    };
  }
  if (apiKeyCtx.campaign_id && apiKeyCtx.campaign_id !== campaignId) {
    return {
      ok: false,
      status: 403,
      code: "CAMPAIGN_SCOPE_MISMATCH",
      error: "API key is not authorized for this campaign."
    };
  }

  // Zero-trust safety guard: reject accidental upload of private_key or access_token to the reporter endpoint!
  const serializedCheck = JSON.stringify(input || {});
  if (
    input.private_key ||
    input.service_account_json ||
    input.access_token ||
    PEM_HEADER_RE.test(serializedCheck)
  ) {
    PEM_HEADER_RE.lastIndex = 0;
    return {
      ok: false,
      status: 422,
      code: "SECRET_MATERIAL_REJECTED",
      error:
        "Never send private_key or Service Account JSON to /play-track-synced. Keep credentials 100% local and report verified track metadata only."
    };
  }
  PEM_HEADER_RE.lastIndex = 0;

  const actorUser = {
    id: apiKeyCtx.user_id,
    role: "customer",
    email_verified: 1
  };
  return recordPlayTrackSyncAndLaunch(
    env,
    actorUser,
    campaignId,
    {
      track: input.track || "alpha",
      google_group_target: input.google_group || input.google_group_target || undefined,
      google_groups_count: Number(input.google_groups_count || 1),
      google_group_added: Boolean(input.google_group_added),
      latest_version_code: input.latest_version_code ?? null,
      latest_version_name: input.latest_version_name ?? null,
      release_status: input.release_status || "completed",
      country_targeting: input.country_targeting || null,
      edit_committed: input.edit_committed !== false,
      changes_not_sent_for_review: input.changes_not_sent_for_review === true
    },
    {
      autoLaunch: input.auto_launch !== false,
      source: typeof input.source === "string" && input.source.trim() ? input.source.trim().slice(0, 48) : "local_delegated_play_api_v3",
      clientIp,
      requestId,
      nowMs,
      fetchFn,
      allowLocalhostWebhooks,
      onSyncedHook,
      ctx,
      waitUntil
    }
  );
}
