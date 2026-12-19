/**
 * GOOtester V12 — Hardened Central Cloudflare Worker Router
 * ----------------------------------------------------------------------------
 * Integrates:
 * - src/lib/crypto_utils.js    (Web Crypto, PBKDF2 v2, Standard Webhooks raw HMAC, CSP, error envelopes)
 * - src/lib/auth_security.js   (Separated identities, verification/reset, OAuth PKCE/state, hashed sessions,
 *                               admin step-up, scoped API keys, strict CORS/CSRF, atomic fail-closed rate limit)
 * - src/lib/payments_dodo.js   (Immutable integer-cent orders, canonical Dodo reconciliation, atomic fulfillment,
 *                               refund/dispute lifecycle, audited admin waivers, discrepancy reporting)
 * - src/lib/evidence_qa.js     (Honest preflight, entitled idempotent launch, immutable CI releases,
 *                               outcome vs evidence_status separation, legacy_unverified isolation, honest reports)
 * - src/lib/hardware_queue.js  (Signed Worker Protocol v2, per-device keys, atomic nonce & job lease,
 *                               bounded renewal, bound idempotent/conflict completion, dead-letter watchdog)
 */

import {
  SECURITY_HEADERS,
  errorEnvelope,
  escapeHtml,
  generateRequestId,
  jsonEnvelope,
  logStructured,
  randomOpaqueToken,
  sha256Hex
} from "./lib/crypto_utils.js";

import {
  INDEXNOW_KEY,
  buildBlogRssXml,
  buildFactsJson,
  buildLlmsFullTxt,
  buildLlmsTxt,
  buildMarkdownMirrorForPath,
  buildRobotsTxt,
  buildSitemapIndexXml,
  buildSitemapXml,
  classifyRequestHost,
  injectSeoHead,
  isStagingContext,
  resolveCanonicalOrigins,
  resolveMarkdownMirrorPathForRoute
} from "./lib/seo_meta.js";

import {
  INDEX_ROBOTS_NOINDEX_FOLLOW,
  INDEX_ROBOTS_NOINDEX_NOFOLLOW,
  getRouteIndexPolicy,
  getWaveDRedirectTarget
} from "./lib/seo_index_policy.js";

import {
  BLOG_ARTICLES,
  BLOG_CATEGORIES,
  getBlogArticleBySlug
} from "./lib/blog_articles.js";

import {
  getBofuSolutionBySlug,
  getCompareGuideBySlug,
  getI18nHubByLang,
  getToolBySlug
} from "./lib/seo_hubs_data.js";

import {
  getFrameworkPlaybookBySlug,
  getPlayConsoleErrorBySlug
} from "./lib/seo_wave3_data.js";

import { getI18nPillarGuide } from "./lib/seo_wave6_i18n.js";
import {
  buildEmbeddableBadgeSvg,
  buildPublicOpenApiJson
} from "./lib/seo_wave6_specs.js";
import { getDeclarationBySlug } from "./lib/seo_wave7_hubs.js";
import {
  buildSpeculationRulesJson,
  buildWellKnownMcpJson
} from "./lib/seo_wave7_specs.js";

import {
  authenticateApiKeyV12,
  buildCorsHeaders,
  completeOAuthCallback,
  confirmIdentityLink,
  confirmPasswordReset,
  createScopedApiKey,
  enforceRateLimit,
  getAuthenticatedUserV12,
  getClientIp,
  getSessionCookieName,
  isAdminRoutePath,
  isCustomerRoutePath,
  isLocalOrTestEnv,
  issueAdminStepUpToken,
  loginEmailUser,
  logoutAllSessions,
  logoutCurrentSession,
  normalizeEmail,
  parseCookieValues,
  pruneEphemeralSecurityTables,
  readValidatedJson,
  registerEmailUser,
  requestEmailVerificationResend,
  requestPasswordReset,
  requireVerifiedCustomer,
  revokeApiKeyV12,
  rotateApiKeyV12,
  sanitizeNextPath,
  startOAuthFlow,
  unlinkUserIdentity,
  updateUserRoleV12,
  verifyAdminStepUp,
  verifyCsrf,
  verifyEmailOtp,
  verifyEmailToken,
  writeRedactedAuditLog
} from "./lib/auth_security.js";

import { sendAuthOtpEmail, sendOpsAlertEmail, sendTransactionalEmail } from "./lib/email_service.js";

import {
  PRICING_PLANS_V12,
  adminApproveSettledDiscrepancy,
  createDodoCheckoutOrder,
  getDodoApiBase,
  getDodoSettings,
  getDodoWebhookDiagnostics,
  getPaymentDiscrepancyReport,
  grantAdminWaiver,
  handleDodoWebhook,
  reconcileDodoSubscriptionById,
  reconcileOrphanOrders,
  resolveDodoEnvironment,
  verifyDodoCheckoutReturn
} from "./lib/payments_dodo.js";

import {
  createOrSyncCiRelease,
  createOrUpdateCampaignDraft,
  getAdminOverviewV12,
  getCiStatusV12,
  getDashboardDataV12,
  getDeviceInventory,
  getEvidenceArtifactForUser,
  handleAdminCampaignActionV12,
  launchCampaignV12,
  listEvidenceForAdmin,
  parseProjectConfigOrPackage,
  resolveDefaultGoogleGroup,
  reviewEvidenceRecord,
  runPreflightCheck
} from "./lib/evidence_qa.js";

import {
  PLAN_TERMS_V12A,
  acknowledgeOrResolveFeedback,
  assignConsentedTesters,
  computeHumanSummaryDTO,
  computeServiceClockDTO,
  evaluateAllActiveServiceWindows,
  evaluateServiceWindowExpiry,
  extendServiceWindow,
  generateReportVersionSnapshot,
  getPlanAvailability,
  listConsentedTesters,
  openSupportCase,
  recordGoogleOutcome,
  recordTesterObservation,
  registerConsentedTester,
  replySupportCase,
  requestRetestOrRefund,
  reviewCampaignSetup,
  reviewRetestOrRefund,
  saveSetupAttestation,
  startServiceWindow,
  updateTesterStatus,
  withdrawTesterAssignment
} from "./lib/human_testers_v12a.js";

import {
  getWorkspaceFeatureFlags,
  handleWorkspaceActionExecute,
  handleWorkspaceActionPreview,
  handleWorkspaceBootstrap,
  handleWorkspaceDeleteDraft,
  handleWorkspaceGetActionReceipt,
  handleWorkspaceGetDraft,
  handleWorkspaceGetEvents,
  handleWorkspaceGetThreadMessages,
  handleWorkspaceListThreads,
  handleWorkspaceMarkRead,
  handleWorkspacePatchPreferences,
  handleWorkspacePostMessage,
  handleWorkspacePutDraft,
  handleWorkspaceSearch,
  pruneWorkspaceRetentionV13,
  scanForSecretMaterial
} from "./lib/workspace_v13.js";

import {
  cancelQaJob,
  handleWorkerRequest,
  registerDevice,
  revokeDevice,
  runQueueWatchdog
} from "./lib/hardware_queue.js";
import {
  getCampaignLiveStatusV14,
  schedulePlanCompliantQaJob
} from "./lib/testing_orchestrator.js";
import {
  computePlayReadinessScore,
  dispatchProactiveMilestoneEmails,
  runDropoutAutoReplacementSweep
} from "./lib/readiness_engine.js";
import {
  claimBundleSlot,
  claimReferralCode,
  createBundleCheckout,
  createOrUpdateCampaignShareLink,
  getBundlesAndOwned,
  getPublicProofByToken,
  getPublicProofScreenshot,
  getUserReferralAndWallet,
  listCampaignShareLinks,
  redeemWalletCreditForPlan,
  revokeCampaignShareLink,
  rewardReferrerOnQualifyingPurchase,
  verifyBundlePurchase
} from "./lib/growth_v16.js";

import {
  adminDecideRefundRequestV122,
  adminReconcileOrderV122,
  bindEntitlementToAppV122,
  cancelUnpaidPurchaseOrderV122,
  createPurchaseCheckoutV122,
  createPurchaseIntentV122,
  getConsoleHtmlBootSingleBatch,
  getCustomerEntitlementDetailV122,
  getCustomerOverviewV122,
  getCustomerPlansV122,
  getCustomerPurchaseDetailV122,
  getPurchaseIntentV122,
  listCustomerEntitlementsV122,
  listCustomerPurchasesV122,
  previewUnboundPromoV122,
  redeemUnboundPromoV122,
  requestOrderRefundV122,
  verifyPurchaseV122
} from "./lib/commerce_v122.js";

import {
  createV12cQaJob,
  getAdminV12cHardwareOverview,
  getAdminV12dHotCacheOverview,
  getOwnerQaJobDetail,
  handleAdminV12cJobAction,
  listOwnerQaJobs,
  toggleV12cEngine,
  updateV12cConfig,
  upsertApprovedIdentities
} from "./lib/hardware_v12c.js";

import {
  getAccountPoolHealthSummary,
  listPoolAccounts,
  provisionPoolAccount
} from "./lib/account_pool_v12d.js";

import {
  adminCorrectCampaignPackage,
  deriveCampaignDimensions,
  getAdminAnalyticsV12B,
  getAdminOrdersV12B,
  getAdminPipelineV12B,
  getCampaignDetailInternal,
  getCampaignTesterBrief,
  handleAdminActivity,
  handleAdminAlerts,
  handleAdminCosts,
  handleAdminRetestRefund,
  handleAdminSetupQueue,
  handleAdminSupport,
  handleAdminTesters,
  handleCustomerAccountUpdate,
  handleCustomerFeedback,
  handleCustomerProductionStatus,
  handleCustomerRetestRefund,
  handleCustomerSupport,
  recordSetupPreflightState,
  upsertCampaignTesterBrief
} from "./lib/v12b_routes.js";

import {
  createAdminPromo,
  handleAdminPromoAction,
  listAdminPromos,
  previewPromoCode,
  redeemPromoCode
} from "./lib/promo_codes.js";

import {
  agentBootstrapCampaign,
  agentFetchArtifactRaw,
  agentGetQaJobDiagnostics,
  agentListCampaignArtifacts,
  agentUpsertTestAccounts,
  agentUploadReleaseAndRun,
  agentUploadReleaseBinary,
  agentWhoAmI,
  approveAgentDevicePairing,
  customerUploadReleaseBinary,
  finalizeUploadedReleaseApk,
  pollAgentDevicePairing,
  startAgentDevicePairing
} from "./lib/agent_api_v12e.js";

import {
  abortChunkedApkMultipartUpload,
  completeChunkedApkMultipartUpload,
  fetchArtifactRawForTenant,
  generateR2PresignedPutUrl,
  initChunkedApkMultipartUpload,
  listCampaignArtifacts,
  MAX_CHUNKED_APK_BYTES,
  pruneExpiredR2Artifacts,
  uploadChunkedApkMultipartPart
} from "./lib/r2_storage_v12d.js";

import { handleMcpHttpRequest } from "./lib/mcp_server_v12e.js";
import { getIdeBundleForAgent, getIdeBundleForCustomer } from "./lib/ide_bundle_v12e.js";
import { getProductionAnswersForAgent, getProductionAnswersForCustomer } from "./lib/production_composer_v12e.js";
import { agentReportPlayTrackSynced, ephemeralWebPlayAutoSync } from "./lib/play_console_sync_v12f.js";
import {
  agentCreateWebhook,
  agentDeleteWebhook,
  agentListWebhooks,
  createCustomerWebhook,
  deleteCustomerWebhook,
  formatEventsFeedAsSse,
  getCampaignUnifiedEventsFeed,
  listCustomerWebhooks
} from "./lib/webhooks_v12f.js";

const VALID_PLAN_PARAMS = new Set(["basic", "standard", "premium"]);

function normalizeEnv(env) {
  if (!env || typeof env !== "object") return {};
  if (!env.DODO_ENV && env.DODO_ENVIRONMENT) {
    return { ...env, DODO_ENV: env.DODO_ENVIRONMENT };
  }
  return env;
}

function getRuntimeFetch(env) {
  if (isLocalOrTestEnv(env) && typeof env?.__TEST_FETCH === "function") {
    return env.__TEST_FETCH;
  }
  return globalThis.fetch;
}

function normalizePathname(pathname) {
  return String(pathname || "/").toLowerCase().replace(/\/+$/, "") || "/";
}

function buildRedirectResponse(location, status = 302, setCookies = [], extraHeaders = {}) {
  const headers = new Headers({
    Location: location,
    "Cache-Control": "no-store",
    ...SECURITY_HEADERS,
    ...extraHeaders
  });
  for (const cookie of setCookies || []) {
    if (cookie) headers.append("Set-Cookie", cookie);
  }
  return new Response(null, { status, headers });
}

