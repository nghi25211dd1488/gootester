import React, { useState } from "react";
import { CheckCircle2, Clock, HelpCircle, XCircle } from "lucide-react";
import { cx } from "./utils";

export interface EvidenceProgressProps {
  label: string;
  observed: number | null | undefined;
  target: number;
  unitLabel?: string;
  sourceNote?: string;
}

/**
 * Truthful accessible progress indicator using native <progress> (zero inline styles).
 * Never extrapolates or shows green fill when observed count is null/unknown.
 */
export const EvidenceProgress: React.FC<EvidenceProgressProps> = ({
  label,
  observed,
  target,
  unitLabel = "days",
  sourceNote
}) => {
  const isMeasured = typeof observed === "number" && Number.isFinite(observed);
  const safeTarget = Math.max(1, target);
  const clampedValue = isMeasured ? Math.max(0, Math.min(observed, safeTarget)) : 0;
  const valueText = isMeasured
    ? `${observed} of ${target} ${unitLabel} observed`
    : `Not measured (target: ${target} ${unitLabel})`;

  return (
    <div className="gt-progress-wrap">
      <div className="gt-row-between">
        <span className="gt-small gt-muted">{label}</span>
        <strong className="gt-small">
          {isMeasured ? `${observed} / ${target} ${unitLabel}` : `— Not measured (target ${target})`}
        </strong>
      </div>

      {isMeasured ? (
        <progress
          className="gt-progress-native"
          value={clampedValue}
          max={safeTarget}
          aria-label={label}
          aria-valuetext={valueText}
        />
      ) : (
        <div
          className="gt-progress-bar"
          role="progressbar"
          aria-label={label}
          aria-valuetext={valueText}
        />
      )}

      {sourceNote ? <span className="gt-small gt-muted">{sourceNote}</span> : null}
    </div>
  );
};

export interface DayCalendarItem {
  day_index: number;
  date_utc: string;
  state: "observed" | "partial" | "missed" | "unknown" | "pending";
  human_checkins_count: number | null;
  qa_runs_count: number | null;
  source: string;
}

export interface DayCalendarProps {
  days: DayCalendarItem[];
  ariaLabel?: string;
}

const DAY_STATE_META = {
  observed: { label: "Observed", icon: CheckCircle2 },
  partial: { label: "Partial", icon: Clock },
  missed: { label: "Missed", icon: XCircle },
  unknown: { label: "Unknown", icon: HelpCircle },
  pending: { label: "Pending", icon: Clock }
} as const;

/**
 * Semantic day observation grid. Displays each service day with non-color icon + state text
 * and an accessible detail panel when selected. Never auto-fills green from elapsed time.
 */
export const DayCalendar: React.FC<DayCalendarProps> = ({
  days,
  ariaLabel = "Service window daily observations"
}) => {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(days[0]?.day_index ?? null);
  const selectedDay = days.find((d) => d.day_index === selectedIdx) ?? null;

  return (
    <div className="gt-stack-sm">
      <div className="gt-calendar-grid" role="group" aria-label={ariaLabel}>
        {days.map((day) => {
          const meta = DAY_STATE_META[day.state] ?? DAY_STATE_META.unknown;
          const Icon = meta.icon;
          const isSelected = selectedIdx === day.day_index;

          return (
            <button
              key={day.day_index}
              type="button"
              className={cx("gt-day-tile", `gt-day-tile--${day.state}`)}
              aria-pressed={isSelected}
              aria-label={`Day ${day.day_index} (${day.date_utc}): ${meta.label}`}
              onClick={() => setSelectedIdx(day.day_index)}
            >
              <span>D{day.day_index}</span>
              <Icon size={15} aria-hidden="true" />
              <span>{meta.label}</span>
            </button>
          );
        })}
      </div>

      {selectedDay ? (
        <div className="gt-card gt-card--pad-sm gt-card--muted" role="status" aria-live="polite">
          <div className="gt-row-between">
            <strong>
              Day {selectedDay.day_index} · {selectedDay.date_utc} (UTC)
            </strong>
            <span className="gt-small gt-muted">Source: {selectedDay.source}</span>
          </div>
          <p className="gt-small gt-muted">
            Human check-ins:{" "}
            {selectedDay.human_checkins_count === null
              ? "Not measured"
              : selectedDay.human_checkins_count}{" "}
            · Automated QA runs:{" "}
            {selectedDay.qa_runs_count === null ? "Not measured" : selectedDay.qa_runs_count}
          </p>
        </div>
      ) : null}
    </div>
  );
};

export interface ChartDataPoint {
  label: string;
  value: number | null;
  displayValue?: string;
}

export interface AccessibleBarChartProps {
  title: string;
  unit?: string;
  data: ChartDataPoint[];
}

/**
 * Accessible visual bar chart paired with an explicit semantic data table alternative.
 * Uses native <progress> bars (CSP-safe, zero inline styles) and never fabricates missing points.
 */
export const AccessibleBarChart: React.FC<AccessibleBarChartProps> = ({
  title,
  unit = "",
  data
}) => {
  const [showTable, setShowTable] = useState(false);
  const measuredValues = data
    .map((d) => d.value)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  const maxVal = Math.max(1, ...measuredValues);

  return (
    <div className="gt-stack-sm">
      <div className="gt-row-between">
        <strong className="gt-small">{title}</strong>
        <button
          type="button"
          className="gt-btn gt-btn--ghost gt-btn--sm"
          aria-pressed={showTable}
          onClick={() => setShowTable((v) => !v)}
        >
          {showTable ? "Show visual bars" : "View data table"}
        </button>
      </div>

      {showTable ? (
        <div className="gt-table-region" role="region" aria-label={`${title} table`} tabIndex={0}>
          <table className="gt-table">
            <caption className="gt-sr-only">{title}</caption>
            <thead>
              <tr>
                <th scope="col">Period</th>
                <th scope="col" className="gt-table__cell--right">
                  Value{unit ? ` (${unit})` : ""}
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((point) => (
                <tr key={point.label}>
                  <td>{point.label}</td>
                  <td className="gt-table__cell--right">
                    {point.value === null
                      ? "— Not measured"
                      : point.displayValue ?? `${point.value}${unit ? ` ${unit}` : ""}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="gt-chart-bars" role="img" aria-label={title}>
          {data.map((point) => {
            const isMeasured = typeof point.value === "number" && Number.isFinite(point.value);
            return (
              <div key={point.label} className="gt-chart-row">
                <span className="gt-small gt-muted">{point.label}</span>
                {isMeasured ? (
                  <progress
                    className="gt-progress-native"
                    value={Math.max(0, point.value as number)}
                    max={maxVal}
                    aria-label={`${point.label}: ${point.value}${unit ? ` ${unit}` : ""}`}
                  />
                ) : (
                  <div className="gt-progress-bar" aria-label={`${point.label}: Not measured`} />
                )}
                <strong className="gt-small">
                  {isMeasured
                    ? point.displayValue ?? `${point.value}${unit ? ` ${unit}` : ""}`
                    : "—"}
                </strong>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
