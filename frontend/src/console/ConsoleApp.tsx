import React, { Suspense, lazy, useEffect, useMemo } from "react";
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation, useParams } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "./console.css";
import { ConsoleAuthProvider, useConsoleAuth } from "./lib/auth";
import { Skeleton, ToastProvider } from "./components/Primitives";
import { ConsoleShell } from "./components/ConsoleShell";
import { HomePage } from "./pages/HomePage";

// Strictly lazy-load all non-Home routes to keep the main console chunk ultra-light (<500ms first load)
const CheckoutPage = lazy(() => import("./pages/CheckoutPage").then((m) => ({ default: m.CheckoutPage })));
const PaymentReturnPage = lazy(() =>
  import("./pages/PaymentReturnPage").then((m) => ({ default: m.PaymentReturnPage }))
);
const SetupPage = lazy(() => import("./pages/SetupPage").then((m) => ({ default: m.SetupPage })));
const CampaignPage = lazy(() => import("./pages/CampaignPage").then((m) => ({ default: m.CampaignPage })));
const BillingPage = lazy(() => import("./pages/BillingPage").then((m) => ({ default: m.BillingPage })));
const SupportPage = lazy(() => import("./pages/SupportPage").then((m) => ({ default: m.SupportPage })));
const SettingsPage = lazy(() => import("./pages/SettingsPage").then((m) => ({ default: m.SettingsPage })));
const ToolsPage = lazy(() => import("./pages/ToolsPage").then((m) => ({ default: m.ToolsPage })));
const PublicProofPage = lazy(() => import("./pages/PublicProofPage").then((m) => ({ default: m.PublicProofPage })));

const PageLoadingFallback: React.FC = () => (
  <ConsoleShell title="Loading...">
    <div className="c-stack" role="status" aria-live="polite">
      <Skeleton variant="title" />
      <Skeleton variant="card" />
      <Skeleton variant="card" />
    </div>
  </ConsoleShell>
);

const PublicProofLoadingFallback: React.FC = () => (
  <div className="c-proof-page">
    <main className="c-proof-main">
      <div className="c-stack" role="status" aria-live="polite" aria-label="Loading verified proof report">
        <Skeleton variant="title" />
        <Skeleton variant="card" />
        <Skeleton variant="card" />
      </div>
    </main>
  </div>
);

const ExternalRedirect: React.FC<{ to: string }> = ({ to }) => {
  useEffect(() => {
    window.location.assign(to);
  }, [to]);
  return (
    <div className="c-canvas" role="status" aria-live="polite">
      <p className="c-muted">Redirecting...</p>
    </div>
  );
};

