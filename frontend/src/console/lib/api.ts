import {
  ConsoleApiError,
  type AgentPairApproveResponse,
  type ApiKeyItem,
  type CampaignArtifactsResponse,
  type CampaignDetailResponse,
  type CampaignLiveStatusResponse,
  type CampaignQaRunTriggerResponse,
  type CampaignReadinessResponse,
  type CampaignTesterBrief,
  type CustomerOverviewResponse,
  type CustomerPlansResponse,
  type CustomerWebhookCreateResponse,
  type CustomerWebhooksListResponse,
  type IdeBundleResponse,
  type OrderRefundRequest,
  type OrderSummary,
  type PlanTier,
  type ProductionAccessAnswersResponse,
  type PurchaseIntent,
  type ReadyPlanCredit,
  type RetestRefundRequest,
  type SupportTicket,
  type TesterFeedbackItem,
  type UserProfile
} from "./types";

const trackedObjectUrls = new Set<string>();

export function createTrackedObjectUrl(blob: Blob): string {
  const url = URL.createObjectURL(blob);
  trackedObjectUrls.add(url);
  return url;
}

export function revokeTrackedObjectUrl(url: string | null | undefined): void {
  if (!url) return;
  trackedObjectUrls.delete(url);
  try {
    URL.revokeObjectURL(url);
  } catch {
    // ignore
  }
}

export function revokeAllTrackedObjectUrls(): void {
  for (const url of trackedObjectUrls) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  }
  trackedObjectUrls.clear();
}

function extractApiError(
  status: number,
  body: unknown,
  headerRequestId: string | null,
  retryAfterHeader: string | null
): ConsoleApiError {
  const fallbackId = headerRequestId || "req_unknown";
  const retryNum = retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : Number.NaN;
  const retryAfterSec = Number.isFinite(retryNum) ? retryNum : undefined;

  if (body && typeof body === "object") {
    const obj = body as Record<string, unknown>;
    if (obj.error && typeof obj.error === "object") {
      const errObj = obj.error as Record<string, unknown>;
      const code = typeof errObj.code === "string" ? errObj.code : `HTTP_${status}`;
      const message =
        typeof errObj.message === "string" && errObj.message.trim()
          ? errObj.message.trim()
          : "The request could not be completed. Please try again.";
      const requestId = typeof errObj.request_id === "string" ? errObj.request_id : fallbackId;
      const fieldErrors =
        errObj.field_errors && typeof errObj.field_errors === "object"
          ? (errObj.field_errors as Record<string, string>)
          : undefined;
      return new ConsoleApiError({ status, code, message, requestId, fieldErrors, retryAfterSec });
    }
    if (typeof obj.error === "string" && obj.error.trim()) {
      return new ConsoleApiError({
        status,
        code: typeof obj.code === "string" ? obj.code : `HTTP_${status}`,
        message: obj.error.trim(),
        requestId: fallbackId,
        retryAfterSec
      });
    }
    if (typeof obj.message === "string" && obj.message.trim()) {
      return new ConsoleApiError({
        status,
        code: typeof obj.code === "string" ? obj.code : `HTTP_${status}`,
        message: obj.message.trim(),
        requestId: fallbackId,
        retryAfterSec
      });
    }
  }

  return new ConsoleApiError({
    status,
    code: status === 0 ? "NETWORK_OFFLINE" : `HTTP_${status}`,
    message:
      status === 0
        ? "Unable to reach the server. Check your connection and try again."
        : "The request could not be completed. Please try again.",
    requestId: fallbackId,
    retryAfterSec
  });
}

interface FetchOpts {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
  idempotencyKey?: string;
  timeoutMs?: number;
}

