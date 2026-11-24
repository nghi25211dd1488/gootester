import React from "react";
import { Check } from "lucide-react";
import { formatMoneyMinor } from "../design/tokens";
import { Button } from "./Button";
import { StatusChip } from "./StatusChip";
import { cx } from "./utils";

export interface PlanCardProps {
  tier: string;
  name: string;
  amountMinor: number;
  currency?: string;
  testersTarget: number;
  durationDays: number;
  bufferDays: number;
  available: boolean;
  availabilityNote?: string;
  selected?: boolean;
  disabled?: boolean;
  ctaLabel?: string;
  onSelect?: () => void;
}

/**
 * Server-derived per-app plan card enforcing V12-A Rev 2 INV-05 capacity gate:
 * - Never shows invented strikethrough discounts or approval guarantees.
 * - Disables purchase cleanly when capacity is unavailable (`available === false`).
 */
export const PlanCard: React.FC<PlanCardProps> = ({
  tier,
  name,
  amountMinor,
  currency = "USD",
  testersTarget,
  durationDays,
  bufferDays,
  available,
  availabilityNote,
  selected = false,
  disabled = false,
  ctaLabel,
  onSelect
}) => {
  const isBlocked = !available || disabled;

  return (
    <article
      className={cx("gt-card gt-card--pad-lg", selected && "gt-step--current")}
      aria-label={`${name} plan`}
      data-tier={tier}
    >
      <div className="gt-row-between">
        <h2 className="gt-card-title">{name}</h2>
        {!available ? (
          <StatusChip status="blocked_capacity" label="Capacity unavailable" />
        ) : selected ? (
          <StatusChip status="active_testing" label="Selected" tone="lime" />
        ) : null}
      </div>

      <div className="gt-stat__value-row">
        <strong className="gt-stat__value">{formatMoneyMinor(amountMinor, currency)}</strong>
        <span className="gt-small gt-muted">one-time per app ({currency})</span>
      </div>

      <ul className="gt-stack-xs" aria-label={`${name} plan inclusions`}>
        <li className="gt-row">
          <Check size={16} aria-hidden="true" />
          <span>Target: {testersTarget} independent human testers</span>
        </li>
        <li className="gt-row">
          <Check size={16} aria-hidden="true" />
          <span>
            {durationDays}-day service window
            {bufferDays > 0 ? ` (+${bufferDays} buffer days)` : ""}
          </span>
        </li>
        <li className="gt-row">
          <Check size={16} aria-hidden="true" />
          <span>Guided Play Console closed-testing setup</span>
        </li>
        <li className="gt-row">
          <Check size={16} aria-hidden="true" />
          <span>Truthful evidence summary &amp; preparation checklist</span>
        </li>
      </ul>

      {!available && availabilityNote ? (
        <p className="gt-small gt-muted" role="status">
          {availabilityNote}
        </p>
      ) : null}

      {onSelect ? (
        <Button
          variant={selected ? "primary" : "secondary"}
          fullWidth
          disabled={isBlocked}
          onClick={onSelect}
        >
          {!available ? "Currently unavailable" : ctaLabel ?? `Choose ${name}`}
        </Button>
      ) : null}
    </article>
  );
};
