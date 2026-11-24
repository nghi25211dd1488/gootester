import type { CampaignSummary } from "../api/types";
import type { SemanticTone } from "../design/tokens";

export interface HumanStatusMeta {
  label: string;
  helper: string;
  tone: SemanticTone;
}

const HUMAN_STATUS_MAP: Record<string, HumanStatusMeta> = {
  // Campaign / Service lifecycle
  draft: {
    label: "Draft saved",
    helper: "Choose a plan or redeem a 100% promo code to activate closed testing.",
    tone: "neutral"
  },
  awaiting_payment: {
    label: "Needs plan or promo",
    helper: "Pick Basic ($6), Standard ($12), Premium ($20), or enter a 100% promo code.",
    tone: "warning"
  },
  checkout_pending: {
    label: "Payment processing",
    helper: "Waiting for Dodo Payments confirmation before unlocking setup.",
    tone: "warning"
  },
  awaiting_setup: {
    label: "Ready for Play setup",
    helper: "Add our Google Group in Play Console and submit your opt-in URL.",
    tone: "warning"
  },
  setup_incomplete: {
    label: "Finish Play setup",
    helper: "Add our testing Google Group and paste your Play closed testing opt-in URL.",
    tone: "warning"
  },
  setup_verified: {
    label: "Setup verified",
    helper: "Play Console setup is verified and ready for human tester recruitment.",
    tone: "success"
  },
  ready_for_recruitment: {
    label: "Setup verified",
    helper: "Play Console setup is approved; human tester recruitment is underway.",
    tone: "success"
  },
  attested: {
    label: "Setup submitted",
    helper: "Your Play Console checklist is attested and queued for quick ops review.",
    tone: "info"
  },
  reachability_unknown: {
    label: "Submitted · Pending review",
    helper: "Closed testing links often return HTTP 404 publicly; ops will verify access.",
    tone: "neutral"
  },
  recruiting: {
    label: "Recruiting testers",
    helper: "Assigning consented human testers who match your target regions.",
    tone: "info"
  },
  opt_in_pending: {
    label: "Waiting for opt-ins",
    helper: "Testers have been invited and are completing Play Store closed opt-in.",
    tone: "info"
  },
  closed_test_running: {
    label: "14-day test running",
    helper: "Consented human testing is actively running and recording evidence.",
    tone: "lime"
  },
  active_testing: {
    label: "14-day test running",
    helper: "Consented human testing is actively running and recording evidence.",
    tone: "lime"
  },
  ongoing: {
    label: "Testing in progress",
    helper: "Human testing observations are being recorded during the service window.",
    tone: "lime"
  },
  service_window_ended: {
    label: "Service window ended",
    helper: "Review your evidence report and check your Google Play Console day counter.",
    tone: "info"
  },
  ready_for_play_apply: {
    label: "Ready for Production",
    helper: "Your evidence kit is ready to review before applying in Google Play Console.",
    tone: "lime"
  },
  production_ready: {
    label: "Ready for Production",
    helper: "Your evidence kit is ready to review before applying in Google Play Console.",
    tone: "lime"
  },
  completed: {
    label: "Completed",
    helper: "Closed testing service and final evidence archive are complete.",
    tone: "success"
  },
  paused: {
    label: "Paused",
    helper: "Campaign is temporarily paused. Contact support to resume.",
    tone: "neutral"
  },
  review_hold: {
    label: "Needs ops review",
    helper: "An item requires operator attention before testing continues.",
    tone: "warning"
  },
  review_required: {
    label: "Needs review",
    helper: "Operations is reviewing this item before making any changes.",
    tone: "warning"
  },
  blocked_capacity: {
    label: "Awaiting tester capacity",
    helper: "Your paid entitlement is safe while operations coordinates tester capacity.",
    tone: "warning"
  },
  managed_recruitment_open: {
    label: "Open · Managed recruitment",
    helper: "Managed human tester recruitment begins after Play Console setup is confirmed.",
    tone: "lime"
  },

  // Payment & Promo states
  not_started: {
    label: "Not started",
    helper: "Complete checkout or redeem a 100% promo code to begin.",
    tone: "neutral"
  },
  unpaid: {
    label: "Not paid yet",
    helper: "Choose a plan or redeem a 100% promo code to activate.",
    tone: "neutral"
  },
  pending: {
    label: "Pending confirmation",
    helper: "Awaiting server-side verification.",
    tone: "warning"
  },
  paid: {
    label: "Paid",
    helper: "Payment verified on server.",
    tone: "success"
  },
  paid_verified: {
    label: "Paid · Verified",
    helper: "One-time payment confirmed via Dodo Payments.",
    tone: "success"
  },
  waived_admin: {
    label: "Activated (Promo / Waiver)",
    helper: "Campaign activated at $0 via approved promo code or admin waiver.",
    tone: "info"
  },
  promo_100: {
    label: "100% Promo",
    helper: "Activated at $0.00 via 100% promo code.",
    tone: "info"
  },
  refunded: {
    label: "Refunded",
    helper: "Order refunded; historical evidence remains preserved.",
    tone: "neutral"
  },
  partially_refunded: {
    label: "Partially refunded",
    helper: "Partial refund issued via Dodo Payments.",
    tone: "warning"
  },
  disputed: {
    label: "Disputed",
    helper: "Under payment provider dispute review.",
    tone: "danger"
  },
  exhausted: {
    label: "All uses claimed",
    helper: "Promo code has reached its maximum redemption limit.",
    tone: "neutral"
  },
  revoked: {
    label: "Revoked",
    helper: "Disabled permanently by an administrator.",
    tone: "danger"
  },
  active: {
    label: "Active",
    helper: "Currently active and ready for use.",
    tone: "success"
  },

  // QA & Hardware states
  qa_queued: {
    label: "QA queued",
    helper: "Waiting for an approved physical Android device to pick up the run.",
    tone: "info"
  },
  queued: {
    label: "Queued",
    helper: "Waiting for an approved device to claim the job.",
    tone: "info"
  },
  leased: {
    label: "Assigned to device",
    helper: "Physical QA device holds an active lease on this job.",
    tone: "info"
  },
  running: {
    label: "Running",
    helper: "Automated hardware diagnostics are currently executing.",
    tone: "info"
  },
  passed: {
    label: "Passed",
    helper: "All checks passed with verified evidence.",
    tone: "success"
  },
  failed: {
    label: "Failed",
    helper: "One or more checks failed — inspect evidence details.",
    tone: "danger"
  },
  dead_letter: {
    label: "Needs retry",
    helper: "Job exhausted retries and is waiting in dead-letter queue.",
    tone: "danger"
  },
  missing: {
    label: "Not submitted",
    helper: "Play Console opt-in URL and attestation have not been submitted yet.",
    tone: "neutral"
  }
};

