/**
 * GOOtester V13.2 — Server-Truth "Mission Control HUD" & 6-Step Google Play Production Track
 * ------------------------------------------------------------------------------------------
 * Pinned directly below `.ws-header` (auto-compacts to a slim 1-line strip when `.ws-scroll`
 * scrolls down on mobile/compact viewports).
 *
 * STRICT SERVER-TRUTH INVARIANT (I07):
 * - Computes exact stage strictly from authoritative server state (`bootstrap`, `activeThread`,
 *   server-projected `threadMessages`, and live `campaignDetailQuery` when on a campaign thread).
 * - ZERO fabricated tester counts, day counts, or approval claims.
 * - Automated hardware QA telemetry is ALWAYS displayed strictly separate from consented human testers.
 */
import React, { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Check,
  CheckCircle2,
  FileText,
  Layers,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Upload
} from "lucide-react";
import { apiClient } from "../api/client";
import type { CampaignDetailResponse } from "../api/types";
import { CopyButton } from "./CopyButton";
import type { WorkspaceStrings } from "./i18n";
import type {
  InspectorTabKind,
  WorkspaceBootstrapResponse,
  WorkspaceMessageEnvelope,
  WorkspaceThread
} from "./types";

export type MissionStageKind =
  | "new"
  | "pending_payment"
  | "review_required"
  | "paid_unbound"
  | "setup_required"
  | "waiting_testers"
  | "active_testing"
  | "completed";

export interface WorkspaceMissionHudProps {
  bootstrap: WorkspaceBootstrapResponse;
  activeThread: WorkspaceThread | null;
  threads: WorkspaceThread[];
  threadMessages: WorkspaceMessageEnvelope[];
  compact: boolean;
  isOffline: boolean;
  strings: WorkspaceStrings;
  onToast: (message: string) => void;
  onChoosePlan: () => void;
  onVerifyPayment: (orderId: string) => void;
  onConnectApp: () => void;
  onOpenAutoSync: (campaignId: string) => void;
  onCompleteSetup: (campaignId: string) => void;
  onOpenInspector: (tab: InspectorTabKind, params?: { campaignId?: string | null; orderId?: string | null }) => void;
  onSelectThread: (threadId: string) => void;
}

interface ResolvedMissionState {
  stageKind: MissionStageKind;
  activeStep: 1 | 2 | 3 | 4 | 5 | 6;
  allDone: boolean;
  campaignId: string | null;
  campaignThreadId: string | null;
  orderId: string | null;
  googleGroup: string;
  observedDays: number | null;
  targetDays: number;
  observedHumanOptIns: number | null;
  qaRunCount: number | null;
  qaLastState: string | null;
  availablePlansCount: number;
}

function findLatestPayload(
  messages: WorkspaceMessageEnvelope[],
  kind: WorkspaceMessageEnvelope["kind"]
): Record<string, unknown> | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i]?.kind === kind) return messages[i]!.payload || {};
  }
  return null;
}

function resolveTargetCampaignId(
  bootstrap: WorkspaceBootstrapResponse,
  activeThread: WorkspaceThread | null,
  threads: WorkspaceThread[],
  threadMessages: WorkspaceMessageEnvelope[]
): string | null {
  if (activeThread?.kind === "campaign") {
    return activeThread.scope_id;
  }
  const availablePlansCount = bootstrap.counts?.available_plans ?? 0;
  const next = bootstrap.next_action;
  const paymentPayload = findLatestPayload(threadMessages, "payment_status");
  const entPayload = findLatestPayload(threadMessages, "entitlement_ready");
  const isReviewMsg =
    Boolean(paymentPayload?.review_state) ||
    ["review_required", "disputed", "paid_ungranted"].includes(String(paymentPayload?.lifecycle_state || ""));

  if (
    next?.screen_id === "S03" ||
    (paymentPayload && isReviewMsg) ||
    next?.screen_id === "S02" ||
    (paymentPayload && !entPayload) ||
    next?.screen_id === "S04" ||
    availablePlansCount > 0 ||
    Boolean(entPayload)
  ) {
    return null;
  }

  const campThreads = threads.filter((t) => t.kind === "campaign");
  const setupThread = campThreads.find((t) => {
    const lbl = t.status_label.toLowerCase();
    return lbl.includes("setup") || lbl.includes("action");
  });
  if (setupThread) return setupThread.scope_id;

  const activeCampThread = campThreads.find((t) => !t.status_label.toLowerCase().includes("complete"));
  if (activeCampThread) return activeCampThread.scope_id;

  const completedCampThread = campThreads.find((t) => t.status_label.toLowerCase().includes("complete"));
  if (completedCampThread) return completedCampThread.scope_id;

  return null;
}

