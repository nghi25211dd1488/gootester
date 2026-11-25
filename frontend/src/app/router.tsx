import React, { Suspense, lazy } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";

// Public routes (P01-P06) — eager for fast LCP
import {
  LandingPage,
  PricingPage,
  HowItWorksPage,
  FaqPage,
  PublicSupportPage,
  LegalDocumentPage
} from "../routes/public";

// Blog routes (P07-P08) — code-split chunk
const BlogIndexPage = lazy(() =>
  import("../routes/public/BlogIndexPage").then((m) => ({ default: m.BlogIndexPage }))
);
const BlogPostPage = lazy(() =>
  import("../routes/public/BlogPostPage").then((m) => ({ default: m.BlogPostPage }))
);

// Auth routes (U01-U04)
import {
  LoginPage,
  RegisterPage,
  VerifyEmailPage,
  ForgotPasswordPage,
  ResetPasswordPage
} from "../routes/auth";

// System routes (X01)
import {
  AccessDeniedPage,
  NotFoundPage,
  GenericErrorPage
} from "../routes/system";

// Customer Console routes (C01-C17) — code-split chunk
const CustomerMyAppsPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerMyAppsPage }))
);
const CustomerAddAppPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerAddAppPage }))
);
const CustomerPlanSelectPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerPlanSelectPage }))
);
const CustomerCheckoutPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerCheckoutPage }))
);
const CustomerPaymentReturnPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerPaymentReturnPage }))
);
const CustomerSetupPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerSetupPage }))
);
const CustomerCampaignDetailPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerCampaignDetailPage }))
);
const CustomerTestersPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerTestersPage }))
);
const CustomerActivityPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerActivityPage }))
);
const CustomerFeedbackPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerFeedbackPage }))
);
const CustomerReportPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerReportPage }))
);
const CustomerProductionPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerProductionPage }))
);
const CustomerBillingPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerBillingPage }))
);
const CustomerSupportPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerSupportPage }))
);
const CustomerRetestPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerRetestPage }))
);
const CustomerSettingsPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerSettingsPage }))
);
const CustomerIntegrationsPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerIntegrationsPage }))
);

// Admin Portal routes (A01-A18) — code-split chunk
const AdminDashboardPage = lazy(() =>
  import("../routes/admin").then((m) => ({ default: m.AdminDashboardPage }))
);
const AdminOrdersPage = lazy(() =>
  import("../routes/admin").then((m) => ({ default: m.AdminOrdersPage }))
);
const AdminPipelinePage = lazy(() =>
  import("../routes/admin").then((m) => ({ default: m.AdminPipelinePage }))
);
const AdminCampaignDetailPage = lazy(() =>
  import("../routes/admin").then((m) => ({ default: m.AdminCampaignDetailPage }))
);
const AdminSetupReviewPage = lazy(() =>
  import("../routes/admin").then((m) => ({ default: m.AdminSetupReviewPage }))
);
const AdminTestersPage = lazy(() =>
  import("../routes/admin").then((m) => ({ default: m.AdminTestersPage }))
);
const AdminCampaignActivityPage = lazy(() =>
  import("../routes/admin").then((m) => ({ default: m.AdminCampaignActivityPage }))
);
const AdminDevicesPage = lazy(() =>
  import("../routes/admin").then((m) => ({ default: m.AdminDevicesPage }))
);
const AdminJobsPage = lazy(() =>
  import("../routes/admin").then((m) => ({ default: m.AdminJobsPage }))
);
const AdminAlertsPage = lazy(() =>
  import("../routes/admin").then((m) => ({ default: m.AdminAlertsPage }))
);
const AdminRetestsRefundsPage = lazy(() =>
  import("../routes/admin").then((m) => ({ default: m.AdminRetestsRefundsPage }))
);
const AdminSupportPage = lazy(() =>
  import("../routes/admin").then((m) => ({ default: m.AdminSupportPage }))
);
const AdminPaymentsPage = lazy(() =>
  import("../routes/admin").then((m) => ({ default: m.AdminPaymentsPage }))
);
const AdminCostsPage = lazy(() =>
  import("../routes/admin").then((m) => ({ default: m.AdminCostsPage }))
);
const AdminAnalyticsPage = lazy(() =>
  import("../routes/admin").then((m) => ({ default: m.AdminAnalyticsPage }))
);
const AdminUsersPage = lazy(() =>
  import("../routes/admin").then((m) => ({ default: m.AdminUsersPage }))
);
const AdminAuditPage = lazy(() =>
  import("../routes/admin").then((m) => ({ default: m.AdminAuditPage }))
);
const AdminSettingsPage = lazy(() =>
  import("../routes/admin").then((m) => ({ default: m.AdminSettingsPage }))
);

