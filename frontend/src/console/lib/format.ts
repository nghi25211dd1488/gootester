import type {
  CampaignDetailResponse,
  OrderSummary,
  OverviewAppSummary,
  PlanTier,
  ProductionAccessAnswersResponse,
  ServiceState
} from "./types";

export type BadgeTone = "success" | "warning" | "info" | "danger" | "neutral";

export const PACKAGE_ID_RE = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/;

export function formatMoney(amountCents: number | null | undefined, currency = "USD"): string {
  const safeCents = typeof amountCents === "number" && Number.isFinite(amountCents) ? amountCents : 0;
  const major = safeCents / 100;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: (currency || "USD").toUpperCase(),
      minimumFractionDigits: major % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2
    }).format(major);
  } catch {
    return `$${major.toFixed(2)}`;
  }
}

export function formatWalletMoney(amountCents: number | null | undefined, currency = "USD"): string {
  const safeCents = typeof amountCents === "number" && Number.isFinite(amountCents) ? amountCents : 0;
  const major = safeCents / 100;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: (currency || "USD").toUpperCase(),
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(major);
  } catch {
    return `$${major.toFixed(2)}`;
  }
}

export function resolveShareUrl(rawUrl: string | null | undefined): string {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const origin = getConsoleOrigin();
  if (!origin) return trimmed;
  return `${origin}${trimmed.startsWith("/") ? "" : "/"}${trimmed}`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric"
  }).format(d);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  }).format(d);
}

export function getInitials(name: string | null | undefined, email: string | null | undefined): string {
  const src = (name || "").trim();
  if (src) {
    const parts = src.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0]![0] || ""}${parts[parts.length - 1]![0] || ""}`.toUpperCase();
    }
    return src.slice(0, 2).toUpperCase();
  }
  const mail = (email || "").trim();
  if (mail) {
    return mail.slice(0, 2).toUpperCase();
  }
  return "GT";
}

export function getAppMonogram(appName: string | null | undefined, pkg: string | null | undefined): string {
  const name = (appName || "").trim();
  if (name) {
    const words = name.split(/[\s._-]+/).filter(Boolean);
    if (words.length >= 2) {
      return `${words[0]![0] || ""}${words[1]![0] || ""}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }
  const cleanPkg = (pkg || "").split(".").filter(Boolean).pop() || "AP";
  return cleanPkg.slice(0, 2).toUpperCase();
}

export function formatPlanName(tier: PlanTier | string | null | undefined): string {
  const t = String(tier || "standard").toLowerCase();
  if (t === "basic") return "Basic";
  if (t === "premium") return "Premium";
  return "Standard";
}

export function getPlainAppStatus(
  state: ServiceState | string | null | undefined,
  setupState?: string | null
): { label: string; tone: BadgeTone } {
  const s = String(state || "").toLowerCase();
  if (s === "completed") return { label: "Completed", tone: "success" };
  if (s === "ready_for_play_apply") return { label: "Ready to Apply", tone: "success" };
  if (s === "active_testing") return { label: "Active Testing", tone: "info" };
  if (s === "recruiting") return { label: "Recruiting Testers", tone: "info" };
  if (s === "setup_incomplete" || setupState === "missing" || setupState === "draft") {
    return { label: "Setup Needed", tone: "warning" };
  }
  if (s === "awaiting_payment") return { label: "Payment Needed", tone: "warning" };
  if (s === "review_hold") return { label: "Under Review", tone: "warning" };
  if (s === "paused") return { label: "Paused", tone: "neutral" };
  if (s === "archived") return { label: "Archived", tone: "neutral" };
  if (s === "draft") return { label: "Draft", tone: "neutral" };
  return { label: "In Progress", tone: "neutral" };
}

