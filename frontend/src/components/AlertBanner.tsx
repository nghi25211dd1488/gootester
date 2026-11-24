import React, { useState } from "react";
import { AlertTriangle, Check, CheckCircle2, Copy, Info, X, XCircle } from "lucide-react";
import type { AlertBannerProps } from "../design/component-contracts";
import { Button } from "./Button";
import { copyToClipboardSafe, cx } from "./utils";

const TONE_ICONS = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: XCircle
} as const;

/**
 * Accessible notification banner.
 * Uses role="alert" for error/warning and role="status" for info/success.
 * Displays safe correlation request_id with 1-click copy confirmation.
 */
export const AlertBanner: React.FC<AlertBannerProps> = ({
  tone,
  title,
  message,
  requestId,
  action,
  onDismiss
}) => {
  const [copied, setCopied] = useState(false);
  const Icon = TONE_ICONS[tone];
  const role = tone === "error" || tone === "warning" ? "alert" : "status";

  const handleCopyRequestId = async () => {
    if (!requestId) return;
    const ok = await copyToClipboardSafe(requestId);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  return (
    <div className={cx("gt-alert", `gt-alert--${tone}`)} role={role}>
      <Icon size={20} className="gt-alert__icon" aria-hidden="true" />

      <div className="gt-alert__content">
        {title ? <p className="gt-alert__title">{title}</p> : null}
        <p className="gt-alert__message">{message}</p>

        {requestId ? (
          <div className="gt-alert__reqid">
            <span>
              Request ID: <code className="gt-mono">{requestId}</code>
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleCopyRequestId}
              aria-label={`Copy request ID ${requestId}`}
            >
              {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              <span>{copied ? "Copied" : "Copy ID"}</span>
            </Button>
          </div>
        ) : null}

        {action ? <div className="gt-alert__actions">{action}</div> : null}
      </div>

      {onDismiss ? (
        <Button
          variant="ghost"
          size="sm"
          className="gt-alert__dismiss"
          onClick={onDismiss}
          aria-label="Dismiss message"
        >
          <X size={16} aria-hidden="true" />
        </Button>
      ) : null}
    </div>
  );
};
