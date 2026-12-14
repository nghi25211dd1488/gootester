import React from "react";
import type { BrandMarkProps } from "../design/component-contracts";
import { cx } from "./utils";

/**
 * Original geometric GOOtester brand mark (Electric Lime squircle + Deep Forest G with integrated checkmark).
 * Zero Google Play trademark usage; pure inline SVG vector for zero network delay or CLS.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({
  variant = "light",
  size = "md",
  decorative = false
}) => {
  const showWordmark = variant !== "mark-only";
  const toneClass = variant === "dark" ? "gt-brand--dark" : "gt-brand--light";
  const gradId = `gt-brand-lime-${variant}-${size}`;
  const shineId = `gt-brand-shine-${variant}-${size}`;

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
        <defs>
          <linearGradient id={gradId} x1="12" y1="4" x2="52" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#D2FF5E" />
            <stop offset="55%" stopColor="#C1FA45" />
            <stop offset="100%" stopColor="#AEE82A" />
          </linearGradient>
          <linearGradient id={shineId} x1="32" y1="3" x2="32" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="60" height="60" rx="16" fill={`url(#${gradId})`} stroke="#A0DC1E" strokeWidth="2" />
        <rect x="4" y="4" width="56" height="28" rx="13" fill={`url(#${shineId})`} />
        <path
          d="M 43.7 19.9 A 16.8 16.8 0 1 0 48.8 32.0 L 48.8 31.2 L 39.4 31.2"
          fill="none"
          stroke="#153325"
          strokeWidth="6.0"
          strokeLinecap="butt"
          strokeLinejoin="miter"
        />
        <path
          d="M 23.6 32.0 L 29.0 37.4 L 39.8 26.6"
          fill="none"
          stroke="#153325"
          strokeWidth="5.2"
          strokeLinecap="butt"
          strokeLinejoin="miter"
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
