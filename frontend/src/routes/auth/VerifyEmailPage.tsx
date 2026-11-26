import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircle2, Clock, Mail, MailCheck, RefreshCw } from "lucide-react";
import {
  AlertBanner,
  AuthShell,
  Button,
  FormField,
  OtpCodeInput
} from "../../components";
import { apiClient } from "../../api/client";
import { ApiClientError, type PlanTier, type UserProfile } from "../../api/types";
import { resolveSubdomainAwareHref, safeLocalNextPath } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import "../../styles/site.css";

type VerifyStatus = "pending" | "verifying" | "verified" | "invalid";

const OTP_TTL_SECONDS = 10 * 60;

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function isStandaloneConsolePath(resolvedPath: string): boolean {
  const pathOnly = resolvedPath.split("?")[0]?.split("#")[0] || "";
  return pathOnly === "/app" || pathOnly.startsWith("/app/");
}

export const VerifyEmailPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user, refreshAuth } = useAuth();

  const initialToken = (searchParams.get("token") || "").trim();
  const initialEmail = (searchParams.get("email") || user?.email || "").trim();
  const initialWarn = searchParams.get("warn") === "1";
  const rawPlan = (searchParams.get("plan") || "").trim().toLowerCase() as PlanTier;
  const planHint = rawPlan === "basic" || rawPlan === "standard" || rawPlan === "premium" ? rawPlan : null;
  const postVerifyNext = safeLocalNextPath(
    searchParams.get("next"),
    planHint ? `/app/start?tier=${planHint}` : "/app"
  );
  const loginResumeHref = planHint
    ? `/login?plan=${planHint}&next=${encodeURIComponent(postVerifyNext)}`
    : postVerifyNext !== "/app"
      ? `/login?next=${encodeURIComponent(postVerifyNext)}`
      : "/login";

  const navigateOrRedirect = useCallback(
    (targetPath: string) => {
      const resolved = resolveSubdomainAwareHref(targetPath);
      const isTestEnv = Boolean(import.meta.env?.VITEST);
      if (resolved.startsWith("https://") && typeof window !== "undefined") {
        window.location.replace(resolved);
        return;
      }
      if (!isTestEnv && typeof window !== "undefined" && isStandaloneConsolePath(resolved)) {
        window.location.assign(resolved);
        return;
      }
      navigate(resolved, { replace: true });
    },
    [navigate]
  );

  const [status, setStatus] = useState<VerifyStatus>(initialToken ? "verifying" : "pending");
  const [verifiedVia, setVerifiedVia] = useState<"otp" | "token" | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [requestId, setRequestId] = useState<string | null>(null);
  const [email, setEmail] = useState<string>(initialEmail);
  const [editingEmail, setEditingEmail] = useState<boolean>(!initialEmail);
  const [otpCode, setOtpCode] = useState<string>("");
  const [otpError, setOtpError] = useState<{ message: string; requestId?: string | null } | null>(null);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendNotice, setResendNotice] = useState<{ tone: "info" | "success" | "warning" | "error"; message: string } | null>(
    initialWarn
      ? {
          tone: "warning",
          message: "Email delivery was momentarily delayed. Click Resend 6-digit code below if it hasn't arrived."
        }
      : null
  );
  const [cooldownSec, setCooldownSec] = useState(0);
  const [expiresSec, setExpiresSec] = useState(OTP_TTL_SECONDS);
  const [verifiedSessionUser, setVerifiedSessionUser] = useState<UserProfile | null>(null);
  const ranTokenVerifyRef = useRef(false);
  const autoRedirectedRef = useRef(false);

  // Sync email from authenticated user context if available
  useEffect(() => {
    if (!email && user?.email) {
      setEmail(user.email);
      setEditingEmail(false);
    }
  }, [email, user?.email]);

  // Legacy ?token= auto-verify path (preserved for backward compatibility)
  useEffect(() => {
    if (!initialToken || ranTokenVerifyRef.current) return;
    ranTokenVerifyRef.current = true;

    const cleaned = new URLSearchParams(searchParams);
    cleaned.delete("token");
    const qs = cleaned.toString();
    window.history.replaceState({}, "", `${location.pathname}${qs ? `?${qs}` : ""}`);

    let active = true;
    void (async () => {
      try {
        const res = await apiClient.verifyEmail({ token: initialToken });
        if (!active) return;
        if (res.user) setVerifiedSessionUser(res.user);
        await refreshAuth();
        if (!active) return;
        setVerifiedVia("token");
        setStatus("verified");
        setStatusMessage(res.message || "Your email address has been verified.");
      } catch (err) {
        if (!active) return;
        setStatus("invalid");
        if (err instanceof ApiClientError) {
          setStatusMessage(err.message);
          setRequestId(err.requestId);
        } else {
          setStatusMessage("This verification request is invalid or has expired. Request a new 6-digit code below.");
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [initialToken, location.pathname, refreshAuth, searchParams]);

  // Resend cooldown timer
  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  // Code expiry countdown timer
  useEffect(() => {
    if (status === "verified" || expiresSec <= 0) return;
    const timer = window.setInterval(() => {
      setExpiresSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [status, expiresSec]);

  const submitOtpVerification = useCallback(
    async (codeToVerify: string) => {
      const targetEmail = email.trim();
      const cleanedCode = codeToVerify.replace(/\D/g, "");

      setOtpError(null);
      setRequestId(null);

      if (!targetEmail || !targetEmail.includes("@")) {
        setEditingEmail(true);
        setOtpError({ message: "Enter the email address you registered with before verifying your 6-digit code." });
        return;
      }
      if (cleanedCode.length !== 6) {
        setOtpError({ message: "Enter all 6 digits from your verification email." });
        return;
      }

      setVerifyingOtp(true);
      try {
        const res = await apiClient.verifyEmail({ email: targetEmail, code: cleanedCode });
        if (res.user) setVerifiedSessionUser(res.user);
        await refreshAuth();
        setVerifiedVia("otp");
        setStatus("verified");
        setStatusMessage(res.message || "Your email address is verified and your workspace is ready.");
      } catch (err) {
        setOtpCode("");
        if (err instanceof ApiClientError) {
          if (err.status === 429) {
            setOtpError({
              message: err.message || "Too many incorrect attempts. Request a fresh 6-digit verification code below.",
              requestId: err.requestId
            });
          } else {
            setOtpError({
              message: err.message || "Incorrect or expired 6-digit code. Check your inbox or request a new code.",
              requestId: err.requestId
            });
          }
          setRequestId(err.requestId);
        } else {
          setOtpError({
            message: "Could not verify your code right now. Check your connection and try again."
          });
        }
      } finally {
        setVerifyingOtp(false);
      }
    },
    [email, refreshAuth]
  );

  const handleOtpFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitOtpVerification(otpCode);
  };

  const handleResend = async () => {
    const targetEmail = email.trim();
    if (!targetEmail || !targetEmail.includes("@")) {
      setEditingEmail(true);
      setResendNotice({
        tone: "warning",
        message: "Enter a valid email address so we can send a fresh 6-digit code."
      });
      return;
    }

    setResending(true);
    setResendNotice(null);
    setOtpError(null);
    setRequestId(null);

    try {
      await apiClient.resendVerification({ email: targetEmail });
      setOtpCode("");
      setEditingEmail(false);
      setExpiresSec(OTP_TTL_SECONDS);
      setCooldownSec(60);
      setResendNotice({
        tone: "success",
        message: "A fresh 6-digit verification code has been sent. Check your inbox (and spam folder)."
      });
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 429) {
          const wait = err.retryAfterSec ?? 60;
          setCooldownSec(wait);
          setResendNotice({
            tone: "warning",
            message: `Please wait ${wait} seconds before requesting another 6-digit code.`
          });
        } else {
          setResendNotice({
            tone: "error",
            message: err.message
          });
        }
        setRequestId(err.requestId);
      } else {
        setResendNotice({
          tone: "error",
          message: "Could not send verification email right now. Check your connection and try again."
        });
      }
    } finally {
      setResending(false);
    }
  };

  const activeUser = user || verifiedSessionUser;

  // Immediately auto-advance authenticated verified sessions into console/checkout without a click wall
  useEffect(() => {
    if (status !== "verified" || !activeUser || autoRedirectedRef.current) return;
    const isTestEnv = Boolean(import.meta.env?.VITEST);
    if (verifiedVia === "token" && isTestEnv) return;
    autoRedirectedRef.current = true;
    navigateOrRedirect(postVerifyNext);
  }, [status, activeUser, verifiedVia, navigateOrRedirect, postVerifyNext]);

  const resolvedPostVerifyHref = resolveSubdomainAwareHref(postVerifyNext);
  const useHardConsoleLink =
    resolvedPostVerifyHref.startsWith("https://") ||
    (!Boolean(import.meta.env?.VITEST) && isStandaloneConsolePath(resolvedPostVerifyHref));
  const continueLabel =
    postVerifyNext !== "/app"
      ? planHint ||
        postVerifyNext.includes("/start") ||
        postVerifyNext.includes("/plans") ||
        postVerifyNext.includes("/purchases/checkout")
        ? "Continue to checkout"
        : "Continue"
      : "Open Console";

  const steps =
    status === "verified"
      ? [
          { label: "Account", status: "complete" as const },
          { label: "6-digit code", status: "complete" as const },
          { label: "Workspace", status: "current" as const }
        ]
      : [
          { label: "Account", status: "complete" as const },
          { label: "6-digit code", status: "current" as const },
          { label: "Workspace", status: "pending" as const }
        ];

  return (
    <AuthShell
      title={status === "verified" ? "Email verified" : "Enter your 6-digit code"}
      subtitle={
        status === "verified"
          ? "Your GOOtester developer account is active and ready to configure closed testing."
          : "We sent a 6-digit one-time verification code to your email. Enter it below to unlock your workspace."
      }
      badge={status === "verified" ? "Account Active" : "6-Digit Email OTP"}
      icon={status === "verified" ? <CheckCircle2 size={24} /> : <Mail size={24} />}
      steps={steps}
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
            title="Verifying your email..."
            message="Confirming your verification request with the server."
          />
        ) : null}

        {status === "verified" ? (
          <div className="gt-stack-md">
            <AlertBanner
              tone="success"
              title="Verification complete"
              message={activeUser ? "Continuing to your console..." : statusMessage || "Your email address is verified."}
            />
            <div className="gt-row">
              <CheckCircle2 size={18} className="gt-pill-icon" aria-hidden="true" />
              <span className="gt-small">
                {activeUser
                  ? "Taking you to your workspace automatically. If navigation takes a moment, continue below."
                  : "You can now connect Android apps and manage closed testing campaigns."}
              </span>
            </div>
            {activeUser ? (
              useHardConsoleLink ? (
                <a href={resolvedPostVerifyHref} className="gt-cta-link gt-cta-primary gt-cta-full">
                  {continueLabel}
                </a>
              ) : (
                <Link to={postVerifyNext} className="gt-cta-link gt-cta-primary gt-cta-full">
                  {continueLabel}
                </Link>
              )
            ) : (
              <Link to={loginResumeHref} className="gt-cta-link gt-cta-primary gt-cta-full">
                Continue to Sign in
              </Link>
            )}
          </div>
        ) : (
          <div className="gt-stack-md">
            {status === "invalid" ? (
              <AlertBanner
                tone="error"
                title="Verification expired or invalid"
                message={statusMessage}
                requestId={requestId}
              />
            ) : null}

            {otpError ? (
              <AlertBanner
                tone="error"
                title="Verification failed"
                message={otpError.message}
                requestId={otpError.requestId || requestId}
              />
            ) : null}

            {resendNotice ? (
              <AlertBanner tone={resendNotice.tone} message={resendNotice.message} requestId={requestId} />
            ) : null}

            {!editingEmail && email ? (
              <div className="gt-email-pill">
                <div className="gt-email-pill__left">
                  <MailCheck size={16} className="gt-email-pill__icon" aria-hidden="true" />
                  <span className="gt-email-pill__value">{email}</span>
                </div>
                <button
                  type="button"
                  className="gt-email-pill__edit"
                  onClick={() => setEditingEmail(true)}
                >
                  Change
                </button>
              </div>
            ) : (
              <FormField
                id="verify-email-input"
                label="Email address"
                hint="Enter the exact email address used to create your account."
                required
              >
                <input
                  id="verify-email-input"
                  type="email"
                  className="gt-input"
                  autoComplete="email"
                  placeholder="developer@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </FormField>
            )}

            <form onSubmit={handleOtpFormSubmit} noValidate className="gt-stack-md">
              <div>
                <label htmlFor="verify-otp-code" className="gt-label">
                  6-digit verification code
                </label>
                <OtpCodeInput
                  id="verify-otp-code"
                  value={otpCode}
                  onChange={(next) => {
                    setOtpCode(next);
                    if (otpError) setOtpError(null);
                  }}
                  onComplete={(completed) => {
                    if (!verifyingOtp && email.trim().includes("@")) {
                      void submitOtpVerification(completed);
                    }
                  }}
                  disabled={verifyingOtp}
                  hasError={Boolean(otpError)}
                  autoFocus={!editingEmail && Boolean(email)}
                  ariaLabel="6-digit email verification code"
                />
                <div className="gt-otp-meta-row">
                  <span className="gt-row">
                    <Clock size={13} aria-hidden="true" />
                    <span>
                      {expiresSec > 0 ? `Expires in ${formatClock(expiresSec)}` : "Code expired — request a new one"}
                    </span>
                  </span>
                  <span>Paste or type 6 digits</span>
                </div>
              </div>

              <Button
                type="submit"
                variant="primary"
                fullWidth
                loading={verifyingOtp}
                disabled={verifyingOtp || otpCode.length !== 6}
              >
                <MailCheck size={16} aria-hidden="true" />
                <span>Verify &amp; continue</span>
              </Button>
            </form>

            <div className="gt-resend-bar">
              <span>Didn&apos;t receive the code?</span>
              <button
                type="button"
                className="gt-resend-btn"
                onClick={handleResend}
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
        )}
      </div>
    </AuthShell>
  );
};