export function getAppProgressInfo(app: OverviewAppSummary): {
  pct: number;
  label: string;
  ctaLabel: string;
  ctaHref: string;
} {
  const s = app.service_state;
  const targetDays = app.service_clock?.target_days || app.plan_snapshot?.service_days || 14;
  const elapsed = app.service_clock?.elapsed_days;

  if (s === "setup_incomplete" || app.setup_state === "missing" || app.setup_state === "draft") {
    return {
      pct: 10,
      label: "Waiting for Play Console setup",
      ctaLabel: "Finish setup",
      ctaHref: `/app/setup/campaign/${encodeURIComponent(app.campaign_id)}`
    };
  }
  if (s === "awaiting_payment") {
    return {
      pct: 5,
      label: "Waiting for payment",
      ctaLabel: "Choose plan",
      ctaHref: "/app/start"
    };
  }
  if (s === "recruiting") {
    return {
      pct: 20,
      label: "Waiting for testers to join",
      ctaLabel: "View progress",
      ctaHref: `/app/campaigns/${encodeURIComponent(app.campaign_id)}`
    };
  }
  if (s === "ready_for_play_apply" || s === "completed") {
    return {
      pct: 100,
      label: `${targetDays} of ${targetDays} days complete`,
      ctaLabel: "Open Production Kit",
      ctaHref: `/app/campaigns/${encodeURIComponent(app.campaign_id)}?tab=production`
    };
  }
  if (typeof elapsed === "number" && elapsed >= 0) {
    const clamped = Math.min(targetDays, Math.max(0, elapsed));
    const pct = Math.max(8, Math.round((clamped / Math.max(1, targetDays)) * 100));
    return {
      pct,
      label: `Day ${clamped} of ${targetDays}`,
      ctaLabel: "View progress",
      ctaHref: `/app/campaigns/${encodeURIComponent(app.campaign_id)}`
    };
  }
  return {
    pct: 30,
    label: "Testing in progress",
    ctaLabel: "View progress",
    ctaHref: `/app/campaigns/${encodeURIComponent(app.campaign_id)}`
  };
}

export function getPlainOrderStatus(order: Pick<OrderSummary, "display_state" | "payment_state" | "refund_state">): {
  label: string;
  tone: BadgeTone;
} {
  const ds = String(order.display_state || order.payment_state || "").toLowerCase();
  const rs = String(order.refund_state || "").toLowerCase();
  if (rs === "refunded" || ds === "refunded" || ds === "partially_refunded") {
    return { label: "Refunded", tone: "neutral" };
  }
  if (rs === "pending" || rs === "requested" || ds === "refund_pending") {
    return { label: "Refund Pending", tone: "warning" };
  }
  if (ds === "ready_to_connect") return { label: "Ready to Set Up", tone: "success" };
  if (ds === "connected" || ds === "paid" || ds === "paid_verified" || ds === "fulfilled") {
    return { label: "Paid", tone: "success" };
  }
  if (ds === "grant_pending") return { label: "Preparing Plan", tone: "info" };
  if (ds === "pending" || ds === "awaiting_payment" || ds === "checkout_pending" || ds === "created") {
    return { label: "Unpaid", tone: "warning" };
  }
  if (ds === "review_required" || ds === "disputed") {
    return { label: "Under Review", tone: "warning" };
  }
  if (ds === "canceled" || ds === "cancelled" || ds === "expired") {
    return { label: "Canceled", tone: "neutral" };
  }
  if (ds === "failed") {
    return { label: "Failed", tone: "danger" };
  }
  return { label: "Processing", tone: "neutral" };
}

export function isUnpaidPendingOrder(order: OrderSummary): boolean {
  const ds = String(order.display_state || order.payment_state || "").toLowerCase();
  return ds === "pending" || ds === "awaiting_payment" || ds === "checkout_pending" || ds === "created";
}

export function validatePackageId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return "Enter your Android package ID (for example, com.studio.myapp).";
  if (trimmed.length < 5) return "Package ID must be at least 5 characters.";
  if (trimmed.length > 150) return "Package ID is too long.";
  if (!PACKAGE_ID_RE.test(trimmed)) {
    return "Use a valid Android package ID with at least two dot-separated segments (e.g. com.company.myapp).";
  }
  return null;
}

