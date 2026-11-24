import React, { useCallback, useRef, useState } from "react";
import { ShieldCheck, ShieldAlert } from "lucide-react";
import { AlertBanner, Button, Card, FormField, InlineErrorSummary, Modal, Skeleton } from "../../components";
import { apiClient, getAdminStepUpToken } from "../../api/client";
import { useAuth } from "../../hooks/useAuth";
import { extractErrorDetails } from "./utils";

export const OpsLoadingState: React.FC<{ cards?: number; lines?: number }> = ({ cards = 4, lines = 5 }) => (
  <div className="ops-page" aria-busy="true" aria-live="polite">
    <div className="gt-grid-4">
      {Array.from({ length: cards }).map((_, idx) => (
        <Card key={idx} padding="md">
          <Skeleton lines={2} />
        </Card>
      ))}
    </div>
    <Card padding="md">
      <Skeleton lines={lines} />
    </Card>
  </div>
);

export const OpsErrorState: React.FC<{
  error: unknown;
  onRetry?: () => void;
  title?: string;
}> = ({ error, onRetry, title }) => {
  const details = extractErrorDetails(error);
  const isForbidden = details.status === 403;
  return (
    <AlertBanner
      tone="error"
      title={title || (isForbidden ? "Administrator authorization denied" : "Unable to load operational data")}
      message={details.message}
      requestId={details.requestId}
      action={
        onRetry && !isForbidden ? (
          <Button variant="secondary" size="sm" onClick={onRetry}>
            Retry
          </Button>
        ) : undefined
      }
    />
  );
};

export const OpsStepUpBar: React.FC<{ serverStepUpVerified?: boolean }> = ({ serverStepUpVerified }) => {
  const { hasStepUp, markStepUpVerified } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;

  const handleCloseModal = useCallback(() => {
    if (!pendingRef.current) {
      setModalOpen(false);
      setPassword("");
      setErrors([]);
    }
  }, []);

  const verified = Boolean(hasStepUp || serverStepUpVerified || getAdminStepUpToken());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pending) return;
    if (!password.trim()) {
      setErrors(["Enter your administrator password to verify step-up privileges."]);
      return;
    }
    setPending(true);
    setErrors([]);
    try {
      await apiClient.requestAdminStepUp({ password });
      setPassword("");
      markStepUpVerified();
      setModalOpen(false);
    } catch (err) {
      const info = extractErrorDetails(err);
      setErrors([`${info.message}${info.requestId ? ` (Ref: ${info.requestId})` : ""}`]);
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      <div className={`ops-stepup-bar${verified ? " ops-stepup-bar-active" : ""}`} role="status">
        <div className="ops-toolbar-group">
          {verified ? <ShieldCheck size={18} aria-hidden="true" /> : <ShieldAlert size={18} aria-hidden="true" />}
          <span>
            {verified
              ? "Step-up verification active in memory (single-use tokens refresh automatically per sensitive action)."
              : "Sensitive admin mutations require password step-up verification and an explicit audit reason."}
          </span>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setModalOpen(true)}>
          {verified ? "Refresh step-up" : "Verify step-up"}
        </Button>
      </div>

      <Modal
        open={modalOpen}
        title="Verify administrator step-up"
        description="Re-enter your password to authorize sensitive operational changes. Your step-up token is kept in memory only and never saved to browser storage."
        onClose={handleCloseModal}
        footer={
          <div className="gt-row">
            <Button
              variant="secondary"
              onClick={() => {
                setModalOpen(false);
                setPassword("");
                setErrors([]);
              }}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="ops-stepup-verify-form" loading={pending}>
              Verify identity
            </Button>
          </div>
        }
      >
        <form id="ops-stepup-verify-form" onSubmit={handleSubmit} className="gt-stack-md">
          <InlineErrorSummary errors={errors} />
          <FormField
            id="ops-stepup-password"
            label="Administrator password"
            hint="Used strictly to mint a short-lived server step-up token."
            required
          >
            <input
              id="ops-stepup-password"
              type="password"
              className="ops-input"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={pending}
              required
            />
          </FormField>
        </form>
      </Modal>
    </>
  );
};
