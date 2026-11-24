import React from "react";
import type { BrandMarkProps } from "../design/component-contracts";
import { cx } from "./utils";

/**
 * Original geometric GOOtester brand mark (Electric Lime rounded square + Charcoal bold G).
 * Zero Google Play trademark usage; pure inline SVG vector for zero network delay or CLS.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({
  variant = "light",
  size = "md",
  decorative = false
}) => {
  const showWordmark = variant !== "mark-only";
  const toneClass = variant === "dark" ? "gt-brand--dark" : "gt-brand--light";

  return (
    <span
      className={cx("gt-brand", toneClass, `gt-brand--${size}`)}
      aria-hidden={decorative ? "true" : undefined}
    >
      <svg
        className="gt-brand__icon"
        viewBox="0 0 64 64"
        width={size === "sm" ? 28 : size === "lg" ? 44 : 34}
        height={size === "sm" ? 28 : size === "lg" ? 44 : 34}
        fill="none"
        aria-hidden="true"
        focusable="false"
      >
        <rect x="2" y="2" width="60" height="60" rx="16" fill="#C1FA45" stroke="#ACE82E" strokeWidth="2" />
        <path
          d="M44.5 30.2H31.8V36.4H38.5C37.6 40 34.8 42.2 31.1 42.2C25.9 42.2 22.1 38.1 22.1 32C22.1 25.9 25.9 21.8 31.2 21.8C34.4 21.8 36.8 23.1 38.4 25.1L43.2 20.8C40.4 17.5 36.3 15.5 31.1 15.5C21.8 15.5 15.2 22.4 15.2 32C15.2 41.6 21.8 48.5 31.2 48.5C40.1 48.5 45.6 42.6 45.6 33.4C45.6 32.1 45.3 31 44.5 30.2Z"
          fill="#151A16"
        />
      </svg>
      {showWordmark ? (
        <span className="gt-brand__wordmark">
          GOOtester<span className="gt-brand__dot" aria-hidden="true">.</span>
        </span>
      ) : !decorative ? (
        <span className="gt-sr-only">GOOtester</span>
      ) : null}
    </span>
  );
};

export const Wordmark = BrandMark;
