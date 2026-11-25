import React from "react";
import { Link, UNSAFE_LocationContext, useInRouterContext } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { resolveSubdomainAwareHref, safeExternalHref } from "../design/tokens";

export function useOptionalAuth() {
  try {
    return useAuth();
  } catch {
    return null;
  }
}

export function useOptionalPathname(fallbackPath = "/"): string {
  const locationCtx = React.useContext(UNSAFE_LocationContext);
  return locationCtx?.location?.pathname ?? fallbackPath;
}

export interface SafeLinkProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  to: string;
}

/**
 * Renders a React Router <Link> for safe internal paths when mounted inside a Router,
 * falls back to a safe <a> tag when rendered standalone in unit tests, and rejects
 * unsafe protocols (e.g. javascript:, data:).
 */
export const SafeLink: React.FC<SafeLinkProps> = ({ to, children, ...rest }) => {
  const inRouter = useInRouterContext();
  const resolvedTo = resolveSubdomainAwareHref(to);
  const safeHref = safeExternalHref(resolvedTo) ?? "#";
  const isInternal = safeHref.startsWith("/") && !safeHref.startsWith("//");

  if (inRouter && isInternal) {
    return (
      <Link to={safeHref} {...rest}>
        {children}
      </Link>
    );
  }

  return (
    <a href={safeHref} {...rest}>
      {children}
    </a>
  );
};

const FOCUSABLE_SELECTOR = [
  'a[href]:not([tabindex="-1"])',
  'button:not([disabled]):not([tabindex="-1"])',
  'input:not([disabled]):not([type="hidden"]):not([tabindex="-1"])',
  'select:not([disabled]):not([tabindex="-1"])',
  'textarea:not([disabled]):not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"])'
].join(", ");

export function getFocusableElements(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true"
  );
}

export function handleFocusTrapKeyDown(
  event: React.KeyboardEvent<HTMLElement>,
  container: HTMLElement | null
): void {
  if (event.key !== "Tab" || !container) return;
  const focusables = getFocusableElements(container);
  if (focusables.length === 0) {
    event.preventDefault();
    return;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement as HTMLElement | null;

  if (event.shiftKey) {
    if (!active || active === first || !container.contains(active)) {
      event.preventDefault();
      last?.focus();
    }
  } else if (!active || active === last || !container.contains(active)) {
    event.preventDefault();
    first?.focus();
  }
}

export async function copyToClipboardSafe(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }
  try {
    if (typeof document !== "undefined") {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.className = "gt-sr-only";
      document.body.appendChild(textarea);
      textarea.select();
      const copied = typeof document.execCommand === "function" ? document.execCommand("copy") : false;
      document.body.removeChild(textarea);
      return copied;
    }
  } catch {
    return false;
  }
  return false;
}

export function cx(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}