function RouteLoadingFallback() {
  return (
    <div className="gt-container-workspace" role="status" aria-live="polite">
      <p className="gt-muted">Loading workspace...</p>
    </div>
  );
}

function RequireCustomer({ children }: { children: React.ReactNode }) {
  const { isLoading, isAuthenticated, isVerified } = useAuth();
  const location = useLocation();
  if (isLoading) return <RouteLoadingFallback />;
  if (!isAuthenticated) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }
  if (!isVerified) {
    return <Navigate to="/verify-email?reason=EMAIL_VERIFICATION_REQUIRED" replace />;
  }
  return <>{children}</>;
}

function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { isLoading, isAuthenticated, isVerified, isAdmin } = useAuth();
  const location = useLocation();
  if (isLoading) return <RouteLoadingFallback />;
  if (!isAuthenticated) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }
  if (!isVerified || !isAdmin) {
    return <AccessDeniedPage />;
  }
  return <>{children}</>;
}

function CustomerAppEntryOrReturn() {
  const location = useLocation();
  const qs = new URLSearchParams(location.search);
  if (qs.get("checkout") === "return" || qs.has("order_id") || qs.has("payment_id")) {
    return <CustomerPaymentReturnPage />;
  }
  return <CustomerMyAppsPage />;
}

function PreserveQueryRedirect({ to }: { to: string }) {
  const location = useLocation();
  return <Navigate to={`${to}${location.search}${location.hash}`} replace />;
}

