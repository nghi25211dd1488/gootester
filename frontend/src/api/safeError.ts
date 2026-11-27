export interface SafeApiErrorResult {
  code: string;
  message: string;
  requestId: string;
  fieldErrors?: Record<string, string>;
  retryAfterSec?: number;
}

function isStringRecord(val: unknown): val is Record<string, string> {
  if (!val || typeof val !== "object" || Array.isArray(val)) return false;
  for (const v of Object.values(val as Record<string, unknown>)) {
    if (typeof v !== "string") return false;
  }
  return true;
}

/**
 * Pure TypeScript API error envelope parser (zero Zod runtime dependency so public
 * SEO routes never download vendor-zod or trigger CSP eval probes).
 */
export function extractSafeApiError(
  status: number,
  body: unknown,
  headerRequestId: string | null,
  retryAfterHeader: string | null
): SafeApiErrorResult {
  const fallbackId = headerRequestId || "req_unknown";
  const retryAfterSec = retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : undefined;
  const normalizedRetry = Number.isFinite(retryAfterSec) ? retryAfterSec : undefined;

  if (body && typeof body === "object" && !Array.isArray(body)) {
    const rec = body as Record<string, unknown>;
    if (rec.ok === false && rec.error && typeof rec.error === "object" && !Array.isArray(rec.error)) {
      const errObj = rec.error as Record<string, unknown>;
      if (typeof errObj.code === "string" && typeof errObj.message === "string") {
        return {
          code: errObj.code,
          message: errObj.message,
          requestId: typeof errObj.request_id === "string" && errObj.request_id ? errObj.request_id : fallbackId,
          fieldErrors: isStringRecord(errObj.field_errors) ? errObj.field_errors : undefined,
          retryAfterSec: normalizedRetry
        };
      }
    }
    if ("error" in rec && typeof rec.error === "string") {
      return {
        code: "REQUEST_FAILED",
        message: rec.error,
        requestId: fallbackId,
        retryAfterSec: normalizedRetry
      };
    }
  }

  return {
    code: status === 0 ? "NETWORK_OFFLINE" : `HTTP_${status}`,
    message:
      status === 0
        ? "Network request failed. Check your connection and try again."
        : "The request could not be completed. Check status before trying again.",
    requestId: fallbackId,
    retryAfterSec: normalizedRetry
  };
}
