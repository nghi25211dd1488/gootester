import React, { useId } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Circle,
  Info,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles
} from "lucide-react";
import { consoleApi } from "../lib/api";
import type { BadgeTone } from "../lib/format";
import type {
  CampaignReadinessResponse,
  ReadinessNextAction,
  ReadinessSignalItem,
  StreakShieldSummary
} from "../lib/types";
import { Button, Card, ProgressBar, StatusBadge } from "./Primitives";

export interface PlayReadinessCardProps {
  campaignId: string;
  onOpenTab: (tab: "overview" | "setup" | "qa" | "production") => void;
  compact?: boolean;
}

function getBandPresentation(band: CampaignReadinessResponse["band"]): { label: string; tone: BadgeTone } {
  switch (band) {
    case "ready":
      return { label: "Ready to Apply", tone: "success" };
    case "on_track":
      return { label: "On Track", tone: "info" };
    case "needs_attention":
    default:
      return { label: "Action Recommended", tone: "warning" };
  }
}

function getShieldPresentation(status: StreakShieldSummary["status"]): {
  title: string;
  shortLabel: string;
  tone: BadgeTone;
} {
  switch (status) {
    case "protected":
      return {
        title: "14-Day Streak Shield · Protected",
        shortLabel: "Protected",
        tone: "success"
      };
    case "standby_ready":
      return {
        title: "14-Day Streak Shield · Standby Pool Ready",
        shortLabel: "Standby Pool Ready",
        tone: "info"
      };
    case "attention":
    default:
      return {
        title: "14-Day Streak Shield · Needs Attention",
        shortLabel: "Needs Attention",
        tone: "warning"
      };
  }
}

function getSignalStatusText(status: ReadinessSignalItem["status"]): string {
  switch (status) {
    case "pass":
      return "Strong";
    case "warning":
      return "Needs review";
    case "blocker":
      return "Action required";
    case "info":
      return "Info";
    case "not_measured":
    default:
      return "Not measured yet";
  }
}

function getTabActionLabel(tab: ReadinessNextAction["target_tab"]): string {
  switch (tab) {
    case "setup":
      return "Open Play Setup";
    case "qa":
      return "Open Testers & QA";
    case "production":
      return "Open Production Kit";
    case "overview":
    default:
      return "View Overview";
  }
}

function selectTopAction(actions: ReadinessNextAction[]): ReadinessNextAction | null {
  if (!actions || actions.length === 0) return null;
  const rank: Record<ReadinessNextAction["priority"], number> = { high: 0, medium: 1, low: 2 };
  const sorted = [...actions].sort((a, b) => (rank[a.priority] ?? 3) - (rank[b.priority] ?? 3));
  return sorted[0] ?? null;
}

