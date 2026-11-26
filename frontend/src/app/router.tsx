import React, { Suspense, lazy } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { WorkspaceRouteGate } from "../workspace/WorkspaceRouteGate";

// Public routes (P01-P06) — eager for fast LCP
import {
  LandingPage,
  PricingPage,
  HowItWorksPage,
  FaqPage,
  PublicSupportPage,
  LegalDocumentPage
} from "../routes/public";

// Blog & SEO Hub routes (P07-P16) — code-split chunks
const BlogIndexPage = lazy(() =>
  import("../routes/public/BlogIndexPage").then((m) => ({ default: m.BlogIndexPage }))
);
const BlogPostPage = lazy(() =>
  import("../routes/public/BlogPostPage").then((m) => ({ default: m.BlogPostPage }))
);
const ToolsIndexPage = lazy(() =>
  import("../routes/public/ToolsPages").then((m) => ({ default: m.ToolsIndexPage }))
);
const ToolDetailPage = lazy(() =>
  import("../routes/public/ToolsPages").then((m) => ({ default: m.ToolDetailPage }))
);
const CompareIndexPage = lazy(() =>
  import("../routes/public/CompareAndSolutionPages").then((m) => ({ default: m.CompareIndexPage }))
);
const CompareDetailPage = lazy(() =>
  import("../routes/public/CompareAndSolutionPages").then((m) => ({ default: m.CompareDetailPage }))
);
const BofuSolutionPage = lazy(() =>
  import("../routes/public/CompareAndSolutionPages").then((m) => ({ default: m.BofuSolutionPage }))
);
const SampleReportsPage = lazy(() =>
  import("../routes/public/SampleReportsAndGlossaryPages").then((m) => ({ default: m.SampleReportsPage }))
);
const GlossaryPage = lazy(() =>
  import("../routes/public/SampleReportsAndGlossaryPages").then((m) => ({ default: m.GlossaryPage }))
);
const LocalizedLandingPage = lazy(() =>
  import("../routes/public/LocalizedLandingPage").then((m) => ({ default: m.LocalizedLandingPage }))
);
const BlogTopicHubPage = lazy(() =>
  import("../routes/public/Wave3SeoPages").then((m) => ({ default: m.BlogTopicHubPage }))
);
const FrameworksIndexPage = lazy(() =>
  import("../routes/public/Wave3SeoPages").then((m) => ({ default: m.FrameworksIndexPage }))
);
const FrameworkDetailPage = lazy(() =>
  import("../routes/public/Wave3SeoPages").then((m) => ({ default: m.FrameworkDetailPage }))
);
const ErrorsIndexPage = lazy(() =>
  import("../routes/public/Wave3SeoPages").then((m) => ({ default: m.ErrorsIndexPage }))
);
const ErrorDetailPage = lazy(() =>
  import("../routes/public/Wave3SeoPages").then((m) => ({ default: m.ErrorDetailPage }))
);
const MethodologyPage = lazy(() =>
  import("../routes/public/Wave3SeoPages").then((m) => ({ default: m.MethodologyPage }))
);
const IntegrationsHubPage = lazy(() =>
  import("../routes/public/Wave3SeoPages").then((m) => ({ default: m.IntegrationsHubPage }))
);
const Benchmarks2026Page = lazy(() =>
  import("../routes/public/Wave6Pages").then((m) => ({ default: m.Benchmarks2026Page }))
);
const LocalizedPillarGuidePage = lazy(() =>
  import("../routes/public/Wave6Pages").then((m) => ({ default: m.LocalizedPillarGuidePage }))
);
const DeclarationsIndexPage = lazy(() =>
  import("../routes/public/Wave6Pages").then((m) => ({ default: m.DeclarationsIndexPage }))
);
const DeclarationDetailPage = lazy(() =>
  import("../routes/public/Wave6Pages").then((m) => ({ default: m.DeclarationDetailPage }))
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

// Customer Console routes (V12.2 S01-S18 + V12-E/F Integrations + legacy deep-link aliases)
const CustomerOverviewPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerOverviewPage }))
);
const CustomerMyAppsPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerMyAppsPage }))
);
const CustomerPlansPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerPlansPage }))
);
const CustomerPurchaseCheckoutPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerPurchaseCheckoutPage }))
);
const CustomerOwnedPlansPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerOwnedPlansPage }))
);
const CustomerConnectAppPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerConnectAppPage }))
);
const CustomerOrderDetailPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerOrderDetailPage }))
);
const CustomerCampaignResultsPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerCampaignResultsPage }))
);
const CustomerCampaignSettingsPage = lazy(() =>
  import("../routes/customer").then((m) => ({ default: m.CustomerCampaignSettingsPage }))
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
    const next = `${location.pathname}${location.search}`;
    const qs = new URLSearchParams({ reason: "EMAIL_VERIFICATION_REQUIRED" });
    if (next && next !== "/app") qs.set("next", next);
    const tierHint = new URLSearchParams(location.search).get("tier") || new URLSearchParams(location.search).get("plan");
    if (tierHint && ["basic", "standard", "premium"].includes(tierHint.trim().toLowerCase())) {
      qs.set("plan", tierHint.trim().toLowerCase());
    }
    return <Navigate to={`/verify-email?${qs.toString()}`} replace />;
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
  return <CustomerOverviewPage />;
}

