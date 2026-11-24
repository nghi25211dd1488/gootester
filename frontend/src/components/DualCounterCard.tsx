import React from "react";
import { Info } from "lucide-react";
import type { DualCounterCardProps } from "../design/component-contracts";

function renderTruthfulCount(
  value: number | null | undefined,
  denominator?: number | null
): React.ReactNode {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return (
      <span className="gt-dual__pane-value gt-dual__pane-value--unmeasured">
        — Not measured
      </span>
    );
  }
  return (
    <span className="gt-dual__pane-value">
      {value}
      {typeof denominator === "number" && Number.isFinite(denominator) ? (
        <span className="gt-dual__pane-denom">/ {denominator}</span>
      ) : null}
    </span>
  );
}

/**
 * Truthful DualCounterCard separating distinct operational concepts so the UI NEVER
 * conflates Assigned Capacity with Confirmed Opt-In / Active Participation / Automated QA,
 * nor Service Observed Days with Google Play's Reported Consecutive Days.
 */
export const DualCounterCard: React.FC<DualCounterCardProps> = ({
  title,
  subtitle,
  leftLabel,
  leftValue,
  leftDenominator,
  leftSource,
  rightLabel,
  rightValue,
  rightDenominator,
  rightSource,
  footnote
}) => {
  return (
    <section className="gt-dual" aria-label={title}>
      <div className="gt-dual__header">
        <h2 className="gt-card-title">{title}</h2>
        {subtitle ? <p className="gt-card__subtitle">{subtitle}</p> : null}
      </div>

      <div className="gt-dual__grid">
        <div className="gt-dual__pane">
          <span className="gt-dual__pane-label">{leftLabel}</span>
          {renderTruthfulCount(leftValue, leftDenominator)}
          <span className="gt-dual__pane-source">Source: {leftSource}</span>
        </div>

        <div className="gt-dual__pane gt-dual__pane--right">
          <span className="gt-dual__pane-label">{rightLabel}</span>
          {renderTruthfulCount(rightValue, rightDenominator)}
          <span className="gt-dual__pane-source">Source: {rightSource}</span>
        </div>
      </div>

      {footnote ? (
        <p className="gt-dual__footnote">
          <Info size={14} aria-hidden="true" />
          <span>{footnote}</span>
        </p>
      ) : null}
    </section>
  );
};
