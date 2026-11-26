/**
 * GOOtester V13.2 — CSP-Safe 1-Click Copy Helper & Button
 * --------------------------------------------------------
 * Zero inline styles, zero browser storage, accessible instant "Copied ✓" state + toast callback.
 */
import React, { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

export async function copyTextToClipboard(value: string): Promise<boolean> {
  if (!value) return false;
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fallback below for restricted contexts
  }
  try {
    if (typeof document !== "undefined") {
      const ta = document.createElement("textarea");
      ta.value = value;
      ta.setAttribute("readonly", "");
      ta.className = "ws-sr-only";
      document.body.appendChild(ta);
      ta.select();
      const ok = typeof document.execCommand === "function" ? document.execCommand("copy") : false;
      document.body.removeChild(ta);
      return ok;
    }
  } catch {
    return false;
  }
  return false;
}

export interface CopyButtonProps {
  value: string;
  label: string;
  copiedLabel?: string;
  toastText?: string;
  className?: string;
  ariaLabel?: string;
  disabled?: boolean;
  onCopied?: (toastMessage: string) => void;
}

export const CopyButton: React.FC<CopyButtonProps> = ({
  value,
  label,
  copiedLabel = "Copied ✓",
  toastText,
  className = "ws-btn-secondary ws-btn-sm",
  ariaLabel,
  disabled = false,
  onCopied
}) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null && typeof window !== "undefined") {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleClick = async () => {
    if (disabled || !value) return;
    await copyTextToClipboard(value);
    setCopied(true);
    onCopied?.(toastText || `Copied ${value}`);
    if (typeof window !== "undefined") {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <button
      type="button"
      className={className}
      aria-label={ariaLabel}
      disabled={disabled || !value}
      onClick={() => void handleClick()}
    >
      {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
      <span>{copied ? copiedLabel : label}</span>
    </button>
  );
};
