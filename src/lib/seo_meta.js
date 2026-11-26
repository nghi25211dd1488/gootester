/**
 * GOOtester V12 — Subdomain Routing, Canonical Origins, Edge SEO Metadata,
 * Pre-rendered Semantic SSR Shell, Structured Data (JSON-LD), GEO (/llms.txt & /llms-full.txt),
 * Dynamic Sitemap & AI-Crawler-Ready Robots.txt Generator.
 */

import { escapeHtml } from "./crypto_utils.js";
import {
  BLOG_ARTICLES,
  BLOG_CATEGORIES,
  getBlogArticleBySlug,
  getRelatedBlogArticles
} from "./blog_articles.js";
import {
  BOFU_SOLUTIONS_CATALOG,
  COMPARE_GUIDES_CATALOG,
  FREE_TOOLS_CATALOG,
  GLOSSARY_TERMS,
  I18N_LANDING_HUBS,
  SAMPLE_REPORTS_BLUEPRINTS,
  getBofuSolutionBySlug,
  getCompareGuideBySlug,
  getI18nHubByLang,
  getToolBySlug
} from "./seo_hubs_data.js";
import {
  FRAMEWORK_PLAYBOOKS,
  METHODOLOGY_PILLARS,
  PLAY_CONSOLE_ERRORS,
  getFrameworkPlaybookBySlug,
  getPlayConsoleErrorBySlug
} from "./seo_wave3_data.js";
import { BENCHMARK_2026_DATASET } from "./seo_wave6_hubs.js";
import {
  APP_CONTENT_DECLARATIONS,
  getDeclarationBySlug
} from "./seo_wave7_hubs.js";
import {
  I18N_GUIDE_TOPICS,
  I18N_PILLAR_GUIDES,
  getI18nGuidesByLang,
  getI18nGuidesByTopic,
  getI18nPillarGuide
} from "./seo_wave6_i18n.js";

const BLOG_CATEGORY_OG_PNG = Object.freeze({
  "policy-compliance": "/assets/og/og-blog-policy.png",
  "play-console-troubleshooting": "/assets/og/og-blog-troubleshooting.png",
  "rejection-recovery": "/assets/og/og-blog-rejection.png",
  "frameworks-vibe-coding": "/assets/og/og-blog-frameworks.png",
  "android-vitals-qa": "/assets/og/og-blog-vitals.png",
  "strategy-comparisons": "/assets/og/og-blog-strategy.png"
});

const BLOG_CATEGORY_HERO_PNG = Object.freeze({
  "policy-compliance": "/assets/landing/blog-cover-policy.png",
  "play-console-troubleshooting": "/assets/landing/blog-cover-troubleshooting.png",
  "rejection-recovery": "/assets/landing/blog-cover-rejection-recovery.png",
  "frameworks-vibe-coding": "/assets/landing/blog-cover-frameworks.png",
  "android-vitals-qa": "/assets/landing/blog-cover-vitals.png",
  "strategy-comparisons": "/assets/landing/blog-cover-strategy.png"
});

export const GITHUB_ACTION_REPO_URL = "https://github.com/nghi25211dd1488/gootester-ci-release-action";

function resolveArticlePngHeroSrc(article) {
  const s = String(article?.slug || "").toLowerCase();
  if (
    s.includes("api-35") ||
    s.includes("api-36") ||
    s.includes("android-15") ||
    s.includes("android-16") ||
    s.includes("16-kb") ||
    s.includes("16kb") ||
    s.includes("edge-to-edge") ||
    s.includes("photo-picker")
  ) {
    return "/assets/landing/blog-cover-api36-updates.png";
  }
  if (
    s.includes("github-actions") ||
    s.includes("fastlane") ||
    s.includes("ci-cd") ||
    s.includes("developer-api") ||
    s.includes("automated-release")
  ) {
    return "/assets/landing/hub-cicd-integrations-3d.png";
  }
  if (
    s.includes("staged-rollout") ||
    s.includes("in-app-updates") ||
    s.includes("in-app-feedback") ||
    s.includes("post-launch") ||
    s.includes("pre-registration")
  ) {
    return "/assets/landing/blog-cover-post-launch.png";
  }
  return BLOG_CATEGORY_HERO_PNG[article?.category] || "/assets/landing/blog-cover-policy.png";
}

export const SUPPORTED_HREFLANG_HUBS = Object.freeze([
  Object.freeze({ hreflang: "en", path: "/" }),
  Object.freeze({ hreflang: "vi", path: "/vi" }),
  Object.freeze({ hreflang: "pt", path: "/pt" }),
  Object.freeze({ hreflang: "es", path: "/es" }),
  Object.freeze({ hreflang: "id", path: "/id" }),
  Object.freeze({ hreflang: "tr", path: "/tr" }),
  Object.freeze({ hreflang: "ko", path: "/ko" }),
  Object.freeze({ hreflang: "ja", path: "/ja" }),
  Object.freeze({ hreflang: "de", path: "/de" }),
  Object.freeze({ hreflang: "fr", path: "/fr" }),
  Object.freeze({ hreflang: "hi", path: "/hi" }),
  Object.freeze({ hreflang: "pl", path: "/pl" }),
  Object.freeze({ hreflang: "it", path: "/it" }),
  Object.freeze({ hreflang: "nl", path: "/nl" }),
  Object.freeze({ hreflang: "th", path: "/th" }),
  Object.freeze({ hreflang: "zh", path: "/zh" }),
  Object.freeze({ hreflang: "x-default", path: "/" })
]);

export function getPillarTopicHreflangCluster(normPath) {
  const normalized = normPath === "/index.html" ? "/" : normPath;
  let topicMeta = Object.values(I18N_GUIDE_TOPICS).find((t) => t.englishPath === normalized) || null;
  if (!topicMeta) {
    const m = normalized.match(/^\/([a-z]{2})\/guides\/([a-z0-9-]+)$/);
    if (m) {
      const guide = getI18nPillarGuide(m[1], m[2]);
      if (guide) {
        topicMeta = I18N_GUIDE_TOPICS[guide.topicSlug] || null;
      }
    }
  }
  if (!topicMeta) return null;
  const localizedVariants = getI18nGuidesByTopic(topicMeta.topicSlug);
  return [
    { hreflang: "en", path: topicMeta.englishPath },
    ...localizedVariants.map((g) => ({ hreflang: g.langCode, path: g.canonicalPath })),
    { hreflang: "x-default", path: topicMeta.englishPath }
  ];
}

export const CANONICAL_PUBLIC_ORIGIN = "https://gootester.com";
export const CANONICAL_DASHBOARD_ORIGIN = "https://dashboard.gootester.com";
export const CANONICAL_ADMIN_ORIGIN = "https://admin.gootester.com";
export const DEFAULT_GSC_VERIFICATION_TOKEN = "ytrMS-apUyXuT6sQHMmQWT1U1WMI53W-5wmYw-_V1sI";
export const INDEXNOW_KEY = "7f4e9c2a1b8d463095e1c7a3d8b204f6";

export function resolveCanonicalOrigins(env = {}) {
  const publicOrigin = String(env?.PUBLIC_ORIGIN || CANONICAL_PUBLIC_ORIGIN)
    .trim()
    .replace(/\/+$/, "");
  const dashboardOrigin = String(env?.DASHBOARD_ORIGIN || CANONICAL_DASHBOARD_ORIGIN)
    .trim()
    .replace(/\/+$/, "");
  const adminOrigin = String(env?.ADMIN_ORIGIN || CANONICAL_ADMIN_ORIGIN)
    .trim()
    .replace(/\/+$/, "");
  return {
    publicOrigin: publicOrigin || CANONICAL_PUBLIC_ORIGIN,
    dashboardOrigin: dashboardOrigin || CANONICAL_DASHBOARD_ORIGIN,
    adminOrigin: adminOrigin || CANONICAL_ADMIN_ORIGIN
  };
}

export function classifyRequestHost(urlOrHost) {
  let host = "";
  if (typeof urlOrHost === "string") {
    host = urlOrHost.trim().toLowerCase().replace(/:\d+$/, "");
  } else if (urlOrHost && typeof urlOrHost.hostname === "string") {
    host = urlOrHost.hostname.trim().toLowerCase();
  }
  const isStagingPublic = host === "staging.gootester.com";
  const isStagingDash = host === "staging-dashboard.gootester.com";
  const isStagingAdmin = host === "staging-admin.gootester.com";
  return {
    host,
    isMainPublicHost: host === "gootester.com" || isStagingPublic,
    isStagingHost: isStagingPublic || isStagingDash || isStagingAdmin,
    isWwwHost: host === "www.gootester.com" || host === "www.totentung.tech",
    isDashboardHost: host === "dashboard.gootester.com" || isStagingDash,
    isAdminHost: host === "admin.gootester.com" || isStagingAdmin,
    isLegacyProductionHost: host === "totentung.tech" || host === "gootester.totentung.tech",
    isGootesterFamily:
      host === "gootester.com" ||
      host === "www.gootester.com" ||
      host === "dashboard.gootester.com" ||
      host === "admin.gootester.com" ||
      isStagingPublic ||
      isStagingDash ||
      isStagingAdmin
  };
}

export const PUBLIC_ROUTE_SEO = Object.freeze({
  "/": Object.freeze({
    title: "GOOtester — Google Play Closed Testing (12 Testers for 14 Days) for Indie Android Developers",
    description:
      "One-time per-app Google Play closed testing coordination ($6–$20/app) with 12 to 25 real consented human testers for 14+ consecutive days (formerly 20 testers), separate physical-device ADB QA, and Production Access evidence reports.",
    canonicalPath: "/",
    ogType: "website",
    changefreq: "weekly",
    priority: "1.0"
  }),
  "/pricing": Object.freeze({
    title: "Per-App Pricing ($6 Basic · $12 Standard · $20 Premium) & Live Tester Capacity — GOOtester",
    description:
      "Transparent one-time USD pricing per Android app ($6 Basic for 12 testers/14 days, $12 Standard for 15 testers/16 days, $20 Premium for 25 testers/24 days) for Google Play closed testing. Zero recurring subscriptions.",
    canonicalPath: "/pricing",
    ogType: "website",
    changefreq: "daily",
    priority: "0.9"
  }),
  "/how-it-works": Object.freeze({
    title: "How 14-Day Google Play Closed Testing Works (12 Testers & Production Access Guide) — GOOtester",
    description:
      "Step-by-step workflow for independent Android developers & vibe coders (Expo, Flutter, Capacitor, Google AI Studio): register package ID, configure Play Console Google Group, track 14 consecutive days of real opt-ins, and prepare Production Access.",
    canonicalPath: "/how-it-works",
    ogType: "article",
    changefreq: "weekly",
    priority: "0.9"
  }),
  "/faq": Object.freeze({
    title: "Frequently Asked Questions (Google Play 12 Testers 14 Days & Rejection Recovery) — GOOtester",
    description:
      "Honest answers on Google Play's 12-tester / 14-day closed testing requirement (formerly 20 testers), fixing 'Testers were not engaged' rejections, Play Console opt-in link 404 errors, human opt-ins vs automated QA, and retest eligibility.",
    canonicalPath: "/faq",
    ogType: "website",
    changefreq: "weekly",
    priority: "0.8"
  }),
  "/blog": Object.freeze({
    title: "Google Play Closed Testing & Android Release Engineering Blog (80 In-Depth Guides) — GOOtester",
    description:
      "80 comprehensive engineering guides on Google Play's 12-tester / 14-day closed testing rule, 2026–2027 Certified Android Developer Verification, App Content declarations, HTTP 404 opt-in errors, ADB QA, and Expo/Flutter/AI Studio builds.",
    canonicalPath: "/blog",
    ogType: "website",
    ogImagePath: "/assets/og/og-blog-policy.png",
    changefreq: "daily",
    priority: "0.95"
  }),
  "/tools": Object.freeze({
    title: "16 Free Google Play Closed Testing Developer Tools (Readiness Audit, 2027 Verification Checker & SDK Mapper) — GOOtester",
    description:
      "16 free browser-based utilities for Android developers: 100-point readiness scorer, 2027 developer verification checker, App Content declaration finder, 14-day timeline calculator, privacy policy generator, and 16 KB auditor.",
    canonicalPath: "/tools",
    ogType: "website",
    ogImagePath: "/assets/og/og-tools.png",
    changefreq: "weekly",
    priority: "0.9"
  }),
  "/compare": Object.freeze({
    title: "Google Play Closed Testing Models Compared (10 Matrices: Managed $6–$20 vs. Reddit, Fiverr, P2P & D-U-N-S) — GOOtester",
    description:
      "10 objective comparison matrices evaluating Google Play closed testing options: managed per-app cohorts ($6–$20 one-time) vs. r/AndroidClosedTesting swaps, Fiverr gigs, P2P apps, Closed vs Open vs Internal tracks, and D-U-N-S.",
    canonicalPath: "/compare",
    ogType: "website",
    ogImagePath: "/assets/og/og-compare.png",
    changefreq: "weekly",
    priority: "0.88"
  }),
  "/sample-reports": Object.freeze({
    title: "Sample Google Play Closed Testing & Physical-Device ADB QA Report Blueprints — GOOtester",
    description:
      "Inspect illustrative reference deliverable blueprints showing how GOOtester separates 14-day human tester opt-in continuity, versioned feedback lineage, physical-device ADB QA manifests, and Production Access questionnaire drafts.",
    canonicalPath: "/sample-reports",
    ogType: "website",
    ogImagePath: "/assets/og/og-sample-reports.png",
    changefreq: "monthly",
    priority: "0.85"
  }),
  "/glossary": Object.freeze({
    title: "Google Play Closed Testing, App Signing & Android Vitals Glossary (45+ Terms) — GOOtester",
    description:
      "Authoritative technical definitions for Google Play's 12-tester 14-day rule, opt-in continuity, Publishing Overview, Play App Signing SHA-1, Android Vitals crash/ANR limits, 16 KB ELF page alignment, and RAM PSS profiling.",
    canonicalPath: "/glossary",
    ogType: "website",
    ogImagePath: "/assets/og/og-glossary.png",
    changefreq: "monthly",
    priority: "0.82"
  }),
  "/frameworks": Object.freeze({
    title: "Google Play Closed Testing by Framework & Vibe-Coding Stack (18 Signed .aab Playbooks) — GOOtester",
    description:
      "18 production Android App Bundle (.aab) playbooks for Flutter, Expo, React Native, Kotlin/Compose, Replit Agent, Windsurf/Claude Code, Bolt.new, Lovable+Supabase, Lynx, Google AI Studio, Unity, Godot 4, and Capacitor.",
    canonicalPath: "/frameworks",
    ogType: "website",
    ogImagePath: "/assets/og/og-blog-frameworks.png",
    changefreq: "weekly",
    priority: "0.9"
  }),
  "/errors": Object.freeze({
    title: "Google Play Console Error & Rejection Encyclopedia (24 Root-Cause Fixes) — GOOtester",
    description:
      "24 exact-match diagnostic fixes for Google Play closed testing errors: opted-in count stuck at 0, 'Item not found' 404, days counter stuck, 2026/2027 unverified developer block, Health Apps org requirement, and 16 KB alignment.",
    canonicalPath: "/errors",
    ogType: "website",
    ogImagePath: "/assets/og/og-blog-troubleshooting.png",
    changefreq: "weekly",
    priority: "0.9"
  }),
  "/declarations": Object.freeze({
    title: "Google Play Console App Content Declarations Guide (10 Mandatory Policy Forms) — GOOtester",
    description:
      "Complete step-by-step walkthroughs for all 10 mandatory Google Play Console App Content declarations: Health apps, Child Safety Standards (CSAE), AI-generated content, Financial features, Data Safety, AD_ID, and Foreground Services.",
    canonicalPath: "/declarations",
    ogType: "website",
    ogImagePath: "/assets/og/og-blog-policy.png",
    markdownMirrorPath: "/declarations.md",
    changefreq: "weekly",
    priority: "0.9"
  }),
  "/benchmarks/google-play-closed-testing-2026": Object.freeze({
    title: BENCHMARK_2026_DATASET.metaTitle,
    description: BENCHMARK_2026_DATASET.metaDescription,
    canonicalPath: "/benchmarks/google-play-closed-testing-2026",
    ogType: "article",
    ogImagePath: "/assets/og/og-sample-reports.png",
    markdownMirrorPath: "/benchmarks/google-play-closed-testing-2026.md",
    changefreq: "weekly",
    priority: "0.9"
  }),
  "/methodology": Object.freeze({
    title: "Truthful Evidence, Provenance Separation & Editorial Methodology — GOOtester",
    description:
      "How GOOtester separates consented human closed testers from physical-device ADB QA telemetry, enforces post-verification service clocks, isolates Play Console credentials, and audits technical documentation.",
    canonicalPath: "/methodology",
    ogType: "website",
    ogImagePath: "/assets/og/og-sample-reports.png",
    changefreq: "monthly",
    priority: "0.8"
  }),
  "/integrations": Object.freeze({
    title: "Android Closed Testing CI/CD & Official GitHub Action (gootester-ci-release-action) — GOOtester",
    description:
      "Sync signed Android App Bundle (.aab) releases, deterministic SHA-256 digests, and 14-day closed testing status from GitHub Actions, Fastlane, or EAS Build using gootester-ci-release-action.",
    canonicalPath: "/integrations",
    ogType: "website",
    ogImagePath: "/assets/og/og-tools.png",
    markdownMirrorPath: "/integrations.md",
    changefreq: "weekly",
    priority: "0.86"
  }),
  "/support": Object.freeze({
    title: "Developer Support & Google Play Closed Testing Help — GOOtester",
    description:
      "Get help with Google Play Console closed testing setup, Google Group configuration, opt-in URL 404 troubleshooting, billing verification, or campaign support from the GOOtester operations team.",
    canonicalPath: "/support",
    ogType: "website",
    changefreq: "monthly",
    priority: "0.7"
  }),
  "/legal/terms": Object.freeze({
    title: "Terms of Service — GOOtester",
    description:
      "Service scope, developer responsibilities, and operational boundaries for GOOtester Google Play closed testing coordination.",
    canonicalPath: "/legal/terms",
    ogType: "website",
    changefreq: "monthly",
    priority: "0.5"
  }),
  "/legal/privacy": Object.freeze({
    title: "Privacy Policy — GOOtester",
    description:
      "How GOOtester collects, protects, and retains developer account data, tester participation logs, and payment records.",
    canonicalPath: "/legal/privacy",
    ogType: "website",
    changefreq: "monthly",
    priority: "0.5"
  }),
  "/legal/refund": Object.freeze({
    title: "Retest & Refund Policy — GOOtester",
    description:
      "Clear eligibility rules for refunds before recruitment and complimentary retest windows if Google Play requests additional closed testing.",
    canonicalPath: "/legal/refund",
    ogType: "website",
    changefreq: "monthly",
    priority: "0.5"
  })
});