function CustomerNewEntry() {
  const location = useLocation();
  const qs = new URLSearchParams(location.search);
  // Explicit legacy draft override stays reachable when requested; default routes to purchase-first catalog (I01).
  if (qs.get("draft") === "1") {
    return <CustomerAddAppPage />;
  }
  const tier = qs.get("tier") || qs.get("plan") || "";
  const nextParams = new URLSearchParams();
  if (tier) nextParams.set("tier", tier);
  const suffix = nextParams.toString() ? `?${nextParams.toString()}` : "";
  return <Navigate to={`/app/plans${suffix}`} replace />;
}

function PreserveQueryRedirect({ to }: { to: string }) {
  const location = useLocation();
  return <Navigate to={`${to}${location.search}${location.hash}`} replace />;
}

export function AppRouter() {
  return (
    <Suspense fallback={<RouteLoadingFallback />}>
      <Routes>
        {/* PUBLIC ROUTES (P01-P16) */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/pricing" element={<PricingPage />} />
        <Route path="/how-it-works" element={<HowItWorksPage />} />
        <Route path="/faq" element={<FaqPage />} />
        <Route path="/blog" element={<BlogIndexPage />} />
        <Route path="/blog/topic/:category" element={<BlogTopicHubPage />} />
        <Route path="/blog/:slug" element={<BlogPostPage />} />
        <Route path="/tools" element={<ToolsIndexPage />} />
        <Route path="/tools/:slug" element={<ToolDetailPage />} />
        <Route path="/frameworks" element={<FrameworksIndexPage />} />
        <Route path="/frameworks/:slug" element={<FrameworkDetailPage />} />
        <Route path="/errors" element={<ErrorsIndexPage />} />
        <Route path="/errors/:slug" element={<ErrorDetailPage />} />
        <Route path="/declarations" element={<DeclarationsIndexPage />} />
        <Route path="/declarations/:slug" element={<DeclarationDetailPage />} />
        <Route path="/methodology" element={<MethodologyPage />} />
        <Route path="/integrations" element={<IntegrationsHubPage />} />
        <Route path="/benchmarks/google-play-closed-testing-2026" element={<Benchmarks2026Page />} />
        <Route path="/compare" element={<CompareIndexPage />} />
        <Route path="/compare/:slug" element={<CompareDetailPage />} />
        <Route path="/sample-reports" element={<SampleReportsPage />} />
        <Route path="/glossary" element={<GlossaryPage />} />
        <Route path="/google-play-12-testers" element={<BofuSolutionPage />} />
        <Route path="/google-play-closed-testing-service" element={<BofuSolutionPage />} />
        <Route path="/production-access-rejection-recovery" element={<BofuSolutionPage />} />
        <Route path="/physical-device-android-qa" element={<BofuSolutionPage />} />
        <Route path="/vibe-coding-android-publishing" element={<BofuSolutionPage />} />
        <Route path="/google-play-closed-testing-cost" element={<BofuSolutionPage />} />
        <Route path="/for-agencies-and-freelancers" element={<BofuSolutionPage />} />
        <Route path="/for-indie-game-studios" element={<BofuSolutionPage />} />
        <Route path="/for-ai-agent-and-mcp-workflows" element={<BofuSolutionPage />} />
        <Route path="/vi" element={<LocalizedLandingPage />} />
        <Route path="/pt" element={<LocalizedLandingPage />} />
        <Route path="/es" element={<LocalizedLandingPage />} />
        <Route path="/id" element={<LocalizedLandingPage />} />
        <Route path="/tr" element={<LocalizedLandingPage />} />
        <Route path="/ko" element={<LocalizedLandingPage />} />
        <Route path="/ja" element={<LocalizedLandingPage />} />
        <Route path="/de" element={<LocalizedLandingPage />} />
        <Route path="/fr" element={<LocalizedLandingPage />} />
        <Route path="/hi" element={<LocalizedLandingPage />} />
        <Route path="/pl" element={<LocalizedLandingPage />} />
        <Route path="/it" element={<LocalizedLandingPage />} />
        <Route path="/nl" element={<LocalizedLandingPage />} />
        <Route path="/th" element={<LocalizedLandingPage />} />
        <Route path="/zh" element={<LocalizedLandingPage />} />
        <Route path="/:lang/guides/:topicSlug" element={<LocalizedPillarGuidePage />} />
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

        {/* LEGACY CUSTOMER ALIASES (preserve query params e.g. ?checkout=return&order_id=...) */}
        <Route path="/dashboard" element={<PreserveQueryRedirect to="/app" />} />
        <Route path="/console" element={<PreserveQueryRedirect to="/app" />} />
        <Route path="/app.html" element={<PreserveQueryRedirect to="/app" />} />
        <Route path="/admin.html" element={<PreserveQueryRedirect to="/admin" />} />

        {/* V13 CONVERSATIONAL OPERATING WORKSPACE + FULL V12.2 CLASSIC PARITY (28+ routes) */}
        <Route path="/app" element={<RequireCustomer><WorkspaceRouteGate classic={<CustomerAppEntryOrReturn />} /></RequireCustomer>} />
        <Route path="/app/workspace/:conversationId" element={<RequireCustomer><WorkspaceRouteGate classic={<CustomerAppEntryOrReturn />} /></RequireCustomer>} />
        <Route path="/app/apps" element={<RequireCustomer><WorkspaceRouteGate classic={<CustomerMyAppsPage />} /></RequireCustomer>} />
        <Route path="/app/plans" element={<RequireCustomer><WorkspaceRouteGate classic={<CustomerPlansPage />} /></RequireCustomer>} />
        <Route path="/app/plans/owned" element={<RequireCustomer><WorkspaceRouteGate classic={<CustomerOwnedPlansPage />} /></RequireCustomer>} />
        <Route path="/app/purchases/checkout" element={<RequireCustomer><WorkspaceRouteGate classic={<CustomerPurchaseCheckoutPage />} /></RequireCustomer>} />
        <Route path="/app/checkout/return" element={<RequireCustomer><WorkspaceRouteGate classic={<CustomerPaymentReturnPage />} /></RequireCustomer>} />
        <Route path="/app/entitlements/:id/connect" element={<RequireCustomer><WorkspaceRouteGate classic={<CustomerConnectAppPage />} /></RequireCustomer>} />
        <Route path="/app/billing" element={<RequireCustomer><WorkspaceRouteGate classic={<CustomerBillingPage />} /></RequireCustomer>} />
        <Route path="/app/billing/orders/:id" element={<RequireCustomer><WorkspaceRouteGate classic={<CustomerOrderDetailPage />} /></RequireCustomer>} />
        <Route path="/app/support" element={<RequireCustomer><WorkspaceRouteGate classic={<CustomerSupportPage />} /></RequireCustomer>} />
        <Route path="/app/settings" element={<RequireCustomer><WorkspaceRouteGate classic={<CustomerSettingsPage />} /></RequireCustomer>} />
        <Route path="/app/integrations" element={<RequireCustomer><WorkspaceRouteGate classic={<CustomerIntegrationsPage />} /></RequireCustomer>} />

        {/* 3-TAB CAMPAIGN WORKSPACE + SETUP + LEGACY DEEP-LINK COMPATIBILITY (UX-022, REG-005) */}
        <Route path="/app/campaigns/:id" element={<RequireCustomer><WorkspaceRouteGate classic={<CustomerCampaignDetailPage />} /></RequireCustomer>} />
        <Route path="/app/campaigns/:id/results" element={<RequireCustomer><WorkspaceRouteGate classic={<CustomerCampaignResultsPage initialSection="summary" />} /></RequireCustomer>} />
        <Route path="/app/campaigns/:id/settings" element={<RequireCustomer><WorkspaceRouteGate classic={<CustomerCampaignSettingsPage />} /></RequireCustomer>} />
        <Route path="/app/campaigns/:id/setup" element={<RequireCustomer><WorkspaceRouteGate classic={<CustomerSetupPage />} /></RequireCustomer>} />
        <Route path="/app/campaigns/:id/testers" element={<RequireCustomer><WorkspaceRouteGate classic={<CustomerCampaignResultsPage initialSection="testers" />} /></RequireCustomer>} />
        <Route path="/app/campaigns/:id/activity" element={<RequireCustomer><WorkspaceRouteGate classic={<CustomerCampaignResultsPage initialSection="activity" />} /></RequireCustomer>} />
        <Route path="/app/campaigns/:id/feedback" element={<RequireCustomer><WorkspaceRouteGate classic={<CustomerCampaignResultsPage initialSection="feedback" />} /></RequireCustomer>} />
        <Route path="/app/campaigns/:id/report" element={<RequireCustomer><WorkspaceRouteGate classic={<CustomerCampaignResultsPage initialSection="report" />} /></RequireCustomer>} />
        <Route path="/app/campaigns/:id/production" element={<RequireCustomer><WorkspaceRouteGate classic={<CustomerProductionPage />} /></RequireCustomer>} />
        <Route path="/app/campaigns/:id/retest" element={<RequireCustomer><WorkspaceRouteGate classic={<CustomerRetestPage />} /></RequireCustomer>} />

        {/* LEGACY CAMPAIGN-FIRST ROUTES (backwards-compatible for existing unpaid legacy drafts) */}
        <Route path="/app/new" element={<RequireCustomer><CustomerNewEntry /></RequireCustomer>} />
        <Route path="/app/campaigns/:id/plan" element={<RequireCustomer><CustomerPlanSelectPage /></RequireCustomer>} />
        <Route path="/app/campaigns/:id/checkout" element={<RequireCustomer><CustomerCheckoutPage /></RequireCustomer>} />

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
