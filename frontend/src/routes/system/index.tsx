import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { RefreshCw, ShieldAlert, WifiOff, Wrench } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  PublicLayout,
  SafeLink,
  StatusChip
} from "../../components";
import { useAuth } from "../../hooks/useAuth";
import "../../styles/site.css";

function sanitizeRequestId(raw: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 64);
  return cleaned || null;
}

export const AccessDeniedPage: React.FC = () => {
  const { user, isAuthenticated, isVerified, logout } = useAuth();
  const [searchParams] = useSearchParams();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const requestId = sanitizeRequestId(searchParams.get("request_id"));

  const handleSignOut = async () => {
    setSigningOut(true);
    setSignOutError(null);
    try {
      await logout();
    } catch {
      setSignOutError("Could not sign out right now. Check your connection and try again.");
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <PublicLayout>
      <section className="gt-container-public gt-system-wrap" aria-labelledby="error-403-heading">
        <Card>
          <div className="gt-stack-md">
            <div className="gt-row">
              <ShieldAlert size={24} className="gt-icon-danger" aria-hidden="true" />
              <StatusChip status="forbidden" label="HTTP 403 · Access Denied" tone="danger" />
            </div>
            <h1 id="error-403-heading" className="gt-page-title">
              You do not have permission to view this page
            </h1>
            <p className="gt-muted">
              This route is restricted by server-side role and tenant ownership checks. If you believe you should have access, sign in with an authorized account or contact support.
            </p>
            {isAuthenticated && user?.email ? (
              <p className="gt-small gt-muted">
                Signed in as <span className="gt-mono">{user.email}</span>.
              </p>
            ) : null}
            {requestId ? (
              <p className="gt-small gt-muted">
                Reference ID: <span className="gt-mono">{requestId}</span>
              </p>
            ) : null}
            {signOutError ? <AlertBanner tone="error" message={signOutError} /> : null}
            <div className="gt-row">
              {isAuthenticated ? (
                <>
                  {isVerified ? (
                    <SafeLink to="/app" className="gt-cta-link gt-cta-primary">
                      Go to My Apps
                    </SafeLink>
                  ) : null}
                  <SafeLink to="/login?switch=1" className="gt-cta-link gt-cta-secondary">
                    Switch account
                  </SafeLink>
                  <Button
                    variant="secondary"
                    loading={signingOut}
                    disabled={signingOut}
                    onClick={() => void handleSignOut()}
                  >
                    Sign out
                  </Button>
                </>
              ) : (
                <SafeLink to="/login" className="gt-cta-link gt-cta-primary">
                  Sign in
                </SafeLink>
              )}
              <SafeLink to="/" className="gt-cta-link gt-cta-secondary">
                Back to Home
              </SafeLink>
              <SafeLink to="/support" className="gt-cta-link gt-cta-secondary">
                Support
              </SafeLink>
            </div>
          </div>
        </Card>
      </section>
    </PublicLayout>
  );
};

export const NotFoundPage: React.FC = () => {
  const { isAuthenticated, isVerified } = useAuth();

  return (
    <PublicLayout>
      <section className="gt-container-public gt-system-wrap" aria-labelledby="error-404-heading">
        <Card>
          <div className="gt-stack-md">
            <StatusChip status="not_found" label="HTTP 404 · Not Found" tone="neutral" />
            <h1 id="error-404-heading" className="gt-page-title">
              Page not found
            </h1>
            <p className="gt-muted">
              The page you requested does not exist, may have moved, or belongs to a campaign outside your account.
            </p>
            <div className="gt-row">
              <Link to="/" className="gt-cta-link gt-cta-primary">
                Go to Home
              </Link>
              {isAuthenticated && isVerified ? (
                <Link to="/app" className="gt-cta-link gt-cta-secondary">
                  Open My Apps
                </Link>
              ) : (
                <Link to="/pricing" className="gt-cta-link gt-cta-secondary">
                  View Plans
                </Link>
              )}
              <Link to="/support" className="gt-cta-link gt-cta-secondary">
                Contact Support
              </Link>
            </div>
          </div>
        </Card>
      </section>
    </PublicLayout>
  );
};

export const GenericErrorPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const modeParam = (searchParams.get("mode") || "").trim().toLowerCase();
  const requestId = sanitizeRequestId(searchParams.get("request_id"));
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );

  useEffect(() => {
    const onOffline = () => setIsOffline(true);
    const onOnline = () => setIsOffline(false);
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, []);

  const effectiveMode =
    modeParam === "offline" || (modeParam === "" && isOffline)
      ? "offline"
      : modeParam === "maintenance"
        ? "maintenance"
        : modeParam === "gated"
          ? "gated"
          : "error";

  const copyByMode = {
    offline: {
      chip: "Offline · Network unavailable",
      tone: "warning" as const,
      heading: "You appear to be offline",
      body: "We could not reach GOOtester servers. Check your internet connection before retrying. If you just submitted a payment or campaign launch, check your status first instead of submitting twice.",
      icon: <WifiOff size={24} aria-hidden="true" />
    },
    maintenance: {
      chip: "HTTP 503 · Maintenance",
      tone: "info" as const,
      heading: "Scheduled maintenance in progress",
      body: "GOOtester is performing scheduled maintenance to protect campaign and billing data integrity. Your saved drafts and verified orders remain safe.",
      icon: <Wrench size={24} aria-hidden="true" />
    },
    gated: {
      chip: "Feature gated",
      tone: "info" as const,
      heading: "This feature is not enabled in the current environment",
      body: "This capability requires backend configuration or owner approval before activation. No placeholder actions are simulated.",
      icon: <Wrench size={24} aria-hidden="true" />
    },
    error: {
      chip: "HTTP 500 · Unexpected error",
      tone: "danger" as const,
      heading: "Something went wrong",
      body: "We couldn't complete this request safely. Check your campaign or billing status before retrying any mutating action.",
      icon: <ShieldAlert size={24} className="gt-icon-danger" aria-hidden="true" />
    }
  }[effectiveMode];

  return (
    <PublicLayout>
      <section className="gt-container-public gt-system-wrap" aria-labelledby="generic-error-heading">
        <Card>
          <div className="gt-stack-md">
            <div className="gt-row">
              {copyByMode.icon}
              <StatusChip status={effectiveMode} label={copyByMode.chip} tone={copyByMode.tone} />
            </div>
            <h1 id="generic-error-heading" className="gt-page-title">
              {copyByMode.heading}
            </h1>
            <p className="gt-muted">{copyByMode.body}</p>

            {requestId ? (
              <AlertBanner
                tone="info"
                message="Share this safe reference ID if you contact support so we can look up the server log."
                requestId={requestId}
              />
            ) : null}

            <div className="gt-row">
              <Button variant="primary" onClick={() => window.location.reload()}>
                <RefreshCw size={16} aria-hidden="true" />
                <span>Retry safe reload</span>
              </Button>
              <Link to="/" className="gt-cta-link gt-cta-secondary">
                Go to Home
              </Link>
              <Link to="/support" className="gt-cta-link gt-cta-secondary">
                Support
              </Link>
            </div>
          </div>
        </Card>
      </section>
    </PublicLayout>
  );
};