export function getHumanStatus(rawStatus: string | null | undefined): HumanStatusMeta {
  const key = (rawStatus || "unknown").trim().toLowerCase().replace(/[\s-]+/g, "_");
  const matched = HUMAN_STATUS_MAP[key];
  if (matched) return matched;
  const cleaned = rawStatus ? rawStatus.replace(/[_-]+/g, " ").trim() : "Unknown";
  const titled = cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : "Unknown";
  return {
    label: titled,
    helper: "Status synced from server.",
    tone: "neutral"
  };
}

export interface CampaignJourneyState {
  step: 1 | 2 | 3 | 4;
  stepTitle: string;
  segmentsCompleted: number;
  summary: string;
  primaryCtaLabel: string;
  primaryCtaHref: string;
}

export function getCampaignJourneyState(camp: CampaignSummary): CampaignJourneyState {
  const basePath = `/app/campaigns/${encodeURIComponent(camp.id)}`;
  const service = (camp.service_state || "draft").toLowerCase();
  const payment = (camp.payment_state || "not_started").toLowerCase();
  const paid = payment === "paid" || payment === "paid_verified" || payment === "waived_admin";

  if (service === "completed" || service === "ready_for_play_apply" || service === "production_ready") {
    return {
      step: 4,
      stepTitle: "Step 4/4 · Production Access",
      segmentsCompleted: service === "completed" ? 4 : 3,
      summary:
        service === "completed"
          ? "Testing service completed. Review your final evidence archive."
          : "Evidence ready — review your Production Access checklist before applying in Play Console.",
      primaryCtaLabel: service === "completed" ? "View Final Report" : "Prepare Production Access",
      primaryCtaHref: service === "completed" ? `${basePath}/report` : `${basePath}/production`
    };
  }

  if (paid) {
    const setupIncomplete =
      service === "setup_incomplete" ||
      service === "awaiting_setup" ||
      camp.setup_state === "missing" ||
      camp.setup_state === "draft" ||
      camp.setup_state === "review_required";

    if (setupIncomplete) {
      return {
        step: 3,
        stepTitle: "Step 3/4 · Complete Play Setup",
        segmentsCompleted: 2,
        summary: "Plan activated — add our Google Group in Play Console and submit your opt-in URL.",
        primaryCtaLabel: "Complete Play Setup",
        primaryCtaHref: `${basePath}/setup`
      };
    }

    return {
      step: 3,
      stepTitle: "Step 3/4 · 14-Day Closed Test",
      segmentsCompleted: 3,
      summary:
        service === "recruiting" || camp.human_testing_state === "recruiting"
          ? "Setup received — recruiting consented human testers for your track."
          : "Consented human testing is underway. Track daily opt-ins and feedback.",
      primaryCtaLabel: "Track 14-Day Progress",
      primaryCtaHref: `${basePath}/testers`
    };
  }

  return {
    step: 2,
    stepTitle: "Step 2/4 · Choose Plan or 100% Promo",
    segmentsCompleted: 1,
    summary:
      payment === "pending" || payment === "checkout_pending"
        ? "Payment confirmation pending — check status before starting another payment."
        : "Select Basic ($6), Standard ($12), Premium ($20), or redeem a 100% promo code.",
    primaryCtaLabel:
      payment === "pending" || payment === "checkout_pending"
        ? "Check Payment Status"
        : "Choose Plan or Promo",
    primaryCtaHref:
      payment === "pending" || payment === "checkout_pending"
        ? `${basePath}/checkout`
        : `${basePath}/plan`
  };
}