function resolveMissionState(
  bootstrap: WorkspaceBootstrapResponse,
  activeThread: WorkspaceThread | null,
  threads: WorkspaceThread[],
  threadMessages: WorkspaceMessageEnvelope[],
  campaignDetail: CampaignDetailResponse | undefined
): ResolvedMissionState {
  const defaultGroup = "gootester-community@googlegroups.com";
  const availablePlansCount = bootstrap.counts?.available_plans ?? 0;

  // 1. Campaign thread -> derive strictly from live CampaignDetailResponse or server-projected thread/messages
  if (activeThread?.kind === "campaign") {
    const campaignId = activeThread.scope_id;
    const statusLower = (activeThread.status_label || "").toLowerCase();
    const progPayload = findLatestPayload(threadMessages, "testing_progress");
    const qaPayload = findLatestPayload(threadMessages, "qa_run");
    const setupPayload = findLatestPayload(threadMessages, "setup_checklist");
    const hasReportReady = Boolean(findLatestPayload(threadMessages, "report_ready"));

    const googleGroup =
      campaignDetail?.setup?.google_group ||
      campaignDetail?.campaign?.google_group ||
      (typeof setupPayload?.google_group === "string" ? setupPayload.google_group : defaultGroup);

    const detailObservedDays = campaignDetail?.human_testing?.observed_days;
    const observedDays =
      typeof detailObservedDays === "number" && (detailObservedDays > 0 || typeof progPayload?.service_day_current !== "number")
        ? detailObservedDays
        : typeof progPayload?.service_day_current === "number"
          ? progPayload.service_day_current
          : typeof detailObservedDays === "number"
            ? detailObservedDays
            : null;

    const targetDays =
      campaignDetail?.human_testing?.service_target_days ||
      (typeof progPayload?.service_days_target === "number" ? progPayload.service_days_target : 14);

    const detailOptIns = campaignDetail?.human_testing?.confirmed_opt_in_count;
    const observedHumanOptIns =
      typeof detailOptIns === "number" && (detailOptIns > 0 || typeof progPayload?.observed_human_opt_ins !== "number")
        ? detailOptIns
        : typeof progPayload?.observed_human_opt_ins === "number"
          ? progPayload.observed_human_opt_ins
          : typeof detailOptIns === "number"
            ? detailOptIns
            : null;

    const qaRunCount =
      campaignDetail?.qa_summary?.run_count !== undefined
        ? campaignDetail.qa_summary.run_count
        : qaPayload
          ? 1
          : null;

    const qaLastState =
      campaignDetail?.qa_summary?.last_run_state ||
      (typeof qaPayload?.outcome === "string" ? qaPayload.outcome : null);

    const svcState = (campaignDetail?.campaign?.service_state || "").toLowerCase();
    const setupState = (campaignDetail?.campaign?.setup_state || "").toLowerCase();
    const approvedByGoogle = campaignDetail?.latest_google_decision?.decision_state === "reported_approved";

    if (
      svcState === "completed" ||
      svcState === "ready_for_play_apply" ||
      statusLower.includes("complete") ||
      hasReportReady
    ) {
      return {
        stageKind: "completed",
        activeStep: 6,
        allDone: approvedByGoogle,
        campaignId,
        campaignThreadId: activeThread.id,
        orderId: campaignDetail?.entitlement?.order_id || null,
        googleGroup,
        observedDays: observedDays ?? targetDays,
        targetDays,
        observedHumanOptIns,
        qaRunCount,
        qaLastState,
        availablePlansCount
      };
    }

    if (
      svcState === "setup_incomplete" ||
      svcState === "setup_required" ||
      setupState === "missing" ||
      setupState === "draft" ||
      statusLower.includes("setup") ||
      (setupPayload && !progPayload && !statusLower.includes("active") && !statusLower.includes("waiting"))
    ) {
      return {
        stageKind: "setup_required",
        activeStep: 4,
        allDone: false,
        campaignId,
        campaignThreadId: activeThread.id,
        orderId: campaignDetail?.entitlement?.order_id || null,
        googleGroup,
        observedDays: null,
        targetDays,
        observedHumanOptIns: null,
        qaRunCount,
        qaLastState,
        availablePlansCount
      };
    }

    const isWaiting =
      svcState === "recruiting" ||
      svcState === "review_hold" ||
      statusLower.includes("waiting") ||
      observedDays === null ||
      observedDays <= 0;

    return {
      stageKind: isWaiting ? "waiting_testers" : "active_testing",
      activeStep: 5,
      allDone: false,
      campaignId,
      campaignThreadId: activeThread.id,
      orderId: campaignDetail?.entitlement?.order_id || null,
      googleGroup,
      observedDays,
      targetDays,
      observedHumanOptIns,
      qaRunCount,
      qaLastState,
      availablePlansCount
    };
  }

  // 2. Account / Support thread -> derive strictly from authoritative `bootstrap.next_action` & counts FIRST,
  // before falling back to thread message payload heuristics so stale messages NEVER override server truth.
  const next = bootstrap.next_action;
  const paymentPayload = findLatestPayload(threadMessages, "payment_status");
  const entPayload = findLatestPayload(threadMessages, "entitlement_ready");

  const orderIdFromMsg = typeof paymentPayload?.order_id === "string" ? paymentPayload.order_id : null;
  const orderIdFromNext = next?.entity_kind === "order" ? next.entity_id || null : null;
  const resolvedOrderId = orderIdFromNext || orderIdFromMsg;

  const isReviewMsg =
    Boolean(paymentPayload?.review_state) ||
    ["review_required", "disputed", "paid_ungranted"].includes(String(paymentPayload?.lifecycle_state || ""));

  // Authoritative server next_action & entitlement counts take strict precedence over message history
  if (next?.screen_id === "S03") {
    return {
      stageKind: "review_required",
      activeStep: 2,
      allDone: false,
      campaignId: null,
      campaignThreadId: null,
      orderId: resolvedOrderId,
      googleGroup: defaultGroup,
      observedDays: null,
      targetDays: 14,
      observedHumanOptIns: null,
      qaRunCount: null,
      qaLastState: null,
      availablePlansCount
    };
  }

  if (next?.screen_id === "S02") {
    return {
      stageKind: "pending_payment",
      activeStep: 2,
      allDone: false,
      campaignId: null,
      campaignThreadId: null,
      orderId: resolvedOrderId,
      googleGroup: defaultGroup,
      observedDays: null,
      targetDays: 14,
      observedHumanOptIns: null,
      qaRunCount: null,
      qaLastState: null,
      availablePlansCount
    };
  }

  if (next?.screen_id === "S04" || availablePlansCount > 0) {
    return {
      stageKind: "paid_unbound",
      activeStep: 3,
      allDone: false,
      campaignId: null,
      campaignThreadId: null,
      orderId: resolvedOrderId,
      googleGroup: defaultGroup,
      observedDays: null,
      targetDays: 14,
      observedHumanOptIns: null,
      qaRunCount: null,
      qaLastState: null,
      availablePlansCount: Math.max(availablePlansCount, entPayload ? 1 : 0)
    };
  }

  // Message payload fallbacks ONLY when authoritative next_action did not classify S03/S02/S04
  if (paymentPayload && isReviewMsg) {
    return {
      stageKind: "review_required",
      activeStep: 2,
      allDone: false,
      campaignId: null,
      campaignThreadId: null,
      orderId: resolvedOrderId,
      googleGroup: defaultGroup,
      observedDays: null,
      targetDays: 14,
      observedHumanOptIns: null,
      qaRunCount: null,
      qaLastState: null,
      availablePlansCount
    };
  }

  if (paymentPayload && !entPayload) {
    return {
      stageKind: "pending_payment",
      activeStep: 2,
      allDone: false,
      campaignId: null,
      campaignThreadId: null,
      orderId: resolvedOrderId,
      googleGroup: defaultGroup,
      observedDays: null,
      targetDays: 14,
      observedHumanOptIns: null,
      qaRunCount: null,
      qaLastState: null,
      availablePlansCount
    };
  }

  if (entPayload) {
    return {
      stageKind: "paid_unbound",
      activeStep: 3,
      allDone: false,
      campaignId: null,
      campaignThreadId: null,
      orderId: resolvedOrderId,
      googleGroup: defaultGroup,
      observedDays: null,
      targetDays: 14,
      observedHumanOptIns: null,
      qaRunCount: null,
      qaLastState: null,
      availablePlansCount: Math.max(availablePlansCount, 1)
    };
  }

  // If account owns existing campaign threads while browsing Account Guide, surface highest-priority campaign stage
  // hydrated with live authoritative `campaignDetail` telemetry when loaded.
  const campThreads = threads.filter((t) => t.kind === "campaign");
  const setupThread = campThreads.find((t) => {
    const lbl = t.status_label.toLowerCase();
    return lbl.includes("setup") || lbl.includes("action");
  });
  if (setupThread) {
    const detail = campaignDetail?.campaign?.id === setupThread.scope_id ? campaignDetail : undefined;
    return {
      stageKind: "setup_required",
      activeStep: 4,
      allDone: false,
      campaignId: setupThread.scope_id,
      campaignThreadId: setupThread.id,
      orderId: detail?.entitlement?.order_id || null,
      googleGroup: detail?.setup?.google_group || detail?.campaign?.google_group || defaultGroup,
      observedDays: null,
      targetDays: detail?.human_testing?.service_target_days || 14,
      observedHumanOptIns: null,
      qaRunCount: detail?.qa_summary?.run_count ?? null,
      qaLastState: detail?.qa_summary?.last_run_state ?? null,
      availablePlansCount
    };
  }

  const activeCampThread = campThreads.find((t) => {
    const lbl = t.status_label.toLowerCase();
    return !lbl.includes("complete");
  });
  if (activeCampThread) {
    const detail = campaignDetail?.campaign?.id === activeCampThread.scope_id ? campaignDetail : undefined;
    const observedDays = detail?.human_testing?.observed_days !== undefined ? detail.human_testing.observed_days : null;
    const targetDays = detail?.human_testing?.service_target_days || 14;
    const observedHumanOptIns =
      detail?.human_testing?.confirmed_opt_in_count !== undefined
        ? detail.human_testing.confirmed_opt_in_count
        : null;
    const qaRunCount = detail?.qa_summary?.run_count !== undefined ? detail.qa_summary.run_count : null;
    const qaLastState = detail?.qa_summary?.last_run_state ?? null;
    const svcState = (detail?.campaign?.service_state || "").toLowerCase();
    const isWaiting =
      svcState === "recruiting" ||
      svcState === "review_hold" ||
      activeCampThread.status_label.toLowerCase().includes("waiting") ||
      (detail !== undefined && (observedDays === null || observedDays <= 0));
    return {
      stageKind: isWaiting ? "waiting_testers" : "active_testing",
      activeStep: 5,
      allDone: false,
      campaignId: activeCampThread.scope_id,
      campaignThreadId: activeCampThread.id,
      orderId: detail?.entitlement?.order_id || null,
      googleGroup: detail?.setup?.google_group || detail?.campaign?.google_group || defaultGroup,
      observedDays,
      targetDays,
      observedHumanOptIns,
      qaRunCount,
      qaLastState,
      availablePlansCount
    };
  }

  const completedCampThread = campThreads.find((t) => t.status_label.toLowerCase().includes("complete"));
  if (completedCampThread) {
    const detail = campaignDetail?.campaign?.id === completedCampThread.scope_id ? campaignDetail : undefined;
    const targetDays = detail?.human_testing?.service_target_days || 14;
    return {
      stageKind: "completed",
      activeStep: 6,
      allDone: detail?.latest_google_decision?.decision_state === "reported_approved",
      campaignId: completedCampThread.scope_id,
      campaignThreadId: completedCampThread.id,
      orderId: detail?.entitlement?.order_id || null,
      googleGroup: detail?.setup?.google_group || detail?.campaign?.google_group || defaultGroup,
      observedDays: detail?.human_testing?.observed_days ?? targetDays,
      targetDays,
      observedHumanOptIns: detail?.human_testing?.confirmed_opt_in_count ?? null,
      qaRunCount: detail?.qa_summary?.run_count ?? null,
      qaLastState: detail?.qa_summary?.last_run_state ?? null,
      availablePlansCount
    };
  }

  return {
    stageKind: "new",
    activeStep: 1,
    allDone: false,
    campaignId: null,
    campaignThreadId: null,
    orderId: null,
    googleGroup: defaultGroup,
    observedDays: null,
    targetDays: 14,
    observedHumanOptIns: null,
    qaRunCount: null,
    qaLastState: null,
    availablePlansCount: 0
  };
}