export const PlayReadinessCard: React.FC<PlayReadinessCardProps> = ({
  campaignId,
  onOpenTab,
  compact = false
}) => {
  const headingId = useId();
  const readinessQuery = useQuery({
    queryKey: ["console", "readiness", campaignId],
    queryFn: ({ signal }) => consoleApi.getCampaignReadiness(campaignId, signal),
    enabled: Boolean(campaignId)
  });

  if (readinessQuery.isLoading || readinessQuery.isError || !readinessQuery.data) {
    return null;
  }

  const data = readinessQuery.data;
  const clampedScore = Math.max(0, Math.min(100, Math.round(Number.isFinite(data.score) ? data.score : 0)));
  const bandInfo = getBandPresentation(data.band);
  const shield = data.streak_shield;
  const shieldInfo = getShieldPresentation(shield.status);
  const coach = data.iteration_coach;
  const topAction = selectTopAction(data.next_actions);

  if (compact) {
    return (
      <Card tight className="c-readiness-card c-readiness-compact">
        <div className="c-stack-sm">
          <div className="c-readiness-head">
            <div className="c-readiness-score-wrap">
              <div
                className="c-readiness-score-badge c-readiness-score-badge-sm"
                data-band={data.band}
                role="img"
                aria-label={`Google Play Readiness Score: ${clampedScore} out of 100`}
              >
                <span className="c-readiness-score-num">{clampedScore}</span>
                <span className="c-readiness-score-den">/100</span>
              </div>
              <div className="c-readiness-title-block">
                <div className="c-row">
                  <h2 id={headingId} className="c-section-title">
                    Executive Readiness Summary
                  </h2>
                  <StatusBadge label={bandInfo.label} tone={bandInfo.tone} />
                </div>
                <p className="c-subtle">
                  Evidence-based preparation summary across {data.signals.length} Google Play review signals. Final
                  approval is always Google Play&apos;s independent decision.
                </p>
              </div>
            </div>
          </div>

          <div className="c-readiness-compact-grid">
            <div className="c-readiness-compact-cell" data-status={shield.status}>
              <div className="c-stat-label">14-Day Streak Shield</div>
              <div className="c-readiness-compact-val">{shieldInfo.shortLabel}</div>
              <div className="c-subtle">
                {shield.active_testers} active vs {shield.floor_testers}-tester floor
                {shield.auto_replaced_count > 0
                  ? ` · Auto-replaced ${shield.auto_replaced_count} dropped ${shield.auto_replaced_count === 1 ? "tester" : "testers"}`
                  : shield.standby_pool_available > 0
                    ? ` · ${shield.standby_pool_available} standby ready`
                    : ""}
              </div>
            </div>

            <div className="c-readiness-compact-cell">
              <div className="c-stat-label">Release Iterations</div>
              <div className="c-readiness-compact-val">
                {coach.releases_count} {coach.releases_count === 1 ? "build" : "builds"} tested
              </div>
              <div className="c-subtle">
                {coach.latest_version_label
                  ? `Latest: ${coach.latest_version_label}`
                  : `Recommended: ${coach.recommended_min_releases}+ builds`}
              </div>
            </div>

            <div className="c-readiness-compact-cell">
              <div className="c-stat-label">Review Signals</div>
              <div className="c-readiness-compact-val">
                {data.signals.filter((s) => s.status === "pass").length} / {data.signals.length} strong
              </div>
              <div className="c-subtle">Real human testers counted separately from automated device QA</div>
            </div>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card className="c-readiness-card">
      <div className="c-stack">
        {/* Score Header */}
        <div className="c-readiness-head">
          <div className="c-readiness-score-wrap">
            <div
              className="c-readiness-score-badge"
              data-band={data.band}
              role="img"
              aria-label={`Google Play Readiness Score: ${clampedScore} out of 100`}
            >
              <span className="c-readiness-score-num">{clampedScore}</span>
              <span className="c-readiness-score-den">/100</span>
            </div>

            <div className="c-readiness-title-block">
              <div className="c-row">
                <h2 id={headingId} className="c-section-title">
                  Google Play Readiness Score
                </h2>
                <StatusBadge label={bandInfo.label} tone={bandInfo.tone} />
              </div>
              <p className="c-muted">
                Evidence-based preparation score across 6 Google Play review signals. Final approval is always Google
                Play&apos;s decision.
              </p>
            </div>
          </div>
        </div>

        <ProgressBar
          value={clampedScore}
          max={100}
          label={`Google Play Readiness progress: ${clampedScore} out of 100`}
        />

        {/* 14-Day Streak Shield Strip */}
        <div
          className="c-shield-bar"
          data-status={shield.status}
          role="region"
          aria-label="14-Day Streak Shield status"
        >
          <div className="c-shield-title-group">
            {shield.status === "protected" ? (
              <ShieldCheck size={17} className="c-shield-icon" aria-hidden="true" />
            ) : shield.status === "standby_ready" ? (
              <Shield size={17} className="c-shield-icon" aria-hidden="true" />
            ) : (
              <ShieldAlert size={17} className="c-shield-icon" aria-hidden="true" />
            )}
            <span>{shieldInfo.title}</span>
          </div>

          <div className="c-shield-metrics">
            <span>
              <strong>{shield.active_testers}</strong> active human{" "}
              {shield.active_testers === 1 ? "tester" : "testers"} ({shield.floor_testers}-tester floor
              {shield.buffer_above_floor > 0 ? `, +${shield.buffer_above_floor} buffer` : ""})
            </span>
            <span>
              <strong>{shield.standby_pool_available}</strong> standby available
            </span>
            {shield.auto_replaced_count > 0 ? (
              <span className="c-shield-pill">
                Auto-replaced {shield.auto_replaced_count} dropped{" "}
                {shield.auto_replaced_count === 1 ? "tester" : "testers"}
              </span>
            ) : null}
            {shield.unreplaced_dropouts > 0 ? (
              <span className="c-shield-pill" data-tone="warning">
                {shield.unreplaced_dropouts} unreplaced{" "}
                {shield.unreplaced_dropouts === 1 ? "dropout" : "dropouts"}
              </span>
            ) : null}
          </div>
        </div>

        {/* 6-Signal Readiness Grid */}
        <ul className="c-signal-grid" aria-label="Google Play readiness signals">
          {data.signals.map((sig) => {
            const srStatus = getSignalStatusText(sig.status);
            return (
              <li key={sig.key} className="c-signal-item" data-status={sig.status}>
                <div className="c-signal-top">
                  <span className="c-signal-label-wrap">
                    {sig.status === "pass" ? (
                      <CheckCircle2 size={15} className="c-signal-icon" aria-hidden="true" />
                    ) : sig.status === "warning" ? (
                      <AlertTriangle size={15} className="c-signal-icon" aria-hidden="true" />
                    ) : sig.status === "blocker" ? (
                      <ShieldAlert size={15} className="c-signal-icon" aria-hidden="true" />
                    ) : sig.status === "info" ? (
                      <Info size={15} className="c-signal-icon" aria-hidden="true" />
                    ) : (
                      <Circle size={15} className="c-signal-icon" aria-hidden="true" />
                    )}
                    <span className="c-signal-label">
                      {sig.label}
                      <span className="c-sr-only"> ({srStatus})</span>
                    </span>
                  </span>
                  <span className="c-signal-score">
                    {sig.score}/{sig.max_score}
                  </span>
                </div>
                <p className="c-signal-detail">{sig.detail}</p>
              </li>
            );
          })}
        </ul>

        {/* Build Iteration Coach Banner */}
        {coach.needs_iteration_update ? (
          <div className="c-coach-banner" role="status">
            <div className="c-coach-copy">
              <div className="c-coach-title">
                <Sparkles size={15} aria-hidden="true" />
                <span>Build Iteration Coach — Ship a v2 update during your 14-day test</span>
              </div>
              <p className="c-coach-detail">
                {coach.advice ||
                  'Publishing at least one updated build during closed testing helps show active iteration and avoid Google Play\'s "More testing required" outcome.'}
              </p>
              <span className="c-coach-meta">
                {coach.releases_count} of {coach.recommended_min_releases} recommended builds recorded
                {coach.latest_version_label ? ` · Latest: ${coach.latest_version_label}` : ""}
              </span>
            </div>
            <Button size="sm" variant="secondary" onClick={() => onOpenTab("setup")}>
              Upload update
              <ArrowRight size={14} aria-hidden="true" />
            </Button>
          </div>
        ) : null}

        {/* Top Prioritized Next Action */}
        {topAction ? (
          <div className="c-readiness-action">
            <div className="c-readiness-action-copy">
              <div className="c-alert-title">{topAction.title}</div>
              <p className="c-muted">{topAction.detail}</p>
            </div>
            <Button
              size="sm"
              variant={topAction.priority === "high" ? "primary" : "secondary"}
              onClick={() => onOpenTab(topAction.target_tab)}
            >
              {getTabActionLabel(topAction.target_tab)}
              <ArrowRight size={14} aria-hidden="true" />
            </Button>
          </div>
        ) : null}

        <p className="c-subtle">
          Real human testers are tracked independently from automated real-device checks. GOOtester prepares structured
          evidence — Google Play decides production approval.
        </p>
      </div>
    </Card>
  );
};