const RequireAuth: React.FC<{ children: React.ReactNode; embedded?: boolean }> = ({
  children,
  embedded = false
}) => {
  const { isLoading, isLoggingOut, isAuthenticated, isVerified } = useConsoleAuth();
  const location = useLocation();

  if (isLoggingOut) {
    return (
      <div className="c-canvas" role="status" aria-live="polite">
        <p className="c-muted">Signing out...</p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="c-canvas" role="status" aria-live="polite" aria-label="Loading Developer Console">
        <div className="c-stack">
          <Skeleton variant="title" />
          <Skeleton variant="card" />
          <Skeleton variant="card" />
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    const next = `${location.pathname}${location.search}`;
    const target = `/login?next=${encodeURIComponent(next)}`;
    return embedded ? <Navigate to={target} replace /> : <ExternalRedirect to={target} />;
  }

  if (!isVerified) {
    const next = `${location.pathname}${location.search}`;
    const qs = new URLSearchParams({ reason: "EMAIL_VERIFICATION_REQUIRED" });
    if (next && next !== "/app") qs.set("next", next);
    const target = `/verify-email?${qs.toString()}`;
    return embedded ? <Navigate to={target} replace /> : <ExternalRedirect to={target} />;
  }

  return <>{children}</>;
};

const HomeOrPaymentReturn: React.FC = () => {
  const location = useLocation();
  const qs = new URLSearchParams(location.search);
  if (
    qs.get("checkout") === "return" ||
    qs.has("order_id") ||
    qs.has("bundle_id") ||
    qs.has("payment_id") ||
    qs.has("session_id")
  ) {
    return (
      <Suspense fallback={<PageLoadingFallback />}>
        <PaymentReturnPage />
      </Suspense>
    );
  }
  return <HomePage />;
};

const PreserveQueryNavigate: React.FC<{ to: string; extraParams?: Record<string, string> }> = ({
  to,
  extraParams
}) => {
  const location = useLocation();
  const qs = new URLSearchParams(location.search);
  if (extraParams) {
    for (const [k, v] of Object.entries(extraParams)) {
      if (!qs.has(k)) qs.set(k, v);
    }
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return <Navigate to={`${to}${suffix}${location.hash}`} replace />;
};

const LegacyEntitlementRedirect: React.FC = () => {
  const { id = "" } = useParams<{ id: string }>();
  return <Navigate to={`/app/setup/${encodeURIComponent(id)}`} replace />;
};

const LegacyCampaignTabRedirect: React.FC<{ tab: "overview" | "setup" | "qa" | "production" }> = ({ tab }) => {
  const { id = "" } = useParams<{ id: string }>();
  return <Navigate to={`/app/campaigns/${encodeURIComponent(id)}?tab=${tab}`} replace />;
};

const RequireAuthLayout: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => (
  <RequireAuth embedded={embedded}>
    <Suspense fallback={<PageLoadingFallback />}>
      <Outlet />
    </Suspense>
  </RequireAuth>
);

export const ConsoleRoutes: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const r = (sub: string) => (embedded ? sub : `/app${sub ? `/${sub}` : ""}`);
  return (
    <Routes>
      {/* Public Read-Only Verified Proof Certificate Route (unauthenticated, lazy-loaded) */}
      {!embedded ? (
        <Route
          path="/proof/:token"
          element={
            <Suspense fallback={<PublicProofLoadingFallback />}>
              <PublicProofPage />
            </Suspense>
          }
        />
      ) : null}

      <Route element={<RequireAuthLayout embedded={embedded} />}>
        {/* Canonical Console Routes */}
        {embedded ? (
          <Route index element={<HomeOrPaymentReturn />} />
        ) : (
          <Route path="/app" element={<HomeOrPaymentReturn />} />
        )}
        <Route path={r("start")} element={<CheckoutPage />} />
        <Route path={r("checkout")} element={<CheckoutPage />} />
        <Route path={r("checkout/return")} element={<PaymentReturnPage />} />
        <Route path={r("setup/:id")} element={<SetupPage mode="plan" />} />
        <Route path={r("setup/campaign/:campaignId")} element={<SetupPage mode="campaign" />} />
        <Route path={r("campaigns/:id")} element={<CampaignPage />} />
        <Route path={r("billing")} element={<BillingPage />} />
        <Route path={r("billing/orders/:orderId")} element={<BillingPage />} />
        <Route path={r("tools")} element={<ToolsPage />} />
        <Route path={r("support")} element={<SupportPage />} />
        <Route path={r("settings")} element={<SettingsPage />} />

        {/* Legacy Entry & Dashboard Aliases */}
        {!embedded ? (
          <>
            <Route path="/dashboard" element={<PreserveQueryNavigate to="/app" />} />
            <Route path="/console" element={<PreserveQueryNavigate to="/app" />} />
            <Route path="/app.html" element={<PreserveQueryNavigate to="/app" />} />
          </>
        ) : null}
        <Route path={r("apps")} element={<PreserveQueryNavigate to="/app" />} />
        <Route path={r("workspace/:conversationId")} element={<PreserveQueryNavigate to="/app" />} />

        {/* Legacy Commerce & Plan Aliases */}
        <Route path={r("plans")} element={<PreserveQueryNavigate to="/app/start" />} />
        <Route path={r("new")} element={<PreserveQueryNavigate to="/app/start" />} />
        <Route path={r("purchases/checkout")} element={<PreserveQueryNavigate to="/app/start" />} />
        <Route path={r("plans/owned")} element={<Navigate to="/app/billing" replace />} />
        <Route path={r("entitlements/:id/connect")} element={<LegacyEntitlementRedirect />} />

        {/* Legacy Campaign Sub-Routes */}
        <Route path={r("campaigns/:id/setup")} element={<SetupPage mode="campaign" />} />
        <Route path={r("campaigns/:id/settings")} element={<LegacyCampaignTabRedirect tab="setup" />} />
        <Route path={r("campaigns/:id/results")} element={<LegacyCampaignTabRedirect tab="qa" />} />
        <Route path={r("campaigns/:id/testers")} element={<LegacyCampaignTabRedirect tab="qa" />} />
        <Route path={r("campaigns/:id/activity")} element={<LegacyCampaignTabRedirect tab="overview" />} />
        <Route path={r("campaigns/:id/feedback")} element={<LegacyCampaignTabRedirect tab="qa" />} />
        <Route path={r("campaigns/:id/report")} element={<LegacyCampaignTabRedirect tab="production" />} />
        <Route path={r("campaigns/:id/production")} element={<LegacyCampaignTabRedirect tab="production" />} />
        <Route path={r("campaigns/:id/retest")} element={<LegacyCampaignTabRedirect tab="production" />} />
        <Route path={r("campaigns/:id/plan")} element={<PreserveQueryNavigate to="/app/start" />} />
        <Route path={r("campaigns/:id/checkout")} element={<PreserveQueryNavigate to="/app/start" />} />

        {/* Legacy Account & Integrations Aliases */}
        <Route path={r("integrations")} element={<PreserveQueryNavigate to="/app/settings" extraParams={{ tab: "api" }} />} />
        <Route path={r("account")} element={<PreserveQueryNavigate to="/app/settings" extraParams={{ tab: "profile" }} />} />

        {/* Safe Catch-All inside Console */}
        <Route path="*" element={<Navigate to="/app" replace />} />
      </Route>
    </Routes>
  );
};

export const ConsoleEmbeddedApp: React.FC = () => (
  <ToastProvider>
    <ConsoleAuthProvider>
      <ConsoleRoutes embedded />
    </ConsoleAuthProvider>
  </ToastProvider>
);

export interface ConsoleAppProps {
  queryClient?: QueryClient;
  withRouter?: boolean;
}

export const ConsoleApp: React.FC<ConsoleAppProps> = ({ queryClient: externalClient, withRouter = true }) => {
  const client = useMemo(
    () =>
      externalClient ??
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: 1,
            refetchOnWindowFocus: false,
            staleTime: 25_000
          }
        }
      }),
    [externalClient]
  );

  const inner = (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <ConsoleAuthProvider>
          <ConsoleRoutes />
        </ConsoleAuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );

  return withRouter ? <BrowserRouter>{inner}</BrowserRouter> : inner;
};

export default ConsoleApp;
