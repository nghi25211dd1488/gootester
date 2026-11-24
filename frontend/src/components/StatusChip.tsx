import React from "react";
import {
  AlertTriangle,
  Archive,
  Ban,
  CheckCircle2,
  Clock,
  HelpCircle,
  Info,
  ShieldCheck,
  Sparkles,
  XCircle
} from "lucide-react";
import type { StatusChipProps } from "../design/component-contracts";
import type { SemanticTone } from "../design/tokens";
import { cx } from "./utils";

interface StatusMeta {
  tone: SemanticTone;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string; "aria-hidden"?: boolean }>;
}

const CANONICAL_STATUS_MAP: Record<string, StatusMeta> = {
  // Verified / Confirmed Success (ONLY when backed by real verification)
  verified: { tone: "success", label: "Verified", icon: CheckCircle2 },
  paid: { tone: "success", label: "Paid", icon: CheckCircle2 },
  paid_verified: { tone: "success", label: "Paid · Verified", icon: CheckCircle2 },
  passed: { tone: "success", label: "Passed", icon: CheckCircle2 },
  succeeded: { tone: "success", label: "Succeeded", icon: CheckCircle2 },
  active: { tone: "success", label: "Active", icon: CheckCircle2 },
  active_testing: { tone: "lime", label: "14-day test running", icon: CheckCircle2 },
  closed_test_running: { tone: "lime", label: "14-day test running", icon: CheckCircle2 },
  ongoing: { tone: "lime", label: "Testing in progress", icon: CheckCircle2 },
  completed: { tone: "success", label: "Completed", icon: CheckCircle2 },
  ready_for_recruitment: { tone: "success", label: "Setup verified", icon: CheckCircle2 },
  setup_verified: { tone: "success", label: "Setup verified", icon: CheckCircle2 },
  ready_for_play_apply: { tone: "lime", label: "Ready for Production", icon: CheckCircle2 },
  production_ready: { tone: "lime", label: "Ready for Production", icon: CheckCircle2 },
  managed_recruitment_open: { tone: "lime", label: "Open · Managed recruitment", icon: CheckCircle2 },
  opted_in_verified: { tone: "success", label: "Opt-in verified", icon: CheckCircle2 },
  consented: { tone: "success", label: "Consented", icon: CheckCircle2 },
  available: { tone: "success", label: "Available", icon: CheckCircle2 },
  matched: { tone: "success", label: "Matched", icon: CheckCircle2 },
  accepted: { tone: "success", label: "Accepted", icon: CheckCircle2 },
  resolved: { tone: "success", label: "Resolved", icon: CheckCircle2 },
  online: { tone: "success", label: "Online", icon: CheckCircle2 },
  fresh: { tone: "success", label: "Fresh heartbeat", icon: CheckCircle2 },
  verified_outcome: { tone: "success", label: "Verified outcome", icon: ShieldCheck },
  reported_approved: { tone: "info", label: "Reported approved", icon: Info },

  // Pending / Needs Attention / In Progress
  pending: { tone: "warning", label: "Pending", icon: Clock },
  awaiting_payment: { tone: "warning", label: "Needs plan or promo", icon: Clock },
  awaiting_setup: { tone: "warning", label: "Ready for Play setup", icon: AlertTriangle },
  checkout_pending: { tone: "warning", label: "Payment pending", icon: Clock },
  setup_incomplete: { tone: "warning", label: "Finish Play setup", icon: AlertTriangle },
  recruiting: { tone: "warning", label: "Recruiting testers", icon: Clock },
  opt_in_pending: { tone: "warning", label: "Opt-in pending", icon: Clock },
  qa_queued: { tone: "info", label: "QA queued", icon: Clock },
  queued: { tone: "warning", label: "Queued", icon: Clock },
  exhausted: { tone: "neutral", label: "All uses claimed", icon: Archive },
  promo_100: { tone: "info", label: "100% Promo", icon: Sparkles },
  leased: { tone: "warning", label: "Leased", icon: Clock },
  running: { tone: "info", label: "Running", icon: Clock },
  review_required: { tone: "warning", label: "Review required", icon: AlertTriangle },
  review_hold: { tone: "warning", label: "Review hold", icon: AlertTriangle },
  reviewing: { tone: "warning", label: "In review", icon: Clock },
  requested: { tone: "warning", label: "Requested", icon: Clock },
  processing: { tone: "warning", label: "Processing", icon: Clock },
  refund_pending: { tone: "warning", label: "Refund pending", icon: Clock },
  attested: { tone: "info", label: "Customer attested", icon: Info },
  opted_in_reported: { tone: "info", label: "Opt-in reported", icon: Info },
  reported_submitted: { tone: "info", label: "Reported submitted", icon: Info },
  waived_admin: { tone: "info", label: "Admin waiver", icon: Info },
  waiting_customer: { tone: "warning", label: "Waiting on developer", icon: Clock },
  waiting_ops: { tone: "warning", label: "Waiting on ops", icon: Clock },
  open: { tone: "warning", label: "Open", icon: Clock },
  acknowledged: { tone: "info", label: "Acknowledged", icon: Info },
  scheduled: { tone: "info", label: "Scheduled", icon: Clock },
  at_capacity: { tone: "warning", label: "At capacity", icon: AlertTriangle },
  maintenance: { tone: "warning", label: "Maintenance", icon: AlertTriangle },
  partially_refunded: { tone: "warning", label: "Partially refunded", icon: AlertTriangle },
  warning: { tone: "warning", label: "Warning", icon: AlertTriangle },
  insufficient: { tone: "warning", label: "Insufficient coverage", icon: AlertTriangle },
  evidence_missing: { tone: "warning", label: "Evidence missing", icon: AlertTriangle },

  // Failed / Blocked / Critical Danger
  failed: { tone: "danger", label: "Failed", icon: XCircle },
  blocked: { tone: "danger", label: "Blocked", icon: Ban },
  blocked_capacity: { tone: "warning", label: "Capacity blocked", icon: AlertTriangle },
  insufficient_verified_tester_capacity: { tone: "warning", label: "Capacity unavailable", icon: AlertTriangle },
  provider_unknown: { tone: "warning", label: "Provider confirmation pending", icon: Clock },
  invited: { tone: "info", label: "Invited", icon: Clock },
  opt_in_reported: { tone: "info", label: "Opt-in reported", icon: Info },
  opted_out_reported: { tone: "danger", label: "Opted out", icon: XCircle },
  not_publicly_reachable: { tone: "neutral", label: "Not publicly reachable", icon: HelpCircle },
  created: { tone: "neutral", label: "Created", icon: Clock },
  rejected: { tone: "danger", label: "Rejected", icon: XCircle },
  reported_rejected: { tone: "danger", label: "Reported rejected", icon: XCircle },
  denied: { tone: "danger", label: "Denied", icon: XCircle },
  disputed: { tone: "danger", label: "Disputed", icon: XCircle },
  mismatch: { tone: "danger", label: "Mismatch", icon: XCircle },
  dead_letter: { tone: "danger", label: "Dead letter", icon: XCircle },
  revoked: { tone: "danger", label: "Revoked", icon: Ban },
  offline: { tone: "danger", label: "Offline", icon: XCircle },
  critical: { tone: "danger", label: "Critical", icon: XCircle },
  at_risk: { tone: "danger", label: "At risk", icon: AlertTriangle },
  dropped: { tone: "danger", label: "Dropped", icon: XCircle },
  withdrawn: { tone: "danger", label: "Consent withdrawn", icon: Ban },
  blocker: { tone: "danger", label: "Blocker", icon: XCircle },
  major: { tone: "warning", label: "Major", icon: AlertTriangle },
  urgent: { tone: "danger", label: "Urgent", icon: AlertTriangle },
  high: { tone: "danger", label: "High", icon: AlertTriangle },

  // Neutral / Unverified / Legacy / Inconclusive / Unknown (NEVER green!)
  unverified: { tone: "neutral", label: "Unverified", icon: HelpCircle },
  legacy: { tone: "neutral", label: "Legacy · Unverified", icon: Archive },
  legacy_unverified: { tone: "neutral", label: "Legacy · Unverified", icon: Archive },
  inconclusive: { tone: "neutral", label: "Inconclusive", icon: HelpCircle },
  not_measured: { tone: "neutral", label: "Not measured", icon: HelpCircle },
  not_reported: { tone: "neutral", label: "Not reported", icon: HelpCircle },
  not_started: { tone: "neutral", label: "Not started", icon: Clock },
  not_requested: { tone: "neutral", label: "Not requested", icon: Clock },
  unpaid: { tone: "neutral", label: "Unpaid", icon: Clock },
  draft: { tone: "neutral", label: "Draft", icon: Clock },
  missing: { tone: "neutral", label: "Missing", icon: HelpCircle },
  reachability_unknown: { tone: "neutral", label: "Reachability unknown", icon: HelpCircle },
  stale: { tone: "neutral", label: "Stale", icon: Clock },
  paused: { tone: "neutral", label: "Paused", icon: Clock },
  service_window_ended: { tone: "neutral", label: "Service window ended", icon: Clock },
  cancelled: { tone: "neutral", label: "Canceled", icon: Ban },
  canceled: { tone: "neutral", label: "Canceled", icon: Ban },
  expired: { tone: "neutral", label: "Expired", icon: Clock },
  refunded: { tone: "neutral", label: "Refunded", icon: Archive },
  archived: { tone: "neutral", label: "Archived", icon: Archive },
  closed: { tone: "neutral", label: "Closed", icon: Archive },
  inactive: { tone: "neutral", label: "Inactive", icon: Archive },
  minor: { tone: "neutral", label: "Minor", icon: Info },
  normal: { tone: "neutral", label: "Normal", icon: Info },
  low: { tone: "neutral", label: "Low", icon: Info },
  info: { tone: "info", label: "Info", icon: Info },
  unknown: { tone: "neutral", label: "Unknown", icon: HelpCircle },
  none: { tone: "neutral", label: "None", icon: HelpCircle }
};