export function AppRouter() {
  return (
    <Suspense fallback={<RouteLoadingFallback />}>
      <Routes>
        {/* PUBLIC ROUTES (P01-P08) */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/pricing" element={<PricingPage />} />
        <Route path="/how-it-works" element={<HowItWorksPage />} />
        <Route path="/faq" element={<FaqPage />} />
        <Route path="/blog" element={<BlogIndexPage />} />
        <Route path="/blog/:slug" element={<BlogPostPage />} />
        <Route path="/support" element={<PublicSupportPage />} />
        <Route path="/legal/:document" element={<LegalDocumentPage />} />

        {/* AUTH ROUTES (U01-U04) */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/login.html" element={<PreserveQueryRedirect to="/login" />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/register.html" element={<PreserveQueryRedirect to="/register" />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />

        {/* LEGACY CUSTOMER ALIASES (B11 — preserve query params e.g. ?checkout=return&order_id=...) */}
        <Route path="/dashboard" element={<PreserveQueryRedirect to="/app" />} />
        <Route path="/console" element={<PreserveQueryRedirect to="/app" />} />
        <Route path="/app.html" element={<PreserveQueryRedirect to="/app" />} />
        <Route path="/admin.html" element={<PreserveQueryRedirect to="/admin" />} />

        {/* CUSTOMER CONSOLE ROUTES (C01-C17) */}
        <Route path="/app" element={<RequireCustomer><CustomerAppEntryOrReturn /></RequireCustomer>} />
        <Route path="/app/new" element={<RequireCustomer><CustomerAddAppPage /></RequireCustomer>} />
        <Route path="/app/campaigns/:id/plan" element={<RequireCustomer><CustomerPlanSelectPage /></RequireCustomer>} />
        <Route path="/app/campaigns/:id/checkout" element={<RequireCustomer><CustomerCheckoutPage /></RequireCustomer>} />
        <Route path="/app/checkout/return" element={<RequireCustomer><CustomerPaymentReturnPage /></RequireCustomer>} />
        <Route path="/app/campaigns/:id/setup" element={<RequireCustomer><CustomerSetupPage /></RequireCustomer>} />
        <Route path="/app/campaigns/:id" element={<RequireCustomer><CustomerCampaignDetailPage /></RequireCustomer>} />
        <Route path="/app/campaigns/:id/testers" element={<RequireCustomer><CustomerTestersPage /></RequireCustomer>} />
        <Route path="/app/campaigns/:id/activity" element={<RequireCustomer><CustomerActivityPage /></RequireCustomer>} />
        <Route path="/app/campaigns/:id/feedback" element={<RequireCustomer><CustomerFeedbackPage /></RequireCustomer>} />
        <Route path="/app/campaigns/:id/report" element={<RequireCustomer><CustomerReportPage /></RequireCustomer>} />
        <Route path="/app/campaigns/:id/production" element={<RequireCustomer><CustomerProductionPage /></RequireCustomer>} />
        <Route path="/app/billing" element={<RequireCustomer><CustomerBillingPage /></RequireCustomer>} />
        <Route path="/app/support" element={<RequireCustomer><CustomerSupportPage /></RequireCustomer>} />
        <Route path="/app/campaigns/:id/retest" element={<RequireCustomer><CustomerRetestPage /></RequireCustomer>} />
        <Route path="/app/settings" element={<RequireCustomer><CustomerSettingsPage /></RequireCustomer>} />
        <Route path="/app/integrations" element={<RequireCustomer><CustomerIntegrationsPage /></RequireCustomer>} />

        {/* ADMIN OPERATIONS PORTAL ROUTES (A01-A18) */}
        <Route path="/admin" element={<RequireAdmin><AdminDashboardPage /></RequireAdmin>} />
        <Route path="/admin/orders" element={<RequireAdmin><AdminOrdersPage /></RequireAdmin>} />
        <Route path="/admin/campaigns" element={<RequireAdmin><AdminPipelinePage /></RequireAdmin>} />
        <Route path="/admin/campaigns/:id" element={<RequireAdmin><AdminCampaignDetailPage /></RequireAdmin>} />
        <Route path="/admin/campaigns/:id/setup" element={<RequireAdmin><AdminSetupReviewPage /></RequireAdmin>} />
        <Route path="/admin/testers" element={<RequireAdmin><AdminTestersPage /></RequireAdmin>} />
        <Route path="/admin/campaigns/:id/activity" element={<RequireAdmin><AdminCampaignActivityPage /></RequireAdmin>} />
        <Route path="/admin/devices" element={<RequireAdmin><AdminDevicesPage /></RequireAdmin>} />
        <Route path="/admin/jobs" element={<RequireAdmin><AdminJobsPage /></RequireAdmin>} />
        <Route path="/admin/alerts" element={<RequireAdmin><AdminAlertsPage /></RequireAdmin>} />
        <Route path="/admin/retests-refunds" element={<RequireAdmin><AdminRetestsRefundsPage /></RequireAdmin>} />
        <Route path="/admin/support" element={<RequireAdmin><AdminSupportPage /></RequireAdmin>} />
        <Route path="/admin/payments" element={<RequireAdmin><AdminPaymentsPage /></RequireAdmin>} />
        <Route path="/admin/costs" element={<RequireAdmin><AdminCostsPage /></RequireAdmin>} />
        <Route path="/admin/analytics" element={<RequireAdmin><AdminAnalyticsPage /></RequireAdmin>} />
        <Route path="/admin/users" element={<RequireAdmin><AdminUsersPage /></RequireAdmin>} />
        <Route path="/admin/audit" element={<RequireAdmin><AdminAuditPage /></RequireAdmin>} />
        <Route path="/admin/settings" element={<RequireAdmin><AdminSettingsPage /></RequireAdmin>} />

        {/* SYSTEM / ERROR ROUTES (X01) */}
        <Route path="/403" element={<AccessDeniedPage />} />
        <Route path="/404" element={<NotFoundPage />} />
        <Route path="/error" element={<GenericErrorPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
