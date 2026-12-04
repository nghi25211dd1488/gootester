import {
  ConsoleApiError,
  type AgentPairApproveResponse,
  type ApiKeyItem,
  type BundleCatalogItem,
  type BundleCheckoutResponse,
  type BundleClaimSlotResponse,
  type BundlesResponse,
  type BundleVerifyResponse,
  type CampaignArtifactsResponse,
  type CampaignDetailResponse,
  type CampaignLiveStatusResponse,
  type CampaignQaRunTriggerResponse,
  type CampaignReadinessResponse,
  type CampaignShareLinkCreateResponse,
  type CampaignShareLinksResponse,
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
  type PublicProofResponse,
  type PurchaseIntent,
  type ReadyPlanCredit,
  type ReferralClaimResponse,
  type ReferralsAndWalletResponse,
  type RetestRefundRequest,
  type SupportTicket,
  type TesterFeedbackItem,
  type UserProfile,
  type WalletLedgerEntry,
  type WalletRedeemableTier,
  type WalletRedeemPlanResponse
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
      version_name?: string;
      version_code?: number;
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
    const MULTIPART_THRESHOLD_BYTES = 64 * 1024 * 1024;
    if (file.size > MULTIPART_THRESHOLD_BYTES) {
      return (async () => {
        const initRes = await consoleFetch<{
          ok: true;
          upload_id: string;
          object_key: string;
          chunk_size_bytes: number;
          data?: { upload_id?: string; object_key?: string; chunk_size_bytes?: number };
        }>(`/api/app/campaigns/${encodeURIComponent(campaignId)}/releases/upload-multipart/init`, {
          method: "POST",
          body: {
            version_code: opts?.version_code,
            version_name: opts?.version_name,
            total_size_bytes: file.size,
            content_type: "application/vnd.android.package-archive"
          },
          signal: opts?.signal
        });
        const uploadId = initRes.upload_id || initRes.data?.upload_id || "";
        const objectKey = initRes.object_key || initRes.data?.object_key || "";
        const chunkSize = Math.max(5 * 1024 * 1024, Number(initRes.chunk_size_bytes || initRes.data?.chunk_size_bytes || 32 * 1024 * 1024));
        const parts: Array<{ part_number: number; etag: string }> = [];
        try {
          let offset = 0;
          let partNumber = 1;
          while (offset < file.size) {
            const end = Math.min(file.size, offset + chunkSize);
            const slice = file.slice(offset, end);
            const partQs = new URLSearchParams({
              upload_id: uploadId,
              object_key: objectKey,
              part_number: String(partNumber)
            });
            const partResp = await fetch(
              `/api/app/campaigns/${encodeURIComponent(campaignId)}/releases/upload-multipart/part?${partQs.toString()}`,
              {
                method: "PUT",
                credentials: "include",
                headers: {
                  Accept: "application/json",
                  "Content-Type": "application/octet-stream"
                },
                body: slice,
                signal: opts?.signal
              }
            );
            const partData = await partResp.json().catch(() => null);
            if (!partResp.ok) {
              throw extractApiError(
                partResp.status,
                partData,
                partResp.headers.get("X-Request-Id"),
                partResp.headers.get("Retry-After")
              );
            }
            const etag = partData?.etag || partData?.data?.etag || `part-${partNumber}`;
            parts.push({ part_number: partNumber, etag });
            offset = end;
            partNumber += 1;
            if (opts?.onProgress) {
              opts.onProgress(Math.min(96, Math.round((offset / file.size) * 95)));
            }
          }
          const completed = await consoleFetch<Awaited<ReturnType<typeof consoleApi.uploadReleaseBinary>>>(
            `/api/app/campaigns/${encodeURIComponent(campaignId)}/releases/upload-multipart/complete`,
            {
              method: "POST",
              body: {
                upload_id: uploadId,
                object_key: objectKey,
                parts,
                version_code: opts?.version_code,
                version_name: opts?.version_name,
                apk_sha256: opts?.apk_sha256,
                auto_run: Boolean(opts?.autoRun)
              },
              signal: opts?.signal
            }
          );
          if (opts?.onProgress) opts.onProgress(100);
          return completed;
        } catch (err) {
          if (uploadId && objectKey) {
            void consoleFetch(`/api/app/campaigns/${encodeURIComponent(campaignId)}/releases/upload-multipart/abort`, {
              method: "POST",
              body: { upload_id: uploadId, object_key: objectKey }
            }).catch(() => {});
          }
          throw err;
        }
      })();
    }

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

  getCampaignQaPool(campaignId: string, signal?: AbortSignal) {
    return consoleFetch<{
      ok: true;
      campaign_id: string;
      accounts: Array<{
        id: string;
        opaque_id: string;
        display_label: string;
        account_tier: string;
        login_recipe_mode: string;
        has_encrypted_credentials: boolean;
        status: string;
        quarantine_reason: string | null;
        successful_runs: number;
        failed_runs: number;
        last_used_at: string | null;
      }>;
      pool_health: {
        total_accounts?: number;
        available_count?: number;
        quarantined_count?: number;
      } | null;
      qa_config: {
        campaign_id: string;
        login_recipe_mode: string;
        target_accounts_per_day: number;
        android_user_id: number | null;
        allow_session_clear: number;
        daily_digest_enabled: number;
        auto_report_enabled: number;
      };
      daily_rollups: Array<{
        id: string;
        patrol_date: string;
        day_number: number;
        session_mode: string;
        outcome: string;
        accounts_planned: number;
        accounts_passed: number;
        accounts_failed: number;
        accounts_blocked: number;
        screenshots_count: number;
        ram_pss_mb: number | null;
        jank_pct: number | null;
        crash_count: number | null;
        anr_count: number | null;
        summary_note: string | null;
      }>;
    }>(`/api/app/campaigns/${encodeURIComponent(campaignId)}/qa-pool`, { signal });
  },

  provisionCampaignQaAccounts(
    campaignId: string,
    payload: {
      opaque_id?: string;
      display_label?: string;
      login_recipe_mode?: string;
      credentials?: Record<string, string>;
      accounts?: Array<{
        opaque_id: string;
        display_label?: string;
        login_recipe_mode: string;
        credentials?: Record<string, string>;
      }>;
    }
  ) {
    return consoleFetch<{
      ok: true;
      campaign_id: string;
      provisioned_count: number;
      accounts: Array<{ id: string; opaque_id: string; display_label: string; login_recipe_mode: string; status: string }>;
      errors: Array<{ opaque_id: string | null; code?: string; error?: string }>;
    }>(`/api/app/campaigns/${encodeURIComponent(campaignId)}/qa-pool`, {
      method: "POST",
      body: payload
    });
  },

  deleteCampaignQaAccount(campaignId: string, accountId: string) {
    return consoleFetch<{ ok: true; deleted: boolean; account_id: string }>(
      `/api/app/campaigns/${encodeURIComponent(campaignId)}/qa-pool/${encodeURIComponent(accountId)}`,
      { method: "DELETE" }
    );
  },

  updateCampaignQaConfig(
    campaignId: string,
    payload: {
      login_recipe_mode: string;
      target_accounts_per_day: number;
      android_user_id?: number | null;
      allow_session_clear?: boolean;
      daily_digest_enabled?: boolean;
      auto_report_enabled?: boolean;
    }
  ) {
    return consoleFetch<{
      ok: true;
      campaign_id: string;
      qa_config: {
        login_recipe_mode: string;
        target_accounts_per_day: number;
        android_user_id: number | null;
        allow_session_clear: number;
        daily_digest_enabled: number;
        auto_report_enabled: number;
      };
    }>(`/api/app/campaigns/${encodeURIComponent(campaignId)}/qa-config`, {
      method: "PUT",
      body: payload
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
  },

  // ---------------- SHAREABLE PROOF LINKS ----------------
  async getCampaignShareLinks(campaignId: string, signal?: AbortSignal): Promise<CampaignShareLinksResponse | null> {
    try {
      return await consoleFetch<CampaignShareLinksResponse>(
        `/api/app/campaigns/${encodeURIComponent(campaignId)}/share-link`,
        { signal }
      );
    } catch (err) {
      if (err instanceof ConsoleApiError && (err.status === 404 || err.status === 405)) {
        return null;
      }
      throw err;
    }
  },

  createCampaignShareLink(
    campaignId: string,
    payload: {
      label?: string;
      include_screenshots?: boolean;
      expires_in_days?: number;
      regenerate?: boolean;
    } = {}
  ): Promise<CampaignShareLinkCreateResponse> {
    return consoleFetch<CampaignShareLinkCreateResponse>(
      `/api/app/campaigns/${encodeURIComponent(campaignId)}/share-link`,
      {
        method: "POST",
        body: payload
      }
    ).then((res) => ({
      ...res,
      share_url: res.share_url || res.link?.share_url || ""
    }));
  },

  revokeCampaignShareLink(campaignId: string, linkId: string) {
    return consoleFetch<{ ok: true; revoked: true; link_id: string }>(
      `/api/app/campaigns/${encodeURIComponent(campaignId)}/share-link/${encodeURIComponent(linkId)}`,
      {
        method: "DELETE"
      }
    );
  },

  async getPublicProof(token: string, signal?: AbortSignal): Promise<PublicProofResponse | null> {
    try {
      const raw = await consoleFetch<Record<string, unknown>>(`/api/public/proof/${encodeURIComponent(token)}`, {
        signal
      });
      return normalizePublicProofResponse(raw);
    } catch (err) {
      if (err instanceof ConsoleApiError && (err.status === 404 || err.status === 405 || err.status === 410)) {
        return null;
      }
      throw err;
    }
  },

  // ---------------- REFERRALS & CREDIT WALLET ----------------
  async getReferralsAndWallet(signal?: AbortSignal): Promise<ReferralsAndWalletResponse | null> {
    try {
      const raw = await consoleFetch<Record<string, unknown>>("/api/app/referrals", { signal });
      return normalizeReferralsResponse(raw);
    } catch (err) {
      if (err instanceof ConsoleApiError && (err.status === 404 || err.status === 405)) {
        return null;
      }
      throw err;
    }
  },

  async claimReferralCode(payload: { code: string }): Promise<ReferralClaimResponse> {
    const raw = await consoleFetch<Record<string, unknown>>("/api/app/referrals/claim", {
      method: "POST",
      body: payload
    });
    const bonusCents =
      typeof raw.bonus_cents === "number"
        ? raw.bonus_cents
        : typeof raw.welcome_bonus_cents === "number"
          ? raw.welcome_bonus_cents
          : 200;
    return {
      ok: true,
      referral_code: typeof raw.referral_code === "string" ? raw.referral_code : payload.code,
      bonus_cents: bonusCents,
      wallet_balance_cents: typeof raw.wallet_balance_cents === "number" ? raw.wallet_balance_cents : bonusCents,
      message:
        typeof raw.message === "string" && raw.message.trim()
          ? raw.message
          : "Welcome credit added to your Credit Wallet."
    };
  },

  redeemWalletPlan(payload: { tier: PlanTier; idempotency_key?: string }, idempotencyKey?: string) {
    return consoleFetch<WalletRedeemPlanResponse>("/api/app/wallet/redeem-plan", {
      method: "POST",
      body: payload,
      idempotencyKey: idempotencyKey ?? payload.idempotency_key
    });
  },

  // ---------------- MULTI-APP INDIE CREDIT BUNDLES ----------------
  async getBundles(signal?: AbortSignal): Promise<BundlesResponse | null> {
    try {
      const raw = await consoleFetch<Record<string, unknown>>("/api/app/bundles", { signal });
      return normalizeBundlesResponse(raw);
    } catch (err) {
      if (err instanceof ConsoleApiError && (err.status === 404 || err.status === 405)) {
        return null;
      }
      throw err;
    }
  },

  createBundleCheckout(
    payload: { bundle_code: string; accepted_terms: true; idempotency_key?: string },
    idempotencyKey?: string
  ) {
    return consoleFetch<BundleCheckoutResponse>("/api/app/bundles/checkout", {
      method: "POST",
      body: payload,
      idempotencyKey: idempotencyKey ?? payload.idempotency_key
    });
  },

  verifyBundlePurchase(bundleId: string) {
    return consoleFetch<BundleVerifyResponse>(`/api/app/bundles/${encodeURIComponent(bundleId)}/verify`, {
      method: "POST",
      body: {}
    });
  },

  claimBundleSlot(bundleId: string, payload: { idempotency_key?: string } = {}, idempotencyKey?: string) {
    return consoleFetch<BundleClaimSlotResponse>(`/api/app/bundles/${encodeURIComponent(bundleId)}/claim-slot`, {
      method: "POST",
      body: payload,
      idempotencyKey: idempotencyKey ?? payload.idempotency_key
    });
  }
};

/* ==========================================================================
   Wave V16 Response Normalizers (supports both canonical & growth_v16 shapes)
   ========================================================================== */

function asObj(val: unknown): Record<string, unknown> {
  return val && typeof val === "object" && !Array.isArray(val) ? (val as Record<string, unknown>) : {};
}

function asNum(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function asNullableNum(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function asPlanTier(val: unknown): PlanTier {
  const s = String(val || "standard").toLowerCase();
  if (s === "basic" || s === "premium") return s;
  return "standard";
}

function normalizePublicProofResponse(raw: Record<string, unknown>): PublicProofResponse {
  const proofLink = asObj(raw.proof_link);
  const appSrc = raw.app ? asObj(raw.app) : asObj(raw.campaign);
  const readinessSrc = asObj(raw.readiness);
  const shieldSrc = asObj(readinessSrc.streak_shield);
  const coachSrc = asObj(readinessSrc.iteration_coach);
  const humanSrc = raw.human_testing ? asObj(raw.human_testing) : null;
  const qaSrc = raw.qa_summary ? asObj(raw.qa_summary) : null;
  const qaVitals = asObj(raw.qa_vitals);
  const recentRuns = Array.isArray(qaVitals.recent_runs)
    ? (qaVitals.recent_runs as Array<Record<string, unknown>>)
    : [];
  const fbSrc = asObj(raw.feedback_summary);
  const provSrc = asObj(raw.provenance);

  // Derive QA summary metrics from qa_summary or qa_vitals.recent_runs
  let qaSummary: PublicProofResponse["qa_summary"];
  if (qaSrc) {
    qaSummary = {
      verified_runs: asNum(qaSrc.verified_runs, 0),
      passed_runs: asNum(qaSrc.passed_runs, 0),
      failed_runs: asNum(qaSrc.failed_runs, 0),
      crashes_detected: asNum(qaSrc.crashes_detected, 0),
      anrs_detected: asNum(qaSrc.anrs_detected, 0),
      avg_ram_pss_mb: asNullableNum(qaSrc.avg_ram_pss_mb),
      avg_jank_pct: asNullableNum(qaSrc.avg_jank_pct)
    };
  } else {
    const passed = recentRuns.filter((r) => String(r.outcome) === "passed").length;
    const failed = recentRuns.filter((r) => String(r.outcome) === "failed").length;
    const crashes = recentRuns.reduce((sum, r) => sum + (r.crash_status === "measured" ? asNum(r.crash_count, 0) : 0), 0);
    const anrs = recentRuns.reduce((sum, r) => sum + (r.anr_status === "measured" ? asNum(r.anr_count, 0) : 0), 0);
    const ramVals = recentRuns
      .filter((r) => r.ram_status === "measured" && r.ram_pss_mb != null)
      .map((r) => asNum(r.ram_pss_mb, 0));
    const jankVals = recentRuns
      .filter((r) => r.jank_status === "measured" && r.jank_pct != null)
      .map((r) => asNum(r.jank_pct, 0));
    qaSummary = {
      verified_runs: asNum(qaVitals.verified_runs_count, recentRuns.length),
      passed_runs: passed,
      failed_runs: failed,
      crashes_detected: crashes,
      anrs_detected: anrs,
      avg_ram_pss_mb:
        ramVals.length > 0 ? Math.round((ramVals.reduce((a, b) => a + b, 0) / ramVals.length) * 10) / 10 : null,
      avg_jank_pct:
        jankVals.length > 0 ? Math.round((jankVals.reduce((a, b) => a + b, 0) / jankVals.length) * 10) / 10 : null
    };
  }

  const targetDays = asNum(humanSrc?.target_days ?? appSrc.target_days, 14);
  const totalWindowDays = asNum(appSrc.total_window_days, targetDays);
  const bufferDays = asNum(humanSrc?.buffer_days, Math.max(0, totalWindowDays - targetDays));

  const rawShots = Array.isArray(raw.screenshots) ? (raw.screenshots as Array<Record<string, unknown>>) : [];
  const screenshots = rawShots.map((s) => ({
    id: String(s.id || ""),
    case_id:
      typeof s.case_id === "string"
        ? s.case_id
        : typeof s.version_name === "string" && s.version_name
          ? `v${s.version_name}`
          : null,
    created_at: String(s.created_at || ""),
    raw_url: String(s.raw_url || s.url || "")
  }));

  const rawReleases = Array.isArray(raw.releases) ? (raw.releases as Array<Record<string, unknown>>) : [];
  const releases = rawReleases.map((r) => ({
    version_name: String(r.version_name || ""),
    version_code: asNum(r.version_code, 0),
    created_at: String(r.created_at || "")
  }));

  const bandRaw = String(readinessSrc.band || "needs_attention");
  const band: PublicProofResponse["readiness"]["band"] =
    bandRaw === "ready" || bandRaw === "on_track" ? bandRaw : "needs_attention";

  return {
    ok: true,
    token_label:
      typeof raw.token_label === "string"
        ? raw.token_label
        : typeof proofLink.label === "string"
          ? proofLink.label
          : null,
    expires_at:
      typeof raw.expires_at === "string"
        ? raw.expires_at
        : typeof proofLink.expires_at === "string"
          ? proofLink.expires_at
          : null,
    view_count: asNum(raw.view_count ?? proofLink.view_count, 0),
    generated_at: String(raw.generated_at || readinessSrc.as_of || proofLink.last_viewed_at || new Date().toISOString()),
    app: {
      app_name: String(appSrc.app_name || "Android App"),
      app_package: String(appSrc.app_package || ""),
      plan_tier: asPlanTier(appSrc.plan_tier),
      version_name: typeof appSrc.version_name === "string" ? appSrc.version_name : null,
      version_code: asNullableNum(appSrc.version_code),
      service_state: String(appSrc.service_state || appSrc.campaign_status || "active_testing")
    },
    readiness: {
      score: asNum(readinessSrc.score, 0),
      band,
      signals: Array.isArray(readinessSrc.signals)
        ? (readinessSrc.signals as PublicProofResponse["readiness"]["signals"])
        : [],
      streak_shield: {
        status:
          shieldSrc.status === "protected" || shieldSrc.status === "standby_ready" ? shieldSrc.status : "attention",
        floor_testers: asNum(shieldSrc.floor_testers, 12),
        target_testers: asNum(shieldSrc.target_testers, 12),
        active_testers: asNum(shieldSrc.active_testers, 0),
        opted_in_testers: asNum(shieldSrc.opted_in_testers, 0),
        buffer_above_floor: asNum(shieldSrc.buffer_above_floor, 0),
        dropped_count: asNum(shieldSrc.dropped_count, 0),
        auto_replaced_count: asNum(shieldSrc.auto_replaced_count, 0),
        unreplaced_dropouts: asNum(shieldSrc.unreplaced_dropouts, 0),
        standby_pool_available: asNum(shieldSrc.standby_pool_available, 0),
        last_replacement_at: typeof shieldSrc.last_replacement_at === "string" ? shieldSrc.last_replacement_at : null
      },
      iteration_coach: {
        releases_count: asNum(coachSrc.releases_count, releases.length),
        recommended_min_releases: asNum(coachSrc.recommended_min_releases, 2),
        latest_version_label: typeof coachSrc.latest_version_label === "string" ? coachSrc.latest_version_label : null,
        needs_iteration_update: Boolean(coachSrc.needs_iteration_update),
        advice: typeof coachSrc.advice === "string" ? coachSrc.advice : ""
      }
    },
    human_testing: {
      target_testers: asNum(humanSrc?.target_testers ?? shieldSrc.target_testers, 12),
      assigned_count: asNum(humanSrc?.assigned_count ?? shieldSrc.active_testers, 0),
      opted_in_count: asNum(humanSrc?.opted_in_count ?? shieldSrc.opted_in_testers ?? shieldSrc.active_testers, 0),
      elapsed_days: asNum(humanSrc?.elapsed_days ?? appSrc.elapsed_days, 0),
      target_days: targetDays,
      buffer_days: bufferDays
    },
    qa_summary: qaSummary,
    releases,
    feedback_summary: {
      total: asNum(fbSrc.total ?? fbSrc.total_count, 0),
      resolved: asNum(fbSrc.resolved ?? fbSrc.resolved_count, 0),
      open: asNum(fbSrc.open ?? fbSrc.open_count, 0)
    },
    screenshots,
    provenance: {
      source: typeof provSrc.source === "string" ? provSrc.source : "gootester_public_proof_v16",
      automated_runs_count_as_human_testers: false,
      production_approval_guaranteed: false,
      pii_redacted: true
    }
  };
}

function normalizeReferralsResponse(raw: Record<string, unknown>): ReferralsAndWalletResponse {
  const walletSrc = asObj(raw.wallet);
  const statsSrc = asObj(raw.stats);
  const rewardModel = asObj(raw.reward_model);
  const referredByObj = raw.referred_by && typeof raw.referred_by === "object" ? asObj(raw.referred_by) : null;

  const balanceCents = asNum(walletSrc.balance_cents ?? raw.balance_cents, 0);
  const rawTiers = Array.isArray(walletSrc.redeemable_tiers)
    ? walletSrc.redeemable_tiers
    : Array.isArray(raw.redeemable_tiers)
      ? raw.redeemable_tiers
      : [];
  const redeemableTiers: WalletRedeemableTier[] = (rawTiers as Array<Record<string, unknown>>).map((t) => {
    const amountCents = asNum(t.amount_cents, 0);
    return {
      tier: asPlanTier(t.tier),
      name: typeof t.name === "string" ? t.name : String(t.tier || "Standard"),
      amount_cents: amountCents,
      affordable: typeof t.affordable === "boolean" ? t.affordable : balanceCents >= amountCents
    };
  });

  const rawEntries = Array.isArray(raw.recent_entries)
    ? raw.recent_entries
    : Array.isArray(raw.ledger)
      ? raw.ledger
      : [];
  const recentEntries: WalletLedgerEntry[] = (rawEntries as Array<Record<string, unknown>>).map((e) => ({
    id: String(e.id || ""),
    delta_cents: asNum(e.delta_cents, 0),
    entry_type: String(e.entry_type || "credit"),
    note: typeof e.note === "string" ? e.note : null,
    created_at: String(e.created_at || "")
  }));

  return {
    ok: true,
    referral_code: String(raw.referral_code || ""),
    share_url: String(raw.share_url || ""),
    reward_amount_cents: asNum(raw.reward_amount_cents ?? rewardModel.give_cents ?? rewardModel.get_cents, 200),
    stats: {
      total_referrals: asNum(statsSrc.total_referrals, 0),
      rewarded_referrals: asNum(statsSrc.rewarded_referrals, 0),
      pending_referrals: asNum(statsSrc.pending_referrals, 0)
    },
    referred_by_code:
      typeof raw.referred_by_code === "string"
        ? raw.referred_by_code
        : referredByObj && typeof referredByObj.code === "string"
          ? referredByObj.code
          : null,
    can_claim_referral: Boolean(raw.can_claim_referral),
    wallet: {
      balance_cents: balanceCents,
      total_earned_cents: asNum(walletSrc.total_earned_cents ?? raw.total_earned_cents, 0),
      total_spent_cents: asNum(walletSrc.total_spent_cents ?? raw.total_spent_cents, 0),
      currency: String(walletSrc.currency || rewardModel.currency || "USD").toUpperCase(),
      redeemable_tiers: redeemableTiers
    },
    recent_entries: recentEntries
  };
}

function normalizeBundlesResponse(raw: Record<string, unknown>): BundlesResponse {
  const rawCatalog = Array.isArray(raw.catalog) ? (raw.catalog as Array<Record<string, unknown>>) : [];
  const catalog: BundleCatalogItem[] = rawCatalog.map((b) => {
    const packSize: 3 | 5 = asNum(b.pack_size ?? b.total_slots, 3) >= 5 ? 5 : 3;
    const bonusPct: 15 | 20 = asNum(b.bonus_pct ?? b.discount_pct, packSize === 5 ? 20 : 15) >= 20 ? 20 : 15;
    const totalAmountCents = asNum(b.total_amount_cents, 0);
    const walletBonusCents = asNum(b.wallet_bonus_cents, 0);
    const unitPriceCents = asNum(b.unit_price_cents, Math.round(totalAmountCents / packSize));
    const effectivePerAppCents =
      typeof b.effective_per_app_cents === "number"
        ? b.effective_per_app_cents
        : Math.max(0, Math.round((totalAmountCents - walletBonusCents) / packSize));
    const code = String(b.bundle_code || "");
    const highlightBadge =
      b.highlight_badge !== undefined
        ? typeof b.highlight_badge === "string"
          ? b.highlight_badge
          : null
        : code === "pack_5_standard"
          ? "Best Value"
          : null;

    return {
      bundle_code: code,
      pack_size: packSize,
      plan_tier: asPlanTier(b.plan_tier),
      name: String(b.name || code),
      unit_price_cents: unitPriceCents,
      total_amount_cents: totalAmountCents,
      bonus_pct: bonusPct,
      wallet_bonus_cents: walletBonusCents,
      effective_per_app_cents: effectivePerAppCents,
      currency: String(b.currency || "USD").toUpperCase(),
      highlight_badge: highlightBadge
    };
  });

  const owned = Array.isArray(raw.owned_bundles)
    ? (raw.owned_bundles as BundlesResponse["owned_bundles"])
    : Array.isArray(raw.bundles)
      ? (raw.bundles as BundlesResponse["owned_bundles"])
      : [];

  return {
    ok: true,
    catalog,
    owned_bundles: owned,
    wallet_balance_cents: asNum(raw.wallet_balance_cents, 0)
  };
}
