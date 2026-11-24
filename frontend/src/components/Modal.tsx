import React, { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import type { ModalProps } from "../design/component-contracts";
import { Button, IconButton } from "./Button";
import { FormField } from "./FormField";
import { cx, getFocusableElements, handleFocusTrapKeyDown } from "./utils";

/**
 * Accessible Dialog/Modal with focus trap, Escape-to-close, initial focus management,
 * and automatic focus restoration to the invoking trigger on close.
 */
export const Modal: React.FC<ModalProps> = ({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  destructive = false
}) => {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const focusables = getFocusableElements(dialogRef.current);
    if (focusables.length > 0) {
      focusables[0]?.focus();
    } else {
      dialogRef.current?.focus();
    }

    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onCloseRef.current();
      }
    };

    document.addEventListener("keydown", handleGlobalKeyDown);
    return () => {
      document.removeEventListener("keydown", handleGlobalKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="gt-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={cx("gt-modal", destructive && "gt-modal--destructive")}
        onKeyDown={(e) => handleFocusTrapKeyDown(e, dialogRef.current)}
      >
        <div className="gt-modal__header">
          <div>
            <h2 id={titleId} className="gt-modal__title">
              {title}
            </h2>
            {description ? (
              <p id={descId} className="gt-modal__desc">
                {description}
              </p>
            ) : null}
          </div>
          <IconButton
            label="Close dialog"
            icon={<X size={18} aria-hidden="true" />}
            onClick={onClose}
          />
        </div>

        <div className="gt-modal__body">{children}</div>

        {footer ? <div className="gt-modal__footer">{footer}</div> : null}
      </div>
    </div>
  );
};

export interface ConfirmActionDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  requireReason?: boolean;
  reasonLabel?: string;
  loading?: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}

export const ConfirmActionDialog: React.FC<ConfirmActionDialogProps> = ({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  destructive = false,
  requireReason = false,
  reasonLabel = "Audit reason",
  loading = false,
  onConfirm,
  onClose
}) => {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>(undefined);
  const reasonId = useId();

  useEffect(() => {
    if (!open) {
      setReason("");
      setError(undefined);
    }
  }, [open]);

  const handleConfirm = () => {
    const trimmed = reason.trim();
    if (requireReason && trimmed.length < 4) {
      setError("Please enter a brief audit reason (at least 4 characters).");
      return;
    }
    setError(undefined);
    onConfirm(trimmed);
  };

  return (
    <Modal
      open={open}
      title={title}
      description={description}
      destructive={destructive}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            variant={destructive ? "destructive" : "primary"}
            loading={loading}
            onClick={handleConfirm}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {requireReason ? (
        <FormField
          id={reasonId}
          label={reasonLabel}
          required
          error={error}
          hint="Recorded in the append-only audit log."
        >
          <textarea
            id={reasonId}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Explain why this action is being performed..."
          />
        </FormField>
      ) : null}
    </Modal>
  );
};
