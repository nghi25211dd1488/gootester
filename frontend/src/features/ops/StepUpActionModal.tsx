import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { Button, FormField, InlineErrorSummary, Modal } from "../../components";
import { apiClient, getAdminStepUpToken } from "../../api/client";
import { useAuth } from "../../hooks/useAuth";
import { extractErrorDetails, isStepUpErrorCode } from "./utils";

export interface StepUpActionModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  requireReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  minReasonLength?: number;
  requireStepUp?: boolean;
  extraFields?: React.ReactNode;
  onClose: () => void;
  onConfirm: (input: { reason: string }) => Promise<void>;
}

/**
 * Reusable audited confirmation dialog for all sensitive admin operations.
 * - Enforces explicit reason when required
 * - Handles admin step-up token minting in memory (never browser storage)
 * - Prevents duplicate submissions and preserves input on recoverable error
 */
export const StepUpActionModal: React.FC<StepUpActionModalProps> = ({
  open,
  title,
  description,
  confirmLabel,
  destructive = false,
  requireReason = true,
  reasonLabel = "Audit reason",
  reasonPlaceholder = "Explain why this operational action is being taken...",
  minReasonLength = 8,
  requireStepUp = true,
  extraFields,
  onClose,
  onConfirm
}) => {
  const formId = useId();
  const reasonId = useId();
  const passwordId = useId();
  const { user, markStepUpVerified, refreshAuth } = useAuth();

  const [reason, setReason] = useState("");
  const [password, setPassword] = useState("");
  const [forceStepUpPrompt, setForceStepUpPrompt] = useState(false);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const handleStableClose = useCallback(() => {
    if (!pendingRef.current) {
      onCloseRef.current();
    }
  }, []);

  useEffect(() => {
    if (open) {
      setErrors([]);
      setForceStepUpPrompt(!getAdminStepUpToken());
    } else {
      setReason("");
      setPassword("");
      setErrors([]);
      setPending(false);
    }
  }, [open]);

  const isPasswordlessOAuth = user?.has_password === false;
  const freshIdpAvailable = Boolean(user?.fresh_idp_stepup_available);
  const needsStepUpExchange = requireStepUp && (forceStepUpPrompt || !getAdminStepUpToken());
  const needsPassword = needsStepUpExchange && !isPasswordlessOAuth;
  const needsOAuthReauthRedirect = needsStepUpExchange && isPasswordlessOAuth && !freshIdpAvailable;

  const buildReauthHref = (provider: "google" | "github") => {
    const currentLoc =
      typeof window !== "undefined" ? `${window.location.pathname}${window.location.search}` : "/admin";
    return `/api/auth/${provider}/start?next=${encodeURIComponent(currentLoc)}`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pending) return;

    const validationErrors: string[] = [];
    const trimmedReason = reason.trim();
    if (requireReason && trimmedReason.length < minReasonLength) {
      validationErrors.push(`Provide an explicit audit reason of at least ${minReasonLength} characters.`);
    }
    if (needsPassword && !password.trim()) {
      validationErrors.push("Enter your administrator password to complete step-up verification.");
    }
    if (needsOAuthReauthRedirect) {
      validationErrors.push("Re-authenticate via Google or GitHub to mint a fresh step-up session before confirming.");
    }
    if (validationErrors.length > 0) {
      setErrors(validationErrors);
      return;
    }

    setPending(true);
    setErrors([]);

    try {
      if (requireStepUp && isPasswordlessOAuth && needsStepUpExchange && freshIdpAvailable) {
        await apiClient.requestAdminStepUp({ oauth_fresh_session: true });
        markStepUpVerified();
        await refreshAuth();
      } else if (requireStepUp && !isPasswordlessOAuth && password.trim()) {
        await apiClient.requestAdminStepUp({ password });
        markStepUpVerified();
        setPassword("");
      }
      await onConfirm({ reason: trimmedReason });
      onClose();
    } catch (err) {
      const info = extractErrorDetails(err);
      if (requireStepUp && isStepUpErrorCode(info.code)) {
        setForceStepUpPrompt(true);
        if (isPasswordlessOAuth) {
          await refreshAuth();
          setErrors([
            "OAuth step-up verification is required or expired. Re-authenticate via Google or GitHub below and confirm again."
          ]);
        } else {
          setErrors([
            "Step-up verification is required or expired. Enter your administrator password below and confirm again."
          ]);
        }
      } else {
        setErrors([`${info.message}${info.requestId ? ` (Request ID: ${info.requestId})` : ""}`]);
      }
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      open={open}
      title={title}
      description={description}
      destructive={destructive}
      onClose={handleStableClose}
      footer={
        <div className="gt-row">
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button
            variant={destructive ? "destructive" : "primary"}
            type="submit"
            form={formId}
            loading={pending}
            disabled={pending || needsOAuthReauthRedirect}
          >
            {confirmLabel}
          </Button>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="gt-stack-md">
        <InlineErrorSummary errors={errors} />
        {extraFields}
        {requireReason ? (
          <FormField
            id={reasonId}
            label={reasonLabel}
            hint="Recorded permanently in the append-only security audit log."
            required
          >
            <textarea
              id={reasonId}
              className="ops-textarea"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={reasonPlaceholder}
              disabled={pending}
              required
            />
          </FormField>
        ) : null}
        {requireStepUp ? (
          isPasswordlessOAuth ? (
            <div className="gt-stack-sm" role="region" aria-label="OAuth administrator step-up verification">
              {!needsStepUpExchange ? (
                <p className="gt-small gt-muted">
                  Active in-memory step-up token detected; it will be consumed automatically for this operation.
                </p>
              ) : freshIdpAvailable ? (
                <p className="gt-small">
                  Fresh OAuth sign-in verified within the last 5 minutes. Confirming will atomically exchange your
                  recent Google/GitHub sign-in for a single-use admin step-up token.
                </p>
              ) : (
                <div className="gt-stack-xs">
                  <p className="gt-small">
                    Your administrator account uses passwordless OAuth sign-in. Re-authenticate via Google or GitHub to
                    authorize this sensitive operation:
                  </p>
                  <div className="gt-row">
                    <a href={buildReauthHref("google")} className="gt-cta-link gt-cta-secondary">
                      Re-authenticate via Google
                    </a>
                    <a href={buildReauthHref("github")} className="gt-cta-link gt-cta-secondary">
                      Re-authenticate via GitHub
                    </a>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <FormField
              id={passwordId}
              label="Administrator step-up password"
              hint={
                needsPassword
                  ? "Required to authorize this sensitive operation."
                  : "Optional — leave blank to use your active in-memory step-up session, or re-enter to refresh."
              }
              required={needsPassword}
            >
              <input
                id={passwordId}
                type="password"
                className="ops-input"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={pending}
                required={needsPassword}
              />
            </FormField>
          )
        ) : null}
      </form>
    </Modal>
  );
};