export function resolveStatusPresentation(rawStatus: string): StatusMeta {
  const key = (rawStatus || "unknown").trim().toLowerCase().replace(/[\s-]+/g, "_");
  const matched = CANONICAL_STATUS_MAP[key];
  if (matched) return matched;
  const cleaned = rawStatus ? rawStatus.replace(/[_-]+/g, " ").trim() : "Unknown";
  return {
    tone: "neutral",
    label: cleaned || "Unknown",
    icon: HelpCircle
  };
}

/**
 * Non-color-only semantic status chip. Always renders both an icon and crisp readable text.
 * Never uses green for unverified, legacy, inconclusive, or unknown statuses.
 */
export const StatusChip: React.FC<StatusChipProps> = ({
  status,
  label,
  tone,
  provenance
}) => {
  const resolved = resolveStatusPresentation(status);
  const finalTone = tone ?? resolved.tone;
  const Icon = resolved.icon;
  const finalLabel = label ?? resolved.label;
  const formattedProvenance = provenance ? formatProvenanceLabel(provenance).label : null;

  return (
    <span className={cx("gt-chip", `gt-chip--${finalTone}`)} data-status={status}>
      <Icon size={14} className="gt-chip__icon" aria-hidden={true} />
      <span>{finalLabel}</span>
      {formattedProvenance ? <span className="gt-chip__provenance">{formattedProvenance}</span> : null}
    </span>
  );
};