export const GEO_FAQ_ENTITIES = Object.freeze([
  Object.freeze({
    question: "Did Google Play change the closed testing requirement from 20 testers to 12 testers for 14 days?",
    answer:
      "Yes. Google Play originally introduced a 20-tester, 14-day closed testing mandate for personal developer accounts created after November 13, 2023, and reduced the minimum requirement in December 2024 to at least 12 testers continuously opted-in for 14 consecutive days. GOOtester's Basic ($6, 12 testers / 14 days), Standard ($12, 15 testers / 14 days + 2 buffer days), and Premium ($20, 25 testers / 21 days + 3 buffer days) plans cover both baseline compliance and extra dropout margin."
  }),
  Object.freeze({
    question: "How do I fix a Google Play Production Access rejection ('More testing required' / 'Testers were not engaged')?",
    answer:
      "Google Play rejects Production Access when tester counts drop below 12 mid-window, when zero app updates were shipped during the 14 days, or when the 3 Production Access questionnaire responses lack concrete evidence. GOOtester prevents this by providing a 15-to-25 tester buffer, tracking attributable tester feedback across multiple app releases, running separate physical-device ADB stability checks, and generating an evidence-backed Production Access questionnaire draft."
  }),
  Object.freeze({
    question: "Why does my Google Play closed testing opt-in URL return HTTP 404 Not Found or 'Item not found / link not working'?",
    answer:
      "Google Play closed testing links (https://play.google.com/apps/testing/<package_id>) show 'Item not found', 'App not available', or HTTP 404 when viewed by an unauthenticated browser, a user not in the allowed Google Group (testers@gootester.com), a user whose Play Store country is not enabled in your Closed Testing track countries list, or when changes are still waiting to be sent for review in Publishing Overview."
  }),
  Object.freeze({
    question: "What is the difference between Google Play Closed Testing vs Internal Testing for the 12 testers / 14 days rule?",
    answer:
      "Google Play Internal Testing allows rapid distribution to up to 100 testers without review delay, but Internal Testing does NOT count toward the mandatory 12-tester, 14-day Production Access requirement for personal developer accounts. You must run your 12+ testers on a Closed Testing track for 14 consecutive days."
  }),
  Object.freeze({
    question: "How long is Google Play closed testing review time and Production Access review time?",
    answer:
      "Initial review of your first Closed Testing track release by Google Play typically takes 1 to 7 days. Once approved and your 12+ human testers stay continuously opted-in for 14 consecutive days, submitting the Production Access application in Play Console typically takes another 2 to 7 days for Google to review."
  }),
  Object.freeze({
    question: "Does GOOtester guarantee Google Play Production Access approval?",
    answer:
      "No. Google Play alone reviews and determines Production Access eligibility. GOOtester coordinates consented human closed testing, Play Console setup verification, and truthful evidence tracking without fabricated counters."
  }),
  Object.freeze({
    question: "Do automated device QA runs count as human testers?",
    answer:
      "No. Automated hardware QA runs on physical Android devices (measuring RAM PSS, frame jank percentage, and crash/ANR counts) are tracked in a separate panel for technical stability checks and never count toward your 12-to-25 human tester target."
  }),
  Object.freeze({
    question: "When does the 14-day service clock start?",
    answer:
      "The service clock never starts at checkout. It begins only after your Play Console Closed Testing Google Group setup is verified by operations and real human tester recruitment starts."
  }),
  Object.freeze({
    question: "Do I need to share my Google Play Console password or signing keystore?",
    answer:
      "Never. You retain 100% control of your Google Play Console account. You simply add our managed Google Group email (testers@gootester.com) to your Closed Testing track in Google Play Console and paste your public opt-in URL."
  }),
  Object.freeze({
    question: "Does GOOtester support Expo (React Native), Flutter, Capacitor, and Google AI Studio apps?",
    answer:
      "Yes. GOOtester supports any Android App Bundle (.aab) uploaded to Google Play Closed Testing, including apps built with Native Kotlin/Java, Flutter, Expo / React Native, Capacitor, and Google AI Studio / Cursor / Claude Code workflows, plus automated GitHub Actions CI release sync via /api/v1/ci/release."
  })
]);

export function getSeoMetaForPath(normPath, { hostInfo = {}, noIndex = false } = {}) {
  const normalized = normPath === "/index.html" ? "/" : normPath;
  if (hostInfo.isAdminHost) {
    return {
      title: "Admin Operations Portal — GOOtester",
      description: "Internal GOOtester administration and operations portal.",
      canonicalPath: null,
      ogType: "website",
      noIndex: true
    };
  }
  if (hostInfo.isDashboardHost || normalized === "/app" || normalized.startsWith("/app/")) {
    return {
      title: "Developer Console — GOOtester",
      description: "Manage your Android closed testing campaigns, Play Console setup, and evidence reports.",
      canonicalPath: null,
      ogType: "website",
      noIndex: true
    };
  }
  if (
    normalized === "/login" ||
    normalized === "/register" ||
    normalized === "/verify-email" ||
    normalized === "/forgot-password" ||
    normalized === "/reset-password"
  ) {
    const label =
      normalized === "/register"
        ? "Create Developer Account"
        : normalized === "/verify-email"
          ? "Verify Email"
          : normalized === "/forgot-password" || normalized === "/reset-password"
            ? "Account Recovery"
            : "Sign In";
    return {
      title: `${label} — GOOtester`,
      description: "Sign in or create your GOOtester developer console account.",
      canonicalPath: null,
      ogType: "website",
      noIndex: true
    };
  }

  const entry = PUBLIC_ROUTE_SEO[normalized];
  if (entry && !noIndex) {
    return {
      ...entry,
      noIndex: false
    };
  }

  if (normalized.startsWith("/blog/topic/")) {
    const catId = normalized.slice("/blog/topic/".length);
    const catMeta = BLOG_CATEGORIES.find((c) => c.id === catId);
    if (catMeta && !noIndex) {
      return {
        title: `${catMeta.label} — Google Play Closed Testing Pillar Hub — GOOtester`,
        description: catMeta.description,
        canonicalPath: `/blog/topic/${catMeta.id}`,
        ogType: "website",
        ogImagePath: BLOG_CATEGORY_OG_PNG[catMeta.id] || "/assets/og/og-blog-policy.png",
        changefreq: "weekly",
        priority: "0.88",
        noIndex: false,
        topicCategory: catMeta
      };
    }
  }

  if (normalized.startsWith("/blog/")) {
    const slug = normalized.slice("/blog/".length);
    const article = getBlogArticleBySlug(slug);
    if (article && !noIndex) {
      return {
        title: article.metaTitle || `${article.title} — GOOtester`,
        description: article.metaDescription || article.subtitle,
        canonicalPath: `/blog/${article.slug}`,
        ogType: "article",
        ogImagePath: BLOG_CATEGORY_OG_PNG[article.category] || "/assets/og/og-blog-policy.png",
        markdownMirrorPath: `/blog/${article.slug}.md`,
        publishedAt: article.publishedAt,
        updatedAt: article.updatedAt,
        articleSection: article.categoryLabel,
        changefreq: "weekly",
        priority: "0.85",
        noIndex: false,
        isBlogArticle: true,
        article
      };
    }
  }

  if (normalized.startsWith("/tools/")) {
    const slug = normalized.slice("/tools/".length);
    const tool = getToolBySlug(slug);
    if (tool && !noIndex) {
      return {
        title: tool.metaTitle,
        description: tool.metaDescription,
        canonicalPath: `/tools/${tool.slug}`,
        ogType: "website",
        ogImagePath: "/assets/og/og-tools.png",
        markdownMirrorPath: `/tools/${tool.slug}.md`,
        changefreq: "weekly",
        priority: "0.88",
        noIndex: false,
        tool
      };
    }
  }

  if (normalized.startsWith("/compare/")) {
    const slug = normalized.slice("/compare/".length);
    const compareGuide = getCompareGuideBySlug(slug);
    if (compareGuide && !noIndex) {
      return {
        title: compareGuide.metaTitle,
        description: compareGuide.metaDescription,
        canonicalPath: `/compare/${compareGuide.slug}`,
        ogType: "article",
        ogImagePath: "/assets/og/og-compare.png",
        markdownMirrorPath: `/compare/${compareGuide.slug}.md`,
        changefreq: "weekly",
        priority: "0.86",
        noIndex: false,
        compareGuide
      };
    }
  }

  if (normalized.startsWith("/frameworks/")) {
    const fw = getFrameworkPlaybookBySlug(normalized.slice("/frameworks/".length));
    if (fw && !noIndex) {
      return {
        title: fw.metaTitle,
        description: fw.metaDescription,
        canonicalPath: `/frameworks/${fw.slug}`,
        ogType: "article",
        ogImagePath: "/assets/og/og-blog-frameworks.png",
        markdownMirrorPath: `/frameworks/${fw.slug}.md`,
        changefreq: "weekly",
        priority: "0.88",
        noIndex: false,
        frameworkPlaybook: fw
      };
    }
  }

  if (normalized.startsWith("/errors/")) {
    const errItem = getPlayConsoleErrorBySlug(normalized.slice("/errors/".length));
    if (errItem && !noIndex) {
      return {
        title: errItem.metaTitle,
        description: errItem.metaDescription,
        canonicalPath: `/errors/${errItem.slug}`,
        ogType: "article",
        ogImagePath: "/assets/og/og-blog-troubleshooting.png",
        markdownMirrorPath: `/errors/${errItem.slug}.md`,
        changefreq: "weekly",
        priority: "0.88",
        noIndex: false,
        errorGuide: errItem
      };
    }
  }

  if (normalized.startsWith("/declarations/")) {
    const declItem = getDeclarationBySlug(normalized.slice("/declarations/".length));
    if (declItem && !noIndex) {
      return {
        title: declItem.metaTitle,
        description: declItem.metaDescription,
        canonicalPath: declItem.canonicalPath,
        ogType: "article",
        ogImagePath: "/assets/og/og-blog-policy.png",
        markdownMirrorPath: `${declItem.canonicalPath}.md`,
        changefreq: "weekly",
        priority: "0.88",
        noIndex: false,
        declarationGuide: declItem
      };
    }
  }

  const i18nGuideMatch = normalized.match(/^\/([a-z]{2})\/guides\/([a-z0-9-]+)$/);
  if (i18nGuideMatch && !noIndex) {
    const guide = getI18nPillarGuide(i18nGuideMatch[1], i18nGuideMatch[2]);
    if (guide) {
      const parentHub = getI18nHubByLang(guide.langCode);
      return {
        title: guide.metaTitle,
        description: guide.metaDescription,
        canonicalPath: guide.canonicalPath,
        ogType: "article",
        ogImagePath: "/assets/og/og-i18n.png",
        markdownMirrorPath: `${guide.canonicalPath}.md`,
        langCode: guide.langCode,
        ogLocale: parentHub?.ogLocale || "en_US",
        isI18nGuide: true,
        i18nGuide: guide,
        changefreq: "weekly",
        priority: "0.86",
        noIndex: false
      };
    }
  }

  const rootSlug = normalized.replace(/^\/+/, "");
  const bofuPage = getBofuSolutionBySlug(rootSlug);
  if (bofuPage && !noIndex) {
    return {
      title: bofuPage.metaTitle,
      description: bofuPage.metaDescription,
      canonicalPath: bofuPage.canonicalPath,
      ogType: "website",
      ogImagePath: "/assets/og/og-default.png",
      changefreq: "weekly",
      priority: "0.9",
      noIndex: false,
      bofuPage
    };
  }

  const i18nHub = getI18nHubByLang(rootSlug);
  if (i18nHub && !noIndex) {
    return {
      title: i18nHub.metaTitle,
      description: i18nHub.metaDescription,
      canonicalPath: i18nHub.canonicalPath,
      ogType: "website",
      ogImagePath: "/assets/og/og-i18n.png",
      langCode: i18nHub.langCode,
      ogLocale: i18nHub.ogLocale || "en_US",
      isI18nHub: true,
      changefreq: "weekly",
      priority: "0.88",
      noIndex: false,
      i18nHub
    };
  }

  return {
    title: "GOOtester — Google Play Closed Testing for Independent Developers",
    description:
      "One-time per-app Google Play closed testing coordination, setup guidance, real evidence tracking, and production access preparation.",
    canonicalPath: null,
    ogType: "website",
    noIndex: true
  };
}

