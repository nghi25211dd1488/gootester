import { extractSafeApiError } from "./schemas";
import type {
  WorkspaceActionExecuteResponse,
  WorkspaceActionPreviewResponse,
  WorkspaceActionReceipt,
  WorkspaceBootstrapResponse,
  WorkspaceDraft,
  WorkspaceEventsResponse,
  WorkspacePostMessageResponse,
  WorkspacePreferences,
  WorkspaceSearchResponse,
  WorkspaceThreadMessagesResponse,
  WorkspaceThreadsListResponse
} from "../workspace/types";
import { trackWorkspaceAbortController } from "../workspace/security";
import {
  AdminAnalyticsResponse,
  AdminOrdersBacklogSummary,
  AdminOverviewResponse,
  AdminPromoCreateResponse,
  AdminPromoItem,
  AdminPromosListResponse,
  AdminV12cHardwareOverviewResponse,
  AgentPairApproveResponse,
  IdeBundleResponse,
  ProductionAccessAnswersResponse,
  PromoPreviewResponse,
  PromoRedeemResponse,
  AlertItem,
  ApiClientError,
  ApiKeyItem,
  CampaignArtifactsResponse,
  CampaignDetailResponse,
  CampaignSummary,
  CostRecord,
  CustomerDashboardResponse,
  CustomerOverviewResponseV122,
  CustomerPlansResponseV122,
  CustomerWebhookCreateResponse,
  CustomerWebhooksListResponse,
  EntitlementSummaryV122,
  Order,
  OrderRefundRequestDto,
  OrderSummaryV122,
  Page,
  PlanTier,
  PublicSummaryResponse,
  PurchaseIntentV122,
  RetestRefundRequest,
  SupportTicket,
  TesterFeedbackItem,
  TesterRegistryProfile,
  UserProfile,
  V12cQaJob,
  V12dAccountPoolSummary,
  V12dHotCachePackage
} from "./types";

// Ephemeral in-memory only Admin Step-Up token (never persisted to browser storage)
let inMemoryStepUpToken: string | null = null;

export function setAdminStepUpToken(token: string | null): void {
  inMemoryStepUpToken = token ? token.trim() : null;
}

export function getAdminStepUpToken(): string | null {
  return inMemoryStepUpToken;
}

export function clearAdminStepUpToken(): void {
  inMemoryStepUpToken = null;
}

export interface CampaignTesterBrief {
  app_pricing?: "free" | "paid_promo_codes" | "freemium_paywall";
  app_pricing_type?: "free" | "paid" | "freemium_paywall";
  login_method?: "none" | "email_password" | "google_signin" | "phone_sms_otp" | "magic_link" | "invite_code";
  login_type?: "none" | "email_password" | "google_signin" | "phone_otp" | "magic_link" | "invite_code" | "other";
  demo_instructions?: string;
  access_notes?: string | null;
  promo_codes?: string | string[];
  promo_codes_text?: string;
  release_notes?: string;
  release_notes_for_testers?: string | null;
  testing_focus?: string;
  updated_at?: string | null;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
  idempotencyKey?: string;
  includeStepUp?: boolean;
  stepUpToken?: string;
  timeoutMs?: number;
}

async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const {
    method = "GET",
    body,
    signal,
    idempotencyKey,
    includeStepUp = false,
    timeoutMs = 20000
  } = options;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timeout);
      throw new ApiClientError({
        status: 0,
        code: "REQUEST_ABORTED",
        message: "Request was canceled.",
        requestId: "req_aborted"
      });
    }
    signal.addEventListener("abort", onExternalAbort, { once: true });
  }

  const headers: Record<string, string> = {
    Accept: "application/json"
  };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (idempotencyKey) {
    headers["Idempotency-Key"] = idempotencyKey;
  }
  const effectiveStepUp =
    (options.stepUpToken && options.stepUpToken.trim()) || (includeStepUp ? inMemoryStepUpToken : null);
  const sentStepUp = Boolean(effectiveStepUp);
  if (effectiveStepUp) {
    headers["X-Admin-StepUp-Token"] = effectiveStepUp;
  }

  try {
    const resp = await fetch(path, {
      method,
      credentials: "same-origin",
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal
    });

    const headerRequestId = resp.headers.get("X-Request-Id");
    const retryAfter = resp.headers.get("Retry-After");

    if (resp.status === 204) {
      if (sentStepUp) clearAdminStepUpToken();
      return { ok: true } as T;
    }

    const rawText = await resp.text();
    let parsed: unknown = null;
    if (rawText) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = null;
      }
    }

    if (!resp.ok) {
      const errInfo = extractSafeApiError(resp.status, parsed, headerRequestId, retryAfter);
      if (sentStepUp || errInfo.code.toUpperCase().includes("STEPUP")) {
        clearAdminStepUpToken();
      }
      throw new ApiClientError({
        status: resp.status,
        code: errInfo.code,
        message: errInfo.message,
        requestId: errInfo.requestId,
        fieldErrors: errInfo.fieldErrors,
        retryAfterSec: errInfo.retryAfterSec
      });
    }

    // Server consumes single-use step-up tokens on mutation; clear in-memory token after successful use
    if (sentStepUp) {
      clearAdminStepUpToken();
    }

    if (parsed === null) {
      throw new ApiClientError({
        status: resp.status,
        code: "INVALID_RESPONSE",
        message: "Server returned a non-JSON response.",
        requestId: headerRequestId || "req_invalid"
      });
    }

    return parsed as T;
  } catch (err) {
    if (err instanceof ApiClientError) {
      throw err;
    }
    const isAbort = err instanceof DOMException && err.name === "AbortError";
    throw new ApiClientError({
      status: 0,
      code: isAbort ? "REQUEST_TIMEOUT" : "NETWORK_OFFLINE",
      message: isAbort
        ? "We couldn't confirm the result in time. Check status before trying again."
        : "Unable to reach the server. Check your network connection and retry.",
      requestId: "req_network"
    });
  } finally {
    clearTimeout(timeout);
    if (signal) {
      signal.removeEventListener("abort", onExternalAbort);
    }
  }
}

