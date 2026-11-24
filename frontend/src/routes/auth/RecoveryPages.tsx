import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { KeyRound } from "lucide-react";
import {
  AlertBanner,
  AuthShell,
  Button,
  FormField,
  InlineErrorSummary,
  PasswordField
} from "../../components";
import { apiClient } from "../../api/client";
import { ApiClientError } from "../../api/types";
import "../../features/customer/customer.css";

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [error, setError] = useState<{ message: string; requestId?: string } | null>(null);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes("@")) {
      setError({ message: "Enter a valid email address." });
      return;
    }
    setSubmitting(true);
    try {
      await apiClient.requestPasswordReset({ email: trimmed });
      setSubmitted(true);
      setCooldownSec(60);
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 429) {
          const wait = err.retryAfterSec ?? 60;
          setCooldownSec(wait);
          setError({
            message: `Too many recovery requests. Wait ${wait} seconds before trying again.`,
            requestId: err.requestId
          });
        } else {
          setError({ message: err.message, requestId: err.requestId });
        }
      } else {
        setError({ message: "Unable to send password recovery request right now." });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your email address and we will send a single-use password reset link if an account exists."
      footer={
        <p className="gt-small gt-muted">
          Remembered your password? <Link to="/login">Back to Sign in</Link>
        </p>
      }
    >
      <div className="gt-stack-md">
        {submitted ? (
          <AlertBanner
            tone="success"
            title="Check your email"
            message="If an account is registered with that email address, we sent single-use password reset instructions. Resetting your password revokes all existing sessions."
          />
        ) : null}

        {error ? (
          <AlertBanner tone="error" message={error.message} requestId={error.requestId} />
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="gt-stack-md">
          <FormField id="forgot-email" label="Email address" required>
            <input
              id="forgot-email"
              type="email"
              className="gt-input"
              autoComplete="email"
              placeholder="developer@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </FormField>

          <Button
            type="submit"
            variant="primary"
            fullWidth
            loading={submitting}
            disabled={submitting || cooldownSec > 0}
          >
            {cooldownSec > 0 ? `Try again in ${cooldownSec}s` : "Send reset instructions"}
          </Button>
        </form>
      </div>
    </AuthShell>
  );
};

export const ResetPasswordPage: React.FC = () => {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [token, setToken] = useState<string>(() => (searchParams.get("token") || "").trim());
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [serverError, setServerError] = useState<{ message: string; requestId?: string } | null>(null);
  const [completed, setCompleted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const strippedRef = useRef(false);

  // Immediately strip sensitive token from browser URL
  useEffect(() => {
    if (strippedRef.current) return;
    if (searchParams.has("token")) {
      strippedRef.current = true;
      const cleaned = new URLSearchParams(searchParams);
      cleaned.delete("token");
      const qs = cleaned.toString();
      window.history.replaceState({}, "", `${location.pathname}${qs ? `?${qs}` : ""}`);
    }
  }, [location.pathname, searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErrors([]);
    setServerError(null);

    const errs: string[] = [];
    if (!token.trim()) errs.push("Reset token is missing. Open the link from your email or request a new reset.");
    if (newPassword.length < 8) errs.push("New password must be at least 8 characters.");
    if (newPassword.length > 128) errs.push("New password must be 128 characters or fewer.");
    if (newPassword !== confirmPassword) errs.push("Passwords do not match.");

    if (errs.length > 0) {
      setFormErrors(errs);
      return;
    }

    setSubmitting(true);
    try {
      await apiClient.confirmPasswordReset({ token: token.trim(), new_password: newPassword });
      setToken("");
      setNewPassword("");
      setConfirmPassword("");
      setCompleted(true);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setServerError({
          message:
            err.status === 400 || err.status === 404
              ? "This password reset link is invalid, expired, or has already been used. Request a fresh link."
              : err.message,
          requestId: err.requestId
        });
      } else {
        setServerError({ message: "Unable to complete password reset right now. Try again." });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title={completed ? "Password updated" : "Choose a new password"}
      subtitle={
        completed
          ? "All previous sessions have been revoked for security."
          : "Enter a strong new password. All existing sessions will be signed out once updated."
      }
      footer={
        <p className="gt-small gt-muted">
          Need a fresh link? <Link to="/forgot-password">Request password reset</Link>
        </p>
      }
    >
      {completed ? (
        <div className="gt-stack-md">
          <AlertBanner
            tone="success"
            title="Password reset complete"
            message="Your password was updated and all prior sessions were revoked. Sign in with your new password."
          />
          <Link to="/login" className="gt-cta-link gt-cta-primary gt-cta-full">
            Continue to Sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="gt-stack-md">
          <InlineErrorSummary errors={formErrors} />
          {serverError ? (
            <AlertBanner tone="error" message={serverError.message} requestId={serverError.requestId} />
          ) : null}

          {!token ? (
            <AlertBanner
              tone="warning"
              title="Reset link token missing"
              message="Open the reset link directly from your email, or paste the single-use reset token below."
            />
          ) : null}

          {!strippedRef.current ? (
            <FormField id="reset-token" label="Reset token" required>
              <input
                id="reset-token"
                type="text"
                className="gt-input gt-mono"
                autoComplete="off"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                required
              />
            </FormField>
          ) : null}

          <FormField
            id="reset-new-password"
            label="New password"
            hint="At least 8 characters."
            required
          >
            <PasswordField
              id="reset-new-password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
          </FormField>

          <FormField id="reset-confirm-password" label="Confirm new password" required>
            <PasswordField
              id="reset-confirm-password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </FormField>

          <Button type="submit" variant="primary" fullWidth loading={submitting} disabled={submitting}>
            <KeyRound size={16} aria-hidden="true" />
            <span>Update password</span>
          </Button>
        </form>
      )}
    </AuthShell>
  );
};