async function consoleFetch<T>(path: string, opts: FetchOpts = {}): Promise<T> {
  const { method = "GET", body, signal, idempotencyKey, timeoutMs = 20000 } = opts;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();

  if (signal) {
    if (signal.aborted) {
      clearTimeout(timer);
      throw new ConsoleApiError({
        status: 0,
        code: "REQUEST_ABORTED",
        message: "Request was canceled.",
        requestId: "req_aborted"
      });
    }
    signal.addEventListener("abort", onExternalAbort, { once: true });
  }

  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (idempotencyKey) {
    headers["Idempotency-Key"] = idempotencyKey;
  }

  try {
    const resp = await fetch(path, {
      method,
      credentials: "include",
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal
    });

    const headerRequestId = resp.headers.get("X-Request-Id");
    const retryAfter = resp.headers.get("Retry-After");

    if (resp.status === 204) {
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
      throw extractApiError(resp.status, parsed, headerRequestId, retryAfter);
    }

    if (parsed === null) {
      throw new ConsoleApiError({
        status: resp.status,
        code: "INVALID_RESPONSE",
        message: "Server returned an unexpected response.",
        requestId: headerRequestId || "req_invalid"
      });
    }

    return parsed as T;
  } catch (err) {
    if (err instanceof ConsoleApiError) throw err;
    const isAbort = err instanceof DOMException && err.name === "AbortError";
    throw new ConsoleApiError({
      status: 0,
      code: isAbort ? "REQUEST_TIMEOUT" : "NETWORK_OFFLINE",
      message: isAbort
        ? "The request timed out. Please check status before trying again."
        : "Unable to reach the server. Check your connection and retry.",
      requestId: "req_network"
    });
  } finally {
    clearTimeout(timer);
    if (signal) {
      signal.removeEventListener("abort", onExternalAbort);
    }
  }
}