export const apiClient = {
  // ---------------- PUBLIC ----------------
  getPublicSummary(signal?: AbortSignal) {
    return apiFetch<PublicSummaryResponse>("/api/public/summary", { signal });
  },

  // ---------------- AUTH ----------------
  getMe(signal?: AbortSignal) {
    return apiFetch<{ ok: true; authenticated: boolean; user: UserProfile | null }>("/api/auth/me?soft=1", { signal });
  },

  login(payload: { email: string; password: string }) {
    return apiFetch<{ ok: true; user: UserProfile }>("/api/auth/login", { method: "POST", body: payload });
  },

  register(payload: { name: string; email: string; password: string }) {
    return apiFetch<{
      ok: true;
      verification_required?: boolean;
      verification_mode?: string;
      expires_in_minutes?: number;
      delivery_warning?: string;
      message?: string;
    }>("/api/auth/register", {
      method: "POST",
      body: payload
    });
  },

  verifyEmail(payload: { token: string } | { email: string; code: string }) {
    return apiFetch<{
      ok: true;
      verified?: boolean;
      email_verified?: number;
      user?: UserProfile;
      message?: string;
    }>("/api/auth/verify-email", {
      method: "POST",
      body: payload
    });
  },

  resendVerification(payload: { email: string }) {
    return apiFetch<{
      ok: true;
      verification_mode?: string;
      expires_in_minutes?: number;
      message?: string;
    }>("/api/auth/resend-verification", {
      method: "POST",
      body: payload
    });
  },

  requestPasswordReset(payload: { email: string }) {
    return apiFetch<{
      ok: true;
      verification_mode?: string;
      expires_in_minutes?: number;
      message?: string;
    }>("/api/auth/password-reset/request", {
      method: "POST",
      body: payload
    });
  },

  confirmPasswordReset(
    payload: { token: string; new_password: string } | { email: string; code: string; new_password: string }
  ) {
    return apiFetch<{ ok: true; message?: string }>("/api/auth/password-reset/confirm", {
      method: "POST",
      body: payload
    });
  },

  confirmOAuthLink(payload: { token: string; email?: string; password?: string }) {
    return apiFetch<{ ok: true; user?: UserProfile; linked?: boolean }>("/api/auth/link/confirm", {
      method: "POST",
      body: payload
    });
  },

  unlinkIdentity(payload: { identity_id: string }) {
    return apiFetch<{ ok: true }>("/api/auth/identities/unlink", { method: "POST", body: payload });
  },

  logout() {
    clearAdminStepUpToken();
    return apiFetch<{ ok: true }>("/api/auth/logout", { method: "POST" });
  },

  logoutAll() {
    clearAdminStepUpToken();
    return apiFetch<{ ok: true }>("/api/auth/logout-all", { method: "POST" });
  },

  // ---------------- CUSTOMER CONSOLE ----------------
  getCustomerDashboard(params?: { campaign_id?: string; limit?: number; offset?: number }, signal?: AbortSignal) {
    const qs = new URLSearchParams();
    if (params?.campaign_id) qs.set("campaign_id", params.campaign_id);
    if (params?.limit) qs.set("limit", String(params.limit));
    if (params?.offset) qs.set("offset", String(params.offset));
    const q = qs.toString();
    return apiFetch<CustomerDashboardResponse & Record<string, unknown>>(`/api/app/dashboard${q ? `?${q}` : ""}`, {
      signal
    });
  },

  getCustomerCampaignDetail(campaignId: string, signal?: AbortSignal) {
    return apiFetch<CampaignDetailResponse>(`/api/app/campaigns/${encodeURIComponent(campaignId)}/detail`, {
      signal
    });
  },

  parseConfig(payload: { raw_input: string; app_name?: string }) {
    return apiFetch<{
      ok: true;
      parsed: {
        is_valid: boolean;
        app_package: string;
        app_name: string;
        version_name?: string;
        version_code?: number;
        source_hint?: string;
      };
    }>("/api/app/parse-config", { method: "POST", body: payload });
  },

  createOrUpdateCampaign(
    payload: {
      id?: string;
      app_package: string;
      app_name: string;
      version_name?: string;
      version_code?: number;
      plan_tier?: PlanTier;
      play_optin_url?: string;
    },
    idempotencyKey?: string
  ) {
    return apiFetch<{ ok: true; campaign_id: string; id?: string; campaign?: Record<string, unknown> }>("/api/app/campaigns", {
      method: "POST",
      body: payload,
      idempotencyKey
    });
  },

  startDodoCheckout(payload: { campaign_id: string; plan_tier?: PlanTier }, idempotencyKey?: string) {
    return apiFetch<{
      ok: true;
      order_id: string;
      checkout_url: string;
      amount_cents: number;
      currency: string;
      status: string;
    }>("/api/app/checkout/dodo", {
      method: "POST",
      body: payload,
      idempotencyKey
    });
  },

  verifyDodoCheckout(payload: { order_id?: string; session_id?: string; payment_id?: string }) {
    return apiFetch<{
      ok: true;
      order_id?: string;
      status: string;
      lifecycle_state: string;
      review_reason?: string | null;
      campaign_id?: string;
    }>("/api/app/checkout/verify", {
      method: "POST",
      body: payload
    });
  },

  runPreflight(payload: { campaign_id: string; play_optin_url: string }) {
    return apiFetch<{
      ok: true;
      play_store_http_status: number | null;
      public_reachability: string;
      readiness_status: string;
      package_matches: boolean;
      note?: string;
    }>("/api/app/preflight", {
      method: "POST",
      body: payload
    });
  },

  launchCampaign(
    payload: {
      campaign_id: string;
      play_optin_url: string;
      group_saved_attested: boolean;
      countries_saved_attested?: boolean;
      target_countries?: string[];
      group_confirmed?: boolean;
      countries_confirmed?: boolean;
    },
    idempotencyKey?: string
  ) {
    return apiFetch<{ ok: true; campaign_id: string; status: string; job_id?: string }>("/api/app/launch", {
      method: "POST",
      body: payload,
      idempotencyKey
    });
  },

  getCampaignTesterBrief(campaignId: string, signal?: AbortSignal) {
    return apiFetch<{ ok: true; campaign_id?: string; tester_brief?: CampaignTesterBrief | null; brief?: CampaignTesterBrief | null }>(
      `/api/app/campaigns/${encodeURIComponent(campaignId)}/tester-brief`,
      { signal }
    );
  },

  saveCampaignTesterBrief(campaignId: string, payload: CampaignTesterBrief) {
    return apiFetch<{ ok: true; campaign_id?: string; tester_brief?: CampaignTesterBrief; brief?: CampaignTesterBrief }>(
      `/api/app/campaigns/${encodeURIComponent(campaignId)}/tester-brief`,
      { method: "POST", body: payload }
    );
  },

  getCampaignFeedback(campaignId: string, signal?: AbortSignal) {
    return apiFetch<{ ok: true; items: TesterFeedbackItem[]; campaign_id: string }>(
      `/api/app/campaigns/${encodeURIComponent(campaignId)}/feedback`,
      { signal }
    );
  },

  updateFeedbackStatus(campaignId: string, payload: { feedback_id: string; status: "acknowledged" | "resolved"; customer_note?: string }) {
    return apiFetch<{ ok: true; feedback: TesterFeedbackItem }>(
      `/api/app/campaigns/${encodeURIComponent(campaignId)}/feedback`,
      { method: "POST", body: payload }
    );
  },

  reportGoogleDecision(
    campaignId: string,
    payload: {
      decision_state: "not_reported" | "reported_submitted" | "reported_approved" | "reported_rejected";
      google_reported_consecutive_days?: number | null;
      notes?: string;
      evidence_ref?: string;
    }
  ) {
    return apiFetch<{ ok: true; decision: Record<string, unknown> }>(
      `/api/app/campaigns/${encodeURIComponent(campaignId)}/production-status`,
      { method: "POST", body: payload }
    );
  },

  getRetestRefundRequests(campaignId: string, signal?: AbortSignal) {
    return apiFetch<{
      ok: true;
      items: RetestRefundRequest[];
      policy_version: string;
      owner_approved_policy: boolean;
      eligibility_summary: string;
    }>(`/api/app/campaigns/${encodeURIComponent(campaignId)}/retest-refund`, { signal });
  },

  submitRetestRefundRequest(
    campaignId: string,
    payload: { request_type: "retest" | "refund"; reason: string; google_rejection_reason?: string },
    idempotencyKey?: string
  ) {
    return apiFetch<{ ok: true; request: RetestRefundRequest }>(
      `/api/app/campaigns/${encodeURIComponent(campaignId)}/retest-refund`,
      { method: "POST", body: payload, idempotencyKey }
    );
  },

  getCustomerSupportTickets(signal?: AbortSignal) {
    return apiFetch<{ ok: true; items: SupportTicket[]; support_email: string }>("/api/app/support", { signal });
  },

  createSupportTicket(payload: {
    campaign_id?: string | null;
    order_id?: string | null;
    category: string;
    subject: string;
    message: string;
  }) {
    return apiFetch<{ ok: true; ticket: SupportTicket }>("/api/app/support", {
      method: "POST",
      body: { action: "create", ...payload }
    });
  },

  replySupportTicket(payload: { ticket_id: string; message: string }) {
    return apiFetch<{ ok: true; ticket: SupportTicket }>("/api/app/support", {
      method: "POST",
      body: { action: "reply", ...payload }
    });
  },

  updateAccountProfile(payload: { name: string }) {
    return apiFetch<{ ok: true; user: UserProfile }>("/api/app/account", {
      method: "POST",
      body: payload
    });
  },

  createApiKey(payload: { label: string; scopes: string[]; campaign_id?: string | null; expires_in_days?: number }) {
    return apiFetch<{ ok: true; api_key: ApiKeyItem; raw_key: string }>("/api/app/api-keys", {
      method: "POST",
      body: payload
    });
  },

  revokeApiKey(keyId: string) {
    return apiFetch<{ ok: true }>(`/api/app/api-keys?id=${encodeURIComponent(keyId)}`, { method: "DELETE" });
  },

  rotateApiKey(keyId: string, expiresInDays = 90) {
    return apiFetch<{ ok: true; api_key: ApiKeyItem; raw_key: string }>("/api/app/api-keys/rotate", {
      method: "POST",
      body: { id: keyId, expires_in_days: expiresInDays }
    });
  },

  // ---------------- ADMIN OPERATIONS PORTAL ----------------
  requestAdminStepUp(payload: { password?: string; oauth_fresh_session?: boolean }) {
    return apiFetch<{ ok: true; stepup_token: string; expires_at?: string; expires_in_seconds?: number; method?: string }>(
      "/api/admin/stepup",
      {
        method: "POST",
        body: payload
      }
    ).then((res) => {
      if (res.stepup_token) {
        setAdminStepUpToken(res.stepup_token);
      }
      return res;
    });
  },

  getAdminOverview(params?: { limit?: number; offset?: number }, signal?: AbortSignal) {
    const qs = new URLSearchParams();
    if (params?.limit) qs.set("limit", String(params.limit));
    if (params?.offset) qs.set("offset", String(params.offset));
    const q = qs.toString();
    return apiFetch<AdminOverviewResponse>(`/api/admin/overview${q ? `?${q}` : ""}`, { signal });
  },

  getAdminPipeline(params?: { stage?: string; q?: string; limit?: number; offset?: number }, signal?: AbortSignal) {
    const qs = new URLSearchParams();
    if (params?.stage) qs.set("stage", params.stage);
    if (params?.q) qs.set("q", params.q);
    if (params?.limit) qs.set("limit", String(params.limit));
    if (params?.offset) qs.set("offset", String(params.offset));
    const q = qs.toString();
    return apiFetch<{
      ok: true;
      stage_counts: Record<string, number>;
      page: Page<CampaignSummary>;
      as_of: string;
    }>(`/api/admin/pipeline${q ? `?${q}` : ""}`, { signal });
  },

  getAdminCampaignDetail(campaignId: string, signal?: AbortSignal) {
    return apiFetch<CampaignDetailResponse & { owner_email: string; admin_notes?: string | null }>(
      `/api/admin/campaigns/${encodeURIComponent(campaignId)}`,
      { signal }
    );
  },

  runAdminCampaignAction(payload: Record<string, unknown>, requireStepUp = false) {
    return apiFetch<{ ok: true; [k: string]: unknown }>("/api/admin/campaigns/action", {
      method: "POST",
      body: payload,
      includeStepUp: requireStepUp
    });
  },

  getAdminAssignments(campaignId?: string, signal?: AbortSignal) {
    const qs = campaignId ? `?campaign_id=${encodeURIComponent(campaignId)}` : "";
    return apiFetch<{ ok: true; assignments: Array<Record<string, unknown>> }>(`/api/admin/assignments${qs}`, {
      signal
    });
  },

  adminAssignmentsAction(
    payload: {
      action: "start_service_window" | "extend_service_window" | "assign" | "withdraw";
      campaign_id?: string;
      service_window_id?: string;
      assignment_id?: string;
      tester_id?: string;
      recruitment_started_at?: string;
      started_at?: string;
      allow_zero_assigned?: boolean;
      extra_days?: number;
      added_days?: number;
      reason?: string;
      [k: string]: unknown;
    },
    stepUpToken?: string
  ) {
    return apiFetch<{ ok: true; service_window?: Record<string, unknown>; [k: string]: unknown }>(
      "/api/admin/assignments",
      {
        method: "POST",
        body: payload,
        includeStepUp: true,
        stepUpToken
      }
    );
  },

  adminCorrectCampaignPackage(
    campaignId: string,
    payload: { new_app_package: string; app_package?: string; reason: string },
    stepUpToken?: string
  ) {
    return apiFetch<{ ok: true; campaign_id?: string; app_package?: string; [k: string]: unknown }>(
      `/api/admin/campaigns/${encodeURIComponent(campaignId)}/correct-package`,
      {
        method: "POST",
        body: payload,
        includeStepUp: true,
        stepUpToken
      }
    );
  },

  adminApproveSettledDiscrepancy(
    orderId: string,
    payload: { reason: string },
    stepUpToken?: string
  ) {
    return apiFetch<{
      ok: true;
      order_id?: string;
      entitlement_id?: string;
      lifecycle_state?: string;
      [k: string]: unknown;
    }>(`/api/admin/orders/${encodeURIComponent(orderId)}/approve-discrepancy`, {
      method: "POST",
      body: payload,
      includeStepUp: true,
      stepUpToken
    });
  },

  getAdminSetupQueue(signal?: AbortSignal) {
    return apiFetch<{ ok: true; items: Array<Record<string, unknown>>; as_of: string }>("/api/admin/setup-queue", {
      signal
    });
  },

  reviewAdminSetup(payload: {
    campaign_id: string;
    decision: "accepted" | "changes_requested" | "pending";
    note: string;
  }) {
    return apiFetch<{ ok: true }>("/api/admin/setup-queue", {
      method: "POST",
      body: payload,
      includeStepUp: true
    });
  },

  getAdminTesters(signal?: AbortSignal) {
    return apiFetch<{ ok: true; items: TesterRegistryProfile[]; capacity_summary: Record<string, number>; as_of: string }>(
      "/api/admin/testers",
      { signal }
    );
  },

  adminTesterAction(payload: Record<string, unknown>) {
    return apiFetch<{ ok: true; [k: string]: unknown }>("/api/admin/testers", {
      method: "POST",
      body: payload,
      includeStepUp: true
    });
  },

  getAdminActivity(params?: { campaign_id?: string; limit?: number; offset?: number }, signal?: AbortSignal) {
    const qs = new URLSearchParams();
    if (params?.campaign_id) qs.set("campaign_id", params.campaign_id);
    if (params?.limit) qs.set("limit", String(params.limit));
    if (params?.offset) qs.set("offset", String(params.offset));
    const q = qs.toString();
    return apiFetch<{
      ok: true;
      qa_runs: CampaignDetailResponse["qa_runs"];
      human_enrollments: CampaignDetailResponse["human_enrollments"];
      feedback: TesterFeedbackItem[];
      audit_logs: AdminOverviewResponse["audit_logs"];
      legacy_quarantine: AdminOverviewResponse["legacy_quarantine"];
      pagination: { limit: number; offset: number };
      as_of: string;
    }>(`/api/admin/activity${q ? `?${q}` : ""}`, { signal });
  },

  postAdminFeedbackOrEvidenceAction(payload: Record<string, unknown>) {
    return apiFetch<{ ok: true; [k: string]: unknown }>("/api/admin/activity", {
      method: "POST",
      body: payload,
      includeStepUp: true
    });
  },

  adminDeviceAction(payload: Record<string, unknown>) {
    return apiFetch<{ ok: true; [k: string]: unknown }>("/api/admin/devices", {
      method: "POST",
      body: payload,
      includeStepUp: true
    });
  },

  adminJobAction(payload: Record<string, unknown>) {
    return apiFetch<{ ok: true; [k: string]: unknown }>("/api/admin/jobs/action", {
      method: "POST",
      body: payload,
      includeStepUp: true
    });
  },

  getAdminAlerts(params?: { state?: string }, signal?: AbortSignal) {
    const qs = params?.state ? `?state=${encodeURIComponent(params.state)}` : "";
    return apiFetch<{ ok: true; items: AlertItem[]; as_of: string }>(`/api/admin/alerts${qs}`, { signal });
  },

  adminAlertAction(payload: { alert_id: string; action: "acknowledge" | "resolve"; reason?: string }) {
    return apiFetch<{ ok: true; alert: AlertItem }>("/api/admin/alerts", {
      method: "POST",
      body: payload,
      includeStepUp: true
    });
  },

  getAdminRetestRefundQueue(signal?: AbortSignal) {
    return apiFetch<{ ok: true; items: RetestRefundRequest[]; policy_version: string; as_of: string }>(
      "/api/admin/retest-refund",
      { signal }
    );
  },

  adminRetestRefundAction(payload: {
    request_id: string;
    decision: "accepted" | "denied" | "scheduled" | "processing" | "resolved";
    reason: string;
  }) {
    return apiFetch<{ ok: true; request: RetestRefundRequest }>("/api/admin/retest-refund", {
      method: "POST",
      body: payload,
      includeStepUp: true
    });
  },

  getAdminSupportTickets(params?: { state?: string }, signal?: AbortSignal) {
    const qs = params?.state ? `?state=${encodeURIComponent(params.state)}` : "";
    return apiFetch<{ ok: true; items: SupportTicket[]; as_of: string }>(`/api/admin/support${qs}`, { signal });
  },

  adminSupportAction(payload: {
    ticket_id: string;
    action: "reply_customer" | "internal_note" | "set_state";
    message?: string;
    state?: string;
  }) {
    return apiFetch<{ ok: true; ticket: SupportTicket }>("/api/admin/support", {
      method: "POST",
      body: payload
    });
  },

  getAdminCosts(signal?: AbortSignal) {
    return apiFetch<{
      ok: true;
      items: CostRecord[];
      totals_by_currency: Array<{ currency: string; amount_minor: number }>;
      external_billing_feed_configured: boolean;
      note: string;
      as_of: string;
    }>("/api/admin/costs", { signal });
  },

  adminAddCost(payload: {
    category: CostRecord["category"];
    description: string;
    amount_minor: number;
    currency: string;
    incurred_date: string;
  }) {
    return apiFetch<{ ok: true; item: CostRecord }>("/api/admin/costs", {
      method: "POST",
      body: payload,
      includeStepUp: true
    });
  },

  getAdminAnalytics(params?: { days?: number }, signal?: AbortSignal) {
    const qs = params?.days ? `?days=${encodeURIComponent(String(params.days))}` : "";
    return apiFetch<AdminAnalyticsResponse>(`/api/admin/analytics${qs}`, { signal });
  },

  updateAdminUserRole(payload: { user_id: string; role: "customer" | "admin"; reason: string }) {
    return apiFetch<{ ok: true }>("/api/admin/users/role", {
      method: "POST",
      body: payload,
      includeStepUp: true
    });
  },

  updateAdminSettings(payload: {
    dodo_mode?: "test" | "live";
    dodo_product_basic?: string;
    dodo_product_standard?: string;
    dodo_product_premium?: string;
    default_google_group?: string;
    sales_capacity_enabled?: string | boolean;
    sales_recruitment_mode?: "strict_pre_enrolled" | "managed_on_demand";
    capacity_policy_approved?: boolean | "true" | "false";
    managed_backlog_max?: number;
    policy_terms_version?: string;
    policy_privacy_version?: string;
    policy_refund_version?: string;
    reason?: string;
  }) {
    return apiFetch<{ ok: true; updated_keys: string[] }>("/api/admin/settings", {
      method: "POST",
      body: payload,
      includeStepUp: true
    });
  },

  syncDodoProducts() {
    return apiFetch<{
      ok: true;
      environment: string;
      products_found: number;
      created_products?: Array<{ tier: string; product_id: string; name: string; amount_cents: number; currency: string }>;
      synced_products: Record<string, string>;
    }>(
      "/api/admin/dodo/sync",
      {
        method: "POST",
        body: {},
        includeStepUp: true
      }
    );
  },

  previewPromo(payload: { campaign_id: string; plan_tier?: PlanTier; promo_code: string }) {
    return apiFetch<PromoPreviewResponse>("/api/app/promo/preview", {
      method: "POST",
      body: payload
    });
  },

  redeemPromo(
    payload: { campaign_id: string; plan_tier?: PlanTier; promo_code: string; idempotency_key?: string },
    idempotencyKey?: string
  ) {
    return apiFetch<PromoRedeemResponse>("/api/app/promo/redeem", {
      method: "POST",
      body: payload,
      idempotencyKey
    });
  },

  getAdminPromos(signal?: AbortSignal) {
    return apiFetch<AdminPromosListResponse>("/api/admin/promos", { signal });
  },

  createAdminPromo(payload: {
    code?: string;
    discount_pct?: number;
    allowed_tiers?: PlanTier[];
    max_redemptions?: number;
    expires_at?: string;
    note?: string;
    reason?: string;
  }) {
    return apiFetch<AdminPromoCreateResponse>("/api/admin/promos", {
      method: "POST",
      body: payload,
      includeStepUp: true
    });
  },

  actionAdminPromo(promoId: string, payload: { action: "pause" | "activate" | "revoke"; reason: string }) {
    return apiFetch<{ ok: true; promo: AdminPromoItem }>(`/api/admin/promos/${encodeURIComponent(promoId)}/action`, {
      method: "POST",
      body: payload,
      includeStepUp: true
    });
  },

  getAdminOrders(
    params?: {
      status?: string;
      flow?: string;
      binding_state?: string;
      hold_state?: string;
      q?: string;
      limit?: number;
      offset?: number;
    },
    signal?: AbortSignal
  ) {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.flow) qs.set("flow", params.flow);
    if (params?.binding_state) qs.set("binding_state", params.binding_state);
    if (params?.hold_state) qs.set("hold_state", params.hold_state);
    if (params?.q) qs.set("q", params.q);
    if (params?.limit) qs.set("limit", String(params.limit));
    if (params?.offset) qs.set("offset", String(params.offset));
    const q = qs.toString();
    return apiFetch<{ ok: true; backlog_summary?: AdminOrdersBacklogSummary; page: Page<Order>; as_of: string }>(
      `/api/admin/orders${q ? `?${q}` : ""}`,
      { signal }
    );
  },

  // ---------------- V12.2 PURCHASE-FIRST COMMERCE & ENTITLEMENT APIs ----------------
  getCustomerPlans(params?: { country?: string }, signal?: AbortSignal) {
    const qs = new URLSearchParams();
    if (params?.country) qs.set("country", params.country);
    const q = qs.toString();
    return apiFetch<CustomerPlansResponseV122>(`/api/app/plans${q ? `?${q}` : ""}`, { signal });
  },

  getCustomerOverview(signal?: AbortSignal) {
    return apiFetch<CustomerOverviewResponseV122>("/api/app/overview", { signal });
  },

  createPurchaseIntent(payload: { tier: PlanTier; quote_id?: string; terms_version?: string }) {
    return apiFetch<{ ok: true; intent: PurchaseIntentV122 }>("/api/app/purchase-intents", {
      method: "POST",
      body: payload
    });
  },

  getPurchaseIntent(intentId: string, signal?: AbortSignal) {
    return apiFetch<{ ok: true; intent: PurchaseIntentV122; order: OrderSummaryV122 | null }>(
      `/api/app/purchase-intents/${encodeURIComponent(intentId)}`,
      { signal }
    );
  },

  createPurchaseCheckout(
    payload: {
      intent_id: string;
      revision: number;
      terms_version: string;
      accepted_terms: true;
      idempotency_key?: string;
    },
    idempotencyKey?: string
  ) {
    return apiFetch<{
      ok: true;
      idempotent_replay?: boolean;
      order_id: string;
      order: OrderSummaryV122;
      checkout_url: string | null;
      session_id: string;
      lifecycle_state: string;
    }>("/api/app/purchases/checkout", {
      method: "POST",
      body: payload,
      idempotencyKey
    });
  },

  verifyPurchase(orderId: string) {
    return apiFetch<{
      ok: true;
      verified: boolean;
      payment_verified: boolean;
      grant_ready: boolean;
      fulfillment_state: string;
      order: OrderSummaryV122;
      entitlement: EntitlementSummaryV122 | null;
      next_action: { kind: string; label: string; href: string; enabled: boolean };
    }>(`/api/app/purchases/${encodeURIComponent(orderId)}/verify`, {
      method: "POST",
      body: {}
    });
  },

  listCustomerPurchases(
    params?: { status?: string; flow?: string; limit?: number; offset?: number },
    signal?: AbortSignal
  ) {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.flow) qs.set("flow", params.flow);
    if (params?.limit) qs.set("limit", String(params.limit));
    if (params?.offset) qs.set("offset", String(params.offset));
    const q = qs.toString();
    return apiFetch<{
      ok: true;
      items: OrderSummaryV122[];
      available_entitlements: EntitlementSummaryV122[];
      pagination: { limit: number; offset: number; total: number; next_cursor: string | null };
      as_of: string;
    }>(`/api/app/purchases${q ? `?${q}` : ""}`, { signal });
  },

  getCustomerPurchaseDetail(orderId: string, signal?: AbortSignal) {
    return apiFetch<{
      ok: true;
      order: OrderSummaryV122;
      entitlement: EntitlementSummaryV122 | null;
      binding: { id: string; entitlement_id: string; campaign_id: string; application_id: string | null; bound_at: string } | null;
      settlement_receipt: { id: string; source_type: string; provider: string; environment: string; amount_cents: number; currency: string; settled_at: string } | null;
      refund_requests: OrderRefundRequestDto[];
      allowed_actions: string[];
      as_of: string;
    }>(`/api/app/purchases/${encodeURIComponent(orderId)}`, { signal });
  },

  listCustomerEntitlements(params?: { state?: string; limit?: number; offset?: number }, signal?: AbortSignal) {
    const qs = new URLSearchParams();
    if (params?.state) qs.set("state", params.state);
    if (params?.limit) qs.set("limit", String(params.limit));
    if (params?.offset) qs.set("offset", String(params.offset));
    const q = qs.toString();
    return apiFetch<{
      ok: true;
      items: EntitlementSummaryV122[];
      counts: { available: number; held: number; bound: number; closed: number };
      pagination: { limit: number; offset: number; total: number; next_cursor: string | null };
      as_of: string;
    }>(`/api/app/entitlements${q ? `?${q}` : ""}`, { signal });
  },

  getCustomerEntitlementDetail(entitlementId: string, signal?: AbortSignal) {
    return apiFetch<{
      ok: true;
      entitlement: EntitlementSummaryV122;
      order: OrderSummaryV122 | null;
      eligible_apps: Array<{ id: string; package_id: string; display_name: string; state: string; created_at: string }>;
      eligible_drafts: Array<{ id: string; application_id: string | null; app_name: string; app_package: string; version_name: string; version_code: number; plan_tier: PlanTier; created_at: string }>;
      binding_policy_notice: string;
      as_of: string;
    }>(`/api/app/entitlements/${encodeURIComponent(entitlementId)}`, { signal });
  },

  bindEntitlementToApp(
    entitlementId: string,
    payload: {
      revision: number;
      existing_campaign_id?: string;
      existing_app_id?: string;
      app_name?: string;
      app_package?: string;
      version_name?: string;
      version_code?: number;
      idempotency_key?: string;
    },
    idempotencyKey?: string
  ) {
    return apiFetch<{
      ok: true;
      idempotent_replay?: boolean;
      campaign_id: string;
      application_id: string;
      app_name: string;
      app_package: string;
      delivery_state: string;
      capacity_shortfall: boolean;
      setup_route: string;
    }>(`/api/app/entitlements/${encodeURIComponent(entitlementId)}/bind`, {
      method: "POST",
      body: payload,
      idempotencyKey
    });
  },

  previewUnboundPromo(payload: { intent_id: string; code: string }) {
    return apiFetch<{
      ok: true;
      valid: boolean;
      intent_id: string;
      promo_code_id: string;
      code_hint: string;
      plan_tier: PlanTier;
      currency: string;
      original_amount_cents: number;
      discount_pct: number;
      discount_cents: number;
      final_amount_cents: number;
      grants_instant_entitlement: boolean;
      terms_version: string;
      remaining_redemptions: number;
      expires_at: string | null;
    }>("/api/app/purchases/promo/preview", {
      method: "POST",
      body: payload
    });
  },

  redeemUnboundPromo(
    payload: {
      intent_id: string;
      code: string;
      revision: number;
      terms_version: string;
      accepted_terms: true;
      idempotency_key?: string;
    },
    idempotencyKey?: string
  ) {
    return apiFetch<{
      ok: true;
      idempotent_replay?: boolean;
      order_id: string;
      entitlement_id: string;
      code_hint: string | null;
      order: OrderSummaryV122 | null;
      entitlement: EntitlementSummaryV122 | null;
      next_url: string;
    }>("/api/app/purchases/promo/redeem", {
      method: "POST",
      body: payload,
      idempotencyKey
    });
  },

  requestOrderRefund(orderId: string, payload: { reason: string; idempotency_key?: string }, idempotencyKey?: string) {
    return apiFetch<{
      ok: true;
      idempotent_replay?: boolean;
      refund_request: OrderRefundRequestDto;
      entitlement_hold_state: string;
      message: string;
    }>(`/api/app/purchases/${encodeURIComponent(orderId)}/refund-request`, {
      method: "POST",
      body: payload,
      idempotencyKey
    });
  },

  adminReconcileOrder(payload: { order_id: string; reason: string; mode?: "reconcile" | "provider_recheck" }) {
    return apiFetch<{
      ok: true;
      repaired?: boolean;
      already_granted?: boolean;
      order_id: string;
      entitlement_id?: string;
      lifecycle_state?: string;
      provider_status?: string;
      status?: string;
    }>("/api/admin/orders/reconcile", {
      method: "POST",
      body: payload,
      includeStepUp: true
    });
  },

  adminDecideRefundRequest(payload: {
    refund_request_id: string;
    decision: "approved" | "denied";
    reason: string;
    approved_amount_cents?: number;
  }) {
    return apiFetch<{ ok: true; refund_request: OrderRefundRequestDto }>("/api/admin/refunds/decision", {
      method: "POST",
      body: payload,
      includeStepUp: true
    });
  },

  // ---------------- V12-C SEQUENTIAL HARDWARE QA ENGINE ----------------
  getAdminV12cHardwareOverview(params?: { limit?: number }, signal?: AbortSignal) {
    const qs = new URLSearchParams();
    if (params?.limit) qs.set("limit", String(params.limit));
    const q = qs.toString();
    return apiFetch<AdminV12cHardwareOverviewResponse>(
      `/api/admin/hardware-v12c/overview${q ? `?${q}` : ""}`,
      { signal }
    );
  },

  toggleV12cEngine(payload: { enabled: boolean; reason: string; drain_mode?: "cancel_active" | "drain_only" }) {
    return apiFetch<{
      ok: true;
      enabled: boolean;
      previous_enabled: boolean;
      drain_mode: string;
      drained_or_cancelled_jobs: number;
      cancelled_pending_identities: number;
    }>("/api/admin/hardware-v12c/engine-toggle", {
      method: "POST",
      body: payload,
      includeStepUp: true
    });
  },

  updateV12cConfig(payload: { qa_max_identities_limit: number; reason: string }) {
    return apiFetch<{
      ok: true;
      qa_max_identities_limit: number;
      previous_limit: number;
      qa_v12c_engine_enabled: boolean;
    }>("/api/admin/hardware-v12c/config", {
      method: "POST",
      body: payload,
      includeStepUp: true
    });
  },

  createV12cQaJob(
    payload: {
      campaign_id: string;
      release_id?: string;
      device_id?: string;
      selection_mode: "explicit_list" | "all_approved" | "single_identity";
      requested_identities?: string[];
      max_identities_limit?: number;
      allow_anonymous_smoke?: boolean;
      operation_type?: string;
    },
    idempotencyKey?: string
  ) {
    return apiFetch<{ ok: true; job: V12cQaJob; blocked?: boolean }>("/api/admin/hardware-v12c/jobs", {
      method: "POST",
      body: payload,
      includeStepUp: true,
      idempotencyKey
    });
  },

  actionV12cQaJob(
    jobId: string,
    payload: { action: "pause" | "resume" | "cancel" | "retry_eligible"; reason: string }
  ) {
    return apiFetch<{ ok: true; action: string; job: V12cQaJob }>(
      `/api/admin/hardware-v12c/jobs/${encodeURIComponent(jobId)}/action`,
      {
        method: "POST",
        body: payload,
        includeStepUp: true
      }
    );
  },

  // ---------------- V12-D / V12-E / V12-F AUTOMATION, ARTIFACTS, PLAY SYNC & WEBHOOKS ----------------
  getCampaignArtifacts(campaignId: string, kind?: string, signal?: AbortSignal) {
    const qs = new URLSearchParams();
    if (kind) qs.set("kind", kind);
    const q = qs.toString();
    return apiFetch<CampaignArtifactsResponse>(
      `/api/app/campaigns/${encodeURIComponent(campaignId)}/artifacts${q ? `?${q}` : ""}`,
      { signal }
    );
  },

  async uploadCampaignReleaseBinary(
    campaignId: string,
    file: File | Blob,
    opts?: {
      version_code?: number;
      version_name?: string;
      apk_sha256?: string;
      autoRun?: boolean;
      auto_run?: boolean;
      signal?: AbortSignal;
    }
  ): Promise<{
    ok: true;
    campaign_id: string;
    app_package: string;
    qa_triggered?: boolean;
    blocked?: boolean;
    job?: V12cQaJob;
    release: {
      id: string;
      version_code: number;
      version_name: string;
      apk_r2_key: string | null;
      apk_sha256: string | null;
      apk_size_bytes: number | null;
    };
  }> {
    const qs = new URLSearchParams();
    if (opts?.version_code !== undefined) qs.set("version_code", String(opts.version_code));
    if (opts?.version_name) qs.set("version_name", opts.version_name);
    if (opts?.autoRun || opts?.auto_run) qs.set("auto_run", "1");
    const headers: Record<string, string> = {
      Accept: "application/json",
      "Content-Type": "application/vnd.android.package-archive"
    };
    if (opts?.apk_sha256) {
      headers["X-Apk-Sha256"] = opts.apk_sha256;
    }
    const resp = await fetch(
      `/api/app/campaigns/${encodeURIComponent(campaignId)}/releases/upload-binary${qs.toString() ? `?${qs.toString()}` : ""}`,
      {
        method: "PUT",
        credentials: "same-origin",
        headers,
        body: file,
        signal: opts?.signal
      }
    );
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const errInfo = extractSafeApiError(
        resp.status,
        data,
        resp.headers.get("X-Request-Id"),
        resp.headers.get("Retry-After")
      );
      throw new ApiClientError({
        status: resp.status,
        code: errInfo.code,
        message: errInfo.message,
        requestId: errInfo.requestId,
        fieldErrors: errInfo.fieldErrors,
        retryAfterSec: errInfo.retryAfterSec
      });
    }
    return data as {
      ok: true;
      campaign_id: string;
      app_package: string;
      qa_triggered?: boolean;
      blocked?: boolean;
      job?: V12cQaJob;
      release: {
        id: string;
        version_code: number;
        version_name: string;
        apk_r2_key: string | null;
        apk_sha256: string | null;
        apk_size_bytes: number | null;
      };
    };
  },

  playAutoSyncCampaign(
    campaignId: string,
    payload: { service_account_json: string; track?: string; auto_launch?: boolean }
  ) {
    return apiFetch<{
      ok: true;
      campaign_id: string;
      app_package: string;
      track: string;
      google_group: string;
      google_groups_count: number;
      google_group_added: boolean;
      latest_version_code: number | null;
      latest_version_name: string | null;
      release_status: string;
      edit_committed: boolean;
      play_optin_url: string;
      launched: boolean;
      zero_key_retention: true;
    }>(`/api/app/campaigns/${encodeURIComponent(campaignId)}/play-auto-sync`, {
      method: "POST",
      body: payload,
      timeoutMs: 30000
    });
  },

  listCustomerWebhooks(campaignId?: string, signal?: AbortSignal) {
    const qs = campaignId ? `?campaign_id=${encodeURIComponent(campaignId)}` : "";
    return apiFetch<CustomerWebhooksListResponse>(`/api/app/webhooks${qs}`, { signal });
  },

  createCustomerWebhook(payload: {
    label: string;
    target_url: string;
    campaign_id?: string | null;
    events: string[];
  }) {
    return apiFetch<CustomerWebhookCreateResponse>("/api/app/webhooks", {
      method: "POST",
      body: payload
    });
  },

  deleteCustomerWebhook(webhookId: string) {
    return apiFetch<{ ok: true; deleted: boolean; webhook_id: string }>(
      `/api/app/webhooks/${encodeURIComponent(webhookId)}`,
      { method: "DELETE" }
    );
  },

  approveAgentDevicePairing(payload: {
    user_code: string;
    campaign_id?: string | null;
    scopes?: string[];
    label?: string;
    expires_in_days?: number;
    action?: "approve" | "deny";
  }) {
    return apiFetch<AgentPairApproveResponse>("/api/app/agent-pair/approve", {
      method: "POST",
      body: payload
    });
  },

  getCampaignIdeBundle(
    campaignId: string,
    framework: "kotlin_compose" | "android_views" | "flutter" | "react_native" = "kotlin_compose",
    signal?: AbortSignal
  ) {
    const qs = new URLSearchParams({ framework });
    return apiFetch<IdeBundleResponse>(
      `/api/app/campaigns/${encodeURIComponent(campaignId)}/ide-bundle?${qs.toString()}`,
      { signal }
    );
  },

  getCampaignProductionAnswers(campaignId: string, signal?: AbortSignal) {
    return apiFetch<ProductionAccessAnswersResponse>(
      `/api/app/campaigns/${encodeURIComponent(campaignId)}/production-answers`,
      { signal }
    );
  },

  getAdminV12dAccountPool(params?: { campaign_id?: string; status?: string }, signal?: AbortSignal) {
    const qs = new URLSearchParams();
    if (params?.campaign_id) qs.set("campaign_id", params.campaign_id);
    if (params?.status) qs.set("status", params.status);
    const q = qs.toString();
    return apiFetch<{
      ok: true;
      summary: V12dAccountPoolSummary;
      accounts: Array<Record<string, unknown>>;
    }>(`/api/admin/hardware-v12d/account-pool${q ? `?${q}` : ""}`, { signal });
  },

  getAdminV12dHotCache(params?: { device_id?: string }, signal?: AbortSignal) {
    const qs = new URLSearchParams();
    if (params?.device_id) qs.set("device_id", params.device_id);
    const q = qs.toString();
    return apiFetch<{
      ok: true;
      max_hot_cache_apps: number;
      min_free_data_storage_mb: number;
      active_cached_count: number;
      total_cache_hits: number;
      protected_resident_packages: string[];
      packages: V12dHotCachePackage[];
    }>(`/api/admin/hardware-v12d/hot-cache${q ? `?${q}` : ""}`, { signal });
  },

  // ---------------- V13 CONVERSATIONAL OPERATING WORKSPACE (W01..W14) ----------------
  getWorkspaceBootstrap(signal?: AbortSignal) {
    return apiFetch<WorkspaceBootstrapResponse>("/api/app/workspace/bootstrap", { signal });
  },

  listWorkspaceThreads(params?: { cursor?: string | null; limit?: number }, signal?: AbortSignal) {
    const qs = new URLSearchParams();
    if (params?.cursor) qs.set("cursor", params.cursor);
    if (params?.limit) qs.set("limit", String(params.limit));
    const q = qs.toString();
    return apiFetch<WorkspaceThreadsListResponse>(`/api/app/workspace/threads${q ? `?${q}` : ""}`, { signal });
  },

  getWorkspaceThreadMessages(
    threadId: string,
    params?: { before?: number | null; after?: number | null; limit?: number },
    signal?: AbortSignal
  ) {
    const qs = new URLSearchParams();
    if (params?.before !== undefined && params.before !== null) qs.set("before", String(params.before));
    if (params?.after !== undefined && params.after !== null) qs.set("after", String(params.after));
    if (params?.limit) qs.set("limit", String(params.limit));
    const q = qs.toString();
    return apiFetch<WorkspaceThreadMessagesResponse>(
      `/api/app/workspace/threads/${encodeURIComponent(threadId)}/messages${q ? `?${q}` : ""}`,
      { signal }
    );
  },

  postWorkspaceThreadMessage(
    threadId: string,
    payload: { text: string; client_message_id: string },
    idempotencyKey?: string
  ) {
    return apiFetch<WorkspacePostMessageResponse>(
      `/api/app/workspace/threads/${encodeURIComponent(threadId)}/messages`,
      {
        method: "POST",
        body: payload,
        idempotencyKey
      }
    );
  },

  getWorkspaceEvents(
    params: { after: number; limit?: number; thread_id?: string | null },
    signal?: AbortSignal
  ) {
    const qs = new URLSearchParams();
    qs.set("after", String(params.after));
    if (params.limit) qs.set("limit", String(params.limit));
    if (params.thread_id) qs.set("thread_id", params.thread_id);
    return apiFetch<WorkspaceEventsResponse>(`/api/app/workspace/events?${qs.toString()}`, { signal });
  },

  previewWorkspaceAction(payload: {
    action_id?: string;
    action_type?: string;
    entity_kind?: string;
    entity_id?: string | null;
    thread_id?: string | null;
    payload?: Record<string, unknown>;
  }) {
    return apiFetch<WorkspaceActionPreviewResponse>("/api/app/workspace/actions/preview", {
      method: "POST",
      body: payload
    });
  },

  executeWorkspaceAction(
    payload: {
      action_id?: string;
      action_type?: string;
      entity_kind?: string;
      entity_id?: string | null;
      thread_id?: string | null;
      expected_revision?: number;
      confirmed?: boolean;
      confirmation_nonce?: string | null;
      request_key?: string;
      payload?: Record<string, unknown>;
    },
    idempotencyKey?: string
  ) {
    return apiFetch<WorkspaceActionExecuteResponse>("/api/app/workspace/actions/execute", {
      method: "POST",
      body: payload,
      idempotencyKey: idempotencyKey || payload.request_key
    });
  },

  getWorkspaceActionReceipt(receiptId: string, signal?: AbortSignal) {
    return apiFetch<{ ok: true; receipt: WorkspaceActionReceipt }>(
      `/api/app/workspace/actions/${encodeURIComponent(receiptId)}`,
      { signal }
    );
  },

  markWorkspaceThreadRead(threadId: string, payload: { last_read_seq?: number; muted?: boolean }) {
    return apiFetch<{
      ok: true;
      read_state: { thread_id: string; last_read_seq: number; muted: boolean; revision: number; updated_at: string };
    }>(`/api/app/workspace/threads/${encodeURIComponent(threadId)}/read`, {
      method: "POST",
      body: payload
    });
  },

  putWorkspaceDraft(
    draftId: string,
    payload: {
      draft_type: WorkspaceDraft["draft_type"];
      thread_id?: string | null;
      safe_fields: Record<string, unknown>;
      expected_revision?: number;
    }
  ) {
    return apiFetch<{ ok: true; draft: WorkspaceDraft }>(
      `/api/app/workspace/drafts/${encodeURIComponent(draftId)}`,
      { method: "PUT", body: payload }
    );
  },

  getWorkspaceDraft(draftId: string, signal?: AbortSignal) {
    return apiFetch<{ ok: true; draft: WorkspaceDraft }>(
      `/api/app/workspace/drafts/${encodeURIComponent(draftId)}`,
      { signal }
    );
  },

  deleteWorkspaceDraft(draftId: string) {
    return apiFetch<{ ok: true; deleted: boolean; id: string }>(
      `/api/app/workspace/drafts/${encodeURIComponent(draftId)}`,
      { method: "DELETE" }
    );
  },

  patchWorkspacePreferences(payload: {
    theme?: WorkspacePreferences["theme"];
    reduced_motion?: boolean;
    inspector_open?: boolean;
    sidebar_pins?: string[];
    ai_opt_in?: boolean;
    expected_revision?: number;
  }) {
    return apiFetch<{ ok: true; preferences: WorkspacePreferences }>("/api/app/workspace/preferences", {
      method: "PATCH",
      body: payload
    });
  },

  searchWorkspace(params: { q: string; limit?: number }, signal?: AbortSignal) {
    const qs = new URLSearchParams({ q: params.q });
    if (params.limit) qs.set("limit", String(params.limit));
    return apiFetch<WorkspaceSearchResponse>(`/api/app/workspace/search?${qs.toString()}`, { signal });
  },

  async fetchArtifactBlob(artifactId: string, signal?: AbortSignal): Promise<Blob> {
    const resp = await fetch(`/api/app/artifacts/${encodeURIComponent(artifactId)}/raw`, {
      method: "GET",
      credentials: "same-origin",
      signal
    });
    if (!resp.ok) {
      let parsed: unknown = null;
      try {
        parsed = await resp.json();
      } catch {
        parsed = null;
      }
      const errInfo = extractSafeApiError(
        resp.status,
        parsed,
        resp.headers.get("X-Request-Id"),
        resp.headers.get("Retry-After")
      );
      throw new ApiClientError({
        status: resp.status,
        code: errInfo.code,
        message: errInfo.message,
        requestId: errInfo.requestId
      });
    }
    return resp.blob();
  },

  uploadCampaignReleaseBinaryWithProgress(
    campaignId: string,
    file: File | Blob,
    opts?: {
      version_code?: number;
      version_name?: string;
      apk_sha256?: string;
      autoRun?: boolean;
      auto_run?: boolean;
      signal?: AbortSignal;
      onProgress?: (loaded: number, total: number | null) => void;
    }
  ): Promise<{
    ok: true;
    campaign_id: string;
    app_package: string;
    qa_triggered?: boolean;
    blocked?: boolean;
    job?: V12cQaJob;
    release: {
      id: string;
      version_code: number;
      version_name: string;
      apk_r2_key: string | null;
      apk_sha256: string | null;
      apk_size_bytes: number | null;
    };
  }> {
    const qs = new URLSearchParams();
    if (opts?.version_code !== undefined) qs.set("version_code", String(opts.version_code));
    if (opts?.version_name) qs.set("version_name", opts.version_name);
    if (opts?.autoRun || opts?.auto_run) qs.set("auto_run", "1");
    const url = `/api/app/campaigns/${encodeURIComponent(campaignId)}/releases/upload-binary${qs.toString() ? `?${qs.toString()}` : ""}`;

    // Fallback to standard fetch in environments where XMLHttpRequest is unavailable
    if (typeof XMLHttpRequest === "undefined") {
      return apiClient.uploadCampaignReleaseBinary(campaignId, file, opts);
    }

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const internalAbort = new AbortController();
      const untrack = trackWorkspaceAbortController(internalAbort);

      const abortUpload = () => {
        try {
          xhr.abort();
        } catch {
          // ignore
        }
      };

      internalAbort.signal.addEventListener("abort", abortUpload, { once: true });
      if (opts?.signal) {
        if (opts.signal.aborted) {
          untrack();
          reject(
            new ApiClientError({
              status: 0,
              code: "UPLOAD_ABORTED",
              message: "Upload canceled before transfer.",
              requestId: "req_aborted"
            })
          );
          return;
        }
        opts.signal.addEventListener("abort", abortUpload, { once: true });
      }

      const cleanup = () => {
        untrack();
        if (opts?.signal) {
          opts.signal.removeEventListener("abort", abortUpload);
        }
      };

      xhr.open("PUT", url, true);
      xhr.withCredentials = true;
      xhr.setRequestHeader("Accept", "application/json");
      xhr.setRequestHeader("Content-Type", "application/vnd.android.package-archive");
      if (opts?.apk_sha256) {
        xhr.setRequestHeader("X-Apk-Sha256", opts.apk_sha256);
      }

      if (xhr.upload && opts?.onProgress) {
        xhr.upload.onprogress = (ev) => {
          opts.onProgress?.(ev.loaded, ev.lengthComputable && ev.total > 0 ? ev.total : null);
        };
      }

      xhr.onabort = () => {
        cleanup();
        reject(
          new ApiClientError({
            status: 0,
            code: "UPLOAD_ABORTED",
            message: "APK upload was canceled.",
            requestId: "req_aborted"
          })
        );
      };

      xhr.onerror = () => {
        cleanup();
        reject(
          new ApiClientError({
            status: 0,
            code: "NETWORK_OFFLINE",
            message: "Network interrupted while uploading APK. Check release list before retrying.",
            requestId: "req_network"
          })
        );
      };

      xhr.onload = () => {
        cleanup();
        let parsed: unknown = null;
        try {
          parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
        } catch {
          parsed = null;
        }
        if (xhr.status >= 200 && xhr.status < 300 && parsed && typeof parsed === "object") {
          resolve(
            parsed as {
              ok: true;
              campaign_id: string;
              app_package: string;
              release: {
                id: string;
                version_code: number;
                version_name: string;
                apk_r2_key: string | null;
                apk_sha256: string | null;
                apk_size_bytes: number | null;
              };
            }
          );
          return;
        }
        const errInfo = extractSafeApiError(
          xhr.status,
          parsed,
          xhr.getResponseHeader("X-Request-Id"),
          xhr.getResponseHeader("Retry-After")
        );
        reject(
          new ApiClientError({
            status: xhr.status,
            code: errInfo.code,
            message: errInfo.message,
            requestId: errInfo.requestId,
            fieldErrors: errInfo.fieldErrors,
            retryAfterSec: errInfo.retryAfterSec
          })
        );
      };

      xhr.send(file);
    });
  }
};