export const WorkspaceMissionHud: React.FC<WorkspaceMissionHudProps> = ({
  bootstrap,
  activeThread,
  threads,
  threadMessages,
  compact,
  isOffline,
  strings,
  onToast,
  onChoosePlan,
  onVerifyPayment,
  onConnectApp,
  onOpenAutoSync,
  onCompleteSetup,
  onOpenInspector,
  onSelectThread
}) => {
  const targetCampaignId = useMemo(
    () => resolveTargetCampaignId(bootstrap, activeThread, threads, threadMessages),
    [bootstrap, activeThread, threads, threadMessages]
  );

  // Shares identical queryKey with WorkspacePanels -> zero duplicate network/D1 requests!
  const campaignDetailQuery = useQuery({
    queryKey: ["v13", "campaign", targetCampaignId],
    queryFn: ({ signal }) => apiClient.getCustomerCampaignDetail(targetCampaignId!, signal),
    enabled: Boolean(targetCampaignId)
  });

  const isHydratingDetail = Boolean(targetCampaignId) && campaignDetailQuery.isPending;

  const mission = useMemo(
    () => resolveMissionState(bootstrap, activeThread, threads, threadMessages, campaignDetailQuery.data),
    [bootstrap, activeThread, threads, threadMessages, campaignDetailQuery.data]
  );

  const steps = useMemo(
    () => [
      { n: 1 as const, label: strings.stepPlan },
      { n: 2 as const, label: strings.stepPay },
      { n: 3 as const, label: strings.stepConnect },
      { n: 4 as const, label: strings.stepPlaySetup },
      { n: 5 as const, label: strings.stepTesting },
      { n: 6 as const, label: strings.stepProduction }
    ],
    [strings]
  );

  const currentStepLabel = steps[mission.activeStep - 1]?.label || strings.stepPlan;

  const renderOperationalBar = () => {
    switch (mission.stageKind) {
      case "new":
        return (
          <div className="ws-hud-op-row">
            <p className="ws-hud-summary">{strings.hudNewSummary}</p>
            <div className="ws-hud-actions">
              <button
                type="button"
                className="ws-btn-primary ws-btn-xs"
                disabled={isOffline}
                onClick={onChoosePlan}
              >
                <Sparkles size={13} aria-hidden="true" />
                <span>{strings.hudChoosePlanCta}</span>
              </button>
            </div>
          </div>
        );

      case "pending_payment":
        return (
          <div className="ws-hud-op-row">
            <p className="ws-hud-summary">{strings.hudPendingSummary}</p>
            <div className="ws-hud-actions">
              {mission.orderId ? (
                <button
                  type="button"
                  className="ws-btn-primary ws-btn-xs"
                  disabled={isOffline}
                  onClick={() => onVerifyPayment(mission.orderId!)}
                >
                  <span>{strings.hudVerifyPaymentCta}</span>
                </button>
              ) : null}
              <button
                type="button"
                className="ws-btn-secondary ws-btn-xs"
                onClick={() =>
                  mission.orderId
                    ? onOpenInspector("order_detail", { orderId: mission.orderId })
                    : onOpenInspector("billing")
                }
              >
                <span>{strings.hudViewOrderCta}</span>
              </button>
            </div>
          </div>
        );

      case "review_required":
        return (
          <div className="ws-hud-op-row">
            <p className="ws-hud-summary">{strings.hudReviewSummary}</p>
            <div className="ws-hud-actions">
              <button
                type="button"
                className="ws-btn-secondary ws-btn-xs"
                onClick={() =>
                  mission.orderId
                    ? onOpenInspector("order_detail", { orderId: mission.orderId })
                    : onOpenInspector("billing")
                }
              >
                <span>{strings.hudViewOrderCta}</span>
              </button>
            </div>
          </div>
        );

      case "paid_unbound":
        return (
          <div className="ws-hud-op-row">
            <p className="ws-hud-summary">
              {strings.hudPaidSummary}
              {mission.availablePlansCount > 1 ? ` (${mission.availablePlansCount})` : ""}
            </p>
            <div className="ws-hud-actions">
              <button
                type="button"
                className="ws-btn-primary ws-btn-xs"
                disabled={isOffline}
                onClick={onConnectApp}
              >
                <Smartphone size={13} aria-hidden="true" />
                <span>{strings.hudConnectAppCta}</span>
              </button>
            </div>
          </div>
        );

      case "setup_required":
        return (
          <div className="ws-hud-op-row">
            <p className="ws-hud-summary">{strings.hudSetupSummary}</p>
            <div className="ws-hud-actions">
              {mission.campaignId ? (
                <button
                  type="button"
                  className="ws-btn-primary ws-btn-xs"
                  onClick={() => {
                    if (activeThread?.kind !== "campaign" && mission.campaignThreadId) {
                      onSelectThread(mission.campaignThreadId);
                    }
                    onCompleteSetup(mission.campaignId!);
                  }}
                >
                  <span>{strings.hudCompleteSetupCta}</span>
                </button>
              ) : null}
              <CopyButton
                value={mission.googleGroup}
                label={strings.hudCopyGroupCta}
                copiedLabel={strings.copiedLabel}
                toastText={`${strings.copiedToastPrefix} ${mission.googleGroup}`}
                className="ws-btn-secondary ws-btn-xs"
                onCopied={onToast}
              />
              {mission.campaignId ? (
                <button
                  type="button"
                  className="ws-btn-secondary ws-btn-xs"
                  disabled={isOffline}
                  onClick={() => onOpenAutoSync(mission.campaignId!)}
                >
                  <ShieldCheck size={13} aria-hidden="true" />
                  <span>{strings.hudAutoSyncCta}</span>
                </button>
              ) : null}
            </div>
          </div>
        );

      case "waiting_testers":
      case "active_testing": {
        const dayText =
          mission.observedDays !== null && mission.observedDays > 0
            ? strings.hudDayTemplate
                .replace("{day}", String(mission.observedDays))
                .replace("{target}", String(mission.targetDays))
            : isHydratingDetail
              ? strings.hudSyncingTelemetry
              : strings.hudClockNotStarted;
        const optInText =
          mission.observedHumanOptIns !== null
            ? `${strings.hudObservedOptIns}: ${mission.observedHumanOptIns}`
            : isHydratingDetail
              ? `${strings.hudObservedOptIns}: …`
              : `${strings.hudObservedOptIns}: ${strings.notMeasured}`;
        const qaText =
          mission.qaRunCount !== null && mission.qaRunCount > 0
            ? `${strings.hudHardwareQa}: ${mission.qaLastState || strings.hudRecordedLabel} (${mission.qaRunCount})`
            : isHydratingDetail
              ? `${strings.hudHardwareQa}: …`
              : `${strings.hudHardwareQa}: ${strings.notMeasured}`;

        return (
          <div className="ws-hud-op-row">
            <div className="ws-hud-telemetry" aria-label="Authoritative service telemetry">
              <span className="ws-hud-pill ws-hud-pill-accent">{dayText}</span>
              <span className="ws-hud-pill">{optInText}</span>
              <span className="ws-hud-pill ws-hud-pill-qa" title={strings.humanVsQaDisclaimer}>
                {qaText}
              </span>
            </div>
            <div className="ws-hud-actions">
              {mission.campaignId ? (
                <>
                  <button
                    type="button"
                    className="ws-btn-primary ws-btn-xs"
                    onClick={() => onOpenInspector("campaign_results", { campaignId: mission.campaignId })}
                  >
                    <Layers size={13} aria-hidden="true" />
                    <span>{strings.hudQaEvidenceCta}</span>
                  </button>
                  <button
                    type="button"
                    className="ws-btn-secondary ws-btn-xs"
                    onClick={() => onOpenInspector("campaign_upload", { campaignId: mission.campaignId })}
                  >
                    <Upload size={13} aria-hidden="true" />
                    <span>{strings.hudUploadApkCta}</span>
                  </button>
                  <button
                    type="button"
                    className="ws-btn-secondary ws-btn-xs"
                    onClick={() => onOpenInspector("campaign_production", { campaignId: mission.campaignId })}
                  >
                    <FileText size={13} aria-hidden="true" />
                    <span>{strings.hudProductionKitCta}</span>
                  </button>
                </>
              ) : null}
            </div>
          </div>
        );
      }

      case "completed":
        return (
          <div className="ws-hud-op-row">
            <p className="ws-hud-summary">
              <CheckCircle2 size={14} aria-hidden="true" className="ws-hud-inline-icon" />{" "}
              {strings.hudCompletedSummary}
            </p>
            <div className="ws-hud-actions">
              {mission.campaignId ? (
                <>
                  <button
                    type="button"
                    className="ws-btn-primary ws-btn-xs"
                    onClick={() => onOpenInspector("campaign_production", { campaignId: mission.campaignId })}
                  >
                    <span>{strings.hudProductionKitCta}</span>
                  </button>
                  <button
                    type="button"
                    className="ws-btn-secondary ws-btn-xs"
                    onClick={() => onOpenInspector("campaign_report", { campaignId: mission.campaignId })}
                  >
                    <span>{strings.hudFinalReportCta}</span>
                  </button>
                </>
              ) : null}
              <button
                type="button"
                className="ws-btn-secondary ws-btn-xs"
                onClick={onChoosePlan}
              >
                <span>{strings.hudTestNextAppCta}</span>
              </button>
            </div>
          </div>
        );
    }
  };

  return (
    <section
      className={`ws-mission-hud${compact ? " compact" : ""}`}
      aria-label={strings.missionLabel}
      data-mission-stage={mission.stageKind}
      data-mission-step={mission.activeStep}
    >
      <div className="ws-mission-inner">
        {compact ? (
          /* Compact 1-line strip when scrolled down on compact/short viewports (0 duplicate hidden DOM buttons!) */
          <div className="ws-hud-compact-bar">
            <span className="ws-hud-step-chip">
              {mission.activeStep}/6 · {currentStepLabel}
            </span>
            {mission.stageKind === "active_testing" && mission.observedDays ? (
              <span className="ws-hud-compact-meta">
                {strings.hudDayTemplate
                  .replace("{day}", String(mission.observedDays))
                  .replace("{target}", String(mission.targetDays))}
              </span>
            ) : null}
            <div className="ws-hud-compact-cta">
              {mission.stageKind === "new" ? (
                <button type="button" className="ws-btn-primary ws-btn-xs" disabled={isOffline} onClick={onChoosePlan}>
                  {strings.hudChoosePlanCta}
                </button>
              ) : mission.stageKind === "setup_required" ? (
                <CopyButton
                  value={mission.googleGroup}
                  label={strings.copyLabel}
                  copiedLabel={strings.copiedLabel}
                  toastText={`${strings.copiedToastPrefix} ${mission.googleGroup}`}
                  className="ws-btn-primary ws-btn-xs"
                  onCopied={onToast}
                />
              ) : mission.stageKind === "paid_unbound" ? (
                <button type="button" className="ws-btn-primary ws-btn-xs" disabled={isOffline} onClick={onConnectApp}>
                  {strings.hudConnectAppCta}
                </button>
              ) : mission.campaignId ? (
                <button
                  type="button"
                  className="ws-btn-primary ws-btn-xs"
                  onClick={() =>
                    onOpenInspector(
                      mission.stageKind === "completed" ? "campaign_production" : "campaign_results",
                      { campaignId: mission.campaignId }
                    )
                  }
                >
                  {mission.stageKind === "completed" ? strings.hudProductionKitCta : strings.hudQaEvidenceCta}
                </button>
              ) : null}
            </div>
          </div>
        ) : (
          <>
            {/* Full 6-Step Visual Play Production Track */}
            <ol className="ws-mission-steps" aria-label="6-step Google Play production progress">
              {steps.map((s) => {
                const isDone = mission.allDone || s.n < mission.activeStep;
                const isCurrent = !mission.allDone && s.n === mission.activeStep;
                return (
                  <li
                    key={s.n}
                    className={`ws-mission-step${isDone ? " done" : isCurrent ? " active" : ""}`}
                    aria-current={isCurrent ? "step" : undefined}
                  >
                    <span className="ws-step-dot" aria-hidden="true">
                      {isDone ? <Check size={10} /> : s.n}
                    </span>
                    <span className="ws-step-label">{s.label}</span>
                  </li>
                );
              })}
            </ol>

            {/* Stage-Aware 1-Click Operational Action Bar */}
            {renderOperationalBar()}
          </>
        )}
      </div>
    </section>
  );
};