export const Badge = StatusChip;

export interface ProvenanceBadgeProps {
  provenance: string;
  label?: string;
  className?: string;
}

const PROVENANCE_LABELS: Record<string, { label: string; style: "legacy" | "verified" | "illustrative" | "default" }> = {
  legacy_unverified: { label: "Legacy · Unverified", style: "legacy" },
  legacy: { label: "Legacy · Unverified", style: "legacy" },
  v12_verified: { label: "V12 verified", style: "verified" },
  server_verified: { label: "Server verified", style: "verified" },
  dodo_verified: { label: "Provider verified", style: "verified" },
  ops_verified: { label: "Ops verified", style: "verified" },
  hardware_measured: { label: "Hardware measured", style: "verified" },
  automated_device_qa: { label: "Automated device QA", style: "default" },
  human_attested: { label: "Human attested", style: "default" },
  customer_reported: { label: "Customer reported", style: "default" },
  admin_reviewed: { label: "Admin reviewed", style: "verified" },
  play_console_export: { label: "Play Console export", style: "default" },
  illustrative: { label: "Illustrative workflow preview", style: "illustrative" }
};

export function formatProvenanceLabel(provenance: string): {
  label: string;
  style: "legacy" | "verified" | "illustrative" | "default";
} {
  const key = (provenance || "unknown").trim().toLowerCase().replace(/[\s-]+/g, "_");
  const entry = PROVENANCE_LABELS[key];
  if (entry) return entry;
  return { label: provenance, style: "default" };
}

export const ProvenanceBadge: React.FC<ProvenanceBadgeProps> = ({ provenance, label, className }) => {
  const formatted = formatProvenanceLabel(provenance);
  const displayLabel = label ?? formatted.label;
  const styleMod = formatted.style;

  return (
    <span
      className={cx(
        "gt-provenance",
        styleMod !== "default" && `gt-provenance--${styleMod}`,
        className
      )}
    >
      {styleMod === "legacy" ? (
        <Archive size={12} aria-hidden="true" />
      ) : styleMod === "verified" ? (
        <ShieldCheck size={12} aria-hidden="true" />
      ) : styleMod === "illustrative" ? (
        <Sparkles size={12} aria-hidden="true" />
      ) : (
        <Info size={12} aria-hidden="true" />
      )}
      <span>{displayLabel}</span>
    </span>
  );
};