export const consoleApi = {
  // ---------------- AUTH ----------------
  getMe(signal?: AbortSignal) {
    return consoleFetch<{ ok: true; authenticated: boolean; user: UserProfile | null }>("/api/auth/me?soft=1", {
      signal
    });
  },

  logout() {
    return consoleFetch<{ ok: true }>("/api/auth/logout", { method: "POST" });
  },

  logoutAll() {
    return consoleFetch<{ ok: true }>("/api/auth/logout-all", { method: "POST" });
  },

  unlinkIdentity(identityId: string) {
    return consoleFetch<{ ok: true }>("/api/auth/identities/unlink", {
      method: "POST",
      body: { identity_id: identityId }
    });
  },

  // ---------------- OVERVIEW, PLANS & READY CREDITS ----------------
  getOverview(signal?: AbortSignal) {
    return consoleFetch<CustomerOverviewResponse>("/api/app/overview", { signal });
  },

  getPlans(signal?: AbortSignal) {
    return consoleFetch<CustomerPlansResponse>("/api/app/plans", { signal });
  },

  listReadyPlans(signal?: AbortSignal) {
    return consoleFetch<{
      ok: true;
      items: ReadyPlanCredit[];
      counts: { available: number; held: number; bound: number; closed: number };
      as_of: string;
    }>("/api/app/entitlements", { signal });
  },

  getReadyPlanDetail(id: string, signal?: AbortSignal) {
    return consoleFetch<{
      ok: true;
      entitlement: ReadyPlanCredit;
      order: OrderSummary | null;
      eligible_apps: Array<{ id: string; package_id: string; display_name: string; state: string; created_at: string }>;
      eligible_drafts: Array<{
        id: string;
        application_id: string | null;
        app_name: string;
        app_package: string;
        version_name: string;
        version_code: number;
        plan_tier: PlanTier;
        created_at: string;
      }>;
      binding_policy_notice: string;
      as_of: string;
    }>(`/api/app/entitlements/${encodeURIComponent(id)}`, { signal });
  },

  // ---------------- COMMERCE & BILLING ----------------
  createPurchaseIntent(payload: { tier: PlanTier; quote_id?: string; terms_version?: string }) {
    return consoleFetch<{ ok: true; intent: PurchaseIntent }>("/api/app/purchase-intents", {
      method: "POST",
      body: payload
    });
  },

  getPurchaseIntent(intentId: string, signal?: AbortSignal) {
    return consoleFetch<{ ok: true; intent: PurchaseIntent; order: OrderSummary | null }>(
      `/api/app/purchase-intents/${encodeURIComponent(intentId)}`,
      { signal }
    );
  },

  previewPromo(payload: { intent_id: string; code: string }) {
    return consoleFetch<{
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

  redeemPromo(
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
    return consoleFetch<{
      ok: true;
      idempotent_replay?: boolean;
      order_id: string;
      entitlement_id: string;
      code_hint: string | null;
      order: OrderSummary | null;
      entitlement: ReadyPlanCredit | null;
      next_url: string;
    }>("/api/app/purchases/promo/redeem", {
      method: "POST",
      body: payload,
      idempotencyKey
    });
  },

  createCheckout(
    payload: {
      intent_id: string;
      revision: number;
      terms_version: string;
      accepted_terms: true;
      idempotency_key?: string;
    },
    idempotencyKey?: string
  ) {
    return consoleFetch<{
      ok: true;
      idempotent_replay?: boolean;
      order_id: string;
      order: OrderSummary;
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
    return consoleFetch<{
      ok: true;
      verified: boolean;
      payment_verified: boolean;
      grant_ready: boolean;
      fulfillment_state: string;
      order: OrderSummary;
      entitlement: ReadyPlanCredit | null;
      next_action: { kind: string; label: string; href: string; enabled: boolean };
    }>(`/api/app/purchases/${encodeURIComponent(orderId)}/verify`, {
      method: "POST",
      body: {}
    });
  },

  verifyDodoCheckout(payload: { order_id?: string; session_id?: string; payment_id?: string }) {
    return consoleFetch<{
      ok: true;
      order_id?: string;
      status: string;
      lifecycle_state: string;
      review_reason?: string | null;
      campaign_id?: string;
      entitlement_id?: string | null;
    }>("/api/app/checkout/verify", {
      method: "POST",
      body: payload
    });
  },

  cancelPurchase(orderId: string) {
    return consoleFetch<{ ok: true; order_id?: string; status?: string; order?: OrderSummary }>(
      `/api/app/purchases/${encodeURIComponent(orderId)}/cancel`,
      { method: "POST", body: {} }
    );
  },

  listPurchases(signal?: AbortSignal) {
    return consoleFetch<{
      ok: true;
      items: OrderSummary[];
      available_entitlements: ReadyPlanCredit[];
      pagination: { limit: number; offset: number; total: number; next_cursor: string | null };
      as_of: string;
    }>("/api/app/purchases?limit=50", { signal });
  },

  getPurchaseDetail(orderId: string, signal?: AbortSignal) {
    return consoleFetch<{
      ok: true;
      order: OrderSummary;
      entitlement: ReadyPlanCredit | null;
      binding: { id: string; entitlement_id: string; campaign_id: string; application_id: string | null; bound_at: string } | null;
      settlement_receipt: {
        id: string;
        source_type: string;
        provider: string;
        environment: string;
        amount_cents: number;
        currency: string;
        settled_at: string;
      } | null;
      refund_requests: OrderRefundRequest[];
      allowed_actions: string[];
      as_of: string;
    }>(`/api/app/purchases/${encodeURIComponent(orderId)}`, { signal });
  },

  requestOrderRefund(orderId: string, payload: { reason: string; idempotency_key?: string }, idempotencyKey?: string) {
    return consoleFetch<{
      ok: true;
      idempotent_replay?: boolean;
      refund_request: OrderRefundRequest;
      entitlement_hold_state: string;
      message: string;
    }>(`/api/app/purchases/${encodeURIComponent(orderId)}/refund-request`, {
      method: "POST",
      body: payload,
      idempotencyKey
    });
  },

  // ---------------- SETUP & CAMPAIGNS ----------------
  bindPlanToApp(
    planCreditId: string,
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
    return consoleFetch<{
      ok: true;
      idempotent_replay?: boolean;
      campaign_id: string;
      application_id: string;
      app_name: string;
      app_package: string;
      delivery_state: string;
      capacity_shortfall: boolean;
      setup_route: string;
    }>(`/api/app/entitlements/${encodeURIComponent(planCreditId)}/bind`, {
      method: "POST",
      body: payload,
      idempotencyKey
    });
  },

  runPreflight(payload: { campaign_id: string; play_optin_url: string }) {
    return consoleFetch<{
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
      group_confirmed?: boolean;
      countries_saved_attested?: boolean;
      target_countries?: string[];
    },
    idempotencyKey?: string
  ) {
    return consoleFetch<{ ok: true; campaign_id: string; status: string; job_id?: string }>("/api/app/launch", {
      method: "POST",
      body: payload,
      idempotencyKey
    });
  },

  getCampaignDetail(campaignId: string, signal?: AbortSignal) {
    return consoleFetch<CampaignDetailResponse>(`/api/app/campaigns/${encodeURIComponent(campaignId)}/detail`, {
      signal
    });
  },

  async getCampaignLiveStatus(campaignId: string, signal?: AbortSignal): Promise<CampaignLiveStatusResponse | null> {
    try {
      return await consoleFetch<CampaignLiveStatusResponse>(
        `/api/app/campaigns/${encodeURIComponent(campaignId)}/live-status`,
        { signal }
      );
    } catch (err) {
      if (err instanceof ConsoleApiError && (err.status === 404 || err.status === 405)) {
        return null;
      }
      throw err;
    }
  },

  async getCampaignReadiness(campaignId: string, signal?: AbortSignal): Promise<CampaignReadinessResponse | null> {
    try {
      return await consoleFetch<CampaignReadinessResponse>(
        `/api/app/campaigns/${encodeURIComponent(campaignId)}/readiness`,
        { signal }
      );
    } catch (err) {
      if (err instanceof ConsoleApiError && (err.status === 404 || err.status === 405)) {
        return null;
      }
      throw err;
    }
  },

  triggerCampaignQaRun(campaignId: string) {
    return consoleFetch<CampaignQaRunTriggerResponse>(
      `/api/app/campaigns/${encodeURIComponent(campaignId)}/qa-run`,
      { method: "POST", body: {} }
    );
  },

  getTesterBrief(campaignId: string, signal?: AbortSignal) {
    return consoleFetch<{
      ok: true;
      campaign_id?: string;
      tester_brief?: CampaignTesterBrief | null;
      brief?: CampaignTesterBrief | null;
    }>(`/api/app/campaigns/${encodeURIComponent(campaignId)}/tester-brief`, { signal });
  },

  async saveTesterBrief(campaignId: string, payload: CampaignTesterBrief) {
    const path = `/api/app/campaigns/${encodeURIComponent(campaignId)}/tester-brief`;
    try {
      return await consoleFetch<{
        ok: true;
        campaign_id?: string;
        tester_brief?: CampaignTesterBrief;
        brief?: CampaignTesterBrief;
      }>(path, { method: "POST", body: payload });
    } catch (err) {
      if (err instanceof ConsoleApiError && err.status === 405) {
        return consoleFetch<{
          ok: true;
          campaign_id?: string;
          tester_brief?: CampaignTesterBrief;
          brief?: CampaignTesterBrief;
        }>(path, { method: "PUT", body: payload });
      }
      throw err;
    }
  },

  getFeedback(campaignId: string, signal?: AbortSignal) {
    return consoleFetch<{ ok: true; items: TesterFeedbackItem[]; campaign_id: string }>(
      `/api/app/campaigns/${encodeURIComponent(campaignId)}/feedback`,
      { signal }
    );
  },

  updateFeedback(
    campaignId: string,
    payload: { feedback_id: string; status: "acknowledged" | "resolved"; customer_note?: string }
  ) {
    return consoleFetch<{ ok: true; feedback: TesterFeedbackItem }>(
      `/api/app/campaigns/${encodeURIComponent(campaignId)}/feedback`,
      { method: "POST", body: payload }
    );
  },

  getProductionAnswers(campaignId: string, signal?: AbortSignal) {
    return consoleFetch<ProductionAccessAnswersResponse>(
      `/api/app/campaigns/${encodeURIComponent(campaignId)}/production-answers`,
      { signal }
    );
  },

  reportProductionStatus(
    campaignId: string,
    payload: {
      decision_state: "not_reported" | "reported_submitted" | "reported_approved" | "reported_rejected";
      google_reported_consecutive_days?: number | null;
      notes?: string;
      evidence_ref?: string;
    }
  ) {
    return consoleFetch<{ ok: true; decision: Record<string, unknown> }>(
      `/api/app/campaigns/${encodeURIComponent(campaignId)}/production-status`,
      { method: "POST", body: payload }
    );
  },

  getRetestRefunds(campaignId: string, signal?: AbortSignal) {
    return consoleFetch<{
      ok: true;
      items: RetestRefundRequest[];
      policy_version: string;
      owner_approved_policy: boolean;
      eligibility_summary: string;
    }>(`/api/app/campaigns/${encodeURIComponent(campaignId)}/retest-refund`, { signal });
  },

  submitRetestRefund(
    campaignId: string,
    payload: { request_type: "retest" | "refund"; reason: string; google_rejection_reason?: string },
    idempotencyKey?: string
  ) {
    return consoleFetch<{ ok: true; request: RetestRefundRequest }>(
      `/api/app/campaigns/${encodeURIComponent(campaignId)}/retest-refund`,
      { method: "POST", body: payload, idempotencyKey }
    );
  },

  getArtifacts(campaignId: string, kind?: string, signal?: AbortSignal) {
    const qs = kind ? `?kind=${encodeURIComponent(kind)}` : "";
    return consoleFetch<CampaignArtifactsResponse>(
      `/api/app/campaigns/${encodeURIComponent(campaignId)}/artifacts${qs}`,
      { signal }
    );
  },

  async fetchArtifactBlob(artifactId: string, signal?: AbortSignal): Promise<Blob> {
    const resp = await fetch(`/api/app/artifacts/${encodeURIComponent(artifactId)}/raw`, {
      method: "GET",
      credentials: "include",
      signal
    });
    if (!resp.ok) {
      let parsed: unknown = null;
      try {
        parsed = await resp.json();
      } catch {
        parsed = null;
      }
      throw extractApiError(resp.status, parsed, resp.headers.get("X-Request-Id"), resp.headers.get("Retry-After"));
    }
    return resp.blob();
  },

  uploadReleaseBinary(
    campaignId: string,
    file: File | Blob,
    opts?: {
      version_code?: number;
      version_name?: string;
      apk_sha256?: string;
      autoRun?: boolean;
      signal?: AbortSignal;
      onProgress?: (pct: number) => void;
    }
  ): Promise<{
    ok: true;
    campaign_id: string;
    app_package: string;
    qa_triggered?: boolean;
    release: {
      id: string;
      version_code: number;
      version_name: string;
      apk_size_bytes: number | null;
    };
  }> {
    const qs = new URLSearchParams();
    if (opts?.version_code !== undefined) qs.set("version_code", String(opts.version_code));
    if (opts?.version_name) qs.set("version_name", opts.version_name);
    if (opts?.autoRun) qs.set("auto_run", "1");
    const url = `/api/app/campaigns/${encodeURIComponent(campaignId)}/releases/upload-binary${qs.toString() ? `?${qs.toString()}` : ""}`;

    if (typeof XMLHttpRequest === "undefined") {
      const headers: Record<string, string> = {
        Accept: "application/json",
        "Content-Type": "application/vnd.android.package-archive"
      };
      if (opts?.apk_sha256) headers["X-Apk-Sha256"] = opts.apk_sha256;
      return fetch(url, {
        method: "PUT",
        credentials: "include",
        headers,
        body: file,
        signal: opts?.signal
      }).then(async (resp) => {
        const data = await resp.json().catch(() => null);
        if (!resp.ok) {
          throw extractApiError(resp.status, data, resp.headers.get("X-Request-Id"), resp.headers.get("Retry-After"));
        }
        return data;
      });
    }

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const onAbort = () => {
        try {
          xhr.abort();
        } catch {
          // ignore
        }
      };

      if (opts?.signal) {
        if (opts.signal.aborted) {
          reject(
            new ConsoleApiError({
              status: 0,
              code: "UPLOAD_ABORTED",
              message: "Upload was canceled.",
              requestId: "req_aborted"
            })
          );
          return;
        }
        opts.signal.addEventListener("abort", onAbort, { once: true });
      }

      const cleanup = () => {
        if (opts?.signal) opts.signal.removeEventListener("abort", onAbort);
      };

      xhr.open("PUT", url, true);
      xhr.withCredentials = true;
      xhr.setRequestHeader("Accept", "application/json");
      xhr.setRequestHeader("Content-Type", "application/vnd.android.package-archive");
      if (opts?.apk_sha256) xhr.setRequestHeader("X-Apk-Sha256", opts.apk_sha256);

      if (xhr.upload && opts?.onProgress) {
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable && ev.total > 0) {
            opts.onProgress?.(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
          }
        };
      }

      xhr.onabort = () => {
        cleanup();
        reject(
          new ConsoleApiError({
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
          new ConsoleApiError({
            status: 0,
            code: "NETWORK_OFFLINE",
            message: "Network interrupted while uploading your build. Please try again.",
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
          resolve(parsed as Awaited<ReturnType<typeof consoleApi.uploadReleaseBinary>>);
          return;
        }
        reject(
          extractApiError(
            xhr.status,
            parsed,
            xhr.getResponseHeader("X-Request-Id"),
            xhr.getResponseHeader("Retry-After")
          )
        );
      };

      xhr.send(file);
    });
  },

  playAutoSync(campaignId: string, payload: { service_account_json: string; track?: string; auto_launch?: boolean }) {
    return consoleFetch<{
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

  getIdeBundle(
    campaignId: string,
    framework: "kotlin_compose" | "android_views" | "flutter" | "react_native" = "kotlin_compose",
    signal?: AbortSignal
  ) {
    return consoleFetch<IdeBundleResponse>(
      `/api/app/campaigns/${encodeURIComponent(campaignId)}/ide-bundle?framework=${encodeURIComponent(framework)}`,
      { signal }
    );
  },

  // ---------------- SUPPORT & SETTINGS ----------------
  getSupportTickets(signal?: AbortSignal) {
    return consoleFetch<{ ok: true; items: SupportTicket[]; support_email: string }>("/api/app/support", { signal });
  },

  createSupportTicket(payload: {
    campaign_id?: string | null;
    order_id?: string | null;
    category: string;
    subject: string;
    message: string;
  }) {
    return consoleFetch<{ ok: true; ticket: SupportTicket }>("/api/app/support", {
      method: "POST",
      body: { action: "create", ...payload }
    });
  },

  replySupportTicket(payload: { ticket_id: string; message: string }) {
    return consoleFetch<{ ok: true; ticket: SupportTicket }>("/api/app/support", {
      method: "POST",
      body: { action: "reply", ...payload }
    });
  },

  async updateAccountProfile(payload: { name: string }) {
    try {
      return await consoleFetch<{ ok: true; user: UserProfile }>("/api/app/account", {
        method: "POST",
        body: payload
      });
    } catch (err) {
      if (err instanceof ConsoleApiError && err.status === 405) {
        return consoleFetch<{ ok: true; user: UserProfile }>("/api/app/account", {
          method: "PATCH",
          body: payload
        });
      }
      throw err;
    }
  },

  async listApiKeys(signal?: AbortSignal): Promise<{ ok: true; items: ApiKeyItem[] }> {
    try {
      const res = await consoleFetch<{ ok: true; items?: ApiKeyItem[]; api_keys?: ApiKeyItem[] }>("/api/app/api-keys", {
        signal
      });
      return { ok: true, items: res.items ?? res.api_keys ?? [] };
    } catch (err) {
      if (err instanceof ConsoleApiError && (err.status === 405 || err.status === 404)) {
        const dash = await consoleFetch<{ ok: true; api_keys?: ApiKeyItem[] }>("/api/app/dashboard?limit=1", {
          signal
        });
        return { ok: true, items: dash.api_keys ?? [] };
      }
      throw err;
    }
  },

  createApiKey(payload: { label: string; scopes: string[]; campaign_id?: string | null; expires_in_days?: number }) {
    return consoleFetch<{ ok: true; api_key: ApiKeyItem; raw_key: string }>("/api/app/api-keys", {
      method: "POST",
      body: payload
    });
  },

  revokeApiKey(keyId: string) {
    return consoleFetch<{ ok: true }>(`/api/app/api-keys?id=${encodeURIComponent(keyId)}`, { method: "DELETE" });
  },

  listWebhooks(campaignId?: string, signal?: AbortSignal) {
    const qs = campaignId ? `?campaign_id=${encodeURIComponent(campaignId)}` : "";
    return consoleFetch<CustomerWebhooksListResponse>(`/api/app/webhooks${qs}`, { signal });
  },

  createWebhook(payload: { label: string; target_url: string; campaign_id?: string | null; events: string[] }) {
    return consoleFetch<CustomerWebhookCreateResponse>("/api/app/webhooks", {
      method: "POST",
      body: payload
    });
  },

  deleteWebhook(webhookId: string) {
    return consoleFetch<{ ok: true; deleted: boolean; webhook_id: string }>(
      `/api/app/webhooks/${encodeURIComponent(webhookId)}`,
      { method: "DELETE" }
    );
  },

  approveDevicePairing(payload: {
    user_code: string;
    campaign_id?: string | null;
    scopes?: string[];
    label?: string;
    expires_in_days?: number;
    action?: "approve" | "deny";
  }) {
    return consoleFetch<AgentPairApproveResponse>("/api/app/agent-pair/approve", {
      method: "POST",
      body: payload
    });
  }
};
