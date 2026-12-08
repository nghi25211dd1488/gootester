import React, { Suspense, lazy } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";

// System routes (X01) — tiny, always available synchronously
import {
  AccessDeniedPage,
  NotFoundPage,
  GenericErrorPage
} from "../routes/system";

interface PreloadableRoute {
  Component: React.FC;
  preload: () => Promise<React.ComponentType>;
}

/**
 * Wraps a dynamically imported route component so that once `preload()` resolves
 * (before ReactDOM.createRoot().render in main.tsx), the component renders
 * synchronously with ZERO <Suspense> throw and ZERO "Loading..." blanking frame.
 */
function createPreloadableRoute(
  loader: () => Promise<React.ComponentType>
): PreloadableRoute {
  let ResolvedComponent: React.ComponentType | null = null;
  let inflight: Promise<React.ComponentType> | null = null;

  const preload = (): Promise<React.ComponentType> => {
    if (ResolvedComponent) return Promise.resolve(ResolvedComponent);
    if (!inflight) {
      inflight = loader().then((Comp) => {
        ResolvedComponent = Comp;
        return Comp;
      });
    }
    return inflight;
  };

  const LazyComponent = lazy(() => preload().then((Comp) => ({ default: Comp })));

  const Wrapper: React.FC = () => {
    if (ResolvedComponent) {
      const Comp = ResolvedComponent;
      return <Comp />;
    }
    return <LazyComponent />;
  };
  Wrapper.displayName = "PreloadableRoute";

  return { Component: Wrapper, preload };
}

// Core Public marketing & legal routes — code-split & preloaded synchronously before hydration
const LandingRoute = createPreloadableRoute(() =>
  import("../routes/public/LandingPage").then((m) => m.LandingPage)
);
const PricingRoute = createPreloadableRoute(() =>
  import("../routes/public/PricingPage").then((m) => m.PricingPage)
);
const HowItWorksRoute = createPreloadableRoute(() =>
  import("../routes/public/HowItWorksPage").then((m) => m.HowItWorksPage)
);
const FaqRoute = createPreloadableRoute(() =>
  import("../routes/public/FaqPage").then((m) => m.FaqPage)
);
const PublicSupportRoute = createPreloadableRoute(() =>
  import("../routes/public/PublicSupportPage").then((m) => m.PublicSupportPage)
);
const LegalDocumentRoute = createPreloadableRoute(() =>
  import("../routes/public/LegalDocumentPage").then((m) => m.LegalDocumentPage)
);

