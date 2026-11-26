import React, { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { UserPlus } from "lucide-react";
import {
  AlertBanner,
  AuthShell,
  Button,
  FormField,
  GitHubBrandIcon,
  GoogleBrandIcon,
  InlineErrorSummary,
  PasswordField,
  PasswordStrengthMeter
} from "../../components";
import { apiClient } from "../../api/client";
import { registerFormSchema } from "../../api/schemas";
import { ApiClientError, type PlanTier } from "../../api/types";
import { resolveSubdomainAwareHref, safeLocalNextPath } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import "../../features/customer/customer.css";

const VALID_PLANS = new Set<PlanTier>(["basic", "standard", "premium"]);

export const RegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, isLoading, isAuthenticated, isVerified } = useAuth();

  const currentHost = typeof window !== "undefined" ? window.location?.hostname?.toLowerCase() || "" : "";
  const isAdminHost = currentHost === "admin.gootester.com" || currentHost === "staging-admin.gootester.com";
  const rawPlan = (searchParams.get("plan") || "").trim().toLowerCase() as PlanTier;
  const planHint = VALID_PLANS.has(rawPlan) ? rawPlan : null;
  const defaultNext = planHint ? `/app/plans?tier=${planHint}&start=1` : "/app";
  const nextPath = safeLocalNextPath(searchParams.get("next"), defaultNext);

  const buildAuthResumeParams = (extra?: Record<string, string>) => {
    const qs = new URLSearchParams(extra);
    if (planHint) qs.set("plan", planHint);
    if (nextPath && nextPath !== "/app") qs.set("next", nextPath);
    return qs.toString();
  };
  const loginResumeHref = (() => {
    const qs = buildAuthResumeParams();
    return qs ? `/login?${qs}` : "/login";
  })();

  useEffect(() => {
    if (isLoading || !isAuthenticated) return;
    if (isVerified) {
      navigate(nextPath, { replace: true });
      return;
    }
    const qs = new URLSearchParams({ pending: "1" });
    if (user?.email) qs.set("email", user.email);
    if (planHint) qs.set("plan", planHint);
    if (nextPath && nextPath !== "/app") qs.set("next", nextPath);
    navigate(`/verify-email?${qs.toString()}`, { replace: true });
  }, [isLoading, isAuthenticated, isVerified, user?.email, navigate, nextPath, planHint]);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [serverError, setServerError] = useState<{ message: string; requestId?: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const buildOAuthHref = (provider: "google" | "github") => {
    const qs = new URLSearchParams();
    if (nextPath) qs.set("next", nextPath);
    if (planHint) qs.set("plan", planHint);
    return `/api/auth/${provider}/start?${qs.toString()}`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setFieldErrors({});
    setFormErrors([]);

    const parsed = registerFormSchema.safeParse({
      name,
      email,
      password,
      acceptedTerms
    });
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
      const res = await apiClient.register({
        name: parsed.data.name,
        email: parsed.data.email,
        password: parsed.data.password
      });
      setPassword("");
      const extra: Record<string, string> = { pending: "1", email: parsed.data.email };
      if (res.delivery_warning) {
        extra.warn = "1";
      }
      const qs = buildAuthResumeParams(extra);
      navigate(`/verify-email?${qs}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 429) {
          setServerError({
            message: `Too many registration attempts. Wait ${err.retryAfterSec ?? 60} seconds before retrying.`,
            requestId: err.requestId
          });
        } else {
          setServerError({
            message:
              err.code === "EMAIL_EXISTS"
                ? "If this email is eligible, a 6-digit verification code has been sent. Try signing in or resetting your password."
                : err.message,
            requestId: err.requestId
          });
        }
      } else {
        setServerError({ message: "Unable to create your account right now. Check your connection and try again." });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Create your developer account"
      subtitle={
        planHint
          ? `Create your account to configure your ${planHint.charAt(0).toUpperCase() + planHint.slice(1)} closed testing campaign.`
          : "Verify with a 6-digit email code and launch real Google Play closed testing."
      }
      badge="Developer Console"
      icon={<UserPlus size={22} />}
      steps={[
        { label: "Account", status: "current" },
        { label: "6-digit code", status: "pending" },
        { label: "Workspace", status: "pending" }
      ]}
      footer={
        <p className="gt-small gt-muted">
          Already have an account? <Link to={loginResumeHref}>Sign in</Link>
        </p>
      }
    >
      <div className="gt-stack-md">
        {isAdminHost ? (
          <AlertBanner
            tone="warning"
            title="Customer sign-up belongs on Dashboard"
            message="You are viewing the Admin Operations host. Customer accounts should sign up on the customer dashboard host."
            action={
              <a href={resolveSubdomainAwareHref("/register")} className="gt-cta-link gt-cta-secondary">
                Open Customer Sign-up
              </a>
            }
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
          <span>or create with email &amp; 6-digit OTP</span>
        </div>

        <InlineErrorSummary errors={formErrors} />
        {serverError ? (
          <AlertBanner tone="error" message={serverError.message} requestId={serverError.requestId} />
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="gt-stack-md">
          <FormField id="register-name" label="Display name" required error={fieldErrors.name}>
            <input
              id="register-name"
              type="text"
              className={`gt-input ${fieldErrors.name ? "gt-input-error" : ""}`}
              autoComplete="name"
              placeholder="Indie Studio or Your Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </FormField>

          <FormField
            id="register-email"
            label="Email address"
            hint="We'll send a 6-digit verification code to this inbox."
            required
            error={fieldErrors.email}
          >
            <input
              id="register-email"
              type="email"
              className={`gt-input ${fieldErrors.email ? "gt-input-error" : ""}`}
              autoComplete="email"
              placeholder="developer@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </FormField>

          <FormField
            id="register-password"
            label="Password"
            hint="At least 8 characters. Compatible with password managers."
            required
            error={fieldErrors.password}
          >
            <PasswordField
              id="register-password"
              className={fieldErrors.password ? "gt-input-error" : undefined}
              autoComplete="new-password"
              placeholder="Create a strong password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <PasswordStrengthMeter password={password} />
          </FormField>

          <div>
            <label htmlFor="register-terms" className="gt-checkbox-row">
              <input
                id="register-terms"
                type="checkbox"
                className="gt-checkbox-input"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
              />
              <span className="gt-small">
                I have reviewed the{" "}
                <Link to="/legal/terms">Terms of Service</Link>,{" "}
                <Link to="/legal/privacy">Privacy Policy</Link>, and{" "}
                <Link to="/legal/refunds">Retest &amp; Refund Policy</Link>, and understand that Google makes all Play Store approval decisions.
              </span>
            </label>
            {fieldErrors.acceptedTerms ? (
              <p role="alert" className="gt-small gt-text-danger">
                {fieldErrors.acceptedTerms}
              </p>
            ) : null}
          </div>

          <Button type="submit" variant="primary" fullWidth loading={submitting} disabled={submitting}>
            Create account
          </Button>
        </form>
      </div>
    </AuthShell>
  );
};
