import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { CheckCircle2, MailCheck } from "lucide-react";
import {
  AlertBanner,
  AuthShell,
  Button,
  FormField
} from "../../components";
import { apiClient } from "../../api/client";
import { ApiClientError, type PlanTier } from "../../api/types";
import { safeLocalNextPath } from "../../design/tokens";
import { maskEmailAddress } from "../../features/customer/hooks";
import { useAuth } from "../../hooks/useAuth";
import "../../features/customer/customer.css";

type VerifyStatus = "pending" | "verifying" | "verified" | "invalid";

export const VerifyEmailPage: React.FC = () => {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user, refreshAuth } = useAuth();

  const initialToken = (searchParams.get("token") || "").trim();
  const initialEmail = (searchParams.get("email") || user?.email || "").trim();
  const rawPlan = (searchParams.get("plan") || "").trim().toLowerCase() as PlanTier;
  const planHint = rawPlan === "basic" || rawPlan === "standard" || rawPlan === "premium" ? rawPlan : null;
  const postVerifyNext = safeLocalNextPath(
    searchParams.get("next"),
    planHint ? `/app/plans?tier=${planHint}&start=1` : "/app"
  );
  const loginResumeHref = planHint
    ? `/login?plan=${planHint}&next=${encodeURIComponent(postVerifyNext)}`
    : postVerifyNext !== "/app"
      ? `/login?next=${encodeURIComponent(postVerifyNext)}`
      : "/login";

  const [status, setStatus] = useState<VerifyStatus>(initialToken ? "verifying" : "pending");
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [requestId, setRequestId] = useState<string | null>(null);
  const [resendEmail, setResendEmail] = useState<string>(initialEmail);
  const [resending, setResending] = useState(false);
  const [resendNotice, setResendNotice] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState(0);
  const ranVerifyRef = useRef(false);

  // Strip verification token from URL immediately and verify once
  useEffect(() => {
    if (!initialToken || ranVerifyRef.current) return;
    ranVerifyRef.current = true;

    const cleaned = new URLSearchParams(searchParams);
    cleaned.delete("token");
    const qs = cleaned.toString();
    window.history.replaceState({}, "", `${location.pathname}${qs ? `?${qs}` : ""}`);

    let active = true;
    void (async () => {
      try {
        const res = await apiClient.verifyEmail({ token: initialToken });
        if (!active) return;
        setStatus("verified");
        setStatusMessage(res.message || "Your email address has been verified.");
        await refreshAuth();
      } catch (err) {
        if (!active) return;
        setStatus("invalid");
        if (err instanceof ApiClientError) {
          setStatusMessage(err.message);
          setRequestId(err.requestId);
        } else {
          setStatusMessage("This verification link is invalid or has expired. Request a new link below.");
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [initialToken, location.pathname, refreshAuth, searchParams]);

  // Cooldown timer for resend button
  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmail = resendEmail.trim();
    if (!targetEmail || !targetEmail.includes("@")) {
      setResendNotice("Enter a valid email address to request a fresh verification link.");
      return;
    }
    setResending(true);
    setResendNotice(null);
    setRequestId(null);
    try {
      await apiClient.resendVerification({ email: targetEmail });
      setResendNotice("If an unverified account matches that email, a fresh verification link has been sent.");
      setCooldownSec(60);
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 429) {
          const wait = err.retryAfterSec ?? 60;
          setCooldownSec(wait);
          setResendNotice(`Please wait ${wait} seconds before requesting another verification email.`);
        } else {
          setResendNotice(err.message);
        }
        setRequestId(err.requestId);
      } else {
        setResendNotice("Could not send verification email right now. Check your connection and try again.");
      }
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthShell
      title={status === "verified" ? "Email verified" : "Verify your email"}
      subtitle={
        status === "verified"
          ? "Your developer account is verified and ready to use."
          : `Email verification is required before creating campaigns or starting checkout.`
      }
      footer={
        <p className="gt-small gt-muted">
          <Link to={loginResumeHref}>Back to Sign in</Link>
        </p>
      }
    >
      <div className="gt-stack-md">
        {status === "verifying" ? (
          <AlertBanner
            tone="info"
            title="Verifying your link..."
            message="Confirming your single-use verification token with the server."
          />
        ) : null}

        {status === "verified" ? (
          <div className="gt-stack-md">
            <AlertBanner
              tone="success"
              title="Verification complete"
              message={statusMessage || "Your email address is verified."}
            />
            <div className="gt-row">
              <CheckCircle2 size={18} className="gt-pill-icon" aria-hidden="true" />
              <span className="gt-small">You can now add apps and manage closed testing campaigns.</span>
            </div>
            <Link to={user ? postVerifyNext : loginResumeHref} className="gt-cta-link gt-cta-primary gt-cta-full">
              {user
                ? postVerifyNext !== "/app"
                  ? planHint || postVerifyNext.includes("/plans") || postVerifyNext.includes("/purchases/checkout")
                    ? "Continue to checkout"
                    : "Continue"
                  : "Open Overview"
                : "Continue to Sign in"}
            </Link>
          </div>
        ) : (
          <div className="gt-stack-md">
            {status === "invalid" ? (
              <AlertBanner
                tone="error"
                title="Verification link expired or invalid"
                message={statusMessage}
                requestId={requestId}
              />
            ) : (
              <AlertBanner
                tone="info"
                title="Check your inbox"
                message={`We sent a single-use verification link to ${maskEmailAddress(initialEmail)}. Click the link in your email to verify your account.`}
              />
            )}

            {resendNotice ? (
              <AlertBanner tone="info" message={resendNotice} requestId={requestId} />
            ) : null}

            <form onSubmit={handleResend} noValidate className="gt-stack-md">
              <FormField
                id="verify-resend-email"
                label="Resend verification email"
                hint="For privacy, we never confirm whether an email address is registered."
                required
              >
                <input
                  id="verify-resend-email"
                  type="email"
                  className="gt-input"
                  autoComplete="email"
                  placeholder="developer@example.com"
                  value={resendEmail}
                  onChange={(e) => setResendEmail(e.target.value)}
                  required
                />
              </FormField>

              <Button
                type="submit"
                variant="secondary"
                fullWidth
                loading={resending}
                disabled={resending || cooldownSec > 0}
              >
                <MailCheck size={16} aria-hidden="true" />
                <span>
                  {cooldownSec > 0
                    ? `Resend available in ${cooldownSec}s`
                    : "Send new verification link"}
                </span>
              </Button>
            </form>
          </div>
        )}
      </div>
    </AuthShell>
  );
};