export function validatePlayOptInUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return "Paste your Google Play Closed Testing opt-in URL.";
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return "Enter a valid HTTPS URL starting with https://play.google.com/apps/testing/...";
  }
  if (parsed.protocol !== "https:" || parsed.hostname !== "play.google.com") {
    return "URL must start with https://play.google.com/apps/testing/<your.package.id>.";
  }
  const lowerPath = parsed.pathname.toLowerCase();
  if (lowerPath.startsWith("/apps/internaltest/")) {
    return "That is an Internal Testing link (/apps/internaltest/...). Google Play requires a Closed Testing track link (/apps/testing/...) for the 14-day requirement.";
  }
  if (!lowerPath.startsWith("/apps/testing/") && !lowerPath.startsWith("/store/apps/details")) {
    return "Paste your Closed Testing opt-in URL (https://play.google.com/apps/testing/<your.package.id>).";
  }
  return null;
}

export function createIdempotencyKey(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function getConsoleOrigin(): string {
  if (typeof window !== "undefined" && window.location && window.location.origin) {
    return window.location.origin.replace(/\/+$/, "");
  }
  return "";
}

export function buildMarkdownReport(
  detail: CampaignDetailResponse,
  answers: ProductionAccessAnswersResponse | null,
  editedAnswers: Record<string, string>
): string {
  const lines: string[] = [];
  const c = detail.campaign;
  lines.push(`# ${c.app_name} — Google Play Closed Testing Summary`);
  lines.push("");
  lines.push(`- **Package ID:** \`${c.app_package}\``);
  lines.push(`- **Plan:** ${formatPlanName(c.tier)} (${detail.human_testing.service_target_days} days)`);
  lines.push(`- **Generated:** ${formatDateTime(detail.as_of)}`);
  lines.push("");
  lines.push("## Real Human Testers");
  lines.push(
    `- Opted-in human testers observed: ${detail.human_testing.confirmed_opt_in_count ?? 0} (target: ${detail.human_testing.target_testers})`
  );
  lines.push(
    `- Active participation observed: ${detail.human_testing.active_participation_count ?? 0}`
  );
  lines.push(
    `- Observed testing days: ${detail.human_testing.observed_days ?? 0} of ${detail.human_testing.service_target_days}`
  );
  lines.push("");
  lines.push("## Automated Device QA Checks (Separate from Human Testers)");
  lines.push(
    `- Automated QA runs completed: ${detail.qa_summary.run_count ?? 0} (${detail.qa_summary.passed_count} passed, ${detail.qa_summary.failed_count} failed)`
  );
  lines.push(
    `- Observed crashes: ${detail.qa_summary.observed_crashes ?? "Not measured"} | ANRs: ${detail.qa_summary.observed_anrs ?? "Not measured"}`
  );
  lines.push("");
  lines.push("## Google Play Production Access Questionnaire Drafts");
  lines.push("");
  if (answers && answers.sections.length > 0) {
    for (const sec of answers.sections) {
      const text = editedAnswers[sec.key] ?? sec.answer_text;
      lines.push(`### ${sec.question_title}`);
      lines.push("");
      lines.push(text.trim());
      lines.push("");
    }
  } else if (detail.honest_report_draft?.draft_answers?.length) {
    for (const item of detail.honest_report_draft.draft_answers) {
      lines.push(`### ${item.question}`);
      lines.push("");
      lines.push(item.evidence_backed_draft.trim());
      lines.push("");
    }
  }
  lines.push("---");
  lines.push(
    "Note: Google Play makes all final Production Access decisions independently based on your Play Console data and answers."
  );
  return lines.join("\n");
}

export function triggerTextDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => {
    if (typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(url);
    }
  }, 1000);
}
