import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { CheckCircle2, KeyRound, MailCheck, RefreshCw, ShieldCheck } from "lucide-react";
import {
  AlertBanner,
  AuthShell,
  Button,
  FormField,
  InlineErrorSummary,
  OtpCodeInput,
  PasswordField,
  PasswordStrengthMeter
} from "../../components";
import { apiClient } from "../../api/client";
import { ApiClientError } from "../../api/types";
import "../../features/customer/customer.css";

export const ForgotPasswordPage: React.FC = () => {
  const [stage, setStage] = useState<"request" | "verify" | "done">("request");
  const [email, setEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [error, setError] = useState<{ message: string; requestId?: string } | null>(null);
  const [resendNotice, setResendNotice] = useState<string | null>(null);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  const handleRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFormErrors([]);
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes("@")) {
      setError({ message: "Enter a valid email address." });
      return;
    }
    setSubmitting(true);
    try {
      await apiClient.requestPasswordReset({ email: trimmed });
      setEmail(trimmed);
      setStage("verify");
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
        setError({ message: "Unable to send password recovery code right now." });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendCode = async () => {
    setError(null);
    setResendNotice(null);
    setResending(true);
    try {
      await apiClient.requestPasswordReset({ email: email.trim() });
      setOtpCode("");
      setCooldownSec(60);
      setResendNotice("A fresh 6-digit password reset code has been sent to your inbox.");
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 429) {
          const wait = err.retryAfterSec ?? 60;
          setCooldownSec(wait);
          setError({ message: `Please wait ${wait} seconds before requesting another code.`, requestId: err.requestId });
        } else {
          setError({ message: err.message, requestId: err.requestId });
        }
      } else {
        setError({ message: "Could not resend password reset code right now." });
      }
    } finally {
      setResending(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErrors([]);
    setError(null);

    const errs: string[] = [];
    if (otpCode.replace(/\D/g, "").length !== 6) {
      errs.push("Enter the 6-digit password reset code from your email.");
    }
    if (newPassword.length < 8) errs.push("New password must be at least 8 characters.");
    if (newPassword.length > 128) errs.push("New password must be 128 characters or fewer.");
    if (newPassword !== confirmPassword) errs.push("Passwords do not match.");

    if (errs.length > 0) {
      setFormErrors(errs);
      return;
    }

    setSubmitting(true);
    try {
      await apiClient.confirmPasswordReset({
        email: email.trim(),
        code: otpCode.replace(/\D/g, ""),
        new_password: newPassword
      });
      setOtpCode("");
      setNewPassword("");
      setConfirmPassword("");
      setStage("done");
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError({
          message: err.message || "Invalid or expired 6-digit code. Request a new code.",
          requestId: err.requestId
        });
      } else {
        setError({ message: "Unable to complete password reset right now. Try again." });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const steps =
    stage === "done"
      ? [
          { label: "Email", status: "complete" as const },
          { label: "6-digit code", status: "complete" as const },
          { label: "Updated", status: "complete" as const }
        ]
      : stage === "verify"
        ? [
            { label: "Email", status: "complete" as const },
            { label: "6-digit code", status: "current" as const },
            { label: "Updated", status: "pending" as const }
          ]
        : [
            { label: "Email", status: "current" as const },
            { label: "6-digit code", status: "pending" as const },
            { label: "Updated", status: "pending" as const }
          ];

  return (
    <AuthShell
      title={
        stage === "done"
          ? "Password updated"
          : stage === "verify"
            ? "Enter 6-digit reset code"
            : "Reset your password"
      }
      subtitle={
        stage === "done"
          ? "All previous sessions have been signed out for security."
          : stage === "verify"
            ? "Enter the 6-digit code sent to your email and choose a strong new password."
            : "Enter your email address and we will send a 6-digit password reset code if an account exists."
      }
      badge="Account Recovery"
      icon={stage === "done" ? <CheckCircle2 size={24} /> : <ShieldCheck size={24} />}
      steps={steps}
      footer={
        <p className="gt-small gt-muted">
          Remembered your password? <Link to="/login">Back to Sign in</Link>
        </p>
      }
    >
      <div className="gt-stack-md">
        {stage === "done" ? (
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
        ) : stage === "verify" ? (
          <div className="gt-stack-md">
            <AlertBanner
              tone="success"
              title="Check your email"
              message="If an account is registered with that email address, we sent a 6-digit password reset code valid for 10 minutes. Resetting your password revokes all existing sessions."
            />

            {resendNotice ? <AlertBanner tone="info" message={resendNotice} /> : null}
            <InlineErrorSummary errors={formErrors} />
            {error ? <AlertBanner tone="error" message={error.message} requestId={error.requestId} /> : null}

            <div className="gt-email-pill">
              <div className="gt-email-pill__left">
                <MailCheck size={16} className="gt-email-pill__icon" aria-hidden="true" />
                <span className="gt-email-pill__value">{email}</span>
              </div>
              <button
                type="button"
                className="gt-email-pill__edit"
                onClick={() => {
                  setStage("request");
                  setOtpCode("");
                  setError(null);
                  setResendNotice(null);
                }}
              >
                Change
              </button>
            </div>

            <form onSubmit={handleConfirmReset} noValidate className="gt-stack-md">
              <div>
                <label htmlFor="forgot-otp-code" className="gt-label">
                  6-digit reset code
                </label>
                <OtpCodeInput
                  id="forgot-otp-code"
                  value={otpCode}
                  onChange={setOtpCode}
                  disabled={submitting}
                  hasError={Boolean(error)}
                  autoFocus
                  ariaLabel="6-digit password reset code"
                />
              </div>

              <FormField id="forgot-new-password" label="New password" hint="At least 8 characters." required>
                <PasswordField
                  id="forgot-new-password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
                <PasswordStrengthMeter password={newPassword} />
              </FormField>

              <FormField id="forgot-confirm-password" label="Confirm new password" required>
                <PasswordField
                  id="forgot-confirm-password"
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

            <div className="gt-resend-bar">
              <span>Didn&apos;t receive the code?</span>
              <button
                type="button"
                className="gt-resend-btn"
                onClick={handleResendCode}
                disabled={resending || cooldownSec > 0}
              >
                <RefreshCw size={13} aria-hidden="true" />
                <span>
                  {resending
                    ? "Sending..."
                    : cooldownSec > 0
                      ? `Resend in ${cooldownSec}s`
                      : "Resend 6-digit code"}
                </span>
              </button>
            </div>
          </div>
        ) : (
          <div className="gt-stack-md">
            {error ? <AlertBanner tone="error" message={error.message} requestId={error.requestId} /> : null}

            <form onSubmit={handleRequestCode} noValidate className="gt-stack-md">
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
                {cooldownSec > 0 ? `Try again in ${cooldownSec}s` : "Send 6-digit reset code"}
              </Button>
            </form>
          </div>
        )}
      </div>
    </AuthShell>
  );
};

export const ResetPasswordPage: React.FC = () => {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const initialToken = (searchParams.get("token") || "").trim();
  const initialEmail = (searchParams.get("email") || "").trim();

  const [token, setToken] = useState<string>(initialToken);
  const [email, setEmail] = useState<string>(initialEmail);
  const [otpCode, setOtpCode] = useState<string>("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [serverError, setServerError] = useState<{ message: string; requestId?: string } | null>(null);
  const [completed, setCompleted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const isLegacyTokenMode = Boolean(token);
  const strippedRef = useRef(false);

  // Immediately strip sensitive legacy token from browser URL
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
    if (!isLegacyTokenMode) {
      if (!email.trim() || !email.trim().includes("@")) {
        errs.push("Enter the email address associated with your account.");
      }
      if (otpCode.replace(/\D/g, "").length !== 6) {
        errs.push("Enter the 6-digit password reset code from your email.");
      }
    } else if (!token.trim()) {
      errs.push("Reset token is missing. Request a new 6-digit reset code.");
    }
    if (newPassword.length < 8) errs.push("New password must be at least 8 characters.");
    if (newPassword.length > 128) errs.push("New password must be 128 characters or fewer.");
    if (newPassword !== confirmPassword) errs.push("Passwords do not match.");

    if (errs.length > 0) {
      setFormErrors(errs);
      return;
    }

    setSubmitting(true);
    try {
      if (isLegacyTokenMode) {
        await apiClient.confirmPasswordReset({ token: token.trim(), new_password: newPassword });
      } else {
        await apiClient.confirmPasswordReset({
          email: email.trim(),
          code: otpCode.replace(/\D/g, ""),
          new_password: newPassword
        });
      }
      setToken("");
      setOtpCode("");
      setNewPassword("");
      setConfirmPassword("");
      setCompleted(true);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setServerError({
          message:
            err.status === 400 || err.status === 404
              ? err.message || "This reset code is invalid, expired, or has already been used. Request a fresh code."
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
          : isLegacyTokenMode
            ? "Enter a strong new password. All existing sessions will be signed out once updated."
            : "Enter your email, 6-digit reset code, and a strong new password."
      }
      badge="Account Recovery"
      icon={completed ? <CheckCircle2 size={24} /> : <KeyRound size={22} />}
      footer={
        <p className="gt-small gt-muted">
          Need a fresh code? <Link to="/forgot-password">Request password reset</Link>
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

          {!isLegacyTokenMode ? (
            <>
              <FormField id="reset-email" label="Email address" required>
                <input
                  id="reset-email"
                  type="email"
                  className="gt-input"
                  autoComplete="email"
                  placeholder="developer@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </FormField>

              <div>
                <label htmlFor="reset-otp-code" className="gt-label">
                  6-digit reset code
                </label>
                <OtpCodeInput
                  id="reset-otp-code"
                  value={otpCode}
                  onChange={setOtpCode}
                  disabled={submitting}
                  hasError={Boolean(serverError)}
                  ariaLabel="6-digit password reset code"
                />
              </div>
            </>
          ) : null}

          <FormField id="reset-new-password" label="New password" hint="At least 8 characters." required>
            <PasswordField
              id="reset-new-password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
            <PasswordStrengthMeter password={newPassword} />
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
