import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowRight,
  Ban,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  Clock,
  Copy,
  Image as ImageIcon,
  Loader2,
  Play,
  X
} from "lucide-react";
import { Button, Card, Modal, ProgressBar, Skeleton, StatusBadge, useToast } from "./Primitives";
import { consoleApi, createTrackedObjectUrl, revokeTrackedObjectUrl } from "../lib/api";
import { formatDateTime, formatPlanName } from "../lib/format";
import { fetchWithConcurrency } from "../pages/campaign/campaignHelpers";
import {
  ConsoleApiError,
  type CampaignLiveStatusResponse,
  type LiveAccountSlot,
  type LiveScreenshotItem,
  type SetupChecklistStep
} from "../lib/types";

export interface LiveTestingTrackerProps {
  campaignId: string;
  onOpenTab: (tab: "overview" | "setup" | "qa" | "production") => void;
}

const MIN_POLL_MS = 3000;
const MAX_POLL_MS = 60000;
const DEFAULT_POLL_MS = 15000;

function clampPollMs(ms: number | null | undefined): number {
  if (typeof ms !== "number" || !Number.isFinite(ms)) return DEFAULT_POLL_MS;
  return Math.max(MIN_POLL_MS, Math.min(MAX_POLL_MS, Math.round(ms)));
}

