import React, { useEffect, useRef } from "react";
import { ArrowLeft } from "lucide-react";
import type { AuthShellProps } from "../design/component-contracts";
import { BrandMark } from "./BrandMark";
import { SafeLink } from "./utils";

/**
 * Focused authentication shell (Sign In, Register, Verify Email, Password Recovery).
 * Moves focus to the primary heading on mount and avoids distracting navigation clutter.
 */
export const AuthShell: React.FC<AuthShellProps> = ({ title, subtitle, children, footer }) => {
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
        <section className="gt-auth-card" aria-labelledby="auth-heading">
          <div className="gt-auth-card__brand">
            <SafeLink to="/" aria-label="GOOtester home">
              <BrandMark variant="light" size="md" />
            </SafeLink>
          </div>

          <h1 id="auth-heading" ref={headingRef} tabIndex={-1} className="gt-auth-card__title">
            {title}
          </h1>

          {subtitle ? <p className="gt-auth-card__subtitle">{subtitle}</p> : null}

          <div>{children}</div>

          {footer ? <div className="gt-auth-card__footer">{footer}</div> : null}
        </section>
      </main>
    </div>
  );
};
