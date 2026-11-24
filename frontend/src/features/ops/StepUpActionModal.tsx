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
  const { markStepUpVerified } = useAuth();

  const [reason, setReason] = useState("");
  const [password, setPassword] = useState("");
  const [forcePasswordPrompt, setForcePasswordPrompt] = useState(false);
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
      setForcePasswordPrompt(!getAdminStepUpToken());
    } else {
      setReason("");
      setPassword("");
      setErrors([]);
      setPending(false);
    }
  }, [open]);

  const needsPassword = requireStepUp && (forcePasswordPrompt || !getAdminStepUpToken());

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
    if (validationErrors.length > 0) {
      setErrors(validationErrors);
      return;
    }

    setPending(true);
    setErrors([]);

    try {
      if (requireStepUp && password.trim()) {
        await apiClient.requestAdminStepUp({ password });
        markStepUpVerified();
        setPassword("");
      }
      await onConfirm({ reason: trimmedReason });
      onClose();
    } catch (err) {
      const info = extractErrorDetails(err);
      if (requireStepUp && isStepUpErrorCode(info.code)) {
        setForcePasswordPrompt(true);
        setErrors([
          "Step-up verification is required or expired. Enter your administrator password below and confirm again."
        ]);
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
            disabled={pending}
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
        ) : null}
      </form>
    </Modal>
  );
};
