import { ApiClientError } from "../../api/types";
import type { SemanticTone } from "../../design/tokens";
import { safeExternalHref } from "../../design/tokens";

export const APPROVED_OPS_EXTERNAL_HOSTS = [
  "play.google.com",
  "groups.google.com",
  "support.google.com"
] as const;

const SENSITIVE_KEY_PATTERN =
  /(secret|password|passwd|token|api_?key|authorization|cookie|hash|salt|private_?key|webhook_?key|session_?id)/i;

export function redactSensitiveText(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._\-+/=]+/gi, "Bearer [REDACTED]")
    .replace(/\b(?:gt_live|gt_test|gts|whsec|lease|sk_live|sk_test)_[A-Za-z0-9_\-+/=]{6,}\b/g, "[REDACTED_SECRET]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, (match) => maskEmail(match));
}

export function maskEmail(email: string | null | undefined): string {
  if (!email || typeof email !== "string") return "—";
  const trimmed = email.trim();
  const atIdx = trimmed.indexOf("@");
  if (atIdx <= 0) return "[redacted]";
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  if (local.length <= 2) {
    return `${local[0] ?? "*"}***@${domain}`;
  }
  return `${local.slice(0, 2)}***@${domain}`;
}

function redactJsonValue(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[truncated]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    return redactSensitiveText(value);
  }
  if (typeof value !== "object") return value;
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => redactJsonValue(item, depth + 1));
  }
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      out[key] = "[REDACTED]";
    } else {
      out[key] = redactJsonValue(val, depth + 1);
    }
  }
  return out;
}

export function formatRedactedMetadata(rawJson: string | null | undefined): string {
  if (!rawJson || !rawJson.trim()) {
    return "No metadata recorded.";
  }
  try {
    const parsed: unknown = JSON.parse(rawJson);
    return JSON.stringify(redactJsonValue(parsed), null, 2);
  } catch {
    return redactSensitiveText(rawJson);
  }
}

/**
 * Semantic status tone mapping following strict truthfulness rules:
 * Never return "success" for unknown, pending, attested-only, or legacy_unverified states.
 */
export function getOpsStatusTone(status: string | null | undefined): SemanticTone {
  const s = (status || "").trim().toLowerCase();
  if (
    [
      "paid_verified",
      "paid",
      "verified",
      "passed",
      "succeeded",
      "matched",
      "active",
      "active_testing",
      "completed",
      "resolved",
      "accepted",
      "consented",
      "available",
      "fresh",
      "opted_in_verified",
      "verified_outcome",
      "verified_approved",
      "ready_for_play_apply",
      "ready_for_recruitment",
      "success"
    ].includes(s)
  ) {
    return "success";
  }
  if (
    [
      "failed",
      "rejected",
      "disputed",
      "revoked",
      "dead_letter",
      "offline",
      "critical",
      "denied",
      "withdrawn",
      "mismatch",
      "dropped",
      "reported_rejected",
      "blocker",
      "urgent",
      "missed",
      "canceled",
      "cancelled",
      "expired"
    ].includes(s)
  ) {
    return "danger";
  }
  if (
    [
      "pending",
      "awaiting_payment",
      "checkout_pending",
      "setup_incomplete",
      "recruiting",
      "review_required",
      "review_hold",
      "stale",
      "warning",
      "insufficient",
      "evidence_missing",
      "maintenance",
      "paused",
      "at_capacity",
      "refund_pending",
      "partially_refunded",
      "refunded",
      "processing",
      "waiting_ops",
      "waiting_customer",
      "inconclusive",
      "partial",
      "major",
      "high",
      "open",
      "requested",
      "reviewing",
      "changes_requested",
      "opt_in_pending"
    ].includes(s)
  ) {
    return "warning";
  }
  if (
    [
      "waived_admin",
      "attested",
      "opted_in_reported",
      "reported_submitted",
      "reported_approved",
      "scheduled",
      "leased",
      "running",
      "queued",
      "evidence_validation",
      "acknowledged",
      "info",
      "normal",
      "admin"
    ].includes(s)
  ) {
    return "info";
  }
  return "neutral";
}

export function formatStatusLabel(raw: string | null | undefined): string {
  if (!raw || !raw.trim()) return "Unknown";
  return raw
    .trim()
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export const PIPELINE_STAGES = [
  { id: "all", label: "All stages" },
  { id: "awaiting_payment", label: "Awaiting payment" },
  { id: "setup_incomplete", label: "Setup incomplete" },
  { id: "recruiting", label: "Recruiting" },
  { id: "active_testing", label: "Active testing" },
  { id: "ready_for_play_apply", label: "Ready for Play apply" },
  { id: "review_hold", label: "Review hold" },
  { id: "completed", label: "Completed" }
] as const;

export function deriveHeartbeatFreshness(
  lastHeartbeatAt: string | null | undefined,
  status: string | null | undefined,
  nowMs = Date.now()
): "fresh" | "stale" | "offline" | "unknown" {
  if (status === "revoked" || status === "offline") return "offline";
  if (!lastHeartbeatAt) return "unknown";
  const ts = Date.parse(lastHeartbeatAt);
  if (Number.isNaN(ts)) return "unknown";
  const ageMin = (nowMs - ts) / 60_000;
  if (ageMin <= 5) return "fresh";
  if (ageMin <= 30) return "stale";
  return "offline";
}

export function isLeaseStale(leasedUntil: string | null | undefined, status: string, nowMs = Date.now()): boolean {
  if (!leasedUntil || (status !== "leased" && status !== "running")) return false;
  const ts = Date.parse(leasedUntil);
  if (Number.isNaN(ts)) return false;
  return ts < nowMs;
}

export function safeOpsExternalHref(url: string | null | undefined): string | null {
  return safeExternalHref(url, APPROVED_OPS_EXTERNAL_HOSTS);
}

export function extractErrorDetails(err: unknown): {
  status: number;
  code: string;
  message: string;
  requestId: string | null;
  fieldErrors?: Record<string, string>;
} {
  if (err instanceof ApiClientError) {
    return {
      status: err.status,
      code: err.code,
      message: err.message,
      requestId: err.requestId || null,
      fieldErrors: err.fieldErrors
    };
  }
  return {
    status: 0,
    code: "UNEXPECTED_ERROR",
    message: "The operation could not be completed. Check status before trying again.",
    requestId: null
  };
}

export function isStepUpErrorCode(code: string | null | undefined): boolean {
  if (!code) return false;
  return (
    code.startsWith("ADMIN_STEPUP_") ||
    code.startsWith("STEPUP_")
  );
}

export function formatPercentTruthful(
  pct: number | null | undefined,
  denominator: number | null | undefined
): string {
  if (pct === null || pct === undefined || !Number.isFinite(pct) || !denominator || denominator <= 0) {
    return "— / Not measured";
  }
  return `${pct.toFixed(1)}%`;
}

export function downloadRedactedCsv(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>): void {
  const escapeCell = (val: string | number | null | undefined) => {
    const raw = val === null || val === undefined ? "" : redactSensitiveText(String(val));
    const safeFormula = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
    return `"${safeFormula.replace(/"/g, '""')}"`;
  };
  const csvLines = [headers.map(escapeCell).join(","), ...rows.map((r) => r.map(escapeCell).join(","))];
  const blob = new Blob([csvLines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
