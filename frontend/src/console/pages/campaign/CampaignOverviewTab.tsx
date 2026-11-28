import React, { useMemo, useState } from "react";
import { CalendarDays } from "lucide-react";
import { LiveTestingTracker } from "../../components/LiveTestingTracker";
import { PlayReadinessCard } from "../../components/PlayReadinessCard";
import { Button, Card, DayCalendar, StatusBadge } from "../../components/Primitives";
import { formatDate, formatDateTime } from "../../lib/format";
import type { CampaignDetailResponse } from "../../lib/types";
import { plainActivityLabel, type CampaignTab } from "./campaignHelpers";

export interface CampaignOverviewTabProps {
  campaignId: string;
  detail: CampaignDetailResponse;
  targetDays: number;
  progressHeadline: string;
  onSelectTab: (tab: CampaignTab) => void;
}

export const CampaignOverviewTab: React.FC<CampaignOverviewTabProps> = ({
  campaignId,
  detail,
  targetDays,
  progressHeadline,
  onSelectTab
}) => {
  const [selectedDayIdx, setSelectedDayIdx] = useState<number | null>(() => {
    const activeDay = [...(detail.day_calendar ?? [])]
      .reverse()
      .find((d) => d.state === "observed" || d.state === "partial");
    return activeDay?.day_index ?? null;
  });

  const selectedDay = useMemo(
    () => (detail.day_calendar ?? []).find((d) => d.day_index === selectedDayIdx) ?? null,
    [detail.day_calendar, selectedDayIdx]
  );

  const decState = detail.latest_google_decision?.decision_state;

  return (
    <div className="c-mission-grid">
      {/* Left Column: Live Testing Operations & 14+2 Day Continuity Calendar */}
      <div className="c-mission-col">
        <LiveTestingTracker campaignId={campaignId} onOpenTab={onSelectTab} />

        <Card>
          <div className="c-stack-sm">
            <div className="c-row-between">
              <div>
                <h2 className="c-section-title">{progressHeadline}</h2>
                <p className="c-subtle">
                  Target: {detail.human_testing.target_testers} real human testers across {targetDays} continuous days.
                </p>
              </div>
              {detail.human_testing.estimated_end_date ? (
                <span className="c-subtle">Est. finish {formatDate(detail.human_testing.estimated_end_date)}</span>
              ) : null}
            </div>

            <div className="c-stats-grid">
              <div className="c-stat-box">
                <div className="c-stat-label">Real Human Testers</div>
                <div className="c-stat-value">
                  {detail.human_testing.confirmed_opt_in_count ?? 0} / {detail.human_testing.target_testers}
                </div>
              </div>
              <div className="c-stat-box">
                <div className="c-stat-label">Observed Active Days</div>
                <div className="c-stat-value">
                  {detail.human_testing.observed_days ?? 0} / {targetDays}
                </div>
              </div>
              <div className="c-stat-box">
                <div className="c-stat-label">Tester Feedback</div>
                <div className="c-stat-value">{detail.feedback.length}</div>
              </div>
              <div className="c-stat-box">
                <div className="c-stat-label">Automated QA Runs</div>
                <div className="c-stat-value">{detail.qa_summary.run_count ?? 0}</div>
              </div>
            </div>

            <DayCalendar days={detail.day_calendar} targetDays={targetDays} />

            {detail.day_calendar.length > 0 ? (
              <div className="c-stack-xs">
                <div className="c-filter-pills" role="group" aria-label="Inspect daily activity">
                  {detail.day_calendar
                    .filter((d) => d.state !== "pending")
                    .slice(-7)
                    .map((d) => (
                      <button
                        key={d.day_index}
                        type="button"
                        className="c-filter-pill"
                        aria-pressed={selectedDay?.day_index === d.day_index}
                        onClick={() => setSelectedDayIdx(d.day_index)}
                      >
                        Day {d.day_index}
                      </button>
                    ))}
                </div>
                {selectedDay ? (
                  <div className="c-cal-detail-bar" role="status">
                    <span className="c-row">
                      <CalendarDays size={13} aria-hidden="true" />
                      <strong>
                        Day {selectedDay.day_index}
                        {selectedDay.date_utc ? ` (${selectedDay.date_utc})` : ""}
                      </strong>
                    </span>
                    <span className="c-subtle">
                      Human check-ins: <strong>{selectedDay.human_checkins_count ?? 0}</strong> · Automated QA runs:{" "}
                      <strong>{selectedDay.qa_runs_count ?? 0}</strong>
                    </span>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </Card>
      </div>

      {/* Right Column: Play Readiness Ring Gauge + Play Console Outcome + Recent Activity */}
      <div className="c-mission-col">
        <PlayReadinessCard campaignId={campaignId} onOpenTab={onSelectTab} />

        <Card subtle tight>
          <div className="c-stack-xs">
            <div className="c-row-between">
              <h2 className="c-section-title">Google Play Status</h2>
              <StatusBadge
                label={
                  decState === "reported_approved"
                    ? "Approved"
                    : decState === "reported_submitted"
                      ? "Submitted"
                      : decState === "reported_rejected"
                        ? "More Testing Needed"
                        : "Not Submitted Yet"
                }
                tone={
                  decState === "reported_approved"
                    ? "success"
                    : decState === "reported_rejected"
                      ? "warning"
                      : "neutral"
                }
              />
            </div>
            <p className="c-muted">
              Google Play tracks your official 14-day closed testing timer and makes all Production Access decisions
              independently in your Play Console.
            </p>
            {detail.latest_google_decision?.google_reported_consecutive_days != null ? (
              <p className="c-subtle">
                Play Console consecutive days reported:{" "}
                <strong>{detail.latest_google_decision.google_reported_consecutive_days}</strong>
              </p>
            ) : null}
            <div>
              <Button variant="secondary" size="sm" onClick={() => onSelectTab("production")}>
                Update Google Play status
              </Button>
            </div>
          </div>
        </Card>

        <Card tight>
          <div className="c-stack-xs">
            <h2 className="c-section-title">Recent activity</h2>
            {detail.evidence_rows.length === 0 ? (
              <p className="c-muted">Activity will appear here as testers opt in and daily checks run.</p>
            ) : (
              <div className="c-stack-xs">
                {detail.evidence_rows.slice(0, 5).map((ev) => (
                  <div key={ev.id} className="c-row-between c-card c-card-subtle c-card-tight">
                    <div>
                      <div className="c-alert-title">{plainActivityLabel(ev.type)}</div>
                      <div className="c-subtle">
                        {ev.summary || (ev.subject_alias ? `Participant ${ev.subject_alias}` : "Recorded")}
                      </div>
                    </div>
                    <span className="c-subtle">{formatDateTime(ev.observed_at)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
};
