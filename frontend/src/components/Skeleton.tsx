import React from "react";
import { cx } from "./utils";

export interface SkeletonProps {
  lines?: number;
  variant?: "lines" | "card" | "table";
  label?: string;
  className?: string;
}

const WIDTH_CYCLE = ["full", "mid", "short"] as const;

/**
 * Structural loading skeleton matching layout without fabricating placeholder metrics.
 * Respects prefers-reduced-motion via base.css.
 */
export const Skeleton: React.FC<SkeletonProps> = ({
  lines = 3,
  variant = "lines",
  label = "Loading content...",
  className
}) => {
  const safeCount = Math.max(1, Math.min(lines, 12));
  const items = Array.from({ length: safeCount }, (_, i) => i);

  return (
    <div
      className={cx(
        "gt-skeleton-group",
        variant === "card" && "gt-skeleton-card",
        className
      )}
      role="status"
      aria-busy="true"
      aria-live="polite"
    >
      <span className="gt-sr-only">{label}</span>
      {items.map((idx) => {
        const widthMod = WIDTH_CYCLE[idx % WIDTH_CYCLE.length] ?? "full";
        return (
          <div
            key={idx}
            className={cx("gt-skeleton-line", `gt-skeleton-line--${widthMod}`)}
            aria-hidden="true"
          />
        );
      })}
    </div>
  );
};