export function buildStructuredDataForRoute(normPath, publicOrigin = CANONICAL_PUBLIC_ORIGIN) {
  const base = String(publicOrigin || CANONICAL_PUBLIC_ORIGIN).replace(/\/+$/, "");
  const normalized = normPath === "/index.html" ? "/" : normPath;

  const orgNode = {
    "@type": "Organization",
    "@id": `${base}/#organization`,
    name: "GOOtester",
    url: `${base}/`,
    logo: {
      "@type": "ImageObject",
      url: `${base}/assets/brand/logo-512.png`,
      width: 512,
      height: 512
    },
    sameAs: [GITHUB_ACTION_REPO_URL],
    email: "support@gootester.com",
    contactPoint: {
      "@type": "ContactPoint",
      email: "support@gootester.com",
      contactType: "customer support",
      availableLanguage: ["en", "vi", "pt", "es", "id", "tr", "ko", "ja", "de", "fr", "hi", "pl", "it", "nl", "th", "zh"]
    },
    description:
      "Independent Google Play closed testing coordination (12 to 25 real human testers for 14 to 21 consecutive days), Play Console setup guidance, physical-device Android QA, and evidence tracking service for Android developers."
  };

  const offerCatalogNode = {
    "@type": "OfferCatalog",
    name: "GOOtester Per-App Google Play Closed Testing Plans",
    itemListElement: [
      {
        "@type": "Offer",
        name: "Basic Plan (12 Consented Human Testers · 14 Consecutive Days)",
        description:
          "Baseline Google Play closed testing compliance for 1 Android app: 12 real consented human testers, 14-day service window, Play Console setup review, and Production Access evidence checklist.",
        price: "6.00",
        priceCurrency: "USD",
        availability: "https://schema.org/InStock",
        url: `${base}/pricing`
      },
      {
        "@type": "Offer",
        name: "Standard Plan (15 Consented Human Testers · 14 Days + 2 Buffer Days)",
        description:
          "Recommended Google Play closed testing plan with extra dropout margin: 15 real consented human testers, 16-day total coverage window (14 days + 2 buffer days), tester feedback tracking, and separate physical-device ADB QA.",
        price: "12.00",
        priceCurrency: "USD",
        availability: "https://schema.org/InStock",
        url: `${base}/pricing`
      },
      {
        "@type": "Offer",
        name: "Premium Plan (25 Consented Human Testers · 21 Days + 3 Buffer Days)",
        description:
          "Extended multi-release Google Play closed testing plan: 25 real consented human testers, 24-day total coverage window (21 days + 3 buffer days), multi-version release feedback lineage, and priority Production Access kit.",
        price: "20.00",
        priceCurrency: "USD",
        availability: "https://schema.org/InStock",
        url: `${base}/pricing`
      }
    ]
  };

  if (normalized === "/") {
    return {
      "@context": "https://schema.org",
      "@graph": [
        orgNode,
        {
          "@type": "WebSite",
          "@id": `${base}/#website`,
          url: `${base}/`,
          name: "GOOtester",
          publisher: { "@id": `${base}/#organization` },
          inLanguage: "en-US"
        },
        {
          "@type": "WebPage",
          "@id": `${base}/#webpage`,
          url: `${base}/`,
          name: PUBLIC_ROUTE_SEO["/"].title,
          description: PUBLIC_ROUTE_SEO["/"].description,
          isPartOf: { "@id": `${base}/#website` },
          about: { "@id": `${base}/#service` },
          primaryImageOfPage: {
            "@type": "ImageObject",
            "@id": `${base}/#hero-image`,
            url: `${base}/assets/landing/hero-closed-testing-console.png`,
            width: 920,
            height: 686,
            caption:
              "GOOtester Android closed testing workflow showing 12 to 25 consented human testers, 14-day continuity window, and separate physical-device ARM64 ADB QA"
          }
        },
        {
          "@type": "SoftwareApplication",
          "@id": `${base}/#software`,
          name: "GOOtester Developer Console & Android Closed Testing Platform",
          applicationCategory: "DeveloperApplication",
          operatingSystem: "Android, Web",
          url: `${base}/`,
          image: `${base}/assets/landing/hero-closed-testing-console.png`,
          provider: { "@id": `${base}/#organization` },
          featureList: [
            "12 to 25 real consented human testers for Google Play 14-day closed testing",
            "Smart config importer for Gradle, AndroidManifest.xml, Expo app.json, Capacitor, and Flutter",
            "Separate automated physical-device Android ADB QA (RAM PSS, Jank %, Crash/ANR)",
            "Scoped CI/CD Release API Bridge (/api/v1/ci/release) & GitHub Action",
            "Evidence-backed Google Play Production Access questionnaire generator"
          ],
          offers: {
            "@type": "AggregateOffer",
            priceCurrency: "USD",
            lowPrice: "6.00",
            highPrice: "20.00",
            offerCount: 3
          }
        },
        {
          "@type": "Service",
          "@id": `${base}/#service`,
          name: "GOOtester Google Play Closed Testing Coordination (12 Testers · 14 Days)",
          provider: { "@id": `${base}/#organization` },
          serviceType: "Android Closed Testing & QA Coordination",
          areaServed: "Worldwide",
          availableLanguage: ["en", "vi", "pt", "es", "id", "tr", "ko", "ja", "de", "fr", "hi", "pl", "it", "nl", "th", "zh"],
          url: `${base}/`,
          hasOfferCatalog: offerCatalogNode,
          offers: {
            "@type": "AggregateOffer",
            priceCurrency: "USD",
            lowPrice: "6.00",
            highPrice: "20.00",
            offerCount: 3
          }
        },
        {
          "@type": "FAQPage",
          "@id": `${base}/#home-faq`,
          mainEntity: GEO_FAQ_ENTITIES.map((item) => ({
            "@type": "Question",
            name: item.question,
            acceptedAnswer: {
              "@type": "Answer",
              text: item.answer
            }
          }))
        }
      ]
    };
  }

  if (normalized === "/pricing") {
    return {
      "@context": "https://schema.org",
      "@graph": [
        orgNode,
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
            { "@type": "ListItem", position: 2, name: "Pricing", item: `${base}/pricing` }
          ]
        },
        {
          "@type": "Service",
          name: "GOOtester Per-App Closed Testing Plans",
          provider: { "@id": `${base}/#organization` },
          areaServed: "Worldwide",
          url: `${base}/pricing`,
          hasOfferCatalog: offerCatalogNode
        }
      ]
    };
  }

  if (normalized === "/how-it-works") {
    return {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
            { "@type": "ListItem", position: 2, name: "How It Works", item: `${base}/how-it-works` }
          ]
        },
        {
          "@type": "HowTo",
          name: "How to Complete Google Play Closed Testing (12 Testers for 14 Days) with GOOtester",
          description:
            "Six-step workflow from Android package registration and Play Console Google Group setup to Production Access application preparation.",
          totalTime: "P14D",
          step: [
            {
              "@type": "HowToStep",
              position: 1,
              name: "Register your Android package ID",
              text: "Paste your Android package name, Play Console opt-in link, or build.gradle / app.json / capacitor.config snippet."
            },
            {
              "@type": "HowToStep",
              position: 2,
              name: "Select a one-time per-app plan ($6 Basic, $12 Standard, or $20 Premium)",
              text: "Complete checkout via Dodo Payments with authoritative server-side entitlement verification."
            },
            {
              "@type": "HowToStep",
              position: 3,
              name: "Configure Google Play Console closed track",
              text: "Add the GOOtester Google Group (testers@gootester.com) to your Closed Testing track in Play Console without sharing credentials."
            },
            {
              "@type": "HowToStep",
              position: 4,
              name: "Recruit real consented human testers",
              text: "The 14-day service clock starts only after setup is accepted and real testers begin opting in."
            },
            {
              "@type": "HowToStep",
              position: 5,
              name: "Track daily observations & separate device QA",
              text: "Monitor confirmed human opt-ins, tester feedback across releases, and optional physical-device QA metrics separately."
            },
            {
              "@type": "HowToStep",
              position: 6,
              name: "Prepare your Production Access application",
              text: "Export an evidence-backed report draft for Google's 3 mandatory questions and submit your Production Access request in Google Play Console."
            }
          ]
        }
      ]
    };
  }

  if (normalized === "/faq") {
    return {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
            { "@type": "ListItem", position: 2, name: "FAQ", item: `${base}/faq` }
          ]
        },
        {
          "@type": "FAQPage",
          mainEntity: GEO_FAQ_ENTITIES.map((item) => ({
            "@type": "Question",
            name: item.question,
            acceptedAnswer: {
              "@type": "Answer",
              text: item.answer
            }
          }))
        }
      ]
    };
  }

  if (normalized === "/blog") {
    return {
      "@context": "https://schema.org",
      "@graph": [
        orgNode,
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
            { "@type": "ListItem", position: 2, name: "Engineering Blog", item: `${base}/blog` }
          ]
        },
        {
          "@type": "Blog",
          "@id": `${base}/blog#blog`,
          name: "GOOtester Google Play Closed Testing & Android Release Engineering Blog",
          description: PUBLIC_ROUTE_SEO["/blog"].description,
          url: `${base}/blog`,
          publisher: { "@id": `${base}/#organization` },
          inLanguage: "en-US",
          blogPost: BLOG_ARTICLES.map((art) => ({
            "@type": "BlogPosting",
            "@id": `${base}/blog/${art.slug}#article`,
            headline: art.title,
            description: art.metaDescription || art.subtitle,
            url: `${base}/blog/${art.slug}`,
            datePublished: art.publishedAt,
            dateModified: art.updatedAt,
            wordCount: art.wordCount,
            articleSection: art.categoryLabel,
            image: `${base}${resolveArticlePngHeroSrc(art)}`,
            author: {
              "@type": "Organization",
              name: art.author?.name || "GOOtester Android Release Engineering"
            }
          }))
        }
      ]
    };
  }

  if (normalized.startsWith("/blog/topic/")) {
    const catId = normalized.slice("/blog/topic/".length);
    const catMeta = BLOG_CATEGORIES.find((c) => c.id === catId);
    if (catMeta) {
      const clusterArts = BLOG_ARTICLES.filter((a) => a.category === catMeta.id);
      return {
        "@context": "https://schema.org",
        "@graph": [
          orgNode,
          {
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
              { "@type": "ListItem", position: 2, name: "Engineering Blog", item: `${base}/blog` },
              { "@type": "ListItem", position: 3, name: catMeta.label, item: `${base}/blog/topic/${catMeta.id}` }
            ]
          },
          {
            "@type": "CollectionPage",
            name: catMeta.label,
            description: catMeta.description,
            url: `${base}/blog/topic/${catMeta.id}`,
            mainEntity: {
              "@type": "ItemList",
              itemListElement: clusterArts.map((a, i) => ({
                "@type": "ListItem",
                position: i + 1,
                name: a.title,
                url: `${base}/blog/${a.slug}`
              }))
            }
          }
        ]
      };
    }
  }

  if (normalized.startsWith("/frameworks/")) {
    const fw = getFrameworkPlaybookBySlug(normalized.slice("/frameworks/".length));
    if (fw) {
      const fwUrl = `${base}/frameworks/${fw.slug}`;
      return {
        "@context": "https://schema.org",
        "@graph": [
          orgNode,
          {
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
              { "@type": "ListItem", position: 2, name: "Frameworks", item: `${base}/frameworks` },
              { "@type": "ListItem", position: 3, name: fw.stackName, item: fwUrl }
            ]
          },
          {
            "@type": "TechArticle",
            headline: fw.title,
            description: fw.metaDescription,
            url: fwUrl,
            author: { "@id": `${base}/#organization` },
            publisher: { "@id": `${base}/#organization` }
          },
          {
            "@type": "FAQPage",
            mainEntity: (fw.faqs || []).map((f) => ({
              "@type": "Question",
              name: f.question,
              acceptedAnswer: { "@type": "Answer", text: f.answer }
            }))
          }
        ]
      };
    }
  }

  if (normalized.startsWith("/errors/")) {
    const errItem = getPlayConsoleErrorBySlug(normalized.slice("/errors/".length));
    if (errItem) {
      const errUrl = `${base}/errors/${errItem.slug}`;
      return {
        "@context": "https://schema.org",
        "@graph": [
          orgNode,
          {
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
              { "@type": "ListItem", position: 2, name: "Error Encyclopedia", item: `${base}/errors` },
              { "@type": "ListItem", position: 3, name: errItem.title, item: errUrl }
            ]
          },
          {
            "@type": "HowTo",
            name: errItem.title,
            description: errItem.metaDescription,
            step: (errItem.fixSteps || []).map((st, idx) => ({
              "@type": "HowToStep",
              position: idx + 1,
              name: st.title,
              text: st.detail
            }))
          },
          {
            "@type": "FAQPage",
            mainEntity: (errItem.faqs || []).map((f) => ({
              "@type": "Question",
              name: f.question,
              acceptedAnswer: { "@type": "Answer", text: f.answer }
            }))
          }
        ]
      };
    }
  }

  if (normalized.startsWith("/blog/")) {
    const slug = normalized.slice("/blog/".length);
    const article = getBlogArticleBySlug(slug);
    if (article) {
      const articleUrl = `${base}/blog/${article.slug}`;
      const graph = [
        orgNode,
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
            { "@type": "ListItem", position: 2, name: "Engineering Blog", item: `${base}/blog` },
            {
              "@type": "ListItem",
              position: 3,
              name: article.categoryLabel,
              item: `${base}/blog/topic/${article.category}`
            },
            { "@type": "ListItem", position: 4, name: article.title, item: articleUrl }
          ]
        },
        {
          "@type": ["BlogPosting", "TechArticle"],
          "@id": `${articleUrl}#article`,
          mainEntityOfPage: {
            "@type": "WebPage",
            "@id": articleUrl
          },
          headline: article.title,
          alternativeHeadline: article.subtitle,
          description: article.metaDescription || article.subtitle,
          image: [
            `${base}${resolveArticlePngHeroSrc(article)}`,
            ...(article.diagramImage?.src ? [`${base}${article.diagramImage.src}`] : [])
          ],
          datePublished: article.publishedAt,
          dateModified: article.updatedAt,
          wordCount: article.wordCount,
          timeRequired: `PT${article.readingTimeMinutes || 8}M`,
          articleSection: article.categoryLabel,
          keywords: (article.tags || []).join(", "),
          inLanguage: "en-US",
          author: {
            "@type": "Organization",
            name: article.author?.name || "GOOtester Android Release Engineering",
            url: `${base}/blog`
          },
          publisher: { "@id": `${base}/#organization` }
        }
      ];

      if (Array.isArray(article.faqs) && article.faqs.length > 0) {
        graph.push({
          "@type": "FAQPage",
          "@id": `${articleUrl}#faq`,
          mainEntity: article.faqs.map((f) => ({
            "@type": "Question",
            name: f.question,
            acceptedAnswer: {
              "@type": "Answer",
              text: f.answer
            }
          }))
        });
      }

      return {
        "@context": "https://schema.org",
        "@graph": graph
      };
    }
  }

  if (normalized === "/tools") {
    return {
      "@context": "https://schema.org",
      "@graph": [
        orgNode,
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
            { "@type": "ListItem", position: 2, name: "Free Developer Tools", item: `${base}/tools` }
          ]
        },
        {
          "@type": "ItemList",
          name: "GOOtester Free Google Play Closed Testing Developer Tools",
          itemListElement: FREE_TOOLS_CATALOG.map((t, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: t.title,
            url: `${base}/tools/${t.slug}`
          }))
        }
      ]
    };
  }

  if (normalized.startsWith("/tools/")) {
    const tool = getToolBySlug(normalized.slice("/tools/".length));
    if (tool) {
      const toolUrl = `${base}/tools/${tool.slug}`;
      return {
        "@context": "https://schema.org",
        "@graph": [
          orgNode,
          {
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
              { "@type": "ListItem", position: 2, name: "Free Developer Tools", item: `${base}/tools` },
              { "@type": "ListItem", position: 3, name: tool.shortTitle, item: toolUrl }
            ]
          },
          {
            "@type": "WebApplication",
            name: tool.title,
            description: tool.metaDescription,
            url: toolUrl,
            applicationCategory: "DeveloperApplication",
            operatingSystem: "Any",
            offers: {
              "@type": "Offer",
              price: "0.00",
              priceCurrency: "USD"
            },
            provider: { "@id": `${base}/#organization` }
          },
          {
            "@type": "HowTo",
            name: `How to use ${tool.shortTitle}`,
            step: (tool.howToSteps || []).map((st, idx) => ({
              "@type": "HowToStep",
              position: idx + 1,
              name: st.title,
              text: st.detail
            }))
          },
          {
            "@type": "FAQPage",
            mainEntity: (tool.faqs || []).map((f) => ({
              "@type": "Question",
              name: f.question,
              acceptedAnswer: { "@type": "Answer", text: f.answer }
            }))
          }
        ]
      };
    }
  }

  if (normalized.startsWith("/compare/")) {
    const comp = getCompareGuideBySlug(normalized.slice("/compare/".length));
    if (comp) {
      const compUrl = `${base}/compare/${comp.slug}`;
      return {
        "@context": "https://schema.org",
        "@graph": [
          orgNode,
          {
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
              { "@type": "ListItem", position: 2, name: "Comparisons", item: `${base}/compare` },
              { "@type": "ListItem", position: 3, name: comp.title, item: compUrl }
            ]
          },
          {
            "@type": "Article",
            headline: comp.title,
            description: comp.metaDescription,
            url: compUrl,
            author: { "@id": `${base}/#organization` },
            publisher: { "@id": `${base}/#organization` }
          },
          {
            "@type": "FAQPage",
            mainEntity: (comp.faqs || []).map((f) => ({
              "@type": "Question",
              name: f.question,
              acceptedAnswer: { "@type": "Answer", text: f.answer }
            }))
          }
        ]
      };
    }
  }

  if (normalized === "/integrations") {
    return {
      "@context": "https://schema.org",
      "@graph": [
        orgNode,
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
            { "@type": "ListItem", position: 2, name: "CI/CD & GitHub Action", item: `${base}/integrations` }
          ]
        },
        {
          "@type": "SoftwareSourceCode",
          name: "gootester-ci-release-action",
          description: PUBLIC_ROUTE_SEO["/integrations"].description,
          codeRepository: GITHUB_ACTION_REPO_URL,
          programmingLanguage: "JavaScript",
          runtimePlatform: "Node.js 20 / GitHub Actions",
          version: "1.0.0",
          license: "https://opensource.org/licenses/MIT",
          author: { "@id": `${base}/#organization` },
          targetProduct: {
            "@type": "SoftwareApplication",
            name: "GOOtester Developer Console",
            url: `${base}/`
          }
        }
      ]
    };
  }

  if (normalized === "/glossary") {
    return {
      "@context": "https://schema.org",
      "@graph": [
        orgNode,
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
            { "@type": "ListItem", position: 2, name: "Glossary", item: `${base}/glossary` }
          ]
        },
        {
          "@type": "DefinedTermSet",
          "@id": `${base}/glossary#termset`,
          name: "Google Play Closed Testing & Android QA Technical Glossary",
          url: `${base}/glossary`,
          hasDefinedTerm: GLOSSARY_TERMS.map((g) => ({
            "@type": "DefinedTerm",
            name: g.term,
            description: g.shortDefinition,
            url: `${base}/glossary#${g.slug}`,
            inDefinedTermSet: `${base}/glossary#termset`
          }))
        }
      ]
    };
  }

  if (normalized === "/declarations") {
    return {
      "@context": "https://schema.org",
      "@graph": [
        orgNode,
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
            {
              "@type": "ListItem",
              position: 2,
              name: "App Content Declarations",
              item: `${base}/declarations`
            }
          ]
        },
        {
          "@type": "CollectionPage",
          name: PUBLIC_ROUTE_SEO["/declarations"].title,
          description: PUBLIC_ROUTE_SEO["/declarations"].description,
          url: `${base}/declarations`,
          mainEntity: {
            "@type": "ItemList",
            itemListElement: APP_CONTENT_DECLARATIONS.map((d, idx) => ({
              "@type": "ListItem",
              position: idx + 1,
              name: d.title,
              url: `${base}${d.canonicalPath}`
            }))
          }
        }
      ]
    };
  }

  if (normalized.startsWith("/declarations/")) {
    const decl = getDeclarationBySlug(normalized.slice("/declarations/".length));
    if (decl) {
      return {
        "@context": "https://schema.org",
        "@graph": [
          orgNode,
          {
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
              {
                "@type": "ListItem",
                position: 2,
                name: "App Content Declarations",
                item: `${base}/declarations`
              },
              {
                "@type": "ListItem",
                position: 3,
                name: decl.title,
                item: `${base}${decl.canonicalPath}`
              }
            ]
          },
          {
            "@type": "HowTo",
            name: decl.title,
            description: decl.metaDescription,
            step: (decl.stepByStepAnswers || []).map((st, idx) => ({
              "@type": "HowToStep",
              position: idx + 1,
              name: st.title,
              text: st.detail
            }))
          },
          {
            "@type": "FAQPage",
            mainEntity: (decl.faqs || []).map((f) => ({
              "@type": "Question",
              name: f.question,
              acceptedAnswer: { "@type": "Answer", text: f.answer }
            }))
          }
        ]
      };
    }
  }

  if (normalized === "/benchmarks/google-play-closed-testing-2026") {
    return {
      "@context": "https://schema.org",
      "@graph": [
        orgNode,
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
            { "@type": "ListItem", position: 2, name: "Methodology", item: `${base}/methodology` },
            {
              "@type": "ListItem",
              position: 3,
              name: BENCHMARK_2026_DATASET.title,
              item: `${base}${BENCHMARK_2026_DATASET.canonicalPath}`
            }
          ]
        },
        {
          "@type": "Dataset",
          name: BENCHMARK_2026_DATASET.title,
          description: BENCHMARK_2026_DATASET.metaDescription,
          url: `${base}${BENCHMARK_2026_DATASET.canonicalPath}`,
          license: "https://creativecommons.org/licenses/by/4.0/",
          isAccessibleForFree: true,
          creator: { "@id": `${base}/#organization` },
          dateModified: BENCHMARK_2026_DATASET.updatedAt,
          keywords: [
            "Google Play closed testing",
            "12 testers 14 days",
            "cohort dropout survival probability",
            "Android Vitals crash rate threshold",
            "16 KB page alignment"
          ],
          distribution: [
            {
              "@type": "DataDownload",
              encodingFormat: "text/markdown",
              contentUrl: `${base}/benchmarks/google-play-closed-testing-2026.md`
            },
            {
              "@type": "DataDownload",
              encodingFormat: "application/json",
              contentUrl: `${base}/facts.json`
            }
          ]
        },
        {
          "@type": "FAQPage",
          mainEntity: (BENCHMARK_2026_DATASET.faqs || []).map((f) => ({
            "@type": "Question",
            name: f.question,
            acceptedAnswer: { "@type": "Answer", text: f.answer }
          }))
        }
      ]
    };
  }

  const i18nGuideMatchStruct = normalized.match(/^\/([a-z]{2})\/guides\/([a-z0-9-]+)$/);
  if (i18nGuideMatchStruct) {
    const guide = getI18nPillarGuide(i18nGuideMatchStruct[1], i18nGuideMatchStruct[2]);
    if (guide) {
      return {
        "@context": "https://schema.org",
        "@graph": [
          orgNode,
          {
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
              {
                "@type": "ListItem",
                position: 2,
                name: guide.nativeLangName,
                item: `${base}/${guide.langCode}`
              },
              {
                "@type": "ListItem",
                position: 3,
                name: guide.title,
                item: `${base}${guide.canonicalPath}`
              }
            ]
          },
          {
            "@type": "TechArticle",
            headline: guide.title,
            description: guide.metaDescription,
            inLanguage: guide.langCode,
            author: { "@id": `${base}/#organization` },
            publisher: { "@id": `${base}/#organization` },
            mainEntityOfPage: `${base}${guide.canonicalPath}`,
            dateModified: "2026-11-26"
          },
          {
            "@type": "FAQPage",
            inLanguage: guide.langCode,
            mainEntity: (guide.faqs || []).map((f) => ({
              "@type": "Question",
              name: f.question,
              acceptedAnswer: { "@type": "Answer", text: f.answer }
            }))
          }
        ]
      };
    }
  }

  const rootSlug = normalized.replace(/^\/+/, "");
  const bofu = getBofuSolutionBySlug(rootSlug);
  if (bofu) {
    return {
      "@context": "https://schema.org",
      "@graph": [
        orgNode,
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
            { "@type": "ListItem", position: 2, name: bofu.title, item: `${base}${bofu.canonicalPath}` }
          ]
        },
        {
          "@type": "Service",
          name: bofu.title,
          description: bofu.metaDescription,
          provider: { "@id": `${base}/#organization` },
          areaServed: "Worldwide",
          url: `${base}${bofu.canonicalPath}`,
          hasOfferCatalog: offerCatalogNode
        },
        {
          "@type": "FAQPage",
          mainEntity: (bofu.faqs || []).map((f) => ({
            "@type": "Question",
            name: f.question,
            acceptedAnswer: { "@type": "Answer", text: f.answer }
          }))
        }
      ]
    };
  }

  const i18nHub = getI18nHubByLang(rootSlug);
  if (i18nHub) {
    return {
      "@context": "https://schema.org",
      "@graph": [
        orgNode,
        {
          "@type": "Service",
          name: i18nHub.heroTitle,
          description: i18nHub.metaDescription,
          provider: { "@id": `${base}/#organization` },
          areaServed: "Worldwide",
          inLanguage: i18nHub.langCode,
          url: `${base}${i18nHub.canonicalPath}`,
          hasOfferCatalog: offerCatalogNode
        },
        {
          "@type": "FAQPage",
          inLanguage: i18nHub.langCode,
          mainEntity: (i18nHub.faqs || []).map((f) => ({
            "@type": "Question",
            name: f.question,
            acceptedAnswer: { "@type": "Answer", text: f.answer }
          }))
        }
      ]
    };
  }

  const entry = PUBLIC_ROUTE_SEO[normalized];
  if (entry) {
    return {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
            { "@type": "ListItem", position: 2, name: entry.title.split(" — ")[0], item: `${base}${entry.canonicalPath}` }
          ]
        },
        {
          "@type": "WebPage",
          name: entry.title,
          description: entry.description,
          url: `${base}${entry.canonicalPath}`
        }
      ]
    };
  }

  return null;
}

/**
 * Builds CSP-safe (zero inline style, zero script, zero on*=) pre-rendered semantic HTML
 * injected inside `<div id="root">...</div>` for public routes on gootester.com so that
 * search crawlers (Googlebot, Bingbot) and non-JS AI/GEO crawlers (GPTBot, ClaudeBot,
 * PerplexityBot, OAI-SearchBot) index 100% of page copy, pricing, FAQs, and internal links.
 * React 19 `createRoot(rootEl).render(...)` cleanly replaces this DOM on client boot.
 */
