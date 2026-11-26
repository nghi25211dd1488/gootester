import { z } from "zod";

export const androidPackageSchema = z
  .string()
  .trim()
  .min(5, "Package ID must be at least 5 characters (e.g. com.example.myapp).")
  .max(150, "Package ID is too long.")
  .regex(
    /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/,
    "Enter a valid Android applicationId (e.g. com.company.myapp)."
  );

export const playOptInUrlSchema = z
  .string()
  .trim()
  .url("Enter a valid HTTPS Google Play closed-testing opt-in URL.")
  .superRefine((val, ctx) => {
    try {
      const u = new URL(val);
      if (
        u.protocol === "https:" &&
        u.hostname === "play.google.com" &&
        u.pathname.toLowerCase().startsWith("/apps/internaltest/")
      ) {
        ctx.addIssue({
          code: "custom",
          message:
            "That is an Internal Testing link (/apps/internaltest/...). Internal Testing does NOT count toward Google Play's 14-day Closed Testing requirement. Create a Closed Testing track instead."
        });
        return;
      }
      const isValid =
        u.protocol === "https:" &&
        u.hostname === "play.google.com" &&
        (u.pathname.startsWith("/apps/testing/") || u.pathname.startsWith("/store/apps/details"));
      if (!isValid) {
        ctx.addIssue({
          code: "custom",
          message: "Opt-in URL must use https://play.google.com/apps/testing/<package>."
        });
      }
    } catch {
      ctx.addIssue({
        code: "custom",
        message: "Opt-in URL must use https://play.google.com/apps/testing/<package>."
      });
    }
  });

export const loginFormSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters.")
});

export const registerFormSchema = z.object({
  name: z.string().trim().min(1, "Enter your display name.").max(100, "Name is too long."),
  email: z.string().trim().email("Enter a valid email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password must be 128 characters or fewer."),
  acceptedTerms: z.literal(true, {
    error: "Confirm that you have reviewed the service terms before creating an account."
  })
});

export const campaignDraftSchema = z.object({
  app_name: z.string().trim().min(2, "App name must be at least 2 characters.").max(120),
  app_package: androidPackageSchema,
  version_name: z.string().trim().max(64).optional().default(""),
  version_code: z.coerce.number().int().positive("Version code must be a positive integer.").optional(),
  plan_tier: z.enum(["basic", "standard", "premium"]).default("standard")
});

export const purchaseIntentSchema = z.object({
  tier: z.enum(["basic", "standard", "premium"])
});

export const bindEntitlementSchema = z.object({
  app_name: z.string().trim().min(2, "App name must be at least 2 characters.").max(100),
  app_package: androidPackageSchema,
  version_name: z.string().trim().max(48).optional().default(""),
  version_code: z.coerce.number().int().positive("Version code must be a positive integer.").optional()
});

export const supportTicketCreateSchema = z.object({
  campaign_id: z.string().trim().optional().nullable(),
  order_id: z.string().trim().optional().nullable(),
  category: z.enum(["setup", "testing", "billing", "retest", "technical", "other"]),
  subject: z.string().trim().min(4, "Subject must be at least 4 characters.").max(160),
  message: z.string().trim().min(10, "Describe the issue in at least 10 characters.").max(4000)
});

export const retestRefundCreateSchema = z.object({
  request_type: z.enum(["retest", "refund"]),
  reason: z.string().trim().min(10, "Provide a clear reason (at least 10 characters).").max(2000),
  google_rejection_reason: z.string().trim().max(1000).optional().default("")
});

export const googleDecisionSchema = z.object({
  decision_state: z.enum(["not_reported", "reported_submitted", "reported_approved", "reported_rejected"]),
  google_reported_consecutive_days: z.coerce.number().int().min(0).max(365).nullable().optional(),
  notes: z.string().trim().max(2000).optional().default(""),
  evidence_ref: z.string().trim().max(240).optional().default("")
});

export const apiErrorEnvelopeSchema = z.object({
  ok: z.literal(false),
  error: z.object({
    code: z.string(),
    message: z.string(),
    request_id: z.string().optional(),
    field_errors: z.record(z.string(), z.string()).optional()
  })
});

export function extractSafeApiError(
  status: number,
  body: unknown,
  headerRequestId: string | null,
  retryAfterHeader: string | null
): { code: string; message: string; requestId: string; fieldErrors?: Record<string, string>; retryAfterSec?: number } {
  const fallbackId = headerRequestId || "req_unknown";
  const retryAfterSec = retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : undefined;
  const parsed = apiErrorEnvelopeSchema.safeParse(body);
  if (parsed.success) {
    return {
      code: parsed.data.error.code,
      message: parsed.data.error.message,
      requestId: parsed.data.error.request_id || fallbackId,
      fieldErrors: parsed.data.error.field_errors,
      retryAfterSec: Number.isFinite(retryAfterSec) ? retryAfterSec : undefined
    };
  }
  if (body && typeof body === "object" && "error" in body && typeof (body as { error: unknown }).error === "string") {
    return {
      code: "REQUEST_FAILED",
      message: (body as { error: string }).error,
      requestId: fallbackId,
      retryAfterSec: Number.isFinite(retryAfterSec) ? retryAfterSec : undefined
    };
  }
  return {
    code: status === 0 ? "NETWORK_OFFLINE" : `HTTP_${status}`,
    message:
      status === 0
        ? "Network request failed. Check your connection and try again."
        : "The request could not be completed. Check status before trying again.",
    requestId: fallbackId,
    retryAfterSec: Number.isFinite(retryAfterSec) ? retryAfterSec : undefined
  };
}