// Blog & SEO Hub routes — cleanly isolated per-hub chunks (zero cross-imported 1.2 MB blog / 500 KB i18n drag!)
const BlogIndexRoute = createPreloadableRoute(() =>
  import("../routes/public/BlogIndexPage").then((m) => m.BlogIndexPage)
);
const BlogPostRoute = createPreloadableRoute(() =>
  import("../routes/public/BlogPostPage").then((m) => m.BlogPostPage)
);
const BlogTopicHubRoute = createPreloadableRoute(() =>
  import("../routes/public/BlogTopicHubPage").then((m) => m.BlogTopicHubPage)
);
const ToolsIndexRoute = createPreloadableRoute(() =>
  import("../routes/public/ToolsIndexPage").then((m) => m.ToolsIndexPage)
);
const ToolDetailRoute = createPreloadableRoute(() =>
  import("../routes/public/ToolsPages").then((m) => m.ToolDetailPage)
);
const CompareIndexRoute = createPreloadableRoute(() =>
  import("../routes/public/ComparePages").then((m) => m.CompareIndexPage)
);
const CompareDetailRoute = createPreloadableRoute(() =>
  import("../routes/public/ComparePages").then((m) => m.CompareDetailPage)
);
const BofuSolutionRoute = createPreloadableRoute(() =>
  import("../routes/public/BofuSolutionPage").then((m) => m.BofuSolutionPage)
);
const SampleReportsRoute = createPreloadableRoute(() =>
  import("../routes/public/SampleReportsPage").then((m) => m.SampleReportsPage)
);
const GlossaryRoute = createPreloadableRoute(() =>
  import("../routes/public/GlossaryPage").then((m) => m.GlossaryPage)
);
const LocalizedLandingRoute = createPreloadableRoute(() =>
  import("../routes/public/LocalizedLandingPage").then((m) => m.LocalizedLandingPage)
);
const LocalizedPillarGuideRoute = createPreloadableRoute(() =>
  import("../routes/public/LocalizedPillarGuidePage").then((m) => m.LocalizedPillarGuidePage)
);
const FrameworksIndexRoute = createPreloadableRoute(() =>
  import("../routes/public/FrameworksIndexPage").then((m) => m.FrameworksIndexPage)
);
const FrameworkDetailRoute = createPreloadableRoute(() =>
  import("../routes/public/FrameworkDetailPage").then((m) => m.FrameworkDetailPage)
);
const ErrorsIndexRoute = createPreloadableRoute(() =>
  import("../routes/public/ErrorsIndexPage").then((m) => m.ErrorsIndexPage)
);
const ErrorDetailRoute = createPreloadableRoute(() =>
  import("../routes/public/ErrorDetailPage").then((m) => m.ErrorDetailPage)
);
const DeclarationsIndexRoute = createPreloadableRoute(() =>
  import("../routes/public/DeclarationsPages").then((m) => m.DeclarationsIndexPage)
);
const DeclarationDetailRoute = createPreloadableRoute(() =>
  import("../routes/public/DeclarationsPages").then((m) => m.DeclarationDetailPage)
);
const MethodologyRoute = createPreloadableRoute(() =>
  import("../routes/public/MethodologyPage").then((m) => m.MethodologyPage)
);
const IntegrationsHubRoute = createPreloadableRoute(() =>
  import("../routes/public/IntegrationsHubPage").then((m) => m.IntegrationsHubPage)
);
const Benchmarks2026Route = createPreloadableRoute(() =>
  import("../routes/public/Benchmarks2026Page").then((m) => m.Benchmarks2026Page)
);

// Auth routes (U01-U04) — lazy-loaded so public SEO routes never download vendor-zod!
const LoginRoute = createPreloadableRoute(() =>
  import("../routes/auth/LoginPage").then((m) => m.LoginPage)
);
const RegisterRoute = createPreloadableRoute(() =>
  import("../routes/auth/RegisterPage").then((m) => m.RegisterPage)
);
const VerifyEmailRoute = createPreloadableRoute(() =>
  import("../routes/auth/VerifyEmailPage").then((m) => m.VerifyEmailPage)
);
const ForgotPasswordRoute = createPreloadableRoute(() =>
  import("../routes/auth/RecoveryPages").then((m) => m.ForgotPasswordPage)
);
const ResetPasswordRoute = createPreloadableRoute(() =>
  import("../routes/auth/RecoveryPages").then((m) => m.ResetPasswordPage)
);