function renderForbiddenAdminHtml(userEmail, { consoleHref = "/app", homeHref = "/" } = {}) {
  const safeEmail = escapeHtml(userEmail || "unknown");
  const safeConsole = escapeHtml(consoleHref);
  const safeHome = escapeHtml(homeHref);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow">
<title>403 Restricted — GOOtester</title>
<link rel="stylesheet" href="/assets/brand/system-error.css">
</head>
<body class="page-center">
  <main class="card-white card-narrow text-center" role="main">
    <span class="badge badge-danger mb-sm">HTTP 403 · Restricted Portal</span>
    <h1 class="heading-md mb-sm">Administrator access required</h1>
    <p class="text-sm text-muted mb-md">
      Signed in as <strong class="mono">${safeEmail}</strong>, which does not hold verified Administrator privileges.
    </p>
    <div class="row-center">
      <a href="${safeConsole}" class="btn-forest">Return to Console</a>
      <a href="/login?switch=1" class="btn-secondary">Switch Account</a>
      <a href="${safeHome}" class="btn-secondary">Home</a>
    </div>
  </main>
</body>
</html>`;
}

function mapResultToResponse(request, res, requestId, corsHeaders, extraHeaders = {}) {
  const mergedHeaders = { ...corsHeaders, ...extraHeaders };
  if (res?.retry_after_sec && Number.isFinite(Number(res.retry_after_sec))) {
    mergedHeaders["Retry-After"] = String(Math.max(1, Math.ceil(Number(res.retry_after_sec))));
  }
  if (Array.isArray(res?.setCookieHeaders) && res.setCookieHeaders.length > 0) {
    mergedHeaders["Set-Cookie"] = res.setCookieHeaders;
  } else if (res?.setCookieHeader) {
    mergedHeaders["Set-Cookie"] = res.setCookieHeader;
  }
  if (!res || !res.ok) {
    return errorEnvelope(
      request,
      res?.status || 500,
      res?.code || "REQUEST_FAILED",
      res?.message || res?.error || "Request failed.",
      requestId,
      mergedHeaders,
      res?.field_errors || null,
      res || null
    );
  }
  const payload = { ...res };
  delete payload.ok;
  delete payload.status;
  delete payload.setCookieHeader;
  delete payload.setCookieHeaders;
  // Never echo outbound delivery tokens or OTP codes in HTTP JSON responses
  delete payload.verification_token_for_delivery;
  delete payload.verification_otp_for_delivery;
  delete payload.reset_token_for_delivery;
  delete payload.reset_otp_for_delivery;
  delete payload.link_token_for_confirmation;
  delete payload.recipient_name;
  return jsonEnvelope(request, payload, res.status || 200, requestId, mergedHeaders);
}

function mapAgentEnvelopeResponse(request, res, requestId, corsHeaders) {
  if (!res || !res.ok) {
    return mapResultToResponse(request, res, requestId, corsHeaders);
  }
  const httpStatus = Number.isInteger(res.http_status)
    ? res.http_status
    : Number.isInteger(res.status)
      ? res.status
      : 200;
  const payload = { ...res };
  delete payload.ok;
  delete payload.http_status;
  if (typeof payload.status === "number") {
    delete payload.status;
  }
  return jsonEnvelope(request, payload, httpStatus, requestId, corsHeaders);
}

function mapGrowthEnvelopeResponse(request, res, requestId, corsHeaders, extraHeaders = {}) {
  if (!res || !res.ok) {
    const normalizedErr = {
      ...res,
      status: Number.isInteger(res?.http_status) ? res.http_status : res?.status || 500
    };
    return mapResultToResponse(request, normalizedErr, requestId, corsHeaders, extraHeaders);
  }
  const httpStatus = Number.isInteger(res.http_status)
    ? res.http_status
    : Number.isInteger(res.status)
      ? res.status
      : 200;
  const payload = { ...res };
  delete payload.ok;
  delete payload.http_status;
  if (typeof payload.status === "number") {
    delete payload.status;
  }
  return jsonEnvelope(request, payload, httpStatus, requestId, { ...corsHeaders, ...extraHeaders });
}

function methodNotAllowed(request, allowedMethods, requestId, corsHeaders) {
  return errorEnvelope(
    request,
    405,
    "METHOD_NOT_ALLOWED",
    `Method ${request.method} is not allowed for this endpoint. Allowed: ${allowedMethods.join(", ")}.`,
    requestId,
    { ...corsHeaders, Allow: allowedMethods.join(", ") }
  );
}

async function deliverAuthTokenIfHooked(env, payload) {
  if (payload?.purpose === "verify_email" || payload?.purpose === "reset_password") {
    return sendAuthOtpEmail(env, {
      purpose: payload.purpose,
      email: payload.email,
      otpCode: payload.otp_code || "",
      token: payload.token || "",
      expiresInMinutes: payload.expires_in_minutes || 10,
      recipientName: payload.recipient_name || "",
      requestId: payload.request_id || null,
      auditLogger: writeRedactedAuditLog
    });
  }
  if (typeof env?.EMAIL_DELIVERY_HOOK === "function") {
    try {
      await env.EMAIL_DELIVERY_HOOK(payload);
    } catch (_) {
      // Delivery hook failures never leak secrets to client
    }
  }
  return { ok: true, provider: "hook_only", messageId: null };
}

function escapeHtmlAttr(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/'/g, "&#39;");
}

async function buildFastHtmlConsoleBoot(env, user) {
  const [identitiesRes, overviewRes, defaultGoogleGroup] = await Promise.all([
    env.DB.prepare(
      "SELECT id, provider, provider_email, email_verified, created_at FROM user_identities WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at ASC"
    )
      .bind(user.id)
      .all()
      .catch(() => ({ results: [] })),
    getCustomerOverviewV122(env, user).catch(() => null),
    getDefaultGoogleGroup(env).catch(() => "gootester-community@googlegroups.com")
  ]);

  const identities = (identitiesRes?.results || []).map((idRow) => ({
    id: idRow.id,
    provider: idRow.provider,
    provider_email: idRow.provider_email || null,
    email_verified: Number(idRow.email_verified) === 1,
    created_at: idRow.created_at
  }));

  const overview = overviewRes?.ok
    ? {
        counts: overviewRes.counts,
        primary_action: overviewRes.primary_action,
        actionable_items: overviewRes.actionable_items,
        available_entitlements: overviewRes.available_entitlements,
        ready_entitlements: overviewRes.ready_entitlements,
        pending_orders: overviewRes.pending_orders,
        recent_apps: overviewRes.recent_apps,
        total_apps: overviewRes.total_apps,
        portfolio_summary: overviewRes.portfolio_summary || null,
        as_of: overviewRes.as_of
      }
    : null;

  return {
    ok: true,
    authenticated: true,
    email_verified: true,
    user: { ...user, stepup_verified: false, identities },
    overview,
    default_google_group: defaultGoogleGroup
  };
}

function acceptsMarkdownExplicitly(request) {
  const accept = String(request?.headers?.get("Accept") || "").toLowerCase();
  if (!accept || !accept.includes("text/markdown")) return false;
  const mdPart = accept
    .split(",")
    .map((s) => s.trim())
    .find((s) => s.startsWith("text/markdown"));
  if (!mdPart) return false;
  const qMatch = mdPart.match(/;\s*q=([0-9.]+)/);
  if (qMatch && Number(qMatch[1]) === 0) return false;
  return true;
}

async function serveProtectedStaticHtml(
  env,
  request,
  assetPath,
  {
    noStore = true,
    noIndex = false,
    statusOverride = null,
    normPath = "/",
    hostInfo = {},
    preferAssetPath = null,
    prefetchedAssetResp = null,
    extraHeaders = null,
    rootDataAttr = null,
    page = 1
  } = {}
) {
  if (!env?.ASSETS || typeof env.ASSETS.fetch !== "function") {
    return new Response("Static assets binding unavailable.", {
      status: 503,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        ...SECURITY_HEADERS
      }
    });
  }
  const reqMethod = request.method === "HEAD" ? "HEAD" : "GET";
  // Prefer requested modern SPA shell (e.g. /console.html for /app*), otherwise /v12b-app.html
  let assetResp = prefetchedAssetResp && prefetchedAssetResp.status !== 404 ? prefetchedAssetResp : null;
  if (!assetResp && preferAssetPath) {
    const preferredResp = await env.ASSETS.fetch(new Request(new URL(preferAssetPath, request.url), { method: reqMethod }));
    if (preferredResp.status !== 404) {
      assetResp = preferredResp;
    }
  }
  if (!assetResp) {
    assetResp = await env.ASSETS.fetch(new Request(new URL("/v12b-app.html", request.url), { method: reqMethod }));
  }
  if (assetResp.status === 404) {
    assetResp = await env.ASSETS.fetch(new Request(new URL(assetPath, request.url), { method: reqMethod }));
  }
  const headers = new Headers(assetResp.headers);
  // P1-2: Never inherit static /v12b-app.html ETag onto dynamically SSR-transformed routes!
  headers.delete("etag");
  if (noStore) {
    headers.set("Cache-Control", "no-store");
  } else {
    headers.set("Cache-Control", "public, max-age=300, stale-while-revalidate=600");
  }

  const isStaging = isStagingContext({ hostInfo, env });
  const hardNoIndex = Boolean(noIndex || isStaging || hostInfo.isDashboardHost || hostInfo.isAdminHost);
  const routePolicy = getRouteIndexPolicy(normPath);
  const pageNum = Number.isInteger(page) && page > 1 ? page : 1;
  const paginatedNoIndex = normPath === "/blog" && pageNum > 1;
  const waveNoIndex = !hardNoIndex && (!routePolicy.indexable || paginatedNoIndex);

  if (hardNoIndex) {
    headers.set("X-Robots-Tag", INDEX_ROBOTS_NOINDEX_NOFOLLOW);
  } else if (waveNoIndex) {
    headers.set("X-Robots-Tag", INDEX_ROBOTS_NOINDEX_FOLLOW);
  }

  const { publicOrigin } = resolveCanonicalOrigins(env);
  const isPublicMarketingResp = Boolean(!noIndex && !hostInfo.isDashboardHost && !hostInfo.isAdminHost);
  if (isPublicMarketingResp) {
    headers.set("Speculation-Rules", '"/speculation-rules.json"');
    headers.set("Vary", "Accept");
    if (!isStaging) {
      if (normPath === "/" || normPath === "/index.html") {
        headers.append("Link", "</assets/brand/mascot-goo-3d.png>; rel=preload; as=image");
      }
      const mdMirrorPath = resolveMarkdownMirrorPathForRoute(normPath);
      if (mdMirrorPath) {
        headers.append("Link", `<${publicOrigin}${mdMirrorPath}>; rel="alternate"; type="text/markdown"`);
      }
    }
  }

  if (extraHeaders && typeof extraHeaders === "object") {
    for (const [k, v] of Object.entries(extraHeaders)) {
      if (v !== undefined && v !== null) {
        headers.set(k, String(v));
      }
    }
  }
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    headers.set(k, v);
  }
  if (request.method === "HEAD") {
    return new Response(null, {
      status: statusOverride ?? assetResp.status,
      headers
    });
  }
  const rawHtml = await assetResp.text();
  let transformedHtml = injectSeoHead(rawHtml, {
    normPath,
    env,
    hostInfo,
    noIndex,
    page: pageNum
  });
  if (
    rootDataAttr &&
    typeof rootDataAttr.name === "string" &&
    /^data-[a-z0-9-]+$/.test(rootDataAttr.name) &&
    typeof rootDataAttr.value === "string" &&
    rootDataAttr.value.length > 0 &&
    rootDataAttr.value.length <= 128_000 &&
    transformedHtml.includes('<div id="root"></div>')
  ) {
    const replacementRoot = `<div id="root" ${rootDataAttr.name}="${escapeHtmlAttr(rootDataAttr.value)}"></div>`;
    transformedHtml = transformedHtml.replace('<div id="root"></div>', () => replacementRoot);
    if (rootDataAttr.removeBootPreloadLink) {
      headers.delete("Link");
    }
  }
  const routeEtag = `W/"${(await sha256Hex(transformedHtml)).slice(0, 16)}"`;
  headers.set("ETag", routeEtag);
  return new Response(transformedHtml, {
    status: statusOverride ?? assetResp.status,
    headers
  });
}

function isPublicMarketingSeoPath(normPath) {
  if (
    normPath === "/pricing" ||
    normPath === "/how-it-works" ||
    normPath === "/faq" ||
    normPath === "/blog" ||
    normPath.startsWith("/blog/") ||
    normPath === "/tools" ||
    normPath.startsWith("/tools/") ||
    normPath === "/frameworks" ||
    normPath.startsWith("/frameworks/") ||
    normPath === "/errors" ||
    normPath.startsWith("/errors/") ||
    normPath === "/declarations" ||
    normPath.startsWith("/declarations/") ||
    normPath === "/methodology" ||
    normPath === "/integrations" ||
    normPath === "/benchmarks/google-play-closed-testing-2026" ||
    normPath === "/compare" ||
    normPath.startsWith("/compare/") ||
    normPath === "/sample-reports" ||
    normPath === "/glossary" ||
    normPath === "/support" ||
    normPath.startsWith("/legal/")
  ) {
    return true;
  }
  const i18nGuideMatch = normPath.match(/^\/([a-z]{2})\/guides\/([a-z0-9-]+)$/);
  if (i18nGuideMatch && getI18nPillarGuide(i18nGuideMatch[1], i18nGuideMatch[2])) {
    return true;
  }
  const rootSlug = normPath.replace(/^\/+/, "");
  return Boolean(getBofuSolutionBySlug(rootSlug) || getI18nHubByLang(rootSlug));
}

function isPublicSpaRoutePath(normPath) {
  if (
    normPath === "/blog" ||
    normPath === "/tools" ||
    normPath === "/frameworks" ||
    normPath === "/errors" ||
    normPath === "/declarations" ||
    normPath === "/methodology" ||
    normPath === "/integrations" ||
    normPath === "/benchmarks/google-play-closed-testing-2026" ||
    normPath === "/compare" ||
    normPath === "/sample-reports" ||
    normPath === "/glossary"
  ) {
    return true;
  }
  if (normPath.startsWith("/blog/topic/")) {
    const catId = normPath.slice("/blog/topic/".length);
    return BLOG_CATEGORIES.some((c) => c.id === catId);
  }
  if (normPath.startsWith("/blog/")) {
    return Boolean(getBlogArticleBySlug(normPath.slice("/blog/".length)));
  }
  if (normPath.startsWith("/tools/")) {
    return Boolean(getToolBySlug(normPath.slice("/tools/".length)));
  }
  if (normPath.startsWith("/frameworks/")) {
    return Boolean(getFrameworkPlaybookBySlug(normPath.slice("/frameworks/".length)));
  }
  if (normPath.startsWith("/errors/")) {
    return Boolean(getPlayConsoleErrorBySlug(normPath.slice("/errors/".length)));
  }
  if (normPath.startsWith("/declarations/")) {
    return Boolean(getDeclarationBySlug(normPath.slice("/declarations/".length)));
  }
  if (normPath.startsWith("/compare/")) {
    return Boolean(getCompareGuideBySlug(normPath.slice("/compare/".length)));
  }
  const i18nGuideMatch = normPath.match(/^\/([a-z]{2})\/guides\/([a-z0-9-]+)$/);
  if (i18nGuideMatch && getI18nPillarGuide(i18nGuideMatch[1], i18nGuideMatch[2])) {
    return true;
  }
  const rootSlug = normPath.replace(/^\/+/, "");
  if (getBofuSolutionBySlug(rootSlug) || getI18nHubByLang(rootSlug)) {
    return true;
  }
  return (
    normPath === "/" ||
    normPath === "/index.html" ||
    normPath === "/pricing" ||
    normPath === "/how-it-works" ||
    normPath === "/faq" ||
    normPath === "/support" ||
    normPath.startsWith("/legal/") ||
    normPath === "/403" ||
    normPath === "/404" ||
    normPath === "/error"
  );
}

function isAuthOnlySpaRoutePath(normPath) {
  return normPath === "/verify-email" || normPath === "/forgot-password" || normPath === "/reset-password";
}

function looksLikeStaticAssetPath(normPath) {
  return (
    normPath.startsWith("/assets/") ||
    normPath.startsWith("/styles/") ||
    normPath.startsWith("/js/") ||
    /\.[a-z0-9]{1,12}$/i.test(normPath)
  );
}

const DRAFT_POLICY_VERSION_DEFAULT = "v12-draft-pending-owner-approval";
const POLICY_VERSION_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{2,63}$/;

function runInBackground(ctx, promise) {
  const safe = Promise.resolve(promise).catch((err) => {
    logStructured("warn", "worker.background_task_failed", {
      error: err?.message || String(err || "unknown")
    });
  });
  if (ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(safe);
  }
  return safe;
}

async function getDefaultGoogleGroup(env) {
  return resolveDefaultGoogleGroup(env);
}

async function getPolicyVersions(env) {
  const versions = {
    terms: DRAFT_POLICY_VERSION_DEFAULT,
    privacy: DRAFT_POLICY_VERSION_DEFAULT,
    refund: DRAFT_POLICY_VERSION_DEFAULT
  };
  try {
    const res = await env.DB.prepare(
      "SELECT key, value FROM system_settings WHERE key IN ('policy_terms_version', 'policy_privacy_version', 'policy_refund_version')"
    ).all();
    for (const row of res?.results || []) {
      const val = typeof row?.value === "string" ? row.value.trim() : "";
      if (!val) continue;
      if (row.key === "policy_terms_version") versions.terms = val;
      if (row.key === "policy_privacy_version") versions.privacy = val;
      if (row.key === "policy_refund_version") versions.refund = val;
    }
  } catch (_) {}
  const ownerApproved =
    !versions.terms.toLowerCase().includes("draft") &&
    !versions.privacy.toLowerCase().includes("draft") &&
    !versions.refund.toLowerCase().includes("draft");
  return { ...versions, owner_approved: ownerApproved };
}

async function hasActiveAdminStepUp(env, adminUser, request, fetchFn) {
  if (!adminUser || adminUser.role !== "admin" || Number(adminUser.email_verified) !== 1) {
    return false;
  }
  const cfJwt = (request.headers.get("Cf-Access-Jwt-Assertion") || "").trim();
  if (cfJwt && (env?.CF_ACCESS_AUD || "").trim()) {
    const cfCheck = await verifyAdminStepUp(env, adminUser, request, { consume: false, fetchFn });
    if (cfCheck.ok) return true;
  }
  const row = await env.DB.prepare(
    `SELECT id FROM auth_tokens
     WHERE user_id = ? AND purpose = 'admin_stepup'
       AND consumed_at IS NULL AND expires_at > datetime('now')
     LIMIT 1`
  )
    .bind(adminUser.id)
    .first();
  return Boolean(row);
}

function buildEnrichedDiscrepancyReport(rawDisc) {
  const totals = Array.isArray(rawDisc?.totals_by_currency) ? rawDisc.totals_by_currency : [];
  const usdTotalCents = totals
    .filter((t) => String(t.currency || "USD").toUpperCase() === "USD")
    .reduce((acc, t) => acc + Number(t.total_amount_cents || 0), 0);

  const anomalies = [];
  for (const o of rawDisc?.review_required_orders || []) {
    anomalies.push({ code: "ORDER_REVIEW_REQUIRED", order_id: o.id, reason: o.review_reason || "manual_review" });
  }
  for (const e of rawDisc?.unmatched_events || []) {
    anomalies.push({ code: "UNMATCHED_PAYMENT_EVENT", event_id: e.event_id, reason: e.process_status });
  }
  for (const o of rawDisc?.paid_without_fulfillment || []) {
    anomalies.push({ code: "PAID_WITHOUT_FULFILLMENT", order_id: o.id, reason: "missing_payment_fulfillments_row" });
  }
  for (const f of rawDisc?.fulfillment_without_entitlement || []) {
    anomalies.push({ code: "FULFILLMENT_WITHOUT_ENTITLEMENT", order_id: f.order_id, reason: "missing_campaign_entitlements_row" });
  }

  return {
    ...rawDisc,
    paid_total_cents: usdTotalCents,
    currency: "USD",
    review_required_count: (rawDisc?.review_required_orders || []).length,
    unmatched_events_count: (rawDisc?.unmatched_events || []).length,
    refunded_count: Number(rawDisc?.counts?.refunded_orders_count || 0),
    disputed_count: Number(rawDisc?.counts?.disputed_orders_count || 0),
    anomalies
  };
}

function deriveCampaignNextAction(camp, entitlement, latestOrder) {
  if (!camp) {
    return { code: "create_draft", label: "Register Android app", href: "/app", enabled: true, reason: null };
  }
  const hasEntitlement =
    (entitlement && entitlement.status === "active") ||
    camp.payment_status === "paid" ||
    camp.payment_status === "waived_admin";
  if (!hasEntitlement) {
    const orderState = latestOrder?.lifecycle_state || latestOrder?.status || "unpaid";
    if (orderState === "review_required") {
      return {
        code: "contact_support",
        label: "Payment under manual review",
        href: "/app/billing",
        enabled: true,
        reason: latestOrder?.review_reason || "ORDER_REVIEW_REQUIRED"
      };
    }
    if (orderState === "awaiting_payment" || orderState === "checkout_pending") {
      return {
        code: "reconcile_payment",
        label: "Re-check payment status",
        href: "/app/billing",
        enabled: true,
        reason: "PAYMENT_PENDING"
      };
    }
    return { code: "choose_plan", label: "Choose plan & checkout", href: "/app/plans", enabled: true, reason: null };
  }
  if (camp.delivery_state === "blocked_capacity") {
    return {
      code: "open_support",
      label: "Capacity shortfall — view support case",
      href: "/app/support",
      enabled: true,
      reason: "INSUFFICIENT_VERIFIED_TESTER_CAPACITY"
    };
  }
  if (camp.setup_state === "missing" || Number(camp.group_confirmed) !== 1) {
    return {
      code: "complete_setup",
      label: "Complete closed-track setup & attestation",
      href: `/app/campaigns/${encodeURIComponent(camp.id)}/setup`,
      enabled: true,
      reason: "SETUP_INCOMPLETE"
    };
  }
  if (camp.delivery_state === "service_window_ended" || camp.delivery_state === "completed") {
    return {
      code: "review_report",
      label: "Review evidence report & Play Console status",
      href: `/app/campaigns/${encodeURIComponent(camp.id)}/results`,
      enabled: true,
      reason: null
    };
  }
  return {
    code: "monitor_campaign",
    label: "Track human observations & optional QA",
    href: `/app/campaigns/${encodeURIComponent(camp.id)}`,
    enabled: true,
    reason: null
  };
}

function buildOrderDetailDTO(o) {
  const plan = PRICING_PLANS_V12[o.plan_tier] || PRICING_PLANS_V12.standard;
  const isCheckoutActive = ["created", "checkout_pending", "awaiting_payment"].includes(
    o.lifecycle_state || o.status
  );
  const safeCheckoutUrl =
    isCheckoutActive && typeof o.checkout_url === "string" && o.checkout_url.startsWith("https://")
      ? o.checkout_url
      : null;
  return {
    order_id: o.id,
    campaign_id: o.campaign_id || null,
    plan_snapshot: {
      id: o.plan_snapshot_id || null,
      tier: o.plan_tier || plan.tier,
      target_testers: o.target_testers_snapshot ?? plan.target_testers,
      service_days: o.service_days_snapshot ?? plan.service_days,
      buffer_days: o.buffer_days_snapshot ?? plan.buffer_days,
      terms_version: o.terms_version || plan.terms_version
    },
    amount_minor: o.amount_cents ?? Math.round(Number(o.amount_usd || 0) * 100),
    currency: String(o.currency || "USD").toUpperCase(),
    environment: o.environment || "test",
    provider_state: o.status || "pending",
    reconciliation_state: o.lifecycle_state || o.status || "created",
    fulfillment_state: o.fulfillment_state || "pending",
    entitlement_state:
      (o.lifecycle_state || o.status) === "paid"
        ? "active"
        : ["refunded", "partially_refunded", "disputed"].includes(o.lifecycle_state || o.status)
          ? o.lifecycle_state || o.status
          : "pending",
    refund_state: ["refunded", "partially_refunded"].includes(o.lifecycle_state || o.status)
      ? o.lifecycle_state || o.status
      : "none",
    safe_checkout_url: safeCheckoutUrl,
    review_reason: o.review_reason || null,
    created_at: o.created_at,
    paid_at: o.paid_at || null,
    next_action:
      (o.lifecycle_state || o.status) === "paid"
        ? { code: "complete_setup", label: "Proceed to closed-track setup", href: "/app", enabled: true, reason: null }
        : { code: "reconcile_payment", label: "Check payment status", href: "/app", enabled: true, reason: null }
  };
}

function buildCampaignSummaryDTO({
  camp,
  entitlement,
  latestOrder,
  releases,
  humanSummary,
  serviceClockDto,
  qaSummary,
  asOf
}) {
  const plan = PRICING_PLANS_V12[camp.plan_tier] || PRICING_PLANS_V12.standard;
  const serviceClock = serviceClockDto?.service_clock || null;
  const googleClock = serviceClockDto?.google_clock || {
    state: "not_reported",
    reported_consecutive_days: null,
    source: null,
    observed_at: null,
    derived_from_service_clock: false
  };
  return {
    id: camp.id,
    application_id: camp.application_id || null,
    display_name: camp.app_name,
    package_id: camp.app_package,
    current_release_id: releases?.[0]?.id || null,
    plan_snapshot: {
      id: camp.plan_snapshot_id || entitlement?.plan_snapshot_id || null,
      tier: camp.plan_tier || plan.tier,
      target_testers: entitlement?.testers_target ?? plan.target_testers,
      service_days: entitlement?.duration_days ?? camp.target_days ?? plan.service_days,
      buffer_days: entitlement?.buffer_days ?? camp.buffer_days ?? plan.buffer_days,
      terms_version: entitlement?.terms_version || camp.terms_version || plan.terms_version
    },
    order_state: latestOrder?.lifecycle_state || latestOrder?.status || camp.payment_status || "unpaid",
    entitlement_state: entitlement?.status || (camp.payment_status === "paid" || camp.payment_status === "waived_admin" ? "active" : "none"),
    setup_state: camp.setup_state || (Number(camp.group_confirmed) === 1 && Number(camp.countries_confirmed) === 1 ? "attested" : "missing"),
    delivery_state: camp.delivery_state || "draft",
    human_summary: humanSummary ? { ...humanSummary, service_clock: serviceClock } : null,
    qa_summary: qaSummary || null,
    google_outcome: googleClock,
    google_outcome_state: googleClock.state,
    next_action: deriveCampaignNextAction(camp, entitlement, latestOrder),
    revision: Number(camp.revision || 1),
    as_of: asOf
  };
}

const workerExport = {
  async scheduled(event, rawEnv, ctx) {
    const env = normalizeEnv(rawEnv);
    const fetchFn = getRuntimeFetch(env);
    const cronExpr = String(event?.cron || "").trim();
    const isFrequentWatchdogOnly = cronExpr === "*/5 * * * *";

    const runStep = async (stepName, fn) => {
      try {
        return await fn();
      } catch (err) {
        logStructured("error", "worker.scheduled_step_failed", {
          cron: cronExpr || "manual",
          step: stepName,
          error: err?.message || String(err || "unknown")
        });
        return null;
      }
    };

    const run = async () => {
      await runStep("queue_watchdog", () =>
        runQueueWatchdog(env, { scheduleDaily: !isFrequentWatchdogOnly })
      );
      await runStep("reconcile_orphan_orders", () =>
        reconcileOrphanOrders(env, { fetchFn })
      );
      if (!isFrequentWatchdogOnly) {
        await runStep("evaluate_service_windows", () =>
          evaluateAllActiveServiceWindows(env, { ctx, fetchFn })
        );
        await runStep("streak_shield_auto_replace", () =>
          runDropoutAutoReplacementSweep(env)
        );
        await runStep("autopilot_milestone_emails", () =>
          dispatchProactiveMilestoneEmails(env)
        );
        await runStep("prune_ephemeral_security", () =>
          pruneEphemeralSecurityTables(env)
        );
        await runStep("prune_expired_r2_artifacts", () =>
          pruneExpiredR2Artifacts(env)
        );
        await runStep("prune_workspace_v13", () =>
          pruneWorkspaceRetentionV13(env)
        );
      }
    };
    if (ctx && typeof ctx.waitUntil === "function") {
      ctx.waitUntil(run());
    } else {
      await run();
    }
  },

  async fetch(request, rawEnv, ctx) {
    const env = normalizeEnv(rawEnv);
    const url = new URL(request.url);
    const hostInfo = classifyRequestHost(url);
    const isStaging = isStagingContext({ hostInfo, env });
    const resp = await workerExport._handleFetch(request, env, ctx, url, hostInfo, isStaging);
    if (isStaging && resp instanceof Response) {
      const headers = new Headers(resp.headers);
      headers.set("X-Robots-Tag", INDEX_ROBOTS_NOINDEX_NOFOLLOW);
      return new Response(resp.body, {
        status: resp.status,
        statusText: resp.statusText,
        headers
      });
    }
    return resp;
  },

  async _handleFetch(request, env, ctx, url, hostInfo, isStaging) {
    const method = request.method.toUpperCase();
    const requestId = generateRequestId();
    const clientIp = getClientIp(request);
    const corsHeaders = buildCorsHeaders(request, env);
    const fetchFn = getRuntimeFetch(env);
    const normPath = normalizePathname(url.pathname);

    if (method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "X-Request-Id": requestId,
          ...SECURITY_HEADERS,
          ...corsHeaders
        }
      });
    }

    try {
      // =====================================================================
      // 0. HOST / SUBDOMAIN ISOLATION, SEO ENDPOINTS & HTML ROUTE PROTECTION
      // =====================================================================
      const isApiPath = normPath === "/api" || normPath.startsWith("/api/");
      const { publicOrigin, dashboardOrigin, adminOrigin } = resolveCanonicalOrigins(env);

      // 0a. www.* and legacy production domain (totentung.tech / gootester.totentung.tech) 301 cutover redirects
      if (hostInfo.isWwwHost || (!isLocalOrTestEnv(env) && hostInfo.isLegacyProductionHost)) {
        if (!isApiPath && (method === "GET" || method === "HEAD")) {
          if (isAdminRoutePath(normPath)) {
            const adminPath = normPath === "/admin.html" ? "/admin" : url.pathname;
            return buildRedirectResponse(`${adminOrigin}${adminPath}${url.search}`, 301);
          }
          if (isCustomerRoutePath(normPath)) {
            const custPath =
              normPath === "/dashboard" || normPath === "/console" || normPath === "/console.html" || normPath === "/app.html"
                ? "/app"
                : url.pathname;
            return buildRedirectResponse(`${dashboardOrigin}${custPath}${url.search}`, 301);
          }
          return buildRedirectResponse(`${publicOrigin}${url.pathname}${url.search}`, 301);
        }
      }

      // 0b. Dynamic /robots.txt and /sitemap.xml
      if (normPath === "/robots.txt") {
        if (method !== "GET" && method !== "HEAD") {
          return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
        }
        const robotsBody = buildRobotsTxt({ hostInfo, env, publicOrigin });
        return new Response(method === "HEAD" ? null : robotsBody, {
          status: 200,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": isStaging ? "no-store" : "public, max-age=3600",
            ...(isStaging ? { "X-Robots-Tag": INDEX_ROBOTS_NOINDEX_NOFOLLOW } : {}),
            "X-Request-Id": requestId,
            ...SECURITY_HEADERS
          }
        });
      }

      const sitemapSectionMap = {
        "/sitemap.xml": "all",
        "/sitemap-pages.xml": "pages",
        "/sitemap-blog.xml": "blog",
        "/sitemap-tools.xml": "tools",
        "/sitemap-frameworks.xml": "frameworks",
        "/sitemap-errors.xml": "errors",
        "/sitemap-declarations.xml": "declarations",
        "/sitemap-i18n.xml": "i18n"
      };
      if (normPath === "/sitemap-index.xml" || Object.prototype.hasOwnProperty.call(sitemapSectionMap, normPath)) {
        if (method !== "GET" && method !== "HEAD") {
          return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
        }
        if (isStaging) {
          return new Response(method === "HEAD" ? null : "Not Found", {
            status: 404,
            headers: {
              "Content-Type": "text/plain; charset=utf-8",
              "Cache-Control": "no-store",
              "X-Robots-Tag": INDEX_ROBOTS_NOINDEX_NOFOLLOW,
              "X-Request-Id": requestId,
              ...SECURITY_HEADERS
            }
          });
        }
        if (hostInfo.isDashboardHost || hostInfo.isAdminHost) {
          return buildRedirectResponse(`${publicOrigin}${normPath}`, 301);
        }
        const sitemapBody =
          normPath === "/sitemap-index.xml"
            ? buildSitemapIndexXml({ publicOrigin })
            : buildSitemapXml({ publicOrigin, section: sitemapSectionMap[normPath] });
        return new Response(method === "HEAD" ? null : sitemapBody, {
          status: 200,
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
            "X-Request-Id": requestId,
            ...SECURITY_HEADERS
          }
        });
      }

      if (normPath === "/speculation-rules.json") {
        if (method !== "GET" && method !== "HEAD") {
          return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
        }
        if (hostInfo.isDashboardHost || hostInfo.isAdminHost) {
          return buildRedirectResponse(`${publicOrigin}/speculation-rules.json`, 301);
        }
        const specBody = JSON.stringify(buildSpeculationRulesJson(), null, 2);
        return new Response(method === "HEAD" ? null : specBody, {
          status: 200,
          headers: {
            "Content-Type": "application/speculationrules+json; charset=utf-8",
            "Cache-Control": "public, max-age=86400",
            "X-Request-Id": requestId,
            ...SECURITY_HEADERS
          }
        });
      }

      if (normPath === "/.well-known/mcp.json" || normPath === "/.well-known/ai-plugin.json") {
        if (method !== "GET" && method !== "HEAD") {
          return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
        }
        if (hostInfo.isDashboardHost || hostInfo.isAdminHost) {
          return buildRedirectResponse(`${publicOrigin}${normPath}`, 301);
        }
        const mcpBody = JSON.stringify(buildWellKnownMcpJson({ publicOrigin, dashboardOrigin }), null, 2);
        return new Response(method === "HEAD" ? null : mcpBody, {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
            "Access-Control-Allow-Origin": "*",
            "X-Robots-Tag": isStaging ? INDEX_ROBOTS_NOINDEX_NOFOLLOW : "noindex",
            "X-Request-Id": requestId,
            ...SECURITY_HEADERS
          }
        });
      }

      if (normPath === "/openapi.json" || normPath === "/api/public/openapi.json") {
        if (method !== "GET" && method !== "HEAD") {
          return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
        }
        if (normPath === "/openapi.json" && (hostInfo.isDashboardHost || hostInfo.isAdminHost)) {
          return buildRedirectResponse(`${publicOrigin}/openapi.json`, 301);
        }
        const openApiBody = JSON.stringify(buildPublicOpenApiJson({ publicOrigin }), null, 2);
        return new Response(method === "HEAD" ? null : openApiBody, {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
            "Access-Control-Allow-Origin": "*",
            "X-Robots-Tag": isStaging ? INDEX_ROBOTS_NOINDEX_NOFOLLOW : "noindex",
            "X-Request-Id": requestId,
            ...SECURITY_HEADERS
          }
        });
      }

      if (normPath === "/badge/closed-testing.svg") {
        if (method !== "GET" && method !== "HEAD") {
          return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
        }
        if (hostInfo.isDashboardHost || hostInfo.isAdminHost) {
          return buildRedirectResponse(`${publicOrigin}/badge/closed-testing.svg`, 301);
        }
        const labelParam = url.searchParams.get("label") || "Google Play Closed Testing";
        const statusParam = url.searchParams.get("status") || "12+ Testers · 14 Days";
        const svgBody = buildEmbeddableBadgeSvg({ label: labelParam, status: statusParam });
        return new Response(method === "HEAD" ? null : svgBody, {
          status: 200,
          headers: {
            "Content-Type": "image/svg+xml; charset=utf-8",
            "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
            "X-Request-Id": requestId,
            ...SECURITY_HEADERS
          }
        });
      }

      if (normPath === "/facts.json" || normPath === "/api/public/facts") {
        if (method !== "GET" && method !== "HEAD") {
          return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
        }
        if (normPath === "/facts.json" && (hostInfo.isDashboardHost || hostInfo.isAdminHost)) {
          return buildRedirectResponse(`${publicOrigin}/facts.json`, 301);
        }
        const factsBody = JSON.stringify(buildFactsJson({ publicOrigin, dashboardOrigin }), null, 2);
        return new Response(method === "HEAD" ? null : factsBody, {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
            "X-Robots-Tag": isStaging ? INDEX_ROBOTS_NOINDEX_NOFOLLOW : "noindex",
            "X-Request-Id": requestId,
            ...SECURITY_HEADERS,
            ...corsHeaders
          }
        });
      }

      if (normPath === "/llms.txt" || normPath === "/llms-full.txt") {
        if (method !== "GET" && method !== "HEAD") {
          return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
        }
        if (hostInfo.isDashboardHost || hostInfo.isAdminHost) {
          return buildRedirectResponse(`${publicOrigin}${normPath}`, 301);
        }
        const llmsBody =
          normPath === "/llms-full.txt"
            ? buildLlmsFullTxt({ publicOrigin, dashboardOrigin })
            : buildLlmsTxt({ publicOrigin, dashboardOrigin });
        return new Response(method === "HEAD" ? null : llmsBody, {
          status: 200,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
            "X-Robots-Tag": isStaging ? INDEX_ROBOTS_NOINDEX_NOFOLLOW : "noindex",
            "X-Request-Id": requestId,
            ...SECURITY_HEADERS
          }
        });
      }

      if (normPath === "/blog/rss.xml" || normPath === "/feed.xml") {
        if (method !== "GET" && method !== "HEAD") {
          return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
        }
        if (hostInfo.isDashboardHost || hostInfo.isAdminHost || normPath === "/feed.xml") {
          return buildRedirectResponse(`${publicOrigin}/blog/rss.xml`, 301);
        }
        const rssBody = buildBlogRssXml({ publicOrigin });
        return new Response(method === "HEAD" ? null : rssBody, {
          status: 200,
          headers: {
            "Content-Type": "application/rss+xml; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
            "X-Request-Id": requestId,
            ...SECURITY_HEADERS
          }
        });
      }

      if (normPath.endsWith(".md") && !isApiPath) {
        if (method !== "GET" && method !== "HEAD") {
          return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
        }
        if (hostInfo.isDashboardHost || hostInfo.isAdminHost) {
          return buildRedirectResponse(`${publicOrigin}${normPath}`, 301);
        }
        // Permanently redirect legacy broken root legal markdown URLs discovered in GSC
        const legacyLegalMdRedirects = {
          "/terms.md": "/legal/terms",
          "/privacy.md": "/legal/privacy",
          "/cookies.md": "/legal/privacy"
        };
        if (legacyLegalMdRedirects[normPath]) {
          const targetBase = hostInfo.isGootesterFamily ? publicOrigin : url.origin;
          return buildRedirectResponse(`${targetBase}${legacyLegalMdRedirects[normPath]}`, 301);
        }
        const mdBody = buildMarkdownMirrorForPath(normPath, { publicOrigin });
        if (mdBody) {
          const rawBase = normPath.slice(0, -3);
          const canonicalHtmlPath = rawBase === "/index" || rawBase === "" ? "/" : rawBase;
          const canonicalHtmlUrl = `${publicOrigin}${canonicalHtmlPath}`;
          return new Response(method === "HEAD" ? null : mdBody, {
            status: 200,
            headers: {
              "Content-Type": "text/markdown; charset=utf-8",
              "Cache-Control": "public, max-age=3600",
              Vary: "Accept",
              "X-Robots-Tag": isStaging ? INDEX_ROBOTS_NOINDEX_NOFOLLOW : "noindex",
              Link: `<${canonicalHtmlUrl}>; rel="canonical"`,
              "X-Request-Id": requestId,
              ...SECURITY_HEADERS
            }
          });
        }
      }

      if (normPath === `/${INDEXNOW_KEY}.txt`) {
        if (method !== "GET" && method !== "HEAD") {
          return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
        }
        return new Response(method === "HEAD" ? null : INDEXNOW_KEY, {
          status: 200,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "public, max-age=86400",
            "X-Request-Id": requestId,
            ...SECURITY_HEADERS
          }
        });
      }

      // 0c. Subdomain API isolation on gootester.com, dashboard.gootester.com, admin.gootester.com
      if (isApiPath) {
        if (
          (hostInfo.isMainPublicHost || hostInfo.isDashboardHost) &&
          (normPath === "/api/admin" || normPath.startsWith("/api/admin/"))
        ) {
          return errorEnvelope(
            request,
            403,
            "ADMIN_HOST_REQUIRED",
            "Admin operations API is only accessible on admin.gootester.com.",
            requestId,
            corsHeaders
          );
        }
        if (hostInfo.isAdminHost && (normPath === "/api/app" || normPath.startsWith("/api/app/"))) {
          return errorEnvelope(
            request,
            403,
            "CUSTOMER_HOST_REQUIRED",
            "Customer console API is only accessible on dashboard.gootester.com.",
            requestId,
            corsHeaders
          );
        }
      }

      if (!isApiPath) {
        // Canonicalize /legal/refunds -> /legal/refund
        if (normPath === "/legal/refunds") {
          const targetBase = hostInfo.isGootesterFamily ? publicOrigin : url.origin;
          return buildRedirectResponse(`${targetBase}/legal/refund${url.search}`, 301);
        }

        // Wave D duplicate blog consolidation (301 Permanent Redirect)
        const waveDTarget = getWaveDRedirectTarget(normPath);
        if (waveDTarget && (method === "GET" || method === "HEAD")) {
          const targetBase = hostInfo.isGootesterFamily ? publicOrigin : url.origin;
          return buildRedirectResponse(`${targetBase}${waveDTarget}${url.search}`, 301);
        }

        // Strip trailing slashes on non-root public marketing/SEO paths via 301
        if (
          (method === "GET" || method === "HEAD") &&
          !hostInfo.isDashboardHost &&
          !hostInfo.isAdminHost &&
          url.pathname.length > 1 &&
          url.pathname.endsWith("/") &&
          isPublicSpaRoutePath(normPath)
        ) {
          const targetBase = hostInfo.isGootesterFamily ? publicOrigin : url.origin;
          const cleanPath = url.pathname.replace(/\/+$/, "") || "/";
          return buildRedirectResponse(`${targetBase}${cleanPath}${url.search}`, 301);
        }

        // Subdomain HTML routing & cross-subdomain redirects
        if (hostInfo.isMainPublicHost) {
          if (isAdminRoutePath(normPath)) {
            if (method !== "GET" && method !== "HEAD") {
              return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
            }
            const targetPath = normPath === "/admin.html" ? "/admin" : url.pathname;
            return buildRedirectResponse(`${adminOrigin}${targetPath}${url.search}`, 302);
          }
          if (isCustomerRoutePath(normPath)) {
            if (method !== "GET" && method !== "HEAD") {
              return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
            }
            const targetPath =
              normPath === "/dashboard" || normPath === "/console" || normPath === "/console.html" || normPath === "/app.html"
                ? "/app"
                : url.pathname;
            return buildRedirectResponse(`${dashboardOrigin}${targetPath}${url.search}`, 301);
          }
        } else if (hostInfo.isDashboardHost) {
          if (normPath === "/" || normPath === "/index.html") {
            if (method !== "GET" && method !== "HEAD") {
              return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
            }
            return buildRedirectResponse(`${dashboardOrigin}/app${url.search}`, 302);
          }
          if (isAdminRoutePath(normPath)) {
            if (method !== "GET" && method !== "HEAD") {
              return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
            }
            const targetPath = normPath === "/admin.html" ? "/admin" : url.pathname;
            return buildRedirectResponse(`${adminOrigin}${targetPath}${url.search}`, 302);
          }
          if (isPublicMarketingSeoPath(normPath)) {
            if (method !== "GET" && method !== "HEAD") {
              return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
            }
            return buildRedirectResponse(`${publicOrigin}${url.pathname}${url.search}`, 301);
          }
        } else if (hostInfo.isAdminHost) {
          if (normPath === "/" || normPath === "/index.html") {
            if (method !== "GET" && method !== "HEAD") {
              return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
            }
            return buildRedirectResponse(`${adminOrigin}/admin${url.search}`, 302);
          }
          if (normPath === "/register" || normPath === "/register.html") {
            if (method !== "GET" && method !== "HEAD") {
              return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
            }
            return buildRedirectResponse(`${dashboardOrigin}/register${url.search}`, 302);
          }
          if (isCustomerRoutePath(normPath)) {
            if (method !== "GET" && method !== "HEAD") {
              return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
            }
            const targetPath =
              normPath === "/dashboard" || normPath === "/console" || normPath === "/console.html" || normPath === "/app.html"
                ? "/app"
                : url.pathname;
            return buildRedirectResponse(`${dashboardOrigin}${targetPath}${url.search}`, 302);
          }
          if (isPublicMarketingSeoPath(normPath)) {
            if (method !== "GET" && method !== "HEAD") {
              return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
            }
            return buildRedirectResponse(`${publicOrigin}${url.pathname}${url.search}`, 301);
          }
        }

        // V16 Public Shareable Read-Only Proof Page (GET /proof/:token) — unauthenticated, noindex, no-store, no-referrer
        if (/^\/proof\/[^/]+$/.test(normPath)) {
          if (method !== "GET" && method !== "HEAD") {
            return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
          }
          const resp = await serveProtectedStaticHtml(env, request, "/app.html", {
            noStore: true,
            noIndex: true,
            normPath,
            hostInfo,
            preferAssetPath: "/console.html"
          });
          const headers = new Headers(resp.headers);
          headers.set("Cache-Control", "no-store");
          headers.set("X-Robots-Tag", "noindex, nofollow");
          headers.set("Referrer-Policy", "no-referrer");
          return new Response(method === "HEAD" ? null : resp.body, {
            status: resp.status,
            headers
          });
        }

        if (isAdminRoutePath(normPath)) {
          if (method !== "GET" && method !== "HEAD") {
            return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
          }
          const user = await getAuthenticatedUserV12(request, env);
          if (!user) {
            const safeNext = normPath === "/admin" || normPath === "/admin.html" ? "/admin" : url.pathname;
            const encodedNext = safeNext === "/admin" ? "/admin" : encodeURIComponent(safeNext);
            return buildRedirectResponse(`${url.origin}/login?next=${encodedNext}`, 302);
          }
          if (user.role !== "admin" || Number(user.email_verified) !== 1) {
            await writeRedactedAuditLog(env, {
              userId: user.id,
              actorType: "user",
              eventType: "security.admin_portal_denied",
              targetId: url.pathname,
              ipAddress: clientIp,
              requestId,
              outcome: "denied"
            });
            const consoleHref = hostInfo.isGootesterFamily ? `${dashboardOrigin}/app` : "/app";
            const homeHref = hostInfo.isGootesterFamily ? `${publicOrigin}/` : "/";
            return new Response(
              method === "HEAD" ? null : renderForbiddenAdminHtml(user.email, { consoleHref, homeHref }),
              {
                status: 403,
                headers: {
                  "Content-Type": "text/html; charset=utf-8",
                  "Cache-Control": "no-store",
                  "X-Robots-Tag": "noindex, nofollow",
                  "X-Request-Id": requestId,
                  ...SECURITY_HEADERS
                }
              }
            );
          }
          return serveProtectedStaticHtml(env, request, "/admin.html", {
            noStore: true,
            noIndex: true,
            normPath,
            hostInfo
          });
        }

        if (isCustomerRoutePath(normPath)) {
          if (method !== "GET" && method !== "HEAD") {
            return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
          }
          const t0 = Date.now();
          let user = null;
          let bootPayload = null;
          let prefetchedAssetResp = null;

          const sessionCookieName = getSessionCookieName(env);
          const candidateTokens = parseCookieValues(request, sessionCookieName)
            .filter((tok) => tok.length >= 16 && tok.length <= 256)
            .slice(0, 8);

          if (method === "GET" && candidateTokens.length === 1) {
            // Fast 1-RTT path: authenticate + fetch overview/identities/group in ONE single D1 .batch()
            // IN PARALLEL with fetching /console.html from static assets!
            const sessionHash = await sha256Hex(candidateTokens[0]);
            const assetFetchPromise =
              env?.ASSETS && typeof env.ASSETS.fetch === "function"
                ? env.ASSETS.fetch(new Request(new URL("/console.html", request.url), { method: "GET" })).catch(() => null)
                : Promise.resolve(null);
            const [singleBoot, fetchedConsoleAsset] = await Promise.all([
              getConsoleHtmlBootSingleBatch(env, sessionHash).catch(() => null),
              assetFetchPromise
            ]);
            prefetchedAssetResp = fetchedConsoleAsset;
            if (singleBoot) {
              user = singleBoot.user;
              bootPayload = singleBoot.boot;
            }
          } else {
            user = await getAuthenticatedUserV12(request, env, { touchIdle: false });
          }

          if (!user) {
            const rawPlan = (url.searchParams.get("plan") || "").toLowerCase();
            const loginDest = VALID_PLAN_PARAMS.has(rawPlan)
              ? `${url.origin}/login?plan=${encodeURIComponent(rawPlan)}`
              : `${url.origin}/login?next=${encodeURIComponent(`${url.pathname}${url.search}`)}`;
            return buildRedirectResponse(loginDest, 302);
          }
          if (Number(user.email_verified) !== 1) {
            const verifyQs = new URLSearchParams({
              pending: "1",
              reason: "EMAIL_VERIFICATION_REQUIRED"
            });
            if (user.email) verifyQs.set("email", user.email);
            return buildRedirectResponse(`${url.origin}/verify-email?${verifyQs.toString()}`, 302);
          }
          if (method === "GET" && !bootPayload) {
            try {
              bootPayload = await buildFastHtmlConsoleBoot(env, user);
            } catch (_) {
              bootPayload = null;
            }
          }
          const bootDurMs = Date.now() - t0;
          const rootDataAttr = bootPayload
            ? {
                name: "data-gt-boot",
                value: JSON.stringify(bootPayload),
                removeBootPreloadLink: true
              }
            : null;
          return serveProtectedStaticHtml(env, request, "/app.html", {
            noStore: true,
            noIndex: true,
            normPath,
            hostInfo,
            preferAssetPath: "/console.html",
            prefetchedAssetResp,
            rootDataAttr,
            extraHeaders: {
              Link: "</api/app/boot>; rel=preload; as=fetch; crossorigin=use-credentials",
              "Server-Timing": `boot;dur=${bootDurMs}`
            }
          });
        }

        if (isAuthOnlySpaRoutePath(normPath)) {
          if (method !== "GET" && method !== "HEAD") {
            return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
          }
          return serveProtectedStaticHtml(env, request, "/login.html", {
            noStore: true,
            noIndex: true,
            normPath,
            hostInfo
          });
        }

        if (
          normPath === "/login" ||
          normPath === "/login.html" ||
          normPath === "/register" ||
          normPath === "/register.html"
        ) {
          if (method !== "GET" && method !== "HEAD") {
            return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
          }
          const wantsStepUp = url.searchParams.get("stepup") === "1";
          const wantsSwitch = url.searchParams.get("switch") === "1";
          const hasLinkToken = Boolean(url.searchParams.get("link_token"));
          const user = await getAuthenticatedUserV12(request, env, { touchIdle: false });
          const allowAdminHostSwitch = hostInfo.isAdminHost && user && user.role !== "admin";
          if (user && Number(user.email_verified) === 1 && !wantsStepUp && !wantsSwitch && !hasLinkToken && !allowAdminHostSwitch) {
            const safeNext = sanitizeNextPath(url.searchParams.get("next"));
            const targetAdminOrigin = hostInfo.isGootesterFamily ? adminOrigin : url.origin;
            const targetDashOrigin = hostInfo.isGootesterFamily ? dashboardOrigin : url.origin;
            if (safeNext && safeNext.startsWith("/admin") && user.role === "admin") {
              return buildRedirectResponse(`${targetAdminOrigin}${safeNext}`, 302);
            }
            if (hostInfo.isAdminHost && user.role === "admin") {
              return buildRedirectResponse(`${targetAdminOrigin}/admin`, 302);
            }
            if (safeNext && safeNext.startsWith("/app")) {
              return buildRedirectResponse(`${targetDashOrigin}${safeNext}`, 302);
            }
            const rawPlan = (url.searchParams.get("plan") || "").toLowerCase();
            const dest = VALID_PLAN_PARAMS.has(rawPlan)
              ? `${targetDashOrigin}/app?plan=${encodeURIComponent(rawPlan)}`
              : `${targetDashOrigin}/app`;
            return buildRedirectResponse(dest, 302);
          }
          const authRootAttr =
            method === "GET" && user
              ? {
                  name: "data-gt-auth",
                  value: JSON.stringify({
                    id: user.id,
                    email: user.email,
                    name: user.name,
                    avatar_url: user.avatar_url || null,
                    auth_provider: user.auth_provider,
                    email_verified: user.email_verified,
                    role: user.role,
                    has_password: user.has_password,
                    fresh_idp_stepup_available: user.fresh_idp_stepup_available
                  })
                }
              : null;
          return serveProtectedStaticHtml(env, request, "/login.html", {
            noStore: true,
            noIndex: true,
            normPath,
            hostInfo,
            rootDataAttr: authRootAttr
          });
        }

        // Public static assets & public SPA routes
        if (method !== "GET" && method !== "HEAD") {
          return methodNotAllowed(request, ["GET", "HEAD"], requestId, corsHeaders);
        }
        if (isPublicSpaRoutePath(normPath)) {
          const statusOverride = normPath === "/403" ? 403 : normPath === "/404" ? 404 : null;
          const isErrorRoute = normPath === "/403" || normPath === "/404" || normPath === "/error";
          if (!isErrorRoute && acceptsMarkdownExplicitly(request)) {
            const mdMirrorPath = resolveMarkdownMirrorPathForRoute(normPath);
            const mdBody = mdMirrorPath ? buildMarkdownMirrorForPath(mdMirrorPath, { publicOrigin }) : null;
            if (mdBody) {
              const canonicalHtmlPath = normPath === "/index.html" ? "/" : normPath;
              return new Response(method === "HEAD" ? null : mdBody, {
                status: 200,
                headers: {
                  "Content-Type": "text/markdown; charset=utf-8",
                  "Cache-Control": "public, max-age=3600",
                  Vary: "Accept",
                  "X-Robots-Tag": isStaging ? INDEX_ROBOTS_NOINDEX_NOFOLLOW : "noindex",
                  Link: `<${publicOrigin}${canonicalHtmlPath}>; rel="canonical"`,
                  "X-Request-Id": requestId,
                  ...SECURITY_HEADERS
                }
              });
            }
          }
          const pageParam = Math.max(1, Number.parseInt(url.searchParams.get("page") || "1", 10) || 1);
          const noStore = normPath === "/support" || isErrorRoute;
          return serveProtectedStaticHtml(env, request, "/index.html", {
            noStore,
            noIndex: isErrorRoute,
            statusOverride,
            normPath,
            hostInfo,
            page: pageParam
          });
        }
        if (env?.ASSETS && typeof env.ASSETS.fetch === "function") {
          if (looksLikeStaticAssetPath(normPath)) {
            const assetResp = await env.ASSETS.fetch(request);
            const headers = new Headers(assetResp.headers);
            headers.set("X-Request-Id", requestId);
            if (assetResp.status === 200) {
              if (
                normPath.startsWith("/assets/") &&
                !normPath.startsWith("/assets/brand/") &&
                !normPath.startsWith("/assets/landing/") &&
                !normPath.startsWith("/assets/blog/") &&
                !normPath.startsWith("/assets/og/") &&
                /-[a-z0-9_-]{6,}\.(js|css)$/i.test(normPath)
              ) {
                headers.set("Cache-Control", "public, max-age=31536000, immutable");
              } else if (
                normPath === "/manifest.webmanifest" ||
                normPath === "/favicon.ico" ||
                normPath === "/apple-touch-icon.png" ||
                normPath.startsWith("/assets/brand/") ||
                normPath.startsWith("/assets/landing/") ||
                normPath.startsWith("/assets/blog/") ||
                normPath.startsWith("/assets/og/") ||
                normPath.startsWith("/styles/")
              ) {
                headers.set("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
              }
            }
            for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
              headers.set(k, v);
            }
            return new Response(method === "HEAD" ? null : assetResp.body, {
              status: assetResp.status,
              headers
            });
          }
          // Unknown non-API HTML path: preserve truthful HTTP 404 status with SPA 404 shell
          return serveProtectedStaticHtml(env, request, "/index.html", {
            noStore: true,
            noIndex: true,
            statusOverride: 404,
            normPath: "/404",
            hostInfo
          });
        }
        return new Response("GOOtester V12 Edge", {
          status: 200,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "X-Request-Id": requestId,
            ...SECURITY_HEADERS
          }
        });
      }

      // =====================================================================
      // 1. PUBLIC SUMMARY ENDPOINT (/api/public/summary)
      // =====================================================================
      if (url.pathname === "/api/public/summary") {
        if (method !== "GET") {
          return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
        }
        const [inv, defaultGroup, availability, settings, policyVersions] = await Promise.all([
          getDeviceInventory(env, { limit: 1, offset: 0 }).catch(() => ({
            active_approved_count: 0,
            total_registered_count: 0
          })),
          getDefaultGoogleGroup(env),
          getPlanAvailability(env).catch(() => ({
            ok: true,
            as_of: new Date().toISOString(),
            sales_enabled: false,
            sales_recruitment_mode: "strict_pre_enrolled",
            roster_summary: { available_humans: 0, verified_active_testers: 0 },
            plans: Object.fromEntries(
              Object.entries(PLAN_TERMS_V12A).map(([k, p]) => [
                k,
                {
                  ...p,
                  verified_supply: 0,
                  purchasable: false,
                  fulfillment_mode: "strict_pre_enrolled",
                  capacity_status: "blocked_insufficient_capacity",
                  block_reason: "INSUFFICIENT_VERIFIED_TESTER_CAPACITY"
                }
              ])
            )
          })),
          getDodoSettings(env),
          getPolicyVersions(env)
        ]);
        const dodoEnv = resolveDodoEnvironment(env, settings);
        const asOf = availability?.as_of || new Date().toISOString();
        const verifiedAvailableTesters = Number(availability?.roster_summary?.available_humans ?? 0);
        const salesRecruitmentMode = availability?.sales_recruitment_mode || "strict_pre_enrolled";

        // Merge authoritative Rev 2 capacity availability into plans & pricing (INV-05 Single Source of Truth)
        const plansWithCapacity = {};
        for (const [tierKey, basePlan] of Object.entries(PRICING_PLANS_V12)) {
          const capPlan = availability?.plans?.[tierKey] || {};
          const purchasable = Boolean(capPlan.purchasable);
          plansWithCapacity[tierKey] = {
            ...basePlan,
            amount_minor: basePlan.amount_cents,
            buffer_days: Number(
              capPlan.buffer_days ?? basePlan?.buffer_days ?? (tierKey === "standard" ? 2 : tierKey === "premium" ? 3 : 0)
            ),
            verified_supply: capPlan.verified_supply ?? 0,
            verified_available_testers: verifiedAvailableTesters,
            available: purchasable,
            purchasable,
            fulfillment_mode: capPlan.fulfillment_mode || salesRecruitmentMode,
            capacity_status: capPlan.capacity_status || (purchasable ? "available" : "blocked_insufficient_capacity"),
            block_reason: capPlan.block_reason ?? (purchasable ? null : "INSUFFICIENT_VERIFIED_TESTER_CAPACITY")
          };
        }

        return jsonEnvelope(
          request,
          {
            platform: "gootester.com",
            api_version: "v12",
            payment_provider: "Dodo Payments",
            payment_environment: dodoEnv,
            default_google_group: defaultGroup,
            capabilities: {
              automated_device_qa: true,
              human_closed_testing_coordination: true,
              automated_runs_count_as_human_testers: false,
              production_approval_guaranteed: false
            },
            observed_approved_devices: Number(inv.active_approved_count || 0),
            total_registered_devices: Number(inv.total_registered_count || 0),
            verified_available_testers: verifiedAvailableTesters,
            human_capacity: {
              sales_enabled: Boolean(availability?.sales_enabled),
              sales_recruitment_mode: salesRecruitmentMode,
              available_verified_humans: verifiedAvailableTesters,
              verified_active_testers: Number(availability?.roster_summary?.verified_active_testers ?? 0),
              roster_summary: availability?.roster_summary || null
            },
            scope_note:
              salesRecruitmentMode === "managed_on_demand"
                ? "Managed Google Play closed testing with real consented human testers recruited after Play Console setup is confirmed; automated physical device QA is optional operational QA and never substitutes for human testers."
                : "Managed Google Play closed testing with real consented human testers; automated physical device QA is optional operational QA and never substitutes for human testers. Plans with insufficient verified human capacity are blocked from checkout.",
            as_of: asOf,
            plans: plansWithCapacity,
            pricing: plansWithCapacity,
            policy_versions: policyVersions,
            support_channel: {
              enabled: true,
              email: "support@gootester.com",
              ticket_portal_enabled: true
            }
          },
          200,
          requestId,
          corsHeaders,
          { as_of: asOf }
        );
      }

      // =====================================================================
      // 1B. PUBLIC ENGINEERING BLOG API (/api/public/blog & /api/public/blog/:slug)
      // =====================================================================
      if (url.pathname === "/api/public/blog") {
        if (method !== "GET") {
          return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
        }
        return jsonEnvelope(
          request,
          {
            total_articles: BLOG_ARTICLES.length,
            categories: BLOG_CATEGORIES,
            articles: BLOG_ARTICLES.map((art) => ({
              slug: art.slug,
              guideNumber: art.guideNumber,
              title: art.title,
              subtitle: art.subtitle,
              metaDescription: art.metaDescription,
              category: art.category,
              categoryLabel: art.categoryLabel,
              publishedAt: art.publishedAt,
              updatedAt: art.updatedAt,
              readingTimeMinutes: art.readingTimeMinutes,
              wordCount: art.wordCount,
              canonicalPath: art.canonicalPath,
              featured: Boolean(art.featured),
              heroImage: art.heroImage,
              tags: art.tags
            }))
          },
          200,
          requestId,
          corsHeaders
        );
      }

      if (url.pathname.startsWith("/api/public/blog/")) {
        if (method !== "GET") {
          return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
        }
        const slug = url.pathname.slice("/api/public/blog/".length);
        const article = getBlogArticleBySlug(slug);
        if (!article) {
          return errorEnvelope(
            request,
            404,
            "BLOG_ARTICLE_NOT_FOUND",
            `Unknown blog guide slug '${slug}'.`,
            requestId,
            corsHeaders
          );
        }
        return jsonEnvelope(request, { article }, 200, requestId, corsHeaders);
      }

      // =====================================================================
      // 1C. WAVE V16 PUBLIC SHAREABLE READ-ONLY PROOF API (/api/public/proof/*)
      // =====================================================================
      const publicProofShotMatch = /^\/api\/public\/proof\/([^/]+)\/screenshot\/([^/]+)$/.exec(url.pathname);
      if (publicProofShotMatch) {
        const proofHeaders = {
          "Cache-Control": "no-store",
          "X-Robots-Tag": "noindex, nofollow",
          "Referrer-Policy": "no-referrer"
        };
        if (method !== "GET") {
          return errorEnvelope(
            request,
            405,
            "METHOD_NOT_ALLOWED",
            `Method ${request.method} is not allowed for this endpoint. Allowed: GET.`,
            requestId,
            { ...corsHeaders, ...proofHeaders, Allow: "GET" }
          );
        }
        const rl = await enforceRateLimit(env, `public_proof_shot:${clientIp}`, 120, 60, true);
        if (!rl.allowed) {
          return errorEnvelope(
            request,
            rl.status || 429,
            rl.code || "RATE_LIMIT_EXCEEDED",
            rl.message || "Too many proof screenshot requests. Please try again shortly.",
            requestId,
            { ...corsHeaders, ...proofHeaders }
          );
        }
        const token = decodeURIComponent(publicProofShotMatch[1]);
        const artifactId = decodeURIComponent(publicProofShotMatch[2]);
        const res = await getPublicProofScreenshot(env, token, artifactId);
        if (!res.ok) {
          return mapGrowthEnvelopeResponse(request, res, requestId, corsHeaders, proofHeaders);
        }
        return new Response(res.body, {
          status: 200,
          headers: {
            ...SECURITY_HEADERS,
            ...corsHeaders,
            ...proofHeaders,
            "Content-Type": res.contentType,
            "Content-Length": String(res.byteSize),
            "X-Request-Id": requestId
          }
        });
      }

      const publicProofMatch = /^\/api\/public\/proof\/([^/]+)$/.exec(url.pathname);
      if (publicProofMatch) {
        const proofHeaders = {
          "Cache-Control": "no-store",
          "X-Robots-Tag": "noindex, nofollow",
          "Referrer-Policy": "no-referrer"
        };
        if (method !== "GET") {
          return errorEnvelope(
            request,
            405,
            "METHOD_NOT_ALLOWED",
            `Method ${request.method} is not allowed for this endpoint. Allowed: GET.`,
            requestId,
            { ...corsHeaders, ...proofHeaders, Allow: "GET" }
          );
        }
        const rl = await enforceRateLimit(env, `public_proof:${clientIp}`, 60, 60, true);
        if (!rl.allowed) {
          return errorEnvelope(
            request,
            rl.status || 429,
            rl.code || "RATE_LIMIT_EXCEEDED",
            rl.message || "Too many proof link requests. Please try again shortly.",
            requestId,
            { ...corsHeaders, ...proofHeaders }
          );
        }
        const token = decodeURIComponent(publicProofMatch[1]);
        const res = await getPublicProofByToken(env, token);
        return mapGrowthEnvelopeResponse(request, res, requestId, corsHeaders, proofHeaders);
      }

      // =====================================================================
      // 2. AUTHENTICATION & IDENTITY ENDPOINTS (/api/auth/*)
      // =====================================================================
      if (url.pathname.startsWith("/api/auth/")) {
        if (url.pathname === "/api/auth/me") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const user = await getAuthenticatedUserV12(request, env);
          if (!user) {
            if (url.searchParams.get("soft") === "1") {
              return jsonEnvelope(
                request,
                { authenticated: false, user: null },
                200,
                requestId,
                { ...corsHeaders, "Cache-Control": "no-store" }
              );
            }
            return errorEnvelope(request, 401, "UNAUTHENTICATED", "Authentication required.", requestId, corsHeaders);
          }
          const [stepupVerified, identitiesRes] = await Promise.all([
            user.role === "admin" ? hasActiveAdminStepUp(env, user, request, fetchFn) : Promise.resolve(false),
            env.DB.prepare(
              "SELECT id, provider, provider_email, email_verified, created_at FROM user_identities WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at ASC"
            )
              .bind(user.id)
              .all()
              .catch(() => ({ results: [] }))
          ]);
          const identities = (identitiesRes?.results || []).map((idRow) => ({
            id: idRow.id,
            provider: idRow.provider,
            provider_email: idRow.provider_email || null,
            email_verified: Number(idRow.email_verified) === 1,
            created_at: idRow.created_at
          }));
          return jsonEnvelope(
            request,
            { authenticated: true, user: { ...user, stepup_verified: stepupVerified, identities } },
            200,
            requestId,
            corsHeaders
          );
        }

        if (url.pathname === "/api/auth/register") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const csrf = verifyCsrf(request, url, env);
          if (!csrf.ok) return errorEnvelope(request, csrf.status, csrf.code, csrf.message, requestId, corsHeaders);

          const rl = await enforceRateLimit(env, `auth_reg:${clientIp}`, 10, 300, true);
          if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);

          const parsed = await readValidatedJson(request, 16384);
          if (!parsed.ok) return errorEnvelope(request, parsed.status, parsed.code, parsed.message, requestId, corsHeaders);

          const res = await registerEmailUser(env, parsed.data, { ipAddress: clientIp, requestId });
          if (res.ok && (res.verification_otp_for_delivery || res.verification_token_for_delivery)) {
            const delivery = await deliverAuthTokenIfHooked(env, {
              purpose: "verify_email",
              email: normalizeEmail(parsed.data?.email),
              otp_code: res.verification_otp_for_delivery,
              token: res.verification_token_for_delivery,
              expires_in_minutes: res.expires_in_minutes || 10,
              recipient_name: res.recipient_name || "",
              request_id: requestId
            });
            const isProdUnconfigured = !isLocalOrTestEnv(env) && delivery?.provider === "unconfigured";
            if ((delivery && delivery.provider === "cloudflare_email_sending" && !delivery.ok) || isProdUnconfigured) {
              res.delivery_warning = "Email delivery is temporarily delayed. You can resend your 6-digit code on the next screen.";
            }
          }
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/auth/verify-email") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const csrf = verifyCsrf(request, url, env);
          if (!csrf.ok) return errorEnvelope(request, csrf.status, csrf.code, csrf.message, requestId, corsHeaders);

          const rl = await enforceRateLimit(env, `auth_verify:${clientIp}`, 20, 300, true);
          if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);

          const parsed = await readValidatedJson(request, 8192);
          if (!parsed.ok) return errorEnvelope(request, parsed.status, parsed.code, parsed.message, requestId, corsHeaders);

          const normVerifyEmail = normalizeEmail(parsed.data?.email);
          if (normVerifyEmail) {
            const emailHash = (await sha256Hex(normVerifyEmail)).slice(0, 24);
            const emailRl = await enforceRateLimit(env, `auth_verify_em:${emailHash}`, 15, 300, true);
            if (!emailRl.allowed) return errorEnvelope(request, emailRl.status, emailRl.code, emailRl.message, requestId, corsHeaders);
          }

          const rawOtp = parsed.data?.code ?? parsed.data?.otp;
          const res =
            rawOtp !== undefined && rawOtp !== null && String(rawOtp).trim() !== ""
              ? await verifyEmailOtp(
                  env,
                  request,
                  { email: parsed.data?.email, code: rawOtp },
                  { ipAddress: clientIp, requestId }
                )
              : await verifyEmailToken(env, parsed.data?.token, { ipAddress: clientIp, requestId });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/auth/resend-verification") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const csrf = verifyCsrf(request, url, env);
          if (!csrf.ok) return errorEnvelope(request, csrf.status, csrf.code, csrf.message, requestId, corsHeaders);

          const rl = await enforceRateLimit(env, `auth_resend:${clientIp}`, 8, 300, true);
          if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);

          const parsed = await readValidatedJson(request, 8192);
          if (!parsed.ok) return errorEnvelope(request, parsed.status, parsed.code, parsed.message, requestId, corsHeaders);

          const normResendEmail = normalizeEmail(parsed.data?.email);
          if (normResendEmail) {
            const emailHash = (await sha256Hex(normResendEmail)).slice(0, 24);
            const emailRl = await enforceRateLimit(env, `auth_resend_em:${emailHash}`, 5, 300, true);
            if (!emailRl.allowed) return errorEnvelope(request, emailRl.status, emailRl.code, emailRl.message, requestId, corsHeaders);
          }

          const res = await requestEmailVerificationResend(env, parsed.data?.email, {
            ipAddress: clientIp,
            requestId
          });
          if (res.ok && (res.verification_otp_for_delivery || res.verification_token_for_delivery)) {
            const delivery = await deliverAuthTokenIfHooked(env, {
              purpose: "verify_email",
              email: normResendEmail,
              otp_code: res.verification_otp_for_delivery,
              token: res.verification_token_for_delivery,
              expires_in_minutes: res.expires_in_minutes || 10,
              recipient_name: res.recipient_name || "",
              request_id: requestId
            });
            const isProdUnconfigured = !isLocalOrTestEnv(env) && delivery?.provider === "unconfigured";
            if ((delivery && delivery.provider === "cloudflare_email_sending" && !delivery.ok) || isProdUnconfigured) {
              return errorEnvelope(
                request,
                503,
                "EMAIL_DELIVERY_FAILED",
                "We could not deliver your verification code right now. Please try again in a moment.",
                requestId,
                corsHeaders
              );
            }
          }
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/auth/password-reset/request" || url.pathname === "/api/auth/reset-request") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const csrf = verifyCsrf(request, url, env);
          if (!csrf.ok) return errorEnvelope(request, csrf.status, csrf.code, csrf.message, requestId, corsHeaders);

          const rl = await enforceRateLimit(env, `auth_reset_req:${clientIp}`, 8, 300, true);
          if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);

          const parsed = await readValidatedJson(request, 8192);
          if (!parsed.ok) return errorEnvelope(request, parsed.status, parsed.code, parsed.message, requestId, corsHeaders);

          const normResetEmail = normalizeEmail(parsed.data?.email);
          if (normResetEmail) {
            const emailHash = (await sha256Hex(normResetEmail)).slice(0, 24);
            const emailRl = await enforceRateLimit(env, `auth_reset_em:${emailHash}`, 5, 300, true);
            if (!emailRl.allowed) return errorEnvelope(request, emailRl.status, emailRl.code, emailRl.message, requestId, corsHeaders);
          }

          const res = await requestPasswordReset(env, parsed.data?.email, { ipAddress: clientIp, requestId });
          if (res.ok && (res.reset_otp_for_delivery || res.reset_token_for_delivery)) {
            const delivery = await deliverAuthTokenIfHooked(env, {
              purpose: "reset_password",
              email: normResetEmail,
              otp_code: res.reset_otp_for_delivery,
              token: res.reset_token_for_delivery,
              expires_in_minutes: res.expires_in_minutes || 10,
              recipient_name: res.recipient_name || "",
              request_id: requestId
            });
            const isProdUnconfigured = !isLocalOrTestEnv(env) && delivery?.provider === "unconfigured";
            if ((delivery && delivery.provider === "cloudflare_email_sending" && !delivery.ok) || isProdUnconfigured) {
              return errorEnvelope(
                request,
                503,
                "EMAIL_DELIVERY_FAILED",
                "We could not deliver your password reset code right now. Please try again in a moment.",
                requestId,
                corsHeaders
              );
            }
          }
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/auth/password-reset/confirm" || url.pathname === "/api/auth/reset") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const csrf = verifyCsrf(request, url, env);
          if (!csrf.ok) return errorEnvelope(request, csrf.status, csrf.code, csrf.message, requestId, corsHeaders);

          const rl = await enforceRateLimit(env, `auth_reset_conf:${clientIp}`, 12, 300, true);
          if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);

          const parsed = await readValidatedJson(request, 8192);
          if (!parsed.ok) return errorEnvelope(request, parsed.status, parsed.code, parsed.message, requestId, corsHeaders);

          const normConfEmail = normalizeEmail(parsed.data?.email);
          if (normConfEmail) {
            const emailHash = (await sha256Hex(normConfEmail)).slice(0, 24);
            const emailRl = await enforceRateLimit(env, `auth_reset_conf_em:${emailHash}`, 10, 300, true);
            if (!emailRl.allowed) return errorEnvelope(request, emailRl.status, emailRl.code, emailRl.message, requestId, corsHeaders);
          }

          const res = await confirmPasswordReset(
            env,
            {
              token: parsed.data?.token,
              email: parsed.data?.email,
              code: parsed.data?.code ?? parsed.data?.otp,
              new_password: parsed.data?.new_password ?? parsed.data?.password
            },
            { ipAddress: clientIp, requestId }
          );
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/auth/login") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const csrf = verifyCsrf(request, url, env);
          if (!csrf.ok) return errorEnvelope(request, csrf.status, csrf.code, csrf.message, requestId, corsHeaders);

          const rl = await enforceRateLimit(env, `auth_login:${clientIp}`, 12, 300, true);
          if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);

          const parsed = await readValidatedJson(request, 8192);
          if (!parsed.ok) return errorEnvelope(request, parsed.status, parsed.code, parsed.message, requestId, corsHeaders);

          const normLoginEmail = normalizeEmail(parsed.data?.email);
          if (normLoginEmail) {
            const emailHash = (await sha256Hex(normLoginEmail)).slice(0, 24);
            const emailRl = await enforceRateLimit(env, `auth_login_em:${emailHash}`, 12, 300, true);
            if (!emailRl.allowed) return errorEnvelope(request, emailRl.status, emailRl.code, emailRl.message, requestId, corsHeaders);
          }

          const res = await loginEmailUser(env, request, parsed.data, { ipAddress: clientIp, requestId });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/auth/google/start" || url.pathname === "/api/auth/github/start") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const rl = await enforceRateLimit(env, `auth_oauth_start:${clientIp}`, 25, 300, true);
          if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);

          const provider = url.pathname.includes("/google/") ? "google" : "github";
          const currentUser = await getAuthenticatedUserV12(request, env);
          const linkUserId =
            url.searchParams.get("link") === "1" && currentUser && Number(currentUser.email_verified) === 1
              ? currentUser.id
              : null;

          const defaultNextForHost = hostInfo.isAdminHost ? "/admin" : "";
          const startRes = await startOAuthFlow(
            env,
            provider,
            {
              origin: url.origin,
              nextPath: url.searchParams.get("next") || defaultNextForHost,
              planTier: url.searchParams.get("plan") || "",
              linkUserId
            },
            { ipAddress: clientIp, requestId }
          );
          if (!startRes.ok) {
            return errorEnvelope(request, startRes.status, startRes.code, startRes.message, requestId, corsHeaders);
          }
          return buildRedirectResponse(startRes.redirect_url, 302, [startRes.setCookieHeader], {
            "X-Request-Id": requestId
          });
        }

        if (url.pathname === "/api/auth/google/callback" || url.pathname === "/api/auth/github/callback") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const rl = await enforceRateLimit(env, `auth_oauth_cb:${clientIp}`, 25, 300, true);
          if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);

          const provider = url.pathname.includes("/google/") ? "google" : "github";
          const errParam = (url.searchParams.get("error") || "").trim();
          if (errParam) {
            return buildRedirectResponse(
              `${url.origin}/login?error=${encodeURIComponent(errParam.slice(0, 64))}`,
              302,
              [],
              { "X-Request-Id": requestId }
            );
          }

          const cbRes = await completeOAuthCallback(
            env,
            provider,
            request,
            {
              code: url.searchParams.get("code") || "",
              state: url.searchParams.get("state") || "",
              origin: url.origin,
              fetchFn
            },
            { ipAddress: clientIp, requestId }
          );

          if (!cbRes.ok) {
            const qs = new URLSearchParams({ error: cbRes.code || "OAUTH_FAILED", provider });
            if (cbRes.code === "LINK_CONFIRMATION_REQUIRED" && cbRes.link_token_for_confirmation) {
              await deliverAuthTokenIfHooked(env, {
                purpose: "link_identity",
                provider,
                token: cbRes.link_token_for_confirmation,
                request_id: requestId
              });
              qs.set("link_token", cbRes.link_token_for_confirmation);
            }
            return buildRedirectResponse(
              `${url.origin}/login?${qs.toString()}`,
              302,
              cbRes.setCookieHeaders || [],
              { "X-Request-Id": requestId, "Referrer-Policy": "no-referrer" }
            );
          }

          const targetAdminOrigin = hostInfo.isGootesterFamily ? adminOrigin : url.origin;
          const targetDashOrigin = hostInfo.isGootesterFamily ? dashboardOrigin : url.origin;
          let targetDest = `${targetDashOrigin}/app`;
          if (cbRes.next_path && cbRes.next_path.startsWith("/admin") && cbRes.user?.role === "admin") {
            targetDest = `${targetAdminOrigin}${cbRes.next_path}`;
          } else if (hostInfo.isAdminHost) {
            targetDest = `${targetAdminOrigin}/admin`;
          } else if (cbRes.next_path && cbRes.next_path.startsWith("/app")) {
            targetDest = `${targetDashOrigin}${cbRes.next_path}`;
          } else if (VALID_PLAN_PARAMS.has(cbRes.plan_tier)) {
            targetDest = `${targetDashOrigin}/app/plans?tier=${encodeURIComponent(cbRes.plan_tier)}&start=1`;
          }
          return buildRedirectResponse(targetDest, 302, cbRes.setCookieHeaders || [], {
            "X-Request-Id": requestId
          });
        }

        if (url.pathname === "/api/auth/link/confirm") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const csrf = verifyCsrf(request, url, env);
          if (!csrf.ok) return errorEnvelope(request, csrf.status, csrf.code, csrf.message, requestId, corsHeaders);

          const rl = await enforceRateLimit(env, `auth_link:${clientIp}`, 12, 300, true);
          if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);

          const parsed = await readValidatedJson(request, 8192);
          if (!parsed.ok) return errorEnvelope(request, parsed.status, parsed.code, parsed.message, requestId, corsHeaders);

          const authUser = await getAuthenticatedUserV12(request, env);
          const linkInput = {
            token: parsed.data?.token || parsed.data?.link_token || "",
            email: parsed.data?.email,
            password: parsed.data?.password
          };
          const res = await confirmIdentityLink(env, authUser, linkInput, request, {
            ipAddress: clientIp,
            requestId
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/auth/identities/unlink") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const csrf = verifyCsrf(request, url, env);
          if (!csrf.ok) return errorEnvelope(request, csrf.status, csrf.code, csrf.message, requestId, corsHeaders);

          const user = await getAuthenticatedUserV12(request, env);
          if (!user) return errorEnvelope(request, 401, "AUTHENTICATION_REQUIRED", "Authentication required.", requestId, corsHeaders);

          const parsed = await readValidatedJson(request, 8192);
          if (!parsed.ok) return errorEnvelope(request, parsed.status, parsed.code, parsed.message, requestId, corsHeaders);

          const res = await unlinkUserIdentity(env, user, parsed.data?.identity_id, {
            ipAddress: clientIp,
            requestId,
            request
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/auth/logout") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const csrf = verifyCsrf(request, url, env);
          if (!csrf.ok) return errorEnvelope(request, csrf.status, csrf.code, csrf.message, requestId, corsHeaders);

          const res = await logoutCurrentSession(request, env, { ipAddress: clientIp, requestId });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/auth/logout-all") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const csrf = verifyCsrf(request, url, env);
          if (!csrf.ok) return errorEnvelope(request, csrf.status, csrf.code, csrf.message, requestId, corsHeaders);

          const user = await getAuthenticatedUserV12(request, env);
          if (!user) return errorEnvelope(request, 401, "AUTHENTICATION_REQUIRED", "Authentication required.", requestId, corsHeaders);

          const res = await logoutAllSessions(env, user, { ipAddress: clientIp, requestId, request });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        return errorEnvelope(request, 404, "API_ROUTE_NOT_FOUND", "Unknown authentication endpoint.", requestId, corsHeaders);
      }

      // =====================================================================
      // 3. DODO PAYMENTS WEBHOOK (/api/webhooks/dodopayments)
      // =====================================================================
      if (url.pathname === "/api/webhooks/dodopayments") {
        if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
        const rl = await enforceRateLimit(env, `webhook_dodo:${clientIp}`, 120, 60, true);
        if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);

        const res = await handleDodoWebhook(env, request, {
          fetchFn,
          clientIp,
          requestId
        });
        if (res?.order_id && !res.duplicate) {
          if (res.lifecycle_state === "review_required" || res.fulfillment_state === "review_required") {
            runInBackground(
              ctx,
              sendOpsAlertEmail(env, {
                title: `Dodo webhook order requires review (${res.order_id})`,
                detail: `Order ${res.order_id} hit review_required (${res.code || res.review_reason || "reconciliation_check"}).`,
                severity: "critical",
                category: "dodo_webhook_review",
                href: `${adminOrigin}/admin/orders`,
                requestId,
                auditLogger: writeRedactedAuditLog
              })
            );
          } else if (res.ok && res.fulfilled === true) {
            runInBackground(
              ctx,
              (async () => {
                const ord = await env.DB.prepare(
                  `SELECT o.id, o.user_id, o.plan_tier, o.amount_cents, o.currency, o.provider, u.email, u.name
                   FROM payment_orders o INNER JOIN users u ON u.id = o.user_id
                   WHERE o.id = ? LIMIT 1`
                )
                  .bind(String(res.order_id))
                  .first()
                  .catch(() => null);
                if (ord?.user_id && Number(ord.amount_cents || 0) > 0 && String(ord.provider || "").toLowerCase() !== "promo_100") {
                  await rewardReferrerOnQualifyingPurchase(env, ord.user_id, ord.id, {
                    clientIp,
                    requestId
                  }).catch(() => {});
                }
                if (!ord?.email) return;
                const priceDisplay = `$${(Number(ord.amount_cents || 0) / 100).toFixed(2)} ${ord.currency || "USD"}`;
                await sendTransactionalEmail(env, {
                  to: ord.email,
                  subject: `Payment confirmed for your GOOtester ${ord.plan_tier || "closed testing"} plan`,
                  eyebrow: "PAYMENT RECEIPT",
                  heading: "Payment received — your plan is active",
                  greetingName: ord.name || "",
                  bodyLines: [
                    `We confirmed your payment (${priceDisplay}) for order ${ord.id}.`,
                    "Open your GOOtester developer console to bind your Android package ID and submit your Google Play closed testing opt-in URL."
                  ],
                  ctaLabel: "Open Developer Console",
                  ctaUrl: `${dashboardOrigin}/app`,
                  eventType: "payment_confirmed",
                  requestId,
                  auditLogger: writeRedactedAuditLog
                });
              })()
            );
          }
        }
        return mapResultToResponse(request, res, requestId, corsHeaders);
      }

      // =====================================================================
      // 4. SCOPED DEVELOPER CI BRIDGE (/api/v1/ci/*)
      // =====================================================================
      if (url.pathname.startsWith("/api/v1/ci/")) {
        const rl = await enforceRateLimit(env, `ci_api:${clientIp}`, 60, 60, true);
        if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);

        if (url.pathname === "/api/v1/ci/release") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const authRes = await authenticateApiKeyV12(request, env, { requiredScope: "ci:release" });
          if (!authRes.ok) {
            return errorEnvelope(request, authRes.status, authRes.code, authRes.message, requestId, corsHeaders);
          }
          const parsed = await readValidatedJson(request, 32768);
          if (!parsed.ok) return errorEnvelope(request, parsed.status, parsed.code, parsed.message, requestId, corsHeaders);

          const headerIdem = (request.headers.get("Idempotency-Key") || "").trim();
          const input = {
            ...parsed.data,
            idempotency_key: headerIdem || parsed.data?.idempotency_key
          };
          const res = await createOrSyncCiRelease(env, authRes.apiKey, input, { clientIp, requestId });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/v1/ci/status") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const authRes = await authenticateApiKeyV12(request, env, { requiredScope: "ci:read" });
          if (!authRes.ok) {
            return errorEnvelope(request, authRes.status, authRes.code, authRes.message, requestId, corsHeaders);
          }
          const res = await getCiStatusV12(env, authRes.apiKey, {
            campaign_id: url.searchParams.get("campaign_id") || "",
            app_package: url.searchParams.get("app_package") || ""
          });
          if (res.ok && res.campaign?.id) {
            const [hSum, scDto] = await Promise.all([
              computeHumanSummaryDTO(env, res.campaign.id).catch(() => null),
              computeServiceClockDTO(env, res.campaign.id).catch(() => null)
            ]);
            res.human_summary = hSum?.ok ? { ...hSum, service_clock: scDto?.service_clock || null } : null;
            res.service_clock = scDto?.service_clock || null;
            res.google_outcome = scDto?.google_clock || null;
          }
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        return errorEnvelope(request, 404, "API_ROUTE_NOT_FOUND", "Unknown CI endpoint.", requestId, corsHeaders);
      }

      // =====================================================================
      // 4b. V12-E SCOPED AGENTIC API V2 (/api/v1/agent/*)
      // =====================================================================
      if (url.pathname.startsWith("/api/v1/agent/")) {
        const rl = await enforceRateLimit(env, `agent_api:${clientIp}`, 120, 60, true);
        if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);

        if (url.pathname === "/api/v1/agent/pair/start") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const pairRl = await enforceRateLimit(env, `agent_pair_start:${clientIp}`, 20, 300, true);
          if (!pairRl.allowed) return errorEnvelope(request, pairRl.status, pairRl.code, pairRl.message, requestId, corsHeaders);

          const parsed = await readValidatedJson(request, 8192);
          if (!parsed.ok) return errorEnvelope(request, parsed.status, parsed.code, parsed.message, requestId, corsHeaders);
          const res = await startAgentDevicePairing(env, parsed.data, {
            origin: url.origin,
            clientIp,
            requestId
          });
          return mapAgentEnvelopeResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/v1/agent/pair/poll") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const pollRl = await enforceRateLimit(env, `agent_pair_poll:${clientIp}`, 60, 60, true);
          if (!pollRl.allowed) return errorEnvelope(request, pollRl.status, pollRl.code, pollRl.message, requestId, corsHeaders);

          const parsed = await readValidatedJson(request, 4096);
          if (!parsed.ok) return errorEnvelope(request, parsed.status, parsed.code, parsed.message, requestId, corsHeaders);
          const res = await pollAgentDevicePairing(env, parsed.data, { clientIp, requestId });
          return mapAgentEnvelopeResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/v1/agent/whoami") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const authRes = await authenticateApiKeyV12(request, env, { requiredScope: "agent:campaign:read" });
          if (!authRes.ok) {
            return errorEnvelope(request, authRes.status, authRes.code, authRes.message, requestId, corsHeaders);
          }
          const res = await agentWhoAmI(env, authRes.apiKey, { clientIp, requestId });
          return mapAgentEnvelopeResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/v1/agent/campaigns/bootstrap") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const authRes = await authenticateApiKeyV12(request, env, { requiredScope: "agent:campaign:write" });
          if (!authRes.ok) {
            return errorEnvelope(request, authRes.status, authRes.code, authRes.message, requestId, corsHeaders);
          }
          const parsed = await readValidatedJson(request, 32768);
          if (!parsed.ok) return errorEnvelope(request, parsed.status, parsed.code, parsed.message, requestId, corsHeaders);
          const headerIdem = (request.headers.get("Idempotency-Key") || "").trim();
          const res = await agentBootstrapCampaign(
            env,
            authRes.apiKey,
            { ...parsed.data, idempotency_key: headerIdem || parsed.data?.idempotency_key },
            { clientIp, requestId }
          );
          return mapAgentEnvelopeResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/v1/agent/accounts/upsert") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const authRes = await authenticateApiKeyV12(request, env, { requiredScope: "agent:release:write" });
          if (!authRes.ok) {
            return errorEnvelope(request, authRes.status, authRes.code, authRes.message, requestId, corsHeaders);
          }
          const parsed = await readValidatedJson(request, 65536);
          if (!parsed.ok) return errorEnvelope(request, parsed.status, parsed.code, parsed.message, requestId, corsHeaders);
          const res = await agentUpsertTestAccounts(env, authRes.apiKey, parsed.data, { clientIp, requestId });
          return mapAgentEnvelopeResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/v1/agent/releases/upload-url") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const authRes = await authenticateApiKeyV12(request, env, { requiredScopes: ["agent:release:write"] });
          if (!authRes.ok) {
            return errorEnvelope(request, authRes.status, authRes.code, authRes.message, requestId, corsHeaders);
          }
          const parsed = await readValidatedJson(request, 8192);
          if (!parsed.ok) return errorEnvelope(request, parsed.status, parsed.code, parsed.message, requestId, corsHeaders);
          const campaignId = String(parsed.data?.campaign_id || authRes.apiKey.campaign_id || "").trim();
          if (!campaignId) {
            return errorEnvelope(request, 400, "CAMPAIGN_ID_REQUIRED", "campaign_id is required.", requestId, corsHeaders);
          }
          const camp = await env.DB.prepare("SELECT id, user_id FROM campaigns WHERE id = ? LIMIT 1").bind(campaignId).first();
          if (!camp || camp.user_id !== authRes.apiKey.user_id || (authRes.apiKey.campaign_id && authRes.apiKey.campaign_id !== camp.id)) {
            return errorEnvelope(request, 403, "FORBIDDEN", "Not authorized for this campaign.", requestId, corsHeaders);
          }
          const uploadId = randomOpaqueToken("upl_", 10);
          const objectKey = `apks/${camp.id}/${uploadId}.apk`;
          const presigned = await generateR2PresignedPutUrl(env, {
            objectKey,
            contentType: "application/vnd.android.package-archive",
            expiresInSec: 900
          });
          return mapAgentEnvelopeResponse(request, presigned, requestId, corsHeaders);
        }

        if (url.pathname === "/api/v1/agent/releases/finalize-upload") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const authRes = await authenticateApiKeyV12(request, env, { requiredScopes: ["agent:release:write"] });
          if (!authRes.ok) {
            return errorEnvelope(request, authRes.status, authRes.code, authRes.message, requestId, corsHeaders);
          }
          const parsed = await readValidatedJson(request, 8192);
          if (!parsed.ok) return errorEnvelope(request, parsed.status, parsed.code, parsed.message, requestId, corsHeaders);
          const campaignId = String(parsed.data?.campaign_id || authRes.apiKey.campaign_id || "").trim();
          if (!campaignId) {
            return errorEnvelope(request, 400, "CAMPAIGN_ID_REQUIRED", "campaign_id is required.", requestId, corsHeaders);
          }
          if (authRes.apiKey.campaign_id && authRes.apiKey.campaign_id !== campaignId) {
            return errorEnvelope(request, 403, "CAMPAIGN_SCOPE_MISMATCH", "API key is not authorized for this campaign.", requestId, corsHeaders);
          }
          const res = await finalizeUploadedReleaseApk(
            env,
            { id: authRes.apiKey.user_id, role: "customer" },
            campaignId,
            parsed.data,
            { clientIp, requestId }
          );
          return mapAgentEnvelopeResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/v1/agent/releases/upload-binary") {
          if (method !== "PUT") return methodNotAllowed(request, ["PUT"], requestId, corsHeaders);
          const runQaParam = (url.searchParams.get("run_qa") || url.searchParams.get("auto_run") || "").trim().toLowerCase();
          const wantsQa = runQaParam === "1" || runQaParam === "true";
          const authRes = await authenticateApiKeyV12(request, env, {
            requiredScopes: wantsQa ? ["agent:release:write", "agent:qa:trigger"] : ["agent:release:write"]
          });
          if (!authRes.ok) {
            return errorEnvelope(request, authRes.status, authRes.code, authRes.message, requestId, corsHeaders);
          }
          const res = await agentUploadReleaseBinary(env, authRes.apiKey, request, { clientIp, requestId });
          return mapAgentEnvelopeResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/v1/agent/releases/upload-and-run") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const authRes = await authenticateApiKeyV12(request, env, {
            requiredScopes: ["agent:release:write", "agent:qa:trigger"]
          });
          if (!authRes.ok) {
            return errorEnvelope(request, authRes.status, authRes.code, authRes.message, requestId, corsHeaders);
          }
          const parsed = await readValidatedJson(request, 12 * 1024 * 1024);
          if (!parsed.ok) return errorEnvelope(request, parsed.status, parsed.code, parsed.message, requestId, corsHeaders);
          const headerIdem = (request.headers.get("Idempotency-Key") || "").trim();
          const res = await agentUploadReleaseAndRun(
            env,
            authRes.apiKey,
            { ...parsed.data, idempotency_key: headerIdem || parsed.data?.idempotency_key },
            { clientIp, requestId }
          );
          return mapAgentEnvelopeResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/v1/agent/ide-bundle") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const authRes = await authenticateApiKeyV12(request, env, { requiredScope: "agent:campaign:read" });
          if (!authRes.ok) {
            return errorEnvelope(request, authRes.status, authRes.code, authRes.message, requestId, corsHeaders);
          }
          const res = await getIdeBundleForAgent(env, authRes.apiKey, {
            campaignId: url.searchParams.get("campaign_id") || "",
            appPackage: url.searchParams.get("app_package") || "",
            framework: url.searchParams.get("framework") || "kotlin_compose",
            origin: url.origin
          });
          return mapAgentEnvelopeResponse(request, res, requestId, corsHeaders);
        }

        const agentPlaySyncedMatch = url.pathname.match(
          /^\/api\/v1\/agent\/campaigns\/([A-Za-z0-9_-]{3,80})\/play-track-synced$/
        );
        if (agentPlaySyncedMatch) {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const authRes = await authenticateApiKeyV12(request, env, { requiredScope: "agent:campaign:write" });
          if (!authRes.ok) {
            return errorEnvelope(request, authRes.status, authRes.code, authRes.message, requestId, corsHeaders);
          }
          const parsed = await readValidatedJson(request, 16384);
          if (!parsed.ok) return errorEnvelope(request, parsed.status, parsed.code, parsed.message, requestId, corsHeaders);
          const res = await agentReportPlayTrackSynced(env, authRes.apiKey, agentPlaySyncedMatch[1], parsed.data, {
            clientIp,
            requestId,
            fetchFn,
            ctx
          });
          return mapAgentEnvelopeResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/v1/agent/webhooks") {
          if (method === "GET") {
            const authRes = await authenticateApiKeyV12(request, env, { requiredScope: "agent:campaign:read" });
            if (!authRes.ok) {
              return errorEnvelope(request, authRes.status, authRes.code, authRes.message, requestId, corsHeaders);
            }
            const res = await agentListWebhooks(env, authRes.apiKey, {
              campaignId: url.searchParams.get("campaign_id") || null
            });
            return mapAgentEnvelopeResponse(request, res, requestId, corsHeaders);
          }
          if (method === "POST") {
            const authRes = await authenticateApiKeyV12(request, env, { requiredScope: "agent:campaign:write" });
            if (!authRes.ok) {
              return errorEnvelope(request, authRes.status, authRes.code, authRes.message, requestId, corsHeaders);
            }
            const parsed = await readValidatedJson(request, 8192);
            if (!parsed.ok) return errorEnvelope(request, parsed.status, parsed.code, parsed.message, requestId, corsHeaders);
            const res = await agentCreateWebhook(env, authRes.apiKey, parsed.data, { clientIp, requestId });
            return mapAgentEnvelopeResponse(request, res, requestId, corsHeaders);
          }
          return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
        }

        const agentWebhookDeleteMatch = url.pathname.match(/^\/api\/v1\/agent\/webhooks\/([A-Za-z0-9_-]{3,80})$/);
        if (agentWebhookDeleteMatch) {
          if (method !== "DELETE") return methodNotAllowed(request, ["DELETE"], requestId, corsHeaders);
          const authRes = await authenticateApiKeyV12(request, env, { requiredScope: "agent:campaign:write" });
          if (!authRes.ok) {
            return errorEnvelope(request, authRes.status, authRes.code, authRes.message, requestId, corsHeaders);
          }
          const res = await agentDeleteWebhook(env, authRes.apiKey, agentWebhookDeleteMatch[1], { clientIp, requestId });
          return mapAgentEnvelopeResponse(request, res, requestId, corsHeaders);
        }

        const agentEventsFeedMatch = url.pathname.match(
          /^\/api\/v1\/agent\/campaigns\/([A-Za-z0-9_-]{3,80})\/events-feed$/
        );
        if (agentEventsFeedMatch) {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const authRes = await authenticateApiKeyV12(request, env, { requiredScope: "agent:campaign:read" });
          if (!authRes.ok) {
            return errorEnvelope(request, authRes.status, authRes.code, authRes.message, requestId, corsHeaders);
          }
          const feedRes = await getCampaignUnifiedEventsFeed(
            env,
            { id: authRes.apiKey.user_id, role: "customer" },
            agentEventsFeedMatch[1],
            {
              cursor: url.searchParams.get("cursor") || request.headers.get("Last-Event-ID") || null,
              limit: url.searchParams.get("limit") || 50,
              origin: url.origin,
              scopedCampaignId: authRes.apiKey.campaign_id || null
            }
          );
          if (!feedRes.ok) {
            return mapAgentEnvelopeResponse(request, feedRes, requestId, corsHeaders);
          }
          const acceptHeader = (request.headers.get("Accept") || "").toLowerCase();
          const formatParam = (url.searchParams.get("format") || "").toLowerCase();
          if (acceptHeader.includes("text/event-stream") || formatParam === "sse") {
            return new Response(formatEventsFeedAsSse(feedRes), {
              status: 200,
              headers: {
                ...corsHeaders,
                ...SECURITY_HEADERS,
                "Content-Type": "text/event-stream; charset=utf-8",
                "Cache-Control": "no-store",
                "X-Request-Id": requestId
              }
            });
          }
          return mapAgentEnvelopeResponse(request, feedRes, requestId, corsHeaders);
        }

        const agentProdAnsMatch = url.pathname.match(
          /^\/api\/v1\/agent\/campaigns\/([A-Za-z0-9_-]{3,80})\/production-answers$/
        );
        if (agentProdAnsMatch) {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const authRes = await authenticateApiKeyV12(request, env, { requiredScope: "agent:packet:export" });
          if (!authRes.ok) {
            return errorEnvelope(request, authRes.status, authRes.code, authRes.message, requestId, corsHeaders);
          }
          const res = await getProductionAnswersForAgent(env, authRes.apiKey, agentProdAnsMatch[1]);
          return mapAgentEnvelopeResponse(request, res, requestId, corsHeaders);
        }

        const diagMatch = url.pathname.match(/^\/api\/v1\/agent\/qa-jobs\/([A-Za-z0-9_-]{3,80})\/diagnostics$/);
        if (diagMatch) {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const authRes = await authenticateApiKeyV12(request, env, { requiredScope: "agent:campaign:read" });
          if (!authRes.ok) {
            return errorEnvelope(request, authRes.status, authRes.code, authRes.message, requestId, corsHeaders);
          }
          const res = await agentGetQaJobDiagnostics(env, authRes.apiKey, diagMatch[1], {
            clientIp,
            requestId,
            origin: url.origin
          });
          return mapAgentEnvelopeResponse(request, res, requestId, corsHeaders);
        }

        const agentArtifactsMatch = url.pathname.match(/^\/api\/v1\/agent\/campaigns\/([A-Za-z0-9_-]{3,80})\/artifacts$/);
        if (agentArtifactsMatch) {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const authRes = await authenticateApiKeyV12(request, env, { requiredScope: "agent:campaign:read" });
          if (!authRes.ok) {
            return errorEnvelope(request, authRes.status, authRes.code, authRes.message, requestId, corsHeaders);
          }
          const res = await agentListCampaignArtifacts(env, authRes.apiKey, agentArtifactsMatch[1], {
            kind: url.searchParams.get("kind") || null,
            limit: url.searchParams.get("limit") || 100,
            origin: url.origin
          });
          return mapAgentEnvelopeResponse(request, res, requestId, corsHeaders);
        }

        const agentArtifactRawMatch = url.pathname.match(/^\/api\/v1\/agent\/artifacts\/([A-Za-z0-9._-]{3,96})\/raw$/);
        if (agentArtifactRawMatch) {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const authRes = await authenticateApiKeyV12(request, env, { requiredScope: "agent:campaign:read" });
          if (!authRes.ok) {
            return errorEnvelope(request, authRes.status, authRes.code, authRes.message, requestId, corsHeaders);
          }
          const rawRes = await agentFetchArtifactRaw(env, authRes.apiKey, decodeURIComponent(agentArtifactRawMatch[1]));
          if (!rawRes.ok) {
            return mapAgentEnvelopeResponse(request, rawRes, requestId, corsHeaders);
          }
          return new Response(rawRes.bytes, {
            status: 200,
            headers: {
              ...corsHeaders,
              "Content-Type": rawRes.content_type,
              "Content-Security-Policy": "default-src 'none'",
              "X-Content-Type-Options": "nosniff",
              "Cache-Control": "private, max-age=3600",
              "X-Artifact-Sha256": rawRes.sha256,
              "X-Request-Id": requestId
            }
          });
        }

        return errorEnvelope(request, 404, "API_ROUTE_NOT_FOUND", "Unknown Agent API v2 endpoint.", requestId, corsHeaders);
      }

      // =====================================================================
      // 4c. V12-E NATIVE STREAMABLE HTTP MCP SERVER (POST /api/mcp)
      // =====================================================================
      if (url.pathname === "/api/mcp") {
        if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
        const rl = await enforceRateLimit(env, `mcp_api:${clientIp}`, 180, 60, true);
        if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);

        const authRes = await authenticateApiKeyV12(request, env);
        if (!authRes.ok) {
          return errorEnvelope(request, authRes.status, authRes.code, authRes.message, requestId, corsHeaders);
        }
        const parsed = await readValidatedJson(request, 2 * 1024 * 1024);
        if (!parsed.ok) {
          return errorEnvelope(request, parsed.status, parsed.code, parsed.message, requestId, corsHeaders);
        }
        return handleMcpHttpRequest(env, authRes.apiKey, parsed.data, {
          origin: url.origin,
          clientIp,
          requestId,
          fetchFn,
          corsHeaders
        });
      }

      // =====================================================================
      // 5. AUTHENTICATED DEVELOPER CONSOLE API (/api/app/*)
      // =====================================================================
      if (url.pathname.startsWith("/api/app/")) {
        // Single-roundtrip Console Boot endpoint (sub-500ms zero-waterfall auth + overview + plans)
        if (url.pathname === "/api/app/boot") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const bootHeaders = { ...corsHeaders, "Cache-Control": "no-store" };
          const backgroundWaitUntil =
            ctx && typeof ctx.waitUntil === "function" ? (promise) => ctx.waitUntil(promise) : null;
          const user = await getAuthenticatedUserV12(request, env, {
            touchIdle: false,
            backgroundWaitUntil
          });
          if (!user) {
            if (url.searchParams.get("soft") === "1") {
              return jsonEnvelope(request, { authenticated: false, user: null }, 200, requestId, bootHeaders);
            }
            return errorEnvelope(request, 401, "UNAUTHENTICATED", "Authentication required.", requestId, bootHeaders);
          }
          if (Number(user.email_verified) !== 1) {
            return jsonEnvelope(
              request,
              {
                authenticated: true,
                email_verified: false,
                user,
                overview: null,
                default_google_group: null,
                plans: []
              },
              200,
              requestId,
              bootHeaders
            );
          }

          const [stepupVerified, identitiesRes, overviewRes, plansRes] = await Promise.all([
            user.role === "admin" ? hasActiveAdminStepUp(env, user, request, fetchFn) : Promise.resolve(false),
            env.DB.prepare(
              "SELECT id, provider, provider_email, email_verified, created_at FROM user_identities WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at ASC"
            )
              .bind(user.id)
              .all()
              .catch(() => ({ results: [] })),
            getCustomerOverviewV122(env, user),
            getCustomerPlansV122(env, user, {
              country: url.searchParams.get("country") || ""
            }).catch(() => ({ ok: false, plans: [] }))
          ]);

          const identities = (identitiesRes?.results || []).map((idRow) => ({
            id: idRow.id,
            provider: idRow.provider,
            provider_email: idRow.provider_email || null,
            email_verified: Number(idRow.email_verified) === 1,
            created_at: idRow.created_at
          }));

          const overview = overviewRes?.ok
            ? {
                counts: overviewRes.counts,
                primary_action: overviewRes.primary_action,
                actionable_items: overviewRes.actionable_items,
                available_entitlements: overviewRes.available_entitlements,
                ready_entitlements: overviewRes.ready_entitlements,
                pending_orders: overviewRes.pending_orders,
                recent_apps: overviewRes.recent_apps,
                total_apps: overviewRes.total_apps,
                portfolio_summary: overviewRes.portfolio_summary || null,
                as_of: overviewRes.as_of
              }
            : null;

          const defaultGoogleGroup =
            (typeof plansRes?.default_google_group === "string" && plansRes.default_google_group.trim()) ||
            (await getDefaultGoogleGroup(env));

          return jsonEnvelope(
            request,
            {
              authenticated: true,
              email_verified: true,
              user: { ...user, stepup_verified: stepupVerified, identities },
              overview,
              default_google_group: defaultGoogleGroup,
              plans: Array.isArray(plansRes?.plans) ? plansRes.plans : [],
              plans_meta: plansRes?.ok
                ? {
                    availability_mode: plansRes.availability_mode,
                    sales_enabled: plansRes.sales_enabled,
                    purchase_first_enabled: plansRes.purchase_first_enabled,
                    capacity_policy_approved: plansRes.capacity_policy_approved,
                    environment: plansRes.environment,
                    terms_version: plansRes.terms_version,
                    catalog_version: plansRes.catalog_version,
                    as_of: plansRes.as_of
                  }
                : null
            },
            200,
            requestId,
            bootHeaders
          );
        }

        const csrf = verifyCsrf(request, url, env);
        if (!csrf.ok) return errorEnvelope(request, csrf.status, csrf.code, csrf.message, requestId, corsHeaders);

        const user = await getAuthenticatedUserV12(request, env);
        const verified = requireVerifiedCustomer(user);
        if (!verified.ok) {
          return errorEnvelope(request, verified.status, verified.code, verified.message, requestId, corsHeaders);
        }

        // ===================================================================
        // V13 Conversational Operating Workspace APIs (W01..W14)
        // ===================================================================
        if (url.pathname === "/api/app/workspace/bootstrap") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const res = await handleWorkspaceBootstrap(env, user);
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/app/workspace/threads") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const res = await handleWorkspaceListThreads(env, user, {
            cursor: url.searchParams.get("cursor"),
            limit: url.searchParams.get("limit")
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        const wsThreadMessagesMatch = /^\/api\/app\/workspace\/threads\/([A-Za-z0-9._:-]{3,128})\/messages$/.exec(
          url.pathname
        );
        if (wsThreadMessagesMatch) {
          const threadId = decodeURIComponent(wsThreadMessagesMatch[1]);
          if (method === "GET") {
            const res = await handleWorkspaceGetThreadMessages(env, user, threadId, {
              before: url.searchParams.get("before"),
              after: url.searchParams.get("after"),
              limit: url.searchParams.get("limit")
            });
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          if (method === "POST") {
            const parsedBody = await readValidatedJson(request, 24576);
            if (!parsedBody.ok) {
              return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            }
            const res = await handleWorkspacePostMessage(env, user, threadId, parsedBody.data, {
              clientIp,
              requestId,
              origin: url.origin,
              fetchFn
            });
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
        }

        const wsThreadReadMatch = /^\/api\/app\/workspace\/threads\/([A-Za-z0-9._:-]{3,128})\/read$/.exec(url.pathname);
        if (wsThreadReadMatch) {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 4096);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const res = await handleWorkspaceMarkRead(
            env,
            user,
            decodeURIComponent(wsThreadReadMatch[1]),
            parsedBody.data
          );
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/app/workspace/events") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const res = await handleWorkspaceGetEvents(env, user, {
            after: url.searchParams.get("after"),
            limit: url.searchParams.get("limit"),
            thread_id: url.searchParams.get("thread_id")
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/app/workspace/actions/preview") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 24576);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const res = await handleWorkspaceActionPreview(env, user, parsedBody.data, {
            clientIp,
            requestId,
            origin: url.origin,
            fetchFn
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/app/workspace/actions/execute") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const actionLimit = Number(env?.V13_ACTION_RATE_LIMIT || 40);
          const rl = await enforceRateLimit(env, `v13_action:${user.id}`, actionLimit, 60);
          if (!rl.allowed) {
            return errorEnvelope(
              request,
              rl.status || 429,
              rl.code || "RATE_LIMIT_EXCEEDED",
              rl.message || "Too many workspace actions.",
              requestId,
              { ...corsHeaders, "Retry-After": String(Math.max(1, Math.ceil(Number(rl.retry_after_seconds || 10)))) }
            );
          }
          const parsedBody = await readValidatedJson(request, 32768);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const headerIdem = (request.headers.get("Idempotency-Key") || "").trim();
          const res = await handleWorkspaceActionExecute(env, user, parsedBody.data, {
            idempotencyKey: headerIdem,
            clientIp,
            requestId,
            origin: url.origin,
            fetchFn,
            request,
            allowLocalhost: isLocalOrTestEnv(env)
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        const wsActionReceiptMatch = /^\/api\/app\/workspace\/actions\/([A-Za-z0-9._:-]{3,128})$/.exec(url.pathname);
        if (wsActionReceiptMatch) {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const res = await handleWorkspaceGetActionReceipt(env, user, decodeURIComponent(wsActionReceiptMatch[1]));
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        const wsDraftMatch = /^\/api\/app\/workspace\/drafts\/([A-Za-z0-9._:-]{1,128})$/.exec(url.pathname);
        if (wsDraftMatch) {
          const draftId = decodeURIComponent(wsDraftMatch[1]);
          if (method === "GET") {
            const res = await handleWorkspaceGetDraft(env, user, draftId);
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          if (method === "PUT") {
            const parsedBody = await readValidatedJson(request, 40960);
            if (!parsedBody.ok) {
              return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            }
            const res = await handleWorkspacePutDraft(env, user, draftId, parsedBody.data);
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          if (method === "DELETE") {
            const res = await handleWorkspaceDeleteDraft(env, user, draftId);
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          return methodNotAllowed(request, ["GET", "PUT", "DELETE"], requestId, corsHeaders);
        }

        if (url.pathname === "/api/app/workspace/preferences") {
          if (method === "GET") {
            const flags = await getWorkspaceFeatureFlags(env, user);
            const res = await handleWorkspaceBootstrap(env, user);
            return mapResultToResponse(
              request,
              res.ok ? { ok: true, status: 200, preferences: res.preferences, flags: res.flags || flags } : res,
              requestId,
              corsHeaders
            );
          }
          if (method !== "PATCH") return methodNotAllowed(request, ["GET", "PATCH"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const res = await handleWorkspacePatchPreferences(env, user, parsedBody.data);
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/app/workspace/search") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const res = await handleWorkspaceSearch(env, user, {
            q: url.searchParams.get("q") || "",
            limit: url.searchParams.get("limit")
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        // ===================================================================
        // V12.2 Commerce-First Purchase, Entitlement & Atomic Bind APIs (API01..API14)
        // ===================================================================
        if (url.pathname === "/api/app/plans") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const res = await getCustomerPlansV122(env, user, {
            country: url.searchParams.get("country") || ""
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/app/overview") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const res = await getCustomerOverviewV122(env, user);
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/app/purchase-intents") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const rl = await enforceRateLimit(env, `purchase_intent:${user.id}:${clientIp}`, 30, 300, true);
          if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const res = await createPurchaseIntentV122(env, user, parsedBody.data, { clientIp, requestId });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        const purchaseIntentMatch = /^\/api\/app\/purchase-intents\/([A-Za-z0-9_-]{4,80})$/.exec(url.pathname);
        if (purchaseIntentMatch) {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const res = await getPurchaseIntentV122(env, user, purchaseIntentMatch[1]);
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/app/purchases/checkout") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const rl = await enforceRateLimit(env, `purchase_checkout:${user.id}`, 30, 300, true);
          if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 16384);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const headerIdem = (request.headers.get("Idempotency-Key") || "").trim();
          const res = await createPurchaseCheckoutV122(env, user, parsedBody.data, {
            origin: url.origin,
            fetchFn,
            clientIp,
            requestId,
            idempotencyKey: headerIdem
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/app/purchases/promo/preview") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const rl = await enforceRateLimit(env, `promo_preview:${user.id}:${clientIp}`, 20, 60, true);
          if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const res = await previewUnboundPromoV122(env, user, parsedBody.data);
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/app/purchases/promo/redeem") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const rl = await enforceRateLimit(env, `promo_redeem:${user.id}:${clientIp}`, 25, 60, true);
          if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const headerIdem = (request.headers.get("Idempotency-Key") || "").trim();
          const res = await redeemUnboundPromoV122(env, user, parsedBody.data, {
            idempotencyKey: headerIdem,
            clientIp,
            requestId
          });
          if (res?.ok && !res.idempotent_replay && user.email) {
            runInBackground(
              ctx,
              sendTransactionalEmail(env, {
                to: user.email,
                subject: "Your GOOtester plan is activated — connect your Android app",
                eyebrow: "PLAN ACTIVATED",
                heading: "Your closed testing plan is ready",
                greetingName: user.name || "",
                bodyLines: [
                  "Your 100% promo activation succeeded and your plan entitlement is now active.",
                  "Next step: bind your Android package ID and submit your Google Play closed testing opt-in link so our team can verify access and begin onboarding."
                ],
                ctaLabel: "Open Developer Console",
                ctaUrl: `${dashboardOrigin}/app`,
                eventType: "promo_activated",
                requestId,
                auditLogger: writeRedactedAuditLog
              })
            );
          }
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        const purchaseActionMatch = /^\/api\/app\/purchases\/([A-Za-z0-9_-]{4,80})\/(verify|refund-request|cancel)$/.exec(url.pathname);
        if (purchaseActionMatch) {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const targetOrderId = purchaseActionMatch[1];
          const actionKind = purchaseActionMatch[2];
          if (actionKind === "verify") {
            const rl = await enforceRateLimit(env, `purchase_verify:${user.id}`, 30, 300, true);
            if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);
            const res = await verifyPurchaseV122(env, user, targetOrderId, { fetchFn, clientIp, requestId });
            if (res?.ok && res?.order?.lifecycle_state === "review_required") {
              runInBackground(
                ctx,
                sendOpsAlertEmail(env, {
                  title: `Paid order requires review (${targetOrderId})`,
                  detail: `Order ${targetOrderId} entered review_required during customer verification.`,
                  severity: "high",
                  category: "payment_review_required",
                  href: `${adminOrigin}/admin/orders`,
                  requestId,
                  auditLogger: writeRedactedAuditLog
                })
              );
            }
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          if (actionKind === "cancel") {
            const rl = await enforceRateLimit(env, `purchase_cancel:${user.id}:${clientIp}`, 20, 300, true);
            if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);
            const res = await cancelUnpaidPurchaseOrderV122(env, user, targetOrderId, { clientIp, requestId });
            if (!res.ok) {
              return mapResultToResponse(request, res, requestId, corsHeaders);
            }
            return jsonEnvelope(
              request,
              {
                order_id: res.order_id,
                status: res.status,
                lifecycle_state: res.lifecycle_state,
                ...(res.already_closed ? { already_closed: true } : {})
              },
              res.http_status || 200,
              requestId,
              corsHeaders
            );
          }
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const headerIdem = (request.headers.get("Idempotency-Key") || "").trim();
          const res = await requestOrderRefundV122(env, user, targetOrderId, parsedBody.data, {
            idempotencyKey: headerIdem,
            clientIp,
            requestId
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/app/purchases") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const res = await listCustomerPurchasesV122(env, user, {
            status: url.searchParams.get("status") || "",
            flow: url.searchParams.get("flow") || "",
            limit: url.searchParams.get("limit") || undefined,
            offset: url.searchParams.get("offset") || undefined,
            cursor: url.searchParams.get("cursor") || undefined
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        const purchaseDetailMatch = /^\/api\/app\/purchases\/([A-Za-z0-9_-]{4,80})$/.exec(url.pathname);
        if (purchaseDetailMatch) {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const res = await getCustomerPurchaseDetailV122(env, user, purchaseDetailMatch[1]);
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/app/entitlements") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const res = await listCustomerEntitlementsV122(env, user, {
            state: url.searchParams.get("state") || "",
            limit: url.searchParams.get("limit") || undefined,
            offset: url.searchParams.get("offset") || undefined,
            cursor: url.searchParams.get("cursor") || undefined
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        const entitlementBindMatch = /^\/api\/app\/entitlements\/([A-Za-z0-9_-]{4,80})\/bind$/.exec(url.pathname);
        if (entitlementBindMatch) {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const rl = await enforceRateLimit(env, `entitlement_bind:${user.id}`, 30, 300, true);
          if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 16384);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const headerIdem = (request.headers.get("Idempotency-Key") || "").trim();
          const res = await bindEntitlementToAppV122(env, user, entitlementBindMatch[1], parsedBody.data, {
            idempotencyKey: headerIdem,
            clientIp,
            requestId
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        const entitlementDetailMatch = /^\/api\/app\/entitlements\/([A-Za-z0-9_-]{4,80})$/.exec(url.pathname);
        if (entitlementDetailMatch) {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const res = await getCustomerEntitlementDetailV122(env, user, entitlementDetailMatch[1]);
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/app/dashboard") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const [dash, defaultGroup, availability] = await Promise.all([
            getDashboardDataV12(env, user, {
              campaign_id: url.searchParams.get("campaign_id") || "",
              limit: url.searchParams.get("limit") || undefined,
              offset: url.searchParams.get("offset") || undefined,
              cursor: url.searchParams.get("cursor") || undefined
            }),
            getDefaultGoogleGroup(env),
            getPlanAvailability(env).catch(() => null)
          ]);
          if (!dash.ok) return mapResultToResponse(request, dash, requestId, corsHeaders);
          const asOf = new Date().toISOString();
          const campIds = (dash.campaigns || []).map((c) => c.id);
          const [entRes, setupRes, humanRes, decRes, supRes, rrRes] = await Promise.all([
            env.DB.prepare("SELECT * FROM campaign_entitlements WHERE user_id = ?").bind(user.id).all().catch(() => ({ results: [] })),
            env.DB.prepare(
              `SELECT r.* FROM campaign_setup_reviews r
               INNER JOIN campaigns c ON c.id = r.campaign_id
               WHERE c.user_id = ?`
            )
              .bind(user.id)
              .all()
              .catch(() => ({ results: [] })),
            env.DB.prepare(
              `SELECT h.* FROM human_tester_enrollments h
               INNER JOIN campaigns c ON c.id = h.campaign_id
               WHERE c.user_id = ?`
            )
              .bind(user.id)
              .all()
              .catch(() => ({ results: [] })),
            env.DB.prepare(
              `SELECT d.* FROM google_play_decisions d
               INNER JOIN campaigns c ON c.id = d.campaign_id
               WHERE c.user_id = ?
               ORDER BY d.recorded_at DESC`
            )
              .bind(user.id)
              .all()
              .catch(() => ({ results: [] })),
            env.DB.prepare(
              `SELECT id, campaign_id, order_id, category, subject, status, priority, resolution_summary, created_at, updated_at, resolved_at
               FROM support_cases WHERE user_id = ? ORDER BY created_at DESC LIMIT 25`
            )
              .bind(user.id)
              .all()
              .catch(() => ({ results: [] })),
            env.DB.prepare(
              `SELECT id, support_case_id, order_id, campaign_id, case_type, status, terms_version,
                      requested_amount_minor, approved_amount_minor, currency, reason, provider_refund_id,
                      linked_service_window_id, evidence_preserved, created_at, updated_at
               FROM refund_retest_cases WHERE user_id = ? ORDER BY created_at DESC LIMIT 25`
            )
              .bind(user.id)
              .all()
              .catch(() => ({ results: [] }))
          ]);

          const entByCamp = new Map((entRes.results || []).map((e) => [e.campaign_id, e]));
          const setupByCamp = new Map((setupRes.results || []).map((s) => [s.campaign_id, s]));
          const humanByCamp = new Map();
          for (const h of humanRes.results || []) {
            if (!campIds.includes(h.campaign_id)) continue;
            if (!humanByCamp.has(h.campaign_id)) humanByCamp.set(h.campaign_id, []);
            humanByCamp.get(h.campaign_id).push(h);
          }
          const decByCamp = new Map();
          for (const d of decRes.results || []) {
            if (!decByCamp.has(d.campaign_id)) decByCamp.set(d.campaign_id, d);
          }
          const rawOrders = dash.orders || dash.payment_orders || [];
          const orderByCamp = new Map();
          for (const o of rawOrders) {
            if (o.campaign_id && !orderByCamp.has(o.campaign_id)) orderByCamp.set(o.campaign_id, o);
          }
          const enrichedCampaigns = (dash.campaigns || []).map((c) => ({
            ...c,
            ...deriveCampaignDimensions(
              { ...c, google_group: defaultGroup },
              {
                entitlement: entByCamp.get(c.id),
                latestOrder: orderByCamp.get(c.id),
                setupReview: setupByCamp.get(c.id),
                humanEnrollments: humanByCamp.get(c.id) || [],
                latestDecision: decByCamp.get(c.id) || null
              }
            )
          }));
          const ordersFormatted = rawOrders.map((o) => {
            const ent = entByCamp.get(o.campaign_id);
            const providerState = String(o.lifecycle_state || o.status || "created");
            let reconciliationState = "pending";
            if (providerState === "paid") reconciliationState = ent ? "matched" : "mismatch";
            else if (providerState === "review_required") reconciliationState = "review_required";
            else if (providerState === "refunded" || providerState === "partially_refunded") reconciliationState = "refunded";
            else if (providerState === "disputed") reconciliationState = "disputed";
            return {
              ...o,
              id: o.id,
              campaign_id: o.campaign_id || "",
              tier: String(o.plan_tier || "standard").toLowerCase(),
              amount_minor: o.amount_cents != null ? Number(o.amount_cents) : Math.round(Number(o.amount_usd || 0) * 100),
              currency: String(o.currency || "USD").toUpperCase(),
              environment: o.environment === "test" ? "test" : "live",
              provider: o.provider || "dodopayments",
              provider_state: providerState,
              entitlement_state: ent?.status || (providerState === "paid" ? "missing" : "none"),
              reconciliation_state: reconciliationState,
              review_reason: o.review_reason || null,
              dodo_session_id: o.dodo_session_id || null,
              dodo_payment_id: o.dodo_payment_id || null,
              created_at: o.created_at,
              paid_at: o.paid_at || null
            };
          });

          let humanSummary = null;
          let serviceClockDto = null;
          let campaignSummary = null;
          let campaignDetail = null;
          const supportCases = supRes.results || [];
          const refundRetestCases = rrRes.results || [];
          const orderDetails = rawOrders.map(buildOrderDetailDTO);

          if (dash.active_campaign) {
            const [hSum, scDto, swRes, evRes, fbCountRow] = await Promise.all([
              computeHumanSummaryDTO(env, dash.active_campaign.id).catch(() => null),
              computeServiceClockDTO(env, dash.active_campaign.id).catch(() => null),
              env.DB.prepare(
                `SELECT id, attempt_no, retest_case_id, plan_tier, service_days, buffer_days, terms_version,
                        status, setup_ready_at, recruitment_started_at, started_at, service_end_at, buffer_end_at, extensions_json
                 FROM service_windows WHERE campaign_id = ? ORDER BY attempt_no DESC LIMIT 10`
              )
                .bind(dash.active_campaign.id)
                .all()
                .catch(() => ({ results: [] })),
              env.DB.prepare(
                `SELECT id, dimension, from_state, to_state, reason, created_at
                 FROM campaign_events WHERE campaign_id = ? ORDER BY created_at DESC LIMIT 20`
              )
                .bind(dash.active_campaign.id)
                .all()
                .catch(() => ({ results: [] })),
              env.DB.prepare(
                `SELECT COUNT(*) AS cnt FROM tester_feedback WHERE campaign_id = ? AND provenance <> 'legacy_unverified'`
              )
                .bind(dash.active_campaign.id)
                .first()
                .catch(() => ({ cnt: 0 }))
            ]);

            humanSummary = hSum?.ok ? hSum : null;
            serviceClockDto = scDto?.ok ? scDto : null;
            const latestOrder = rawOrders.find((o) => o.campaign_id === dash.active_campaign.id) || null;
            campaignSummary = buildCampaignSummaryDTO({
              camp: dash.active_campaign,
              entitlement: dash.entitlement,
              latestOrder,
              releases: dash.releases,
              humanSummary,
              serviceClockDto,
              qaSummary: dash.honest_report?.qa_summary || null,
              asOf
            });
            campaignDetail = {
              ...campaignSummary,
              orders: orderDetails.filter((od) => od.campaign_id === dash.active_campaign.id),
              service_windows: swRes.results || [],
              milestones: evRes.results || [],
              setup_instructions: {
                google_group: dash.active_campaign.google_group || defaultGroup,
                play_optin_url: dash.active_campaign.play_optin_url || null,
                all_countries_required: false,
                target_countries: (() => {
                  try {
                    const parsedC = JSON.parse(dash.active_campaign.target_countries_json || "[]");
                    return Array.isArray(parsedC) ? parsedC : [];
                  } catch {
                    return [];
                  }
                })()
              },
              feedback_count: Number(fbCountRow?.cnt || 0),
              feedback_cursor: `/api/app/campaigns/${encodeURIComponent(dash.active_campaign.id)}/feedback`,
              evidence_refs: (dash.qa_runs || []).map((r) => ({
                id: r.id,
                subject_kind: "qa_run",
                subject_id: r.id,
                source_type: "automated_device_qa",
                observed_at: r.completed_at || r.started_at,
                received_at: r.completed_at || r.started_at,
                verification_state: r.evidence_status || "not_measured",
                validation_reason: r.rejection_reason || null,
                release_id: r.release_id || null,
                manifest_sha256: r.manifest_sha256 || null
              })),
              support_cases: supportCases.filter((sc) => sc.campaign_id === dash.active_campaign.id)
            };
          }

          return jsonEnvelope(
            request,
            {
              ...dash,
              campaigns: enrichedCampaigns,
              orders: ordersFormatted,
              campaign_summary: campaignSummary,
              campaign_detail: campaignDetail,
              human_summary: humanSummary ? { ...humanSummary, service_clock: serviceClockDto?.service_clock || null } : null,
              service_clock: serviceClockDto?.service_clock || null,
              google_clock: serviceClockDto?.google_clock || null,
              google_outcome: serviceClockDto?.google_clock || null,
              qa_summary: dash.honest_report?.qa_summary || null,
              order_details: orderDetails,
              support_cases: supportCases,
              refund_retest_cases: refundRetestCases,
              plan_availability: availability?.plans || null,
              human_tester_enrollments: dash.human_enrollments || [],
              legacy_records: dash.honest_report?.legacy_records?.legacy_daily_checkins || [],
              default_google_group: defaultGroup,
              as_of: asOf
            },
            200,
            requestId,
            corsHeaders,
            { as_of: asOf, next_cursor: dash.pagination?.next_cursor ?? null }
          );
        }

        if (url.pathname === "/api/app/parse-config") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 32768);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const parsed = parseProjectConfigOrPackage(parsedBody.data?.raw_input || "", parsedBody.data?.app_name || "");
          if (!parsed.is_valid) {
            return errorEnvelope(
              request,
              400,
              "INVALID_PACKAGE",
              "No valid Android package ID detected. Provide a package ID, Play Store URL, or project config snippet.",
              requestId,
              corsHeaders
            );
          }
          return jsonEnvelope(request, { parsed }, 200, requestId, corsHeaders);
        }

        if (url.pathname === "/api/app/campaigns") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 32768);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const headerIdem = (request.headers.get("Idempotency-Key") || "").trim();
          const res = await createOrUpdateCampaignDraft(
            env,
            user,
            {
              ...parsedBody.data,
              idempotency_key: headerIdem || parsedBody.data?.idempotency_key
            },
            { clientIp, requestId }
          );
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        // Dynamic /api/app/campaigns/:id/{setup-attestation|feedback|report|google-outcome}
        const campSubMatch = url.pathname.match(
          /^\/api\/app\/campaigns\/([A-Za-z0-9_-]{3,80})\/(setup-attestation|feedback|report|google-outcome)$/
        );
        if (campSubMatch) {
          const campId = campSubMatch[1];
          const subRoute = campSubMatch[2];

          if (subRoute === "setup-attestation") {
            if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
            const parsedBody = await readValidatedJson(request, 16384);
            if (!parsedBody.ok) {
              return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            }
            const res = await saveSetupAttestation(env, user, campId, parsedBody.data, { clientIp, requestId });
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }

          if (subRoute === "feedback") {
            if (method === "GET") {
              const owned = await env.DB.prepare("SELECT id FROM campaigns WHERE id = ? AND user_id = ? LIMIT 1")
                .bind(campId, user.id)
                .first();
              if (!owned) {
                return errorEnvelope(request, 404, "CAMPAIGN_NOT_FOUND", "Campaign not found.", requestId, corsHeaders);
              }
              const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit")) || 20));
              const offset = Math.max(0, Number(url.searchParams.get("offset") || url.searchParams.get("cursor")) || 0);
              const [fbRes, countRow, v12bFb] = await Promise.all([
                env.DB.prepare(
                  `SELECT tf.id, tf.campaign_id, tf.assignment_id, tf.pseudonym_alias, tf.release_id,
                          tf.task_attempted, tf.observed_behavior, tf.severity, tf.expected_vs_actual,
                          tf.reproduction_notes, tf.suggestion, tf.content, tf.issue_status,
                          tf.fix_release_id, tf.developer_note, tf.provenance, tf.created_at, tf.updated_at,
                          r1.version_name AS release_version_name, r1.version_code AS release_version_code,
                          r2.version_name AS fix_version_name, r2.version_code AS fix_version_code
                   FROM tester_feedback tf
                   LEFT JOIN app_releases r1 ON r1.id = tf.release_id
                   LEFT JOIN app_releases r2 ON r2.id = tf.fix_release_id
                   WHERE tf.campaign_id = ? AND tf.provenance <> 'legacy_unverified'
                   ORDER BY tf.created_at DESC, tf.id DESC
                   LIMIT ? OFFSET ?`
                )
                  .bind(campId, limit, offset)
                  .all(),
                env.DB.prepare(
                  `SELECT COUNT(*) AS cnt FROM tester_feedback WHERE campaign_id = ? AND provenance <> 'legacy_unverified'`
                )
                  .bind(campId)
                  .first(),
                handleCustomerFeedback(env, user, campId, "GET", null, { clientIp, requestId }).catch(() => ({ ok: true, items: [] }))
              ]);
              const feedback = (fbRes.results || []).map((f) => ({
                id: f.id,
                campaign_id: f.campaign_id,
                tester_alias: f.pseudonym_alias,
                content: f.content,
                task_attempted: f.task_attempted || null,
                observed_behavior: f.observed_behavior || null,
                severity: f.severity || null,
                expected_vs_actual: f.expected_vs_actual || null,
                reproduction_notes: f.reproduction_notes || null,
                suggestion: f.suggestion || null,
                recorded_at: f.created_at,
                release: f.release_id
                  ? { id: f.release_id, version_name: f.release_version_name, version_code: f.release_version_code }
                  : null,
                fix_release: f.fix_release_id
                  ? { id: f.fix_release_id, version_name: f.fix_version_name, version_code: f.fix_version_code }
                  : null,
                issue_status: f.issue_status,
                developer_note: f.developer_note || null,
                provenance: f.provenance
              }));
              const mappedRev2Items = feedback.map((f) => ({
                id: f.id,
                campaign_id: f.campaign_id,
                release_id: f.release?.id || null,
                version_label: f.release ? `${f.release.version_name} (${f.release.version_code})` : null,
                participant_alias: f.tester_alias,
                severity: f.severity === "high" || f.severity === "critical" ? "blocker" : f.severity || "info",
                category: "usability",
                body: f.content,
                provenance: f.provenance === "synthetic_local_test" ? "tester_reported" : "ops_verified",
                status: f.issue_status === "fixed" ? "resolved" : f.issue_status === "acknowledged" ? "acknowledged" : "open",
                customer_note: f.developer_note || null,
                attachment_ref: null,
                observed_at: f.recorded_at,
                created_at: f.recorded_at
              }));
              const seenIds = new Set(mappedRev2Items.map((i) => i.id));
              const combinedItems = [
                ...mappedRev2Items,
                ...((v12bFb?.items || []).filter((i) => !seenIds.has(i.id)))
              ];
              const total = Number(countRow?.cnt || 0);
              const nextCursor = offset + feedback.length < total ? String(offset + feedback.length) : null;
              return jsonEnvelope(
                request,
                {
                  campaign_id: campId,
                  feedback,
                  items: combinedItems,
                  pagination: { limit, offset, total, next_cursor: nextCursor }
                },
                200,
                requestId,
                corsHeaders,
                { next_cursor: nextCursor }
              );
            }
            if (method === "POST") {
              const parsedBody = await readValidatedJson(request, 16384);
              if (!parsedBody.ok) {
                return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
              }
              const d = parsedBody.data || {};
              const feedbackId = String(d.feedback_id || "").trim();
              if (!feedbackId) {
                return errorEnvelope(request, 400, "FEEDBACK_ID_REQUIRED", "feedback_id is required.", requestId, corsHeaders);
              }
              if (d.issue_status || d.fix_release_id) {
                const res = await acknowledgeOrResolveFeedback(env, user, feedbackId, d, {
                  clientIp,
                  requestId
                });
                return mapResultToResponse(request, res, requestId, corsHeaders);
              }
              const v12bRes = await handleCustomerFeedback(env, user, campId, "POST", d, { clientIp, requestId });
              if (!v12bRes.ok && v12bRes.code === "FEEDBACK_NOT_FOUND" && (d.status === "acknowledged" || d.status === "resolved")) {
                const mappedRes = await acknowledgeOrResolveFeedback(
                  env,
                  user,
                  feedbackId,
                  {
                    issue_status: d.status === "resolved" ? "fixed" : "acknowledged",
                    developer_note: d.customer_note || undefined
                  },
                  { clientIp, requestId }
                );
                return mapResultToResponse(request, mappedRes, requestId, corsHeaders);
              }
              return mapResultToResponse(request, v12bRes, requestId, corsHeaders);
            }
            return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
          }

          if (subRoute === "report") {
            if (method === "GET") {
              const owned = await env.DB.prepare("SELECT id FROM campaigns WHERE id = ? AND user_id = ? LIMIT 1")
                .bind(campId, user.id)
                .first();
              if (!owned) {
                return errorEnvelope(request, 404, "CAMPAIGN_NOT_FOUND", "Campaign not found.", requestId, corsHeaders);
              }
              const versionsRes = await env.DB.prepare(
                `SELECT id, campaign_id, version, as_of, source_refs_json, structured_sections_json, markdown, generated_by, generated_at
                 FROM report_versions WHERE campaign_id = ? ORDER BY version DESC LIMIT 20`
              )
                .bind(campId)
                .all();
              let versions = (versionsRes.results || []).map((v) => ({
                id: v.id,
                campaign_id: v.campaign_id,
                version: v.version,
                as_of: v.as_of,
                generated_at: v.generated_at,
                evidence_refs: (() => {
                  try { return JSON.parse(v.source_refs_json); } catch { return {}; }
                })(),
                sections: (() => {
                  try { return JSON.parse(v.structured_sections_json); } catch { return {}; }
                })(),
                markdown: v.markdown
              }));
              let latest = versions[0] || null;
              if (!latest) {
                const snap = await generateReportVersionSnapshot(env, user, campId, {}, { clientIp, requestId });
                if (!snap.ok) return mapResultToResponse(request, snap, requestId, corsHeaders);
                latest = {
                  id: snap.report.id,
                  campaign_id: snap.report.campaign_id,
                  version: snap.report.version,
                  as_of: snap.report.as_of,
                  generated_at: snap.report.generated_at,
                  evidence_refs: snap.report.source_refs,
                  sections: snap.report.sections,
                  markdown: snap.report.markdown
                };
                versions = [latest];
              }
              return jsonEnvelope(
                request,
                {
                  report: latest,
                  versions,
                  version: latest.version,
                  generated_at: latest.generated_at,
                  evidence_refs: latest.evidence_refs,
                  sections: latest.sections,
                  google_outcome: latest.sections?.google_outcome || null
                },
                200,
                requestId,
                corsHeaders
              );
            }
            if (method === "POST") {
              const parsedBody = await readValidatedJson(request, 8192, { allowEmpty: true });
              if (!parsedBody.ok) {
                return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
              }
              const snap = await generateReportVersionSnapshot(env, user, campId, parsedBody.data || {}, {
                clientIp,
                requestId
              });
              return mapResultToResponse(request, snap, requestId, corsHeaders);
            }
            return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
          }

          if (subRoute === "google-outcome") {
            if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
            const parsedBody = await readValidatedJson(request, 8192);
            if (!parsedBody.ok) {
              return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            }
            const res = await recordGoogleOutcome(env, user, campId, parsedBody.data, { clientIp, requestId });
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
        }

        // 100% Promo Code Preview & Atomic Redemption (/api/app/promo/*)
        if (url.pathname === "/api/app/promo/preview") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const rl = await enforceRateLimit(env, `promo_preview:${user.id}:${clientIp}`, 20, 60, true);
          if (!rl.allowed) {
            return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);
          }
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const res = await previewPromoCode(env, user, parsedBody.data, { clientIp, requestId });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/app/promo/redeem") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const rl = await enforceRateLimit(env, `promo_redeem:${user.id}:${clientIp}`, 10, 60, true);
          if (!rl.allowed) {
            return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);
          }
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const headerIdem = (request.headers.get("Idempotency-Key") || "").trim();
          const res = await redeemPromoCode(env, user, parsedBody.data, {
            idempotencyKey: headerIdem || undefined,
            clientIp,
            requestId
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        // Tenant-isolated QA artifact read (QA-09)
        const artMatch = url.pathname.match(/^\/api\/app\/artifacts\/([A-Za-z0-9._-]{3,96})$/);
        if (artMatch) {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const res = await getEvidenceArtifactForUser(env, user, artMatch[1]);
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        // V12-C Owner-Scoped Hardware QA Jobs (/api/app/qa-jobs & /api/app/qa-jobs/:id — C-001..C-005, C-027)
        if (url.pathname === "/api/app/qa-jobs") {
          if (method === "GET") {
            const res = await listOwnerQaJobs(env, user, {
              campaign_id: url.searchParams.get("campaign_id") || "",
              limit: url.searchParams.get("limit") || undefined,
              offset: url.searchParams.get("offset") || undefined
            });
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          if (method === "POST") {
            const parsedBody = await readValidatedJson(request, 32768);
            if (!parsedBody.ok) {
              return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            }
            const headerIdem = (request.headers.get("Idempotency-Key") || "").trim();
            const res = await createV12cQaJob(
              env,
              user,
              {
                ...parsedBody.data,
                idempotency_key: headerIdem || parsedBody.data?.idempotency_key
              },
              { clientIp, requestId }
            );
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
        }

        const qaJobDetailMatch = url.pathname.match(/^\/api\/app\/qa-jobs\/([A-Za-z0-9_-]{3,80})$/);
        if (qaJobDetailMatch) {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const res = await getOwnerQaJobDetail(env, user, qaJobDetailMatch[1]);
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        // Customer Support, Retest & Refund Intake (/api/app/support)
        if (url.pathname === "/api/app/support") {
          if (method === "GET") {
            const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit")) || 20));
            const offset = Math.max(0, Number(url.searchParams.get("offset") || url.searchParams.get("cursor")) || 0);
            const [casesRes, rrRes, v12bSup] = await Promise.all([
              env.DB.prepare(
                `SELECT id, user_id, campaign_id, order_id, category, subject, status, priority,
                        resolution_summary, created_at, updated_at, resolved_at
                 FROM support_cases
                 WHERE user_id = ?
                 ORDER BY created_at DESC, id DESC
                 LIMIT ? OFFSET ?`
              )
                .bind(user.id, limit, offset)
                .all(),
              env.DB.prepare(
                `SELECT id, support_case_id, order_id, campaign_id, case_type, status, terms_version,
                        requested_amount_minor, approved_amount_minor, currency, reason, provider_refund_id,
                        linked_service_window_id, evidence_preserved, created_at, updated_at
                 FROM refund_retest_cases
                 WHERE user_id = ?
                 ORDER BY created_at DESC, id DESC
                 LIMIT ? OFFSET ?`
              )
                .bind(user.id, limit, offset)
                .all(),
              handleCustomerSupport(env, user, "GET", null, { clientIp, requestId }).catch(() => ({
                ok: true,
                items: [],
                support_email: "support@gootester.com"
              }))
            ]);
            return jsonEnvelope(
              request,
              {
                support_cases: casesRes.results || [],
                refund_retest_cases: rrRes.results || [],
                items: v12bSup?.items || [],
                support_email: v12bSup?.support_email || "support@gootester.com",
                pagination: { limit, offset }
              },
              200,
              requestId,
              corsHeaders
            );
          }
          if (method === "POST") {
            const parsedBody = await readValidatedJson(request, 16384);
            if (!parsedBody.ok) {
              return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            }
            const d = parsedBody.data || {};
            const supportSecretCheck = scanForSecretMaterial(d);
            if (supportSecretCheck.hasSecret) {
              logStructured("warn", "v13.support_secret_rejected", {
                request_id: requestId,
                category: supportSecretCheck.category
              });
              return errorEnvelope(
                request,
                422,
                "SECRET_MATERIAL_REJECTED",
                "Private keys, service-account JSON, API keys, card numbers, and passwords cannot be included in support messages.",
                requestId,
                corsHeaders
              );
            }
            const action = String(d.action || "").trim().toLowerCase();
            if (d.case_type === "refund" || d.case_type === "retest") {
              const headerIdem = (request.headers.get("Idempotency-Key") || "").trim();
              const res = await requestRetestOrRefund(
                env,
                user,
                { ...d, idempotency_key: headerIdem || d.idempotency_key },
                { clientIp, requestId }
              );
              return mapResultToResponse(request, res, requestId, corsHeaders);
            }
            if (action === "create" || (action === "reply" && d.ticket_id)) {
              const res = await handleCustomerSupport(env, user, "POST", d, { clientIp, requestId });
              return mapResultToResponse(request, res, requestId, corsHeaders);
            }
            if (action === "reply") {
              const res = await replySupportCase(env, user, String(d.case_id || "").trim(), d, {
                clientIp,
                requestId
              });
              return mapResultToResponse(request, res, requestId, corsHeaders);
            }
            const normalizedCategory =
              d.category === "rejection_retest" ? "google_rejection" : d.category || "general";
            const msgBody = String(d.body || d.message || "").trim();
            const subj =
              typeof d.subject === "string" && d.subject.trim()
                ? d.subject.trim()
                : `Support request (${normalizedCategory})`;
            const res = await openSupportCase(
              env,
              user,
              { ...d, category: normalizedCategory, subject: subj, body: msgBody },
              { clientIp, requestId }
            );
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
        }

        if (url.pathname === "/api/app/checkout/dodo") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const rl = await enforceRateLimit(env, `checkout_dodo:${user.id}`, 10, 300, true);
          if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);

          const parsedBody = await readValidatedJson(request, 16384);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const headerIdem = (request.headers.get("Idempotency-Key") || "").trim();
          const res = await createDodoCheckoutOrder(
            env,
            user,
            {
              ...parsedBody.data,
              idempotency_key: headerIdem || parsedBody.data?.idempotency_key
            },
            {
              origin: url.origin,
              fetchFn,
              clientIp,
              requestId
            }
          );
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/app/checkout/verify") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const rl = await enforceRateLimit(env, `checkout_verify:${user.id}`, 20, 300, true);
          if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);

          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const res = await verifyDodoCheckoutReturn(env, user, parsedBody.data, {
            fetchFn,
            clientIp,
            requestId
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/app/preflight") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const res = await runPreflightCheck(env, user, parsedBody.data, fetchFn);
          if (res?.ok && parsedBody.data?.campaign_id) {
            await recordSetupPreflightState(env, String(parsedBody.data.campaign_id).trim(), {
              preflightHttpStatus: res.play_store_http_status ?? null,
              preflightNote: res.readiness_status || res.public_reachability || null
            }).catch(() => {});
          }
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/app/launch") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          // V12.2 (S08 / BIND-008): Block launch if bound service_entitlement is refunded, disputed, or on refund hold!
          const launchCampId = String(parsedBody.data?.campaign_id || "").trim();
          if (launchCampId) {
            const heldEnt = await env.DB.prepare(
              `SELECT se.state, se.hold_state, se.hold_reason
               FROM entitlement_bindings eb
               INNER JOIN service_entitlements se ON se.id = eb.entitlement_id
               WHERE eb.campaign_id = ? AND eb.user_id = ?
               LIMIT 1`
            )
              .bind(launchCampId, user.id)
              .first()
              .catch(() => null);
            if (heldEnt && (heldEnt.hold_state !== "none" || heldEnt.state === "revoked" || heldEnt.state === "expired")) {
              return errorEnvelope(
                request,
                409,
                "ENTITLEMENT_HELD_OR_REVOKED",
                "Service launch is blocked while this order is refunded, disputed, or under refund review.",
                requestId,
                corsHeaders
              );
            }
          }
          const launchInput = {
            ...(parsedBody.data || {}),
            group_confirmed:
              parsedBody.data?.group_confirmed !== undefined
                ? parsedBody.data.group_confirmed
                : Boolean(parsedBody.data?.group_saved_attested),
            countries_confirmed:
              parsedBody.data?.countries_confirmed !== undefined
                ? parsedBody.data.countries_confirmed
                : parsedBody.data?.countries_saved_attested !== undefined
                  ? Boolean(parsedBody.data.countries_saved_attested)
                  : undefined
          };
          const res = await launchCampaignV12(env, user, launchInput, { clientIp, requestId });
          if (res?.ok && parsedBody.data?.campaign_id) {
            await recordSetupPreflightState(env, String(parsedBody.data.campaign_id).trim(), {
              groupSavedAttested: Boolean(launchInput.group_confirmed),
              countriesSavedAttested: Boolean(launchInput.countries_confirmed ?? false)
            }).catch(() => {});
            if (user.email) {
              runInBackground(
                ctx,
                sendTransactionalEmail(env, {
                  to: user.email,
                  subject: "GOOtester received your closed testing setup",
                  eyebrow: "SETUP SUBMITTED",
                  heading: "We received your Google Play closed testing setup",
                  greetingName: user.name || "",
                  bodyLines: [
                    "Your closed testing opt-in URL and Google Group attestation have been saved.",
                    "Our operations team will verify track access and move your campaign into active tester onboarding."
                  ],
                  ctaLabel: "View Campaign Status",
                  ctaUrl: `${dashboardOrigin}/app/campaigns/${encodeURIComponent(String(parsedBody.data.campaign_id).trim())}`,
                  eventType: "setup_submitted",
                  requestId,
                  auditLogger: writeRedactedAuditLog
                })
              );
            }
          }
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        // V12-F (WP-F4): Customer Web Console Signed Outbound Webhooks (`/api/app/webhooks`)
        if (url.pathname === "/api/app/webhooks") {
          if (method === "GET") {
            const res = await listCustomerWebhooks(env, user, {
              campaignId: url.searchParams.get("campaign_id") || null
            });
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          if (method === "POST") {
            const rl = await enforceRateLimit(env, `cust_webhooks:${user.id}:${clientIp}`, 20, 300, true);
            if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);
            const parsedBody = await readValidatedJson(request, 8192);
            if (!parsedBody.ok) {
              return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            }
            const res = await createCustomerWebhook(env, user, parsedBody.data, { clientIp, requestId });
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
        }

        const custWebhookDeleteMatch = /^\/api\/app\/webhooks\/([A-Za-z0-9_-]{3,80})$/.exec(url.pathname);
        if (custWebhookDeleteMatch) {
          if (method !== "DELETE") return methodNotAllowed(request, ["DELETE"], requestId, corsHeaders);
          const res = await deleteCustomerWebhook(env, user, custWebhookDeleteMatch[1], { clientIp, requestId });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        // V12-F (WP-F3): One-Shot Ephemeral Google Play Developer API v3 Auto-Sync (`POST /api/app/campaigns/:id/play-auto-sync`)
        const custPlayAutoSyncMatch = /^\/api\/app\/campaigns\/([^/]+)\/play-auto-sync$/.exec(url.pathname);
        if (custPlayAutoSyncMatch) {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const rl = await enforceRateLimit(env, `play_auto_sync:${user.id}:${clientIp}`, 10, 300, true);
          if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);
          const campaignId = decodeURIComponent(custPlayAutoSyncMatch[1]);
          const parsedBody = await readValidatedJson(request, 65536);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const res = await ephemeralWebPlayAutoSync(env, user, campaignId, parsedBody.data, {
            fetchFn,
            clientIp,
            requestId,
            ctx
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        // V12-F (F-01): Tenant-authenticated Visual Evidence Gallery & Raw R2 Artifact Streaming
        const custArtifactsMatch = /^\/api\/app\/campaigns\/([^/]+)\/artifacts$/.exec(url.pathname);
        if (custArtifactsMatch) {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const campaignId = decodeURIComponent(custArtifactsMatch[1]);
          const res = await listCampaignArtifacts(env, user, campaignId, {
            kind: url.searchParams.get("kind") || null,
            limit: url.searchParams.get("limit") || 100,
            origin: "",
            routePrefix: "/api/app/artifacts"
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        const custArtifactRawMatch = /^\/api\/app\/artifacts\/([A-Za-z0-9._-]{3,96})\/raw$/.exec(url.pathname);
        if (custArtifactRawMatch) {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const rawRes = await fetchArtifactRawForTenant(env, user, decodeURIComponent(custArtifactRawMatch[1]));
          if (!rawRes.ok) {
            return mapResultToResponse(request, rawRes, requestId, corsHeaders);
          }
          return new Response(rawRes.bytes, {
            status: 200,
            headers: {
              ...corsHeaders,
              "Content-Type": rawRes.content_type,
              "Content-Security-Policy": "default-src 'none'",
              "X-Content-Type-Options": "nosniff",
              "Cache-Control": "private, max-age=3600",
              "X-Artifact-Sha256": rawRes.sha256,
              "X-Request-Id": requestId
            }
          });
        }

        // Wave-2 Direct-to-R2 Presigned APK Upload & Finalize (`POST /api/app/campaigns/:id/releases/{upload-url,finalize-upload}`)
        const custPresignedUploadMatch = /^\/api\/app\/campaigns\/([^/]+)\/releases\/(upload-url|finalize-upload)$/.exec(
          url.pathname
        );
        if (custPresignedUploadMatch) {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const campaignId = decodeURIComponent(custPresignedUploadMatch[1]);
          const subAction = custPresignedUploadMatch[2];
          if (subAction === "upload-url") {
            const camp = await env.DB.prepare("SELECT id, user_id FROM campaigns WHERE id = ? LIMIT 1")
              .bind(campaignId)
              .first();
            if (!camp) {
              return errorEnvelope(request, 404, "CAMPAIGN_NOT_FOUND", "Campaign not found.", requestId, corsHeaders);
            }
            if (user.role !== "admin" && camp.user_id !== user.id) {
              return errorEnvelope(request, 403, "FORBIDDEN", "You do not own this campaign.", requestId, corsHeaders);
            }
            const uploadId = randomOpaqueToken("upl_", 10);
            const objectKey = `apks/${camp.id}/${uploadId}.apk`;
            const presigned = await generateR2PresignedPutUrl(env, {
              objectKey,
              contentType: "application/vnd.android.package-archive",
              expiresInSec: 900
            });
            return mapResultToResponse(request, presigned, requestId, corsHeaders);
          }
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const res = await finalizeUploadedReleaseApk(env, user, campaignId, parsedBody.data, { clientIp, requestId });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        // Wave-2 Customer Tester Access Brief & Release Notes (`GET/POST /api/app/campaigns/:id/tester-brief`)
        const custTesterBriefMatch = /^\/api\/app\/campaigns\/([^/]+)\/tester-brief$/.exec(url.pathname);
        if (custTesterBriefMatch) {
          const campaignId = decodeURIComponent(custTesterBriefMatch[1]);
          if (method === "GET") {
            const res = await getCampaignTesterBrief(env, user, campaignId);
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          if (method === "POST") {
            const parsedBody = await readValidatedJson(request, 32768);
            if (!parsedBody.ok) {
              return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            }
            const res = await upsertCampaignTesterBrief(env, user, campaignId, parsedBody.data, {
              clientIp,
              requestId
            });
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
        }

        // V12-F / V13 E19 Streaming Binary APK Upload for Customer Web Console (`PUT` or `POST /api/app/campaigns/:id/releases/upload-binary`)
        const custBinaryApkMatch = /^\/api\/app\/campaigns\/([^/]+)\/releases\/upload-binary$/.exec(url.pathname);
        if (custBinaryApkMatch) {
          if (method !== "PUT" && method !== "POST") {
            return methodNotAllowed(request, ["PUT", "POST"], requestId, corsHeaders);
          }
          const campaignId = decodeURIComponent(custBinaryApkMatch[1]);
          const res = await customerUploadReleaseBinary(env, user, campaignId, request, { clientIp, requestId });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        // V18.1 Native R2 Chunked Multipart APK Upload (supports >100 MB universal APKs up to 250 MiB, bypassing Cloudflare 100 MB single-request proxy cap)
        const custMpApkMatch = /^\/api\/app\/campaigns\/([^/]+)\/releases\/upload-multipart\/(init|part|complete|abort)$/.exec(url.pathname);
        if (custMpApkMatch) {
          const campaignId = decodeURIComponent(custMpApkMatch[1]);
          const mpAction = custMpApkMatch[2];
          const camp = await env.DB.prepare("SELECT id, user_id, version_code, version_name FROM campaigns WHERE id = ? LIMIT 1")
            .bind(campaignId)
            .first();
          if (!camp) {
            return errorEnvelope(request, 404, "CAMPAIGN_NOT_FOUND", "Campaign not found.", requestId, corsHeaders);
          }
          if (user.role !== "admin" && camp.user_id !== user.id) {
            return errorEnvelope(request, 403, "FORBIDDEN", "You do not own this campaign.", requestId, corsHeaders);
          }

          if (mpAction === "init") {
            if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
            const parsedBody = await readValidatedJson(request, 8192);
            if (!parsedBody.ok) {
              return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            }
            const res = await initChunkedApkMultipartUpload(env, {
              campaignId: camp.id,
              versionCode: parsedBody.data?.version_code ?? camp.version_code ?? 1,
              versionName: parsedBody.data?.version_name ?? camp.version_name ?? "1.0.0",
              totalSizeBytes: parsedBody.data?.total_size_bytes,
              contentType: parsedBody.data?.content_type || "application/vnd.android.package-archive",
            });
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }

          if (mpAction === "part") {
            if (method !== "PUT") return methodNotAllowed(request, ["PUT"], requestId, corsHeaders);
            const res = await uploadChunkedApkMultipartPart(env, {
              campaignId: camp.id,
              objectKey: url.searchParams.get("object_key") || "",
              uploadId: url.searchParams.get("upload_id") || "",
              partNumber: Number(url.searchParams.get("part_number")),
              request,
            });
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }

          if (mpAction === "complete") {
            if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
            const parsedBody = await readValidatedJson(request, 32768);
            if (!parsedBody.ok) {
              return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            }
            const mpRes = await completeChunkedApkMultipartUpload(env, {
              campaignId: camp.id,
              objectKey: parsedBody.data?.object_key,
              uploadId: parsedBody.data?.upload_id,
              parts: parsedBody.data?.parts,
            });
            if (!mpRes.ok) {
              return mapResultToResponse(request, mpRes, requestId, corsHeaders);
            }
            const finRes = await finalizeUploadedReleaseApk(
              env,
              user,
              camp.id,
              {
                object_key: mpRes.object_key,
                version_code: parsedBody.data?.version_code,
                version_name: parsedBody.data?.version_name,
                apk_sha256: parsedBody.data?.apk_sha256,
                auto_run: Boolean(parsedBody.data?.auto_run),
              },
              { clientIp, requestId, maxBinaryApkBytes: MAX_CHUNKED_APK_BYTES }
            );
            return mapResultToResponse(request, finRes, requestId, corsHeaders);
          }

          if (mpAction === "abort") {
            if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
            const parsedBody = await readValidatedJson(request, 8192);
            if (!parsedBody.ok) {
              return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            }
            const res = await abortChunkedApkMultipartUpload(env, {
              campaignId: camp.id,
              objectKey: parsedBody.data?.object_key,
              uploadId: parsedBody.data?.upload_id,
            });
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
        }

        // V14 Real-Time Live Status & Customer Self-Serve Plan-Compliant QA Trigger
        const liveStatusMatch = /^\/api\/app\/campaigns\/([^/]+)\/live-status$/.exec(url.pathname);
        if (liveStatusMatch) {
          if (method !== "GET") {
            return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          }
          const campaignId = decodeURIComponent(liveStatusMatch[1]);
          const res = await getCampaignLiveStatusV14(env, user, campaignId);
          return mapResultToResponse(request, res, requestId, corsHeaders, { "Cache-Control": "no-store" });
        }

        // V15 Play Readiness Score, Streak Shield & Iteration Coach
        const readinessMatch = /^\/api\/app\/campaigns\/([^/]+)\/readiness$/.exec(url.pathname);
        if (readinessMatch) {
          if (method !== "GET") {
            return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          }
          const campaignId = decodeURIComponent(readinessMatch[1]);
          const res = await computePlayReadinessScore(env, user, campaignId);
          return mapResultToResponse(request, res, requestId, corsHeaders, { "Cache-Control": "no-store" });
        }

        // Wave V18 (BP-04 / BP-06 / BP-07): Customer Self-Serve Encrypted QA Account Pool, Config & Daily Rollups
        const qaPoolDeleteMatch = /^\/api\/app\/campaigns\/([^/]+)\/qa-pool\/([^/]+)$/.exec(url.pathname);
        if (qaPoolDeleteMatch) {
          if (method !== "DELETE") {
            return methodNotAllowed(request, ["DELETE"], requestId, corsHeaders);
          }
          const campaignId = decodeURIComponent(qaPoolDeleteMatch[1]);
          const accountId = decodeURIComponent(qaPoolDeleteMatch[2]);
          const camp = await env.DB.prepare("SELECT id, user_id FROM campaigns WHERE id = ? LIMIT 1")
            .bind(campaignId)
            .first();
          if (!camp) return errorEnvelope(request, 404, "CAMPAIGN_NOT_FOUND", "Campaign not found.", requestId, corsHeaders);
          if (user.role !== "admin" && camp.user_id !== user.id) {
            return errorEnvelope(request, 403, "FORBIDDEN", "Not authorized for this campaign.", requestId, corsHeaders);
          }
          const delRes = await env.DB.prepare(
            "DELETE FROM qa_account_pool WHERE id = ? AND campaign_id = ?"
          )
            .bind(accountId, campaignId)
            .run();
          if (Number(delRes?.meta?.changes ?? delRes?.changes ?? 0) === 0) {
            return errorEnvelope(request, 404, "ACCOUNT_NOT_FOUND", "QA test account not found.", requestId, corsHeaders);
          }
          return jsonEnvelope(request, { deleted: true, account_id: accountId, campaign_id: campaignId }, 200, requestId, corsHeaders);
        }

        const qaPoolMatch = /^\/api\/app\/campaigns\/([^/]+)\/qa-pool$/.exec(url.pathname);
        if (qaPoolMatch) {
          const campaignId = decodeURIComponent(qaPoolMatch[1]);
          const camp = await env.DB.prepare("SELECT id, user_id, plan_tier FROM campaigns WHERE id = ? LIMIT 1")
            .bind(campaignId)
            .first();
          if (!camp) return errorEnvelope(request, 404, "CAMPAIGN_NOT_FOUND", "Campaign not found.", requestId, corsHeaders);
          if (user.role !== "admin" && camp.user_id !== user.id) {
            return errorEnvelope(request, 403, "FORBIDDEN", "Not authorized for this campaign.", requestId, corsHeaders);
          }
          if (method === "GET") {
            const [accountsRes, healthRes, cfgRow, rollupsRes] = await Promise.all([
              listPoolAccounts(env, user, { campaignId }).catch(() => ({ ok: true, accounts: [] })),
              getAccountPoolHealthSummary(env, campaignId).catch(() => null),
              env.DB.prepare("SELECT * FROM campaign_qa_config WHERE campaign_id = ? LIMIT 1")
                .bind(campaignId)
                .first()
                .catch(() => null),
              env.DB.prepare(
                `SELECT * FROM campaign_qa_daily_rollups
                 WHERE campaign_id = ?
                 ORDER BY patrol_date DESC
                 LIMIT 60`
              )
                .bind(campaignId)
                .all()
                .catch(() => ({ results: [] })),
            ]);
            return jsonEnvelope(
              request,
              {
                campaign_id: campaignId,
                accounts: accountsRes?.accounts || [],
                pool_health: healthRes || null,
                qa_config: cfgRow || {
                  campaign_id: campaignId,
                  login_recipe_mode: "auto",
                  target_accounts_per_day: camp.plan_tier === "premium" ? 25 : camp.plan_tier === "basic" ? 12 : 15,
                  android_user_id: null,
                  allow_session_clear: 1,
                  daily_digest_enabled: 1,
                  auto_report_enabled: 1,
                },
                daily_rollups: rollupsRes?.results || [],
              },
              200,
              requestId,
              corsHeaders
            );
          }
          if (method === "POST") {
            const parsedBody = await readValidatedJson(request, 65536);
            if (!parsedBody.ok) {
              return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            }
            const items = Array.isArray(parsedBody.data?.accounts)
              ? parsedBody.data.accounts.slice(0, 25)
              : [parsedBody.data];
            const created = [];
            const errors = [];
            for (const item of items) {
              const res = await provisionPoolAccount(
                env,
                user,
                { ...item, campaign_id: campaignId },
                { clientIp, requestId }
              );
              if (res.ok) created.push(res.account);
              else errors.push({ opaque_id: item?.opaque_id || null, code: res.code, error: res.error });
            }
            if (created.length === 0 && errors.length > 0) {
              return errorEnvelope(
                request,
                422,
                errors[0].code || "QA_POOL_PROVISION_FAILED",
                errors[0].error || "Could not provision test account.",
                requestId,
                corsHeaders
              );
            }
            return jsonEnvelope(
              request,
              { campaign_id: campaignId, provisioned_count: created.length, accounts: created, errors },
              201,
              requestId,
              corsHeaders
            );
          }
          return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
        }

        const qaConfigMatch = /^\/api\/app\/campaigns\/([^/]+)\/qa-config$/.exec(url.pathname);
        if (qaConfigMatch) {
          if (method !== "PUT" && method !== "POST") {
            return methodNotAllowed(request, ["PUT", "POST"], requestId, corsHeaders);
          }
          const campaignId = decodeURIComponent(qaConfigMatch[1]);
          const camp = await env.DB.prepare("SELECT id, user_id, plan_tier FROM campaigns WHERE id = ? LIMIT 1")
            .bind(campaignId)
            .first();
          if (!camp) return errorEnvelope(request, 404, "CAMPAIGN_NOT_FOUND", "Campaign not found.", requestId, corsHeaders);
          if (user.role !== "admin" && camp.user_id !== user.id) {
            return errorEnvelope(request, 403, "FORBIDDEN", "Not authorized for this campaign.", requestId, corsHeaders);
          }
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const validModes = new Set([
            "auto",
            "ui_credential_form",
            "deeplink_token_auth",
            "intent_qa_fixture",
            "android_multi_user",
            "anonymous_guest_flow",
          ]);
          const rawMode = String(parsedBody.data?.login_recipe_mode || "auto").trim();
          const loginMode = validModes.has(rawMode) ? rawMode : "auto";
          const targetAccts = Math.min(25, Math.max(1, Math.round(Number(parsedBody.data?.target_accounts_per_day || 12))));
          const rawUserId = parsedBody.data?.android_user_id;
          const androidUserId =
            rawUserId !== null && rawUserId !== undefined && Number.isInteger(Number(rawUserId)) && Number(rawUserId) >= 0
              ? Number(rawUserId)
              : null;
          const allowSessionClear = parsedBody.data?.allow_session_clear === false ? 0 : 1;
          const dailyDigestEnabled = parsedBody.data?.daily_digest_enabled === false ? 0 : 1;
          const autoReportEnabled = parsedBody.data?.auto_report_enabled === false ? 0 : 1;
          const uiSelectorsJson =
            parsedBody.data?.ui_selectors && typeof parsedBody.data.ui_selectors === "object"
              ? JSON.stringify(parsedBody.data.ui_selectors).slice(0, 4000)
              : null;
          const nowIso = new Date().toISOString();

          await env.DB.prepare(
            `INSERT INTO campaign_qa_config (
               campaign_id, login_recipe_mode, target_accounts_per_day, android_user_id,
               allow_session_clear, daily_digest_enabled, auto_report_enabled, ui_selectors_json,
               created_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(campaign_id) DO UPDATE SET
               login_recipe_mode = excluded.login_recipe_mode,
               target_accounts_per_day = excluded.target_accounts_per_day,
               android_user_id = excluded.android_user_id,
               allow_session_clear = excluded.allow_session_clear,
               daily_digest_enabled = excluded.daily_digest_enabled,
               auto_report_enabled = excluded.auto_report_enabled,
               ui_selectors_json = COALESCE(excluded.ui_selectors_json, campaign_qa_config.ui_selectors_json),
               updated_at = excluded.updated_at`
          )
            .bind(
              campaignId,
              loginMode,
              targetAccts,
              androidUserId,
              allowSessionClear,
              dailyDigestEnabled,
              autoReportEnabled,
              uiSelectorsJson,
              nowIso,
              nowIso
            )
            .run();

          const savedCfg = await env.DB.prepare("SELECT * FROM campaign_qa_config WHERE campaign_id = ? LIMIT 1")
            .bind(campaignId)
            .first();
          return jsonEnvelope(request, { campaign_id: campaignId, qa_config: savedCfg }, 200, requestId, corsHeaders);
        }

        // ===================================================================
        // Wave V16: Shareable Proof Links, Referrals, Wallet & Credit Bundles
        // ===================================================================
        const shareLinkDeleteMatch = /^\/api\/app\/campaigns\/([^/]+)\/share-link\/([^/]+)$/.exec(url.pathname);
        if (shareLinkDeleteMatch) {
          if (method !== "DELETE") {
            return methodNotAllowed(request, ["DELETE"], requestId, corsHeaders);
          }
          const rl = await enforceRateLimit(env, `share_link:${user.id}:${clientIp}`, 30, 300, true);
          if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);
          const campaignId = decodeURIComponent(shareLinkDeleteMatch[1]);
          const linkId = decodeURIComponent(shareLinkDeleteMatch[2]);
          const res = await revokeCampaignShareLink(env, user, campaignId, linkId, { clientIp, requestId });
          return mapGrowthEnvelopeResponse(request, res, requestId, corsHeaders, { "Cache-Control": "no-store" });
        }

        const shareLinkMatch = /^\/api\/app\/campaigns\/([^/]+)\/share-link$/.exec(url.pathname);
        if (shareLinkMatch) {
          const campaignId = decodeURIComponent(shareLinkMatch[1]);
          const shareOrigin = hostInfo.isGootesterFamily ? publicOrigin : url.origin;
          if (method === "GET") {
            const res = await listCampaignShareLinks(env, user, campaignId, { origin: shareOrigin });
            return mapGrowthEnvelopeResponse(request, res, requestId, corsHeaders, { "Cache-Control": "no-store" });
          }
          if (method === "POST") {
            const rl = await enforceRateLimit(env, `share_link:${user.id}:${clientIp}`, 30, 300, true);
            if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);
            let parsedBody = { ok: true, data: {} };
            const hasContentType = Boolean((request.headers.get("Content-Type") || "").trim());
            if (hasContentType) {
              parsedBody = await readValidatedJson(request, 4096, { allowEmpty: true });
              if (!parsedBody.ok) {
                return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
              }
            }
            const res = await createOrUpdateCampaignShareLink(env, user, campaignId, parsedBody.data || {}, {
              origin: shareOrigin,
              clientIp,
              requestId
            });
            return mapGrowthEnvelopeResponse(request, res, requestId, corsHeaders, { "Cache-Control": "no-store" });
          }
          return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
        }

        if (url.pathname === "/api/app/referrals") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const res = await getUserReferralAndWallet(env, user, {
            dashboardOrigin: hostInfo.isGootesterFamily ? dashboardOrigin : url.origin
          });
          return mapGrowthEnvelopeResponse(request, res, requestId, corsHeaders, { "Cache-Control": "no-store" });
        }

        if (url.pathname === "/api/app/referrals/claim") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const rl = await enforceRateLimit(env, `referral_claim:${user.id}:${clientIp}`, 12, 300, true);
          if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 4096);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const res = await claimReferralCode(env, user, parsedBody.data, { clientIp, requestId });
          return mapGrowthEnvelopeResponse(request, res, requestId, corsHeaders, { "Cache-Control": "no-store" });
        }

        if (url.pathname === "/api/app/wallet/redeem-plan") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const rl = await enforceRateLimit(env, `wallet_redeem:${user.id}:${clientIp}`, 12, 300, true);
          if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 4096);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const headerIdem = (request.headers.get("Idempotency-Key") || "").trim();
          const res = await redeemWalletCreditForPlan(env, user, parsedBody.data, {
            idempotencyKey: headerIdem,
            clientIp,
            requestId
          });
          return mapGrowthEnvelopeResponse(request, res, requestId, corsHeaders, { "Cache-Control": "no-store" });
        }

        if (url.pathname === "/api/app/bundles") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const res = await getBundlesAndOwned(env, user);
          return mapGrowthEnvelopeResponse(request, res, requestId, corsHeaders, { "Cache-Control": "no-store" });
        }

        if (url.pathname === "/api/app/bundles/checkout") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const rl = await enforceRateLimit(env, `bundle_checkout:${user.id}:${clientIp}`, 20, 300, true);
          if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const res = await createBundleCheckout(env, user, parsedBody.data, {
            origin: hostInfo.isGootesterFamily ? dashboardOrigin : url.origin,
            fetchFn,
            clientIp,
            requestId
          });
          return mapGrowthEnvelopeResponse(request, res, requestId, corsHeaders, { "Cache-Control": "no-store" });
        }

        const bundleActionMatch = /^\/api\/app\/bundles\/([A-Za-z0-9_-]{4,80})\/(verify|claim-slot)$/.exec(url.pathname);
        if (bundleActionMatch) {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const targetBundleId = bundleActionMatch[1];
          const action = bundleActionMatch[2];
          if (action === "verify") {
            const rl = await enforceRateLimit(env, `bundle_verify:${user.id}:${clientIp}`, 30, 300, true);
            if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);
            const res = await verifyBundlePurchase(env, user, targetBundleId, {
              fetchFn,
              clientIp,
              requestId
            });
            return mapGrowthEnvelopeResponse(request, res, requestId, corsHeaders, { "Cache-Control": "no-store" });
          }
          const rl = await enforceRateLimit(env, `bundle_claim:${user.id}:${clientIp}`, 20, 300, true);
          if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);
          let parsedBody = { ok: true, data: {} };
          const hasContentType = Boolean((request.headers.get("Content-Type") || "").trim());
          if (hasContentType) {
            parsedBody = await readValidatedJson(request, 4096, { allowEmpty: true });
            if (!parsedBody.ok) {
              return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            }
          }
          const headerIdem = (request.headers.get("Idempotency-Key") || "").trim();
          const res = await claimBundleSlot(env, user, targetBundleId, parsedBody.data || {}, {
            idempotencyKey: headerIdem,
            clientIp,
            requestId
          });
          return mapGrowthEnvelopeResponse(request, res, requestId, corsHeaders, { "Cache-Control": "no-store" });
        }

        const custQaRunMatch = /^\/api\/app\/campaigns\/([^/]+)\/qa-run$/.exec(url.pathname);
        if (custQaRunMatch) {
          if (method !== "POST") {
            return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          }
          const rl = await enforceRateLimit(env, `qa_run:${user.id}:${clientIp}`, 12, 300, true);
          if (!rl.allowed) {
            return errorEnvelope(
              request,
              rl.status || 429,
              rl.code || "RATE_LIMIT_EXCEEDED",
              rl.message || "Too many QA trigger requests. Please try again shortly.",
              requestId,
              corsHeaders
            );
          }
          let parsedBody = { ok: true, data: {} };
          const hasContentType = Boolean((request.headers.get("Content-Type") || "").trim());
          if (hasContentType) {
            parsedBody = await readValidatedJson(request, 8192, { allowEmpty: true });
            if (!parsedBody.ok) {
              return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            }
          }
          const campaignId = decodeURIComponent(custQaRunMatch[1]);
          const res = await schedulePlanCompliantQaJob(env, user, campaignId, {
            source: "customer_manual",
            login_recipe_mode: parsedBody?.data?.login_recipe_mode,
            use_approved_identities: parsedBody?.data?.use_approved_identities,
            limit: parsedBody?.data?.limit,
            device_id: parsedBody?.data?.device_id,
            idempotency_key: (request.headers.get("Idempotency-Key") || "").trim() || parsedBody?.data?.idempotency_key,
            clientIp,
            requestId
          });
          const baseResp = mapResultToResponse(request, res, requestId, corsHeaders, { "Cache-Control": "no-store" });
          if (!res.ok && (res.active_job_id || res.cooldown_remaining_sec !== undefined || res.plan_rules)) {
            const errBody = await baseResp.json();
            if (res.active_job_id) errBody.active_job_id = res.active_job_id;
            if (res.cooldown_remaining_sec !== undefined) errBody.cooldown_remaining_sec = res.cooldown_remaining_sec;
            if (res.plan_rules) errBody.plan_rules = res.plan_rules;
            return new Response(JSON.stringify(errBody), {
              status: baseResp.status,
              headers: baseResp.headers
            });
          }
          return baseResp;
        }

        // V12-B/E Customer Campaign Sub-Routes (/api/app/campaigns/:id/{detail,production-status,retest-refund,ide-bundle,production-answers})
        const custCampMatch = /^\/api\/app\/campaigns\/([^/]+)\/(detail|production-status|retest-refund|ide-bundle|production-answers)$/.exec(
          url.pathname
        );
        if (custCampMatch) {
          const campaignId = decodeURIComponent(custCampMatch[1]);
          const sub = custCampMatch[2];
          if (sub === "ide-bundle") {
            if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
            const res = await getIdeBundleForCustomer(env, user, campaignId, {
              origin: url.origin,
              framework: url.searchParams.get("framework") || "kotlin_compose"
            });
            return mapAgentEnvelopeResponse(request, res, requestId, corsHeaders);
          }
          if (sub === "production-answers") {
            if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
            const res = await getProductionAnswersForCustomer(env, user, campaignId);
            return mapAgentEnvelopeResponse(request, res, requestId, corsHeaders);
          }
          if (sub === "detail") {
            if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
            const defaultGroup = await getDefaultGoogleGroup(env);
            const res = await getCampaignDetailInternal(env, campaignId, {
              requestingUser: user,
              requireOwnership: true,
              defaultGoogleGroup: defaultGroup
            });
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          if (sub === "production-status") {
            if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
            const parsedBody = await readValidatedJson(request, 8192);
            if (!parsedBody.ok) {
              return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            }
            const res = await handleCustomerProductionStatus(env, user, campaignId, parsedBody.data, { clientIp, requestId });
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          if (sub === "retest-refund") {
            if (method !== "GET" && method !== "POST") {
              return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
            }
            let bodyData = null;
            if (method === "POST") {
              const parsedBody = await readValidatedJson(request, 8192);
              if (!parsedBody.ok) {
                return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
              }
              bodyData = parsedBody.data;
            }
            const res = await handleCustomerRetestRefund(env, user, campaignId, method, bodyData, {
              idempotencyKey: (request.headers.get("Idempotency-Key") || "").trim(),
              clientIp,
              requestId
            });
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
        }

        if (url.pathname === "/api/app/account") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 4096);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const res = await handleCustomerAccountUpdate(env, user, parsedBody.data, { clientIp, requestId });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/app/agent-pair/approve") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const res = await approveAgentDevicePairing(env, user, parsedBody.data, { clientIp, requestId });
          return mapAgentEnvelopeResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/app/api-keys") {
          if (method === "GET") {
            const rowsRes = await env.DB.prepare(
              `SELECT id, key_prefix, label, scopes_json, campaign_id, expires_at, revoked_at, last_used_at, created_at
               FROM api_keys
               WHERE user_id = ?
               ORDER BY created_at DESC
               LIMIT 50`
            )
              .bind(user.id)
              .all();
            const items = (rowsRes?.results || []).map((row) => {
              let scopes = [];
              try {
                const parsedScopes = JSON.parse(row.scopes_json || "[]");
                if (Array.isArray(parsedScopes)) scopes = parsedScopes.map(String);
              } catch (_) {}
              return {
                id: row.id,
                key_prefix: row.key_prefix,
                label: row.label,
                scopes,
                campaign_id: row.campaign_id || null,
                expires_at: row.expires_at || null,
                revoked_at: row.revoked_at || null,
                last_used_at: row.last_used_at || null,
                created_at: row.created_at
              };
            });
            return jsonEnvelope(request, { items, api_keys: items }, 200, requestId, corsHeaders);
          }
          if (method === "POST") {
            const parsedBody = await readValidatedJson(request, 8192);
            if (!parsedBody.ok) {
              return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            }
            const res = await createScopedApiKey(
              env,
              user,
              {
                label: parsedBody.data?.label,
                scopes: parsedBody.data?.scopes,
                campaignId: parsedBody.data?.campaign_id ?? parsedBody.data?.campaignId ?? null,
                expiresInDays: parsedBody.data?.expires_in_days ?? parsedBody.data?.expiresInDays ?? 90
              },
              { ipAddress: clientIp, requestId }
            );
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          if (method === "DELETE") {
            const keyId = (url.searchParams.get("id") || "").trim();
            if (!keyId) {
              return errorEnvelope(request, 400, "API_KEY_ID_REQUIRED", "Query parameter 'id' is required.", requestId, corsHeaders);
            }
            const res = await revokeApiKeyV12(env, user, keyId, { ipAddress: clientIp, requestId });
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          return methodNotAllowed(request, ["GET", "POST", "DELETE"], requestId, corsHeaders);
        }

        if (url.pathname === "/api/app/api-keys/rotate") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const res = await rotateApiKeyV12(
            env,
            user,
            String(parsedBody.data?.id || "").trim(),
            { expiresInDays: parsedBody.data?.expires_in_days ?? 90 },
            { ipAddress: clientIp, requestId }
          );
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        return errorEnvelope(request, 404, "API_ROUTE_NOT_FOUND", "Unknown developer console endpoint.", requestId, corsHeaders);
      }

      // =====================================================================
      // 6. SUPER-ADMIN MANAGEMENT API (/api/admin/* — RBAC + STEP-UP)
      // =====================================================================
      if (url.pathname.startsWith("/api/admin/")) {
        const csrf = verifyCsrf(request, url, env);
        if (!csrf.ok) return errorEnvelope(request, csrf.status, csrf.code, csrf.message, requestId, corsHeaders);

        const rl = await enforceRateLimit(env, `admin_api:${clientIp}`, 60, 60, true);
        if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);

        const user = await getAuthenticatedUserV12(request, env);
        if (!user) {
          return errorEnvelope(request, 401, "AUTHENTICATION_REQUIRED", "Authentication required.", requestId, corsHeaders);
        }
        if (user.role !== "admin" || Number(user.email_verified) !== 1) {
          await writeRedactedAuditLog(env, {
            userId: user.id,
            actorType: "user",
            eventType: "security.admin_api_denied",
            targetId: url.pathname,
            ipAddress: clientIp,
            requestId,
            outcome: "denied"
          });
          return errorEnvelope(request, 403, "FORBIDDEN", "Verified administrator privileges required.", requestId, corsHeaders);
        }

        if (url.pathname === "/api/admin/stepup") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 8192, { allowEmpty: true });
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const cfJwt = (request.headers.get("Cf-Access-Jwt-Assertion") || "").trim();
          const res = await issueAdminStepUpToken(
            env,
            user,
            {
              password: parsedBody.data?.password,
              oauthFreshSession: Boolean(parsedBody.data?.oauth_fresh_session),
              request,
              cfAccessJwt: cfJwt || undefined,
              fetchFn
            },
            { ipAddress: clientIp, requestId }
          );
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/admin/overview") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const limit = Math.max(1, Math.min(50, Number(url.searchParams.get("limit")) || 25));
          const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);

          const [
            adminCore,
            rawDisc,
            usersRes,
            ordersRes,
            settings,
            defaultGroup,
            stepupVerified,
            countsRow,
            availability,
            supportCasesRes,
            refundCasesRes,
            v12cHardware,
            policyVersions,
            govSettingsRes
          ] = await Promise.all([
            getAdminOverviewV12(env, { limit, offset }),
            getPaymentDiscrepancyReport(env),
            env.DB.prepare(
              `SELECT id, email, name, auth_provider, email_verified, role, created_at, last_login_at
               FROM users
               ORDER BY created_at DESC
               LIMIT ? OFFSET ?`
            )
              .bind(limit, offset)
              .all(),
            env.DB.prepare(
              `SELECT id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, currency,
                      environment, provider, dodo_session_id, dodo_payment_id, status, lifecycle_state,
                      fulfillment_state, review_reason, created_at, paid_at
               FROM payment_orders
               ORDER BY created_at DESC
               LIMIT ? OFFSET ?`
            )
              .bind(limit, offset)
              .all(),
            getDodoSettings(env),
            getDefaultGoogleGroup(env),
            hasActiveAdminStepUp(env, user, request, fetchFn),
            env.DB.prepare(
              `SELECT
                 (SELECT COUNT(*) FROM users) AS total_users_count,
                 (SELECT COUNT(*) FROM campaigns WHERE status IN ('active', 'queued')) AS active_campaigns_count,
                 (SELECT COUNT(*) FROM campaigns WHERE delivery_state = 'blocked_capacity') AS blocked_capacity_count,
                 (SELECT COUNT(*) FROM campaigns WHERE setup_state = 'attested') AS setup_review_pending_count,
                 (SELECT COUNT(*) FROM qa_jobs WHERE status = 'dead_letter') AS dead_letter_jobs_count,
                 (SELECT COUNT(*) FROM support_cases WHERE status IN ('open', 'in_review', 'awaiting_owner_review')) AS open_support_cases_count,
                 (SELECT COUNT(*) FROM refund_retest_cases WHERE status IN ('requested', 'awaiting_owner_review', 'refund_pending')) AS pending_refund_retest_count,
                 (SELECT COUNT(*) FROM order_refund_requests WHERE status IN ('requested', 'under_review', 'refund_pending')) AS pending_v122_refunds_count,
                 (SELECT COUNT(*) FROM v12b_support_tickets WHERE state IN ('open', 'waiting_ops')) AS open_support_tickets_count,
                 (SELECT COUNT(*) FROM campaign_setup_reviews WHERE admin_review_state = 'pending') AS pending_setup_reviews_count,
                 (SELECT COUNT(*) FROM retest_refund_requests WHERE state IN ('requested', 'reviewing')) AS pending_retest_refunds_count`
            ).first(),
            getPlanAvailability(env).catch(() => null),
            env.DB.prepare(
              `SELECT id, user_id, campaign_id, order_id, category, subject, status, priority, created_at, updated_at
               FROM support_cases ORDER BY created_at DESC LIMIT ? OFFSET ?`
            )
              .bind(limit, offset)
              .all()
              .catch(() => ({ results: [] })),
            env.DB.prepare(
              `SELECT id, support_case_id, order_id, campaign_id, user_id, case_type, status, terms_version,
                      requested_amount_minor, approved_amount_minor, currency, provider_refund_id, created_at, updated_at
               FROM refund_retest_cases ORDER BY created_at DESC LIMIT ? OFFSET ?`
            )
              .bind(limit, offset)
              .all()
              .catch(() => ({ results: [] })),
            getAdminV12cHardwareOverview(env, { limit }).catch(() => null),
            getPolicyVersions(env),
            env.DB.prepare(
              `SELECT key, value FROM system_settings
               WHERE key IN ('capacity_policy_approved', 'managed_backlog_max', 'sales_recruitment_mode')`
            )
              .all()
              .catch(() => ({ results: [] }))
          ]);

          const govSettingsMap = new Map(
            (govSettingsRes?.results || []).map((r) => [String(r.key), String(r.value ?? "")])
          );
          const discrepancyReport = buildEnrichedDiscrepancyReport(rawDisc);
          const fullSettings = {
            ...settings,
            default_google_group: defaultGroup,
            sales_capacity_enabled: availability ? (availability.sales_enabled ? "true" : "false") : "true",
            sales_recruitment_mode:
              govSettingsMap.get("sales_recruitment_mode") ||
              availability?.sales_recruitment_mode ||
              "strict_pre_enrolled",
            capacity_policy_approved: govSettingsMap.get("capacity_policy_approved") ?? "false",
            managed_backlog_max: govSettingsMap.get("managed_backlog_max") ?? "0",
            policy_terms_version: policyVersions.terms,
            policy_privacy_version: policyVersions.privacy,
            policy_refund_version: policyVersions.refund
          };
          const adminAuditDtos = (adminCore.audit_logs || []).map((a) => ({
            id: a.id,
            action: a.event_type,
            actor: a.user_id || a.actor_type || "system",
            actor_type: a.actor_type || "system",
            target: a.target_id || null,
            time: a.created_at,
            outcome: a.outcome || "ok",
            request_id: a.request_id || null
          }));

          return jsonEnvelope(
            request,
            {
              admin_user: {
                id: user.id,
                email: user.email,
                name: user.name,
                role: user.role,
                email_verified: user.email_verified,
                has_password: Boolean(user.has_password),
                fresh_idp_stepup_available: Boolean(user.fresh_idp_stepup_available),
                stepup_verified: stepupVerified
              },
              stepup_verified: stepupVerified,
              metrics: {
                verified_revenue_cents: discrepancyReport.paid_total_cents,
                currency: discrepancyReport.currency,
                paid_orders_count: discrepancyReport.counts.paid_orders_count,
                active_campaigns_count: Number(countsRow?.active_campaigns_count || 0),
                total_users_count: Number(countsRow?.total_users_count || 0),
                approved_devices_count: adminCore.device_capacity.active_approved_count,
                available_verified_humans: Number(availability?.roster_summary?.available_humans ?? 0),
                review_required_orders_count: discrepancyReport.review_required_count,
                dead_letter_jobs_count: Number(countsRow?.dead_letter_jobs_count || 0),
                open_support_cases_count: Number(countsRow?.open_support_cases_count || 0),
                pending_refund_retest_count:
                  Number(countsRow?.pending_refund_retest_count || 0) +
                  Number(countsRow?.pending_v122_refunds_count || 0),
                pending_v122_refunds_count: Number(countsRow?.pending_v122_refunds_count || 0),
                open_support_tickets_count: Number(countsRow?.open_support_tickets_count || 0),
                pending_setup_reviews_count: Number(countsRow?.pending_setup_reviews_count || 0),
                pending_retest_refunds_count: Number(countsRow?.pending_retest_refunds_count || 0)
              },
              operator_queues: {
                setup_review_pending: Number(countsRow?.setup_review_pending_count || 0),
                blocked_capacity: Number(countsRow?.blocked_capacity_count || 0),
                review_required_orders: discrepancyReport.review_required_count,
                open_support_cases: Number(countsRow?.open_support_cases_count || 0),
                pending_refund_retest:
                  Number(countsRow?.pending_refund_retest_count || 0) +
                  Number(countsRow?.pending_v122_refunds_count || 0),
                dead_letter_jobs: Number(countsRow?.dead_letter_jobs_count || 0)
              },
              human_capacity: availability,
              secret_status: {
                dodo_api_key_configured: Boolean(env.DODO_PAYMENTS_API_KEY || env.DODO_PAYMENTS_TEST_API_KEY),
                dodo_webhook_secret_configured: Boolean(
                  env.DODO_PAYMENTS_WEBHOOK_KEY || env.DODO_PAYMENTS_TEST_WEBHOOK_KEY
                ),
                worker_device_keys_configured: Boolean(env.WORKER_DEVICE_KEYS_JSON),
                google_oauth_configured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
                github_oauth_configured: Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET),
                cf_access_configured: Boolean(env.CF_ACCESS_AUD),
                email_sending_bound: Boolean(env.EMAIL && typeof env.EMAIL.send === "function"),
                vault_master_key_configured: Boolean(env.QA_VAULT_MASTER_KEY || env.WORKER_HMAC_SECRET)
              },
              campaigns: adminCore.campaigns,
              registered_devices: adminCore.devices,
              devices: adminCore.devices,
              qa_jobs: adminCore.qa_jobs,
              jobs: adminCore.qa_jobs,
              qa_runs: adminCore.qa_runs,
              discrepancy_report: discrepancyReport,
              orders: ordersRes.results || [],
              users: usersRes.results || [],
              support_cases: supportCasesRes.results || [],
              refund_retest_cases: refundCasesRes.results || [],
              audit_logs: adminCore.audit_logs,
              admin_audit: adminAuditDtos,
              legacy_quarantine: adminCore.legacy_quarantine,
              settings: fullSettings,
              v12c_hardware: v12cHardware,
              webhook_endpoint: `${publicOrigin}/api/webhooks/dodopayments`,
              pagination: { limit, offset }
            },
            200,
            requestId,
            corsHeaders
          );
        }

        if (url.pathname === "/api/admin/users/role") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const res = await updateUserRoleV12(
            env,
            user,
            {
              targetUserId: parsedBody.data?.user_id,
              newRole: parsedBody.data?.role,
              reason: parsedBody.data?.reason || "",
              stepUp: request
            },
            { ipAddress: clientIp, requestId }
          );
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/admin/campaigns/action") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const action = String(parsedBody.data?.action || "").trim();
          if (action === "waive_payment") {
            const res = await grantAdminWaiver(
              env,
              user,
              parsedBody.data?.campaign_id,
              parsedBody.data?.reason,
              { stepUp: request, clientIp, requestId, fetchFn }
            );
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          // Permanently rejects `advance_day` (403 UNSUPPORTED_SYNTHETIC_EVIDENCE) & `dispatch_p780`
          const res = await handleAdminCampaignActionV12(env, user, parsedBody.data, { clientIp, requestId });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/admin/devices") {
          if (method === "GET") {
            const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit")) || 25));
            const offset = Math.max(0, Number(url.searchParams.get("offset") || url.searchParams.get("cursor")) || 0);
            const inv = await getDeviceInventory(env, { limit, offset });
            return jsonEnvelope(
              request,
              {
                devices: inv.observed_devices,
                active_approved_count: inv.active_approved_count,
                total_registered_count: inv.total_registered_count,
                pagination: inv.pagination,
                capacity_disclaimer: inv.capacity_disclaimer
              },
              200,
              requestId,
              corsHeaders,
              { next_cursor: inv.pagination?.next_cursor ?? null }
            );
          }
          if (method !== "POST") return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const stepUp = await verifyAdminStepUp(env, user, request, { consume: true, fetchFn });
          if (!stepUp.ok) {
            return mapResultToResponse(request, stepUp, requestId, corsHeaders);
          }

          const action = String(parsedBody.data?.action || "").trim().toLowerCase();
          const deviceId = String(parsedBody.data?.device_id || "").trim();
          const reason = String(parsedBody.data?.reason || "").trim().slice(0, 240);

          if (!deviceId) {
            return errorEnvelope(request, 400, "DEVICE_ID_REQUIRED", "device_id is required.", requestId, corsHeaders);
          }

          if (action === "register") {
            const regRes = await registerDevice(env, {
              device_id: deviceId,
              label: parsedBody.data?.label || "Registered Device",
              secret: parsedBody.data?.secret,
              owner_approved: parsedBody.data?.owner_approved ? 1 : 0,
              status: parsedBody.data?.status || "active"
            });
            return mapResultToResponse(request, regRes, requestId, corsHeaders);
          }

          if (action === "revoke") {
            const revRes = await revokeDevice(env, deviceId, reason || "admin_revoked");
            await writeRedactedAuditLog(env, {
              userId: user.id,
              actorType: "admin",
              eventType: "admin.device_revoked",
              targetId: deviceId,
              ipAddress: clientIp,
              requestId,
              metadata: { reason, stepup_method: stepUp.method },
              outcome: "success"
            });
            return jsonEnvelope(request, { device_id: deviceId, status: "revoked", changes: revRes.changes }, 200, requestId, corsHeaders);
          }

          if (action === "approve" || action === "maintenance" || action === "activate") {
            const ownerApproved = action === "approve" ? 1 : parsedBody.data?.owner_approved ? 1 : 0;
            const nextStatus = action === "maintenance" ? "maintenance" : "active";
            const upd = await env.DB.prepare(
              "UPDATE registered_devices SET status = ?, owner_approved = ? WHERE device_id = ?"
            )
              .bind(nextStatus, ownerApproved, deviceId)
              .run();
            if (Number(upd?.meta?.changes || 0) === 0) {
              return errorEnvelope(request, 404, "DEVICE_NOT_FOUND", "Registered device not found.", requestId, corsHeaders);
            }
            await writeRedactedAuditLog(env, {
              userId: user.id,
              actorType: "admin",
              eventType: `admin.device_${action}`,
              targetId: deviceId,
              ipAddress: clientIp,
              requestId,
              metadata: { status: nextStatus, owner_approved: ownerApproved, reason, stepup_method: stepUp.method },
              outcome: "success"
            });
            return jsonEnvelope(
              request,
              { device_id: deviceId, status: nextStatus, owner_approved: Boolean(ownerApproved) },
              200,
              requestId,
              corsHeaders
            );
          }

          return errorEnvelope(request, 400, "UNSUPPORTED_DEVICE_ACTION", `Unsupported device action '${action}'.`, requestId, corsHeaders);
        }

        if (url.pathname === "/api/admin/jobs/action") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const stepUp = await verifyAdminStepUp(env, user, request, { consume: true, fetchFn });
          if (!stepUp.ok) {
            return mapResultToResponse(request, stepUp, requestId, corsHeaders);
          }

          const action = String(parsedBody.data?.action || "").trim();
          if (action === "run_orchestrator" || action === "run_watchdog") {
            const watchdog = await runQueueWatchdog(env, { scheduleDaily: Boolean(parsedBody.data?.schedule_daily) });
            await writeRedactedAuditLog(env, {
              userId: user.id,
              actorType: "admin",
              eventType: "admin.watchdog_executed",
              targetId: "qa_jobs",
              ipAddress: clientIp,
              requestId,
              metadata: watchdog,
              outcome: "success"
            });
            return jsonEnvelope(request, { orchestrator: watchdog }, 200, requestId, corsHeaders);
          }

          if (action === "retry_job") {
            const jobId = String(parsedBody.data?.job_id || "").trim();
            if (!jobId) {
              return errorEnvelope(request, 400, "JOB_ID_REQUIRED", "job_id is required.", requestId, corsHeaders);
            }
            const nowIso = new Date().toISOString();
            const upd = await env.DB.prepare(
              `UPDATE qa_jobs
               SET status = 'queued',
                   assigned_device_id = NULL,
                   attempt_no = 0,
                   active_lease_hash = NULL,
                   leased_until = NULL,
                   next_retry_at = NULL,
                   last_error_code = NULL,
                   last_error_message = NULL,
                   completed_at = NULL,
                   updated_at = ?
               WHERE id = ? AND status IN ('failed', 'dead_letter', 'inconclusive', 'canceled')`
            )
              .bind(nowIso, jobId)
              .run();
            if (Number(upd?.meta?.changes || 0) !== 1) {
              return errorEnvelope(request, 409, "JOB_NOT_RETRYABLE", "Job not found or cannot be retried in its current state.", requestId, corsHeaders);
            }
            await writeRedactedAuditLog(env, {
              userId: user.id,
              actorType: "admin",
              eventType: "admin.job_retried",
              targetId: jobId,
              ipAddress: clientIp,
              requestId,
              outcome: "success"
            });
            return jsonEnvelope(request, { job_id: jobId, status: "queued" }, 200, requestId, corsHeaders);
          }

          if (action === "cancel_job") {
            const jobId = String(parsedBody.data?.job_id || "").trim();
            const res = await cancelQaJob(env, jobId, String(parsedBody.data?.reason || "admin_canceled"));
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }

          if (action === "enqueue_qa_job") {
            const headerIdem = (request.headers.get("Idempotency-Key") || "").trim();
            const rawOp = String(parsedBody.data?.operation_type || "").trim().toLowerCase();
            const OP_ALIAS_MAP = {
              launch_smoke: "launch_smoke_tour",
              install_verify: "smoke_qa",
              daily_qa: "daily_patrol"
            };
            const normalizedOp = OP_ALIAS_MAP[rawOp] || parsedBody.data?.operation_type;
            const res = await createV12cQaJob(
              env,
              user,
              {
                ...(parsedBody.data || {}),
                ...(normalizedOp ? { operation_type: normalizedOp } : {}),
                idempotency_key: headerIdem || parsedBody.data?.idempotency_key
              },
              { clientIp, requestId }
            );
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }

          return errorEnvelope(request, 400, "UNSUPPORTED_JOB_ACTION", `Unsupported job action '${action}'.`, requestId, corsHeaders);
        }

        if (url.pathname === "/api/admin/settings") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const stepUp = await verifyAdminStepUp(env, user, request, { consume: true, fetchFn });
          if (!stepUp.ok) {
            return mapResultToResponse(request, stepUp, requestId, corsHeaders);
          }

          const allowedKeys = [
            "dodo_mode",
            "dodo_product_basic",
            "dodo_product_standard",
            "dodo_product_premium",
            "default_google_group",
            "sales_capacity_enabled",
            "sales_recruitment_mode",
            "v122_purchase_first_enabled",
            "capacity_policy_approved",
            "managed_backlog_max",
            "terms_version_current",
            "policy_terms_version",
            "policy_privacy_version",
            "policy_refund_version",
            "v13_workspace_enabled",
            "v13_workspace_canary_pct",
            "v13_workspace_canary_allowlist",
            "v13_ai_adapter_enabled"
          ];
          const policyKeys = new Set([
            "policy_terms_version",
            "policy_privacy_version",
            "policy_refund_version",
            "terms_version_current"
          ]);
          const boolKeys = new Set([
            "sales_capacity_enabled",
            "v122_purchase_first_enabled",
            "capacity_policy_approved"
          ]);
          const stmts = [];
          const updatedKeys = [];
          for (const key of allowedKeys) {
            const rawVal = parsedBody.data?.[key];
            if (rawVal === undefined || rawVal === null) continue;
            let val = "";
            if (boolKeys.has(key)) {
              if (typeof rawVal === "boolean") {
                val = rawVal ? "true" : "false";
              } else if (typeof rawVal === "string" && (rawVal.trim().toLowerCase() === "true" || rawVal.trim().toLowerCase() === "false")) {
                val = rawVal.trim().toLowerCase();
              } else {
                return errorEnvelope(
                  request,
                  400,
                  `INVALID_${key.toUpperCase()}`,
                  `${key} must be 'true' or 'false'.`,
                  requestId,
                  corsHeaders
                );
              }
            } else if (key === "v13_workspace_enabled") {
              if (typeof rawVal === "boolean") {
                val = rawVal ? "true" : "false";
              } else if (typeof rawVal === "string") {
                const normFlag = rawVal.trim().toLowerCase();
                if (normFlag === "false" || normFlag === "0") val = "false";
                else if (normFlag === "canary") val = "canary";
                else if (normFlag === "true" || normFlag === "1") val = "true";
              }
              if (!val) {
                return errorEnvelope(
                  request,
                  400,
                  "INVALID_V13_WORKSPACE_ENABLED",
                  "v13_workspace_enabled must be 'false', 'canary', or 'true'.",
                  requestId,
                  corsHeaders
                );
              }
            } else if (key === "v13_workspace_canary_pct") {
              const strPct = String(rawVal).trim();
              const n = Number(strPct);
              if (!strPct || !Number.isInteger(n) || n < 0 || n > 100) {
                return errorEnvelope(
                  request,
                  400,
                  "INVALID_V13_WORKSPACE_CANARY_PCT",
                  "v13_workspace_canary_pct must be an integer between 0 and 100.",
                  requestId,
                  corsHeaders
                );
              }
              val = String(n);
            } else if (key === "v13_workspace_canary_allowlist") {
              const rawItems = Array.isArray(rawVal)
                ? rawVal
                : typeof rawVal === "string"
                  ? rawVal.split(",")
                  : null;
              if (!rawItems) {
                return errorEnvelope(
                  request,
                  400,
                  "INVALID_V13_WORKSPACE_CANARY_ALLOWLIST",
                  "v13_workspace_canary_allowlist must be a comma-separated string or array of emails/user IDs.",
                  requestId,
                  corsHeaders
                );
              }
              const cleaned = [];
              const seen = new Set();
              for (const item of rawItems) {
                const token = String(item ?? "").trim().toLowerCase();
                if (!token) continue;
                if (!/^[a-z0-9._@:+-]{1,160}$/.test(token)) {
                  return errorEnvelope(
                    request,
                    400,
                    "INVALID_V13_WORKSPACE_CANARY_ALLOWLIST",
                    "v13_workspace_canary_allowlist contains an invalid identifier.",
                    requestId,
                    corsHeaders
                  );
                }
                if (!seen.has(token)) {
                  seen.add(token);
                  cleaned.push(token);
                }
              }
              const joined = cleaned.join(",");
              if (joined.length > 2048) {
                return errorEnvelope(
                  request,
                  400,
                  "INVALID_V13_WORKSPACE_CANARY_ALLOWLIST",
                  "v13_workspace_canary_allowlist exceeds maximum length (2048 chars).",
                  requestId,
                  corsHeaders
                );
              }
              val = joined;
            } else if (key === "v13_ai_adapter_enabled") {
              const normAi =
                typeof rawVal === "boolean"
                  ? rawVal
                    ? "true"
                    : "false"
                  : typeof rawVal === "string"
                    ? rawVal.trim().toLowerCase()
                    : "";
              const vendorApproved = String(env?.V13_AI_VENDOR_APPROVED || "").trim().toLowerCase() === "true";
              if (normAi === "false" || normAi === "0") {
                val = "false";
              } else if ((normAi === "true" || normAi === "1") && vendorApproved) {
                val = "true";
              } else {
                return errorEnvelope(
                  request,
                  400,
                  "INVALID_V13_AI_ADAPTER_ENABLED",
                  "v13_ai_adapter_enabled must remain 'false' under Owner Decision O03 until AI vendor/privacy/budget governance is approved.",
                  requestId,
                  corsHeaders
                );
              }
            } else if (key === "managed_backlog_max") {
              const n = Number(rawVal);
              if (!Number.isInteger(n) || n < 0 || n > 10000) {
                return errorEnvelope(
                  request,
                  400,
                  "INVALID_MANAGED_BACKLOG_MAX",
                  "managed_backlog_max must be an integer between 0 and 10000.",
                  requestId,
                  corsHeaders
                );
              }
              val = String(n);
            } else {
              if (typeof rawVal !== "string" || !rawVal.trim()) continue;
              val = rawVal.trim().slice(0, 160);
            }

            if (key === "dodo_mode" && val !== "test" && val !== "live") {
              return errorEnvelope(request, 400, "INVALID_DODO_MODE", "dodo_mode must be 'test' or 'live'.", requestId, corsHeaders);
            }
            if (key === "sales_recruitment_mode" && val !== "strict_pre_enrolled" && val !== "managed_on_demand") {
              return errorEnvelope(
                request,
                400,
                "INVALID_SALES_RECRUITMENT_MODE",
                "sales_recruitment_mode must be 'strict_pre_enrolled' or 'managed_on_demand'.",
                requestId,
                corsHeaders
              );
            }
            if (policyKeys.has(key) && !POLICY_VERSION_RE.test(val)) {
              return errorEnvelope(
                request,
                400,
                "INVALID_POLICY_VERSION",
                `${key} must be an alphanumeric version identifier (3..64 chars, e.g. 'v12-2026-11-25').`,
                requestId,
                corsHeaders
              );
            }

            stmts.push(
              env.DB.prepare(
                `INSERT INTO system_settings (key, value, updated_at)
                 VALUES (?, ?, datetime('now'))
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
              ).bind(key, val)
            );
            updatedKeys.push(key);
          }
          if (stmts.length > 0) {
            await env.DB.batch(stmts);
          }
          const auditReason = typeof parsedBody.data?.reason === "string" ? parsedBody.data.reason.trim().slice(0, 240) : "";
          await writeRedactedAuditLog(env, {
            userId: user.id,
            actorType: "admin",
            eventType: "admin.settings_updated",
            targetId: "system_settings",
            ipAddress: clientIp,
            requestId,
            metadata: { updated_keys: updatedKeys, reason: auditReason || undefined },
            outcome: "success"
          });
          return jsonEnvelope(request, { updated_keys: updatedKeys }, 200, requestId, corsHeaders);
        }

        if (url.pathname === "/api/admin/dodo/diagnostics") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const diag = await getDodoWebhookDiagnostics(env, publicOrigin);
          return mapResultToResponse(request, diag, requestId, corsHeaders);
        }

        if (url.pathname === "/api/admin/dodo/reconcile") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 4096, { allowEmpty: true });
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const stepUp = await verifyAdminStepUp(env, user, request, { consume: true, fetchFn });
          if (!stepUp.ok) return mapResultToResponse(request, stepUp, requestId, corsHeaders);
          const subId = typeof parsedBody.data?.subscription_id === "string" ? parsedBody.data.subscription_id.trim() : "";
          if (subId) {
            const subRes = await reconcileDodoSubscriptionById(env, subId, {
              fetchFn,
              clientIp,
              requestId,
              source: "admin_reconcile"
            });
            return mapResultToResponse(request, subRes, requestId, corsHeaders);
          }
          const orphanRes = await reconcileOrphanOrders(env, {
            fetchFn,
            limit: Number(parsedBody.data?.limit || 50)
          });
          return mapResultToResponse(request, orphanRes, requestId, corsHeaders);
        }

        if (url.pathname === "/api/admin/dodo/sync") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 4096, { allowEmpty: true });
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const stepUp = await verifyAdminStepUp(env, user, request, { consume: true, fetchFn });
          if (!stepUp.ok) {
            return mapResultToResponse(request, stepUp, requestId, corsHeaders);
          }

          const settings = await getDodoSettings(env);
          const dodoEnv = resolveDodoEnvironment(env, settings);
          const apiKey =
            dodoEnv === "test" && env.DODO_PAYMENTS_TEST_API_KEY
              ? String(env.DODO_PAYMENTS_TEST_API_KEY).trim()
              : String(env.DODO_PAYMENTS_API_KEY || "").trim();

          if (!apiKey) {
            return errorEnvelope(
              request,
              400,
              "DODO_API_KEY_MISSING",
              "Dodo Payments API key is not configured for this environment.",
              requestId,
              corsHeaders
            );
          }

          const dodoTimeoutSignal = typeof AbortSignal?.timeout === "function" ? AbortSignal.timeout(10_000) : undefined;
          const apiBase = getDodoApiBase(dodoEnv);
          const listResp = await fetchFn(`${apiBase}/products?page_size=100`, {
            method: "GET",
            headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
            ...(dodoTimeoutSignal ? { signal: dodoTimeoutSignal } : {})
          });
          if (!listResp.ok) {
            return errorEnvelope(
              request,
              502,
              "DODO_PRODUCT_SYNC_FAILED",
              `Dodo Payments API returned HTTP ${listResp.status} in ${dodoEnv} environment.`,
              requestId,
              corsHeaders
            );
          }

          const listData = await listResp.json().catch(() => ({}));
          const items = Array.isArray(listData.items) ? listData.items : Array.isArray(listData) ? listData : [];
          const syncedIds = {
            dodo_product_basic: settings.dodo_product_basic,
            dodo_product_standard: settings.dodo_product_standard,
            dodo_product_premium: settings.dodo_product_premium
          };
          const createdProducts = [];
          const updatedProducts = [];
          const tierSpecs = [
            {
              tierKey: "basic",
              settingKey: "dodo_product_basic",
              name: "GOOtester Basic — 12 Testers / 14 Days",
              description:
                "Managed Google Play closed testing coordination for 1 Android app: target 12 consented human testers across a 14-day service window."
            },
            {
              tierKey: "standard",
              settingKey: "dodo_product_standard",
              name: "GOOtester Standard — 15 Testers / 14 Days + 2d Buffer",
              description:
                "Managed Google Play closed testing coordination for 1 Android app: target 15 consented human testers across a 14-day service window plus 2 buffer days."
            },
            {
              tierKey: "premium",
              settingKey: "dodo_product_premium",
              name: "GOOtester Premium — 25 Testers / 21 Days + 3d Buffer",
              description:
                "Managed Google Play closed testing coordination for 1 Android app: target 25 consented human testers across a 21-day extended service window plus 3 buffer days."
            }
          ];

          for (const spec of tierSpecs) {
            const plan = PRICING_PLANS_V12[spec.tierKey];
            const found = items.find((p) => {
              const prodName = String(p?.name || "").toLowerCase();
              if (!prodName.includes("gootester") || !prodName.includes(spec.tierKey)) {
                return false;
              }
              const rawPrice = p?.price?.price ?? p?.price_detail?.price ?? null;
              const rawCurrency = String(p?.price?.currency ?? p?.price_detail?.currency ?? "USD")
                .trim()
                .toUpperCase();
              return (
                Boolean(p?.product_id) &&
                rawCurrency === "USD" &&
                rawPrice !== null &&
                Number(rawPrice) === plan.amount_cents
              );
            });

            if (found?.product_id) {
              const existingId = String(found.product_id).trim();
              syncedIds[spec.settingKey] = existingId;
              const isAlreadyTaxInclusive =
                found?.price?.tax_inclusive === true || found?.price_detail?.tax_inclusive === true;
              if (!isAlreadyTaxInclusive) {
                try {
                  const patchSignal = typeof AbortSignal?.timeout === "function" ? AbortSignal.timeout(10_000) : undefined;
                  const patchResp = await fetchFn(`${apiBase}/products/${encodeURIComponent(existingId)}`, {
                    method: "PATCH",
                    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
                    ...(patchSignal ? { signal: patchSignal } : {}),
                    body: JSON.stringify({
                      price: {
                        type: "one_time_price",
                        currency: "USD",
                        price: plan.amount_cents,
                        discount: 0,
                        purchasing_power_parity: false,
                        tax_inclusive: true
                      }
                    })
                  });
                  if (patchResp.ok) {
                    updatedProducts.push({ tier: spec.tierKey, product_id: existingId, tax_inclusive: true });
                  }
                } catch (_) {
                  // Non-fatal best-effort upgrade
                }
              }
              continue;
            }

            const createSignal = typeof AbortSignal?.timeout === "function" ? AbortSignal.timeout(10_000) : undefined;
            const createResp = await fetchFn(`${apiBase}/products`, {
              method: "POST",
              headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
              ...(createSignal ? { signal: createSignal } : {}),
              body: JSON.stringify({
                name: spec.name,
                description: spec.description,
                tax_category: "saas",
                price: {
                  type: "one_time_price",
                  currency: "USD",
                  price: plan.amount_cents,
                  discount: 0,
                  purchasing_power_parity: false,
                  tax_inclusive: true
                }
              })
            });
            if (!createResp.ok) {
              return errorEnvelope(
                request,
                502,
                "DODO_PRODUCT_CREATE_FAILED",
                `Dodo Payments failed creating '${spec.tierKey}' product ($${plan.price_usd}) with HTTP ${createResp.status} in ${dodoEnv} environment.`,
                requestId,
                corsHeaders
              );
            }
            const createdJson = await createResp.json().catch(() => ({}));
            const newProdId = typeof createdJson?.product_id === "string" ? createdJson.product_id.trim() : "";
            if (!newProdId) {
              return errorEnvelope(
                request,
                502,
                "DODO_PRODUCT_CREATE_INVALID_RESPONSE",
                `Dodo Payments did not return a product_id when creating '${spec.tierKey}' product.`,
                requestId,
                corsHeaders
              );
            }
            syncedIds[spec.settingKey] = newProdId;
            createdProducts.push({
              tier: spec.tierKey,
              product_id: newProdId,
              name: spec.name,
              amount_cents: plan.amount_cents,
              currency: "USD"
            });
          }

          const stmts = Object.entries(syncedIds)
            .filter(([, val]) => Boolean(val))
            .map(([key, val]) =>
              env.DB.prepare(
                `INSERT INTO system_settings (key, value, updated_at)
                 VALUES (?, ?, datetime('now'))
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
              ).bind(key, val)
            );
          if (stmts.length > 0) await env.DB.batch(stmts);

          await writeRedactedAuditLog(env, {
            userId: user.id,
            actorType: "admin",
            eventType: "admin.dodo_products_synced",
            targetId: "dodopayments",
            ipAddress: clientIp,
            requestId,
            metadata: {
              environment: dodoEnv,
              products_found: items.length,
              created_count: createdProducts.length,
              updated_count: updatedProducts.length,
              created_tiers: createdProducts.map((c) => c.tier),
              updated_tiers: updatedProducts.map((u) => u.tier)
            },
            outcome: "success"
          });

          return jsonEnvelope(
            request,
            {
              environment: dodoEnv,
              products_found: items.length,
              created_products: createdProducts,
              updated_products: updatedProducts,
              synced_products: syncedIds
            },
            200,
            requestId,
            corsHeaders
          );
        }

        // Admin 100% Promo Code Management (/api/admin/promos & /api/admin/promos/:id/action)
        if (url.pathname === "/api/admin/promos") {
          if (method === "GET") {
            const res = await listAdminPromos(env);
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          if (method === "POST") {
            const parsedBody = await readValidatedJson(request, 8192, { allowEmpty: true });
            if (!parsedBody.ok) {
              return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            }
            const stepUp = await verifyAdminStepUp(env, user, request, { consume: true, fetchFn });
            if (!stepUp.ok) {
              return mapResultToResponse(request, stepUp, requestId, corsHeaders);
            }
            const res = await createAdminPromo(env, user, parsedBody.data || {}, { clientIp, requestId });
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
        }

        const adminPromoActionMatch = /^\/api\/admin\/promos\/([A-Za-z0-9_-]{3,80})\/action$/.exec(url.pathname);
        if (adminPromoActionMatch) {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const stepUp = await verifyAdminStepUp(env, user, request, { consume: true, fetchFn });
          if (!stepUp.ok) {
            return mapResultToResponse(request, stepUp, requestId, corsHeaders);
          }
          const res = await handleAdminPromoAction(env, user, decodeURIComponent(adminPromoActionMatch[1]), parsedBody.data, {
            clientIp,
            requestId
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        // V12-B Admin Operations Endpoints
        if (url.pathname === "/api/admin/pipeline") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const res = await getAdminPipelineV12B(env, {
            stage: url.searchParams.get("stage") || "",
            q: url.searchParams.get("q") || "",
            limit: url.searchParams.get("limit") || 25,
            offset: url.searchParams.get("offset") || 0
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/admin/orders") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const res = await getAdminOrdersV12B(env, {
            status: url.searchParams.get("status") || "",
            flow: url.searchParams.get("flow") || "",
            binding_state: url.searchParams.get("binding_state") || "",
            hold_state: url.searchParams.get("hold_state") || "",
            q: url.searchParams.get("q") || "",
            limit: url.searchParams.get("limit") || 25,
            offset: url.searchParams.get("offset") || 0
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        const adminCorrectPkgMatch = /^\/api\/admin\/campaigns\/([^/]+)\/correct-package$/.exec(url.pathname);
        if (adminCorrectPkgMatch) {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const campaignId = decodeURIComponent(adminCorrectPkgMatch[1]);
          const res = await adminCorrectCampaignPackage(env, user, request, campaignId, parsedBody.data, {
            fetchFn,
            clientIp,
            requestId
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        const adminApproveDiscrepancyMatch = /^\/api\/admin\/orders\/([^/]+)\/approve-discrepancy$/.exec(url.pathname);
        if (adminApproveDiscrepancyMatch) {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const orderId = decodeURIComponent(adminApproveDiscrepancyMatch[1]);
          const res = await adminApproveSettledDiscrepancy(env, user, request, orderId, parsedBody.data, {
            fetchFn,
            clientIp,
            requestId
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/admin/orders/reconcile") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const res = await adminReconcileOrderV122(env, user, request, parsedBody.data, {
            fetchFn,
            clientIp,
            requestId
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/admin/refunds/decision") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const res = await adminDecideRefundRequestV122(env, user, request, parsedBody.data, {
            fetchFn,
            clientIp,
            requestId
          });
          if (res?.ok && res?.refund_request?.order_id) {
            runInBackground(
              ctx,
              (async () => {
                const ord = await env.DB.prepare(
                  `SELECT o.id, u.email, u.name FROM payment_orders o INNER JOIN users u ON u.id = o.user_id WHERE o.id = ? LIMIT 1`
                )
                  .bind(String(res.refund_request.order_id))
                  .first()
                  .catch(() => null);
                if (!ord?.email) return;
                const statusLabel = String(res.refund_request.status || "updated").replace(/_/g, " ");
                await sendTransactionalEmail(env, {
                  to: ord.email,
                  subject: `Update on your GOOtester refund request (${ord.id})`,
                  eyebrow: "REFUND UPDATE",
                  heading: `Refund request status: ${statusLabel}`,
                  greetingName: ord.name || "",
                  bodyLines: [
                    `Your refund request for order ${ord.id} has been updated to: ${statusLabel}.`,
                    String(parsedBody.data?.resolution_note || "View full order billing details in your GOOtester console.")
                  ],
                  ctaLabel: "View Billing & Purchases",
                  ctaUrl: `${dashboardOrigin}/app/purchases`,
                  eventType: "refund_decision",
                  requestId,
                  auditLogger: writeRedactedAuditLog
                });
              })()
            );
          }
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        const adminCampMatch = /^\/api\/admin\/campaigns\/([^/]+)$/.exec(url.pathname);
        if (adminCampMatch && adminCampMatch[1] !== "action") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const defaultGroup = await getDefaultGoogleGroup(env);
          const res = await getCampaignDetailInternal(env, decodeURIComponent(adminCampMatch[1]), {
            requestingUser: user,
            requireOwnership: false,
            defaultGoogleGroup: defaultGroup
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/admin/setup-queue") {
          if (method !== "GET" && method !== "POST") return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
          let bodyData = null;
          if (method === "POST") {
            const parsedBody = await readValidatedJson(request, 8192);
            if (!parsedBody.ok) return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            bodyData = parsedBody.data;
          }
          const res = await handleAdminSetupQueue(env, user, request, method, bodyData, { fetchFn, clientIp, requestId });
          if (method === "POST" && res?.ok && bodyData?.campaign_id) {
            const act = String(bodyData.action || "").trim().toLowerCase();
            if (act === "accept" || act === "request_changes") {
              runInBackground(
                ctx,
                (async () => {
                  const campOwner = await env.DB.prepare(
                    `SELECT c.app_name, c.app_package, u.email, u.name
                     FROM campaigns c INNER JOIN users u ON u.id = c.user_id
                     WHERE c.id = ? LIMIT 1`
                  )
                    .bind(String(bodyData.campaign_id).trim())
                    .first()
                    .catch(() => null);
                  if (!campOwner?.email) return;
                  const isAccepted = act === "accept";
                  await sendTransactionalEmail(env, {
                    to: campOwner.email,
                    subject: isAccepted
                      ? `Setup approved for ${campOwner.app_name || campOwner.app_package} — onboarding started`
                      : `Action needed on closed testing setup for ${campOwner.app_name || campOwner.app_package}`,
                    eyebrow: isAccepted ? "SETUP APPROVED" : "ACTION REQUIRED",
                    heading: isAccepted
                      ? "Your Play Console closed testing setup is approved"
                      : "Updates needed on your Play Console setup",
                    greetingName: campOwner.name || "",
                    bodyLines: isAccepted
                      ? [
                          `Our operations team verified your closed testing setup for ${campOwner.app_package}.`,
                          "Your campaign is now active and moving into human tester onboarding."
                        ]
                      : [
                          `Our operations team reviewed your setup for ${campOwner.app_package} and requested an update before onboarding can begin.`,
                          String(bodyData.reason || "Check the Setup page in your GOOtester console for details.")
                        ],
                    ctaLabel: isAccepted ? "View Campaign Progress" : "Update Setup",
                    ctaUrl: `${dashboardOrigin}/app/campaigns/${encodeURIComponent(String(bodyData.campaign_id).trim())}${isAccepted ? "" : "/setup"}`,
                    eventType: isAccepted ? "setup_accepted" : "setup_changes_requested",
                    requestId,
                    auditLogger: writeRedactedAuditLog
                  });
                })()
              );
            }
          }
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        // Unified V12-A Rev 2 + V12-B Admin Human Tester Roster (/api/admin/testers)
        if (url.pathname === "/api/admin/testers") {
          if (method === "GET") {
            const [listRes, avail, v12bRes] = await Promise.all([
              listConsentedTesters(env, {
                limit: url.searchParams.get("limit") || 200,
                offset: url.searchParams.get("offset") || url.searchParams.get("cursor") || undefined
              }),
              getPlanAvailability(env),
              handleAdminTesters(env, user, request, "GET", null, { fetchFn, clientIp, requestId }).catch(() => ({
                ok: true,
                items: [],
                capacity_summary: { total_registered: 0, consented_available: 0, at_capacity: 0, withdrawn_consent: 0 }
              }))
            ]);
            const v12bByRef = new Map((v12bRes?.items || []).map((i) => [i.participant_ref, i]));
            const rev2Items = (listRes.testers || []).map((t) => {
              const v12bMeta = v12bByRef.get(t.id) || null;
              let parsedRegions = Array.isArray(t.regions) ? t.regions : [];
              if (parsedRegions.length === 0 && typeof t.regions_json === "string") {
                try {
                  const arr = JSON.parse(t.regions_json);
                  if (Array.isArray(arr)) parsedRegions = arr;
                } catch {
                  // ignore malformed regions_json
                }
              }
              return {
                id: t.id,
                participant_ref: t.id,
                display_alias: t.pseudonym_alias || t.id,
                consent_status: t.consent_state === "consented" ? "consented" : t.consent_state === "revoked" ? "withdrawn" : "pending",
                consent_recorded_at: t.consented_at || null,
                availability_status: t.status === "active" ? "available" : t.status === "paused" ? "paused" : "inactive",
                active_assignments_count: Number(t.active_assignments ?? t.active_assignments_count ?? 0),
                max_concurrent_assignments: Number(t.capacity_limit || 3),
                android_version_observed: v12bMeta?.android_version_observed || t.android_version || null,
                device_class_label:
                  v12bMeta?.device_class_label ||
                  (t.device_class === "android_phone"
                    ? "Android phone"
                    : t.device_class === "android_tablet"
                      ? "Android tablet"
                      : t.device_class || "Android phone"),
                regions: parsedRegions,
                created_at: t.created_at
              };
            });
            const seenRefs = new Set(rev2Items.map((i) => i.participant_ref));
            const mergedItems = [
              ...rev2Items,
              ...((v12bRes?.items || []).filter((i) => !seenRefs.has(i.participant_ref)))
            ];
            const consentedCount = mergedItems.filter((i) => i.consent_status === "consented").length;
            const availableCount = Number(avail?.roster_summary?.available_humans ?? 0);
            const withdrawnCount = mergedItems.filter(
              (i) => i.consent_status === "withdrawn" || i.availability_status === "paused" || i.availability_status === "inactive"
            ).length;
            const capacitySummary = {
              total: mergedItems.length,
              total_registered: mergedItems.length,
              consented: consentedCount,
              available: availableCount,
              consented_available: availableCount,
              at_capacity: mergedItems.filter((i) => i.active_assignments_count >= i.max_concurrent_assignments).length,
              withdrawn: withdrawnCount,
              withdrawn_consent: mergedItems.filter((i) => i.consent_status === "withdrawn").length
            };
            return jsonEnvelope(
              request,
              {
                ...listRes,
                availability: avail,
                items: mergedItems,
                capacity_summary: capacitySummary,
                as_of: avail?.as_of || new Date().toISOString()
              },
              200,
              requestId,
              corsHeaders,
              { next_cursor: listRes.pagination?.next_cursor ?? null }
            );
          }
          if (method === "POST") {
            const parsedBody = await readValidatedJson(request, 16384);
            if (!parsedBody.ok) {
              return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            }
            const action = String(parsedBody.data?.action || "").trim().toLowerCase();
            if (
              action === "upsert_profile" ||
              action === "assign_to_campaign" ||
              action === "record_enrollment_status" ||
              action === "register" ||
              action === "assign" ||
              action === "withdraw_consent"
            ) {
              const res = await handleAdminTesters(env, user, request, "POST", parsedBody.data, { fetchFn, clientIp, requestId });
              return mapResultToResponse(request, res, requestId, corsHeaders);
            }
            if (action === "update") {
              const testerId = String(parsedBody.data?.tester_id || parsedBody.data?.id || "").trim();
              const res = await updateTesterStatus(env, user, testerId, parsedBody.data, { clientIp, requestId });
              return mapResultToResponse(request, res, requestId, corsHeaders);
            }
            const res = await registerConsentedTester(env, user, parsedBody.data, { clientIp, requestId });
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
        }

        if (url.pathname === "/api/admin/activity") {
          if (method !== "GET" && method !== "POST") return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
          let bodyData = null;
          if (method === "POST") {
            const parsedBody = await readValidatedJson(request, 16384);
            if (!parsedBody.ok) return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            bodyData = parsedBody.data;
          }
          const res = await handleAdminActivity(env, user, request, method, bodyData, {
            campaignId: url.searchParams.get("campaign_id") || "",
            limit: url.searchParams.get("limit") || 30,
            offset: url.searchParams.get("offset") || 0,
            fetchFn,
            clientIp,
            requestId
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/admin/alerts") {
          if (method !== "GET" && method !== "POST") return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
          let bodyData = null;
          if (method === "POST") {
            const parsedBody = await readValidatedJson(request, 8192);
            if (!parsedBody.ok) return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            bodyData = parsedBody.data;
          }
          const res = await handleAdminAlerts(env, user, request, method, bodyData, {
            stateFilter: url.searchParams.get("state") || "",
            fetchFn,
            clientIp,
            requestId
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/admin/retest-refund") {
          if (method !== "GET" && method !== "POST") return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
          let bodyData = null;
          if (method === "POST") {
            const parsedBody = await readValidatedJson(request, 8192);
            if (!parsedBody.ok) return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            bodyData = parsedBody.data;
          }
          const res = await handleAdminRetestRefund(env, user, request, method, bodyData, { fetchFn, clientIp, requestId });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/admin/costs") {
          if (method !== "GET" && method !== "POST") return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
          let bodyData = null;
          if (method === "POST") {
            const parsedBody = await readValidatedJson(request, 8192);
            if (!parsedBody.ok) return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            bodyData = parsedBody.data;
          }
          const res = await handleAdminCosts(env, user, request, method, bodyData, { fetchFn, clientIp, requestId });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/admin/analytics") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const res = await getAdminAnalyticsV12B(env, { days: url.searchParams.get("days") || 30 });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        // V12-A Rev 2 Admin Tester Assignments & Service Windows (/api/admin/assignments)
        if (url.pathname === "/api/admin/assignments") {
          if (method === "GET") {
            const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit")) || 25));
            const offset = Math.max(0, Number(url.searchParams.get("offset") || url.searchParams.get("cursor")) || 0);
            const campId = (url.searchParams.get("campaign_id") || "").trim();
            const res = campId
              ? await env.DB.prepare(
                  `SELECT id, campaign_id, service_window_id, attempt_no, tester_id, pseudonym_alias,
                          matched_region, state, replaced_assignment_id, assigned_by, assigned_at, ended_at, updated_at
                   FROM tester_assignments WHERE campaign_id = ? ORDER BY assigned_at DESC LIMIT ? OFFSET ?`
                ).bind(campId, limit, offset).all()
              : await env.DB.prepare(
                  `SELECT id, campaign_id, service_window_id, attempt_no, tester_id, pseudonym_alias,
                          matched_region, state, replaced_assignment_id, assigned_by, assigned_at, ended_at, updated_at
                   FROM tester_assignments ORDER BY assigned_at DESC LIMIT ? OFFSET ?`
                ).bind(limit, offset).all();
            return jsonEnvelope(
              request,
              { assignments: res.results || [], pagination: { limit, offset } },
              200,
              requestId,
              corsHeaders
            );
          }
          if (method === "POST") {
            const parsedBody = await readValidatedJson(request, 16384);
            if (!parsedBody.ok) {
              return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            }
            const d = parsedBody.data || {};
            const action = String(d.action || "assign").trim().toLowerCase();
            if (action === "withdraw") {
              const res = await withdrawTesterAssignment(env, user, String(d.assignment_id || "").trim(), d, {
                clientIp,
                requestId
              });
              return mapResultToResponse(request, res, requestId, corsHeaders);
            }
            if (action === "review_setup") {
              const res = await reviewCampaignSetup(env, user, String(d.campaign_id || "").trim(), d, {
                clientIp,
                requestId
              });
              return mapResultToResponse(request, res, requestId, corsHeaders);
            }
            if (action === "start_service_window") {
              const res = await startServiceWindow(env, user, String(d.campaign_id || "").trim(), d, {
                clientIp,
                requestId
              });
              return mapResultToResponse(request, res, requestId, corsHeaders);
            }
            if (action === "extend_service_window") {
              const res = await extendServiceWindow(env, user, String(d.service_window_id || "").trim(), d, {
                clientIp,
                requestId
              });
              return mapResultToResponse(request, res, requestId, corsHeaders);
            }
            if (action === "evaluate_window_expiry") {
              const res = await evaluateServiceWindowExpiry(env, String(d.campaign_id || "").trim(), {
                actorId: user.id,
                requestId,
                nowMs: Number.isFinite(d.nowMs) ? d.nowMs : undefined
              });
              return mapResultToResponse(request, res, requestId, corsHeaders);
            }
            const res = await assignConsentedTesters(env, user, String(d.campaign_id || "").trim(), d, {
              clientIp,
              requestId
            });
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
        }

        // V12-A Rev 2 Admin Tester Observations (/api/admin/observations)
        if (url.pathname === "/api/admin/observations") {
          if (method === "GET") {
            const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit")) || 25));
            const offset = Math.max(0, Number(url.searchParams.get("offset") || url.searchParams.get("cursor")) || 0);
            const campId = (url.searchParams.get("campaign_id") || "").trim();
            const res = campId
              ? await env.DB.prepare(
                  `SELECT id, campaign_id, assignment_id, tester_id, release_id, event_type,
                          observed_at, received_at, source, verification_state, provenance,
                          evidence_ref, evidence_digest, notes, supersedes_event_id, created_at
                   FROM tester_optin_events WHERE campaign_id = ? ORDER BY observed_at DESC, id DESC LIMIT ? OFFSET ?`
                ).bind(campId, limit, offset).all()
              : await env.DB.prepare(
                  `SELECT id, campaign_id, assignment_id, tester_id, release_id, event_type,
                          observed_at, received_at, source, verification_state, provenance,
                          evidence_ref, evidence_digest, notes, supersedes_event_id, created_at
                   FROM tester_optin_events ORDER BY observed_at DESC, id DESC LIMIT ? OFFSET ?`
                ).bind(limit, offset).all();
            return jsonEnvelope(
              request,
              { observations: res.results || [], pagination: { limit, offset } },
              200,
              requestId,
              corsHeaders
            );
          }
          if (method === "POST") {
            const parsedBody = await readValidatedJson(request, 16384);
            if (!parsedBody.ok) {
              return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            }
            const headerIdem = (request.headers.get("Idempotency-Key") || "").trim();
            const res = await recordTesterObservation(
              env,
              user,
              {
                ...parsedBody.data,
                idempotency_key: headerIdem || parsedBody.data?.idempotency_key
              },
              { clientIp, requestId }
            );
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
        }

        // V12-A Rev 2 Admin Refund & Retest Review (/api/admin/refunds)
        if (url.pathname === "/api/admin/refunds") {
          if (method === "GET") {
            const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit")) || 25));
            const offset = Math.max(0, Number(url.searchParams.get("offset") || url.searchParams.get("cursor")) || 0);
            const res = await env.DB.prepare(
              `SELECT id, support_case_id, order_id, campaign_id, user_id, case_type, status, terms_version,
                      requested_amount_minor, approved_amount_minor, currency, reason, provider_refund_id,
                      reviewed_by, review_decision_note, reviewed_at, linked_service_window_id,
                      evidence_preserved, created_at, updated_at
               FROM refund_retest_cases ORDER BY created_at DESC LIMIT ? OFFSET ?`
            )
              .bind(limit, offset)
              .all();
            return jsonEnvelope(
              request,
              { cases: res.results || [], pagination: { limit, offset } },
              200,
              requestId,
              corsHeaders
            );
          }
          if (method === "POST") {
            const parsedBody = await readValidatedJson(request, 16384);
            if (!parsedBody.ok) {
              return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            }
            const d = parsedBody.data || {};
            const caseId = String(d.case_id || "").trim();
            if (!caseId) {
              return errorEnvelope(request, 400, "CASE_ID_REQUIRED", "case_id is required.", requestId, corsHeaders);
            }
            const existingCase = await env.DB.prepare("SELECT case_type FROM refund_retest_cases WHERE id = ? LIMIT 1")
              .bind(caseId)
              .first();
            const action = String(d.action || "").trim().toLowerCase();
            const idemKey = String(request.headers.get("Idempotency-Key") || d.idempotency_key || "").trim().slice(0, 128);
            const idemDigest = idemKey
              ? await sha256Hex(
                  JSON.stringify({
                    case_id: caseId,
                    action,
                    approved_amount_minor: d.approved_amount_minor ?? null,
                    provider_refund_id: d.provider_refund_id ?? null
                  })
                )
              : null;

            const needsStepUp =
              existingCase?.case_type === "refund" &&
              ["approve", "execute", "confirm_refunded", "confirm_partial"].includes(action);
            let stepUpVerified = false;

            if (idemKey) {
              const prevReceipt = await env.DB.prepare(
                `SELECT request_digest, status_code, response_json FROM idempotency_receipts
                 WHERE actor_scope = 'admin_refund' AND operation = ? AND key = ? LIMIT 1`
              )
                .bind(action || "review", idemKey)
                .first()
                .catch(() => null);
              if (prevReceipt) {
                if (prevReceipt.request_digest !== idemDigest) {
                  return errorEnvelope(
                    request,
                    409,
                    "IDEMPOTENCY_CONFLICT",
                    "Idempotency-Key was already used with a different refund payload.",
                    requestId,
                    corsHeaders
                  );
                }
                if (prevReceipt.response_json) {
                  try {
                    const cached = JSON.parse(prevReceipt.response_json);
                    return mapResultToResponse(
                      request,
                      { ...cached, idempotent_replay: true },
                      requestId,
                      corsHeaders
                    );
                  } catch (_) {}
                }
                const currentCase = await env.DB.prepare("SELECT * FROM refund_retest_cases WHERE id = ? LIMIT 1")
                  .bind(caseId)
                  .first();
                return jsonEnvelope(
                  request,
                  { idempotent_replay: true, case: currentCase, evidence_preserved: true },
                  200,
                  requestId,
                  corsHeaders
                );
              }
            }

            if (needsStepUp) {
              const stepUp = await verifyAdminStepUp(env, user, request, { consume: !idemKey, fetchFn });
              if (!stepUp.ok) {
                return mapResultToResponse(request, stepUp, requestId, corsHeaders);
              }
              stepUpVerified = true;
            }

            if (idemKey) {
              const receiptId = randomOpaqueToken("idr_", 10);
              const claimReceipt = await env.DB.prepare(
                `INSERT INTO idempotency_receipts (id, actor_scope, operation, key, request_digest, status_code, response_json, expires_at)
                 VALUES (?, 'admin_refund', ?, ?, ?, 202, NULL, datetime('now', '+24 hours'))
                 ON CONFLICT(actor_scope, operation, key) DO NOTHING`
              )
                .bind(receiptId, action || "review", idemKey, idemDigest)
                .run();
              if (Number(claimReceipt?.meta?.changes ?? claimReceipt?.changes ?? 0) !== 1) {
                const winnerReceipt = await env.DB.prepare(
                  `SELECT request_digest, response_json FROM idempotency_receipts
                   WHERE actor_scope = 'admin_refund' AND operation = ? AND key = ? AND julianday(expires_at) > julianday('now') LIMIT 1`
                )
                  .bind(action || "review", idemKey)
                  .first();
                if (winnerReceipt && winnerReceipt.request_digest !== idemDigest) {
                  return errorEnvelope(
                    request,
                    409,
                    "IDEMPOTENCY_CONFLICT",
                    "Idempotency-Key was already used with a different refund payload.",
                    requestId,
                    corsHeaders
                  );
                }
                if (winnerReceipt?.response_json) {
                  try {
                    const cached = JSON.parse(winnerReceipt.response_json);
                    return mapResultToResponse(
                      request,
                      { ...cached, idempotent_replay: true },
                      requestId,
                      corsHeaders
                    );
                  } catch (_) {}
                }
                const currentCase = await env.DB.prepare("SELECT * FROM refund_retest_cases WHERE id = ? LIMIT 1")
                  .bind(caseId)
                  .first();
                return jsonEnvelope(
                  request,
                  { idempotent_replay: true, case: currentCase, evidence_preserved: true },
                  200,
                  requestId,
                  corsHeaders
                );
              }
              if (needsStepUp) {
                // Consume the validated step-up token on the single winning concurrent request and fail closed on replay
                const consumedStepUp = await verifyAdminStepUp(env, user, request, { consume: true, fetchFn });
                if (!consumedStepUp.ok) {
                  await env.DB.prepare(
                    "DELETE FROM idempotency_receipts WHERE actor_scope = 'admin_refund' AND operation = ? AND key = ?"
                  )
                    .bind(action || "review", idemKey)
                    .run()
                    .catch(() => {});
                  return mapResultToResponse(request, consumedStepUp, requestId, corsHeaders);
                }
              }
            }

            if (
              existingCase?.case_type === "refund" &&
              action === "execute" &&
              String(env?.REFUND_EXECUTION_ENABLED || "").trim().toLowerCase() === "false"
            ) {
              if (idemKey) {
                await env.DB.prepare(
                  "DELETE FROM idempotency_receipts WHERE actor_scope = 'admin_refund' AND operation = ? AND key = ?"
                )
                  .bind(action || "review", idemKey)
                  .run()
                  .catch(() => {});
              }
              return errorEnvelope(
                request,
                503,
                "REFUND_EXECUTION_GATED",
                "Outbound provider refund execution is gated awaiting owner policy approval (O02/O03).",
                requestId,
                corsHeaders
              );
            }
            const res = await reviewRetestOrRefund(
              env,
              { ...user, step_up_verified: stepUpVerified },
              caseId,
              d,
              { clientIp, requestId, requireStepUp: existingCase?.case_type === "refund" }
            );
            if (idemKey) {
              if (res.ok) {
                await env.DB.prepare(
                  `UPDATE idempotency_receipts SET status_code = ?, response_json = ?
                   WHERE actor_scope = 'admin_refund' AND operation = ? AND key = ?`
                )
                  .bind(res.status || 200, JSON.stringify(res), action || "review", idemKey)
                  .run()
                  .catch(() => {});
              } else {
                await env.DB.prepare(
                  "DELETE FROM idempotency_receipts WHERE actor_scope = 'admin_refund' AND operation = ? AND key = ?"
                )
                  .bind(action || "review", idemKey)
                  .run()
                  .catch(() => {});
              }
            }
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
        }

        // V12-A Rev 2 Admin Evidence Review (/api/admin/evidence)
        if (url.pathname === "/api/admin/evidence") {
          if (method === "GET") {
            const res = await listEvidenceForAdmin(env, {
              campaign_id: url.searchParams.get("campaign_id") || "",
              limit: url.searchParams.get("limit") || undefined,
              offset: url.searchParams.get("offset") || url.searchParams.get("cursor") || undefined
            });
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          if (method === "POST") {
            const parsedBody = await readValidatedJson(request, 8192);
            if (!parsedBody.ok) {
              return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            }
            const res = await reviewEvidenceRecord(env, user, parsedBody.data, { clientIp, requestId });
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
        }

        // Unified V12-A Rev 2 + V12-B Admin Support Management (/api/admin/support)
        if (url.pathname === "/api/admin/support") {
          if (method === "GET") {
            const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit")) || 25));
            const offset = Math.max(0, Number(url.searchParams.get("offset") || url.searchParams.get("cursor")) || 0);
            const [res, v12bSup] = await Promise.all([
              env.DB.prepare(
                `SELECT id, user_id, campaign_id, order_id, category, subject, status, priority,
                        assigned_operator_id, resolution_summary, created_at, updated_at, resolved_at
                 FROM support_cases ORDER BY created_at DESC LIMIT ? OFFSET ?`
              )
                .bind(limit, offset)
                .all(),
              handleAdminSupport(env, user, "GET", null, {
                stateFilter: url.searchParams.get("state") || "",
                clientIp,
                requestId
              }).catch(() => ({ ok: true, items: [], as_of: new Date().toISOString() }))
            ]);
            return jsonEnvelope(
              request,
              {
                support_cases: res.results || [],
                items: v12bSup?.items || [],
                as_of: v12bSup?.as_of || new Date().toISOString(),
                pagination: { limit, offset }
              },
              200,
              requestId,
              corsHeaders
            );
          }
          if (method === "POST") {
            const parsedBody = await readValidatedJson(request, 16384);
            if (!parsedBody.ok) {
              return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            }
            const d = parsedBody.data || {};
            const supportSecretCheck = scanForSecretMaterial(d);
            if (supportSecretCheck.hasSecret) {
              logStructured("warn", "v13.support_secret_rejected", {
                request_id: requestId,
                category: supportSecretCheck.category
              });
              return errorEnvelope(
                request,
                422,
                "SECRET_MATERIAL_REJECTED",
                "Private keys, service-account JSON, API keys, card numbers, and passwords cannot be included in support messages.",
                requestId,
                corsHeaders
              );
            }
            const action = String(d.action || "").trim().toLowerCase();
            if (d.ticket_id || action === "reply_customer" || action === "internal_note" || action === "set_state") {
              const res = await handleAdminSupport(env, user, "POST", d, {
                stateFilter: url.searchParams.get("state") || "",
                clientIp,
                requestId
              });
              if (res?.ok && action === "reply_customer" && d.ticket_id) {
                runInBackground(
                  ctx,
                  (async () => {
                    const tRow = await env.DB.prepare(
                      `SELECT t.subject, u.email, u.name
                       FROM v12b_support_tickets t INNER JOIN users u ON u.id = t.user_id
                       WHERE t.id = ? LIMIT 1`
                    )
                      .bind(String(d.ticket_id).trim())
                      .first()
                      .catch(() => null);
                    if (!tRow?.email) return;
                    await sendTransactionalEmail(env, {
                      to: tRow.email,
                      subject: `New reply from GOOtester Support: ${tRow.subject || "Your ticket"}`,
                      eyebrow: "SUPPORT REPLY",
                      heading: "Our team replied to your support ticket",
                      greetingName: tRow.name || "",
                      bodyLines: [
                        `Ticket: ${tRow.subject || d.ticket_id}`,
                        String(d.message || d.body || "Sign in to your GOOtester console to view the full reply.").slice(0, 600)
                      ],
                      ctaLabel: "Open Support Ticket",
                      ctaUrl: `${dashboardOrigin}/app/support`,
                      eventType: "support_reply",
                      requestId,
                      auditLogger: writeRedactedAuditLog
                    });
                  })()
                );
              }
              return mapResultToResponse(request, res, requestId, corsHeaders);
            }
            const res = await replySupportCase(env, user, String(d.case_id || "").trim(), d, {
              clientIp,
              requestId
            });
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
        }

        // V12-C Hardware QA Engine Admin Monitoring & Controls (/api/admin/hardware-v12c/*)
        if (url.pathname === "/api/admin/hardware-v12c/overview") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const res = await getAdminV12cHardwareOverview(env, {
            limit: url.searchParams.get("limit") || undefined
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/admin/hardware-v12c/identities") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 32768);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const stepUp = await verifyAdminStepUp(env, user, request, { consume: true, fetchFn });
          if (!stepUp.ok) return mapResultToResponse(request, stepUp, requestId, corsHeaders);
          const res = await upsertApprovedIdentities(env, user, parsedBody.data, { clientIp, requestId });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/admin/hardware-v12c/config") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const stepUp = await verifyAdminStepUp(env, user, request, { consume: true, fetchFn });
          if (!stepUp.ok) return mapResultToResponse(request, stepUp, requestId, corsHeaders);
          const res = await updateV12cConfig(env, user, parsedBody.data, { clientIp, requestId });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/admin/hardware-v12c/engine-toggle") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const stepUp = await verifyAdminStepUp(env, user, request, { consume: true, fetchFn });
          if (!stepUp.ok) return mapResultToResponse(request, stepUp, requestId, corsHeaders);
          const res = await toggleV12cEngine(env, user, parsedBody.data, { clientIp, requestId });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        if (url.pathname === "/api/admin/hardware-v12c/jobs") {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 32768);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const stepUp = await verifyAdminStepUp(env, user, request, { consume: true, fetchFn });
          if (!stepUp.ok) return mapResultToResponse(request, stepUp, requestId, corsHeaders);
          const headerIdem = (request.headers.get("Idempotency-Key") || "").trim();
          const res = await createV12cQaJob(
            env,
            user,
            { ...parsedBody.data, idempotency_key: headerIdem || parsedBody.data?.idempotency_key },
            { clientIp, requestId }
          );
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        const v12cJobActionMatch = url.pathname.match(
          /^\/api\/admin\/hardware-v12c\/jobs\/([A-Za-z0-9_-]{3,80})\/action$/
        );
        if (v12cJobActionMatch) {
          if (method !== "POST") return methodNotAllowed(request, ["POST"], requestId, corsHeaders);
          const parsedBody = await readValidatedJson(request, 8192);
          if (!parsedBody.ok) {
            return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
          }
          const stepUp = await verifyAdminStepUp(env, user, request, { consume: true, fetchFn });
          if (!stepUp.ok) return mapResultToResponse(request, stepUp, requestId, corsHeaders);
          const res = await handleAdminV12cJobAction(env, user, v12cJobActionMatch[1], parsedBody.data, {
            clientIp,
            requestId
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        // V12-D High-Throughput Hardware Engine Admin Endpoints (/api/admin/hardware-v12d/*)
        if (url.pathname === "/api/admin/hardware-v12d/account-pool") {
          if (method === "GET") {
            const campaignId = url.searchParams.get("campaign_id") || null;
            const statusFilter = url.searchParams.get("status") || null;
            const [listRes, summary] = await Promise.all([
              listPoolAccounts(env, user, { campaignId, status: statusFilter }),
              getAccountPoolHealthSummary(env, { campaignId })
            ]);
            if (!listRes.ok) return mapResultToResponse(request, listRes, requestId, corsHeaders);
            return mapResultToResponse(
              request,
              { ok: true, status: 200, summary, accounts: listRes.accounts },
              requestId,
              corsHeaders
            );
          }
          if (method === "POST") {
            const parsedBody = await readValidatedJson(request, 32768);
            if (!parsedBody.ok) {
              return errorEnvelope(request, parsedBody.status, parsedBody.code, parsedBody.message, requestId, corsHeaders);
            }
            const stepUp = await verifyAdminStepUp(env, user, request, { consume: true, fetchFn });
            if (!stepUp.ok) return mapResultToResponse(request, stepUp, requestId, corsHeaders);
            const res = await provisionPoolAccount(env, user, parsedBody.data, { clientIp, requestId });
            return mapResultToResponse(request, res, requestId, corsHeaders);
          }
          return methodNotAllowed(request, ["GET", "POST"], requestId, corsHeaders);
        }

        if (url.pathname === "/api/admin/hardware-v12d/hot-cache") {
          if (method !== "GET") return methodNotAllowed(request, ["GET"], requestId, corsHeaders);
          const res = await getAdminV12dHotCacheOverview(env, {
            device_id: url.searchParams.get("device_id") || undefined
          });
          return mapResultToResponse(request, res, requestId, corsHeaders);
        }

        return errorEnvelope(request, 404, "API_ROUTE_NOT_FOUND", "Unknown administrator endpoint.", requestId, corsHeaders);
      }

      // =====================================================================
      // 7. SIGNED HARDWARE WORKER PROTOCOL V2 (/api/worker/*)
      // =====================================================================
      if (url.pathname.startsWith("/api/worker/")) {
        if (url.pathname.startsWith("/api/worker/v2/")) {
          const devKey = (request.headers.get("X-Worker-Device-Id") || clientIp).slice(0, 64);
          const rl = await enforceRateLimit(env, `worker_v2:${devKey}`, 120, 60, true);
          if (!rl.allowed) return errorEnvelope(request, rl.status, rl.code, rl.message, requestId, corsHeaders);
        }
        const workerRes = await handleWorkerRequest(request, env, { fetchFn, returnStream: true, ctx }, ctx);
        if (workerRes?.offline_alert_transition?.opened) {
          const tr = workerRes.offline_alert_transition;
          runInBackground(
            ctx,
            sendOpsAlertEmail(env, {
              title: `P780 Hardware Offline: ${tr.label} (${tr.connection_state})`,
              detail: `Approved QA device '${tr.label}' (${tr.device_id}) transitioned to '${tr.connection_state}' at ${tr.observed_at}. Check USB cable / ADB authorization so daily patrols resume cleanly.`,
              severity: "critical",
              category: "device_offline",
              href: `${adminOrigin}/admin/devices`,
              requestId,
              auditLogger: writeRedactedAuditLog
            })
          );
        }
        if (workerRes?.daily_rollup?.should_send_digest && workerRes.daily_rollup.user_id) {
          const dr = workerRes.daily_rollup;
          runInBackground(
            ctx,
            (async () => {
              const owner = await env.DB.prepare("SELECT email, name FROM users WHERE id = ? LIMIT 1")
                .bind(dr.user_id)
                .first()
                .catch(() => null);
              if (!owner?.email) return;
              const statusLabel =
                dr.outcome === "smoke_passed"
                  ? "Smoke Passed"
                  : dr.outcome === "passed"
                    ? "Passed"
                    : dr.outcome;
              const sent = await sendTransactionalEmail(env, {
                to: owner.email,
                subject: `[Day ${dr.day_number}] P780 Daily QA Report — ${dr.app_name} (${statusLabel})`,
                eyebrow: `DAY ${dr.day_number} DAILY REPORT`,
                heading: `Daily device QA completed for ${dr.app_name}`,
                greetingName: owner.name || "",
                bodyLines: [
                  `UTC Date: ${dr.patrol_date} · Outcome: ${statusLabel} (${dr.session_mode === "anonymous_smoke" ? "Guest Smoke Tour" : `${dr.accounts_passed}/${dr.accounts_planned} verified accounts`}).`,
                  `Captured Evidence: ${dr.screenshots_count} screenshot(s) uploaded to R2 · RAM: ${dr.ram_pss_mb != null ? `${Math.round(dr.ram_pss_mb)} MB` : "N/A"} · Jank: ${dr.jank_pct != null ? `${dr.jank_pct}%` : "N/A"} · Crashes: ${dr.crash_count ?? 0}.`
                ],
                ctaLabel: "View Daily Report & Screenshots",
                ctaUrl: `${dashboardOrigin}/app/campaigns/${encodeURIComponent(dr.campaign_id)}`,
                eventType: "qa_daily_digest",
                requestId,
                auditLogger: writeRedactedAuditLog
              });
              if (sent?.ok || sent?.delivered) {
                await env.DB.prepare(
                  "UPDATE campaign_qa_daily_rollups SET digest_email_sent_at = datetime('now') WHERE id = ?"
                )
                  .bind(dr.id)
                  .run()
                  .catch(() => {});
              }
            })()
          );
        }
        if (workerRes?.ok && workerRes.is_stream && workerRes.body) {
          const streamHeaders = new Headers({
            ...SECURITY_HEADERS,
            ...corsHeaders,
            "Content-Type": workerRes.content_type || "application/octet-stream",
            "Cache-Control": "no-store",
            "X-Request-Id": requestId,
            "X-APK-SHA256": String(workerRes.apk_sha256 || ""),
            "X-APK-R2-Key": String(workerRes.apk_r2_key || "")
          });
          if (Number.isFinite(Number(workerRes.apk_size_bytes)) && Number(workerRes.apk_size_bytes) > 0) {
            streamHeaders.set("Content-Length", String(workerRes.apk_size_bytes));
          }
          return new Response(workerRes.body, { status: 200, headers: streamHeaders });
        }
        if (workerRes?.ok && workerRes.is_binary && workerRes.bytes instanceof Uint8Array) {
          const binHeaders = new Headers({
            ...SECURITY_HEADERS,
            ...corsHeaders,
            "Content-Type": workerRes.content_type || "application/octet-stream",
            "Content-Length": String(workerRes.bytes.byteLength),
            "Cache-Control": "no-store",
            "X-Request-Id": requestId,
            "X-APK-SHA256": String(workerRes.apk_sha256 || ""),
            "X-APK-R2-Key": String(workerRes.apk_r2_key || "")
          });
          return new Response(workerRes.bytes, { status: 200, headers: binHeaders });
        }
        return mapResultToResponse(request, workerRes, requestId, corsHeaders);
      }

      // =====================================================================
      // 8. UNKNOWN /api/* CATCH-ALL (NEVER STATIC HTML — B01, B06)
      // =====================================================================
      return errorEnvelope(
        request,
        404,
        "API_ROUTE_NOT_FOUND",
        `Unknown API route '${url.pathname}'.`,
        requestId,
        corsHeaders
      );
    } catch (err) {
      logStructured("error", "worker.unhandled_exception", {
        request_id: requestId,
        method,
        pathname: url.pathname,
        error: err
      });
      return errorEnvelope(request, 500, "INTERNAL_ERROR", "", requestId, corsHeaders);
    }
  }
};

export default workerExport;
