import React from "react";
import { AlertCircle, Check } from "lucide-react";
import type { StepTrackerProps } from "../design/component-contracts";
import { SafeLink, cx } from "./utils";

const STEP_STATE_LABELS = {
  complete: "Complete",
  current: "In progress",
  pending: "Pending",
  blocked: "Action required"
} as const;

/**
 * Accessible numbered step tracker (horizontal desktop, vertical mobile).
 * Uses non-color indicators (checkmark, number, alert icon, explicit text state).
 * Only steps with a server-permitted href AND non-pending/non-blocked navigation are linked;
 * clients cannot unlock future steps by clicking.
 */
export const StepTracker: React.FC<StepTrackerProps> = ({
  steps,
  orientation = "horizontal",
  ariaLabel = "Progress steps"
}) => {
  return (
    <nav aria-label={ariaLabel}>
      <ol className={cx("gt-steps", `gt-steps--${orientation}`)}>
        {steps.map((step, index) => {
          const isNavigable = Boolean(step.href && (step.status === "complete" || step.status === "current"));
          const stateLabel = STEP_STATE_LABELS[step.status];

          return (
            <li
              key={step.id}
              className={cx("gt-step", `gt-step--${step.status}`)}
              aria-current={step.status === "current" ? "step" : undefined}
            >
              <span className="gt-step__badge" aria-hidden="true">
                {step.status === "complete" ? (
                  <Check size={15} strokeWidth={2.8} />
                ) : step.status === "blocked" ? (
                  <AlertCircle size={15} strokeWidth={2.5} />
                ) : (
                  index + 1
                )}
              </span>

              <div className="gt-step__body">
                <div className="gt-step__title-row">
                  {isNavigable && step.href ? (
                    <SafeLink to={step.href} className="gt-step__link">
                      {step.label}
                    </SafeLink>
                  ) : (
                    <span className="gt-step__label">{step.label}</span>
                  )}
                  <span className="gt-step__state">· {stateLabel}</span>
                </div>
                {step.description ? <p className="gt-step__desc">{step.description}</p> : null}
              </div>
            </li>
          );
        })}
      </ol>
    </nav>
  );
};