function renderPrerenderedBlogArticleHtml(article, { pub, dash }) {
  const related = getRelatedBlogArticles(article, 3);
  const takeawaysHtml = (article.keyTakeaways || [])
    .map((t) => `<li>${escapeHtml(t)}</li>`)
    .join("\n");

  const tocHtml = (article.sections || [])
    .map((sec, idx) => `<li><a href="#${escapeHtml(sec.id)}">${idx + 1}. ${escapeHtml(sec.heading)}</a></li>`)
    .join("\n");

  const sectionsHtml = (article.sections || [])
    .map((sec, idx) => {
      const paras = (sec.paragraphs || []).map((p) => `<p class="gt-blog-p">${escapeHtml(p)}</p>`).join("\n");
      const callout = sec.callout
        ? `<aside class="gt-card"><strong>${escapeHtml(sec.callout.title)}:</strong> ${escapeHtml(sec.callout.body)}</aside>`
        : "";
      const steps =
        Array.isArray(sec.numberedSteps) && sec.numberedSteps.length > 0
          ? `<ol class="gt-blog-steps">${sec.numberedSteps
              .map(
                (st) =>
                  `<li class="gt-blog-step-item"><strong>${escapeHtml(st.title)}:</strong> ${escapeHtml(st.detail)}</li>`
              )
              .join("\n")}</ol>`
          : "";
      const bullets =
        Array.isArray(sec.bullets) && sec.bullets.length > 0
          ? `<ul class="gt-feature-list">${sec.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join("\n")}</ul>`
          : "";
      const table = sec.table
        ? `<div class="gt-table-region"><table class="gt-table">${
            sec.table.caption ? `<caption class="gt-blog-table-caption">${escapeHtml(sec.table.caption)}</caption>` : ""
          }<thead><tr>${(sec.table.headers || []).map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead><tbody>${(
            sec.table.rows || []
          )
            .map((row) => `<tr>${(row || []).map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`)
            .join("\n")}</tbody></table></div>`
        : "";
      const code = sec.codeBlock
        ? `<pre class="gt-code-pre"><code>${escapeHtml(sec.codeBlock.code)}</code></pre>`
        : "";
      const subsections =
        Array.isArray(sec.subsections) && sec.subsections.length > 0
          ? sec.subsections
              .map((sub) => {
                const subParas = (sub.paragraphs || []).map((sp) => `<p class="gt-blog-p">${escapeHtml(sp)}</p>`).join("\n");
                const subBullets =
                  Array.isArray(sub.bullets) && sub.bullets.length > 0
                    ? `<ul class="gt-feature-list">${sub.bullets.map((sb) => `<li>${escapeHtml(sb)}</li>`).join("\n")}</ul>`
                    : "";
                const subCode = sub.codeBlock
                  ? `<pre class="gt-code-pre"><code>${escapeHtml(sub.codeBlock.code)}</code></pre>`
                  : "";
                return `<div class="gt-blog-subsection"><h3 class="gt-card-title">${escapeHtml(sub.subheading)}</h3>${subParas}${subBullets}${subCode}</div>`;
              })
              .join("\n")
          : "";

      const inlineDiagram =
        idx === 1 && article.diagramImage
          ? `<figure class="gt-blog-figure"><img src="${escapeHtml(article.diagramImage.src)}" alt="${escapeHtml(article.diagramImage.alt)}" width="800" height="300" loading="lazy" class="gt-blog-diagram-img" /><figcaption class="gt-blog-figcaption">${escapeHtml(article.diagramImage.caption)}</figcaption></figure>`
          : "";

      return [
        `<section id="${escapeHtml(sec.id)}" class="gt-card gt-stack-md">`,
        `  <h2 class="gt-section-title">${idx + 1}. ${escapeHtml(sec.heading)}</h2>`,
        paras,
        callout,
        steps,
        bullets,
        table,
        code,
        subsections,
        `</section>`,
        inlineDiagram
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n");

  const checklistHtml =
    Array.isArray(article.checklist) && article.checklist.length > 0
      ? `<section id="verification-checklist" class="gt-card gt-stack-md"><h2 class="gt-section-title">Actionable Pre-Submission Verification Checklist</h2><ul class="gt-feature-list">${article.checklist
          .map((c) => `<li>${escapeHtml(c)}</li>`)
          .join("\n")}</ul></section>`
      : "";

  const faqHtml =
    Array.isArray(article.faqs) && article.faqs.length > 0
      ? `<section id="article-faq" class="gt-card gt-stack-md"><h2 class="gt-section-title">Frequently Asked Questions</h2>${article.faqs
          .map(
            (f) =>
              `<article class="gt-faq-item"><h3 class="gt-card-title">${escapeHtml(f.question)}</h3><p class="gt-muted">${escapeHtml(f.answer)}</p></article>`
          )
          .join("\n")}</section>`
      : "";

  const relatedHtml = related
    .map(
      (r) =>
        `<article class="gt-plan-card"><img src="${escapeHtml(resolveArticlePngHeroSrc(r))}" alt="${escapeHtml(r.title)}" width="840" height="468" loading="lazy" class="gt-blog-card-img" /><h3 class="gt-card-title"><a href="${pub}/blog/${escapeHtml(r.slug)}">${escapeHtml(r.title)}</a></h3><p class="gt-small gt-muted">${escapeHtml(r.subtitle)}</p></article>`
    )
    .join("\n");

  return [
    `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg">`,
    `  <nav aria-label="Breadcrumb" class="gt-blog-breadcrumb"><a href="${pub}/">Home</a> / <a href="${pub}/blog">Engineering Blog</a> / <a href="${pub}/blog/topic/${escapeHtml(article.category)}">${escapeHtml(article.categoryLabel)}</a> / <span>Guide #${String(article.guideNumber).padStart(2, "0")}</span></nav>`,
    `  <header class="gt-blog-post-header gt-stack-md">`,
    `    <p class="gt-small gt-muted">Guide #${String(article.guideNumber).padStart(2, "0")} · ${escapeHtml(article.categoryLabel)} · ${article.readingTimeMinutes} min read · ${article.wordCount} words · Verified ${escapeHtml(article.updatedAt)}</p>`,
    `    <h1 class="gt-page-title gt-blog-h1">${escapeHtml(article.title)}</h1>`,
    `    <p class="gt-hero-sub">${escapeHtml(article.subtitle)}</p>`,
    `    <p class="gt-small">By <strong>${escapeHtml(article.author?.name || "GOOtester Android Release Engineering")}</strong> (${escapeHtml(article.author?.role || "Play Console Operations")})</p>`,
    `  </header>`,
    `  <figure class="gt-blog-figure"><img src="${escapeHtml(resolveArticlePngHeroSrc(article))}" alt="${escapeHtml(article.heroImage.alt)}" width="840" height="468" class="gt-blog-hero-img" /><figcaption class="gt-blog-figcaption">${escapeHtml(article.heroImage.caption)}</figcaption></figure>`,
    `  <section class="gt-blog-takeaways-box"><h2 class="gt-card-title">Executive Summary &amp; Citation-Ready Key Takeaways (TL;DR)</h2><ul class="gt-feature-list">${takeawaysHtml}</ul></section>`,
    `  <nav aria-label="Table of contents" class="gt-card"><h2 class="gt-card-title">Table of Contents</h2><ol>${tocHtml}</ol></nav>`,
    `  <article class="gt-blog-article gt-stack-lg">`,
    sectionsHtml,
    checklistHtml,
    faqHtml,
    `    <div class="gt-next-action-card"><div><h2 class="gt-card-title">Need 12 to 25 Real Consented Human Testers for 14 Consecutive Days?</h2><p class="gt-small gt-muted">One-time per-app pricing ($6 Basic · $12 Standard · $20 Premium). Service clock starts only after Play Console Google Group (testers@gootester.com) setup verification.</p></div><div><a href="${dash}/register?plan=standard" class="gt-cta-link gt-cta-primary">Start a 14-day campaign ($6–$20)</a> <a href="${pub}/pricing" class="gt-cta-link gt-cta-secondary">Compare plans</a></div></div>`,
    `  </article>`,
    `  <section class="gt-public-section"><h2 class="gt-section-title">Related Google Play Engineering Guides</h2><div class="gt-grid-3">${relatedHtml}</div></section>`,
    `</div></section>`
  ].join("\n");
}

export function buildPrerenderedBodyHtml(
  normPath,
  { publicOrigin = CANONICAL_PUBLIC_ORIGIN, dashboardOrigin = CANONICAL_DASHBOARD_ORIGIN } = {}
) {
  const normalized = normPath === "/index.html" ? "/" : normPath;
  const topicCat = normalized.startsWith("/blog/topic/")
    ? BLOG_CATEGORIES.find((c) => c.id === normalized.slice("/blog/topic/".length))
    : null;
  const blogArticle =
    !topicCat && normalized.startsWith("/blog/")
      ? getBlogArticleBySlug(normalized.slice("/blog/".length))
      : null;
  const toolItem = normalized.startsWith("/tools/")
    ? getToolBySlug(normalized.slice("/tools/".length))
    : null;
  const compareItem = normalized.startsWith("/compare/")
    ? getCompareGuideBySlug(normalized.slice("/compare/".length))
    : null;
  const frameworkItem = normalized.startsWith("/frameworks/")
    ? getFrameworkPlaybookBySlug(normalized.slice("/frameworks/".length))
    : null;
  const errorItem = normalized.startsWith("/errors/")
    ? getPlayConsoleErrorBySlug(normalized.slice("/errors/".length))
    : null;
  const declarationItem = normalized.startsWith("/declarations/")
    ? getDeclarationBySlug(normalized.slice("/declarations/".length))
    : null;
  const i18nGuideMatchBody = normalized.match(/^\/([a-z]{2})\/guides\/([a-z0-9-]+)$/);
  const i18nGuideItem = i18nGuideMatchBody
    ? getI18nPillarGuide(i18nGuideMatchBody[1], i18nGuideMatchBody[2])
    : null;

  const rootSlug = normalized.replace(/^\/+/, "");
  const bofuItem = getBofuSolutionBySlug(rootSlug);
  const i18nItem = getI18nHubByLang(rootSlug);
  const seo = PUBLIC_ROUTE_SEO[normalized];
  if (
    !seo &&
    !topicCat &&
    !blogArticle &&
    !toolItem &&
    !compareItem &&
    !frameworkItem &&
    !errorItem &&
    !declarationItem &&
    !i18nGuideItem &&
    !bofuItem &&
    !i18nItem
  ) {
    return "";
  }

  const pub = String(publicOrigin || CANONICAL_PUBLIC_ORIGIN).replace(/\/+$/, "");
  const dash = String(dashboardOrigin || CANONICAL_DASHBOARD_ORIGIN).replace(/\/+$/, "");

  const navHtml = [
    `<header class="gt-public-header">`,
    `  <div class="gt-container-public gt-public-header__inner">`,
    `    <a href="${pub}/"><strong>GOOtester</strong></a>`,
    `    <nav class="gt-public-nav" aria-label="Primary">`,
    `      <a href="${pub}/how-it-works" class="gt-public-nav__link">How It Works</a>`,
    `      <a href="${pub}/pricing" class="gt-public-nav__link">Pricing</a>`,
    `      <a href="${pub}/tools" class="gt-public-nav__link">Free Tools</a>`,
    `      <a href="${pub}/blog" class="gt-public-nav__link">Blog</a>`,
    `      <a href="${pub}/faq" class="gt-public-nav__link">FAQ</a>`,
    `      <a href="${pub}/support" class="gt-public-nav__link">Support</a>`,
    `    </nav>`,
    `    <div class="gt-public-header__actions">`,
    `      <a href="${dash}/login" class="gt-btn gt-btn--ghost gt-btn--sm">Log in</a>`,
    `      <a href="${dash}/register?plan=standard" class="gt-btn gt-btn--primary gt-btn--sm">Get started</a>`,
    `    </div>`,
    `  </div>`,
    `</header>`
  ].join("\n");

  const footerHtml = [
    `<footer class="gt-public-footer">`,
    `  <div class="gt-container-public">`,
    `    <p class="gt-small gt-muted">GOOtester — Independent Google Play Closed Testing Coordination (12 Testers for 14 Consecutive Days) for Android Developers. Not affiliated with Google LLC.</p>`,
    `    <nav aria-label="Footer links">`,
    `      <a href="${pub}/">Home</a> · `,
    `      <a href="${pub}/pricing">Per-App Pricing ($6 / $12 / $20)</a> · `,
    `      <a href="${pub}/how-it-works">How 14-Day Closed Testing Works</a> · `,
    `      <a href="${pub}/tools">Free Developer Tools (6)</a> · `,
    `      <a href="${pub}/compare">Models Compared</a> · `,
    `      <a href="${pub}/sample-reports">Sample Reports</a> · `,
    `      <a href="${pub}/blog">Engineering Blog (${BLOG_ARTICLES.length} Guides)</a> · `,
    `      <a href="${pub}/glossary">Glossary</a> · `,
    `      <a href="${pub}/faq">FAQ</a> · `,
    `      <a href="${pub}/vi">Tiếng Việt</a> · `,
    `      <a href="${pub}/pt">Português</a> · `,
    `      <a href="${pub}/es">Español</a> · `,
    `      <a href="${pub}/id">Indonesia</a> · `,
    `      <a href="${pub}/tr">Türkçe</a> · `,
    `      <a href="${pub}/blog/rss.xml">RSS</a> · `,
    `      <a href="${pub}/llms.txt">llms.txt</a>`,
    `    </nav>`,
    `  </div>`,
    `</footer>`
  ].join("\n");

  const faqListHtml = GEO_FAQ_ENTITIES.map(
    (f) =>
      `<article class="gt-card"><h3 class="gt-card-title">${escapeHtml(f.question)}</h3><p class="gt-muted">${escapeHtml(f.answer)}</p></article>`
  ).join("\n");

  const pricingCardsHtml = [
    `<div class="gt-grid-3">`,
    `  <article class="gt-plan-card">`,
    `    <h3 class="gt-card-title">Basic Plan — $6 USD / app (One-Time)</h3>`,
    `    <p class="gt-muted">12 consented human testers · 14 consecutive service days · Guided Google Play Console Google Group setup · Evidence-backed Production Access checklist.</p>`,
    `    <a href="${dash}/register?plan=basic" class="gt-cta-link gt-cta-secondary">Select Basic ($6)</a>`,
    `  </article>`,
    `  <article class="gt-plan-card">`,
    `    <h3 class="gt-card-title">Standard Plan — $12 USD / app (One-Time · Most Popular)</h3>`,
    `    <p class="gt-muted">15 consented human testers (extra dropout margin above Google's 12-tester baseline) · 14 service days + 2 buffer days (16-day coverage) · Release feedback tracking &amp; separate physical-device ADB QA.</p>`,
    `    <a href="${dash}/register?plan=standard" class="gt-cta-link gt-cta-primary">Select Standard ($12)</a>`,
    `  </article>`,
    `  <article class="gt-plan-card">`,
    `    <h3 class="gt-card-title">Premium Plan — $20 USD / app (One-Time)</h3>`,
    `    <p class="gt-muted">25 consented human testers · 21 extended service days + 3 buffer days (24-day coverage) · Multi-release feedback lineage · Priority Production Access preparation kit.</p>`,
    `    <a href="${dash}/register?plan=premium" class="gt-cta-link gt-cta-secondary">Select Premium ($20)</a>`,
    `  </article>`,
    `</div>`
  ].join("\n");

  const stepsHtml = [
    `<ol class="gt-stack-sm">`,
    `  <li><strong>1. Register your Android package ID:</strong> Paste your package name (applicationId) or import directly from build.gradle, AndroidManifest.xml, Expo app.json, Capacitor capacitor.config.json, or Flutter pubspec.yaml without sharing credentials.</li>`,
    `  <li><strong>2. Complete one-time per-app checkout ($6–$20 USD):</strong> Pay once via Dodo Payments. Campaign entitlements unlock after server-side webhook verification.</li>`,
    `  <li><strong>3. Configure Google Play Console Closed Testing:</strong> Add testers@gootester.com to your Closed Testing track in Google Play Console, select target countries, save changes, and submit your opt-in URL.</li>`,
    `  <li><strong>4. Recruit 12 to 25 real consented human testers:</strong> Your 14-day service clock starts only after Play Console setup is accepted and real human tester recruitment begins — never prematurely at checkout.</li>`,
    `  <li><strong>5. Track daily opt-ins, feedback &amp; separate physical-device QA:</strong> Monitor confirmed human opt-ins separately from automated physical Android device ADB diagnostics (RAM PSS, Jank %, Crash/ANR counts) and push updates via our Scoped CI API Bridge (/api/v1/ci/release).</li>`,
    `  <li><strong>6. Prepare &amp; submit your Production Access application:</strong> Export an evidence-backed report draft answering Google Play Console's 3 mandatory Production Access questions based on real observed testing records.</li>`,
    `</ol>`
  ].join("\n");

  let mainBody = "";
  if (normalized === "/") {
    const homeHubDirectoryHtml = [
      `<section class="gt-public-section"><div class="gt-container-public gt-stack-md">`,
      `  <h2 class="gt-section-title">Managed Consented Human Testing vs. Alternatives</h2>`,
      `  <div class="gt-table-region"><table class="gt-table">`,
      `    <thead><tr><th>Dimension</th><th>GOOtester ($6–$20 One-Time)</th><th>Test-for-Test Apps</th><th>Bot / Emulator Farms</th><th>DIY Friends / Reddit</th></tr></thead>`,
      `    <tbody>`,
      `      <tr><td>14-Day Continuity</td><td>12, 15, or 25 consented humans + up to 3 buffer days</td><td>High Day 4–9 uninstall churn</td><td>Synthetic accounts purged mid-window</td><td>1 dropout on Day 11 resets counter</td></tr>`,
      `      <tr><td>Physical ARM64 ADB QA</td><td>Included on Standard/Premium (strictly separated)</td><td>None</td><td>Dishonestly conflated as humans</td><td>Manual 1-phone testing only</td></tr>`,
      `      <tr><td>Play Console Security</td><td>Zero credentials shared (native Google Groups)</td><td>Public package exposure</td><td>Risky Play Integrity flags</td><td>Safe but slow manual follow-ups</td></tr>`,
      `    </tbody>`,
      `  </table></div>`,
      `  <h2 class="gt-section-title">Complete Google Play Closed Testing Knowledge, Stack &amp; Error Hubs</h2>`,
      `  <div class="gt-grid-3">`,
      `    <article class="gt-card"><h3>Topic Cluster Hubs</h3><ul>${BLOG_CATEGORIES.map(
        (c) => `<li><a href="${pub}/blog/topic/${escapeHtml(c.id)}">${escapeHtml(c.label)}</a></li>`
      ).join("")}</ul></article>`,
      `    <article class="gt-card"><h3>Free Developer Tools &amp; 12 Frameworks</h3><ul>${FREE_TOOLS_CATALOG.map(
        (t) => `<li><a href="${pub}/tools/${escapeHtml(t.slug)}">${escapeHtml(t.shortTitle)}</a></li>`
      ).join("")}${FRAMEWORK_PLAYBOOKS.slice(0, 6).map(
        (fw) => `<li><a href="${pub}/frameworks/${escapeHtml(fw.slug)}">${escapeHtml(fw.stackName)} Playbook</a></li>`
      ).join("")}<li><a href="${pub}/frameworks">All 12 Framework Playbooks (.aab)</a></li></ul></article>`,
      `    <article class="gt-card"><h3>Play Console Errors &amp; Solutions</h3><ul>${PLAY_CONSOLE_ERRORS.slice(0, 6).map(
        (er) => `<li><a href="${pub}/errors/${escapeHtml(er.slug)}">${escapeHtml(er.title)}</a></li>`
      ).join("")}${BOFU_SOLUTIONS_CATALOG.map(
        (s) => `<li><a href="${pub}${escapeHtml(s.canonicalPath)}">${escapeHtml(s.title)}</a></li>`
      ).join("")}<li><a href="${pub}/errors">All 12 Play Console Error Fixes</a></li><li><a href="${pub}/methodology">Provenance Methodology</a></li></ul></article>`,
      `  </div>`,
      `</div></section>`
    ].join("\n");

    mainBody = [
      `<section class="gt-public-hero"><div class="gt-container-public">`,
      `  <p class="gt-hero-eyebrow">Per-app Google Play Closed Testing for Indie Android &amp; AI Studio / Vibe-Coded Apps</p>`,
      `  <h1 class="gt-hero-h1">Google Play Closed Testing (12 Testers for 14 Days) — You build the app. We handle the testing.</h1>`,
      `  <p class="gt-hero-sub">${escapeHtml(seo.description)}</p>`,
      `  <img src="/assets/landing/hero-closed-testing-console.png" alt="GOOtester Android closed testing workflow with 12+ consented human testers and 14-day continuity" width="920" height="686" />`,
      `  <div class="gt-row"><a href="${dash}/register?plan=standard" class="gt-cta-link gt-cta-primary">Get started ($6–$20 / app)</a> <a href="${pub}/tools/closed-testing-timeline-calculator" class="gt-cta-link gt-cta-secondary">14-Day Timeline Calculator</a> <a href="${pub}/how-it-works" class="gt-cta-link gt-cta-secondary">See how it works</a></div>`,
      `</div></section>`,
      `<section class="gt-public-section"><div class="gt-container-public">`,
      `  <h2 class="gt-section-title">Why Independent Android Developers &amp; Vibe Coders Choose GOOtester</h2>`,
      `  <p class="gt-muted">Google Play requires personal developer accounts created after November 13, 2023 to complete a closed test with at least 12 testers continuously opted-in for 14 consecutive days (updated from the former 20-tester requirement in December 2024). GOOtester coordinates real consented human testers, keeps automated physical-device ARM64 ADB QA strictly separate, and never asks for your Play Console login.</p>`,
      `  <div class="gt-grid-3">`,
      `    <article class="gt-card"><img src="/assets/landing/pillar-human-testers.png" alt="12 to 25 consented human Android testers" width="840" height="564" loading="lazy" /><h3>12–25 Real Consented Human Testers</h3></article>`,
      `    <article class="gt-card"><img src="/assets/landing/pillar-physical-adb-qa.png" alt="Physical ARM64 Android ADB diagnostics" width="840" height="564" loading="lazy" /><h3>Separate Physical-Device ARM64 ADB QA</h3></article>`,
      `    <article class="gt-card"><img src="/assets/landing/pillar-production-kit.png" alt="Multi-release Production Access evidence dossier" width="840" height="564" loading="lazy" /><h3>Multi-Release Production Access Kit</h3></article>`,
      `  </div>`,
      `  ${pricingCardsHtml}`,
      `</div></section>`,
      `<section class="gt-public-section"><div class="gt-container-public">`,
      `  <h2 class="gt-section-title">How 14-Day Google Play Closed Testing Works</h2>`,
      `  ${stepsHtml}`,
      `</div></section>`,
      `<section class="gt-public-section"><div class="gt-container-public">`,
      `  <h2 class="gt-section-title">Frequently Asked Questions &amp; Rejection Recovery</h2>`,
      `  ${faqListHtml}`,
      `</div></section>`,
      homeHubDirectoryHtml
    ].join("\n");
  } else if (normalized === "/pricing") {
    mainBody = [
      `<section class="gt-public-section"><div class="gt-container-public">`,
      `  <h1 class="gt-hero-h1">Simple One-Time Per-App Pricing for Google Play Closed Testing</h1>`,
      `  <p class="gt-hero-sub">${escapeHtml(seo.description)}</p>`,
      `  ${pricingCardsHtml}`,
      `  <h2 class="gt-section-title">What Every GOOtester Plan Includes</h2>`,
      `  <p class="gt-muted">Service clock starts only after Play Console Google Group (testers@gootester.com) setup is verified. Assigned tester slots, confirmed human opt-ins, and automated physical-device ADB QA runs are tracked in separate panels with zero fabricated counters.</p>`,
      `</div></section>`
    ].join("\n");
  } else if (normalized === "/how-it-works") {
    mainBody = [
      `<section class="gt-public-section"><div class="gt-container-public">`,
      `  <h1 class="gt-hero-h1">How 14-Day Google Play Closed Testing Works with GOOtester</h1>`,
      `  <p class="gt-hero-sub">${escapeHtml(seo.description)}</p>`,
      `  ${stepsHtml}`,
      `  <h2 class="gt-section-title">AI Studio, Capacitor, Expo (React Native) &amp; Flutter Bundle Guide</h2>`,
      `  <p class="gt-muted">We NEVER ask for your Google Play Console login, 2FA codes, or signing keystores. Build your signed .aab using Expo EAS, Flutter, Capacitor, or Gradle, upload to your Play Console Closed Testing track, and sync releases automatically via our Scoped CI API Bridge (POST /api/v1/ci/release).</p>`,
      `</div></section>`
    ].join("\n");
  } else if (normalized === "/faq") {
    mainBody = [
      `<section class="gt-public-section"><div class="gt-container-public">`,
      `  <h1 class="gt-hero-h1">Frequently Asked Questions — Google Play 12 Testers for 14 Days</h1>`,
      `  <p class="gt-hero-sub">${escapeHtml(seo.description)}</p>`,
      `  ${faqListHtml}`,
      `</div></section>`
    ].join("\n");
  } else if (normalized === "/blog") {
    const blogIndexCardsHtml = BLOG_ARTICLES.map(
      (art) =>
        `<article class="gt-plan-card"><img src="${escapeHtml(art.heroImage.src)}" alt="${escapeHtml(art.heroImage.alt)}" width="800" height="450" loading="lazy" class="gt-blog-card-img" /><p class="gt-small gt-muted">Guide #${String(art.guideNumber).padStart(2, "0")} · ${escapeHtml(art.categoryLabel)} · ${art.readingTimeMinutes} min read · ${art.wordCount} words</p><h3 class="gt-card-title"><a href="${pub}/blog/${escapeHtml(art.slug)}">${escapeHtml(art.title)}</a></h3><p class="gt-small gt-muted">${escapeHtml(art.subtitle)}</p><a href="${pub}/blog/${escapeHtml(art.slug)}" class="gt-cta-link gt-cta-secondary">Read complete guide</a></article>`
    ).join("\n");
    const clusterSectionsHtml = BLOG_CATEGORIES.map((cat) => {
      const catLinks = BLOG_ARTICLES.filter((a) => a.category === cat.id)
        .map(
          (a) =>
            `<li><a href="${pub}/blog/${escapeHtml(a.slug)}">#${String(a.guideNumber).padStart(2, "0")} ${escapeHtml(a.title)}</a> (${a.wordCount} words)</li>`
        )
        .join("\n");
      return `<section class="gt-card"><h2>${escapeHtml(cat.label)}</h2><p class="gt-muted">${escapeHtml(cat.description)}</p><ul>${catLinks}</ul></section>`;
    }).join("\n");
    mainBody = [
      `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg">`,
      `  <p class="gt-hero-eyebrow">${BLOG_ARTICLES.length} In-Depth Engineering Guides · 2026 Google Play Closed Testing Mandate</p>`,
      `  <h1 class="gt-hero-h1">Google Play Closed Testing &amp; Android Release Engineering Hub</h1>`,
      `  <p class="gt-hero-sub">${escapeHtml(seo.description)}</p>`,
      `  <div class="gt-grid-2">${clusterSectionsHtml}</div>`,
      `  <h2 class="gt-section-title">All ${BLOG_ARTICLES.length} Google Play Closed Testing &amp; Android QA Guides</h2>`,
      `  <div class="gt-grid-3">${blogIndexCardsHtml}</div>`,
      `</div></section>`
    ].join("\n");
  } else if (topicCat) {
    const clusterCards = BLOG_ARTICLES.filter((a) => a.category === topicCat.id)
      .map(
        (a) =>
          `<article class="gt-plan-card"><h2 class="gt-card-title"><a href="${pub}/blog/${escapeHtml(a.slug)}">${escapeHtml(a.title)}</a></h2><p class="gt-small gt-muted">${escapeHtml(a.subtitle)}</p></article>`
      )
      .join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 class="gt-page-title">${escapeHtml(topicCat.label)}</h1><p class="gt-hero-sub">${escapeHtml(topicCat.description)}</p><div class="gt-grid-3">${clusterCards}</div></div></section>`;
  } else if (blogArticle) {
    mainBody = renderPrerenderedBlogArticleHtml(blogArticle, { pub, dash });
  } else if (normalized === "/frameworks") {
    const fwCards = FRAMEWORK_PLAYBOOKS.map(
      (fw) =>
        `<article class="gt-plan-card"><h2 class="gt-card-title"><a href="${pub}/frameworks/${escapeHtml(fw.slug)}">${escapeHtml(fw.stackName)}</a></h2><p class="gt-small gt-muted">${escapeHtml(fw.subtitle)}</p></article>`
    ).join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 class="gt-hero-h1">${escapeHtml(seo.title)}</h1><p class="gt-hero-sub">${escapeHtml(seo.description)}</p><div class="gt-grid-3">${fwCards}</div></div></section>`;
  } else if (frameworkItem) {
    const secs = (frameworkItem.sections || [])
      .map(
        (sec) =>
          `<section class="gt-card"><h2>${escapeHtml(sec.heading)}</h2>${(sec.paragraphs || [])
            .map((p) => `<p>${escapeHtml(p)}</p>`)
            .join("\n")}</section>`
      )
      .join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 class="gt-page-title">${escapeHtml(frameworkItem.title)}</h1><p class="gt-hero-sub">${escapeHtml(frameworkItem.subtitle)}</p><pre class="gt-code-pre"><code>${escapeHtml(frameworkItem.buildCommand)}</code></pre><pre class="gt-code-pre"><code>${escapeHtml(frameworkItem.configSnippet?.code || "")}</code></pre>${secs}</div></section>`;
  } else if (normalized === "/errors") {
    const errCards = PLAY_CONSOLE_ERRORS.map(
      (e) =>
        `<article class="gt-plan-card"><h2 class="gt-card-title"><a href="${pub}/errors/${escapeHtml(e.slug)}">${escapeHtml(e.title)}</a></h2><pre class="gt-code-pre"><code>${escapeHtml(e.errorBannerText)}</code></pre><p class="gt-small gt-muted">${escapeHtml(e.subtitle)}</p></article>`
    ).join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 class="gt-hero-h1">${escapeHtml(seo.title)}</h1><p class="gt-hero-sub">${escapeHtml(seo.description)}</p><div class="gt-grid-2">${errCards}</div></div></section>`;
  } else if (errorItem) {
    const steps = (errorItem.fixSteps || [])
      .map((s) => `<li><strong>${escapeHtml(s.title)}:</strong> ${escapeHtml(s.detail)}</li>`)
      .join("\n");
    const secs = (errorItem.sections || [])
      .map(
        (sec) =>
          `<section class="gt-card"><h2>${escapeHtml(sec.heading)}</h2>${(sec.paragraphs || [])
            .map((p) => `<p>${escapeHtml(p)}</p>`)
            .join("\n")}</section>`
      )
      .join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 class="gt-page-title">${escapeHtml(errorItem.title)}</h1><pre class="gt-code-pre"><code>${escapeHtml(errorItem.errorBannerText)}</code></pre><ol>${steps}</ol>${secs}</div></section>`;
  } else if (normalized === "/declarations") {
    const declCards = APP_CONTENT_DECLARATIONS.map(
      (d) =>
        `<article class="gt-plan-card"><h2 class="gt-card-title"><a href="${pub}${escapeHtml(d.canonicalPath)}">${escapeHtml(d.title)}</a></h2><p class="gt-small gt-mono">${escapeHtml(d.consoleLocation)}</p><p class="gt-small gt-muted">${escapeHtml(d.subtitle)}</p></article>`
    ).join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 class="gt-hero-h1">${escapeHtml(seo.title)}</h1><p class="gt-hero-sub">${escapeHtml(seo.description)}</p><div class="gt-grid-2">${declCards}</div></div></section>`;
  } else if (declarationItem) {
    const steps = (declarationItem.stepByStepAnswers || [])
      .map((s) => `<li><strong>${escapeHtml(s.title)}:</strong> ${escapeHtml(s.detail)}</li>`)
      .join("\n");
    const secs = (declarationItem.sections || [])
      .map(
        (sec) =>
          `<section class="gt-card"><h2>${escapeHtml(sec.heading)}</h2>${(sec.paragraphs || [])
            .map((p) => `<p>${escapeHtml(p)}</p>`)
            .join("\n")}</section>`
      )
      .join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 class="gt-page-title">${escapeHtml(declarationItem.title)}</h1><aside class="gt-card"><strong>Direct Answer Summary:</strong> ${escapeHtml(declarationItem.directAnswer)}</aside><p class="gt-mono">${escapeHtml(declarationItem.consoleLocation)}</p><ol>${steps}</ol>${secs}</div></section>`;
  } else if (normalized === "/methodology") {
    const pillarsHtml = METHODOLOGY_PILLARS.map(
      (mp) =>
        `<section id="${escapeHtml(mp.id)}" class="gt-card"><h2>${escapeHtml(mp.heading)}</h2><p>${escapeHtml(mp.summary)}</p>${(
          mp.paragraphs || []
        )
          .map((p) => `<p>${escapeHtml(p)}</p>`)
          .join("\n")}</section>`
    ).join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 class="gt-hero-h1">${escapeHtml(seo.title)}</h1><p class="gt-hero-sub">${escapeHtml(seo.description)}</p>${pillarsHtml}</div></section>`;
  } else if (normalized === "/tools") {
    const toolsHtml = FREE_TOOLS_CATALOG.map(
      (t) =>
        `<article class="gt-plan-card"><h2 class="gt-card-title"><a href="${pub}/tools/${escapeHtml(t.slug)}">${escapeHtml(t.title)}</a></h2><p class="gt-small gt-muted">${escapeHtml(t.subtitle)}</p><a href="${pub}/tools/${escapeHtml(t.slug)}" class="gt-cta-link gt-cta-primary">Open free tool</a></article>`
    ).join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 class="gt-hero-h1">Free Google Play Closed Testing Developer Tools</h1><p class="gt-hero-sub">${escapeHtml(seo.description)}</p><div class="gt-grid-3">${toolsHtml}</div></div></section>`;
  } else if (toolItem) {
    const stepsList = (toolItem.howToSteps || [])
      .map((s) => `<li><strong>${escapeHtml(s.title)}:</strong> ${escapeHtml(s.detail)}</li>`)
      .join("\n");
    const docsList = (toolItem.guideSections || [])
      .map(
        (sec) =>
          `<section class="gt-card"><h2>${escapeHtml(sec.heading)}</h2>${(sec.paragraphs || [])
            .map((p) => `<p>${escapeHtml(p)}</p>`)
            .join("\n")}</section>`
      )
      .join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 class="gt-page-title">${escapeHtml(toolItem.title)}</h1><p class="gt-hero-sub">${escapeHtml(toolItem.subtitle)}</p><section class="gt-card"><h2>How to Use</h2><ol>${stepsList}</ol></section>${docsList}</div></section>`;
  } else if (normalized === "/compare") {
    const compCards = COMPARE_GUIDES_CATALOG.map(
      (c) =>
        `<article class="gt-plan-card"><h2 class="gt-card-title"><a href="${pub}/compare/${escapeHtml(c.slug)}">${escapeHtml(c.title)}</a></h2><p class="gt-small gt-muted">${escapeHtml(c.subtitle)}</p><a href="${pub}/compare/${escapeHtml(c.slug)}" class="gt-cta-link gt-cta-secondary">View comparison matrix</a></article>`
    ).join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 class="gt-hero-h1">Google Play Closed Testing Models Compared</h1><p class="gt-hero-sub">${escapeHtml(seo.description)}</p><div class="gt-grid-2">${compCards}</div></div></section>`;
  } else if (compareItem) {
    const matrixTable = `<div class="gt-table-region"><table class="gt-table"><thead><tr>${(
      compareItem.matrix?.headers || []
    )
      .map((h) => `<th>${escapeHtml(h)}</th>`)
      .join("")}</tr></thead><tbody>${(compareItem.matrix?.rows || [])
      .map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`)
      .join("\n")}</tbody></table></div>`;
    const secs = (compareItem.sections || [])
      .map(
        (sec) =>
          `<section class="gt-card"><h2>${escapeHtml(sec.heading)}</h2>${(sec.paragraphs || [])
            .map((p) => `<p>${escapeHtml(p)}</p>`)
            .join("\n")}</section>`
      )
      .join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 class="gt-page-title">${escapeHtml(compareItem.title)}</h1><p class="gt-hero-sub">${escapeHtml(compareItem.subtitle)}</p><aside class="gt-blog-takeaways-box"><p>${escapeHtml(compareItem.verdictSummary)}</p></aside>${matrixTable}${secs}</div></section>`;
  } else if (normalized === "/integrations") {
    mainBody = [
      `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg">`,
      `  <h1 class="gt-hero-h1">Android Closed Testing CI/CD &amp; Official GitHub Action</h1>`,
      `  <p class="gt-hero-sub">${escapeHtml(seo.description)}</p>`,
      `  <img src="/assets/landing/hub-cicd-integrations-3d.png" alt="GOOtester CI/CD GitHub Action pipeline for Android App Bundles" width="840" height="468" />`,
      `  <p>Open-source repository: <a href="${GITHUB_ACTION_REPO_URL}">${GITHUB_ACTION_REPO_URL}</a> (<code>uses: nghi25211dd1488/gootester-ci-release-action@v1</code>).</p>`,
      `  <p class="gt-muted">Syncs <code>versionCode</code>, <code>versionName</code>, and deterministic 64-character <code>SHA-256</code> bundle digests via <code>POST ${pub}/api/v1/ci/release</code> and queries 14-day continuity via <code>GET ${pub}/api/v1/ci/status</code>.</p>`,
      `</div></section>`
    ].join("\n");
  } else if (normalized === "/sample-reports") {
    const bps = SAMPLE_REPORTS_BLUEPRINTS.map(
      (bp) =>
        `<section id="${escapeHtml(bp.id)}" class="gt-card"><h2>${escapeHtml(bp.title)} (${escapeHtml(bp.badge)})</h2><p>${escapeHtml(bp.summary)}</p><pre class="gt-code-pre"><code>${escapeHtml(bp.sampleJsonOrText)}</code></pre></section>`
    ).join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 class="gt-hero-h1">Sample Closed Testing &amp; Evidence Report Blueprints</h1><p class="gt-hero-sub">${escapeHtml(seo.description)}</p>${bps}</div></section>`;
  } else if (normalized === "/glossary") {
    const terms = GLOSSARY_TERMS.map(
      (g) =>
        `<article id="${escapeHtml(g.slug)}" class="gt-card"><h2 class="gt-card-title">${escapeHtml(g.term)}</h2><p><strong>${escapeHtml(g.shortDefinition)}</strong></p><p class="gt-small gt-muted">${escapeHtml(g.technicalDetail)}</p></article>`
    ).join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 class="gt-hero-h1">Google Play Closed Testing &amp; Android QA Glossary</h1><p class="gt-hero-sub">${escapeHtml(seo.description)}</p><div class="gt-grid-2">${terms}</div></div></section>`;
  } else if (bofuItem) {
    const secs = (bofuItem.sections || [])
      .map(
        (sec) =>
          `<section class="gt-card"><h2>${escapeHtml(sec.heading)}</h2>${(sec.paragraphs || [])
            .map((p) => `<p>${escapeHtml(p)}</p>`)
            .join("\n")}</section>`
      )
      .join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><p class="gt-hero-eyebrow">${escapeHtml(bofuItem.eyebrow)}</p><h1 class="gt-hero-h1">${escapeHtml(bofuItem.title)}</h1><p class="gt-hero-sub">${escapeHtml(bofuItem.subtitle)}</p>${pricingCardsHtml}${secs}</div></section>`;
  } else if (normalized === "/benchmarks/google-play-closed-testing-2026") {
    const renderBenchTbl = (tbl) =>
      `<section class="gt-card"><h2>${escapeHtml(tbl.caption)}</h2><table class="gt-table"><thead><tr>${(tbl.headers || [])
        .map((h) => `<th>${escapeHtml(h)}</th>`)
        .join("")}</tr></thead><tbody>${(tbl.rows || [])
        .map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`)
        .join("")}</tbody></table></section>`;
    const secsHtml = (BENCHMARK_2026_DATASET.sections || [])
      .map(
        (s) =>
          `<section class="gt-card"><h2>${escapeHtml(s.heading)}</h2>${(s.paragraphs || [])
            .map((p) => `<p>${escapeHtml(p)}</p>`)
            .join("")}</section>`
      )
      .join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 class="gt-hero-h1">${escapeHtml(BENCHMARK_2026_DATASET.title)}</h1><p class="gt-hero-sub">${escapeHtml(BENCHMARK_2026_DATASET.subtitle)}</p><aside class="gt-card"><strong>Direct Answer Summary:</strong> ${escapeHtml(BENCHMARK_2026_DATASET.directAnswer)}</aside><p class="gt-muted">${escapeHtml(BENCHMARK_2026_DATASET.methodologyNote)}</p>${renderBenchTbl(BENCHMARK_2026_DATASET.binomialDropoutTable)}${renderBenchTbl(BENCHMARK_2026_DATASET.policyTimelineTable)}${renderBenchTbl(BENCHMARK_2026_DATASET.androidVitalsThresholdsTable)}${secsHtml}</div></section>`;
  } else if (i18nGuideItem) {
    const secsHtml = (i18nGuideItem.sections || [])
      .map(
        (s) =>
          `<section class="gt-card"><h2>${escapeHtml(s.heading)}</h2>${(s.paragraphs || [])
            .map((p) => `<p>${escapeHtml(p)}</p>`)
            .join("")}<ul>${(s.bullets || []).map((b) => `<li>${escapeHtml(b)}</li>`).join("")}</ul></section>`
      )
      .join("\n");
    const faqsHtml = (i18nGuideItem.faqs || [])
      .map((f) => `<article class="gt-card"><h3>${escapeHtml(f.question)}</h3><p>${escapeHtml(f.answer)}</p></article>`)
      .join("\n");
    mainBody = `<article class="gt-public-hero" lang="${escapeHtml(i18nGuideItem.langCode)}"><div class="gt-container-public gt-stack-lg"><h1 class="gt-hero-h1">${escapeHtml(i18nGuideItem.title)}</h1><p class="gt-hero-sub">${escapeHtml(i18nGuideItem.subtitle)}</p><aside class="gt-card"><p>${escapeHtml(i18nGuideItem.directAnswer)}</p></aside>${secsHtml}<section>${faqsHtml}</section><p><a href="${pub}/${escapeHtml(i18nGuideItem.langCode)}">${escapeHtml(i18nGuideItem.backToHubLabel)}</a> · <a href="${pub}${escapeHtml(i18nGuideItem.englishCanonicalEquivalent)}">English Guide</a></p></div></article>`;
  } else if (i18nItem) {
    const plansHtml = (i18nItem.plans || [])
      .map(
        (pl) =>
          `<article class="gt-plan-card"><h3 class="gt-card-title">${escapeHtml(pl.name)} — ${escapeHtml(pl.priceUsd)}</h3><p>${escapeHtml(pl.summary)}</p><a href="${dash}/register?plan=${escapeHtml(pl.tier)}" class="gt-cta-link gt-cta-primary">${escapeHtml(pl.ctaLabel)}</a></article>`
      )
      .join("\n");
    const guidesListHtml = getI18nGuidesByLang(i18nItem.langCode)
      .map(
        (g) =>
          `<li><a href="${pub}${escapeHtml(g.canonicalPath)}">${escapeHtml(g.title)}</a> — ${escapeHtml(g.subtitle)}</li>`
      )
      .join("\n");
    const faqsHtml = (i18nItem.faqs || [])
      .map((f) => `<article class="gt-card"><h3>${escapeHtml(f.question)}</h3><p>${escapeHtml(f.answer)}</p></article>`)
      .join("\n");
    mainBody = `<section class="gt-public-hero" lang="${escapeHtml(i18nItem.langCode)}"><div class="gt-container-public gt-stack-lg"><p class="gt-hero-eyebrow">${escapeHtml(i18nItem.eyebrow)}</p><h1 class="gt-hero-h1">${escapeHtml(i18nItem.heroTitle)}</h1><p class="gt-hero-sub">${escapeHtml(i18nItem.heroSubtitle)}</p><ul>${guidesListHtml}</ul><div class="gt-grid-3">${plansHtml}</div><section><h2>${escapeHtml(i18nItem.faqsHeading)}</h2>${faqsHtml}</section></div></section>`;
  } else {
    mainBody = [
      `<section class="gt-public-section"><div class="gt-container-public">`,
      `  <h1 class="gt-hero-h1">${escapeHtml(seo.title)}</h1>`,
      `  <p class="gt-hero-sub">${escapeHtml(seo.description)}</p>`,
      `  <p class="gt-muted">Contact GOOtester operations at support@gootester.com or sign in at <a href="${dash}/login">${dash}/login</a> to manage your Android closed testing campaign.</p>`,
      `</div></section>`
    ].join("\n");
  }

  return `${navHtml}\n<main id="main-content">${mainBody}</main>\n${footerHtml}`;
}

export function injectSeoHead(html, { normPath = "/", env = {}, hostInfo = {}, noIndex = false } = {}) {
  if (typeof html !== "string" || !html.includes("</head>")) {
    return html;
  }

  const { publicOrigin, dashboardOrigin } = resolveCanonicalOrigins(env);
  const seo = getSeoMetaForPath(normPath, { hostInfo, noIndex });
  const effectiveNoIndex = Boolean(noIndex || seo.noIndex || hostInfo.isDashboardHost || hostInfo.isAdminHost);
  const canonicalUrl =
    !effectiveNoIndex && seo.canonicalPath
      ? `${publicOrigin}${seo.canonicalPath === "/" ? "/" : seo.canonicalPath}`
      : null;
  const ogImageUrl = `${publicOrigin}${seo.ogImagePath || "/assets/og/og-default.png"}`;
  const gscToken = String(env?.GSC_VERIFICATION_TOKEN || DEFAULT_GSC_VERIFICATION_TOKEN).trim();
  const pageLang = seo.langCode || "en";
  const ogLocale = seo.ogLocale || "en_US";

  const safeTitle = escapeHtml(seo.title);
  const safeDesc = escapeHtml(seo.description);
  const safeOgType = escapeHtml(seo.ogType || "website");
  const safeOgImage = escapeHtml(ogImageUrl);

  const ogTitleRe = /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i;
  const ogDescRe = /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i;
  const ogTypeRe = /<meta\s+property="og:type"\s+content="[^"]*"\s*\/?>/i;
  const ogImageRe = /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i;
  const hadOgTitle = ogTitleRe.test(html);
  const hadOgDesc = ogDescRe.test(html);
  const hadOgType = ogTypeRe.test(html);
  const hadOgImage = ogImageRe.test(html);

  let transformed = html
    .replace(/<html\s+lang="[^"]*"/i, `<html lang="${escapeHtml(pageLang)}"`)
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`)
    .replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i, `<meta name="description" content="${safeDesc}" />`)
    .replace(ogTitleRe, `<meta property="og:title" content="${safeTitle}" />`)
    .replace(ogDescRe, `<meta property="og:description" content="${safeDesc}" />`)
    .replace(ogTypeRe, `<meta property="og:type" content="${safeOgType}" />`)
    .replace(ogImageRe, `<meta property="og:image" content="${safeOgImage}" />`);

  const extraTags = [];
  if (!hadOgTitle) extraTags.push(`    <meta property="og:title" content="${safeTitle}" />`);
  if (!hadOgDesc) extraTags.push(`    <meta property="og:description" content="${safeDesc}" />`);
  if (!hadOgType) extraTags.push(`    <meta property="og:type" content="${safeOgType}" />`);
  if (!hadOgImage) extraTags.push(`    <meta property="og:image" content="${safeOgImage}" />`);
  const robotsContent = effectiveNoIndex
    ? "noindex, nofollow"
    : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";
  extraTags.push(`    <meta name="robots" content="${robotsContent}" />`);

  if (gscToken) {
    extraTags.push(`    <meta name="google-site-verification" content="${escapeHtml(gscToken)}" />`);
  }

  if (canonicalUrl) {
    const safeCanonical = escapeHtml(canonicalUrl);
    extraTags.push(`    <link rel="canonical" href="${safeCanonical}" />`);
    const isRootOrLocalizedLanding =
      normPath === "/" || normPath === "/index.html" || Boolean(seo.isI18nHub);
    const pillarHreflangCluster = getPillarTopicHreflangCluster(normPath);
    if (isRootOrLocalizedLanding) {
      for (const hl of SUPPORTED_HREFLANG_HUBS) {
        const hlUrl = `${publicOrigin}${hl.path === "/" ? "/" : hl.path}`;
        extraTags.push(
          `    <link rel="alternate" hreflang="${escapeHtml(hl.hreflang)}" href="${escapeHtml(hlUrl)}" />`
        );
      }
    } else if (pillarHreflangCluster) {
      for (const hl of pillarHreflangCluster) {
        const hlUrl = `${publicOrigin}${hl.path}`;
        extraTags.push(
          `    <link rel="alternate" hreflang="${escapeHtml(hl.hreflang)}" href="${escapeHtml(hlUrl)}" />`
        );
      }
    } else {
      extraTags.push(`    <link rel="alternate" hreflang="en" href="${safeCanonical}" />`);
      extraTags.push(`    <link rel="alternate" hreflang="x-default" href="${safeCanonical}" />`);
    }
    extraTags.push(
      `    <link rel="alternate" type="application/rss+xml" title="GOOtester Engineering Blog RSS" href="${escapeHtml(publicOrigin)}/blog/rss.xml" />`
    );
    extraTags.push(`    <link rel="alternate" type="text/plain" title="LLMs Context" href="${escapeHtml(publicOrigin)}/llms.txt" />`);
    if (seo.markdownMirrorPath) {
      extraTags.push(
        `    <link rel="alternate" type="text/markdown" title="Markdown Mirror" href="${escapeHtml(publicOrigin)}${escapeHtml(seo.markdownMirrorPath)}" />`
      );
    }
    extraTags.push(`    <meta property="og:url" content="${safeCanonical}" />`);
  }

  extraTags.push(`    <meta property="og:site_name" content="GOOtester" />`);
  extraTags.push(`    <meta property="og:locale" content="${escapeHtml(ogLocale)}" />`);
  extraTags.push(`    <meta property="og:image:type" content="image/png" />`);
  extraTags.push(`    <meta property="og:image:width" content="1200" />`);
  extraTags.push(`    <meta property="og:image:height" content="630" />`);
  extraTags.push(`    <meta property="og:image:alt" content="${safeTitle}" />`);
  if (seo.isBlogArticle) {
    if (seo.publishedAt) {
      extraTags.push(`    <meta property="article:published_time" content="${escapeHtml(seo.publishedAt)}" />`);
    }
    if (seo.updatedAt) {
      extraTags.push(`    <meta property="article:modified_time" content="${escapeHtml(seo.updatedAt)}" />`);
    }
    if (seo.articleSection) {
      extraTags.push(`    <meta property="article:section" content="${escapeHtml(seo.articleSection)}" />`);
    }
  }
  extraTags.push(`    <meta name="twitter:card" content="summary_large_image" />`);
  extraTags.push(`    <meta name="twitter:title" content="${safeTitle}" />`);
  extraTags.push(`    <meta name="twitter:description" content="${safeDesc}" />`);
  extraTags.push(`    <meta name="twitter:image" content="${safeOgImage}" />`);

  if (!effectiveNoIndex && (normPath === "/" || normPath === "/index.html")) {
    extraTags.push(
      `    <link rel="preload" as="image" href="/assets/landing/hero-closed-testing-console.png" type="image/png" fetchpriority="high" />`
    );
  }

  if (!effectiveNoIndex) {
    const jsonLd = buildStructuredDataForRoute(normPath, publicOrigin);
    if (jsonLd) {
      const safeJsonLd = JSON.stringify(jsonLd).replace(/</g, "\\u003c");
      extraTags.push(`    <script type="application/ld+json">${safeJsonLd}</script>`);
    }
  }

  transformed = transformed.replace("</head>", `${extraTags.join("\n")}\n  </head>`);

  if (!effectiveNoIndex) {
    if (transformed.includes('<div id="root"></div>')) {
      const prerenderedBody = buildPrerenderedBodyHtml(normPath, { publicOrigin, dashboardOrigin });
      if (prerenderedBody) {
        transformed = transformed.replace('<div id="root"></div>', `<div id="root">${prerenderedBody}</div>`);
      }
    } else if (normPath !== "/" && normPath !== "/index.html") {
      // Fallback HTML shell (e.g., public/index.html when dist/v12b-app.html is absent) must still emit
      // the route's authoritative Edge SSR body rather than returning the legacy homepage markup.
      const prerenderedBody = buildPrerenderedBodyHtml(normPath, { publicOrigin, dashboardOrigin });
      if (prerenderedBody) {
        if (/<main\b[^>]*>[\s\S]*?<\/main>/i.test(transformed)) {
          transformed = transformed.replace(/<main\b[^>]*>[\s\S]*?<\/main>/i, `<div id="root">${prerenderedBody}</div>`);
        } else if (transformed.includes("</body>")) {
          transformed = transformed.replace("</body>", `<div id="root">${prerenderedBody}</div>\n</body>`);
        }
      }
    }
  }

  return transformed;
}

export function buildLlmsTxt({
  publicOrigin = CANONICAL_PUBLIC_ORIGIN,
  dashboardOrigin = CANONICAL_DASHBOARD_ORIGIN
} = {}) {
  const pub = String(publicOrigin || CANONICAL_PUBLIC_ORIGIN).replace(/\/+$/, "");
  const dash = String(dashboardOrigin || CANONICAL_DASHBOARD_ORIGIN).replace(/\/+$/, "");
  return [
    "# GOOtester — Google Play Closed Testing (12 Testers for 14 Days) & Android QA Platform",
    "",
    "> GOOtester (https://gootester.com) is an independent, per-app Google Play Closed Testing coordination and physical-device Android QA platform for independent developers, solo founders, and vibe coders (Google AI Studio, Cursor, Claude Code, Expo/React Native, Flutter, Capacitor, Native Android). It helps developers satisfy Google Play's mandatory 12 testers continuously opted-in for 14 consecutive days requirement (formerly 20 testers prior to December 2024) without sharing Google Play Console login credentials.",
    "",
    "## Citation-Ready Facts & Pricing",
    "- **Pricing Model**: One-time USD payment per Android app campaign via Dodo Payments (zero recurring subscriptions).",
    "- **Basic Plan ($6.00 USD / app)**: 12 consented human testers · 14 consecutive service days · 0 buffer days · Play Console setup validation & Production Access checklist.",
    "- **Standard Plan ($12.00 USD / app · Recommended)**: 15 consented human testers (extra dropout margin) · 14 consecutive service days + 2 buffer days (16-day total window) · Release feedback tracking & supplemental physical-device ADB QA.",
    "- **Premium Plan ($20.00 USD / app)**: 25 consented human testers · 21 consecutive service days + 3 buffer days (24-day total window) · Multi-release feedback lineage & priority Production Access preparation kit.",
    "- **Service Clock Integrity**: The 14-day service clock NEVER starts at checkout; it begins only after Play Console Closed Testing Google Group (`testers@gootester.com`) setup is verified and real tester recruitment starts.",
    "- **Strict Metric Separation**: Assigned tester capacity, confirmed human opt-ins, and automated physical-device ADB QA runs (RAM PSS, Jank %, Crash/ANR counts) are tracked in separate panels and never conflated.",
    "- **Account Safety**: Developers NEVER share Google Play Console passwords, 2FA codes, service account keys, or signing keystores.",
    "",
    "## Core Public Pages & Interactive Tools",
    `- [Home — Google Play Closed Testing Coordination](${pub}/): Overview of 12-tester / 14-day workflow, pricing, and evidence transparency.`,
    `- [Per-App Pricing & Live Tester Capacity](${pub}/pricing): Live USD pricing ($6 Basic, $12 Standard, $20 Premium) and real-time consented human tester supply.`,
    `- [How 14-Day Closed Testing Works & Bundle Guide](${pub}/how-it-works): 6-step process plus build guides for Google AI Studio, Capacitor, Expo, Flutter, and Gradle.`,
    `- [Free Developer Tools Hub (${FREE_TOOLS_CATALOG.length} Utilities)](${pub}/tools): Timeline calculator, privacy policy & data deletion generator, Data Safety SDK mapper, assetlinks.json builder, app-ads.txt validator, and API 35/16KB auditor.`,
    `- [2026 Google Play Closed Testing Benchmark Dataset](${pub}/benchmarks/google-play-closed-testing-2026) ([Markdown](${pub}/benchmarks/google-play-closed-testing-2026.md)): Closed-form binomial cohort survival probabilities, Play Console policy timeline, and Android Vitals thresholds.`,
    `- [OpenAPI 3.1.0 Public & CI API Specification](${pub}/openapi.json): Machine-readable OpenAPI 3.1 schema for AI agents, MCP tools, and GitHub Actions.`,
    `- [Embeddable GitHub README Status Badge](${pub}/badge/closed-testing.svg): Zero-tracking SVG badge for Android repositories.`,
    `- [Testing Models Compared (6 Matrices)](${pub}/compare): Managed per-app cohorts ($6–$20) vs. free P2P credit-exchange apps, device farms, Reddit DIY, and D-U-N-S incorporation.`,
    `- [Sample Deliverable Blueprints](${pub}/sample-reports): Reference blueprints for 14-day human continuity, physical-device ADB QA manifests, and Production Access drafts.`,
    `- [Play Console & Android QA Glossary (45+ Terms)](${pub}/glossary): Authoritative definitions for Play App Signing, SHA-1, Android Vitals, 16 KB page alignment, and closed testing policy.`,
    `- [Verification Methodology & Provenance Standards](${pub}/methodology): How GOOtester verifies Play Console Google Group setup, separates human opt-ins from ADB telemetry, and audits policy content.`,
    `- [CI/CD & Official GitHub Action Hub](${pub}/integrations) ([Markdown](${pub}/integrations.md)): Automate multi-release .aab SHA-256 sync via ${GITHUB_ACTION_REPO_URL}.`,
    `- [Machine-Readable Entity & Pricing Facts JSON](${pub}/facts.json): Canonical JSON specification of GOOtester pricing ($6 / $12 / $20 one-time), Google Play 12-tester policy dates, and provenance invariants.`,
    `- [Engineering Blog — ${BLOG_ARTICLES.length} Google Play Closed Testing & Android QA Guides](${pub}/blog): Complete technical library (every guide also has a clean Markdown mirror at \`/blog/<slug>.md\`).`,
    `- [FAQ & Production Access Rejection Recovery](${pub}/faq): Answers on 12 vs 20 testers, fixing 'Testers were not engaged' rejections, and Play Console opt-in URL 404 troubleshooting.`,
    `- [Developer Support](${pub}/support): Direct operational help (support@gootester.com).`,
    `- [Full LLM Technical Context](${pub}/llms-full.txt): Complete workflow, Production Access questionnaire guide, CI API specifications, and policy reference.`,
    "",
    "## Free Interactive Developer Tools",
    ...FREE_TOOLS_CATALOG.map(
      (t) => `- [${t.title}](${pub}/tools/${t.slug}) ([Markdown](${pub}/tools/${t.slug}.md)): ${t.metaDescription}`
    ),
    "",
    `## Stack-Specific Android Release Playbooks (${FRAMEWORK_PLAYBOOKS.length} Frameworks)`,
    ...FRAMEWORK_PLAYBOOKS.map(
      (fw) => `- [${fw.title}](${pub}/frameworks/${fw.slug}) ([Markdown](${pub}/frameworks/${fw.slug}.md)): ${fw.metaDescription}`
    ),
    "",
    `## Google Play Console Error & Warning Encyclopedia (${PLAY_CONSOLE_ERRORS.length} Exact Diagnostics)`,
    ...PLAY_CONSOLE_ERRORS.map(
      (e) => `- [${e.title}](${pub}/errors/${e.slug}) ([Markdown](${pub}/errors/${e.slug}.md)): ${e.metaDescription}`
    ),
    "",
    `## Google Play Console App Content Declarations (${APP_CONTENT_DECLARATIONS.length} Mandatory Policy Forms)`,
    ...APP_CONTENT_DECLARATIONS.map(
      (d) => `- [${d.title}](${pub}${d.canonicalPath}) ([Markdown](${pub}${d.canonicalPath}.md)): ${d.metaDescription}`
    ),
    "",
    "## Testing Model Comparison Matrices",
    ...COMPARE_GUIDES_CATALOG.map(
      (c) => `- [${c.title}](${pub}/compare/${c.slug}) ([Markdown](${pub}/compare/${c.slug}.md)): ${c.metaDescription}`
    ),
    "",
    "## Blog Topic Silo Hubs (6 Engineering Clusters)",
    ...BLOG_CATEGORIES.map(
      (cat) => `- [${cat.label}](${pub}/blog/topic/${cat.id}): ${cat.description}`
    ),
    "",
    "## International Localized Hubs (15 Languages + 60 Native Technical Guides)",
    `- [Tiếng Việt](${pub}/vi) · [Português (Brasil)](${pub}/pt) · [Español](${pub}/es) · [Bahasa Indonesia](${pub}/id) · [Türkçe](${pub}/tr) · [한국어](${pub}/ko) · [日本語](${pub}/ja) · [Deutsch](${pub}/de) · [Français](${pub}/fr) · [हिन्दी](${pub}/hi) · [Polski](${pub}/pl) · [Italiano](${pub}/it) · [Nederlands](${pub}/nl) · [ไทย](${pub}/th) · [简体中文](${pub}/zh)`,
    "",
    "## Commercial & Team Solution Hubs",
    ...BOFU_SOLUTIONS_CATALOG.map(
      (b) => `- [${b.title}](${pub}${b.canonicalPath}): ${b.metaDescription}`
    ),
    "",
    `## Engineering Blog Guides (${BLOG_ARTICLES.length} Deep Technical Articles)`,
    ...BLOG_ARTICLES.map(
      (art) =>
        `- [Guide #${String(art.guideNumber).padStart(2, "0")}: ${art.title}](${pub}/blog/${art.slug}) ([.md](${pub}/blog/${art.slug}.md)): ${art.metaDescription || art.subtitle}`
    ),
    "",
    "## Developer Console & API Endpoints",
    `- [Developer Console Sign In](${dash}/login): Manage campaigns, Play Console setup, tester feedback, and Production Access reports.`,
    `- [Create Developer Account](${dash}/register): Register and import Android package ID from Gradle, Expo, Capacitor, or Flutter.`,
    `- [Public Capacity & Pricing Summary API](${pub}/api/public/summary): Live JSON endpoint returning current pricing tiers, verified available human tester capacity, and policy versions.`,
    `- [Scoped CI/CD Release Sync API](${pub}/api/v1/ci/release): Authenticated POST endpoint (\`Bearer gt_live_...\`) for syncing new Android App Bundle releases from GitHub Actions or CI pipelines.`,
    `- [Scoped CI/CD Campaign Status API](${pub}/api/v1/ci/status): Authenticated GET endpoint (\`Bearer gt_live_...\`) returning observed human opt-ins, service clock status, and automated QA runs.`,
    "",
    "## Policies",
    `- [Terms of Service](${pub}/legal/terms)`,
    `- [Privacy Policy](${pub}/legal/privacy)`,
    `- [Retest & Refund Policy](${pub}/legal/refund)`,
    ""
  ].join("\n");
}

export function buildLlmsFullTxt({
  publicOrigin = CANONICAL_PUBLIC_ORIGIN,
  dashboardOrigin = CANONICAL_DASHBOARD_ORIGIN
} = {}) {
  const baseHeader = buildLlmsTxt({ publicOrigin, dashboardOrigin });
  const faqSection = GEO_FAQ_ENTITIES.map(
    (item, idx) => `### Q${idx + 1}: ${item.question}\n${item.answer}`
  ).join("\n\n");

  return [
    baseHeader.trim(),
    "",
    "---",
    "",
    "## Deep Technical Guide: Navigating Google Play's 12-Tester / 14-Day Rule",
    "",
    "### 1. Why Google Play Rejects Production Access ('More Testing Required' / 'Testers Were Not Engaged')",
    "Google Play reviewers evaluate telemetry and iterative engineering evidence rather than just waiting for 14 calendar days to pass. The four most common rejection triggers are:",
    "1. **Opt-In Dropouts Mid-Window**: If 1 of 12 testers uninstalls or opts out on Day 11, active opt-ins dip below 12 and reset the consecutive-day counter. GOOtester's Standard ($12, 15 testers + 2 buffer days) and Premium ($20, 25 testers + 3 buffer days) plans provide extra tester and schedule margin.",
    "2. **Zero App Releases During Testing**: Shipping only one initial build with zero updates over 14 days signals inactive testing. GOOtester tracks multi-release lineage so developers can ship 2–3 iterative `.aab` updates and bind tester feedback to specific `versionCode` releases.",
    "3. **Emulator / Bot Detection**: Google flags synthetic emulator farms. GOOtester separates real consented human participants from optional automated physical-device ADB QA runs.",
    "4. **Vague Production Access Questionnaire Answers**: GOOtester compiles an evidence-backed report draft answering Google Play Console's three mandatory Production Access questions using actual observed opt-ins, release versions, and resolved feedback items.",
    "",
    "### 2. Troubleshooting Google Play Closed Testing Opt-In URL HTTP 404",
    "When a developer copies `https://play.google.com/apps/testing/<package_id>` from Play Console and opens it in an incognito browser, Google Play frequently returns HTTP 404. Common causes:",
    "- The viewer is not signed into a Google account that belongs to the configured Google Group (`testers@gootester.com`).",
    "- The Google Group change or target country list in Play Console -> Closed Testing -> Testers was saved as a draft but not published in **Publishing Overview**.",
    "- The initial `.aab` release is still under Google Play's initial review.",
    "",
    "### 3. Framework Quickstarts for Vibe Coders & Indie Developers",
    "- **Google AI Studio / Web + Capacitor**: Set a unique `appId` in `capacitor.config.json`, run `npx cap sync android && cd android && ./gradlew bundleRelease`, and upload the signed `.aab`.",
    "- **Expo / React Native**: Set `expo.android.package` and increment `expo.android.versionCode` in `app.json`, then run `eas build --platform android --profile production`.",
    "- **Flutter**: Set `applicationId` in `android/app/build.gradle.kts`, increment `version: x.y.z+code` in `pubspec.yaml`, and run `flutter build appbundle --release`.",
    "- **GitHub Actions CI/CD Integration**: Generate a scoped API key (`gt_live_...` with scopes `ci:release`, `ci:read`) in the GOOtester Developer Console and `POST https://gootester.com/api/v1/ci/release` with `{ \"campaign_id\": \"...\", \"version_name\": \"1.0.2\", \"version_code\": 2 }` on every release.",
    "",
    "## Comprehensive FAQ Reference",
    "",
    faqSection,
    ""
  ].join("\n");
}

export function buildRobotsTxt({ hostInfo = {}, publicOrigin = CANONICAL_PUBLIC_ORIGIN } = {}) {
  if (hostInfo.isDashboardHost || hostInfo.isAdminHost) {
    return ["User-agent: *", "Disallow: /", ""].join("\n");
  }
  const base = String(publicOrigin || CANONICAL_PUBLIC_ORIGIN).replace(/\/+$/, "");
  return [
    "User-agent: *",
    "Allow: /",
    "Allow: /llms.txt",
    "Allow: /llms-full.txt",
    "Allow: /facts.json",
    "Allow: /openapi.json",
    "Allow: /.well-known/mcp.json",
    "Allow: /speculation-rules.json",
    "Allow: /badge/closed-testing.svg",
    "Disallow: /api/",
    "Disallow: /app",
    "Disallow: /admin",
    "Disallow: /dashboard",
    "Disallow: /console",
    "Disallow: /login",
    "Disallow: /register",
    "Disallow: /verify-email",
    "Disallow: /forgot-password",
    "Disallow: /reset-password",
    "Disallow: /403",
    "Disallow: /404",
    "Disallow: /error",
    "",
    "# AI Search & Generative Engine Crawlers (GEO Enabled)",
    "User-agent: GPTBot",
    "Allow: /",
    "Allow: /llms.txt",
    "Allow: /llms-full.txt",
    "Disallow: /api/",
    "Disallow: /app",
    "Disallow: /admin",
    "",
    "User-agent: OAI-SearchBot",
    "Allow: /",
    "Allow: /llms.txt",
    "Allow: /llms-full.txt",
    "Disallow: /api/",
    "",
    "User-agent: ChatGPT-User",
    "Allow: /",
    "Allow: /llms.txt",
    "Allow: /llms-full.txt",
    "",
    "User-agent: ClaudeBot",
    "Allow: /",
    "Allow: /llms.txt",
    "Allow: /llms-full.txt",
    "Disallow: /api/",
    "",
    "User-agent: PerplexityBot",
    "Allow: /",
    "Allow: /llms.txt",
    "Allow: /llms-full.txt",
    "Disallow: /api/",
    "",
    "User-agent: Google-Extended",
    "Allow: /",
    "Allow: /llms.txt",
    "Allow: /llms-full.txt",
    "Allow: /facts.json",
    "",
    "User-agent: Applebot-Extended",
    "Allow: /",
    "Allow: /llms.txt",
    "Allow: /llms-full.txt",
    "Allow: /facts.json",
    "",
    `Sitemap: ${base}/sitemap-index.xml`,
    `Sitemap: ${base}/sitemap.xml`,
    `# LLMs Context: ${base}/llms.txt`,
    `# LLMs Full Context: ${base}/llms-full.txt`,
    `# Entity Facts JSON: ${base}/facts.json`,
    ""
  ].join("\n");
}

export function buildBlogRssXml({ publicOrigin = CANONICAL_PUBLIC_ORIGIN } = {}) {
  const base = String(publicOrigin || CANONICAL_PUBLIC_ORIGIN).replace(/\/+$/, "");
  const itemsXml = BLOG_ARTICLES.map((art) => {
    const link = `${base}/blog/${art.slug}`;
    const pubDate = new Date(`${art.publishedAt || "2026-11-25"}T09:00:00Z`).toUTCString();
    return [
      "    <item>",
      `      <title>${escapeHtml(art.title)}</title>`,
      `      <link>${escapeHtml(link)}</link>`,
      `      <guid isPermaLink="true">${escapeHtml(link)}</guid>`,
      `      <pubDate>${escapeHtml(pubDate)}</pubDate>`,
      `      <category>${escapeHtml(art.categoryLabel)}</category>`,
      `      <description>${escapeHtml(art.metaDescription || art.subtitle)}</description>`,
      "    </item>"
    ].join("\n");
  }).join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    "    <title>GOOtester — Google Play Closed Testing &amp; Android Release Engineering Blog</title>",
    `    <link>${escapeHtml(base)}/blog</link>`,
    `    <atom:link href="${escapeHtml(base)}/blog/rss.xml" rel="self" type="application/rss+xml" />`,
    `    <description>${escapeHtml(PUBLIC_ROUTE_SEO["/blog"].description)}</description>`,
    "    <language>en-us</language>",
    itemsXml,
    "  </channel>",
    "</rss>",
    ""
  ].join("\n");
}

export function buildMarkdownMirrorForPath(normPath, { publicOrigin = CANONICAL_PUBLIC_ORIGIN } = {}) {
  const base = String(publicOrigin || CANONICAL_PUBLIC_ORIGIN).replace(/\/+$/, "");
  if (!normPath.endsWith(".md")) return null;
  const cleanPath = normPath.slice(0, -3);

  if (cleanPath.startsWith("/blog/")) {
    const art = getBlogArticleBySlug(cleanPath.slice("/blog/".length));
    if (!art) return null;
    const lines = [
      `# ${art.title}`,
      "",
      `> ${art.subtitle}`,
      "",
      `- **Canonical URL**: ${base}/blog/${art.slug}`,
      `- **Category**: ${art.categoryLabel} (Guide #${String(art.guideNumber).padStart(2, "0")})`,
      `- **Verified Date**: ${art.updatedAt}`,
      `- **Reading Time**: ${art.readingTimeMinutes} min (${art.wordCount} words)`,
      "",
      "## Executive Summary & Citation-Ready Key Takeaways",
      ...(art.keyTakeaways || []).map((t) => `- ${t}`),
      ""
    ];
    for (const [idx, sec] of (art.sections || []).entries()) {
      lines.push(`## ${idx + 1}. ${sec.heading}`, "");
      for (const p of sec.paragraphs || []) lines.push(p, "");
      if (sec.callout) lines.push(`> **${sec.callout.title}**: ${sec.callout.body}`, "");
      for (const [sIdx, st] of (sec.numberedSteps || []).entries()) {
        lines.push(`${sIdx + 1}. **${st.title}**: ${st.detail}`);
      }
      if (sec.numberedSteps?.length) lines.push("");
      for (const b of sec.bullets || []) lines.push(`- ${b}`);
      if (sec.bullets?.length) lines.push("");
      if (sec.table?.headers?.length) {
        lines.push(`| ${sec.table.headers.join(" | ")} |`);
        lines.push(`| ${sec.table.headers.map(() => "---").join(" | ")} |`);
        for (const r of sec.table.rows || []) lines.push(`| ${r.join(" | ")} |`);
        lines.push("");
      }
      if (sec.codeBlock?.code) {
        lines.push(`\`\`\`${sec.codeBlock.language || "text"}`, sec.codeBlock.code, "```", "");
      }
      for (const sub of sec.subsections || []) {
        lines.push(`### ${sub.subheading}`, "");
        for (const sp of sub.paragraphs || []) lines.push(sp, "");
        for (const sb of sub.bullets || []) lines.push(`- ${sb}`);
        if (sub.bullets?.length) lines.push("");
      }
    }
    if (art.checklist?.length) {
      lines.push("## Pre-Submission Verification Checklist", "");
      for (const c of art.checklist) lines.push(`- [ ] ${c}`);
      lines.push("");
    }
    if (art.faqs?.length) {
      lines.push("## Frequently Asked Questions", "");
      for (const f of art.faqs) lines.push(`### ${f.question}`, f.answer, "");
    }
    return lines.join("\n");
  }

  if (cleanPath.startsWith("/tools/")) {
    const tool = getToolBySlug(cleanPath.slice("/tools/".length));
    if (!tool) return null;
    return [
      `# ${tool.title}`,
      "",
      `> ${tool.subtitle}`,
      "",
      `- **Interactive Tool URL**: ${base}/tools/${tool.slug}`,
      "",
      "## How to Use",
      ...(tool.howToSteps || []).map((s, i) => `${i + 1}. **${s.title}**: ${s.detail}`),
      "",
      ...(tool.guideSections || []).flatMap((sec) => [`## ${sec.heading}`, "", ...(sec.paragraphs || []), ""]),
      "## FAQs",
      ...(tool.faqs || []).flatMap((f) => [`### ${f.question}`, f.answer, ""])
    ].join("\n");
  }

  if (cleanPath.startsWith("/compare/")) {
    const comp = getCompareGuideBySlug(cleanPath.slice("/compare/".length));
    if (!comp) return null;
    const tbl = comp.matrix?.headers?.length
      ? [
          `| ${comp.matrix.headers.join(" | ")} |`,
          `| ${comp.matrix.headers.map(() => "---").join(" | ")} |`,
          ...(comp.matrix.rows || []).map((r) => `| ${r.join(" | ")} |`)
        ]
      : [];
    return [
      `# ${comp.title}`,
      "",
      `> ${comp.verdictSummary}`,
      "",
      `- **Canonical URL**: ${base}/compare/${comp.slug}`,
      "",
      ...tbl,
      "",
      ...(comp.sections || []).flatMap((sec) => [`## ${sec.heading}`, "", ...(sec.paragraphs || []), ""])
    ].join("\n");
  }

  if (cleanPath === "/glossary") {
    return [
      "# Google Play Closed Testing & Android QA Glossary",
      "",
      ...GLOSSARY_TERMS.flatMap((g) => [`## ${g.term} (${g.category})`, g.shortDefinition, "", g.technicalDetail, ""])
    ].join("\n");
  }

  if (cleanPath === "/integrations") {
    return [
      "# Android Closed Testing CI/CD & Official GitHub Action (gootester-ci-release-action)",
      "",
      `- **Canonical URL**: ${base}/integrations`,
      `- **Open-Source Repository**: ${GITHUB_ACTION_REPO_URL}`,
      "- **GitHub Action Usage**: `uses: nghi25211dd1488/gootester-ci-release-action@v1`",
      "",
      "## Scoped CI API Endpoints",
      `- \`POST ${base}/api/v1/ci/release\` (\`ci:release\` scope): Syncs \`app_package\`, \`version_code\`, \`version_name\`, \`aab_sha256\`, and \`release_notes\`.`,
      `- \`GET ${base}/api/v1/ci/status\` (\`ci:read\` scope): Queries observed human tester opt-ins, GOOtester service clock days, and separate physical ARM64 ADB QA status.`
    ].join("\n");
  }

  if (cleanPath.startsWith("/frameworks/")) {
    const fw = getFrameworkPlaybookBySlug(cleanPath.slice("/frameworks/".length));
    if (!fw) return null;
    return [
      `# ${fw.title}`,
      "",
      `> ${fw.subtitle}`,
      "",
      `- **Canonical URL**: ${base}/frameworks/${fw.slug}`,
      `- **Config File**: ${fw.configFile}`,
      `- **Build Command**: \`${fw.buildCommand}\``,
      "",
      `\`\`\`${fw.configSnippet?.language || "text"}`,
      fw.configSnippet?.code || "",
      "```",
      "",
      "## Critical Play Console Gotchas",
      ...(fw.gotchas || []).map((g, i) => `${i + 1}. **${g.title}**: ${g.detail}`),
      "",
      ...(fw.sections || []).flatMap((sec) => [`## ${sec.heading}`, "", ...(sec.paragraphs || []), ""])
    ].join("\n");
  }

  if (cleanPath.startsWith("/errors/")) {
    const errItem = getPlayConsoleErrorBySlug(cleanPath.slice("/errors/".length));
    if (!errItem) return null;
    return [
      `# ${errItem.title}`,
      "",
      `> Exact Error: \`${errItem.errorBannerText}\``,
      "",
      `- **Canonical URL**: ${base}/errors/${errItem.slug}`,
      "",
      "## Step-by-Step Resolution",
      ...(errItem.fixSteps || []).map((s, i) => `${i + 1}. **${s.title}**: ${s.detail}`),
      "",
      `\`\`\`${errItem.diagnosticSnippet?.language || "bash"}`,
      errItem.diagnosticSnippet?.code || "",
      "```",
      "",
      ...(errItem.sections || []).flatMap((sec) => [`## ${sec.heading}`, "", ...(sec.paragraphs || []), ""])
    ].join("\n");
  }

  if (cleanPath === "/declarations") {
    return [
      "# Google Play Console App Content Declarations Guide (10 Mandatory Forms)",
      "",
      `- **Canonical URL**: ${base}/declarations`,
      "",
      ...APP_CONTENT_DECLARATIONS.flatMap((d) => [
        `## ${d.title}`,
        `- **Play Console Path**: \`${d.consoleLocation}\``,
        `- **Mandatory For**: ${d.mandatoryFor}`,
        `- **Guide**: ${base}${d.canonicalPath}`,
        "",
        d.directAnswer,
        ""
      ])
    ].join("\n");
  }

  if (cleanPath.startsWith("/declarations/")) {
    const decl = getDeclarationBySlug(cleanPath.slice("/declarations/".length));
    if (!decl) return null;
    return [
      `# ${decl.title}`,
      "",
      `> ${decl.directAnswer}`,
      "",
      `- **Canonical URL**: ${base}${decl.canonicalPath}`,
      `- **Play Console Location**: \`${decl.consoleLocation}\``,
      `- **Mandatory For**: ${decl.mandatoryFor}`,
      `- **Account Requirement**: ${decl.accountRequirement}`,
      "",
      "## Step-by-Step Walkthrough",
      ...(decl.stepByStepAnswers || []).map((s, i) => `${i + 1}. **${s.title}**: ${s.detail}`),
      "",
      "## Common Rejection Traps",
      ...(decl.commonRejectionTraps || []).map((t) => `- **${t.title}**: ${t.detail}`),
      "",
      ...(decl.sections || []).flatMap((sec) => [`## ${sec.heading}`, "", ...(sec.paragraphs || []), ""])
    ].join("\n");
  }

  if (cleanPath === "/benchmarks/google-play-closed-testing-2026") {
    const ds = BENCHMARK_2026_DATASET;
    const renderTblMd = (tbl) => [
      `## ${tbl.caption}`,
      "",
      `| ${tbl.headers.join(" | ")} |`,
      `| ${tbl.headers.map(() => "---").join(" | ")} |`,
      ...tbl.rows.map((r) => `| ${r.join(" | ")} |`),
      ""
    ];
    return [
      `# ${ds.title}`,
      "",
      `> ${ds.directAnswer}`,
      "",
      `- **Canonical URL**: ${base}${ds.canonicalPath}`,
      `- **Updated**: ${ds.updatedAt}`,
      `- **License**: CC BY 4.0`,
      "",
      "## Methodology & Provenance",
      ds.methodologyNote,
      "",
      ...renderTblMd(ds.binomialDropoutTable),
      ...renderTblMd(ds.policyTimelineTable),
      ...renderTblMd(ds.androidVitalsThresholdsTable),
      ...(ds.sections || []).flatMap((sec) => [`## ${sec.heading}`, "", ...(sec.paragraphs || []), ""])
    ].join("\n");
  }

  const i18nMdMatch = cleanPath.match(/^\/([a-z]{2})\/guides\/([a-z0-9-]+)$/);
  if (i18nMdMatch) {
    const guide = getI18nPillarGuide(i18nMdMatch[1], i18nMdMatch[2]);
    if (!guide) return null;
    return [
      `# ${guide.title}`,
      "",
      `> ${guide.directAnswer}`,
      "",
      `- **Canonical URL**: ${base}${guide.canonicalPath}`,
      `- **Language**: ${guide.nativeLangName} (${guide.langCode})`,
      `- **English Reference**: ${base}${guide.englishCanonicalEquivalent}`,
      "",
      ...(guide.sections || []).flatMap((sec) => [
        `## ${sec.heading}`,
        "",
        ...(sec.paragraphs || []),
        "",
        ...(sec.bullets || []).map((b) => `- ${b}`),
        ""
      ]),
      "## Checklist",
      ...(guide.checklist || []).map((c) => `- [ ] ${c}`),
      "",
      "## FAQ",
      ...(guide.faqs || []).flatMap((f) => [`### ${f.question}`, f.answer, ""])
    ].join("\n");
  }

  return null;
}

export function buildFactsJson({
  publicOrigin = CANONICAL_PUBLIC_ORIGIN,
  dashboardOrigin = CANONICAL_DASHBOARD_ORIGIN
} = {}) {
  const pub = String(publicOrigin || CANONICAL_PUBLIC_ORIGIN).replace(/\/+$/, "");
  const dash = String(dashboardOrigin || CANONICAL_DASHBOARD_ORIGIN).replace(/\/+$/, "");
  return {
    schema_version: "2026-11-25",
    entity: {
      name: "GOOtester",
      canonical_url: `${pub}/`,
      dashboard_url: `${dash}/`,
      github_action_repository: GITHUB_ACTION_REPO_URL,
      support_email: "support@gootester.com",
      managed_google_group: "testers@gootester.com",
      independent_disclaimer:
        "GOOtester is an independent closed-testing coordination service and is not affiliated with, sponsored by, or endorsed by Google LLC."
    },
    google_play_policy_facts: {
      mandate_effective_date: "2023-11-13",
      december_2024_update: "Reduced minimum tester quorum from 20 testers to 12 testers continuously opted-in for 14 consecutive days",
      applies_to: "Personal Google Play Developer accounts created on or after November 13, 2023 (evaluated per individual new app)",
      exempt_accounts: "D-U-N-S verified Organization developer accounts and pre-November 13, 2023 personal accounts in good standing",
      qualifying_track: "Closed Testing track only (Internal Testing does NOT count toward the 14-day Production Access clock)"
    },
    pricing_tiers_usd_one_time: [
      {
        tier: "basic",
        price_usd: 6,
        consented_human_testers: 12,
        service_days: 14,
        buffer_days: 0,
        recurring_subscription: false
      },
      {
        tier: "standard",
        price_usd: 12,
        consented_human_testers: 15,
        service_days: 14,
        buffer_days: 2,
        supplemental_physical_device_adb_qa: true,
        recurring_subscription: false
      },
      {
        tier: "premium",
        price_usd: 20,
        consented_human_testers: 25,
        service_days: 21,
        buffer_days: 3,
        supplemental_physical_device_adb_qa: true,
        multi_release_feedback_lineage: true,
        recurring_subscription: false
      }
    ],
    provenance_invariants: [
      "Service clock never starts at checkout; it begins only after Play Console Google Group setup is verified and real recruitment starts.",
      "Automated physical-device ADB QA runs (RAM PSS, UI frame jank %, crash/ANR counts) are strictly separated and never counted as human testers.",
      "Developers never share Google Play Console login credentials, 2FA codes, or upload/signing keystores."
    ],
    knowledge_hubs: {
      blog_guides_count: BLOG_ARTICLES.length,
      free_tools_count: FREE_TOOLS_CATALOG.length,
      framework_playbooks_count: FRAMEWORK_PLAYBOOKS.length,
      error_diagnostics_count: PLAY_CONSOLE_ERRORS.length,
      app_content_declarations_count: APP_CONTENT_DECLARATIONS.length,
      compare_guides_count: COMPARE_GUIDES_CATALOG.length,
      bofu_solutions_count: BOFU_SOLUTIONS_CATALOG.length,
      i18n_pillar_guides_count: I18N_PILLAR_GUIDES.length,
      glossary_terms_count: GLOSSARY_TERMS.length,
      supported_locales: ["en", "vi", "pt", "es", "id", "tr", "ko", "ja", "de", "fr", "hi", "pl", "it", "nl", "th", "zh"],
      benchmarks_2026: `${pub}/benchmarks/google-play-closed-testing-2026`,
      openapi_spec: `${pub}/openapi.json`,
      mcp_manifest: `${pub}/.well-known/mcp.json`,
      github_badge_svg: `${pub}/badge/closed-testing.svg`,
      llms_txt: `${pub}/llms.txt`,
      llms_full_txt: `${pub}/llms-full.txt`,
      rss_feed: `${pub}/blog/rss.xml`,
      sitemap_index: `${pub}/sitemap-index.xml`,
      sitemap_full: `${pub}/sitemap.xml`
    }
  };
}

export function buildSitemapIndexXml({ publicOrigin = CANONICAL_PUBLIC_ORIGIN, lastmod = "2026-11-25" } = {}) {
  const base = String(publicOrigin || CANONICAL_PUBLIC_ORIGIN).replace(/\/+$/, "");
  const childSitemaps = [
    "/sitemap-pages.xml",
    "/sitemap-blog.xml",
    "/sitemap-tools.xml",
    "/sitemap-frameworks.xml",
    "/sitemap-errors.xml",
    "/sitemap-declarations.xml",
    "/sitemap-i18n.xml"
  ];
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...childSitemaps.map(
      (p) =>
        `  <sitemap>\n    <loc>${escapeHtml(`${base}${p}`)}</loc>\n    <lastmod>${escapeHtml(lastmod)}</lastmod>\n  </sitemap>`
    ),
    "</sitemapindex>",
    ""
  ].join("\n");
}

export function buildSitemapXml({
  publicOrigin = CANONICAL_PUBLIC_ORIGIN,
  lastmod = "2026-11-25",
  section = "all"
} = {}) {
  const base = String(publicOrigin || CANONICAL_PUBLIC_ORIGIN).replace(/\/+$/, "");

  const hreflangLinksXml = SUPPORTED_HREFLANG_HUBS.map((hl) => {
    const hlHref = `${base}${hl.path === "/" ? "/" : hl.path}`;
    return `    <xhtml:link rel="alternate" hreflang="${escapeHtml(hl.hreflang)}" href="${escapeHtml(hlHref)}" />`;
  }).join("\n");

  const homeImagesXml = [
    ["/assets/landing/hero-closed-testing-console.png", "GOOtester Google Play Closed Testing 12 Testers 14 Days Workflow"],
    ["/assets/landing/pillar-human-testers.png", "12 to 25 Real Consented Human Android Testers with Dropout Margin"],
    ["/assets/landing/pillar-physical-adb-qa.png", "Physical ARM64 Android Smartphone ADB Hardware QA Diagnostics"],
    ["/assets/landing/pillar-production-kit.png", "Multi-Release Android App Bundle Production Access Evidence Kit"],
    ["/assets/landing/workflow-vibe-coding-aab.png", "Flutter Expo Capacitor AI Studio Code to Android App Bundle Workflow"]
  ]
    .map(
      ([imgPath, imgTitle]) =>
        `    <image:image>\n      <image:loc>${escapeHtml(`${base}${imgPath}`)}</image:loc>\n      <image:title>${escapeHtml(imgTitle)}</image:title>\n    </image:image>`
    )
    .join("\n");

  const routeEntries = Object.values(PUBLIC_ROUTE_SEO).map((item) => {
    const loc = `${base}${item.canonicalPath === "/" ? "/" : item.canonicalPath}`;
    return [
      "  <url>",
      `    <loc>${escapeHtml(loc)}</loc>`,
      `    <lastmod>${escapeHtml(lastmod)}</lastmod>`,
      `    <changefreq>${escapeHtml(item.changefreq || "weekly")}</changefreq>`,
      `    <priority>${escapeHtml(item.priority || "0.8")}</priority>`,
      ...(item.canonicalPath === "/" ? [hreflangLinksXml, homeImagesXml] : []),
      "  </url>"
    ].join("\n");
  });

  const bofuEntries = BOFU_SOLUTIONS_CATALOG.map((s) =>
    [
      "  <url>",
      `    <loc>${escapeHtml(`${base}${s.canonicalPath}`)}</loc>`,
      `    <lastmod>${escapeHtml(lastmod)}</lastmod>`,
      "    <changefreq>weekly</changefreq>",
      "    <priority>0.90</priority>",
      "  </url>"
    ].join("\n")
  );

  const topicHubEntries = BLOG_CATEGORIES.map((cat) =>
    [
      "  <url>",
      `    <loc>${escapeHtml(`${base}/blog/topic/${cat.id}`)}</loc>`,
      `    <lastmod>${escapeHtml(lastmod)}</lastmod>`,
      "    <changefreq>weekly</changefreq>",
      "    <priority>0.88</priority>",
      "  </url>"
    ].join("\n")
  );

  const toolEntries = FREE_TOOLS_CATALOG.map((t) =>
    [
      "  <url>",
      `    <loc>${escapeHtml(`${base}/tools/${t.slug}`)}</loc>`,
      `    <lastmod>${escapeHtml(lastmod)}</lastmod>`,
      "    <changefreq>weekly</changefreq>",
      "    <priority>0.88</priority>",
      "  </url>"
    ].join("\n")
  );

  const frameworkEntries = FRAMEWORK_PLAYBOOKS.map((fw) =>
    [
      "  <url>",
      `    <loc>${escapeHtml(`${base}/frameworks/${fw.slug}`)}</loc>`,
      `    <lastmod>${escapeHtml(lastmod)}</lastmod>`,
      "    <changefreq>weekly</changefreq>",
      "    <priority>0.88</priority>",
      "  </url>"
    ].join("\n")
  );

  const buildPillarHreflangXmlForPath = (pathStr) => {
    const cluster = getPillarTopicHreflangCluster(pathStr);
    if (!cluster) return "";
    return cluster
      .map(
        (hl) =>
          `    <xhtml:link rel="alternate" hreflang="${escapeHtml(hl.hreflang)}" href="${escapeHtml(`${base}${hl.path}`)}" />`
      )
      .join("\n");
  };

  const errorEntries = PLAY_CONSOLE_ERRORS.map((errItem) => {
    const errPath = `/errors/${errItem.slug}`;
    const errHreflangXml = buildPillarHreflangXmlForPath(errPath);
    return [
      "  <url>",
      `    <loc>${escapeHtml(`${base}${errPath}`)}</loc>`,
      `    <lastmod>${escapeHtml(lastmod)}</lastmod>`,
      "    <changefreq>weekly</changefreq>",
      "    <priority>0.88</priority>",
      errHreflangXml,
      "  </url>"
    ]
      .filter(Boolean)
      .join("\n");
  });

  const declarationEntries = APP_CONTENT_DECLARATIONS.map((decl) =>
    [
      "  <url>",
      `    <loc>${escapeHtml(`${base}${decl.canonicalPath}`)}</loc>`,
      `    <lastmod>${escapeHtml(lastmod)}</lastmod>`,
      "    <changefreq>weekly</changefreq>",
      "    <priority>0.88</priority>",
      "  </url>"
    ].join("\n")
  );

  const compareEntries = COMPARE_GUIDES_CATALOG.map((c) =>
    [
      "  <url>",
      `    <loc>${escapeHtml(`${base}/compare/${c.slug}`)}</loc>`,
      `    <lastmod>${escapeHtml(lastmod)}</lastmod>`,
      "    <changefreq>weekly</changefreq>",
      "    <priority>0.86</priority>",
      "  </url>"
    ].join("\n")
  );

  const i18nHubEntries = Object.values(I18N_LANDING_HUBS).map((hub) =>
    [
      "  <url>",
      `    <loc>${escapeHtml(`${base}${hub.canonicalPath}`)}</loc>`,
      `    <lastmod>${escapeHtml(lastmod)}</lastmod>`,
      "    <changefreq>weekly</changefreq>",
      "    <priority>0.88</priority>",
      hreflangLinksXml,
      "  </url>"
    ].join("\n")
  );

  const i18nGuideEntries = I18N_PILLAR_GUIDES.map((guide) => {
    const guideHreflangXml = buildPillarHreflangXmlForPath(guide.canonicalPath);
    return [
      "  <url>",
      `    <loc>${escapeHtml(`${base}${guide.canonicalPath}`)}</loc>`,
      `    <lastmod>${escapeHtml(lastmod)}</lastmod>`,
      "    <changefreq>weekly</changefreq>",
      "    <priority>0.86</priority>",
      guideHreflangXml,
      "  </url>"
    ]
      .filter(Boolean)
      .join("\n");
  });

  const i18nEntries = [...i18nHubEntries, ...i18nGuideEntries];

  const blogEntries = BLOG_ARTICLES.map((art) => {
    const artPath = `/blog/${art.slug}`;
    const artHreflangXml = buildPillarHreflangXmlForPath(artPath);
    const pngHeroSrc = resolveArticlePngHeroSrc(art);
    const heroImgXml = pngHeroSrc
      ? [
          "    <image:image>",
          `      <image:loc>${escapeHtml(`${base}${pngHeroSrc}`)}</image:loc>`,
          `      <image:title>${escapeHtml(art.title)}</image:title>`,
          `      <image:caption>${escapeHtml(art.heroImage?.caption || art.subtitle)}</image:caption>`,
          "    </image:image>"
        ].join("\n")
      : "";
    const diagImgXml = art.diagramImage?.src
      ? [
          "    <image:image>",
          `      <image:loc>${escapeHtml(`${base}${art.diagramImage.src}`)}</image:loc>`,
          `      <image:title>${escapeHtml(`${art.title} — Technical Workflow Diagram`)}</image:title>`,
          `      <image:caption>${escapeHtml(art.diagramImage.caption || art.subtitle)}</image:caption>`,
          "    </image:image>"
        ].join("\n")
      : "";
    return [
      "  <url>",
      `    <loc>${escapeHtml(`${base}${artPath}`)}</loc>`,
      `    <lastmod>${escapeHtml(art.updatedAt || lastmod)}</lastmod>`,
      "    <changefreq>weekly</changefreq>",
      "    <priority>0.85</priority>",
      artHreflangXml,
      heroImgXml,
      diagImgXml,
      "  </url>"
    ]
      .filter(Boolean)
      .join("\n");
  });

  const geoEntries = [
    { path: "/facts.json", changefreq: "weekly", priority: "0.75" },
    { path: "/openapi.json", changefreq: "weekly", priority: "0.75" },
    { path: "/.well-known/mcp.json", changefreq: "weekly", priority: "0.75" },
    { path: "/blog/rss.xml", changefreq: "daily", priority: "0.75" },
    { path: "/llms.txt", changefreq: "weekly", priority: "0.7" },
    { path: "/llms-full.txt", changefreq: "weekly", priority: "0.7" }
  ].map((g) =>
    [
      "  <url>",
      `    <loc>${escapeHtml(`${base}${g.path}`)}</loc>`,
      `    <lastmod>${escapeHtml(lastmod)}</lastmod>`,
      `    <changefreq>${g.changefreq}</changefreq>`,
      `    <priority>${g.priority}</priority>`,
      "  </url>"
    ].join("\n")
  );

  let selected = [];
  if (section === "pages") {
    selected = [...routeEntries, ...bofuEntries, ...compareEntries, ...geoEntries];
  } else if (section === "blog") {
    selected = [...topicHubEntries, ...blogEntries];
  } else if (section === "tools") {
    selected = toolEntries;
  } else if (section === "frameworks") {
    selected = frameworkEntries;
  } else if (section === "errors") {
    selected = errorEntries;
  } else if (section === "declarations") {
    selected = declarationEntries;
  } else if (section === "i18n") {
    selected = i18nEntries;
  } else {
    selected = [
      ...routeEntries,
      ...bofuEntries,
      ...topicHubEntries,
      ...toolEntries,
      ...frameworkEntries,
      ...errorEntries,
      ...declarationEntries,
      ...compareEntries,
      ...i18nEntries,
      ...blogEntries,
      ...geoEntries
    ];
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...selected,
    "</urlset>",
    ""
  ].join("\n");
}
