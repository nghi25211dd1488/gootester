import React, { useEffect, useRef } from "react";
import { ArrowLeft, Check, ShieldCheck } from "lucide-react";
import type { AuthShellProps } from "../design/component-contracts";
import { BrandMark } from "./BrandMark";
import { SafeLink } from "./utils";

/**
 * Focused, high-craft authentication shell (Sign In, Register, 6-Digit OTP Verification,
 * Password Recovery). Moves focus to the primary heading on mount and provides crisp
 * step progress and edge-security reassurance without distracting navigation chrome.
 */
export const AuthShell: React.FC<AuthShellProps> = ({
  title,
  subtitle,
  badge,
  icon,
  steps,
  children,
  footer
}) => {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, [title]);

  return (
    <div className="gt-auth-shell">
      <a href="#main-content" className="gt-skip-link">
        Skip to main content
      </a>

      <header className="gt-auth-shell__top">
        <SafeLink to="/" className="gt-btn gt-btn--ghost gt-btn--sm">
          <ArrowLeft size={16} aria-hidden="true" />
          <span>Back to GOOtester</span>
        </SafeLink>
        <SafeLink to="/support" className="gt-btn gt-btn--ghost gt-btn--sm">
          Need help?
        </SafeLink>
      </header>

      <main id="main-content" className="gt-auth-shell__main">
        <div className="gt-auth-wrap">
          <section className="gt-auth-card" aria-labelledby="auth-heading">
            <div className="gt-auth-card__brand">
              <SafeLink to="/" aria-label="GOOtester home">
                <BrandMark variant="light" size="md" />
              </SafeLink>
            </div>

            {steps && steps.length > 0 ? (
              <ol className="gt-auth-steps" aria-label="Authentication steps">
                {steps.map((step, idx) => (
                  <li
                    key={step.label}
                    className={`gt-auth-step gt-auth-step--${step.status}`}
                    aria-current={step.status === "current" ? "step" : undefined}
                  >
                    <span className="gt-auth-step__dot" aria-hidden="true">
                      {step.status === "complete" ? <Check size={12} strokeWidth={2.8} /> : idx + 1}
                    </span>
                    <span className="gt-auth-step__label">{step.label}</span>
                  </li>
                ))}
              </ol>
            ) : null}

            {icon ? (
              <div className="gt-auth-icon-wrap" aria-hidden="true">
                <div className="gt-auth-icon-frame">{icon}</div>
              </div>
            ) : null}

            {badge ? (
              <div className="gt-auth-badge-wrap">
                <span className="gt-auth-badge">{badge}</span>
              </div>
            ) : null}

            <h1 id="auth-heading" ref={headingRef} tabIndex={-1} className="gt-auth-card__title">
              {title}
            </h1>

            {subtitle ? <p className="gt-auth-card__subtitle">{subtitle}</p> : null}

            <div>{children}</div>

            {footer ? <div className="gt-auth-card__footer">{footer}</div> : null}
          </section>

          <p className="gt-auth-trust-strip">
            <ShieldCheck size={14} aria-hidden="true" />
            <span>Protected by Cloudflare Edge · 6-Digit Email OTP · Encrypted Sessions</span>
          </p>
        </div>
      </main>
    </div>
  );
};
