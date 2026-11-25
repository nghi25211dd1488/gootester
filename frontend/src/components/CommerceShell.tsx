import React from "react";
import { BrandMark } from "./BrandMark";
import { SafeLink } from "./utils";

export interface CommerceShellProps {
  title?: string;
  subtitle?: string;
  backHref?: string;
  backLabel?: string;
  width?: "narrow" | "wide";
  stepLabel?: string;
  stepProgress?: number;
  children: React.ReactNode;
}

/**
 * V12.2 Focused Commerce Shell (S03, S04, S05, S07, S08):
 * Distraction-free top bar with BrandMark and a single contextual exit/back link.
 * Narrow (640px) for checkout/return/connect/setup; Wide (960px) for plan comparison.
 */
export const CommerceShell: React.FC<CommerceShellProps> = ({
  title,
  subtitle,
  backHref = "/app",
  backLabel = "Back to workspace",
  width = "narrow",
  stepLabel,
  stepProgress,
  children
}) => {
  return (
    <div className="gt-commerce-shell">
      <a href="#main-content" className="gt-skip-link">
        Skip to main content
      </a>

      <header className="gt-commerce-topbar">
        <SafeLink to="/app" aria-label="GOOtester workspace">
          <BrandMark variant="light" size="sm" />
        </SafeLink>
        <div className="gt-commerce-topbar__links">
          <SafeLink to="/app/support" className="gt-commerce-topbar__help">
            Need help?
          </SafeLink>
          {backHref ? (
            <SafeLink to={backHref} className="gt-commerce-topbar__back">
              {backLabel}
            </SafeLink>
          ) : null}
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className={width === "wide" ? "gt-commerce-main gt-commerce-main--wide" : "gt-commerce-main"}
      >
        {title || stepLabel ? (
          <div className="gt-commerce-header gt-stack-xs">
            {title ? <h1 className="gt-page-title">{title}</h1> : null}
            {subtitle ? <p className="gt-muted gt-m-0">{subtitle}</p> : null}
            {stepLabel ? <p className="gt-small gt-muted gt-m-0">{stepLabel}</p> : null}
            {typeof stepProgress === "number" ? (
              <progress
                className="gt-progress-native"
                max={100}
                value={Math.max(0, Math.min(100, stepProgress))}
                aria-label={stepLabel || "Step progress"}
              />
            ) : null}
          </div>
        ) : null}

        <div className="gt-stack-lg">{children}</div>
      </main>
    </div>
  );
};
