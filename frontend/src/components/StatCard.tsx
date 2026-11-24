import React from "react";
import type { StatCardProps } from "../design/component-contracts";
import { formatTimestampUtc } from "../design/tokens";
import { StatusChip } from "./StatusChip";
import { cx } from "./utils";

function isUnmeasuredValue(value: string | number | null | undefined, status?: string): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "number" && !Number.isFinite(value)) return true;
  if (typeof value === "string" && value.trim() === "") return true;
  const normStatus = (status || "").trim().toLowerCase();
  if (
    normStatus === "not_measured" ||
    normStatus === "parse_error" ||
    normStatus === "timeout" ||
    normStatus === "unsupported" ||
    normStatus === "unknown"
  ) {
    return true;
  }
  return false;
}

/**
 * Truthful metric card (V12-B B23 invariant):
 * - Strictly renders "—" and "Not measured" when value is null/undefined/NaN or status is unmeasured.
 * - Strictly renders "0" when an observed zero is explicitly provided (never conflates null with 0).
 */
export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  status,
  unit,
  denominator,
  asOf,
  hint,
  tone
}) => {
  const unmeasured = isUnmeasuredValue(value, status);

  return (
    <div
      className={cx("gt-stat", unmeasured && "gt-stat--unmeasured")}
      data-measured={unmeasured ? "false" : "true"}
    >
      <div className="gt-stat__top">
        <span className="gt-stat__label">{label}</span>
        {unmeasured ? (
          <StatusChip status={status || "not_measured"} label="Not measured" tone="neutral" />
        ) : status ? (
          <StatusChip status={status} tone={tone} />
        ) : null}
      </div>

      <div className="gt-stat__value-row">
        {unmeasured ? (
          <strong className="gt-stat__value gt-stat__value--empty" aria-label={`${label}: Not measured`}>
            — <span className="gt-small gt-muted">Not measured</span>
          </strong>
        ) : (
          <>
            <strong className="gt-stat__value">{String(value)}</strong>
            {unit ? <span className="gt-stat__unit">{unit}</span> : null}
          </>
        )}
        {denominator ? <span className="gt-stat__denominator">{denominator}</span> : null}
      </div>

      {hint || asOf ? (
        <div className="gt-stat__meta">
          {hint ? <span>{hint}</span> : null}
          {asOf ? <span>As of {formatTimestampUtc(asOf)}</span> : null}
        </div>
      ) : null}
    </div>
  );
};

export const TruthfulMetric = StatCard;