// Standalone Developer Console (served directly via dist/console.html on /app* in production;
// lazy-embedded here so SPA links and <AppRouter /> tests work seamlessly)
const StandaloneConsoleEmbeddedRoute = createPreloadableRoute(() =>
  import("../console/ConsoleApp").then((m) => m.ConsoleEmbeddedApp)
);
const PublicProofRoute = createPreloadableRoute(() =>
  import("../console/pages/PublicProofPage").then((m) => m.PublicProofPage)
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

const BOFU_ROOT_SLUGS = new Set([
  "google-play-12-testers",
  "google-play-closed-testing-service",
  "production-access-rejection-recovery",
  "physical-device-android-qa",
  "vibe-coding-android-publishing",
  "google-play-closed-testing-cost",
  "for-agencies-and-freelancers",
  "for-indie-game-studios",
  "for-ai-agent-and-mcp-workflows",
  "hire-12-google-play-testers",
  "no-code-android-closed-testing",
  "google-play-14-day-closed-testing-service",
  "android-16-api-36-compliance-testing",
  "android-closed-testing-qa-dashboard",
  "google-play-closed-testing-bundles"
]);

const I18N_LANG_SLUGS = new Set([
  "vi",
  "pt",
  "es",
  "id",
  "tr",
  "ko",
  "ja",
  "de",
  "fr",
  "hi",
  "pl",
  "it",
  "nl",
  "th",
  "zh"
]);

/**
 * Preloads the exact route component (and per-cluster blog / per-lang i18n slice)
 * matching `pathname` BEFORE React mounts, keeping Edge SSR HTML 100% intact
 * until synchronous rendering is ready.
 */
export async function preloadRouteForPathname(pathname: string): Promise<void> {
  const raw = (pathname || "/").split(/[?#]/)[0] || "/";
  const norm = raw === "/index.html" ? "/" : raw.replace(/\/+$/, "") || "/";

  if (norm === "/") {
    await LandingRoute.preload();
    return;
  }
  if (norm === "/pricing") {
    await PricingRoute.preload();
    return;
  }
  if (norm === "/how-it-works") {
    await HowItWorksRoute.preload();
    return;
  }
  if (norm === "/faq") {
    await FaqRoute.preload();
    return;
  }
  if (norm === "/support") {
    await PublicSupportRoute.preload();
    return;
  }
  if (norm.startsWith("/legal/")) {
    await LegalDocumentRoute.preload();
    return;
  }
  if (norm === "/blog") {
    await BlogIndexRoute.preload();
    return;
  }
  if (norm.startsWith("/blog/topic/")) {
    await BlogTopicHubRoute.preload();
    return;
  }
  if (norm.startsWith("/blog/")) {
    const slug = decodeURIComponent(norm.slice("/blog/".length));
    await Promise.all([
      BlogPostRoute.preload(),
      import("../lib/blogLoader").then((m) => m.preloadBlogArticleBySlug(slug))
    ]);
    return;
  }
  if (norm === "/tools") {
    await ToolsIndexRoute.preload();
    return;
  }
  if (norm.startsWith("/tools/")) {
    await ToolDetailRoute.preload();
    return;
  }
  if (norm === "/frameworks") {
    await FrameworksIndexRoute.preload();
    return;
  }
  if (norm.startsWith("/frameworks/")) {
    await FrameworkDetailRoute.preload();
    return;
  }
  if (norm === "/errors") {
    await ErrorsIndexRoute.preload();
    return;
  }
  if (norm.startsWith("/errors/")) {
    await ErrorDetailRoute.preload();
    return;
  }
  if (norm === "/declarations") {
    await DeclarationsIndexRoute.preload();
    return;
  }
  if (norm.startsWith("/declarations/")) {
    await DeclarationDetailRoute.preload();
    return;
  }
  if (norm === "/compare") {
    await CompareIndexRoute.preload();
    return;
  }
  if (norm.startsWith("/compare/")) {
    await CompareDetailRoute.preload();
    return;
  }
  if (norm === "/sample-reports") {
    await SampleReportsRoute.preload();
    return;
  }
  if (norm === "/glossary") {
    await GlossaryRoute.preload();
    return;
  }
  if (norm === "/methodology") {
    await MethodologyRoute.preload();
    return;
  }
  if (norm === "/integrations") {
    await IntegrationsHubRoute.preload();
    return;
  }
  if (norm === "/benchmarks/google-play-closed-testing-2026") {
    await Benchmarks2026Route.preload();
    return;
  }

  const segments = norm.slice(1).split("/");
  const firstSeg = (segments[0] || "").toLowerCase();

  if (segments.length === 1 && BOFU_ROOT_SLUGS.has(firstSeg)) {
    await BofuSolutionRoute.preload();
    return;
  }
  if (segments.length === 1 && I18N_LANG_SLUGS.has(firstSeg)) {
    await Promise.all([
      LocalizedLandingRoute.preload(),
      import("../lib/i18nLoader").then((m) => m.preloadI18nLang(firstSeg))
    ]);
    return;
  }
  if (segments.length === 3 && segments[1] === "guides" && I18N_LANG_SLUGS.has(firstSeg)) {
    await Promise.all([
      LocalizedPillarGuideRoute.preload(),
      import("../lib/i18nLoader").then((m) => m.preloadI18nLang(firstSeg))
    ]);
    return;
  }

  if (norm === "/login" || norm === "/login.html") {
    await LoginRoute.preload();
    return;
  }
  if (norm === "/register" || norm === "/register.html") {
    await RegisterRoute.preload();
    return;
  }
  if (norm === "/verify-email") {
    await VerifyEmailRoute.preload();
    return;
  }
  if (norm === "/forgot-password") {
    await ForgotPasswordRoute.preload();
    return;
  }
  if (norm === "/reset-password") {
    await ResetPasswordRoute.preload();
    return;
  }
  if (norm.startsWith("/proof/")) {
    await PublicProofRoute.preload();
    return;
  }
  if (
    norm === "/app" ||
    norm.startsWith("/app/") ||
    norm === "/dashboard" ||
    norm === "/console" ||
    norm === "/app.html"
  ) {
    await StandaloneConsoleEmbeddedRoute.preload();
    return;
  }
}

function RouteLoadingFallback() {
  return (
    <div className="gt-container-workspace" role="status" aria-live="polite">
      <p className="gt-muted">Loading...</p>
    </div>
  );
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

function PreserveQueryRedirect({ to }: { to: string }) {
  const location = useLocation();
  return <Navigate to={`${to}${location.search}${location.hash}`} replace />;
}

export function AppRouter() {
  return (
    <Suspense fallback={<RouteLoadingFallback />}>
      <Routes>
        {/* PUBLIC ROUTES (P01-P16) */}
        <Route path="/" element={<LandingRoute.Component />} />
        <Route path="/pricing" element={<PricingRoute.Component />} />
        <Route path="/how-it-works" element={<HowItWorksRoute.Component />} />
        <Route path="/faq" element={<FaqRoute.Component />} />
        <Route path="/blog" element={<BlogIndexRoute.Component />} />
        <Route path="/blog/topic/:category" element={<BlogTopicHubRoute.Component />} />
        <Route path="/blog/:slug" element={<BlogPostRoute.Component />} />
        <Route path="/tools" element={<ToolsIndexRoute.Component />} />
        <Route path="/tools/:slug" element={<ToolDetailRoute.Component />} />
        <Route path="/frameworks" element={<FrameworksIndexRoute.Component />} />
        <Route path="/frameworks/:slug" element={<FrameworkDetailRoute.Component />} />
        <Route path="/errors" element={<ErrorsIndexRoute.Component />} />
        <Route path="/errors/:slug" element={<ErrorDetailRoute.Component />} />
        <Route path="/declarations" element={<DeclarationsIndexRoute.Component />} />
        <Route path="/declarations/:slug" element={<DeclarationDetailRoute.Component />} />
        <Route path="/methodology" element={<MethodologyRoute.Component />} />
        <Route path="/integrations" element={<IntegrationsHubRoute.Component />} />
        <Route path="/benchmarks/google-play-closed-testing-2026" element={<Benchmarks2026Route.Component />} />
        <Route path="/compare" element={<CompareIndexRoute.Component />} />
        <Route path="/compare/:slug" element={<CompareDetailRoute.Component />} />
        <Route path="/sample-reports" element={<SampleReportsRoute.Component />} />
        <Route path="/glossary" element={<GlossaryRoute.Component />} />
        <Route path="/google-play-12-testers" element={<BofuSolutionRoute.Component />} />
        <Route path="/google-play-closed-testing-service" element={<BofuSolutionRoute.Component />} />
        <Route path="/production-access-rejection-recovery" element={<BofuSolutionRoute.Component />} />
        <Route path="/physical-device-android-qa" element={<BofuSolutionRoute.Component />} />
        <Route path="/vibe-coding-android-publishing" element={<BofuSolutionRoute.Component />} />
        <Route path="/google-play-closed-testing-cost" element={<BofuSolutionRoute.Component />} />
        <Route path="/for-agencies-and-freelancers" element={<BofuSolutionRoute.Component />} />
        <Route path="/for-indie-game-studios" element={<BofuSolutionRoute.Component />} />
        <Route path="/for-ai-agent-and-mcp-workflows" element={<BofuSolutionRoute.Component />} />
        <Route path="/hire-12-google-play-testers" element={<BofuSolutionRoute.Component />} />
        <Route path="/no-code-android-closed-testing" element={<BofuSolutionRoute.Component />} />
        <Route path="/google-play-14-day-closed-testing-service" element={<BofuSolutionRoute.Component />} />
        <Route path="/android-16-api-36-compliance-testing" element={<BofuSolutionRoute.Component />} />
        <Route path="/android-closed-testing-qa-dashboard" element={<BofuSolutionRoute.Component />} />
        <Route path="/google-play-closed-testing-bundles" element={<BofuSolutionRoute.Component />} />
        <Route path="/vi" element={<LocalizedLandingRoute.Component />} />
        <Route path="/pt" element={<LocalizedLandingRoute.Component />} />
        <Route path="/es" element={<LocalizedLandingRoute.Component />} />
        <Route path="/id" element={<LocalizedLandingRoute.Component />} />
        <Route path="/tr" element={<LocalizedLandingRoute.Component />} />
        <Route path="/ko" element={<LocalizedLandingRoute.Component />} />
        <Route path="/ja" element={<LocalizedLandingRoute.Component />} />
        <Route path="/de" element={<LocalizedLandingRoute.Component />} />
        <Route path="/fr" element={<LocalizedLandingRoute.Component />} />
        <Route path="/hi" element={<LocalizedLandingRoute.Component />} />
        <Route path="/pl" element={<LocalizedLandingRoute.Component />} />
        <Route path="/it" element={<LocalizedLandingRoute.Component />} />
        <Route path="/nl" element={<LocalizedLandingRoute.Component />} />
        <Route path="/th" element={<LocalizedLandingRoute.Component />} />
        <Route path="/zh" element={<LocalizedLandingRoute.Component />} />
        <Route path="/:lang/guides/:topicSlug" element={<LocalizedPillarGuideRoute.Component />} />
        <Route path="/support" element={<PublicSupportRoute.Component />} />
        <Route path="/legal/:document" element={<LegalDocumentRoute.Component />} />

        {/* AUTH ROUTES (U01-U04) */}
        <Route path="/login" element={<LoginRoute.Component />} />
        <Route path="/login.html" element={<PreserveQueryRedirect to="/login" />} />
        <Route path="/register" element={<RegisterRoute.Component />} />
        <Route path="/register.html" element={<PreserveQueryRedirect to="/register" />} />
        <Route path="/verify-email" element={<VerifyEmailRoute.Component />} />
        <Route path="/forgot-password" element={<ForgotPasswordRoute.Component />} />
        <Route path="/reset-password" element={<ResetPasswordRoute.Component />} />

        {/* LEGACY ENTRY ALIASES (preserve query params e.g. ?checkout=return&order_id=...) */}
        <Route path="/dashboard" element={<PreserveQueryRedirect to="/app" />} />
        <Route path="/console" element={<PreserveQueryRedirect to="/app" />} />
        <Route path="/app.html" element={<PreserveQueryRedirect to="/app" />} />
        <Route path="/admin.html" element={<PreserveQueryRedirect to="/admin" />} />

        {/* PUBLIC VERIFIED PROOF CERTIFICATE */}
        <Route path="/proof/:token" element={<PublicProofRoute.Component />} />

        {/* STANDALONE DEVELOPER CONSOLE */}
        <Route path="/app/*" element={<StandaloneConsoleEmbeddedRoute.Component />} />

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
