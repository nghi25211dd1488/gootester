import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, Copy, EyeOff } from "lucide-react";
import type { CopyBlockProps } from "../design/component-contracts";
import { Button } from "./Button";
import { copyToClipboardSafe, cx } from "./utils";

/**
 * Accessible monospace CopyBlock with explicit copy confirmation.
 * When oneTimeSecret=true (e.g. raw CI API key `gt_live_...`), displays a security warning,
 * holds the secret strictly in ephemeral React state/ref (never persisted in browser web storage or URL),
 * and wipes the value from component memory immediately upon dismiss or unmount.
 */
export const CopyBlock: React.FC<CopyBlockProps> = ({
  label,
  value,
  oneTimeSecret = false,
  onDismissSecret,
  hint
}) => {
  const [secretValue, setSecretValue] = useState<string | null>(value);
  const [dismissed, setDismissed] = useState(false);
  const [copied, setCopied] = useState(false);
  const secretRef = useRef<string | null>(value);

  useEffect(() => {
    if (!dismissed) {
      secretRef.current = value;
      setSecretValue(value);
    }
  }, [value, dismissed]);

  // Wipe ephemeral one-time secret from memory on unmount
  useEffect(() => {
    return () => {
      if (oneTimeSecret) {
        secretRef.current = null;
      }
    };
  }, [oneTimeSecret]);

  const activeValue = oneTimeSecret ? secretValue : value;

  const handleCopy = async () => {
    if (!activeValue) return;
    const ok = await copyToClipboardSafe(activeValue);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleDismiss = () => {
    secretRef.current = null;
    setSecretValue(null);
    setDismissed(true);
    setCopied(false);
    onDismissSecret?.();
  };

  if (oneTimeSecret && (dismissed || !activeValue)) {
    return (
      <div className="gt-copy" role="status">
        <span className="gt-copy__label">{label}</span>
        <p className="gt-copy__hint">
          Secret cleared from this screen. For security, raw API keys cannot be displayed again.
        </p>
      </div>
    );
  }

  return (
    <div className={cx("gt-copy", oneTimeSecret && "gt-copy--secret")}>
      <div className="gt-copy__header">
        <span className="gt-copy__label">{label}</span>
        {oneTimeSecret ? (
          <Button variant="secondary" size="sm" onClick={handleDismiss}>
            <EyeOff size={14} aria-hidden="true" />
            <span>Clear secret from screen</span>
          </Button>
        ) : null}
      </div>

      {oneTimeSecret ? (
        <p className="gt-copy__warning" role="alert">
          <AlertTriangle size={15} aria-hidden="true" />
          <span>Shown once only. Copy and store this key now — it will not be shown again.</span>
        </p>
      ) : null}

      <div className="gt-copy__row">
        <code className="gt-copy__code">{activeValue}</code>
        <Button
          variant={oneTimeSecret ? "primary" : "secondary"}
          size="sm"
          onClick={handleCopy}
          aria-label={`Copy ${label}`}
        >
          {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </Button>
      </div>

      <span className="gt-sr-only" role="status" aria-live="polite">
        {copied ? `${label} copied to clipboard.` : ""}
      </span>

      {hint ? <p className="gt-copy__hint">{hint}</p> : null}
    </div>
  );
};
