import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { KeyRound, ShieldCheck } from "lucide-react";
import {
  AlertBanner,
  AuthShell,
  Button,
  FormField,
  GitHubBrandIcon,
  GoogleBrandIcon,
  InlineErrorSummary,
  PasswordField
} from "../../components";
import { apiClient } from "../../api/client";
import { loginFormSchema } from "../../api/schemas";
import { ApiClientError, type PlanTier } from "../../api/types";
import { resolveSubdomainAwareHref, safeLocalNextPath } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import "../../styles/site.css";

const VALID_PLANS = new Set<PlanTier>(["basic", "standard", "premium"]);

function sanitizePlanHint(raw: string | null): PlanTier | null {
  const norm = (raw || "").trim().toLowerCase() as PlanTier;
  return VALID_PLANS.has(norm) ? norm : null;
}

function isStandaloneConsolePath(resolvedPath: string): boolean {
  const pathOnly = resolvedPath.split("?")[0]?.split("#")[0] || "";
  return pathOnly === "/app" || pathOnly.startsWith("/app/");
}

function mapOAuthErrorMessage(code: string, provider: string | null): string {
  const providerLabel = provider === "github" ? "GitHub" : provider === "google" ? "Google" : "Your sign-in provider";
  switch (code) {
    case "access_denied":
      return `${providerLabel} sign-in was canceled before completion. You can try again or sign in with email and password.`;
    case "OAUTH_STATE_INVALID":
    case "OAUTH_STATE_EXPIRED":
      return "Your sign-in session expired before returning from the provider. Please start sign-in again.";
    case "OAUTH_EMAIL_UNVERIFIED":
      return `${providerLabel} did not report a verified email address. Verify your email with the provider or sign in with email and password.`;
    case "LINK_CONFIRMATION_REQUIRED":
      return `An existing verified GOOtester account matches this ${providerLabel} email. Confirm your password below to explicitly link ${providerLabel} to your account.`;
    default:
      return `${providerLabel} sign-in could not be completed (${code}). Please try again or use email sign-in.`;
  }
}

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user, isLoading, isAuthenticated, isVerified, isAdmin, refreshAuth, logout, markStepUpVerified } = useAuth();

  const planHint = sanitizePlanHint(searchParams.get("plan"));
  const currentHost = typeof window !== "undefined" ? window.location?.hostname?.toLowerCase() || "" : "";
  const isAdminHost =
    currentHost.startsWith("admin.") || currentHost === "staging-admin.gootester.com";
  const wantsSwitch = searchParams.get("switch") === "1";
  const allowAdminHostSwitch = isAdminHost && isAuthenticated && !isAdmin;
  const showSwitchBanner = isAuthenticated && (wantsSwitch || allowAdminHostSwitch);
  const defaultNext = isAdminHost ? "/admin" : planHint ? `/app/plans?tier=${planHint}&start=1` : "/app";
  const nextPath = safeLocalNextPath(searchParams.get("next"), defaultNext);
  const reason = (searchParams.get("reason") || "").trim();
  const isStepUpMode = searchParams.get("stepup") === "1" && isAuthenticated && isAdmin;

  const buildAuthResumeParams = (extra?: Record<string, string>) => {
    const qs = new URLSearchParams(extra);
    if (planHint) qs.set("plan", planHint);
    if (nextPath && nextPath !== "/app") qs.set("next", nextPath);
    return qs.toString();
  };
  const registerResumeHref = (() => {
    const qs = new URLSearchParams(buildAuthResumeParams());
    if (wantsSwitch) qs.set("switch", "1");
    const serialized = qs.toString();
    return serialized ? `/register?${serialized}` : "/register";
  })();

  const navigateOrRedirect = React.useCallback(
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

  // Capture link_token into ephemeral React state and strip it from the URL immediately
  const [linkToken, setLinkToken] = useState<string>(() => (searchParams.get("link_token") || "").trim());
  const [oauthProvider] = useState<string | null>(() => {
    const p = (searchParams.get("provider") || "").trim().toLowerCase();
    return p === "google" || p === "github" ? p : null;
  });
  const [oauthErrorCode] = useState<string>(() => (searchParams.get("error") || "").trim());
  const strippedUrlRef = useRef(false);

  useEffect(() => {
    if (strippedUrlRef.current) return;
    if (searchParams.has("link_token")) {
      strippedUrlRef.current = true;
      const cleaned = new URLSearchParams(searchParams);
      cleaned.delete("link_token");
      const qs = cleaned.toString();
      window.history.replaceState({}, "", `${location.pathname}${qs ? `?${qs}` : ""}`);
    }
  }, [location.pathname, searchParams]);

  // Redirect already-signed-in verified users safely (unless switching account, on admin host as non-admin, step-up, or link confirmation)
  useEffect(() => {
    if (isLoading) return;
    if (wantsSwitch || allowAdminHostSwitch) return;
    if (isAuthenticated && isVerified && !isStepUpMode && !linkToken) {
      navigateOrRedirect(nextPath);
    }
  }, [
    isLoading,
    wantsSwitch,
    allowAdminHostSwitch,
    isAuthenticated,
    isVerified,
    isStepUpMode,
    linkToken,
    navigateOrRedirect,
    nextPath
  ]);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [serverError, setServerError] = useState<{ message: string; requestId?: string; code?: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOutNow = async () => {
    setSigningOut(true);
    setServerError(null);
    try {
      await logout();
    } catch (err) {
      setServerError({
        message:
          err instanceof ApiClientError
            ? err.message
            : "Could not sign out right now. Check your connection and try again.",
        requestId: err instanceof ApiClientError ? err.requestId : undefined
      });
    } finally {
      setSigningOut(false);
    }
  };

  const buildOAuthHref = (provider: "google" | "github") => {
    const qs = new URLSearchParams();
    if (nextPath) qs.set("next", nextPath);
    if (planHint) qs.set("plan", planHint);
    return `/api/auth/${provider}/start?${qs.toString()}`;
  };

  const handleStepUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setFieldErrors({});
    setFormErrors([]);

    const isPasswordlessOAuthAdmin = user?.has_password === false;

    if (!isPasswordlessOAuthAdmin && password.length < 8) {
      setFieldErrors({ password: "Enter your account password (at least 8 characters)." });
      setFormErrors(["Enter your account password to complete admin step-up verification."]);
      return;
    }

    if (isPasswordlessOAuthAdmin && !user?.fresh_idp_stepup_available) {
      setFormErrors(["Re-authenticate via Google or GitHub to complete admin step-up verification."]);
      return;
    }

    setSubmitting(true);
    try {
      if (isPasswordlessOAuthAdmin) {
        await apiClient.requestAdminStepUp({ oauth_fresh_session: true });
        markStepUpVerified();
        await refreshAuth();
      } else {
        await apiClient.requestAdminStepUp({ password });
        setPassword("");
        markStepUpVerified();
      }
      navigateOrRedirect(nextPath.startsWith("/admin") ? nextPath : "/admin");
    } catch (err) {
      if (err instanceof ApiClientError) {
        setServerError({
          message: err.status === 429
            ? `Too many verification attempts. Wait ${err.retryAfterSec ?? 60} seconds before retrying.`
            : err.message,
          requestId: err.requestId,
          code: err.code
        });
      } else {
        setServerError({ message: "Could not confirm step-up verification. Check status and try again." });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLinkConfirmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setFieldErrors({});
    setFormErrors([]);

    const parsed = loginFormSchema.safeParse({ email, password });
    if (!parsed.success) {
      const nextFields: Record<string, string> = {};
      const summary: string[] = [];
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] || "form");
        if (!nextFields[key]) nextFields[key] = issue.message;
        summary.push(issue.message);
      }
      setFieldErrors(nextFields);
      setFormErrors(summary);
      return;
    }

    setSubmitting(true);
    try {
      await apiClient.confirmOAuthLink({
        token: linkToken,
        email: parsed.data.email,
        password: parsed.data.password
      });
      setLinkToken("");
      setPassword("");
      await refreshAuth();
      navigateOrRedirect(nextPath);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setServerError({
          message:
            err.code === "INVALID_CREDENTIALS"
              ? "Invalid email or password. Confirm your existing account credentials to finish linking."
              : err.message,
          requestId: err.requestId,
          code: err.code
        });
      } else {
        setServerError({ message: "Could not link your sign-in method. Please try again." });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setFieldErrors({});
    setFormErrors([]);

    const parsed = loginFormSchema.safeParse({ email, password });
    if (!parsed.success) {
      const nextFields: Record<string, string> = {};
      const summary: string[] = [];
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] || "form");
        if (!nextFields[key]) nextFields[key] = issue.message;
        summary.push(issue.message);
      }
      setFieldErrors(nextFields);
      setFormErrors(summary);
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient.login(parsed.data);
      setPassword("");
      await refreshAuth();
      if (res.user && Number(res.user.email_verified) !== 1) {
        const qs = buildAuthResumeParams({ email: parsed.data.email, pending: "1" });
        navigate(`/verify-email?${qs}`, { replace: true });
        return;
      }
      const destination =
        res.user?.role === "admin" && (nextPath.startsWith("/admin") || isAdminHost)
          ? nextPath.startsWith("/admin")
            ? nextPath
            : "/admin"
          : nextPath.startsWith("/admin")
            ? "/app"
            : nextPath;
      navigateOrRedirect(destination);
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === "EMAIL_VERIFICATION_REQUIRED") {
          setServerError({
            message: "Your email address is not verified yet. Verify your email to access your workspace.",
            requestId: err.requestId,
            code: err.code
          });
        } else if (err.status === 429) {
          setServerError({
            message: `Too many sign-in attempts. Please wait ${err.retryAfterSec ?? 60} seconds before trying again.`,
            requestId: err.requestId,
            code: err.code
          });
        } else if (err.status === 401 || err.status === 403) {
          setServerError({
            message: "Invalid email or password. Check your credentials and try again.",
            requestId: err.requestId,
            code: err.code
          });
        } else {
          setServerError({
            message: err.message,
            requestId: err.requestId,
            code: err.code
          });
        }
      } else {
        setServerError({ message: "Unable to sign in right now. Check your connection and try again." });
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (isStepUpMode) {
    const isPasswordlessOAuthAdmin = user?.has_password === false;
    const freshIdpAvailable = Boolean(user?.fresh_idp_stepup_available);
    const adminReturnPath = nextPath.startsWith("/admin") ? nextPath : "/admin";
    const buildStepUpOAuthHref = (provider: "google" | "github") =>
      `/api/auth/${provider}/start?next=${encodeURIComponent(adminReturnPath)}`;

    return (
      <AuthShell
        title="Admin step-up re-authentication"
        subtitle={
          isPasswordlessOAuthAdmin
            ? `Confirm your identity for ${user?.email || "your admin account"} via Google or GitHub before performing sensitive operations.`
            : `Re-enter the password for ${user?.email || "your admin account"} before performing sensitive operations.`
        }
        footer={
          <p className="gt-small gt-muted">
            <Link to="/admin">Return to Admin Dashboard</Link>
          </p>
        }
      >
        <form onSubmit={handleStepUpSubmit} noValidate className="gt-stack-md">
          <InlineErrorSummary errors={formErrors} />
          {serverError ? (
            <AlertBanner tone="error" message={serverError.message} requestId={serverError.requestId} />
          ) : null}

          {isPasswordlessOAuthAdmin ? (
            freshIdpAvailable ? (
              <>
                <AlertBanner
                  tone="info"
                  title="Fresh OAuth sign-in available"
                  message="Your Google/GitHub login is within the 5-minute freshness window and can be exchanged once for an admin step-up token."
                />
                <Button type="submit" variant="primary" fullWidth loading={submitting} disabled={submitting}>
                  <ShieldCheck size={16} aria-hidden="true" />
                  <span>Confirm admin identity via OAuth</span>
                </Button>
              </>
            ) : (
              <div className="gt-stack-sm">
                <p className="gt-small gt-muted">
                  Your account uses passwordless OAuth. Re-authenticate with your identity provider to mint a fresh
                  step-up window:
                </p>
                <a href={buildStepUpOAuthHref("google")} className="gt-cta-link gt-cta-secondary gt-cta-full">
                  Re-authenticate via Google
                </a>
                <a href={buildStepUpOAuthHref("github")} className="gt-cta-link gt-cta-secondary gt-cta-full">
                  Re-authenticate via GitHub
                </a>
              </div>
            )
          ) : (
            <>
              <FormField id="stepup-password" label="Account password" required error={fieldErrors.password}>
                <PasswordField
                  id="stepup-password"
                  className={fieldErrors.password ? "gt-input-error" : undefined}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </FormField>

              <Button type="submit" variant="primary" fullWidth loading={submitting} disabled={submitting}>
                <ShieldCheck size={16} aria-hidden="true" />
                <span>Confirm admin identity</span>
              </Button>
            </>
          )}
        </form>
      </AuthShell>
    );
  }

  if (linkToken) {
    const providerName = oauthProvider === "github" ? "GitHub" : "Google";
    return (
      <AuthShell
        title={`Confirm linking ${providerName}`}
        subtitle={`Verify your existing GOOtester password to connect ${providerName} sign-in safely.`}
        footer={
          <p className="gt-small gt-muted">
            Changed your mind?{" "}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setLinkToken("");
                setServerError(null);
              }}
            >
              Return to standard sign-in
            </Button>
          </p>
        }
      >
        <form onSubmit={handleLinkConfirmSubmit} noValidate className="gt-stack-md">
          <AlertBanner
            tone="warning"
            title="Explicit account linking required"
            message={mapOAuthErrorMessage("LINK_CONFIRMATION_REQUIRED", oauthProvider)}
          />
          <InlineErrorSummary errors={formErrors} />
          {serverError ? (
            <AlertBanner tone="error" message={serverError.message} requestId={serverError.requestId} />
          ) : null}

          <FormField id="link-email" label="Existing account email" required error={fieldErrors.email}>
            <input
              id="link-email"
              type="email"
              className={`gt-input ${fieldErrors.email ? "gt-input-error" : ""}`}
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </FormField>

          <FormField id="link-password" label="Existing account password" required error={fieldErrors.password}>
            <PasswordField
              id="link-password"
              className={fieldErrors.password ? "gt-input-error" : undefined}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </FormField>

          <Button type="submit" variant="primary" fullWidth loading={submitting} disabled={submitting}>
            <KeyRound size={16} aria-hidden="true" />
            <span>Confirm &amp; link {providerName}</span>
          </Button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={isAdminHost ? "Admin Operations Sign In" : "Welcome back"}
      subtitle={
        isAdminHost
          ? "Sign in with a verified administrator account."
          : "Sign in to your GOOtester developer console."
      }
      badge={isAdminHost ? "Admin Portal" : "Developer Console"}
      footer={
        isAdminHost ? (
          <p className="gt-small gt-muted">
            Looking for the customer console?{" "}
            <a href={resolveSubdomainAwareHref("/register")}>Create a customer account</a>
          </p>
        ) : (
          <p className="gt-small gt-muted">
            Don&apos;t have an account?{" "}
            <Link to={registerResumeHref}>Create an account</Link>
          </p>
        )
      }
    >
      <div className="gt-stack-md">
        {showSwitchBanner ? (
          <AlertBanner
            tone="info"
            title="Switch account"
            message={`You are currently signed in as ${user?.email || "your current account"}. Sign in below with a different account to switch, or sign out first.`}
            action={
              <Button
                variant="secondary"
                size="sm"
                loading={signingOut}
                disabled={signingOut}
                onClick={() => void handleSignOutNow()}
              >
                Sign out now
              </Button>
            }
          />
        ) : null}

        {reason === "session_expired" ? (
          <AlertBanner
            tone="warning"
            title="Session expired"
            message="Your previous session ended. Sign in again to continue where you left off."
          />
        ) : null}

        {oauthErrorCode ? (
          <AlertBanner
            tone="warning"
            title="Sign-in not completed"
            message={mapOAuthErrorMessage(oauthErrorCode, oauthProvider)}
          />
        ) : null}

        <div className="gt-oauth-grid">
          <a href={buildOAuthHref("google")} className="gt-oauth-btn">
            <GoogleBrandIcon />
            <span>Continue with Google</span>
          </a>
          <a href={buildOAuthHref("github")} className="gt-oauth-btn">
            <GitHubBrandIcon />
            <span>Continue with GitHub</span>
          </a>
        </div>

        <div className="gt-divider-or" aria-hidden="true">
          <span>or sign in with email</span>
        </div>

        <InlineErrorSummary errors={formErrors} />

        {serverError ? (
          <AlertBanner
            tone="error"
            message={serverError.message}
            requestId={serverError.requestId}
            action={
              serverError.code === "EMAIL_VERIFICATION_REQUIRED" ? (
                <Link
                  to={`/verify-email?${buildAuthResumeParams({ email, pending: "1" })}`}
                  className="gt-cta-link gt-cta-secondary"
                >
                  Enter 6-digit code
                </Link>
              ) : undefined
            }
          />
        ) : null}

        <form onSubmit={handleEmailLogin} noValidate className="gt-stack-md">
          <FormField id="login-email" label="Email address" required error={fieldErrors.email}>
            <input
              id="login-email"
              type="email"
              className={`gt-input ${fieldErrors.email ? "gt-input-error" : ""}`}
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </FormField>

          <FormField id="login-password" label="Password" required error={fieldErrors.password}>
            <PasswordField
              id="login-password"
              className={fieldErrors.password ? "gt-input-error" : undefined}
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </FormField>

          <div className="gt-row-between">
            <span className="gt-small gt-muted">Encrypted developer session</span>
            <Link to="/forgot-password" className="gt-small">
              Forgot password?
            </Link>
          </div>

          <Button type="submit" variant="primary" fullWidth loading={submitting} disabled={submitting}>
            Sign in
          </Button>
        </form>
      </div>
    </AuthShell>
  );
};
