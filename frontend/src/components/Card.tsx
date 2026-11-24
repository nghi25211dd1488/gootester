import React from "react";
import type { CardProps } from "../design/component-contracts";
import { cx } from "./utils";

/**
 * Clean editorial surface card with optional title, subtitle, and right-aligned actions.
 */
export const Card: React.FC<CardProps> = ({
  title,
  subtitle,
  actions,
  padding = "md",
  muted = false,
  className,
  children,
  ...rest
}) => {
  const hasHeader = Boolean(title || subtitle || actions);
  return (
    <section
      className={cx("gt-card", `gt-card--pad-${padding}`, muted && "gt-card--muted", className)}
      {...rest}
    >
      {hasHeader ? (
        <div className="gt-card__header">
          <div className="gt-card__heading">
            {title ? <h2 className="gt-card-title">{title}</h2> : null}
            {subtitle ? <p className="gt-card__subtitle">{subtitle}</p> : null}
          </div>
          {actions ? <div className="gt-card__actions">{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
};