function formatDurationMs(ms: number | null | undefined): string {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return "";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  const mins = Math.floor(ms / 60000);
  const secs = Math.round((ms % 60000) / 1000);
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

function formatCooldown(seconds: number): string {
  const safe = Math.max(1, Math.ceil(seconds));
  if (safe >= 3600) return `${Math.ceil(safe / 3600)}h`;
  if (safe >= 60) return `${Math.ceil(safe / 60)}m`;
  return `${safe}s`;
}

function formatPlanDisplayName(name: string | null | undefined, tier: string): string {
  const base = (name || "").trim() || formatPlanName(tier);
  return /\bplan\b/i.test(base) ? base : `${base} Plan`;
}

function getStagePresentation(
  stage: CampaignLiveStatusResponse["pipeline_stage"],
  pollSec: number,
  isTabVisible: boolean
): {
  dotState: "live" | "queued" | "idle" | "attention";
  label: string;
} {
  switch (stage) {
    case "testing_live":
      return {
        dotState: "live",
        label: isTabVisible
          ? `Live testing in progress · Updating every ${pollSec}s`
          : "Live testing in progress · Paused while tab is hidden"
      };
    case "queued_for_device":
      return {
        dotState: "queued",
        label: isTabVisible ? `Queued for real device · Updating every ${pollSec}s` : "Queued for real device"
      };
    case "setup_required":
      return {
        dotState: "attention",
        label: "Setup required"
      };
    case "reviewing_setup":
      return {
        dotState: "queued",
        label: "Reviewing your Play Console setup"
      };
    case "ready_for_production":
      return {
        dotState: "idle",
        label: "Ready for Play Console"
      };
    case "paused_or_hold":
      return {
        dotState: "attention",
        label: "Testing paused"
      };
    case "daily_monitoring":
    default:
      return {
        dotState: "idle",
        label: "Setup complete · Daily testing active"
      };
  }
}

function getChecklistStatusLabel(status: SetupChecklistStep["status"]): string {
  switch (status) {
    case "done":
      return "Complete";
    case "active":
      return "In progress";
    case "attention":
      return "Action needed";
    case "pending":
    default:
      return "Pending";
  }
}

function getSlotStatusText(status: LiveAccountSlot["status"]): string {
  switch (status) {
    case "completed":
      return "Completed";
    case "running":
      return "Running now";
    case "blocked":
      return "Needs attention";
    case "failed":
      return "Failed";
    case "queued":
    default:
      return "Queued";
  }
}

function buildSlotTooltip(slot: LiveAccountSlot): string {
  const title = slot.anonymous_smoke ? "Smoke check" : slot.label || `Account #${slot.slot}`;
  const statusText = getSlotStatusText(slot.status);
  const dur = formatDurationMs(slot.duration_ms);
  return dur ? `${title} — ${statusText} (${dur})` : `${title} — ${statusText}`;
}

function isJobStatusActive(status: string | null | undefined): boolean {
  const s = String(status || "").toLowerCase();
  return s === "running" || s === "in_progress" || s === "queued" || s === "pending";
}

function getJobBadge(
  liveJob: NonNullable<CampaignLiveStatusResponse["live_job"]>
): { label: string; tone: "success" | "info" | "warning" | "neutral" } {
  if (liveJob.stopped_by_plan_limit) {
    return { label: "Auto-stopped at plan limit", tone: "success" };
  }
  const s = String(liveJob.status || "").toLowerCase();
  if (s === "running" || s === "in_progress") return { label: "Running now", tone: "info" };
  if (s === "queued" || s === "pending") return { label: "Queued", tone: "info" };
  if (s === "completed" || s === "passed") return { label: "Check completed", tone: "success" };
  if (s === "failed" || s === "blocked") return { label: "Needs attention", tone: "warning" };
  return { label: "Recorded", tone: "neutral" };
}

function extractCopyableDetail(detail: string): string | null {
  const trimmed = detail.trim();
  if (/^https:\/\/\S+$/i.test(trimmed)) return trimmed;
  if (/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(trimmed)) return trimmed;
  return null;
}

export const LiveTestingTracker: React.FC<LiveTestingTrackerProps> = ({ campaignId, onOpenTab }) => {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  // Visibility-aware polling
  const [isTabVisible, setIsTabVisible] = useState<boolean>(() =>
    typeof document !== "undefined" ? document.visibilityState !== "hidden" : true
  );
  const [checklistExpanded, setChecklistExpanded] = useState(false);
  const [selectedSlotNum, setSelectedSlotNum] = useState<number | null>(null);
  const [copiedStepKey, setCopiedStepKey] = useState<string | null>(null);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const handleVisibility = () => {
      setIsTabVisible(document.visibilityState !== "hidden");
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  const liveQuery = useQuery({
    queryKey: ["console", "live-status", campaignId],
    queryFn: ({ signal }) => consoleApi.getCampaignLiveStatus(campaignId, signal),
    enabled: Boolean(campaignId),
    refetchOnWindowFocus: true,
    refetchInterval: (query) => {
      if (!isTabVisible) return false;
      const pollMs = query.state.data?.recommended_poll_ms;
      return clampPollMs(pollMs);
    }
  });

  const data = liveQuery.data ?? null;

  // Auto-sync campaign detail & artifacts whenever live testing advances
  const prevSyncRef = useRef<{
    campaignId: string;
    completed: number;
    screenshots: number;
    status: string;
  } | null>(null);

  useEffect(() => {
    if (!data) return;
    const current = {
      campaignId,
      completed: data.live_job?.completed_accounts ?? 0,
      screenshots: data.health_summary.total_screenshots ?? 0,
      status: data.live_job?.status ?? ""
    };
    const prev = prevSyncRef.current;
    if (
      prev &&
      prev.campaignId === campaignId &&
      (prev.completed !== current.completed ||
        prev.screenshots !== current.screenshots ||
        prev.status !== current.status)
    ) {
      void queryClient.invalidateQueries({ queryKey: ["console", "campaign", campaignId] });
      void queryClient.invalidateQueries({ queryKey: ["console", "artifacts", campaignId] });
    }
    prevSyncRef.current = current;
  }, [
    campaignId,
    data,
    data?.live_job?.completed_accounts,
    data?.live_job?.status,
    data?.health_summary.total_screenshots,
    queryClient
  ]);

  // Manual QA Check trigger state
  const [triggeringQa, setTriggeringQa] = useState(false);

  const handleRunQaCheck = async () => {
    if (!campaignId || triggeringQa) return;
    setTriggeringQa(true);
    try {
      const res = await consoleApi.triggerCampaignQaRun(campaignId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["console", "live-status", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["console", "campaign", campaignId] })
      ]);
      const count = res.selected_accounts_count;
      pushToast({
        title: "Real-device QA check started",
        description:
          typeof count === "number" && count > 0
            ? `Queued up to ${count} test account${count === 1 ? "" : "s"} per your plan limit.`
            : "Your app is queued for an automated real-device check.",
        tone: "success"
      });
    } catch (err) {
      pushToast({
        title: "Could not start QA check",
        description: err instanceof ConsoleApiError ? err.message : "Please try again in a moment.",
        tone: "danger"
      });
    } finally {
      setTriggeringQa(false);
    }
  };

  // Safe 4x bounded-parallel blob fetching & keyboard Lightbox for live preview screenshots
  const previewShots: LiveScreenshotItem[] = useMemo(
    () => (data?.latest_screenshots ?? []).slice(0, 6),
    [data?.latest_screenshots]
  );

  const [blobUrls, setBlobUrls] = useState<Record<string, string>>({});
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const blobUrlsRef = useRef<Record<string, string>>({});

  useEffect(() => {
    if (previewShots.length === 0) return;
    let cancelled = false;
    const controller = new AbortController();

    const loadPreviews = async () => {
      const pending = previewShots.filter((s) => !blobUrlsRef.current[s.id]);
      await fetchWithConcurrency(
        pending,
        async (shot) => {
          const blob = await consoleApi.fetchArtifactBlob(shot.id, controller.signal);
          if (cancelled) return;
          const url = createTrackedObjectUrl(blob);
          blobUrlsRef.current[shot.id] = url;
          setBlobUrls((prev) => ({ ...prev, [shot.id]: url }));
        },
        4
      );
    };
    void loadPreviews();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [previewShots]);

  useEffect(() => {
    return () => {
      for (const url of Object.values(blobUrlsRef.current)) {
        revokeTrackedObjectUrl(url);
      }
      blobUrlsRef.current = {};
      setBlobUrls({});
      setLightboxIdx(null);
    };
  }, [campaignId]);

  useEffect(() => {
    if (lightboxIdx === null || previewShots.length === 0) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "ArrowRight") {
        setLightboxIdx((i) => (i === null ? null : (i + 1) % previewShots.length));
      } else if (ev.key === "ArrowLeft") {
        setLightboxIdx((i) => (i === null ? null : (i - 1 + previewShots.length) % previewShots.length));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxIdx, previewShots.length]);

  const handleCopyDetail = async (stepKey: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedStepKey(stepKey);
      pushToast({ title: "Copied to clipboard", description: val, tone: "success" });
      window.setTimeout(() => setCopiedStepKey((cur) => (cur === stepKey ? null : cur)), 1600);
    } catch {
      pushToast({ title: "Copy failed", description: "Copy the value from Play Setup.", tone: "danger" });
    }
  };

  // Pick a smart default slot to inspect (running > last completed > first slot)
  const slots = data?.live_job?.accounts ?? [];
  const activeSlot: LiveAccountSlot | null = useMemo(() => {
    if (slots.length === 0) return null;
    if (selectedSlotNum !== null) {
      const explicit = slots.find((s) => s.slot === selectedSlotNum);
      if (explicit) return explicit;
    }
    return (
      slots.find((s) => s.status === "running") ??
      [...slots].reverse().find((s) => s.status === "completed") ??
      slots[0] ??
      null
    );
  }, [selectedSlotNum, slots]);

  if (liveQuery.isLoading) {
    return (
      <Card>
        <div className="c-stack-sm">
          <Skeleton variant="title" />
          <Skeleton variant="card" />
        </div>
      </Card>
    );
  }

  if (liveQuery.isError || !data) {
    return null;
  }

  const pollSec = Math.max(1, Math.round(clampPollMs(data.recommended_poll_ms) / 1000));
  const stageInfo = getStagePresentation(data.pipeline_stage, pollSec, isTabVisible);
  const plan = data.plan_rules;
  const planDisplayName = formatPlanDisplayName(plan.name, plan.tier);
  const planRuleSummary = `${planDisplayName} · ${plan.target_testers} accounts / ${plan.service_days} days${plan.auto_stop_enabled ? " · Auto-stop" : ""}`;
  const planRuleTitle =
    plan.buffer_days > 0
      ? `${planDisplayName}: up to ${plan.target_testers} accounts across ${plan.service_days} service days (+${plan.buffer_days} buffer days)`
      : `${planDisplayName}: up to ${plan.target_testers} accounts across ${plan.service_days} service days`;

  const liveJob = data.live_job;
  const isJobActive =
    data.pipeline_stage === "testing_live" ||
    data.pipeline_stage === "queued_for_device" ||
    isJobStatusActive(liveJob?.status);

  let runBtnLabel = "Run QA Check";
  if (!data.manual_run.allowed) {
    if (isJobActive) {
      runBtnLabel = data.pipeline_stage === "queued_for_device" ? "Check queued" : "Check running";
    } else if (data.manual_run.cooldown_remaining_sec > 0) {
      runBtnLabel = `Next check in ${formatCooldown(data.manual_run.cooldown_remaining_sec)}`;
    } else if (plan.window_completed) {
      runBtnLabel = "Plan window complete";
    } else if (!data.setup_checklist.all_complete) {
      runBtnLabel = "Finish setup first";
    } else {
      runBtnLabel = "Run QA Check";
    }
  }

  const showProgressCard = Boolean(liveJob) || data.setup_checklist.all_complete;
  const safeProgressPct = liveJob
    ? Math.max(
        0,
        Math.min(
          100,
          Number.isFinite(liveJob.progress_pct)
            ? Math.round(liveJob.progress_pct)
            : Math.round((liveJob.completed_accounts / Math.max(1, liveJob.target_accounts)) * 100)
        )
      )
    : 0;

  const isSmokeOnly = Boolean(liveJob && liveJob.anonymous_smoke > 0 && liveJob.verified_accounts === 0);
  const slotCounts = liveJob
    ? liveJob.accounts.reduce(
        (acc, item) => {
          acc[item.status] = (acc[item.status] ?? 0) + 1;
          return acc;
        },
        {} as Record<LiveAccountSlot["status"], number>
      )
    : null;

  const activeShot: LiveScreenshotItem | null =
    lightboxIdx !== null ? (previewShots[lightboxIdx] ?? null) : null;

  const runBtnVariant = data.setup_checklist.all_complete && data.manual_run.allowed ? "primary" : "secondary";

  return (
    <>
      <Card className="c-live-card">
        <div className="c-stack">
          <div className="c-live-topbar">
            <div className="c-live-status-group" role="status" aria-live="polite">
              <span className="c-live-dot" data-state={stageInfo.dotState} aria-hidden="true" />
              <h2 className="c-live-stage-title">{stageInfo.label}</h2>
            </div>

            <div className="c-live-actions">
              <span className="c-plan-rule-pill" title={planRuleTitle}>
                {planRuleSummary}
              </span>
              <Button
                size="sm"
                variant={runBtnVariant}
                disabled={!data.manual_run.allowed || triggeringQa}
                loading={triggeringQa}
                title={!data.manual_run.allowed && data.manual_run.reason ? data.manual_run.reason : undefined}
                onClick={() => void handleRunQaCheck()}
              >
                {!triggeringQa ? <Play size={13} aria-hidden="true" /> : null}
                {runBtnLabel}
              </Button>
            </div>
          </div>

          <div className="c-stack-xs">
            <div className="c-row-between">
              <div className="c-row">
                <span className="c-live-subhead">Setup &amp; Launch Checklist</span>
                <span className="c-subtle">
                  {data.setup_checklist.completed_count} of {data.setup_checklist.total_count} complete
                </span>
              </div>
              <div className="c-row">
                {data.setup_checklist.all_complete ? (
                  <>
                    <StatusBadge label="Setup complete" tone="success" />
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setChecklistExpanded((v) => !v)}
                    >
                      {checklistExpanded ? (
                        <>
                          Compact <ChevronUp size={13} aria-hidden="true" />
                        </>
                      ) : (
                        <>
                          Details <ChevronDown size={13} aria-hidden="true" />
                        </>
                      )}
                    </Button>
                  </>
                ) : (
                  <Button size="sm" variant="primary" onClick={() => onOpenTab("setup")}>
                    Finish setup
                    <ArrowRight size={14} aria-hidden="true" />
                  </Button>
                )}
              </div>
            </div>

            <ol
              className="c-checklist-grid"
              data-compact={data.setup_checklist.all_complete && !checklistExpanded ? "true" : "false"}
              aria-label="Setup and launch readiness checklist"
            >
              {data.setup_checklist.steps.map((step) => {
                const statusSr = getChecklistStatusLabel(step.status);
                const copyVal = extractCopyableDetail(step.detail);
                const expanded = checklistExpanded || !data.setup_checklist.all_complete;
                return (
                  <li key={step.key} className="c-checklist-step" data-status={step.status}>
                    {step.status === "done" ? (
                      <CheckCircle2 size={14} className="c-checklist-icon" aria-hidden="true" />
                    ) : step.status === "active" ? (
                      <Clock size={14} className="c-checklist-icon" aria-hidden="true" />
                    ) : step.status === "attention" ? (
                      <AlertCircle size={14} className="c-checklist-icon" aria-hidden="true" />
                    ) : (
                      <Circle size={14} className="c-checklist-icon" aria-hidden="true" />
                    )}
                    <div className="c-checklist-copy">
                      <span className="c-checklist-label">
                        {step.label}
                        <span className="c-sr-only"> ({statusSr})</span>
                      </span>
                      <span
                        className="c-checklist-detail"
                        data-expanded={checklistExpanded ? "true" : "false"}
                        title={step.detail}
                      >
                        {step.detail}
                      </span>
                      {copyVal && expanded ? (
                        <button
                          type="button"
                          className="c-checklist-copy-btn"
                          onClick={() => void handleCopyDetail(step.key, copyVal)}
                        >
                          {copiedStepKey === step.key ? (
                            <Check size={11} aria-hidden="true" />
                          ) : (
                            <Copy size={11} aria-hidden="true" />
                          )}
                          {copiedStepKey === step.key ? "Copied" : "Copy"}
                        </button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Plan-Enforced Live Account Progress + Interactive Slot Inspector + Screenshots */}
          {showProgressCard ? (
            <>
              <div className="c-divider" />

              <div className="c-stack-sm">
                <div className="c-row-between">
                  <div>
                    <h2 className="c-section-title">Real-Time Device Testing</h2>
                    <p className="c-subtle">
                      {liveJob
                        ? isSmokeOnly
                          ? "Smoke & visual check completed on a real Android device (counted separately from your real human closed testers)."
                          : `Automatically tests up to your ${planDisplayName} limit (${liveJob.target_accounts} of ${plan.target_testers} accounts) and stops automatically when finished. Automated device checks are counted separately from your real human closed testers.`
                        : `Automatically tests up to your ${planDisplayName} limit (${plan.effective_account_cap || plan.target_testers} of ${plan.target_testers} accounts across ${plan.service_days} days) and stops automatically when finished. Automated device checks are counted separately from your real human closed testers.`}
                    </p>
                  </div>
                  {liveJob ? (
                    <StatusBadge label={getJobBadge(liveJob).label} tone={getJobBadge(liveJob).tone} />
                  ) : (
                    <StatusBadge label="Ready to run" tone="neutral" />
                  )}
                </div>

                <div className={previewShots.length > 0 ? "c-live-device-split" : "c-stack-sm"}>
                  <div className="c-stack-sm">
                    {liveJob ? (
                      <div className="c-stack-sm">
                        <div className="c-row-between">
                          <div className="c-live-progress-meta">
                            <strong>
                              {liveJob.completed_accounts} of {liveJob.target_accounts} accounts completed (
                              {safeProgressPct}%)
                            </strong>
                            {liveJob.stopped_by_plan_limit ? (
                              <span className="c-live-autostop-note">
                                {liveJob.completed_accounts}/{liveJob.target_accounts} completed — stopped automatically
                                per plan limit
                              </span>
                            ) : liveJob.verified_accounts > 0 ? (
                              <span className="c-subtle">{liveJob.verified_accounts} verified</span>
                            ) : null}
                          </div>
                          <span className="c-subtle">
                            Updated {formatDateTime(liveJob.updated_at || liveJob.completed_at || data.as_of)}
                          </span>
                        </div>

                        <ProgressBar
                          value={safeProgressPct}
                          max={100}
                          label={`Real-time device testing progress: ${liveJob.completed_accounts} of ${liveJob.target_accounts} accounts completed (${safeProgressPct}%)`}
                        />

                        {liveJob.accounts.length > 0 ? (
                          <div className="c-stack-xs">
                            <div
                              className="c-slot-grid"
                              role="list"
                              aria-label="Per-account real-time testing status"
                            >
                              {liveJob.accounts.map((slot) => {
                                const tooltip = buildSlotTooltip(slot);
                                const slotText = slot.anonymous_smoke ? "Smoke" : `#${slot.slot}`;
                                const isSelected = activeSlot?.slot === slot.slot;
                                return (
                                  <div
                                    key={`${slot.slot}-${slot.opaque_id}`}
                                    role="listitem"
                                    className="c-slot-listitem"
                                    data-status={slot.status}
                                  >
                                    <button
                                      type="button"
                                      className="c-slot-tile"
                                      data-status={slot.status}
                                      aria-pressed={isSelected}
                                      title={tooltip}
                                      aria-label={tooltip}
                                      onClick={() => setSelectedSlotNum(slot.slot)}
                                    >
                                      {slot.status === "completed" ? (
                                        <Check size={12} aria-hidden="true" />
                                      ) : slot.status === "running" ? (
                                        <Loader2 size={12} className="c-spin" aria-hidden="true" />
                                      ) : slot.status === "blocked" ? (
                                        <Ban size={12} aria-hidden="true" />
                                      ) : slot.status === "failed" ? (
                                        <X size={12} aria-hidden="true" />
                                      ) : (
                                        <Clock size={12} aria-hidden="true" />
                                      )}
                                      <span>{slotText}</span>
                                    </button>
                                  </div>
                                );
                              })}
                            </div>

                            {slotCounts ? (
                              <div className="c-live-slot-legend">
                                {slotCounts.completed ? <span>{slotCounts.completed} completed</span> : null}
                                {slotCounts.running ? <span>{slotCounts.running} running</span> : null}
                                {slotCounts.queued ? <span>{slotCounts.queued} queued</span> : null}
                                {slotCounts.blocked ? <span>{slotCounts.blocked} blocked</span> : null}
                                {slotCounts.failed ? <span>{slotCounts.failed} failed</span> : null}
                              </div>
                            ) : null}

                            {/* Interactive Slot Inspector (Accessible on Touch & Desktop) */}
                            {activeSlot ? (
                              <div className="c-slot-inspector" role="region" aria-label="Selected slot details">
                                <div className="c-row-between">
                                  <div className="c-row">
                                    <strong>
                                      {activeSlot.anonymous_smoke
                                        ? "Anonymous Device Smoke Check"
                                        : activeSlot.label || `Device Account #${activeSlot.slot}`}
                                    </strong>
                                    <StatusBadge
                                      label={getSlotStatusText(activeSlot.status)}
                                      tone={
                                        activeSlot.status === "completed"
                                          ? "success"
                                          : activeSlot.status === "running"
                                            ? "info"
                                            : activeSlot.status === "blocked" || activeSlot.status === "failed"
                                              ? "warning"
                                              : "neutral"
                                      }
                                    />
                                  </div>
                                  <span className="c-subtle">
                                    Automated real-device QA · Separate from human testers
                                  </span>
                                </div>

                                <div className="c-slot-inspector-grid">
                                  <div className="c-slot-inspector-meta">
                                    <span className="c-slot-inspector-label">Mode</span>
                                    <span className="c-slot-inspector-val">
                                      {activeSlot.anonymous_smoke ? "Guest / Smoke" : "Signed-in Device Session"}
                                    </span>
                                  </div>
                                  <div className="c-slot-inspector-meta">
                                    <span className="c-slot-inspector-label">Duration</span>
                                    <span className="c-slot-inspector-val">
                                      {formatDurationMs(activeSlot.duration_ms) || "—"}
                                    </span>
                                  </div>
                                  <div className="c-slot-inspector-meta">
                                    <span className="c-slot-inspector-label">Verification</span>
                                    <span className="c-slot-inspector-val">
                                      {activeSlot.verified ? "Evidence Verified" : "Pending"}
                                    </span>
                                  </div>
                                  <div className="c-slot-inspector-meta">
                                    <span className="c-slot-inspector-label">Last Activity</span>
                                    <span className="c-slot-inspector-val">
                                      {formatDateTime(activeSlot.completed_at || activeSlot.started_at)}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <p className="c-muted">
                        No automated device check has run yet. Select Run QA Check above or upload an APK build in Play
                        Setup to begin live verification.
                      </p>
                    )}

                    {/* Compact Live Device Health Bar */}
                    <div className="c-health-strip" role="region" aria-label="Live device health summary">
                      <div className="c-health-metrics">
                        <div className="c-health-item">
                          <span>Device:</span>
                          <span
                            className="c-health-status"
                            data-online={data.health_summary.device_online ? "true" : "false"}
                          >
                            <span className="c-health-dot" aria-hidden="true" />
                            {data.health_summary.device_online ? "Online" : "Standby"}
                          </span>
                        </div>

                        <div className="c-health-item">
                          <span>Observed Crashes:</span>
                          <span
                            className="c-health-val"
                            data-alert={data.health_summary.crashes_detected > 0 ? "true" : undefined}
                          >
                            {data.health_summary.crashes_detected}
                          </span>
                        </div>

                        <div className="c-health-item">
                          <span>Observed ANRs:</span>
                          <span
                            className="c-health-val"
                            data-alert={data.health_summary.anrs_detected > 0 ? "true" : undefined}
                          >
                            {data.health_summary.anrs_detected}
                          </span>
                        </div>

                        <div className="c-health-item">
                          <span>Screenshots:</span>
                          <span className="c-health-val">{data.health_summary.total_screenshots}</span>
                        </div>
                      </div>

                      <Button size="sm" variant="ghost" onClick={() => onOpenTab("qa")}>
                        View full QA &amp; screenshots
                        <ArrowRight size={14} aria-hidden="true" />
                      </Button>
                    </div>
                  </div>

                  {/* Auto-Refreshing Live Screenshots Thumbnail Strip */}
                  {previewShots.length > 0 ? (
                    <div className="c-stack-xs">
                      <h3 className="c-live-subhead">Latest device screenshots</h3>
                      <div className="c-live-thumbs">
                        {previewShots.map((shot, idx) => {
                          const url = blobUrls[shot.id];
                          const shotLabel = `Open live screenshot ${idx + 1} captured ${formatDateTime(shot.created_at)}`;
                          return (
                            <button
                              key={shot.id}
                              type="button"
                              className="c-live-thumb-btn"
                              aria-label={shotLabel}
                              onClick={() => setLightboxIdx(idx)}
                            >
                              {url ? (
                                <img
                                  src={url}
                                  alt={`Live device screenshot ${idx + 1}`}
                                  className="c-live-thumb-img"
                                  loading="lazy"
                                />
                              ) : (
                                <div className="c-live-thumb-placeholder" aria-hidden="true">
                                  <ImageIcon size={18} />
                                </div>
                              )}
                              <span className="c-live-thumb-meta">
                                {shot.case_id ? `${shot.case_id} · ` : ""}
                                {formatDateTime(shot.created_at)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </>
          ) : null}
        </div>
      </Card>

      {/* Full-Resolution Live Screenshot Lightbox */}
      <Modal
        open={lightboxIdx !== null && Boolean(activeShot)}
        onClose={() => setLightboxIdx(null)}
        title={
          activeShot
            ? `Device Screenshot ${(lightboxIdx ?? 0) + 1} of ${previewShots.length}`
            : "Device Screenshot"
        }
        wide
      >
        {activeShot ? (
          <div className="c-stack">
            {blobUrls[activeShot.id] ? (
              <img
                src={blobUrls[activeShot.id]}
                alt="Full resolution automated device screenshot"
                className="c-lightbox-img"
              />
            ) : (
              <Skeleton variant="card" />
            )}
            <div className="c-row-between">
              <span className="c-subtle">
                {activeShot.case_id ? `${activeShot.case_id} · ` : ""}Captured {formatDateTime(activeShot.created_at)}
              </span>
              {previewShots.length > 1 ? (
                <div className="c-row">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setLightboxIdx((i) => (i === null ? 0 : (i - 1 + previewShots.length) % previewShots.length))
                    }
                  >
                    <ChevronLeft size={15} aria-hidden="true" />
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setLightboxIdx((i) => (i === null ? 0 : (i + 1) % previewShots.length))}
                  >
                    Next
                    <ChevronRight size={15} aria-hidden="true" />
                  </Button>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  );
};
