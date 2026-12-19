/**
 * GOOtester V12 — Subdomain Routing, Canonical Origins, Edge SEO Metadata,
 * Pre-rendered Semantic SSR Shell, Clean Schema.org JSON-LD (@graph),
 * Strategic Wave A/B/C/D Indexation Policy, Curated GEO (/llms.txt, /llms-full.txt, *.md),
 * Dynamic Wave-A XML Sitemaps & AI-Crawler-Ready Robots.txt Generator.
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
import {
  BLOG_TOPIC_SEO,
  CANONICAL_GOOGLE_GROUP,
  CANONICAL_PUBLIC_ORIGIN,
  CORE_ROUTE_SEO,
  EDITORIAL_TEAM_NAME,
  EDITORIAL_TEAM_URL,
  formatDetailSeoTitle,
  formatSeoDescription
} from "./seo_titles.js";
import {
  ACTIVE_INDEXABLE_LOCALES,
  FLAGSHIP_BLOG_PATHS,
  FLAGSHIP_LLMS_PATHS,
  INDEX_ROBOTS_ALLOW,
  INDEX_ROBOTS_NOINDEX_FOLLOW,
  INDEX_ROBOTS_NOINDEX_NOFOLLOW,
  WAVE_A_BLOG_PATHS,
  WAVE_A_INDEXABLE_PATHS,
  WAVE_A_INDEXABLE_SET,
  WAVE_D_REDIRECTS,
  getRouteIndexPolicy,
  isLocaleIndexable,
  isPathIndexable
} from "./seo_index_policy.js";

export { CANONICAL_GOOGLE_GROUP, CANONICAL_PUBLIC_ORIGIN, EDITORIAL_TEAM_NAME, EDITORIAL_TEAM_URL };

export const CANONICAL_DASHBOARD_ORIGIN = "https://dashboard.gootester.com";
export const CANONICAL_ADMIN_ORIGIN = "https://admin.gootester.com";
export const DEFAULT_GSC_VERIFICATION_TOKEN = "ytrMS-apUyXuT6sQHMmQWT1U1WMI53W-5wmYw-_V1sI";
export const INDEXNOW_KEY = "7f4e9c2a1b8d463095e1c7a3d8b204f6";
export const GITHUB_ACTION_REPO_URL = "https://github.com/nghi25211dd1488/gootester-ci-release-action";
export const BLOG_PAGE_SIZE = 12;

const DEFAULT_CONTENT_LASTMOD = "2026-12-19";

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

export function resolveArticlePngHeroSrc(article) {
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

/**
 * CSP-safe deterministic inline markdown formatter for SSR HTML.
 * HTML-escapes ALL raw text first, then converts `inline code` -> <code> and **bold** -> <strong>.
 * Zero raw HTML pass-through, zero inline style attributes, zero XSS risk.
 */
export function formatSafeInlineMarkdown(str) {
  let safe = escapeHtml(str ?? "");
  const codeTokens = [];
  safe = safe.replace(/`([^`\n]+)`/g, (_m, code) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code>${code}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });
  // Match genuine **bold** spans without mangling math exponents (2**14) or ProGuard wildcards (pkg.**)
  safe = safe.replace(
    /(^|[^A-Za-z0-9_.])\*\*([^*\s](?:[^\n]*?[^*\s])?)\*\*(?=$|[^A-Za-z0-9_*])/g,
    (_m, lead, inner) => `${lead}<strong>${inner}</strong>`
  );
  safe = safe.replace(/\u0000CODE(\d+)\u0000/g, (_m, idx) => codeTokens[Number(idx)] || "");
  return safe;
}

const ALL_HREFLANG_HUB_CANDIDATES = Object.freeze([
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

/**
 * Only active indexable locales + x-default are emitted in hreflang clusters.
 * Guarantees ZERO hreflang links ever point at Wave C noindex URLs.
 */
export const SUPPORTED_HREFLANG_HUBS = Object.freeze(
  ALL_HREFLANG_HUB_CANDIDATES.filter(
    (hl) => hl.hreflang === "x-default" || (isLocaleIndexable(hl.hreflang) && isPathIndexable(hl.path))
  )
);

export function getPillarTopicHreflangCluster(normPath) {
  const normalized = normPath === "/index.html" ? "/" : normPath;
  if (!isPathIndexable(normalized)) return null;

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
  if (!topicMeta || !isPathIndexable(topicMeta.englishPath)) return null;

  const localizedVariants = getI18nGuidesByTopic(topicMeta.topicSlug).filter(
    (g) => isLocaleIndexable(g.langCode) && isPathIndexable(g.canonicalPath)
  );
  if (localizedVariants.length === 0) return null;

  return [
    { hreflang: "en", path: topicMeta.englishPath },
    ...localizedVariants.map((g) => ({ hreflang: g.langCode, path: g.canonicalPath })),
    { hreflang: "x-default", path: topicMeta.englishPath }
  ];
}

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
    isProductionPublicHost: host === "gootester.com",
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

export function isStagingContext({ hostInfo = {}, env = {} } = {}) {
  return Boolean(
    hostInfo?.isStagingHost || String(env?.APP_ENV || "").trim().toLowerCase() === "staging"
  );
}

export const PUBLIC_ROUTE_SEO = CORE_ROUTE_SEO;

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
      `Google Play closed testing links (https://play.google.com/apps/testing/<package_id>) show 'Item not found', 'App not available', or HTTP 404 when viewed by an unauthenticated browser, a user not in the allowed Google Group (${CANONICAL_GOOGLE_GROUP}), a user whose Play Store country is not enabled in your Closed Testing track countries list, or when changes are still waiting to be sent for review in Publishing Overview.`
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
      `Never. You retain 100% control of your Google Play Console account. You simply add our managed Google Group email (${CANONICAL_GOOGLE_GROUP}) to your Closed Testing track in Google Play Console and paste your public opt-in URL.`
  }),
  Object.freeze({
    question: "Does GOOtester support Expo (React Native), Flutter, Capacitor, and Google AI Studio apps?",
    answer:
      "Yes. GOOtester supports any Android App Bundle (.aab) uploaded to Google Play Closed Testing, including apps built with Native Kotlin/Java, Flutter, Expo / React Native, Capacitor, and Google AI Studio / Cursor / Claude Code workflows, plus automated GitHub Actions CI release sync via /api/v1/ci/release."
  })
]);

const LEGAL_SSR_DOCS = Object.freeze({
  "/legal/terms": Object.freeze({
    title: "Terms of Service",
    summary:
      "Service scope, developer responsibilities, payment terms, and honest limitations for per-app Google Play Closed Testing campaigns.",
    sections: Object.freeze([
      Object.freeze({
        id: "scope",
        heading: "1. Service Scope & Independence from Google",
        paragraphs: [
          "GOOtester is an independent closed-testing coordination service for Android app developers. GOOtester is not affiliated with, endorsed by, or partnered with Google LLC or Google Play.",
          "Each purchased plan applies to a single Android application package ID for the stated target tester count, service window, and buffer period displayed at checkout."
        ]
      }),
      Object.freeze({
        id: "no-approval-guarantee",
        heading: "2. No Guarantee of Google Play Approval",
        paragraphs: [
          "Google LLC exclusively controls Google Play Console counters, closed-testing eligibility rules, and Production Access approval decisions.",
          "GOOtester provides workflow coordination, evidence tracking, and preparation checklists. Completing a GOOtester service window does not guarantee that Google will grant Production Access."
        ]
      }),
      Object.freeze({
        id: "developer-responsibilities",
        heading: "3. Developer Responsibilities & Account Safety",
        paragraphs: [
          "You retain sole ownership and administrative control of your Google Play Console account. Never share Google account passwords, 2FA codes, or signing keystores with GOOtester staff or through support messages.",
          "Your app must comply with all Google Play Developer Program Policies and applicable laws. Campaigns for malware, policy-evading apps, or deceptive software may be paused or refused."
        ]
      }),
      Object.freeze({
        id: "billing-entitlements",
        heading: "4. Pricing, Payment Verification & Entitlements",
        paragraphs: [
          "Plan pricing is served in USD from GOOtester's billing configuration and processed by Dodo Payments. Applicable taxes are determined by the payment processor at checkout.",
          "Campaign entitlements activate only after authoritative server-side payment verification. Duplicate payments or reconciliation discrepancies are routed to operations review rather than double-provisioning."
        ]
      })
    ])
  }),
  "/legal/privacy": Object.freeze({
    title: "Privacy Policy",
    summary:
      "How GOOtester minimizes developer and tester personal data, protects sessions and API keys, and handles testing evidence.",
    sections: Object.freeze([
      Object.freeze({
        id: "data-collected",
        heading: "1. Data We Collect",
        paragraphs: [
          "For developer accounts, we collect account name, verified email address, authentication provider linkage metadata, app package metadata you submit, payment order references from Dodo Payments, and support messages.",
          "We do NOT collect or store payment card numbers (handled directly by Dodo Payments) and we never request Google Play Console credentials."
        ]
      }),
      Object.freeze({
        id: "tester-privacy",
        heading: "2. Tester Pseudonymization & Consent",
        paragraphs: [
          "Human closed testers participate only with recorded consent. Customer views and exported reports display pseudonymous participant references (such as participant aliases) rather than raw personal email addresses or device serial numbers.",
          "Testing artifacts and diagnostic logs are tenant-scoped and sanitized before display."
        ]
      }),
      Object.freeze({
        id: "security-retention",
        heading: "3. Session Security & API Keys",
        paragraphs: [
          "Sessions use HttpOnly, Secure, SameSite cookies and hashed server-side tokens. Developer CI API keys are hashed at rest and revealed only once upon creation.",
          "Audit logs record sensitive security and operations events in append-only redacted form."
        ]
      })
    ])
  }),
  "/legal/refund": Object.freeze({
    title: "Retest & Refund Policy",
    summary:
      "Transparent rules for retest requests, refund review eligibility, and provider-backed refund processing.",
    sections: Object.freeze([
      Object.freeze({
        id: "general-principle",
        heading: "1. Service-Terms Eligibility",
        paragraphs: [
          "Retest and refund eligibility depends on the active service terms, verified payment status, and documented campaign evidence. Requests are never automatically refunded by client actions and require authorized review.",
          "Because Google Play makes independent Production Access decisions, an app rejection by Google due to app crashes, policy violations, incomplete store listing, or developer setup errors does not automatically qualify for a refund."
        ]
      }),
      Object.freeze({
        id: "retest-support",
        heading: "2. Retest Review Requests",
        paragraphs: [
          "If Google Play requests additional testing after a completed service window, or if GOOtester's observed human tester coverage fell below the plan target due to operational shortfall, you may submit a retest review request from your campaign.",
          "Operations reviews the recorded evidence lineage, Google Play feedback you provide, and tester availability before scheduling any approved retest."
        ]
      }),
      Object.freeze({
        id: "refund-review",
        heading: "3. Refund Review & Processing",
        paragraphs: [
          "If a paid campaign cannot be fulfilled due to verified capacity unavailability or before tester recruitment begins, you may request a refund review.",
          "Approved refunds are issued through Dodo Payments back to the original payment method. Historical QA and evidence audit records remain preserved for accounting integrity."
        ]
      })
    ])
  })
});

const HOW_IT_WORKS_SSR_STEPS = Object.freeze([
  Object.freeze({
    step: 1,
    title: "Register your Android package & choose a plan",
    summary:
      "Enter your app name and Android package ID (applicationId), or paste your build.gradle, AndroidManifest.xml, app.json, or capacitor.config to prefill safely, then pick Basic ($6), Standard ($12), or Premium ($20).",
    detail:
      "We never ask for your Google Play Console password, service account JSON, or signing keystore. All pricing and verified tester capacity come live from the server in USD."
  }),
  Object.freeze({
    step: 2,
    title: "Complete one-time checkout",
    summary:
      "Pay once per app through Dodo Payments. Campaign entitlements activate only after authoritative server-side payment verification.",
    detail:
      "Returning from the checkout page does not prematurely unlock testing. Applicable taxes are calculated at Dodo Payments checkout."
  }),
  Object.freeze({
    step: 3,
    title: "Configure Google Play closed testing",
    summary:
      `Add our testing Google Group (${CANONICAL_GOOGLE_GROUP}) to your Closed testing track in Google Play Console, confirm your chosen target countries/regions, and paste your Play opt-in URL.`,
    detail:
      "Our preflight check validates URL format and package alignment, reporting HTTP 404 honestly as an unauthenticated reachability observation — never as verified readiness."
  }),
  Object.freeze({
    step: 4,
    title: "Observe consented human closed testing",
    summary:
      "Track assigned capacity, confirmed human opt-ins, and observed daily activity separately from supplemental automated device QA runs.",
    detail:
      "Local observed service days start after setup readiness and actual recruitment start — kept distinct from Google Play Console's consecutive day counter."
  }),
  Object.freeze({
    step: 5,
    title: "Review real tester feedback & evidence",
    summary:
      "Inspect attributable feedback from consented human participants by release version, log your developer fix notes, and view traceable evidence rows.",
    detail:
      "Feedback is rendered safely without synthetic star ratings, and historical evidence stays bound to the exact observed release version."
  }),
  Object.freeze({
    step: 6,
    title: "Prepare your Production Access application",
    summary:
      "Review your evidence-backed summary, complete the missing-evidence checklist, and draft accurate answers for Google Play's Production Access form.",
    detail:
      "You submit the final application directly in your Google Play Console. Google makes all Production Access review decisions independently."
  })
]);

const VIBE_FRAMEWORK_SSR_GUIDES = Object.freeze([
  Object.freeze({
    stack: "AI Studio / Web App + Capacitor",
    configFile: "capacitor.config.json or android/app/build.gradle",
    packageHint: "Look for `appId` in `capacitor.config.json` (e.g. `com.yourstudio.myapp`).",
    aabCommand: "npx cap sync android && cd android && ./gradlew bundleRelease",
    tip: "Avoid leaving default `com.example.*` IDs — Google Play rejects reserved example namespaces."
  }),
  Object.freeze({
    stack: "Expo / React Native",
    configFile: "app.json or app.config.ts",
    packageHint: "Look for `expo.android.package` (e.g. `com.indiedev.habittracker`).",
    aabCommand: "eas build --platform android --profile production",
    tip: "Increment `android.versionCode` for every closed-testing upload so release evidence stays version-specific."
  }),
  Object.freeze({
    stack: "Flutter",
    configFile: "android/app/build.gradle.kts & pubspec.yaml",
    packageHint: "Look for `applicationId` inside `defaultConfig` and `version:` in `pubspec.yaml`.",
    aabCommand: "flutter build appbundle --release",
    tip: "Never paste `key.properties` or signing passwords into any web form."
  }),
  Object.freeze({
    stack: "Native Android (Kotlin / Java)",
    configFile: "app/build.gradle.kts or AndroidManifest.xml",
    packageHint: "Check `applicationId`, `versionName`, and `versionCode` in your module `build.gradle.kts`.",
    aabCommand: "./gradlew :app:bundleRelease",
    tip: "Upload your signed `.aab` to Play Console -> Testing -> Closed testing before pasting your opt-in URL."
  })
]);

const SUPPORT_SSR_TOPICS = Object.freeze([
  Object.freeze({
    title: "Play Console closed-track setup",
    detail: `Google Group email (${CANONICAL_GOOGLE_GROUP}) questions, opt-in URL mismatches, and preflight reachability diagnostics.`
  }),
  Object.freeze({
    title: "Campaign status & evidence",
    detail: "Questions about human opt-ins, observed service days, tester feedback, or automated physical-device QA runs."
  }),
  Object.freeze({
    title: "Payment & order reconciliation",
    detail: "Pending Dodo Payments confirmations, billing receipts, or duplicate payment reviews."
  }),
  Object.freeze({
    title: "Retest & refund review",
    detail: "Submitting Google Play Production Access feedback for service-terms review under our Retest & Refund Policy."
  })
]);

const GHA_SSR_YAML = `name: Android Closed Testing Release & GOOtester Sync

on:
  push:
    tags:
      - "v*"

jobs:
  release-closed-track:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: "21"

      - name: Build Signed Release Android App Bundle (.aab)
        run: ./gradlew :app:bundleRelease --no-daemon

      - name: Sync Release Lineage & SHA-256 Provenance with GOOtester
        uses: nghi25211dd1488/gootester-ci-release-action@v1
        with:
          api-token: \${{ secrets.GOOTESTER_CI_TOKEN }}
          app-package: com.example.myapp
          version-code: "2"
          version-name: "1.0.1"
          aab-path: app/build/outputs/bundle/release/app-release.aab
          release-notes: "Resolved closed tester UI inset & stability feedback."`;

/**
 * Returns non-duplicate blog articles ordered with Wave-A flagship guides first
 * so `/blog` Page 1 immediately surfaces all 12 cornerstone guides (0 Wave-A orphans).
 */
export function getOrderedCanonicalBlogArticles() {
  const canonical = BLOG_ARTICLES.filter((art) => !WAVE_D_REDIRECTS[`/blog/${art.slug}`]);
  const flagshipOrder = new Map(FLAGSHIP_BLOG_PATHS.map((p, idx) => [p, idx]));
  return [...canonical].sort((a, b) => {
    const aIdx = flagshipOrder.has(`/blog/${a.slug}`) ? flagshipOrder.get(`/blog/${a.slug}`) : 10_000 - a.guideNumber;
    const bIdx = flagshipOrder.has(`/blog/${b.slug}`) ? flagshipOrder.get(`/blog/${b.slug}`) : 10_000 - b.guideNumber;
    return aIdx - bIdx;
  });
}

export function resolveMarkdownMirrorPathForRoute(normPath) {
  const normalized = normPath === "/index.html" ? "/" : String(normPath || "/").replace(/\/+$/, "") || "/";
  if (normalized === "/") return "/index.md";
  if (CORE_ROUTE_SEO[normalized]) return CORE_ROUTE_SEO[normalized].markdownMirrorPath || `${normalized}.md`;
  if (normalized.startsWith("/blog/topic/")) {
    const catId = normalized.slice("/blog/topic/".length);
    return BLOG_CATEGORIES.some((c) => c.id === catId) ? `${normalized}.md` : null;
  }
  if (normalized.startsWith("/blog/")) {
    const slug = normalized.slice("/blog/".length);
    return getBlogArticleBySlug(slug) ? `${normalized}.md` : null;
  }
  if (normalized.startsWith("/tools/")) {
    return getToolBySlug(normalized.slice("/tools/".length)) ? `${normalized}.md` : null;
  }
  if (normalized.startsWith("/compare/")) {
    return getCompareGuideBySlug(normalized.slice("/compare/".length)) ? `${normalized}.md` : null;
  }
  if (normalized.startsWith("/frameworks/")) {
    return getFrameworkPlaybookBySlug(normalized.slice("/frameworks/".length)) ? `${normalized}.md` : null;
  }
  if (normalized.startsWith("/errors/")) {
    return getPlayConsoleErrorBySlug(normalized.slice("/errors/".length)) ? `${normalized}.md` : null;
  }
  if (normalized.startsWith("/declarations/")) {
    return getDeclarationBySlug(normalized.slice("/declarations/".length)) ? `${normalized}.md` : null;
  }
  const i18nGuideMatch = normalized.match(/^\/([a-z]{2})\/guides\/([a-z0-9-]+)$/);
  if (i18nGuideMatch && getI18nPillarGuide(i18nGuideMatch[1], i18nGuideMatch[2])) {
    return `${normalized}.md`;
  }
  const rootSlug = normalized.replace(/^\/+/, "");
  if (getBofuSolutionBySlug(rootSlug) || getI18nHubByLang(rootSlug)) {
    return `${normalized}.md`;
  }
  return null;
}

export function getSeoMetaForPath(normPath, { hostInfo = {}, noIndex = false, env = {}, page = 1 } = {}) {
  const normalized = normPath === "/index.html" ? "/" : normPath;
  const staging = isStagingContext({ hostInfo, env });

  if (hostInfo.isAdminHost) {
    return {
      title: "Admin Operations Portal — GOOtester",
      description: "Internal GOOtester administration and operations portal.",
      canonicalPath: null,
      ogType: "website",
      noIndex: true,
      hardNoIndex: true,
      isPublicContent: false
    };
  }
  if (hostInfo.isDashboardHost || normalized === "/app" || normalized.startsWith("/app/")) {
    return {
      title: "Developer Console — GOOtester",
      description: "Manage your Android closed testing campaigns, Play Console setup, and evidence reports.",
      canonicalPath: null,
      ogType: "website",
      noIndex: true,
      hardNoIndex: true,
      isPublicContent: false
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
      noIndex: true,
      hardNoIndex: true,
      isPublicContent: false
    };
  }

  if (noIndex || normalized === "/403" || normalized === "/404" || normalized === "/error") {
    return {
      title: "GOOtester — Google Play Closed Testing for Indie Developers",
      description:
        "One-time per-app Google Play closed testing coordination, setup guidance, real evidence tracking, and production access preparation.",
      canonicalPath: null,
      ogType: "website",
      noIndex: true,
      hardNoIndex: true,
      isPublicContent: false
    };
  }

  const indexPolicy = getRouteIndexPolicy(normalized);
  const attachPolicy = (meta) => {
    const pageNum = Number.isInteger(page) && page > 1 ? page : 1;
    const paginatedNoIndex = normalized === "/blog" && pageNum > 1;
    const isWaveIndexable = !staging && indexPolicy.indexable && !paginatedNoIndex;
    return {
      ...meta,
      canonicalPath: staging ? null : meta.canonicalPath,
      indexPolicy,
      hardNoIndex: staging,
      noIndex: !isWaveIndexable,
      robotsContent: staging
        ? INDEX_ROBOTS_NOINDEX_NOFOLLOW
        : isWaveIndexable
          ? INDEX_ROBOTS_ALLOW
          : INDEX_ROBOTS_NOINDEX_FOLLOW,
      isPublicContent: true
    };
  };

  const coreEntry = CORE_ROUTE_SEO[normalized];
  if (coreEntry) {
    const pageNum = Number.isInteger(page) && page > 1 ? page : 1;
    const title =
      normalized === "/blog" && pageNum > 1
        ? `Android Release Blog (Page ${pageNum}) — GOOtester`
        : coreEntry.title;
    return attachPolicy({
      ...coreEntry,
      title,
      canonicalPath: normalized === "/blog" && pageNum > 1 ? `/blog?page=${pageNum}` : coreEntry.canonicalPath,
      markdownMirrorPath: coreEntry.markdownMirrorPath || resolveMarkdownMirrorPathForRoute(normalized)
    });
  }

  if (normalized.startsWith("/blog/topic/")) {
    const catId = normalized.slice("/blog/topic/".length);
    const catMeta = BLOG_CATEGORIES.find((c) => c.id === catId);
    if (catMeta) {
      const topicSeo = BLOG_TOPIC_SEO[catMeta.id];
      return attachPolicy({
        title: topicSeo ? topicSeo.title : formatDetailSeoTitle(catMeta.label),
        description: topicSeo ? topicSeo.description : formatSeoDescription(catMeta.description),
        canonicalPath: `/blog/topic/${catMeta.id}`,
        ogType: "website",
        ogImagePath: BLOG_CATEGORY_OG_PNG[catMeta.id] || "/assets/og/og-blog-policy.png",
        markdownMirrorPath: `/blog/topic/${catMeta.id}.md`,
        topicCategory: catMeta
      });
    }
  }

  if (normalized.startsWith("/blog/")) {
    const slug = normalized.slice("/blog/".length);
    const article = getBlogArticleBySlug(slug);
    if (article) {
      return attachPolicy({
        title: formatDetailSeoTitle(article.metaTitle || article.title),
        description: formatSeoDescription(article.metaDescription || article.subtitle),
        canonicalPath: `/blog/${article.slug}`,
        ogType: "article",
        ogImagePath: BLOG_CATEGORY_OG_PNG[article.category] || "/assets/og/og-blog-policy.png",
        markdownMirrorPath: `/blog/${article.slug}.md`,
        publishedAt: article.publishedAt,
        updatedAt: article.updatedAt,
        articleSection: article.categoryLabel,
        isBlogArticle: true,
        article
      });
    }
  }

  if (normalized.startsWith("/tools/")) {
    const slug = normalized.slice("/tools/".length);
    const tool = getToolBySlug(slug);
    if (tool) {
      return attachPolicy({
        title: formatDetailSeoTitle(tool.metaTitle || tool.title),
        description: formatSeoDescription(tool.metaDescription || tool.subtitle),
        canonicalPath: `/tools/${tool.slug}`,
        ogType: "website",
        ogImagePath: "/assets/og/og-tools.png",
        markdownMirrorPath: `/tools/${tool.slug}.md`,
        tool
      });
    }
  }

  if (normalized.startsWith("/compare/")) {
    const slug = normalized.slice("/compare/".length);
    const compareGuide = getCompareGuideBySlug(slug);
    if (compareGuide) {
      return attachPolicy({
        title: formatDetailSeoTitle(compareGuide.metaTitle || compareGuide.title),
        description: formatSeoDescription(compareGuide.metaDescription || compareGuide.subtitle),
        canonicalPath: `/compare/${compareGuide.slug}`,
        ogType: "article",
        ogImagePath: "/assets/og/og-compare.png",
        markdownMirrorPath: `/compare/${compareGuide.slug}.md`,
        compareGuide
      });
    }
  }

  if (normalized.startsWith("/frameworks/")) {
    const fw = getFrameworkPlaybookBySlug(normalized.slice("/frameworks/".length));
    if (fw) {
      return attachPolicy({
        title: formatDetailSeoTitle(fw.metaTitle || fw.title),
        description: formatSeoDescription(fw.metaDescription || fw.subtitle),
        canonicalPath: `/frameworks/${fw.slug}`,
        ogType: "article",
        ogImagePath: "/assets/og/og-blog-frameworks.png",
        markdownMirrorPath: `/frameworks/${fw.slug}.md`,
        frameworkPlaybook: fw
      });
    }
  }

  if (normalized.startsWith("/errors/")) {
    const errItem = getPlayConsoleErrorBySlug(normalized.slice("/errors/".length));
    if (errItem) {
      return attachPolicy({
        title: formatDetailSeoTitle(errItem.metaTitle || errItem.title),
        description: formatSeoDescription(errItem.metaDescription || errItem.subtitle),
        canonicalPath: `/errors/${errItem.slug}`,
        ogType: "article",
        ogImagePath: "/assets/og/og-blog-troubleshooting.png",
        markdownMirrorPath: `/errors/${errItem.slug}.md`,
        errorGuide: errItem
      });
    }
  }

  if (normalized.startsWith("/declarations/")) {
    const declItem = getDeclarationBySlug(normalized.slice("/declarations/".length));
    if (declItem) {
      return attachPolicy({
        title: formatDetailSeoTitle(declItem.metaTitle || declItem.title),
        description: formatSeoDescription(declItem.metaDescription || declItem.subtitle),
        canonicalPath: declItem.canonicalPath,
        ogType: "article",
        ogImagePath: "/assets/og/og-blog-policy.png",
        markdownMirrorPath: `${declItem.canonicalPath}.md`,
        declarationGuide: declItem
      });
    }
  }

  const i18nGuideMatch = normalized.match(/^\/([a-z]{2})\/guides\/([a-z0-9-]+)$/);
  if (i18nGuideMatch) {
    const guide = getI18nPillarGuide(i18nGuideMatch[1], i18nGuideMatch[2]);
    if (guide) {
      const parentHub = getI18nHubByLang(guide.langCode);
      return attachPolicy({
        title: formatDetailSeoTitle(guide.metaTitle || guide.title),
        description: formatSeoDescription(guide.metaDescription || guide.subtitle),
        canonicalPath: guide.canonicalPath,
        ogType: "article",
        ogImagePath: "/assets/og/og-i18n.png",
        markdownMirrorPath: `${guide.canonicalPath}.md`,
        langCode: guide.langCode,
        ogLocale: parentHub?.ogLocale || "en_US",
        isI18nGuide: true,
        i18nGuide: guide
      });
    }
  }

  const rootSlug = normalized.replace(/^\/+/, "");
  const bofuPage = getBofuSolutionBySlug(rootSlug);
  if (bofuPage) {
    return attachPolicy({
      title: formatDetailSeoTitle(bofuPage.metaTitle || bofuPage.title),
      description: formatSeoDescription(bofuPage.metaDescription || bofuPage.subtitle),
      canonicalPath: bofuPage.canonicalPath,
      ogType: "website",
      ogImagePath: "/assets/og/og-default.png",
      markdownMirrorPath: `${bofuPage.canonicalPath}.md`,
      bofuPage
    });
  }

  const i18nHub = getI18nHubByLang(rootSlug);
  if (i18nHub) {
    return attachPolicy({
      title: formatDetailSeoTitle(i18nHub.metaTitle || i18nHub.heroTitle),
      description: formatSeoDescription(i18nHub.metaDescription || i18nHub.heroSubtitle),
      canonicalPath: i18nHub.canonicalPath,
      ogType: "website",
      ogImagePath: "/assets/og/og-i18n.png",
      markdownMirrorPath: `${i18nHub.canonicalPath}.md`,
      langCode: i18nHub.langCode,
      ogLocale: i18nHub.ogLocale || "en_US",
      isI18nHub: true,
      i18nHub
    });
  }

  return {
    title: "GOOtester — Google Play Closed Testing for Indie Developers",
    description:
      "One-time per-app Google Play closed testing coordination, setup guidance, real evidence tracking, and production access preparation.",
    canonicalPath: null,
    ogType: "website",
    noIndex: true,
    hardNoIndex: true,
    isPublicContent: false
  };
}

/**
 * Policy-compliant JSON-LD @graph builder:
 * - Every public route emits Organization (#organization), WebSite (#website),
 *   WebPage (#webpage), and BreadcrumbList.
 * - FAQPage emitted ONLY on /faq (where all 10 Q&As are visible in SSR and React).
 * - ZERO deprecated HowTo nodes anywhere.
 * - Complete BlogPosting / TechArticle / Article nodes with verified PNG images,
 *   datePublished, dateModified, inLanguage, and unified Editorial Team author.
 * - /blog emits lean paginated CollectionPage + ItemList (<= 12 items, < 4 KB).
 */
export function buildStructuredDataForRoute(
  normPath,
  publicOrigin = CANONICAL_PUBLIC_ORIGIN,
  { page = 1 } = {}
) {
  const base = String(publicOrigin || CANONICAL_PUBLIC_ORIGIN).replace(/\/+$/, "");
  const normalized = normPath === "/index.html" ? "/" : normPath;
  const seo = getSeoMetaForPath(normalized, { page });
  if (!seo.isPublicContent) return null;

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
      availableLanguage: ["en"]
    },
    description:
      "Independent Google Play closed testing coordination (12 to 25 real consented human testers for 14 to 24 service days), Play Console setup guidance, separate physical-device Android ADB QA, and evidence tracking for indie Android developers."
  };

  const websiteNode = {
    "@type": "WebSite",
    "@id": `${base}/#website`,
    url: `${base}/`,
    name: "GOOtester",
    publisher: { "@id": `${base}/#organization` },
    inLanguage: "en-US"
  };

  const editorialAuthorNode = {
    "@type": "Organization",
    "@id": `${base}/methodology#editorial-team`,
    name: EDITORIAL_TEAM_NAME,
    url: `${base}/methodology#editorial-team`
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

  const makeWebPageNode = (pageUrl, { name = seo.title, description = seo.description, inLanguage = "en-US", extra = {} } = {}) => ({
    "@type": "WebPage",
    "@id": `${pageUrl}#webpage`,
    url: pageUrl,
    name,
    description,
    isPartOf: { "@id": `${base}/#website` },
    inLanguage,
    ...extra
  });

  const makeBreadcrumbNode = (items) => ({
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: item.url
    }))
  });

  if (normalized === "/") {
    const pageUrl = `${base}/`;
    return {
      "@context": "https://schema.org",
      "@graph": [
        orgNode,
        websiteNode,
        makeWebPageNode(pageUrl, {
          extra: {
            about: { "@id": `${base}/#service` },
            primaryImageOfPage: {
              "@type": "ImageObject",
              "@id": `${base}/#hero-image`,
              url: `${base}/assets/og/og-home.png`,
              width: 1200,
              height: 630,
              caption:
                "GOOtester Android closed testing workflow showing 12 to 25 consented human testers, 14-day continuity window, and separate physical-device ARM64 ADB QA"
            }
          }
        }),
        makeBreadcrumbNode([{ name: "Home", url: pageUrl }]),
        {
          "@type": "SoftwareApplication",
          "@id": `${base}/#software`,
          name: "GOOtester Developer Console & Android Closed Testing Platform",
          applicationCategory: "DeveloperApplication",
          operatingSystem: "Android, Web",
          url: pageUrl,
          image: `${base}/assets/og/og-home.png`,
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
          url: pageUrl,
          hasOfferCatalog: offerCatalogNode,
          offers: {
            "@type": "AggregateOffer",
            priceCurrency: "USD",
            lowPrice: "6.00",
            highPrice: "20.00",
            offerCount: 3
          }
        }
      ]
    };
  }

  if (normalized === "/pricing") {
    const pageUrl = `${base}/pricing`;
    return {
      "@context": "https://schema.org",
      "@graph": [
        orgNode,
        websiteNode,
        makeWebPageNode(pageUrl),
        makeBreadcrumbNode([
          { name: "Home", url: `${base}/` },
          { name: "Pricing", url: pageUrl }
        ]),
        {
          "@type": "Service",
          "@id": `${pageUrl}#service`,
          name: "GOOtester Per-App Closed Testing Plans",
          provider: { "@id": `${base}/#organization` },
          areaServed: "Worldwide",
          url: pageUrl,
          hasOfferCatalog: offerCatalogNode
        }
      ]
    };
  }

  if (normalized === "/how-it-works") {
    const pageUrl = `${base}/how-it-works`;
    return {
      "@context": "https://schema.org",
      "@graph": [
        orgNode,
        websiteNode,
        makeWebPageNode(pageUrl),
        makeBreadcrumbNode([
          { name: "Home", url: `${base}/` },
          { name: "How It Works", url: pageUrl }
        ]),
        {
          "@type": "TechArticle",
          "@id": `${pageUrl}#article`,
          mainEntityOfPage: { "@type": "WebPage", "@id": `${pageUrl}#webpage` },
          headline: "How Google Play Closed Testing Works (12 Testers for 14 Days)",
          description: seo.description,
          image: `${base}/assets/og/og-how-it-works.png`,
          datePublished: "2026-11-25",
          dateModified: DEFAULT_CONTENT_LASTMOD,
          inLanguage: "en-US",
          author: editorialAuthorNode,
          publisher: { "@id": `${base}/#organization` }
        }
      ]
    };
  }

  if (normalized === "/faq") {
    const pageUrl = `${base}/faq`;
    return {
      "@context": "https://schema.org",
      "@graph": [
        orgNode,
        websiteNode,
        makeWebPageNode(pageUrl),
        makeBreadcrumbNode([
          { name: "Home", url: `${base}/` },
          { name: "FAQ", url: pageUrl }
        ]),
        {
          "@type": "FAQPage",
          "@id": `${pageUrl}#faq`,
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
    const ordered = getOrderedCanonicalBlogArticles();
    const totalPages = Math.max(1, Math.ceil(ordered.length / BLOG_PAGE_SIZE));
    const safePage = Math.min(totalPages, Math.max(1, Number.isInteger(page) ? page : 1));
    const pageItems = ordered.slice((safePage - 1) * BLOG_PAGE_SIZE, safePage * BLOG_PAGE_SIZE);
    const pageUrl = safePage > 1 ? `${base}/blog?page=${safePage}` : `${base}/blog`;

    return {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "Organization",
          "@id": `${base}/#organization`,
          name: "GOOtester",
          url: `${base}/`,
          logo: `${base}/assets/brand/logo-512.png`
        },
        websiteNode,
        {
          "@type": "CollectionPage",
          "@id": `${pageUrl}#webpage`,
          url: pageUrl,
          name: seo.title,
          description: seo.description,
          isPartOf: { "@id": `${base}/#website` },
          inLanguage: "en-US",
          mainEntity: {
            "@type": "ItemList",
            numberOfItems: pageItems.length,
            itemListElement: pageItems.map((art, i) => ({
              "@type": "ListItem",
              position: (safePage - 1) * BLOG_PAGE_SIZE + i + 1,
              name: formatDetailSeoTitle(art.title, { suffix: "", maxChars: 64 }),
              url: `${base}/blog/${art.slug}`
            }))
          }
        },
        makeBreadcrumbNode([
          { name: "Home", url: `${base}/` },
          { name: "Engineering Blog", url: `${base}/blog` }
        ])
      ]
    };
  }

  if (normalized.startsWith("/blog/topic/")) {
    const catId = normalized.slice("/blog/topic/".length);
    const catMeta = BLOG_CATEGORIES.find((c) => c.id === catId);
    if (catMeta) {
      const pageUrl = `${base}/blog/topic/${catMeta.id}`;
      const clusterArts = getOrderedCanonicalBlogArticles().filter((a) => a.category === catMeta.id);
      return {
        "@context": "https://schema.org",
        "@graph": [
          orgNode,
          websiteNode,
          {
            "@type": "CollectionPage",
            "@id": `${pageUrl}#webpage`,
            url: pageUrl,
            name: catMeta.label,
            description: seo.description,
            isPartOf: { "@id": `${base}/#website` },
            inLanguage: "en-US",
            mainEntity: {
              "@type": "ItemList",
              itemListElement: clusterArts.map((a, i) => ({
                "@type": "ListItem",
                position: i + 1,
                name: a.title,
                url: `${base}/blog/${a.slug}`
              }))
            }
          },
          makeBreadcrumbNode([
            { name: "Home", url: `${base}/` },
            { name: "Engineering Blog", url: `${base}/blog` },
            { name: catMeta.label, url: pageUrl }
          ])
        ]
      };
    }
  }

  if (normalized.startsWith("/blog/")) {
    const slug = normalized.slice("/blog/".length);
    const article = getBlogArticleBySlug(slug);
    if (article) {
      const articleUrl = `${base}/blog/${article.slug}`;
      const ogImg = `${base}${BLOG_CATEGORY_OG_PNG[article.category] || "/assets/og/og-blog-policy.png"}`;
      return {
        "@context": "https://schema.org",
        "@graph": [
          orgNode,
          websiteNode,
          makeWebPageNode(articleUrl),
          makeBreadcrumbNode([
            { name: "Home", url: `${base}/` },
            { name: "Engineering Blog", url: `${base}/blog` },
            { name: article.categoryLabel, url: `${base}/blog/topic/${article.category}` },
            { name: article.title, url: articleUrl }
          ]),
          {
            "@type": ["BlogPosting", "TechArticle"],
            "@id": `${articleUrl}#article`,
            mainEntityOfPage: { "@type": "WebPage", "@id": `${articleUrl}#webpage` },
            headline: article.title,
            alternativeHeadline: article.subtitle,
            description: formatSeoDescription(article.metaDescription || article.subtitle),
            image: [ogImg, `${base}${resolveArticlePngHeroSrc(article)}`],
            datePublished: article.publishedAt || "2026-11-25",
            dateModified: article.updatedAt || DEFAULT_CONTENT_LASTMOD,
            wordCount: article.wordCount,
            timeRequired: `PT${article.readingTimeMinutes || 8}M`,
            articleSection: article.categoryLabel,
            keywords: (article.tags || []).join(", "),
            inLanguage: "en-US",
            author: editorialAuthorNode,
            publisher: { "@id": `${base}/#organization` }
          }
        ]
      };
    }
  }

  if (normalized === "/tools") {
    const pageUrl = `${base}/tools`;
    return {
      "@context": "https://schema.org",
      "@graph": [
        orgNode,
        websiteNode,
        makeWebPageNode(pageUrl),
        makeBreadcrumbNode([
          { name: "Home", url: `${base}/` },
          { name: "Free Developer Tools", url: pageUrl }
        ]),
        {
          "@type": "ItemList",
          name: `GOOtester Free Google Play Closed Testing Developer Tools (${FREE_TOOLS_CATALOG.length})`,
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
          websiteNode,
          makeWebPageNode(toolUrl),
          makeBreadcrumbNode([
            { name: "Home", url: `${base}/` },
            { name: "Free Developer Tools", url: `${base}/tools` },
            { name: tool.shortTitle, url: toolUrl }
          ]),
          {
            "@type": "WebApplication",
            "@id": `${toolUrl}#app`,
            name: tool.title,
            description: formatSeoDescription(tool.metaDescription || tool.subtitle),
            url: toolUrl,
            image: `${base}/assets/og/og-tools.png`,
            applicationCategory: "DeveloperApplication",
            operatingSystem: "Any",
            offers: {
              "@type": "Offer",
              price: "0.00",
              priceCurrency: "USD"
            },
            provider: { "@id": `${base}/#organization` }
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
          websiteNode,
          makeWebPageNode(fwUrl),
          makeBreadcrumbNode([
            { name: "Home", url: `${base}/` },
            { name: "Frameworks", url: `${base}/frameworks` },
            { name: fw.stackName, url: fwUrl }
          ]),
          {
            "@type": "TechArticle",
            "@id": `${fwUrl}#article`,
            mainEntityOfPage: { "@type": "WebPage", "@id": `${fwUrl}#webpage` },
            headline: fw.title,
            description: formatSeoDescription(fw.metaDescription || fw.subtitle),
            image: `${base}/assets/og/og-blog-frameworks.png`,
            datePublished: fw.publishedAt || "2026-11-25",
            dateModified: fw.updatedAt || DEFAULT_CONTENT_LASTMOD,
            inLanguage: "en-US",
            author: editorialAuthorNode,
            publisher: { "@id": `${base}/#organization` }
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
          websiteNode,
          makeWebPageNode(errUrl),
          makeBreadcrumbNode([
            { name: "Home", url: `${base}/` },
            { name: "Error Encyclopedia", url: `${base}/errors` },
            { name: errItem.title, url: errUrl }
          ]),
          {
            "@type": "TechArticle",
            "@id": `${errUrl}#article`,
            mainEntityOfPage: { "@type": "WebPage", "@id": `${errUrl}#webpage` },
            headline: errItem.title,
            description: formatSeoDescription(errItem.metaDescription || errItem.subtitle),
            image: `${base}/assets/og/og-blog-troubleshooting.png`,
            datePublished: errItem.publishedAt || "2026-11-25",
            dateModified: errItem.updatedAt || DEFAULT_CONTENT_LASTMOD,
            inLanguage: "en-US",
            author: editorialAuthorNode,
            publisher: { "@id": `${base}/#organization` }
          }
        ]
      };
    }
  }

  if (normalized.startsWith("/declarations/")) {
    const decl = getDeclarationBySlug(normalized.slice("/declarations/".length));
    if (decl) {
      const declUrl = `${base}${decl.canonicalPath}`;
      return {
        "@context": "https://schema.org",
        "@graph": [
          orgNode,
          websiteNode,
          makeWebPageNode(declUrl),
          makeBreadcrumbNode([
            { name: "Home", url: `${base}/` },
            { name: "App Content Declarations", url: `${base}/declarations` },
            { name: decl.title, url: declUrl }
          ]),
          {
            "@type": "TechArticle",
            "@id": `${declUrl}#article`,
            mainEntityOfPage: { "@type": "WebPage", "@id": `${declUrl}#webpage` },
            headline: decl.title,
            description: formatSeoDescription(decl.metaDescription || decl.subtitle),
            image: `${base}/assets/og/og-blog-policy.png`,
            datePublished: decl.publishedAt || "2026-11-26",
            dateModified: decl.updatedAt || DEFAULT_CONTENT_LASTMOD,
            inLanguage: "en-US",
            author: editorialAuthorNode,
            publisher: { "@id": `${base}/#organization` }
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
          websiteNode,
          makeWebPageNode(compUrl),
          makeBreadcrumbNode([
            { name: "Home", url: `${base}/` },
            { name: "Comparisons", url: `${base}/compare` },
            { name: comp.title, url: compUrl }
          ]),
          {
            "@type": "Article",
            "@id": `${compUrl}#article`,
            mainEntityOfPage: { "@type": "WebPage", "@id": `${compUrl}#webpage` },
            headline: comp.title,
            description: formatSeoDescription(comp.metaDescription || comp.subtitle),
            image: `${base}/assets/og/og-compare.png`,
            datePublished: comp.publishedAt || "2026-11-25",
            dateModified: comp.updatedAt || DEFAULT_CONTENT_LASTMOD,
            inLanguage: "en-US",
            author: editorialAuthorNode,
            publisher: { "@id": `${base}/#organization` }
          }
        ]
      };
    }
  }

  if (normalized === "/integrations") {
    const pageUrl = `${base}/integrations`;
    return {
      "@context": "https://schema.org",
      "@graph": [
        orgNode,
        websiteNode,
        makeWebPageNode(pageUrl),
        makeBreadcrumbNode([
          { name: "Home", url: `${base}/` },
          { name: "CI/CD & GitHub Action", url: pageUrl }
        ]),
        {
          "@type": "SoftwareSourceCode",
          "@id": `${pageUrl}#source`,
          name: "gootester-ci-release-action",
          description: seo.description,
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
    const pageUrl = `${base}/glossary`;
    return {
      "@context": "https://schema.org",
      "@graph": [
        orgNode,
        websiteNode,
        makeWebPageNode(pageUrl),
        makeBreadcrumbNode([
          { name: "Home", url: `${base}/` },
          { name: "Glossary", url: pageUrl }
        ]),
        {
          "@type": "DefinedTermSet",
          "@id": `${pageUrl}#termset`,
          name: "Google Play Closed Testing & Android QA Technical Glossary",
          url: pageUrl,
          hasDefinedTerm: GLOSSARY_TERMS.map((g) => ({
            "@type": "DefinedTerm",
            name: g.term,
            description: g.shortDefinition,
            url: `${pageUrl}#${g.slug}`,
            inDefinedTermSet: `${pageUrl}#termset`
          }))
        }
      ]
    };
  }

  if (normalized === "/declarations") {
    const pageUrl = `${base}/declarations`;
    return {
      "@context": "https://schema.org",
      "@graph": [
        orgNode,
        websiteNode,
        {
          "@type": "CollectionPage",
          "@id": `${pageUrl}#webpage`,
          url: pageUrl,
          name: seo.title,
          description: seo.description,
          isPartOf: { "@id": `${base}/#website` },
          inLanguage: "en-US",
          mainEntity: {
            "@type": "ItemList",
            itemListElement: APP_CONTENT_DECLARATIONS.map((d, idx) => ({
              "@type": "ListItem",
              position: idx + 1,
              name: d.title,
              url: `${base}${d.canonicalPath}`
            }))
          }
        },
        makeBreadcrumbNode([
          { name: "Home", url: `${base}/` },
          { name: "App Content Declarations", url: pageUrl }
        ])
      ]
    };
  }

  if (normalized === "/benchmarks/google-play-closed-testing-2026") {
    const pageUrl = `${base}${BENCHMARK_2026_DATASET.canonicalPath}`;
    return {
      "@context": "https://schema.org",
      "@graph": [
        orgNode,
        websiteNode,
        makeWebPageNode(pageUrl),
        makeBreadcrumbNode([
          { name: "Home", url: `${base}/` },
          { name: "Methodology", url: `${base}/methodology` },
          { name: BENCHMARK_2026_DATASET.title, url: pageUrl }
        ]),
        {
          "@type": "Dataset",
          "@id": `${pageUrl}#dataset`,
          name: BENCHMARK_2026_DATASET.title,
          description: formatSeoDescription(BENCHMARK_2026_DATASET.metaDescription),
          url: pageUrl,
          license: "https://creativecommons.org/licenses/by/4.0/",
          isAccessibleForFree: true,
          creator: { "@id": `${base}/#organization` },
          datePublished: "2026-11-25",
          dateModified: BENCHMARK_2026_DATASET.updatedAt || DEFAULT_CONTENT_LASTMOD,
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
        }
      ]
    };
  }

  const i18nGuideMatchStruct = normalized.match(/^\/([a-z]{2})\/guides\/([a-z0-9-]+)$/);
  if (i18nGuideMatchStruct) {
    const guide = getI18nPillarGuide(i18nGuideMatchStruct[1], i18nGuideMatchStruct[2]);
    if (guide) {
      const guideUrl = `${base}${guide.canonicalPath}`;
      return {
        "@context": "https://schema.org",
        "@graph": [
          orgNode,
          websiteNode,
          makeWebPageNode(guideUrl, { inLanguage: guide.langCode }),
          makeBreadcrumbNode([
            { name: "Home", url: `${base}/` },
            { name: guide.nativeLangName, url: `${base}/${guide.langCode}` },
            { name: guide.title, url: guideUrl }
          ]),
          {
            "@type": "TechArticle",
            "@id": `${guideUrl}#article`,
            mainEntityOfPage: { "@type": "WebPage", "@id": `${guideUrl}#webpage` },
            headline: guide.title,
            description: formatSeoDescription(guide.metaDescription || guide.subtitle),
            image: `${base}/assets/og/og-i18n.png`,
            datePublished: "2026-11-26",
            dateModified: DEFAULT_CONTENT_LASTMOD,
            inLanguage: guide.langCode,
            author: editorialAuthorNode,
            publisher: { "@id": `${base}/#organization` }
          }
        ]
      };
    }
  }

  const rootSlug = normalized.replace(/^\/+/, "");
  const bofu = getBofuSolutionBySlug(rootSlug);
  if (bofu) {
    const bofuUrl = `${base}${bofu.canonicalPath}`;
    return {
      "@context": "https://schema.org",
      "@graph": [
        orgNode,
        websiteNode,
        makeWebPageNode(bofuUrl),
        makeBreadcrumbNode([
          { name: "Home", url: `${base}/` },
          { name: bofu.title, url: bofuUrl }
        ]),
        {
          "@type": "Service",
          "@id": `${bofuUrl}#service`,
          name: bofu.title,
          description: formatSeoDescription(bofu.metaDescription || bofu.subtitle),
          provider: { "@id": `${base}/#organization` },
          areaServed: "Worldwide",
          url: bofuUrl,
          hasOfferCatalog: offerCatalogNode
        }
      ]
    };
  }

  const i18nHub = getI18nHubByLang(rootSlug);
  if (i18nHub) {
    const hubUrl = `${base}${i18nHub.canonicalPath}`;
    return {
      "@context": "https://schema.org",
      "@graph": [
        orgNode,
        websiteNode,
        makeWebPageNode(hubUrl, { inLanguage: i18nHub.langCode }),
        makeBreadcrumbNode([
          { name: "Home", url: `${base}/` },
          { name: i18nHub.nativeName || i18nHub.langCode.toUpperCase(), url: hubUrl }
        ]),
        {
          "@type": "Service",
          "@id": `${hubUrl}#service`,
          name: i18nHub.heroTitle,
          description: formatSeoDescription(i18nHub.metaDescription || i18nHub.heroSubtitle),
          provider: { "@id": `${base}/#organization` },
          areaServed: "Worldwide",
          inLanguage: i18nHub.langCode,
          url: hubUrl,
          hasOfferCatalog: offerCatalogNode
        }
      ]
    };
  }

  const entry = CORE_ROUTE_SEO[normalized];
  if (entry) {
    const pageUrl = `${base}${entry.canonicalPath}`;
    return {
      "@context": "https://schema.org",
      "@graph": [
        orgNode,
        websiteNode,
        makeWebPageNode(pageUrl),
        makeBreadcrumbNode([
          { name: "Home", url: `${base}/` },
          { name: entry.title.split(" — ")[0], url: pageUrl }
        ])
      ]
    };
  }

  return null;
}

function renderVisibleFaqsSectionHtml(faqs, heading = "Frequently Asked Questions") {
  if (!Array.isArray(faqs) || faqs.length === 0) return "";
  const items = faqs
    .map(
      (f) =>
        `<article class="gt-faq-item"><h3 class="gt-card-title">${formatSafeInlineMarkdown(f.question)}</h3><p class="gt-muted">${formatSafeInlineMarkdown(f.answer)}</p></article>`
    )
    .join("\n");
  return `<section class="gt-card gt-stack-md"><h2 class="gt-section-title">${escapeHtml(heading)}</h2>${items}</section>`;
}

function getCircularSiblings(list, currentItem, count = 4) {
  if (!Array.isArray(list) || list.length <= 1) return [];
  const idx = list.indexOf(currentItem);
  const start = idx >= 0 ? idx : 0;
  const out = [];
  const limit = Math.min(count, list.length - 1);
  for (let step = 1; step <= limit; step++) {
    out.push(list[(start + step) % list.length]);
  }
  return out;
}

function renderPrerenderedBlogArticleHtml(article, { pub, dash }) {
  const ordered = getOrderedCanonicalBlogArticles();
  const curIdx = ordered.findIndex((a) => a.slug === article.slug);
  const adjacent = [];
  if (curIdx >= 0 && ordered.length > 1) {
    adjacent.push(ordered[(curIdx + 1) % ordered.length]);
    if (ordered.length > 2) adjacent.push(ordered[(curIdx - 1 + ordered.length) % ordered.length]);
  }
  const seenSlugs = new Set([article.slug]);
  const related = [];
  for (const cand of [...getRelatedBlogArticles(article, 3), ...adjacent]) {
    if (!cand || seenSlugs.has(cand.slug)) continue;
    seenSlugs.add(cand.slug);
    related.push(cand);
    if (related.length >= 4) break;
  }
  const takeawaysHtml = (article.keyTakeaways || [])
    .map((t) => `<li>${formatSafeInlineMarkdown(t)}</li>`)
    .join("\n");

  const tocHtml = (article.sections || [])
    .map((sec, idx) => `<li><a href="#${escapeHtml(sec.id)}">${idx + 1}. ${formatSafeInlineMarkdown(sec.heading)}</a></li>`)
    .join("\n");

  const sectionsHtml = (article.sections || [])
    .map((sec, idx) => {
      const paras = (sec.paragraphs || [])
        .map((p) => `<p class="gt-blog-p">${formatSafeInlineMarkdown(p)}</p>`)
        .join("\n");
      const callout = sec.callout
        ? `<aside class="gt-card"><strong>${formatSafeInlineMarkdown(sec.callout.title)}:</strong> ${formatSafeInlineMarkdown(sec.callout.body)}</aside>`
        : "";
      const steps =
        Array.isArray(sec.numberedSteps) && sec.numberedSteps.length > 0
          ? `<ol class="gt-blog-steps">${sec.numberedSteps
              .map(
                (st) =>
                  `<li class="gt-blog-step-item"><strong>${formatSafeInlineMarkdown(st.title)}:</strong> ${formatSafeInlineMarkdown(st.detail)}</li>`
              )
              .join("\n")}</ol>`
          : "";
      const bullets =
        Array.isArray(sec.bullets) && sec.bullets.length > 0
          ? `<ul class="gt-feature-list">${sec.bullets.map((b) => `<li>${formatSafeInlineMarkdown(b)}</li>`).join("\n")}</ul>`
          : "";
      const table = sec.table
        ? `<div class="gt-table-region"><table class="gt-table">${
            sec.table.caption
              ? `<caption class="gt-blog-table-caption">${formatSafeInlineMarkdown(sec.table.caption)}</caption>`
              : ""
          }<thead><tr>${(sec.table.headers || []).map((h) => `<th>${formatSafeInlineMarkdown(h)}</th>`).join("")}</tr></thead><tbody>${(
            sec.table.rows || []
          )
            .map((row) => `<tr>${(row || []).map((cell) => `<td>${formatSafeInlineMarkdown(cell)}</td>`).join("")}</tr>`)
            .join("\n")}</tbody></table></div>`
        : "";
      const code = sec.codeBlock
        ? `<pre class="gt-code-pre"><code>${escapeHtml(sec.codeBlock.code)}</code></pre>`
        : "";
      const subsections =
        Array.isArray(sec.subsections) && sec.subsections.length > 0
          ? sec.subsections
              .map((sub) => {
                const subParas = (sub.paragraphs || [])
                  .map((sp) => `<p class="gt-blog-p">${formatSafeInlineMarkdown(sp)}</p>`)
                  .join("\n");
                const subBullets =
                  Array.isArray(sub.bullets) && sub.bullets.length > 0
                    ? `<ul class="gt-feature-list">${sub.bullets.map((sb) => `<li>${formatSafeInlineMarkdown(sb)}</li>`).join("\n")}</ul>`
                    : "";
                const subCode = sub.codeBlock
                  ? `<pre class="gt-code-pre"><code>${escapeHtml(sub.codeBlock.code)}</code></pre>`
                  : "";
                return `<div class="gt-blog-subsection"><h3 class="gt-card-title">${formatSafeInlineMarkdown(sub.subheading)}</h3>${subParas}${subBullets}${subCode}</div>`;
              })
              .join("\n")
          : "";

      const inlineDiagram =
        idx === 1 && article.diagramImage
          ? `<figure class="gt-blog-figure"><img src="${escapeHtml(article.diagramImage.src)}" alt="${escapeHtml(article.diagramImage.alt)}" width="800" height="300" loading="lazy" class="gt-blog-diagram-img" /><figcaption class="gt-blog-figcaption">${formatSafeInlineMarkdown(article.diagramImage.caption)}</figcaption></figure>`
          : "";

      return [
        `<section id="${escapeHtml(sec.id)}" class="gt-card gt-stack-md">`,
        `  <h2 class="gt-section-title">${idx + 1}. ${formatSafeInlineMarkdown(sec.heading)}</h2>`,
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
          .map((c) => `<li>${formatSafeInlineMarkdown(c)}</li>`)
          .join("\n")}</ul></section>`
      : "";

  const faqHtml = renderVisibleFaqsSectionHtml(article.faqs);

  const relatedHtml = related
    .map(
      (r) =>
        `<article class="gt-plan-card"><img src="${escapeHtml(resolveArticlePngHeroSrc(r))}" alt="${escapeHtml(r.title)}" width="840" height="468" loading="lazy" class="gt-blog-card-img" /><h3 class="gt-card-title"><a href="${pub}/blog/${escapeHtml(r.slug)}">${escapeHtml(r.title)}</a></h3><p class="gt-small gt-muted">${formatSafeInlineMarkdown(r.subtitle)}</p></article>`
    )
    .join("\n");

  return [
    `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg">`,
    `  <nav aria-label="Breadcrumb" class="gt-blog-breadcrumb"><a href="${pub}/">Home</a> / <a href="${pub}/blog">Engineering Blog</a> / <a href="${pub}/blog/topic/${escapeHtml(article.category)}">${escapeHtml(article.categoryLabel)}</a> / <span>Guide #${String(article.guideNumber).padStart(2, "0")}</span></nav>`,
    `  <header class="gt-blog-post-header gt-stack-md">`,
    `    <p class="gt-small gt-muted">Guide #${String(article.guideNumber).padStart(2, "0")} · ${escapeHtml(article.categoryLabel)} · ${article.readingTimeMinutes} min read · ${article.wordCount} words · Verified ${escapeHtml(article.updatedAt)}</p>`,
    `    <h1 class="gt-page-title gt-blog-h1">${formatSafeInlineMarkdown(article.title)}</h1>`,
    `    <p class="gt-hero-sub">${formatSafeInlineMarkdown(article.subtitle)}</p>`,
    `    <p class="gt-small">By <a href="${pub}/methodology#editorial-team"><strong>${escapeHtml(EDITORIAL_TEAM_NAME)}</strong></a></p>`,
    `  </header>`,
    `  <figure class="gt-blog-figure"><img src="${escapeHtml(resolveArticlePngHeroSrc(article))}" alt="${escapeHtml(article.heroImage.alt)}" width="840" height="468" class="gt-blog-hero-img" /><figcaption class="gt-blog-figcaption">${formatSafeInlineMarkdown(article.heroImage.caption)}</figcaption></figure>`,
    `  <section class="gt-blog-takeaways-box"><h2 class="gt-card-title">Executive Summary &amp; Citation-Ready Key Takeaways (TL;DR)</h2><ul class="gt-feature-list">${takeawaysHtml}</ul></section>`,
    `  <nav aria-label="Table of contents" class="gt-card"><h2 class="gt-card-title">Table of Contents</h2><ol>${tocHtml}</ol></nav>`,
    `  <article class="gt-blog-article gt-stack-lg">`,
    sectionsHtml,
    checklistHtml,
    faqHtml,
    `    <div class="gt-next-action-card"><div><h2 class="gt-card-title">Need 12 to 25 Real Consented Human Testers for 14 Consecutive Days?</h2><p class="gt-small gt-muted">One-time per-app pricing ($6 Basic · $12 Standard · $20 Premium). Service clock starts only after Play Console Google Group (<code>${escapeHtml(CANONICAL_GOOGLE_GROUP)}</code>) setup verification. Google Play independently determines Production Access.</p></div><div><a href="${dash}/register?plan=standard" class="gt-cta-link gt-cta-primary">Start a 14-day campaign ($6–$20)</a> <a href="${pub}/pricing" class="gt-cta-link gt-cta-secondary">Compare plans</a></div></div>`,
    `  </article>`,
    `  <section class="gt-public-section"><h2 class="gt-section-title">Related Google Play Engineering Guides</h2><div class="gt-grid-3">${relatedHtml}</div></section>`,
    `</div></section>`
  ].join("\n");
}

/**
 * Builds CSP-safe (zero inline style, zero script, zero on*=) pre-rendered semantic HTML
 * injected inside `<div id="root">...</div>` for public routes on gootester.com.
 */
export function buildPrerenderedBodyHtml(
  normPath,
  { publicOrigin = CANONICAL_PUBLIC_ORIGIN, dashboardOrigin = CANONICAL_DASHBOARD_ORIGIN, page = 1 } = {}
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
  const seo = CORE_ROUTE_SEO[normalized];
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
  const orderedBlogs = getOrderedCanonicalBlogArticles();

  const navHtml = [
    `<header class="gt-public-header">`,
    `  <div class="gt-container-public gt-public-header__inner">`,
    `    <a href="${pub}/" class="gt-brand-mark" aria-label="GOOtester Home">`,
    `      <img src="/assets/brand/favicon.svg" alt="" width="28" height="28" class="gt-brand-mark__icon" />`,
    `      <span class="gt-brand-mark__word"><strong>GOO</strong><span>tester</span></span>`,
    `    </a>`,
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

  // Synchronized SSR footer covering all core hubs, Wave-A commercial hubs & legal pages (0 Wave-A orphans!)
  const footerHtml = [
    `<footer class="gt-public-footer">`,
    `  <div class="gt-container-public">`,
    `    <div class="gt-public-footer__grid">`,
    `      <div class="gt-stack-sm">`,
    `        <p class="gt-small gt-muted">GOOtester — Per-app Google Play Closed Testing coordination, setup guidance, and evidence tracking for independent Android developers.</p>`,
    `      </div>`,
    `      <div>`,
    `        <h2 class="gt-public-footer__heading">Service &amp; Teams</h2>`,
    `        <ul class="gt-public-footer__list">`,
    `          <li><a href="${pub}/how-it-works">How it works</a></li>`,
    `          <li><a href="${pub}/pricing">Per-app plans ($6–$20)</a></li>`,
    `          <li><a href="${pub}/google-play-12-testers">12 testers for Google Play</a></li>`,
    `          <li><a href="${pub}/hire-12-google-play-testers">Hire 12 Google Play testers</a></li>`,
    `          <li><a href="${pub}/no-code-android-closed-testing">No-code Android closed testing</a></li>`,
    `          <li><a href="${pub}/production-access-rejection-recovery">Rejection recovery</a></li>`,
    `          <li><a href="${pub}/vibe-coding-android-publishing">Vibe coding Android publishing</a></li>`,
    `          <li><a href="${pub}/sample-reports">Sample deliverable blueprints</a></li>`,
    `          <li><a href="${pub}/compare">Testing models compared (${COMPARE_GUIDES_CATALOG.length})</a></li>`,
    `        </ul>`,
    `      </div>`,
    `      <div>`,
    `        <h2 class="gt-public-footer__heading">Guidance &amp; Tools</h2>`,
    `        <ul class="gt-public-footer__list">`,
    `          <li><a href="${pub}/tools">Free developer tools (${FREE_TOOLS_CATALOG.length})</a></li>`,
    `          <li><a href="${pub}/declarations">App Content declarations (${APP_CONTENT_DECLARATIONS.length})</a></li>`,
    `          <li><a href="${pub}/frameworks">Framework playbooks (${FRAMEWORK_PLAYBOOKS.length})</a></li>`,
    `          <li><a href="${pub}/errors">Play Console error fixes (${PLAY_CONSOLE_ERRORS.length})</a></li>`,
    `          <li><a href="${pub}/benchmarks/google-play-closed-testing-2026">2026 Statistical Benchmarks</a></li>`,
    `          <li><a href="${pub}/integrations">GitHub Action &amp; CI/CD</a></li>`,
    `          <li><a href="${pub}/blog">Engineering Blog (${orderedBlogs.length} Guides)</a></li>`,
    `          <li><a href="${pub}/glossary">Play Console Glossary</a></li>`,
    `          <li><a href="${pub}/methodology">Provenance &amp; Methodology</a></li>`,
    `          <li><a href="${pub}/faq">Frequently asked questions</a></li>`,
    `          <li><a href="${pub}/support">Support</a></li>`,
    `        </ul>`,
    `      </div>`,
    `      <div>`,
    `        <h2 class="gt-public-footer__heading">Policies &amp; Feeds</h2>`,
    `        <ul class="gt-public-footer__list">`,
    `          <li><a href="${pub}/legal/terms">Terms of Service</a></li>`,
    `          <li><a href="${pub}/legal/privacy">Privacy Policy</a></li>`,
    `          <li><a href="${pub}/legal/refund">Retest &amp; Refund Policy</a></li>`,
    `          <li><a href="${pub}/blog/rss.xml">RSS Feed</a> · <a href="${pub}/openapi.json">OpenAPI 3.1</a> · <a href="${pub}/llms.txt">llms.txt</a></li>`,
    ...(ACTIVE_INDEXABLE_LOCALES.length > 1
      ? [
          `          <li>Global Guides: ${ACTIVE_INDEXABLE_LOCALES.filter((l) => l !== "en")
            .map((l) => `<a href="${pub}/${escapeHtml(l)}">${escapeHtml(l.toUpperCase())}</a>`)
            .join(" · ")}</li>`
        ]
      : []),
    `          <li><a href="${dash}/login">Customer console sign in</a></li>`,
    `        </ul>`,
    `      </div>`,
    `    </div>`,
    `    <div class="gt-public-footer__disclaimer">`,
    `      <span>GOOtester is an independent closed-testing coordination service and is not affiliated with, sponsored by, or endorsed by Google LLC. Google Play reviews and determines production access eligibility independently.</span>`,
    `    </div>`,
    `  </div>`,
    `</footer>`
  ].join("\n");

  const faqListHtml = GEO_FAQ_ENTITIES.map(
    (f) =>
      `<article class="gt-faq-item"><h2 class="gt-card-title">${formatSafeInlineMarkdown(f.question)}</h2><p class="gt-muted">${formatSafeInlineMarkdown(f.answer)}</p></article>`
  ).join("\n");

  const pricingCardsHtml = [
    `<div class="gt-grid-3">`,
    `  <article class="gt-plan-card">`,
    `    <h2 class="gt-card-title">Basic — $6.00 USD / app</h2>`,
    `    <p class="gt-small gt-muted">For solo indie developers launching their first closed testing track.</p>`,
    `    <ul class="gt-feature-list">`,
    `      <li>Target of 12 consented human testers</li>`,
    `      <li>14-day GOOtester service testing window</li>`,
    `      <li>Guided Google Play Console setup &amp; URL validation</li>`,
    `      <li>Evidence-backed testing summary &amp; Production Access checklist</li>`,
    `    </ul>`,
    `    <a href="${dash}/register?plan=basic" class="gt-cta-link gt-cta-secondary">Choose Basic ($6)</a>`,
    `  </article>`,
    `  <article class="gt-plan-card">`,
    `    <h2 class="gt-card-title">Standard — $12.00 USD / app</h2>`,
    `    <p class="gt-small gt-muted">Adds tester and schedule margin to protect against participant dropouts.</p>`,
    `    <ul class="gt-feature-list">`,
    `      <li>Target of 15 consented human testers (extra dropout margin)</li>`,
    `      <li>14-day service testing window + 2-day buffer (16-day coverage)</li>`,
    `      <li>Guided Play Console setup, feedback tracking &amp; evidence report</li>`,
    `      <li>Supplemental automated physical-device ADB QA diagnostics (tracked separately)</li>`,
    `    </ul>`,
    `    <a href="${dash}/register?plan=standard" class="gt-cta-link gt-cta-primary">Choose Standard ($12)</a>`,
    `  </article>`,
    `  <article class="gt-plan-card">`,
    `    <h2 class="gt-card-title">Premium — $20.00 USD / app</h2>`,
    `    <p class="gt-small gt-muted">Extended service window and broader tester target for multi-iteration releases.</p>`,
    `    <ul class="gt-feature-list">`,
    `      <li>Target of 25 consented human testers</li>`,
    `      <li>21-day extended GOOtester service window + 3-day buffer (24-day coverage)</li>`,
    `      <li>Multi-release feedback &amp; evidence lineage tracking</li>`,
    `      <li>Priority support triage &amp; Production Access preparation kit</li>`,
    `    </ul>`,
    `    <a href="${dash}/register?plan=premium" class="gt-cta-link gt-cta-secondary">Choose Premium ($20)</a>`,
    `  </article>`,
    `</div>`
  ].join("\n");

  const stepsHtml = [
    `<ol class="gt-stack-sm">`,
    ...HOW_IT_WORKS_SSR_STEPS.map(
      (s) =>
        `  <li class="gt-card"><h3>Step ${s.step}: ${escapeHtml(s.title)}</h3><p>${formatSafeInlineMarkdown(s.summary)}</p><p class="gt-small gt-muted">${formatSafeInlineMarkdown(s.detail)}</p></li>`
    ),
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
      `    <article class="gt-card"><h3>Topic Cluster Hubs (${BLOG_CATEGORIES.length})</h3><ul>${BLOG_CATEGORIES.map(
        (c) => `<li><a href="${pub}/blog/topic/${escapeHtml(c.id)}">${escapeHtml(c.label)}</a></li>`
      ).join("")}<li><a href="${pub}/blog">All ${orderedBlogs.length} Engineering Guides</a></li></ul></article>`,
      `    <article class="gt-card"><h3>Free Tools (${FREE_TOOLS_CATALOG.length}) &amp; ${FRAMEWORK_PLAYBOOKS.length} Frameworks</h3><ul>${FREE_TOOLS_CATALOG.slice(0, 8).map(
        (t) => `<li><a href="${pub}/tools/${escapeHtml(t.slug)}">${escapeHtml(t.shortTitle)}</a></li>`
      ).join("")}<li><a href="${pub}/tools">All ${FREE_TOOLS_CATALOG.length} Free Developer Tools</a></li><li><a href="${pub}/frameworks">All ${FRAMEWORK_PLAYBOOKS.length} Framework Playbooks (.aab)</a></li><li><a href="${pub}/declarations">All ${APP_CONTENT_DECLARATIONS.length} App Content Declarations</a></li></ul></article>`,
      `    <article class="gt-card"><h3>Play Console Errors (${PLAY_CONSOLE_ERRORS.length}) &amp; Comparisons (${COMPARE_GUIDES_CATALOG.length})</h3><ul>${PLAY_CONSOLE_ERRORS.slice(0, 5).map(
        (er) => `<li><a href="${pub}/errors/${escapeHtml(er.slug)}">${escapeHtml(er.title)}</a></li>`
      ).join("")}<li><a href="${pub}/errors">All ${PLAY_CONSOLE_ERRORS.length} Play Console Error Fixes</a></li><li><a href="${pub}/compare/best-google-play-closed-testing-services-2026">Best Google Play Closed Testing Services (2026)</a></li><li><a href="${pub}/google-play-closed-testing-cost">Google Play Closed Testing Cost ($6–$20)</a></li><li><a href="${pub}/google-play-closed-testing-bundles">Multi-App Closed Testing Bundles</a></li><li><a href="${pub}/compare/gootester-vs-testers-community">GOOtester vs. Testers Community</a></li><li><a href="${pub}/compare/gootester-vs-betatribe-and-testerbee">GOOtester vs. BetaTribe &amp; TesterBee</a></li><li><a href="${pub}/compare">All ${COMPARE_GUIDES_CATALOG.length} Testing Model Comparisons</a></li><li><a href="${pub}/benchmarks/google-play-closed-testing-2026">2026 Statistical Benchmarks</a></li><li><a href="${pub}/methodology">Provenance &amp; Methodology</a></li></ul></article>`,
      `  </div>`,
      `</div></section>`
    ].join("\n");

    mainBody = [
      `<div class="gt-lp">`,
      `  <section class="gt-lp-hero" aria-labelledby="landing-hero-heading">`,
      `    <div class="gt-container-public gt-lp-hero-grid">`,
      `      <div>`,
      `        <p class="gt-lp-eyebrow-pill"><span>Google Play closed testing · 14-day workflow</span></p>`,
      `        <h1 id="landing-hero-heading" class="gt-lp-hero-h1"><span class="gt-lp-hero-h1-line">Get 12–25 real</span><span class="gt-lp-hero-h1-line">Android testers</span><span class="gt-lp-hero-h1-line">for 14+ days.</span></h1>`,
      `        <p class="gt-lp-hero-sub">Coordinate consented human testers via Google Groups (<span class="gt-mono">${escapeHtml(CANONICAL_GOOGLE_GROUP)}</span>) with zero Play Console passwords shared. Track real human participation separately from physical ARM64 ADB diagnostics — one-time payment per app.</p>`,
      `        <div class="gt-lp-cta-row">`,
      `          <a href="${dash}/register?plan=standard" class="gt-lp-pill-primary"><span>Get testers from $6.00</span></a>`,
      `          <a href="${pub}/how-it-works" class="gt-lp-ghost-link"><span>See how it works</span></a>`,
      `        </div>`,
      `        <p class="gt-lp-trust-line"><span>Zero Play Console passwords · Official Google Group opt-in · Separate physical ARM64 QA</span></p>`,
      `      </div>`,
      `      <div class="gt-lp-hero-visual" role="region" aria-label="Illustrative preview of the 14-day closed testing journey">`,
      `        <div class="gt-lp-hero-stage">`,
      `          <div class="gt-lp-phone-stage-center">`,
      `            <div class="gt-lp-phone-card">`,
      `              <div class="gt-lp-phone-screen">`,
      `                <img src="/assets/brand/mascot-goo-3d.png" width="128" height="128" alt="GOOtester mascot" class="gt-lp-phone-mascot" loading="eager" decoding="async" />`,
      `                <p class="gt-lp-phone-kicker">Google Play closed testing</p>`,
      `                <p class="gt-lp-phone-title">Real testers. All 14 days.</p>`,
      `              </div>`,
      `            </div>`,
      `          </div>`,
      `        </div>`,
      `      </div>`,
      `    </div>`,
      `  </section>`,
      `  <section class="gt-lp-facts-strip" aria-label="Verified policy and pricing facts">`,
      `    <div class="gt-container-public gt-lp-facts-grid">`,
      `      <div class="gt-lp-fact-col"><h2 class="gt-lp-fact-title">12–25 real testers</h2><p class="gt-lp-fact-desc">Consented people on their own Android phones via <span class="gt-mono">${escapeHtml(CANONICAL_GOOGLE_GROUP)}</span> — zero Play Console credentials shared.</p></div>`,
      `      <div class="gt-lp-fact-col"><h2 class="gt-lp-fact-title">One-time per app ($6–$20)</h2><p class="gt-lp-fact-desc">Basic (12 testers / 14d), Standard (15 / 16d), and Premium (25 / 24d). Zero subscriptions.</p></div>`,
      `      <div class="gt-lp-fact-col"><h2 class="gt-lp-fact-title">Zero conflation QA</h2><p class="gt-lp-fact-desc">Consented human testers tracked strictly apart from automated physical ARM64 ADB runs.</p></div>`,
      `    </div>`,
      `  </section>`,
      `  <section class="gt-public-section"><div class="gt-container-public gt-stack-md">`,
      `    <h2 class="gt-section-title">One-Time Per-App Closed Testing Plans</h2>`,
      `    <p class="gt-muted">Google Play requires personal developer accounts created after November 13, 2023 to complete a closed test with at least 12 testers continuously opted-in for 14 consecutive days (updated from the former 20-tester requirement in December 2024). GOOtester coordinates real consented human testers, keeps automated physical-device ARM64 ADB QA strictly separate, and never asks for your Play Console login.</p>`,
      `    ${pricingCardsHtml}`,
      `  </div></section>`,
      `  <section class="gt-public-section"><div class="gt-container-public gt-stack-md">`,
      `    <h2 class="gt-section-title">How 14-Day Google Play Closed Testing Works</h2>`,
      `    ${stepsHtml}`,
      `  </div></section>`,
      `  <section class="gt-public-section"><div class="gt-container-public gt-stack-md">`,
      `    <h2 class="gt-section-title">Frequently Asked Questions &amp; Rejection Recovery</h2>`,
      `    ${faqListHtml}`,
      `  </div></section>`,
      `  ${homeHubDirectoryHtml}`,
      `</div>`
    ].join("\n");
  } else if (normalized === "/pricing") {
    mainBody = [
      `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg">`,
      `  <div class="gt-section-header">`,
      `    <h1 id="pricing-page-heading" class="gt-page-title">One-time per-app pricing</h1>`,
      `    <p class="gt-muted">Pay once per Android application package ID. All amounts are loaded directly from GOOtester's server configuration in USD; applicable taxes are calculated by Dodo Payments at checkout.</p>`,
      `  </div>`,
      `  ${pricingCardsHtml}`,
      `  <section class="gt-card gt-stack-md">`,
      `    <h2 class="gt-section-title">Plan comparison</h2>`,
      `    <p class="gt-muted">All plans include Play Console setup guidance, pseudonymous tester tracking, and honest evidence reports.</p>`,
      `    <div class="gt-table-region"><table class="gt-table">`,
      `      <thead><tr><th>Feature</th><th>Basic</th><th>Standard</th><th>Premium</th></tr></thead>`,
      `      <tbody>`,
      `        <tr><th>One-time price (USD)</th><td><strong>$6.00</strong></td><td><strong>$12.00</strong></td><td><strong>$20.00</strong></td></tr>`,
      `        <tr><th>Target consented human testers</th><td>12 testers</td><td>15 testers</td><td>25 testers</td></tr>`,
      `        <tr><th>GOOtester service testing window</th><td>14 days</td><td>14 days</td><td>21 days</td></tr>`,
      `        <tr><th>Extra schedule buffer</th><td>None</td><td>+2 days (16-day coverage)</td><td>+3 days (24-day coverage)</td></tr>`,
      `        <tr><th>Separate physical-device ADB QA</th><td>Optional add-on</td><td>Included (separate panel)</td><td>Included (separate panel)</td></tr>`,
      `        <tr><th>Multi-release feedback lineage</th><td>Baseline summary</td><td>Release-tagged feedback</td><td>Priority Production Access kit</td></tr>`,
      `      </tbody>`,
      `    </table></div>`,
      `  </section>`,
      `  <section class="gt-card gt-stack-md">`,
      `    <h2 class="gt-section-title">Important service disclosures</h2>`,
      `    <ul class="gt-feature-list">`,
      `      <li><strong>Not a Google guarantee:</strong> Google Play makes all Production Access decisions independently. Premium's 21-day window (+3 buffer) is a GOOtester service tier for iterative testing, not a Google requirement.</li>`,
      `      <li><strong>Post-verification clock:</strong> Your service clock starts only after Play Console Google Group (<code>${escapeHtml(CANONICAL_GOOGLE_GROUP)}</code>) setup is verified and human recruitment starts — never prematurely at checkout.</li>`,
      `      <li><strong>Taxes &amp; billing:</strong> Currency is USD. Exact taxes and final total are calculated and shown by Dodo Payments before you authorize payment.</li>`,
      `      <li><strong>Retest &amp; refund policy:</strong> Review our <a href="${pub}/legal/refund">Retest &amp; Refund Policy</a>, <a href="${pub}/legal/terms">Terms of Service</a>, and <a href="${pub}/legal/privacy">Privacy Policy</a> before checkout.</li>`,
      `    </ul>`,
      `  </section>`,
      `  <nav aria-label="Pricing comparisons and bundles" class="gt-card gt-stack-sm">`,
      `    <h2 class="gt-section-title">Compare Models, Bundles &amp; Evidence Blueprints</h2>`,
      `    <ul class="gt-feature-list">`,
      `      <li><a href="${pub}/compare/best-google-play-closed-testing-services-2026">2026 Google Play Closed Testing Services Compared ($6–$20 vs. Subscriptions &amp; DIY)</a></li>`,
      `      <li><a href="${pub}/google-play-closed-testing-cost">Complete Google Play Closed Testing Cost Breakdown (2026)</a></li>`,
      `      <li><a href="${pub}/google-play-closed-testing-bundles">Multi-App Closed Testing Bundles (3-Pack -15% · 5-Pack -20%)</a></li>`,
      `      <li><a href="${pub}/sample-reports">Sample Deliverable &amp; ARM64 ADB QA Blueprints</a></li>`,
      `      <li><a href="${pub}/benchmarks/google-play-closed-testing-2026">12 vs. 15 vs. 25 Tester Survival Math Benchmarks</a></li>`,
      `    </ul>`,
      `  </nav>`,
      `</div></section>`
    ].join("\n");
  } else if (normalized === "/how-it-works") {
    const fwGuidesHtml = VIBE_FRAMEWORK_SSR_GUIDES.map(
      (g) =>
        `<article class="gt-card"><h3>${escapeHtml(g.stack)}</h3><p class="gt-small gt-muted">Config file: ${escapeHtml(g.configFile)}</p><p class="gt-small">${formatSafeInlineMarkdown(g.packageHint)}</p><pre class="gt-code-pre"><code>${escapeHtml(g.aabCommand)}</code></pre><p class="gt-small gt-muted">${formatSafeInlineMarkdown(g.tip)}</p></article>`
    ).join("\n");
    mainBody = [
      `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg">`,
      `  <div class="gt-section-header">`,
      `    <h1 id="how-page-heading" class="gt-page-title">How Google Play Closed Testing works</h1>`,
      `    <p class="gt-muted">A transparent, six-step workflow built for indie Android developers and AI Studio / vibe-coded apps — with zero Play Console credential sharing and honest evidence tracking.</p>`,
      `  </div>`,
      `  ${stepsHtml}`,
      `  <section id="vibe-coder-guide" class="gt-stack-md">`,
      `    <h2 class="gt-section-title">AI Studio, Capacitor, Expo &amp; Flutter bundle guide</h2>`,
      `    <p class="gt-muted">Google Play Closed Testing requires a signed Android App Bundle (<code>.aab</code>) uploaded to your Play Console Closed testing track. Build and sync releases without ever sharing your Play Console login or signing keystore.</p>`,
      `    <div class="gt-grid-2">${fwGuidesHtml}</div>`,
      `  </section>`,
      `  <div class="gt-grid-2">`,
      `    <section class="gt-card"><h2>What you provide</h2><ul class="gt-feature-list"><li>A signed Android App Bundle (.aab) uploaded to your own Google Play Console Closed testing track.</li><li>Adding <code>${escapeHtml(CANONICAL_GOOGLE_GROUP)}</code> to your closed track tester list and publishing changes in Play Console.</li><li>Your valid Play Console opt-in URL matching the registered Android package ID.</li><li>Reviewing tester feedback, fixing reported crashes or usability issues, and submitting your own Production Access form in Play Console.</li></ul></section>`,
      `    <section class="gt-card"><h2>What GOOtester never does</h2><ul class="gt-feature-list"><li>We NEVER ask for your Google Play Console login, password, 2FA codes, or app signing keystore.</li><li>We do NOT guarantee Google Play Production Access approval — Google independently evaluates every app.</li><li>We do NOT use emulators, device scripts, or automated QA runs to impersonate human testers.</li><li>We do NOT auto-submit Play Console forms or fabricate fake 5-star reviews or synthetic check-in counters.</li></ul></section>`,
      `  </div>`,
      `</div></section>`
    ].join("\n");
  } else if (normalized === "/faq") {
    mainBody = [
      `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg">`,
      `  <div class="gt-section-header">`,
      `    <h1 id="faq-page-heading" class="gt-page-title">Frequently asked questions</h1>`,
      `    <p class="gt-muted">Plain-language answers aligned with our Terms of Service and Retest &amp; Refund Policy covering Google Play's 12-tester, 14-day closed testing rule, Play Console 404 errors, Production Access rejection recovery, and zero-credential security.</p>`,
      `  </div>`,
      `  <div class="gt-faq-list">${faqListHtml}</div>`,
      `  <section class="gt-card"><h2>Still have a question?</h2><p class="gt-muted">Check our <a href="${pub}/how-it-works">How It Works guide</a>, review the <a href="${pub}/legal/refund">Retest &amp; Refund Policy</a>, or visit <a href="${pub}/support">Support</a>.</p></section>`,
      `</div></section>`
    ].join("\n");
  } else if (normalized === "/support") {
    const topicsHtml = SUPPORT_SSR_TOPICS.map(
      (t) =>
        `<article class="gt-card"><h3>${escapeHtml(t.title)}</h3><p class="gt-small gt-muted">${escapeHtml(t.detail)}</p></article>`
    ).join("\n");
    mainBody = [
      `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg">`,
      `  <div class="gt-section-header">`,
      `    <h1 id="public-support-heading" class="gt-page-title">Support</h1>`,
      `    <p class="gt-muted">Get help with Google Play closed testing setup, billing reconciliation, or active campaigns. For security, guest pages never display customer ticket history.</p>`,
      `  </div>`,
      `  <aside class="gt-card"><strong>Account safety reminder:</strong> GOOtester support will NEVER ask for your Google Play Console password, 2FA codes, signing keystore, or raw API keys.</aside>`,
      `  <div class="gt-grid-2">`,
      `    <section class="gt-card"><h2>Signed-in campaign support</h2><p class="gt-small gt-muted">Authenticated developers can open campaign-linked tickets, track replies, and review order status inside the customer console.</p><p><a href="${dash}/login?next=%2Fapp%2Fsupport" class="gt-cta-link gt-cta-primary">Sign in to open a campaign ticket</a></p></section>`,
      `    <section class="gt-card"><h2>Direct pre-sales &amp; guest contact</h2><p class="gt-small gt-muted">Include your Android package ID (if applicable) and never include secrets or passwords. Direct operations email: <a href="mailto:support@gootester.com">support@gootester.com</a>.</p></section>`,
      `  </div>`,
      `  <section class="gt-stack-md"><h2 class="gt-section-title">Common support topics</h2><div class="gt-grid-2">${topicsHtml}</div></section>`,
      `  <div class="gt-row"><a href="${pub}/how-it-works" class="gt-cta-link gt-cta-secondary">Read How It Works</a> <a href="${pub}/faq" class="gt-cta-link gt-cta-secondary">Browse FAQ</a> <a href="${pub}/legal/refund" class="gt-cta-link gt-cta-secondary">Retest &amp; Refund Policy</a></div>`,
      `</div></section>`
    ].join("\n");
  } else if (LEGAL_SSR_DOCS[normalized]) {
    const doc = LEGAL_SSR_DOCS[normalized];
    const sectionsHtml = doc.sections
      .map(
        (sec) =>
          `<section id="${escapeHtml(sec.id)}" class="gt-card gt-stack-sm"><h2>${escapeHtml(sec.heading)}</h2>${sec.paragraphs
            .map((p) => `<p>${escapeHtml(p)}</p>`)
            .join("\n")}</section>`
      )
      .join("\n");
    mainBody = [
      `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg">`,
      `  <div class="gt-section-header">`,
      `    <h1 id="legal-doc-heading" class="gt-page-title">${escapeHtml(doc.title)}</h1>`,
      `    <p class="gt-muted">${escapeHtml(doc.summary)}</p>`,
      `  </div>`,
      sectionsHtml,
      `  <nav aria-label="Legal documents" class="gt-row"><a href="${pub}/legal/terms">Terms of Service</a> · <a href="${pub}/legal/privacy">Privacy Policy</a> · <a href="${pub}/legal/refund">Retest &amp; Refund Policy</a> · <a href="${pub}/support">Support</a></nav>`,
      `</div></section>`
    ].join("\n");
  } else if (normalized === "/blog") {
    const totalPages = Math.max(1, Math.ceil(orderedBlogs.length / BLOG_PAGE_SIZE));
    const safePage = Math.min(totalPages, Math.max(1, Number.isInteger(page) ? page : 1));
    const pageItems = orderedBlogs.slice((safePage - 1) * BLOG_PAGE_SIZE, safePage * BLOG_PAGE_SIZE);

    const blogIndexCardsHtml = pageItems
      .map(
        (art, idx) =>
          `<article class="gt-plan-card"><img src="${escapeHtml(resolveArticlePngHeroSrc(art))}" alt="${escapeHtml(art.title)}" width="840" height="468"${idx > 1 ? ' loading="lazy"' : ""} class="gt-blog-card-img" /><p class="gt-small gt-muted">Guide #${String(art.guideNumber).padStart(2, "0")} · ${escapeHtml(art.categoryLabel)} · ${art.readingTimeMinutes} min read</p><h3 class="gt-card-title"><a href="${pub}/blog/${escapeHtml(art.slug)}">${escapeHtml(art.title)}</a></h3><p class="gt-small gt-muted">${formatSafeInlineMarkdown(art.subtitle)}</p><a href="${pub}/blog/${escapeHtml(art.slug)}" class="gt-cta-link gt-cta-secondary">Read guide</a></article>`
      )
      .join("\n");

    const topicLinksHtml = BLOG_CATEGORIES.map(
      (cat) =>
        `<li><a href="${pub}/blog/topic/${escapeHtml(cat.id)}">${escapeHtml(cat.label)}</a> — ${escapeHtml(cat.shortLabel)}</li>`
    ).join("\n");

    const paginationLinks = [];
    if (safePage > 1) {
      paginationLinks.push(
        `<a href="${pub}/blog${safePage === 2 ? "" : `?page=${safePage - 1}`}" class="gt-cta-link gt-cta-secondary">Previous page</a>`
      );
    }
    for (let p = 1; p <= totalPages; p++) {
      const href = p === 1 ? `${pub}/blog` : `${pub}/blog?page=${p}`;
      paginationLinks.push(
        p === safePage
          ? `<span aria-current="page"><strong>Page ${p}</strong></span>`
          : `<a href="${href}">${p}</a>`
      );
    }
    if (safePage < totalPages) {
      paginationLinks.push(
        `<a href="${pub}/blog?page=${safePage + 1}" class="gt-cta-link gt-cta-secondary">Next page</a>`
      );
    }

    mainBody = [
      `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg">`,
      `  <p class="gt-hero-eyebrow">${orderedBlogs.length} Engineering Guides · Page ${safePage} of ${totalPages}</p>`,
      `  <h1 id="blog-hero-heading" class="gt-hero-h1">Google Play Closed Testing &amp; Android Release Engineering Hub</h1>`,
      `  <p class="gt-hero-sub">${escapeHtml(seo.description)}</p>`,
      `  <nav aria-label="Blog topic clusters" class="gt-card"><h2 class="gt-card-title">Browse by Engineering Cluster</h2><ul>${topicLinksHtml}</ul></nav>`,
      `  <h2 class="gt-section-title">${safePage === 1 ? "Cornerstone Google Play Closed Testing Guides" : `Engineering Guides — Page ${safePage} of ${totalPages}`}</h2>`,
      `  <div class="gt-grid-3">${blogIndexCardsHtml}</div>`,
      `  <nav aria-label="Blog pagination" class="gt-row">${paginationLinks.join(" · ")}</nav>`,
      `</div></section>`
    ].join("\n");
  } else if (topicCat) {
    const clusterCards = orderedBlogs
      .filter((a) => a.category === topicCat.id)
      .map(
        (a) =>
          `<article class="gt-plan-card"><h2 class="gt-card-title"><a href="${pub}/blog/${escapeHtml(a.slug)}">${formatSafeInlineMarkdown(a.title)}</a></h2><p class="gt-small gt-muted">${formatSafeInlineMarkdown(a.subtitle)}</p></article>`
      )
      .join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 id="topic-hub-heading" class="gt-page-title gt-blog-h1">${escapeHtml(topicCat.label)}</h1><p class="gt-hero-sub">${escapeHtml(topicCat.description)}</p><div class="gt-grid-3">${clusterCards}</div></div></section>`;
  } else if (blogArticle) {
    mainBody = renderPrerenderedBlogArticleHtml(blogArticle, { pub, dash });
  } else if (normalized === "/frameworks") {
    const fwCards = FRAMEWORK_PLAYBOOKS.map(
      (fw) =>
        `<article class="gt-plan-card"><h2 class="gt-card-title"><a href="${pub}/frameworks/${escapeHtml(fw.slug)}">${escapeHtml(fw.stackName)}</a></h2><p class="gt-small gt-muted">${formatSafeInlineMarkdown(fw.subtitle)}</p></article>`
    ).join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 id="frameworks-hub-heading" class="gt-hero-h1">Google Play Closed Testing by Framework &amp; Stack</h1><p class="gt-hero-sub">${escapeHtml(seo.description)}</p><div class="gt-grid-3">${fwCards}</div></div></section>`;
  } else if (frameworkItem) {
    const gotchasHtml =
      Array.isArray(frameworkItem.gotchas) && frameworkItem.gotchas.length > 0
        ? `<section class="gt-card"><h2>Critical Play Console Gotchas</h2><ol>${frameworkItem.gotchas
            .map((g) => `<li><strong>${formatSafeInlineMarkdown(g.title)}:</strong> ${formatSafeInlineMarkdown(g.detail)}</li>`)
            .join("\n")}</ol></section>`
        : "";
    const secs = (frameworkItem.sections || [])
      .map(
        (sec) =>
          `<section class="gt-card"><h2>${formatSafeInlineMarkdown(sec.heading)}</h2>${(sec.paragraphs || [])
            .map((p) => `<p>${formatSafeInlineMarkdown(p)}</p>`)
            .join("\n")}</section>`
      )
      .join("\n");
    const faqsHtml = renderVisibleFaqsSectionHtml(frameworkItem.faqs);
    const siblingFwHtml = `<nav aria-label="Related Android framework playbooks" class="gt-card"><h2>Related Android Framework Playbooks</h2><ul>${getCircularSiblings(FRAMEWORK_PLAYBOOKS, frameworkItem, 4)
      .map((s) => `<li><a href="${pub}/frameworks/${escapeHtml(s.slug)}">${escapeHtml(s.stackName)} — ${escapeHtml(s.title)}</a></li>`)
      .join("\n")}<li><a href="${pub}/frameworks">All ${FRAMEWORK_PLAYBOOKS.length} Android Framework Playbooks</a></li><li><a href="${pub}/tools/android-15-16kb-bundle-auditor">Free Android 15/16 16 KB Bundle Auditor</a></li></ul></nav>`;
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 id="fw-detail-heading" class="gt-page-title gt-blog-h1">${escapeHtml(frameworkItem.title)}</h1><p class="gt-hero-sub">${formatSafeInlineMarkdown(frameworkItem.subtitle)}</p><pre class="gt-code-pre"><code>${escapeHtml(frameworkItem.buildCommand)}</code></pre><pre class="gt-code-pre"><code>${escapeHtml(frameworkItem.configSnippet?.code || "")}</code></pre>${gotchasHtml}${secs}${faqsHtml}${siblingFwHtml}</div></section>`;
  } else if (normalized === "/errors") {
    const errCards = PLAY_CONSOLE_ERRORS.map(
      (e) =>
        `<article class="gt-plan-card"><h2 class="gt-card-title"><a href="${pub}/errors/${escapeHtml(e.slug)}">${escapeHtml(e.title)}</a></h2><pre class="gt-code-pre"><code>${escapeHtml(e.errorBannerText)}</code></pre><p class="gt-small gt-muted">${formatSafeInlineMarkdown(e.subtitle)}</p></article>`
    ).join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 id="errors-hub-heading" class="gt-hero-h1">Google Play Console Error &amp; Rejection Encyclopedia</h1><p class="gt-hero-sub">${escapeHtml(seo.description)}</p><div class="gt-grid-2">${errCards}</div></div></section>`;
  } else if (errorItem) {
    const steps = (errorItem.fixSteps || [])
      .map((s) => `<li><strong>${formatSafeInlineMarkdown(s.title)}:</strong> ${formatSafeInlineMarkdown(s.detail)}</li>`)
      .join("\n");
    const diagSnippet = errorItem.diagnosticSnippet?.code
      ? `<pre class="gt-code-pre"><code>${escapeHtml(errorItem.diagnosticSnippet.code)}</code></pre>`
      : "";
    const secs = (errorItem.sections || [])
      .map(
        (sec) =>
          `<section class="gt-card"><h2>${formatSafeInlineMarkdown(sec.heading)}</h2>${(sec.paragraphs || [])
            .map((p) => `<p>${formatSafeInlineMarkdown(p)}</p>`)
            .join("\n")}</section>`
      )
      .join("\n");
    const faqsHtml = renderVisibleFaqsSectionHtml(errorItem.faqs);
    const siblingErrHtml = `<nav aria-label="Related Play Console error diagnostics" class="gt-card"><h2>Related Play Console Error Diagnostics</h2><ul>${getCircularSiblings(PLAY_CONSOLE_ERRORS, errorItem, 4)
      .map((s) => `<li><a href="${pub}/errors/${escapeHtml(s.slug)}">${escapeHtml(s.title)}</a></li>`)
      .join("\n")}<li><a href="${pub}/errors">All ${PLAY_CONSOLE_ERRORS.length} Play Console Error Fixes</a></li><li><a href="${pub}/tools/play-testing-link-validator">Free Opt-In Link &amp; 404 Validator</a></li></ul></nav>`;
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 id="err-detail-heading" class="gt-page-title gt-blog-h1">${escapeHtml(errorItem.title)}</h1><p class="gt-hero-sub">${formatSafeInlineMarkdown(errorItem.subtitle)}</p><pre class="gt-code-pre"><code>${escapeHtml(errorItem.errorBannerText)}</code></pre><section class="gt-card"><h2>Step-by-Step Resolution</h2><ol>${steps}</ol>${diagSnippet}</section>${secs}${faqsHtml}${siblingErrHtml}</div></section>`;
  } else if (normalized === "/declarations") {
    const declCards = APP_CONTENT_DECLARATIONS.map(
      (d) =>
        `<article class="gt-plan-card"><h2 class="gt-card-title"><a href="${pub}${escapeHtml(d.canonicalPath)}">${escapeHtml(d.title)}</a></h2><p class="gt-small gt-mono">${escapeHtml(d.consoleLocation)}</p><p class="gt-small gt-muted">${formatSafeInlineMarkdown(d.subtitle)}</p></article>`
    ).join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 id="declarations-hub-heading" class="gt-hero-h1">Google Play Console App Content Declarations Playbooks</h1><p class="gt-hero-sub">${escapeHtml(seo.description)}</p><div class="gt-grid-2">${declCards}</div></div></section>`;
  } else if (declarationItem) {
    const steps = (declarationItem.stepByStepAnswers || [])
      .map((s) => `<li><strong>${formatSafeInlineMarkdown(s.title)}:</strong> ${formatSafeInlineMarkdown(s.detail)}</li>`)
      .join("\n");
    const trapsHtml =
      Array.isArray(declarationItem.commonRejectionTraps) && declarationItem.commonRejectionTraps.length > 0
        ? `<section class="gt-card"><h2>Common Rejection Traps</h2><ul>${declarationItem.commonRejectionTraps
            .map((t) => `<li><strong>${formatSafeInlineMarkdown(t.title)}:</strong> ${formatSafeInlineMarkdown(t.detail)}</li>`)
            .join("\n")}</ul></section>`
        : "";
    const secs = (declarationItem.sections || [])
      .map(
        (sec) =>
          `<section class="gt-card"><h2>${formatSafeInlineMarkdown(sec.heading)}</h2>${(sec.paragraphs || [])
            .map((p) => `<p>${formatSafeInlineMarkdown(p)}</p>`)
            .join("\n")}</section>`
      )
      .join("\n");
    const faqsHtml = renderVisibleFaqsSectionHtml(declarationItem.faqs);
    const siblingDeclHtml = `<nav aria-label="Related Play Console declarations" class="gt-card"><h2>Related Play Console App Content Declarations</h2><ul>${getCircularSiblings(APP_CONTENT_DECLARATIONS, declarationItem, 4)
      .map((s) => `<li><a href="${pub}${escapeHtml(s.canonicalPath)}">${escapeHtml(s.title)}</a></li>`)
      .join("\n")}<li><a href="${pub}/declarations">All ${APP_CONTENT_DECLARATIONS.length} App Content Declarations</a></li></ul></nav>`;
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 id="decl-detail-heading" class="gt-page-title gt-blog-h1">${escapeHtml(declarationItem.title)}</h1><aside class="gt-card"><strong>Direct Answer Summary:</strong> ${formatSafeInlineMarkdown(declarationItem.directAnswer)}</aside><p class="gt-mono">${escapeHtml(declarationItem.consoleLocation)}</p><section class="gt-card"><h2>Step-by-Step Walkthrough</h2><ol>${steps}</ol></section>${trapsHtml}${secs}${faqsHtml}${siblingDeclHtml}</div></section>`;
  } else if (normalized === "/methodology") {
    const pillarsHtml = METHODOLOGY_PILLARS.map(
      (mp) =>
        `<section id="${escapeHtml(mp.id)}" class="gt-card"><h2>${formatSafeInlineMarkdown(mp.heading)}</h2><p>${formatSafeInlineMarkdown(mp.summary)}</p>${(
          mp.paragraphs || []
        )
          .map((p) => `<p>${formatSafeInlineMarkdown(p)}</p>`)
          .join("\n")}</section>`
    ).join("\n");
    const editorialTeamHtml = [
      `<section id="editorial-team" class="gt-card gt-stack-sm">`,
      `  <h2>${escapeHtml(EDITORIAL_TEAM_NAME)}</h2>`,
      `  <p>Every Play Console policy playbook, diagnostic checklist, and interactive tool on GOOtester is authored and audited by our Android release engineering and physical-device QA operations team.</p>`,
      `  <ul class="gt-feature-list">`,
      `    <li><strong>First-party Play Console &amp; hardware verification:</strong> Play Console setup paths, <code>bundletool</code> / 16 KB ELF alignment commands, and physical ARM64 Android ADB telemetry workflows are validated against real release builds and live console behavior.</li>`,
      `    <li><strong>Strict truthfulness &amp; zero fabricated claims:</strong> We never publish fake testimonials, synthetic star ratings, or guaranteed Google Play approval claims. All statistical tables document their closed-form binomial methodology explicitly.</li>`,
      `    <li><strong>Operational contact &amp; corrections:</strong> Report policy updates or technical corrections directly to <a href="mailto:support@gootester.com">support@gootester.com</a> or inspect our open-source CI action at <a href="${GITHUB_ACTION_REPO_URL}">${GITHUB_ACTION_REPO_URL}</a>.</li>`,
      `  </ul>`,
      `</section>`
    ].join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 id="methodology-heading" class="gt-hero-h1">Truthful Evidence &amp; Zero-Conflation Methodology</h1><p class="gt-hero-sub">${escapeHtml(seo.description)}</p>${pillarsHtml}${editorialTeamHtml}</div></section>`;
  } else if (normalized === "/tools") {
    const toolsHtml = FREE_TOOLS_CATALOG.map(
      (t) =>
        `<article class="gt-plan-card"><h2 class="gt-card-title"><a href="${pub}/tools/${escapeHtml(t.slug)}">${escapeHtml(t.title)}</a></h2><p class="gt-small gt-muted">${formatSafeInlineMarkdown(t.subtitle)}</p><a href="${pub}/tools/${escapeHtml(t.slug)}" class="gt-cta-link gt-cta-primary">Open free tool</a></article>`
    ).join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 id="tools-hub-heading" class="gt-hero-h1">Free Google Play Closed Testing Developer Tools</h1><p class="gt-hero-sub">${escapeHtml(seo.description)}</p><div class="gt-grid-3">${toolsHtml}</div></div></section>`;
  } else if (toolItem) {
    const stepsList = (toolItem.howToSteps || [])
      .map((s) => `<li><strong>${formatSafeInlineMarkdown(s.title)}:</strong> ${formatSafeInlineMarkdown(s.detail)}</li>`)
      .join("\n");
    const docsList = (toolItem.guideSections || [])
      .map(
        (sec) =>
          `<section class="gt-card"><h2>${formatSafeInlineMarkdown(sec.heading)}</h2>${(sec.paragraphs || [])
            .map((p) => `<p>${formatSafeInlineMarkdown(p)}</p>`)
            .join("\n")}</section>`
      )
      .join("\n");
    const faqsHtml = renderVisibleFaqsSectionHtml(toolItem.faqs);
    const siblingToolsHtml = `<nav aria-label="More free Google Play developer tools" class="gt-card"><h2>More Free Google Play Closed Testing Tools</h2><ul>${getCircularSiblings(FREE_TOOLS_CATALOG, toolItem, 4)
      .map((s) => `<li><a href="${pub}/tools/${escapeHtml(s.slug)}">${escapeHtml(s.title)}</a></li>`)
      .join("\n")}<li><a href="${pub}/tools">All ${FREE_TOOLS_CATALOG.length} Free Developer Tools</a></li><li><a href="${pub}/pricing">One-Time Per-App Closed Testing Pricing ($6–$20)</a></li></ul></nav>`;
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 id="tool-detail-heading" class="gt-page-title gt-blog-h1">${escapeHtml(toolItem.title)}</h1><p class="gt-hero-sub">${formatSafeInlineMarkdown(toolItem.subtitle)}</p><section class="gt-card"><h2>How to Use</h2><ol>${stepsList}</ol></section>${docsList}${faqsHtml}${siblingToolsHtml}</div></section>`;
  } else if (normalized === "/compare") {
    const compCards = COMPARE_GUIDES_CATALOG.map(
      (c) =>
        `<article class="gt-plan-card"><h2 class="gt-card-title"><a href="${pub}/compare/${escapeHtml(c.slug)}">${escapeHtml(c.title)}</a></h2><p class="gt-small gt-muted">${formatSafeInlineMarkdown(c.subtitle)}</p><a href="${pub}/compare/${escapeHtml(c.slug)}" class="gt-cta-link gt-cta-secondary">View comparison matrix</a></article>`
    ).join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 id="compare-hub-heading" class="gt-hero-h1">Google Play Closed Testing Models Compared</h1><p class="gt-hero-sub">${escapeHtml(seo.description)}</p><div class="gt-grid-2">${compCards}</div></div></section>`;
  } else if (compareItem) {
    const matrixTable = `<div class="gt-table-region"><table class="gt-table"><thead><tr>${(
      compareItem.matrix?.headers || []
    )
      .map((h) => `<th>${formatSafeInlineMarkdown(h)}</th>`)
      .join("")}</tr></thead><tbody>${(compareItem.matrix?.rows || [])
      .map((r) => `<tr>${r.map((c) => `<td>${formatSafeInlineMarkdown(c)}</td>`).join("")}</tr>`)
      .join("\n")}</tbody></table></div>`;
    const secs = (compareItem.sections || [])
      .map(
        (sec) =>
          `<section class="gt-card"><h2>${formatSafeInlineMarkdown(sec.heading)}</h2>${(sec.paragraphs || [])
            .map((p) => `<p>${formatSafeInlineMarkdown(p)}</p>`)
            .join("\n")}</section>`
      )
      .join("\n");
    const faqsHtml = renderVisibleFaqsSectionHtml(compareItem.faqs);
    const siblingCompareItems = getCircularSiblings(COMPARE_GUIDES_CATALOG, compareItem, 5);
    const flagshipCompareLink =
      compareItem.slug !== "best-google-play-closed-testing-services-2026"
        ? `<li><a href="${pub}/compare/best-google-play-closed-testing-services-2026">2026 Master Comparison: Managed Per-App ($6–$20) vs. Subscriptions &amp; DIY</a></li>`
        : "";
    const siblingCompareHtml = `<nav aria-label="Related closed testing comparisons" class="gt-card"><h2>Related Closed Testing Comparisons</h2><ul>${flagshipCompareLink}${siblingCompareItems
      .map((s) => `<li><a href="${pub}/compare/${escapeHtml(s.slug)}">${escapeHtml(s.title)}</a></li>`)
      .join("\n")}<li><a href="${pub}/google-play-closed-testing-cost">Complete Google Play Closed Testing Cost Guide ($6–$20)</a></li><li><a href="${pub}/compare">All ${COMPARE_GUIDES_CATALOG.length} Comparison Matrices</a></li></ul></nav>`;
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 id="compare-detail-heading" class="gt-page-title gt-blog-h1">${escapeHtml(compareItem.title)}</h1><p class="gt-hero-sub">${formatSafeInlineMarkdown(compareItem.subtitle)}</p><aside class="gt-blog-takeaways-box"><p>${formatSafeInlineMarkdown(compareItem.verdictSummary)}</p></aside>${matrixTable}${secs}${faqsHtml}${siblingCompareHtml}</div></section>`;
  } else if (normalized === "/integrations") {
    mainBody = [
      `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg">`,
      `  <p class="gt-hero-eyebrow">Open-Source Node 20 GitHub Action · Scoped CI Bridge (/api/v1/ci/release)</p>`,
      `  <h1 id="integrations-hub-heading" class="gt-hero-h1">Android Closed Testing CI/CD &amp; GitHub Action</h1>`,
      `  <p class="gt-hero-sub">Automate multi-release <code>versionCode</code> lineage, deterministic <code>.aab</code> SHA-256 provenance, and 14-day closed testing status summaries directly from GitHub Actions, Fastlane, or EAS Build — without ever sharing Google Play Console credentials.</p>`,
      `  <img src="/assets/landing/hub-cicd-integrations-3d.png" alt="GOOtester CI/CD GitHub Action pipeline for Android App Bundles" width="840" height="468" />`,
      `  <div class="gt-grid-3">`,
      `    <article class="gt-card"><h2>1. Multi-Release Evidence Lineage</h2><p class="gt-small gt-muted">Shipping 2–3 incremental <code>.aab</code> builds during your 14-day closed test proves active bug resolution when answering Google Play's 3 Production Access questions — without resetting existing tester opt-ins.</p></article>`,
      `    <article class="gt-card"><h2>2. Deterministic SHA-256 Provenance</h2><p class="gt-small gt-muted">Computes the exact 64-character hex <code>SHA-256</code> digest of your signed <code>app-release.aab</code> locally on your GitHub runner and binds it to your campaign release record.</p></article>`,
      `    <article class="gt-card"><h2>3. Scoped Zero-Secret Tokens</h2><p class="gt-small gt-muted">Uses revocable <code>ci:release</code> and <code>ci:read</code> tokens issued in <code>dashboard.gootester.com</code>. Your Google Play service account JSON and upload keystore stay strictly inside your own repo secrets.</p></article>`,
      `  </div>`,
      `  <section class="gt-card gt-stack-sm">`,
      `    <h2>Official GitHub Actions Workflow (.github/workflows/closed-testing-sync.yml)</h2>`,
      `    <p>Open-source repository: <a href="${GITHUB_ACTION_REPO_URL}">${GITHUB_ACTION_REPO_URL}</a> (<code>uses: nghi25211dd1488/gootester-ci-release-action@v1</code>).</p>`,
      `    <pre class="gt-code-pre"><code>${escapeHtml(GHA_SSR_YAML)}</code></pre>`,
      `  </section>`,
      `  <section class="gt-card gt-stack-sm">`,
      `    <h2>Scoped REST API Endpoints</h2>`,
      `    <ul class="gt-feature-list">`,
      `      <li><code>POST ${pub}/api/v1/ci/release</code> (<code>ci:release</code> scope): Syncs <code>app_package</code>, <code>version_code</code>, <code>version_name</code>, <code>aab_sha256</code>, and <code>release_notes</code>.</li>`,
      `      <li><code>GET ${pub}/api/v1/ci/status</code> (<code>ci:read</code> scope): Queries observed human tester opt-ins, GOOtester service clock days, and separate physical ARM64 ADB QA status.</li>`,
      `      <li>OpenAPI 3.1 Specification: <a href="${pub}/openapi.json">${pub}/openapi.json</a> · Embeddable Status Badge: <a href="${pub}/badge/closed-testing.svg">${pub}/badge/closed-testing.svg</a>.</li>`,
      `    </ul>`,
      `  </section>`,
      `</div></section>`
    ].join("\n");
  } else if (normalized === "/sample-reports") {
    const bps = SAMPLE_REPORTS_BLUEPRINTS.map(
      (bp) =>
        `<section id="${escapeHtml(bp.id)}" class="gt-card"><h2>${formatSafeInlineMarkdown(bp.title)} (${escapeHtml(bp.badge)})</h2><p>${formatSafeInlineMarkdown(bp.summary)}</p><pre class="gt-code-pre"><code>${escapeHtml(bp.sampleJsonOrText)}</code></pre></section>`
    ).join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 id="sample-reports-heading" class="gt-hero-h1">Sample Closed Testing &amp; Evidence Report Blueprints</h1><p class="gt-hero-sub">${escapeHtml(seo.description)}</p>${bps}</div></section>`;
  } else if (normalized === "/glossary") {
    const terms = GLOSSARY_TERMS.map(
      (g) =>
        `<article id="${escapeHtml(g.slug)}" class="gt-card"><h2 class="gt-card-title">${escapeHtml(g.term)}</h2><p><strong>${formatSafeInlineMarkdown(g.shortDefinition)}</strong></p><p class="gt-small gt-muted">${formatSafeInlineMarkdown(g.technicalDetail)}</p></article>`
    ).join("\n");
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 id="glossary-heading" class="gt-hero-h1">Google Play Closed Testing &amp; Android QA Glossary</h1><p class="gt-hero-sub">${escapeHtml(seo.description)}</p><div class="gt-grid-2">${terms}</div></div></section>`;
  } else if (bofuItem) {
    const secs = (bofuItem.sections || [])
      .map(
        (sec) =>
          `<section class="gt-card"><h2>${formatSafeInlineMarkdown(sec.heading)}</h2>${(sec.paragraphs || [])
            .map((p) => `<p>${formatSafeInlineMarkdown(p)}</p>`)
            .join("\n")}</section>`
      )
      .join("\n");
    const faqsHtml = renderVisibleFaqsSectionHtml(bofuItem.faqs);
    const relatedSolutionsHtml = `<nav aria-label="Related Android Closed Testing Solutions" class="gt-card"><h2>All Google Play Closed Testing Solutions (${BOFU_SOLUTIONS_CATALOG.length})</h2><ul>${BOFU_SOLUTIONS_CATALOG.map((s) => `<li><a href="${pub}${escapeHtml(s.canonicalPath)}">${escapeHtml(s.title)}</a></li>`).join("\n")}</ul></nav>`;
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><p class="gt-hero-eyebrow">${escapeHtml(bofuItem.eyebrow)}</p><h1 id="bofu-hero-heading" class="gt-hero-h1">${escapeHtml(bofuItem.title)}</h1><p class="gt-hero-sub">${formatSafeInlineMarkdown(bofuItem.subtitle)}</p>${pricingCardsHtml}${secs}${faqsHtml}${relatedSolutionsHtml}</div></section>`;
  } else if (normalized === "/benchmarks/google-play-closed-testing-2026") {
    const renderBenchTbl = (tbl) =>
      `<section class="gt-card"><h2>${escapeHtml(tbl.caption)}</h2><div class="gt-table-region"><table class="gt-table"><thead><tr>${(tbl.headers || [])
        .map((h) => `<th>${formatSafeInlineMarkdown(h)}</th>`)
        .join("")}</tr></thead><tbody>${(tbl.rows || [])
        .map((r) => `<tr>${r.map((c) => `<td>${formatSafeInlineMarkdown(c)}</td>`).join("")}</tr>`)
        .join("")}</tbody></table></div></section>`;
    const secsHtml = (BENCHMARK_2026_DATASET.sections || [])
      .map(
        (s) =>
          `<section class="gt-card"><h2>${formatSafeInlineMarkdown(s.heading)}</h2>${(s.paragraphs || [])
            .map((p) => `<p>${formatSafeInlineMarkdown(p)}</p>`)
            .join("")}</section>`
      )
      .join("\n");
    const faqsHtml = renderVisibleFaqsSectionHtml(BENCHMARK_2026_DATASET.faqs);
    mainBody = `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg"><h1 id="benchmarks-heading" class="gt-hero-h1">${escapeHtml(BENCHMARK_2026_DATASET.title)}</h1><p class="gt-hero-sub">${formatSafeInlineMarkdown(BENCHMARK_2026_DATASET.subtitle)}</p><aside class="gt-card"><strong>Direct Answer Summary:</strong> ${formatSafeInlineMarkdown(BENCHMARK_2026_DATASET.directAnswer)}</aside><p class="gt-muted">${formatSafeInlineMarkdown(BENCHMARK_2026_DATASET.methodologyNote)}</p>${renderBenchTbl(BENCHMARK_2026_DATASET.binomialDropoutTable)}${renderBenchTbl(BENCHMARK_2026_DATASET.policyTimelineTable)}${renderBenchTbl(BENCHMARK_2026_DATASET.androidVitalsThresholdsTable)}${secsHtml}${faqsHtml}</div></section>`;
  } else if (i18nGuideItem) {
    const secsHtml = (i18nGuideItem.sections || [])
      .map(
        (s) =>
          `<section class="gt-card"><h2>${formatSafeInlineMarkdown(s.heading)}</h2>${(s.paragraphs || [])
            .map((p) => `<p>${formatSafeInlineMarkdown(p)}</p>`)
            .join("")}<ul>${(s.bullets || []).map((b) => `<li>${formatSafeInlineMarkdown(b)}</li>`).join("")}</ul></section>`
      )
      .join("\n");
    const faqsHtml = renderVisibleFaqsSectionHtml(i18nGuideItem.faqs, "FAQ");
    const siblingLangGuidesHtml = getI18nGuidesByLang(i18nGuideItem.langCode)
      .filter((g) => g.canonicalPath !== i18nGuideItem.canonicalPath)
      .map((g) => `<li><a href="${pub}${escapeHtml(g.canonicalPath)}">${escapeHtml(g.title)}</a></li>`)
      .join("\n");
    const i18nSiblingsNav = siblingLangGuidesHtml
      ? `<nav aria-label="Related localized guides" class="gt-card"><ul>${siblingLangGuidesHtml}</ul></nav>`
      : "";
    mainBody = `<article class="gt-public-hero" lang="${escapeHtml(i18nGuideItem.langCode)}"><div class="gt-container-public gt-stack-lg"><h1 id="i18n-guide-heading" class="gt-page-title gt-blog-h1">${escapeHtml(i18nGuideItem.title)}</h1><p class="gt-hero-sub">${formatSafeInlineMarkdown(i18nGuideItem.subtitle)}</p><aside class="gt-card"><p>${formatSafeInlineMarkdown(i18nGuideItem.directAnswer)}</p></aside>${secsHtml}${faqsHtml}${i18nSiblingsNav}<p><a href="${pub}/${escapeHtml(i18nGuideItem.langCode)}">${escapeHtml(i18nGuideItem.backToHubLabel)}</a> · <a href="${pub}${escapeHtml(i18nGuideItem.englishCanonicalEquivalent)}">English Guide</a></p></div></article>`;
  } else if (i18nItem) {
    const plansHtml = (i18nItem.plans || [])
      .map(
        (pl) =>
          `<article class="gt-plan-card"><h3 class="gt-card-title">${escapeHtml(pl.name)} — ${escapeHtml(pl.priceUsd)}</h3><p>${formatSafeInlineMarkdown(pl.summary)}</p><a href="${dash}/register?plan=${escapeHtml(pl.tier)}" class="gt-cta-link gt-cta-primary">${escapeHtml(pl.ctaLabel)}</a></article>`
      )
      .join("\n");
    const guidesListHtml = getI18nGuidesByLang(i18nItem.langCode)
      .map(
        (g) =>
          `<li><a href="${pub}${escapeHtml(g.canonicalPath)}">${escapeHtml(g.title)}</a> — ${formatSafeInlineMarkdown(g.subtitle)}</li>`
      )
      .join("\n");
    const faqsHtml = renderVisibleFaqsSectionHtml(i18nItem.faqs, i18nItem.faqsHeading || "FAQ");
    const otherLangHubsHtml = SUPPORTED_HREFLANG_HUBS.filter(
      (h) => h.hreflang !== "x-default" && h.path !== `/${i18nItem.langCode}`
    )
      .map((h) => `<a href="${pub}${h.path}">${escapeHtml(h.hreflang.toUpperCase())}</a>`)
      .join(" · ");
    mainBody = `<section class="gt-public-hero" lang="${escapeHtml(i18nItem.langCode)}"><div class="gt-container-public gt-stack-lg"><p class="gt-hero-eyebrow">${escapeHtml(i18nItem.eyebrow)}</p><h1 id="i18n-hero-heading" class="gt-hero-h1">${escapeHtml(i18nItem.heroTitle)}</h1><p class="gt-hero-sub">${formatSafeInlineMarkdown(i18nItem.heroSubtitle)}</p><ul>${guidesListHtml}</ul><div class="gt-grid-3">${plansHtml}</div>${faqsHtml}<nav aria-label="Languages" class="gt-card"><p class="gt-small">${otherLangHubsHtml}</p></nav></div></section>`;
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

export function injectSeoHead(
  html,
  { normPath = "/", env = {}, hostInfo = {}, noIndex = false, page = 1 } = {}
) {
  if (typeof html !== "string" || !html.includes("</head>")) {
    return html;
  }

  const staging = isStagingContext({ hostInfo, env });
  const { publicOrigin, dashboardOrigin } = resolveCanonicalOrigins(env);
  const seo = getSeoMetaForPath(normPath, { hostInfo, noIndex, env, page });
  const hardNoIndex = Boolean(
    noIndex || staging || hostInfo.isDashboardHost || hostInfo.isAdminHost || seo.hardNoIndex
  );
  const robotsContent = hardNoIndex
    ? INDEX_ROBOTS_NOINDEX_NOFOLLOW
    : seo.robotsContent || INDEX_ROBOTS_NOINDEX_FOLLOW;
  const isWaveIndexable = !hardNoIndex && robotsContent.startsWith("index,");

  // Staging NEVER emits self-canonical or google-site-verification!
  const canonicalUrl =
    !hardNoIndex && seo.canonicalPath
      ? `${publicOrigin}${seo.canonicalPath === "/" ? "/" : seo.canonicalPath}`
      : null;
  const ogImageUrl = `${publicOrigin}${seo.ogImagePath || "/assets/og/og-default.png"}`;
  const gscToken =
    !staging && !hostInfo.isDashboardHost && !hostInfo.isAdminHost
      ? String(env?.GSC_VERIFICATION_TOKEN || DEFAULT_GSC_VERIFICATION_TOKEN).trim()
      : "";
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

  // CRITICAL (P0-3): ALWAYS use replacer callbacks `() => ...` so `$'`, `$&`, `$1` never expand!
  let transformed = html
    .replace(/<html\s+lang="[^"]*"/i, () => `<html lang="${escapeHtml(pageLang)}"`)
    .replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${safeTitle}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
      () => `<meta name="description" content="${safeDesc}" />`
    )
    .replace(ogTitleRe, () => `<meta property="og:title" content="${safeTitle}" />`)
    .replace(ogDescRe, () => `<meta property="og:description" content="${safeDesc}" />`)
    .replace(ogTypeRe, () => `<meta property="og:type" content="${safeOgType}" />`)
    .replace(ogImageRe, () => `<meta property="og:image" content="${safeOgImage}" />`);

  const extraTags = [];
  if (!hadOgTitle) extraTags.push(`    <meta property="og:title" content="${safeTitle}" />`);
  if (!hadOgDesc) extraTags.push(`    <meta property="og:description" content="${safeDesc}" />`);
  if (!hadOgType) extraTags.push(`    <meta property="og:type" content="${safeOgType}" />`);
  if (!hadOgImage) extraTags.push(`    <meta property="og:image" content="${safeOgImage}" />`);
  extraTags.push(`    <meta name="robots" content="${escapeHtml(robotsContent)}" />`);

  if (gscToken) {
    extraTags.push(`    <meta name="google-site-verification" content="${escapeHtml(gscToken)}" />`);
  }

  if (canonicalUrl) {
    const safeCanonical = escapeHtml(canonicalUrl);
    extraTags.push(`    <link rel="canonical" href="${safeCanonical}" />`);

    // CRITICAL HREFLANG RULE: Emit hreflang ONLY on Wave-A indexable pages & ONLY for active indexable locales!
    if (isWaveIndexable) {
      const isRootOrI18nLanding =
        normPath === "/" ||
        normPath === "/index.html" ||
        SUPPORTED_HREFLANG_HUBS.some((hl) => hl.hreflang !== "x-default" && hl.path === normPath);
      const pillarHreflangCluster = getPillarTopicHreflangCluster(normPath);
      if (isRootOrI18nLanding) {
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
    }

    extraTags.push(
      `    <link rel="alternate" type="application/rss+xml" title="GOOtester Engineering Blog RSS" href="${escapeHtml(publicOrigin)}/blog/rss.xml" />`
    );
    extraTags.push(
      `    <link rel="alternate" type="text/plain" title="LLMs Context" href="${escapeHtml(publicOrigin)}/llms.txt" />`
    );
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

  if (!hardNoIndex && (normPath === "/" || normPath === "/index.html")) {
    extraTags.push(
      `    <link rel="preload" as="image" href="/assets/brand/mascot-goo-3d.png" type="image/png" fetchpriority="high" />`
    );
  }

  if (!hardNoIndex && seo.isPublicContent) {
    const jsonLd = buildStructuredDataForRoute(normPath, publicOrigin, { page });
    if (jsonLd) {
      const safeJsonLd = JSON.stringify(jsonLd).replace(/</g, "\\u003c");
      extraTags.push(`    <script type="application/ld+json">${safeJsonLd}</script>`);
    }
  }

  const headInjection = `${extraTags.join("\n")}\n  </head>`;
  transformed = transformed.replace("</head>", () => headInjection);

  // Inject SSR body on ALL public content routes (Wave A, B, C, and staging functional preview)
  // while skipping private auth/dashboard/admin/error shells.
  const shouldInjectSsrBody = Boolean(
    seo.isPublicContent && !noIndex && !hostInfo.isDashboardHost && !hostInfo.isAdminHost
  );
  if (shouldInjectSsrBody) {
    if (transformed.includes('<div id="root"></div>')) {
      const prerenderedBody = buildPrerenderedBodyHtml(normPath, { publicOrigin, dashboardOrigin, page });
      if (prerenderedBody) {
        transformed = transformed.replace('<div id="root"></div>', () => `<div id="root">${prerenderedBody}</div>`);
      }
    } else if (normPath !== "/" && normPath !== "/index.html") {
      const prerenderedBody = buildPrerenderedBodyHtml(normPath, { publicOrigin, dashboardOrigin, page });
      if (prerenderedBody) {
        if (/<main\b[^>]*>[\s\S]*?<\/main>/i.test(transformed)) {
          transformed = transformed.replace(
            /<main\b[^>]*>[\s\S]*?<\/main>/i,
            () => `<div id="root">${prerenderedBody}</div>`
          );
        } else if (transformed.includes("</body>")) {
          transformed = transformed.replace("</body>", () => `<div id="root">${prerenderedBody}</div>\n</body>`);
        }
      }
    }
  }

  return transformed;
}

/**
 * Curated llmstxt.org-compliant /llms.txt index (< 10 KB, ~40 high-signal links + ## Optional).
 */
export function buildLlmsTxt({
  publicOrigin = CANONICAL_PUBLIC_ORIGIN,
  dashboardOrigin = CANONICAL_DASHBOARD_ORIGIN
} = {}) {
  const pub = String(publicOrigin || CANONICAL_PUBLIC_ORIGIN).replace(/\/+$/, "");
  const dash = String(dashboardOrigin || CANONICAL_DASHBOARD_ORIGIN).replace(/\/+$/, "");

  const topTools = FREE_TOOLS_CATALOG.slice(0, 8);
  const cornerstoneGuides = FLAGSHIP_BLOG_PATHS.map((p) => getBlogArticleBySlug(p.slice("/blog/".length))).filter(Boolean);

  return [
    "# GOOtester",
    "",
    `> GOOtester (${pub}) is an independent, one-time per-app Google Play Closed Testing ($6 Basic, $12 Standard, $20 Premium) and separate physical-device ARM64 ADB QA platform for indie Android developers. Add managed Google Group \`${CANONICAL_GOOGLE_GROUP}\` to Play Console without sharing credentials; Google Play independently decides Production Access.`,
    "",
    "## Core Docs & Pricing",
    `- [Overview & 12-Tester Workflow](${pub}/index.md): 12–25 consented human testers, 14–24 days, separate ADB QA.`,
    `- [Per-App Pricing ($6 / $12 / $20)](${pub}/pricing.md): One-time USD per app (Basic 12/14d, Standard 15/16d, Premium 25/24d).`,
    `- [How Closed Testing Works](${pub}/how-it-works.md): 6-step Play Console workflow and Expo, Flutter, Capacitor, Gradle bundle guide.`,
    `- [Frequently Asked Questions](${pub}/faq.md): 20-to-12 tester history, 404 opt-in links, rejection recovery, and retest rules.`,
    `- [Provenance & Methodology](${pub}/methodology.md): Human vs. physical ADB QA separation and editorial verification policy.`,
    `- [Sample Deliverable Blueprints](${pub}/sample-reports.md): Reference schemas for opt-in continuity, feedback lineage, and QA reports.`,
    `- [2026 Survival Benchmarks](${pub}/benchmarks/google-play-closed-testing-2026.md): Binomial dropout math and Android Vitals thresholds.`,
    `- [CI/CD & GitHub Action](${pub}/integrations.md): Sync signed \`.aab\` SHA-256 digests via \`POST /api/v1/ci/release\`.`,
    "",
    `## Top Interactive Free Tools (${FREE_TOOLS_CATALOG.length} Total)`,
    ...topTools.map((t) => `- [${t.shortTitle}](${pub}/tools/${t.slug}.md)`),
    "",
    "## Key Technical Guides & Diagnostics",
    ...cornerstoneGuides.map(
      (art) => `- [${formatDetailSeoTitle(art.title, { suffix: "", maxChars: 68 })}](${pub}/blog/${art.slug}.md)`
    ),
    `- [Fix: 0 Opted-In Testers in Play Console](${pub}/errors/testers-opted-in-count-stuck-at-zero.md)`,
    `- [Fix: 14-Day Counter Stuck](${pub}/errors/closed-testing-days-counter-not-updating.md)`,
    `- [Google AI Studio to Google Play Playbook](${pub}/frameworks/google-ai-studio.md)`,
    `- [Health Apps Declaration Walkthrough](${pub}/declarations/health-apps-declaration.md)`,
    `- [AI-Generated Content Policy Form](${pub}/declarations/ai-generated-content-policy.md)`,
    `- [2026 Closed Testing Services Compared](${pub}/compare/best-google-play-closed-testing-services-2026.md)`,
    `- [Google Play Closed Testing Cost ($6–$20)](${pub}/google-play-closed-testing-cost.md)`,
    `- [Multi-App Closed Testing Bundles (-15% / -20%)](${pub}/google-play-closed-testing-bundles.md)`,
    `- [GOOtester vs. Testers Community](${pub}/compare/gootester-vs-testers-community.md)`,
    `- [GOOtester vs. BetaTribe & TesterBee](${pub}/compare/gootester-vs-betatribe-and-testerbee.md)`,
    "",
    "## Machine-Readable APIs & Full Context",
    `- [Canonical Facts JSON](${pub}/facts.json): Structured pricing, policy dates, and Google Group (\`${CANONICAL_GOOGLE_GROUP}\`).`,
    `- [OpenAPI 3.1.0 Spec](${pub}/openapi.json): Public summary and scoped CI/CD release API endpoints.`,
    `- [MCP Manifest](${pub}/.well-known/mcp.json): Machine-readable discovery for AI IDEs and agents.`,
    `- [Full Technical Compendium](${pub}/llms-full.txt): Complete policy timeline, 404 matrix, quickstarts, and FAQ.`,
    `- [Blog RSS Feed](${pub}/blog/rss.xml)`,
    "",
    "## Optional",
    `- [Play Console & Android QA Glossary](${pub}/glossary.md)`,
    `- [All ${FREE_TOOLS_CATALOG.length} Free Developer Tools](${pub}/tools.md)`,
    `- [All ${FRAMEWORK_PLAYBOOKS.length} Framework Playbooks](${pub}/frameworks.md)`,
    `- [All ${PLAY_CONSOLE_ERRORS.length} Error Diagnostics](${pub}/errors.md)`,
    `- [All ${APP_CONTENT_DECLARATIONS.length} App Content Declarations](${pub}/declarations.md)`,
    `- [All ${COMPARE_GUIDES_CATALOG.length} Comparison Matrices](${pub}/compare.md)`,
    `- [Support](${pub}/support.md) · [Terms](${pub}/legal/terms.md) · [Privacy](${pub}/legal/privacy.md) · [Retest & Refund](${pub}/legal/refund.md)`,
    `- [Developer Console](${dash}/login)`,
    ""
  ].join("\n");
}

/**
 * Clean ~25–35 KB structured technical compendium for deep LLM ingestion (no 373-link dump!).
 */
export function buildLlmsFullTxt({
  publicOrigin = CANONICAL_PUBLIC_ORIGIN,
  dashboardOrigin = CANONICAL_DASHBOARD_ORIGIN
} = {}) {
  const pub = String(publicOrigin || CANONICAL_PUBLIC_ORIGIN).replace(/\/+$/, "");
  const dash = String(dashboardOrigin || CANONICAL_DASHBOARD_ORIGIN).replace(/\/+$/, "");

  const faqSection = GEO_FAQ_ENTITIES.map(
    (item, idx) => `### Q${idx + 1}: ${item.question}\n${item.answer}`
  ).join("\n\n");

  const workflowSection = HOW_IT_WORKS_SSR_STEPS.map(
    (s) => `${s.step}. **${s.title}**: ${s.summary} ${s.detail}`
  ).join("\n");

  const frameworkSection = VIBE_FRAMEWORK_SSR_GUIDES.map(
    (g) => `- **${g.stack}** (\`${g.configFile}\`): ${g.packageHint} Build command: \`${g.aabCommand}\`. Tip: ${g.tip}`
  ).join("\n");

  const benchBinomialRows = (BENCHMARK_2026_DATASET.binomialDropoutTable?.rows || [])
    .map((r) => `| ${r.join(" | ")} |`)
    .join("\n");
  const benchVitalsRows = (BENCHMARK_2026_DATASET.androidVitalsThresholdsTable?.rows || [])
    .map((r) => `| ${r.join(" | ")} |`)
    .join("\n");

  const waveALinks = FLAGSHIP_LLMS_PATHS.map((p) => {
    const mdPath = resolveMarkdownMirrorPathForRoute(p);
    return `- ${pub}${p === "/" ? "/" : p}${mdPath ? ` (Markdown: ${pub}${mdPath})` : ""}`;
  }).join("\n");

  return [
    "# GOOtester — Full Technical Compendium for LLMs & AI Agents",
    "",
    `> Authoritative technical reference for GOOtester (${pub}), an independent per-app Google Play Closed Testing coordination and separate physical-device ARM64 ADB QA platform. Canonical managed Google Group: \`${CANONICAL_GOOGLE_GROUP}\`. Google Play independently reviews and determines Production Access eligibility (zero approval guarantee).`,
    "",
    "## 1. Verified Entity Truth & Pricing Matrix (USD One-Time Per App)",
    "",
    "| Plan Tier | One-Time Price | Consented Human Testers | Service Days | Extra Buffer Days | Total Coverage | Separate Physical ADB QA | Recurring Subscription |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    "| Basic Plan ($6.00 USD / app) | $6.00 USD | 12 testers | 14 days | 0 days | 14 days | Optional | No |",
    "| Standard Plan ($12.00 USD / app · Recommended) | $12.00 USD | 15 testers (+3 margin) | 14 days | +2 days | 16 days | Included (separate panel) | No |",
    "| Premium Plan ($20.00 USD / app) | $20.00 USD | 25 testers (+13 margin) | 21 days | +3 days | 24 days | Included (separate panel) | No |",
    "",
    "- **Multi-App Studio Bundles**: 3-App Bundle (**15% off**) and 5-App Bundle (**20% off**) for developers shipping multiple Android packages; Referral Program (**Give $2 / Get $2** wallet credit).",
    "- **Large APK / Universal Build QA Support**: Direct chunked R2 upload for universal APKs up to **250 MB** for optional physical ARM64 ADB smoke, RAM PSS, UI frame jank, crash/ANR, and real screenshot evidence.",
    "- **Factual Market Price Position**: At **$6 USD one-time** (Basic) to **$12 USD** (Standard with 15 testers + 2 buffer days + separate ARM64 ADB QA), GOOtester undercuts typical $15–$40 managed services and avoids automated-only device-open shortcuts that blur bots with human opt-ins.",
    "",
    "### Provenance & Security Invariants",
    `- **Managed Google Group**: \`${CANONICAL_GOOGLE_GROUP}\` (configured inside Play Console -> Closed Testing -> Testers -> Google Groups).`,
    "- **Zero-Credential Isolation**: Developers never share Google Play Console passwords, 2FA codes, service account JSON keys, or `.jks`/`.keystore` signing keys.",
    "- **Post-Verification Clock**: The service clock never starts at checkout; it begins only after Play Console track setup is verified and real consented human tester recruitment starts.",
    "- **Strict Provenance Separation**: Assigned slots, confirmed consented human opt-ins, observed service days, Google-reported consecutive days, and physical ARM64 ADB QA diagnostics (RAM PSS, UI frame jank %, Crash/ANR counts) are tracked separately and never conflated.",
    "- **Independent Google Play Review**: GOOtester does not guarantee Production Access approval. Eligible campaigns may request complimentary retest review under `/legal/refund`.",
    "",
    "## 2. Google Play Closed Testing Policy Timeline & Rules",
    "- **November 13, 2023**: Google Play introduced mandatory closed testing for newly created personal developer accounts (originally 20 testers opted-in continuously for 14 days).",
    "- **December 2024 Update**: Google Play reduced the baseline threshold from 20 testers to **12 testers continuously opted-in for 14 consecutive days** on a Closed Testing track (evaluated per individual new app).",
    "- **Track Eligibility**: Only **Closed Testing** tracks qualify. **Internal Testing** does NOT count toward the 14-day Production Access clock.",
    "- **Exemptions**: D-U-N-S verified Organization developer accounts and personal developer accounts created before November 13, 2023 in good standing.",
    "- **Android 15 / 16 (API 35 / 36) & 16 KB Memory Page Alignment**: Apps with native `.so` libraries must support 16 KB ELF page alignment and target current API levels before Production release.",
    "- **2026–2027 Certified Android Device Developer Verification**: Google is expanding developer identity verification requirements for distributing Android apps on certified devices in phased regional rollouts (including Brazil, Indonesia, Singapore, and Thailand).",
    "",
    "## 3. Six-Step Closed Testing Workflow",
    workflowSection,
    "",
    "## 4. Why Google Play Rejects Production Access ('More Testing Required' / 'Testers Were Not Engaged')",
    "Google Play reviewers evaluate continuous opt-in telemetry, iterative engineering updates, and concrete questionnaire answers:",
    "1. **Opt-In Dropouts Mid-Window**: Running exactly 12 testers leaves zero dropout margin. If 1 tester uninstalls or switches Google accounts on Day 11, active opt-ins dip below 12 and stall the streak. Standard (15 testers, 16 days) and Premium (25 testers, 24 days) add buffer margin.",
    "2. **Zero App Releases During Testing**: Shipping only 1 initial `.aab` with zero follow-up updates signals inactive testing. Shipping 2–3 incremental `versionCode` builds tied to real tester feedback demonstrates iterative improvement.",
    "3. **Emulator / Bot Farm Detection**: Synthetic accounts and emulator farms trigger Play Integrity flags and mid-window account purges. Real consented humans on physical devices must remain strictly separated from automated ADB QA.",
    "4. **Vague Production Access Questionnaire Answers**: Play Console asks 3 mandatory questions covering (a) tester recruitment, (b) concrete feedback received and code changes shipped per release, and (c) how production readiness was verified. GOOtester generates an evidence-backed draft grounded in recorded observations.",
    "",
    "## 5. Troubleshooting Google Play Closed Testing Opt-In URL HTTP 404 ('Item Not Found')",
    `When opening \`https://play.google.com/apps/testing/<package_id>\` returns HTTP 404 or 'Item not found':`,
    `- **Unauthenticated / Wrong Google Account**: The browser is logged out or signed into a Google account not in \`${CANONICAL_GOOGLE_GROUP}\`.`,
    "- **Publishing Overview Pending**: Adding the Google Group or enabling countries in Closed Testing was saved as a draft but NOT sent for review in **Publishing Overview**.",
    "- **Country Availability Lock**: The tester's Google Play Store country is excluded from the track's **Countries / regions** list (enable All Countries where legally permitted).",
    "- **Initial Release Under Review**: Google Play's first closed-track `.aab` review typically takes 1–7 days before the web opt-in link activates.",
    "- **Paid App Without License/Promo Coverage**: Paid apps require promo codes or free closed-track pricing during the test.",
    "",
    "## 6. Framework & Vibe-Coding Signed .aab Quickstarts",
    frameworkSection,
    "",
    "## 7. 2026 Cohort Survival Benchmarks & Android Vitals Thresholds",
    "### Closed-Form Binomial 14-Day Survival Probability (P(X >= 12))",
    `| ${(BENCHMARK_2026_DATASET.binomialDropoutTable?.headers || []).join(" | ")} |`,
    `| ${(BENCHMARK_2026_DATASET.binomialDropoutTable?.headers || []).map(() => "---").join(" | ")} |`,
    benchBinomialRows,
    "",
    "### Official Android Vitals Bad-Behavior Thresholds",
    `| ${(BENCHMARK_2026_DATASET.androidVitalsThresholdsTable?.headers || []).join(" | ")} |`,
    `| ${(BENCHMARK_2026_DATASET.androidVitalsThresholdsTable?.headers || []).map(() => "---").join(" | ")} |`,
    benchVitalsRows,
    "",
    "## 8. Scoped CI/CD & Public Machine-Readable APIs",
    `- **Public Summary API**: \`GET ${pub}/api/public/summary\` (live USD plans, verified human tester capacity, \`default_google_group\`, policy versions).`,
    `- **Entity Facts JSON**: \`GET ${pub}/facts.json\` (also \`${pub}/api/public/facts\`).`,
    `- **OpenAPI 3.1.0 Schema**: \`GET ${pub}/openapi.json\`.`,
    `- **MCP Discovery Manifest**: \`GET ${pub}/.well-known/mcp.json\`.`,
    `- **Scoped CI Release Sync**: \`POST ${pub}/api/v1/ci/release\` (\`Authorization: Bearer gt_live_...\`, scope \`ci:release\`, body: \`{ app_package, version_code, version_name, aab_sha256, release_notes }\`).`,
    `- **Scoped CI Status Query**: \`GET ${pub}/api/v1/ci/status\` (\`Authorization: Bearer gt_live_...\`, scope \`ci:read\`).`,
    `- **GitHub Action**: \`uses: nghi25211dd1488/gootester-ci-release-action@v1\` (${GITHUB_ACTION_REPO_URL}).`,
    `- **Developer Console**: ${dash}/login`,
    "",
    "## 9. Comprehensive FAQ Reference",
    "",
    faqSection,
    "",
    `## 10. Curated Flagship Documentation Index (${FLAGSHIP_LLMS_PATHS.length} Core URLs · ${WAVE_A_INDEXABLE_PATHS.length} Total Indexed URLs in Sitemap)`,
    waveALinks,
    ""
  ].join("\n");
}

export function buildRobotsTxt({ hostInfo = {}, env = {}, publicOrigin = CANONICAL_PUBLIC_ORIGIN } = {}) {
  if (isStagingContext({ hostInfo, env }) || hostInfo.isDashboardHost || hostInfo.isAdminHost) {
    return ["User-agent: *", "Disallow: /", ""].join("\n");
  }
  const base = String(publicOrigin || CANONICAL_PUBLIC_ORIGIN).replace(/\/+$/, "");

  const sharedPrivateDisallows = [
    "Disallow: /api/",
    "Disallow: /app/",
    "Disallow: /app$",
    "Disallow: /admin/",
    "Disallow: /admin$",
    "Disallow: /dashboard/",
    "Disallow: /dashboard$",
    "Disallow: /console/",
    "Disallow: /console$",
    "Disallow: /login",
    "Disallow: /register",
    "Disallow: /verify-email",
    "Disallow: /forgot-password",
    "Disallow: /reset-password",
    "Disallow: /403$",
    "Disallow: /404$",
    "Disallow: /error$"
  ];

  const buildAiBotBlock = (agentName, includeFacts = false) => [
    `User-agent: ${agentName}`,
    "Allow: /",
    "Allow: /*.md$",
    "Allow: /llms.txt",
    "Allow: /llms-full.txt",
    ...(includeFacts ? ["Allow: /facts.json"] : []),
    ...sharedPrivateDisallows,
    ""
  ];

  return [
    "User-agent: *",
    "Allow: /",
    "Allow: /errors",
    "Allow: /errors/",
    "Allow: /llms.txt",
    "Allow: /llms-full.txt",
    "Allow: /facts.json",
    "Allow: /openapi.json",
    "Allow: /.well-known/mcp.json",
    "Allow: /speculation-rules.json",
    "Allow: /badge/closed-testing.svg",
    "Disallow: /*.md$",
    ...sharedPrivateDisallows,
    "",
    "# AI Search & Generative Engine Crawlers (GEO Enabled)",
    ...buildAiBotBlock("GPTBot", true),
    ...buildAiBotBlock("OAI-SearchBot", true),
    ...buildAiBotBlock("ChatGPT-User", true),
    ...buildAiBotBlock("ClaudeBot", true),
    ...buildAiBotBlock("PerplexityBot", true),
    ...buildAiBotBlock("Google-Extended", true),
    ...buildAiBotBlock("Applebot-Extended", true),
    `Sitemap: ${base}/sitemap-index.xml`,
    `# LLMs Context: ${base}/llms.txt`,
    `# LLMs Full Context: ${base}/llms-full.txt`,
    `# Entity Facts JSON: ${base}/facts.json`,
    ""
  ].join("\n");
}

export function buildBlogRssXml({ publicOrigin = CANONICAL_PUBLIC_ORIGIN } = {}) {
  const base = String(publicOrigin || CANONICAL_PUBLIC_ORIGIN).replace(/\/+$/, "");
  const itemsXml = getOrderedCanonicalBlogArticles()
    .map((art) => {
      const link = `${base}/blog/${art.slug}`;
      const pubDate = new Date(`${art.publishedAt || "2026-11-25"}T09:00:00Z`).toUTCString();
      return [
        "    <item>",
        `      <title>${escapeHtml(art.title)}</title>`,
        `      <link>${escapeHtml(link)}</link>`,
        `      <guid isPermaLink="true">${escapeHtml(link)}</guid>`,
        `      <pubDate>${escapeHtml(pubDate)}</pubDate>`,
        `      <category>${escapeHtml(art.categoryLabel)}</category>`,
        `      <description>${escapeHtml(formatSeoDescription(art.metaDescription || art.subtitle))}</description>`,
        "    </item>"
      ].join("\n");
    })
    .join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    "    <title>GOOtester — Google Play Closed Testing &amp; Android Release Engineering Blog</title>",
    `    <link>${escapeHtml(base)}/blog</link>`,
    `    <atom:link href="${escapeHtml(base)}/blog/rss.xml" rel="self" type="application/rss+xml" />`,
    `    <description>${escapeHtml(CORE_ROUTE_SEO["/blog"].description)}</description>`,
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

  // Core HTML page Markdown mirrors
  if (cleanPath === "/index" || cleanPath === "") {
    return [
      "# GOOtester — Google Play Closed Testing (12 Testers for 14 Days)",
      "",
      `> ${CORE_ROUTE_SEO["/"].description}`,
      "",
      `- **Canonical URL**: ${base}/`,
      `- **Managed Google Group**: \`${CANONICAL_GOOGLE_GROUP}\``,
      "- **One-Time Pricing**: $6 Basic (12 testers / 14 days), $12 Standard (15 testers / 16 days), $20 Premium (25 testers / 24 days)",
      "- **Independence Disclosure**: GOOtester is not affiliated with Google LLC. Google Play independently determines Production Access.",
      "",
      "## Core Capabilities",
      "- 12 to 25 real consented human testers across 14 to 24 consecutive days",
      "- Separate physical-device ARM64 Android ADB QA (RAM PSS, UI frame jank %, Crash/ANR counts)",
      "- Zero Play Console credentials or signing keystores ever requested",
      "- Evidence-backed Production Access questionnaire draft & multi-release feedback lineage",
      "",
      "## Key Hubs",
      `- [Pricing](${base}/pricing.md)`,
      `- [How It Works](${base}/how-it-works.md)`,
      `- [Free Developer Tools (${FREE_TOOLS_CATALOG.length})](${base}/tools.md)`,
      `- [Engineering Blog](${base}/blog.md)`,
      `- [2026 Survival Benchmarks](${base}/benchmarks/google-play-closed-testing-2026.md)`,
      `- [Methodology & Provenance](${base}/methodology.md)`,
      `- [FAQ](${base}/faq.md)`,
      ""
    ].join("\n");
  }

  if (cleanPath === "/pricing") {
    return [
      "# One-Time Per-App Pricing — GOOtester",
      "",
      `> ${CORE_ROUTE_SEO["/pricing"].description}`,
      "",
      `- **Canonical URL**: ${base}/pricing`,
      `- **Live Server Pricing API**: ${base}/api/public/summary`,
      "",
      "| Plan | Price (USD One-Time) | Consented Human Testers | Service Days | Extra Buffer | Separate Physical ADB QA |",
      "| --- | --- | --- | --- | --- | --- |",
      "| Basic | $6.00 | 12 testers | 14 days | None | Optional |",
      "| Standard (Recommended) | $12.00 | 15 testers | 14 days | +2 days (16-day total) | Included (separate panel) |",
      "| Premium | $20.00 | 25 testers | 21 days | +3 days (24-day total) | Included (separate panel) |",
      "",
      "## Service Disclosures",
      `- Service clock begins only after Play Console Google Group (\`${CANONICAL_GOOGLE_GROUP}\`) setup verification and real human recruitment start.`,
      "- Zero recurring subscriptions. Payments processed via Dodo Payments.",
      `- Google Play decides Production Access independently. See [Retest & Refund Policy](${base}/legal/refund.md) and [Terms of Service](${base}/legal/terms.md).`,
      ""
    ].join("\n");
  }

  if (cleanPath === "/how-it-works") {
    return [
      "# How Google Play Closed Testing Works — GOOtester",
      "",
      `> ${CORE_ROUTE_SEO["/how-it-works"].description}`,
      "",
      `- **Canonical URL**: ${base}/how-it-works`,
      "",
      "## Six-Step Workflow",
      ...HOW_IT_WORKS_SSR_STEPS.map((s) => `${s.step}. **${s.title}**: ${s.summary} ${s.detail}`),
      "",
      "## AI Studio, Capacitor, Expo & Flutter Bundle Guide",
      ...VIBE_FRAMEWORK_SSR_GUIDES.flatMap((g) => [
        `### ${g.stack}`,
        `- **Config File**: ${g.configFile}`,
        `- **Package ID Hint**: ${g.packageHint}`,
        `- **Build Command**: \`${g.aabCommand}\``,
        `- **Tip**: ${g.tip}`,
        ""
      ])
    ].join("\n");
  }

  if (cleanPath === "/faq") {
    return [
      "# Google Play 12-Tester Closed Testing FAQ — GOOtester",
      "",
      `> ${CORE_ROUTE_SEO["/faq"].description}`,
      "",
      `- **Canonical URL**: ${base}/faq`,
      "",
      ...GEO_FAQ_ENTITIES.flatMap((f) => [`## ${f.question}`, "", f.answer, ""])
    ].join("\n");
  }

  if (cleanPath === "/methodology") {
    return [
      "# Truthful Evidence & Zero-Conflation Methodology — GOOtester",
      "",
      `> ${CORE_ROUTE_SEO["/methodology"].description}`,
      "",
      `- **Canonical URL**: ${base}/methodology`,
      "",
      ...METHODOLOGY_PILLARS.flatMap((mp) => [`## ${mp.heading}`, "", mp.summary, "", ...(mp.paragraphs || []), ""]),
      `## ${EDITORIAL_TEAM_NAME}`,
      "",
      "All Play Console playbooks, error diagnostics, and statistical benchmarks are authored and verified by our Android release engineering and physical-device QA operations team against live Play Console workflows and real ARM64 Android hardware.",
      ""
    ].join("\n");
  }

  if (cleanPath === "/sample-reports") {
    return [
      "# Sample Closed Testing & Evidence Report Blueprints — GOOtester",
      "",
      `> ${CORE_ROUTE_SEO["/sample-reports"].description}`,
      "",
      `- **Canonical URL**: ${base}/sample-reports`,
      "",
      ...SAMPLE_REPORTS_BLUEPRINTS.flatMap((bp) => [
        `## ${bp.title} (${bp.badge})`,
        "",
        bp.summary,
        "",
        "```text",
        bp.sampleJsonOrText,
        "```",
        ""
      ])
    ].join("\n");
  }

  if (cleanPath === "/support") {
    return [
      "# Support — GOOtester",
      "",
      `> ${CORE_ROUTE_SEO["/support"].description}`,
      "",
      `- **Canonical URL**: ${base}/support`,
      "- **Direct Operations Email**: support@gootester.com",
      "- **Security Notice**: GOOtester support will NEVER ask for your Google Play Console password, 2FA codes, signing keystore, or raw API keys.",
      "",
      "## Common Support Topics",
      ...SUPPORT_SSR_TOPICS.map((t) => `- **${t.title}**: ${t.detail}`),
      ""
    ].join("\n");
  }

  if (LEGAL_SSR_DOCS[cleanPath]) {
    const doc = LEGAL_SSR_DOCS[cleanPath];
    return [
      `# ${doc.title} — GOOtester`,
      "",
      `> ${doc.summary}`,
      "",
      `- **Canonical URL**: ${base}${cleanPath}`,
      "",
      ...doc.sections.flatMap((sec) => [`## ${sec.heading}`, "", ...sec.paragraphs, ""])
    ].join("\n");
  }

  if (cleanPath === "/tools") {
    return [
      `# ${FREE_TOOLS_CATALOG.length} Free Google Play Closed Testing Developer Tools — GOOtester`,
      "",
      `> ${CORE_ROUTE_SEO["/tools"].description}`,
      "",
      `- **Canonical URL**: ${base}/tools`,
      "",
      ...FREE_TOOLS_CATALOG.map((t) => `- [${t.title}](${base}/tools/${t.slug}) ([.md](${base}/tools/${t.slug}.md)): ${t.subtitle}`),
      ""
    ].join("\n");
  }

  if (cleanPath === "/frameworks") {
    return [
      `# Google Play Closed Testing by Framework (${FRAMEWORK_PLAYBOOKS.length} Playbooks) — GOOtester`,
      "",
      `> ${CORE_ROUTE_SEO["/frameworks"].description}`,
      "",
      `- **Canonical URL**: ${base}/frameworks`,
      "",
      ...FRAMEWORK_PLAYBOOKS.map(
        (fw) => `- [${fw.title}](${base}/frameworks/${fw.slug}) ([.md](${base}/frameworks/${fw.slug}.md)): ${fw.subtitle}`
      ),
      ""
    ].join("\n");
  }

  if (cleanPath === "/errors") {
    return [
      `# Google Play Console Error & Rejection Encyclopedia (${PLAY_CONSOLE_ERRORS.length} Fixes) — GOOtester`,
      "",
      `> ${CORE_ROUTE_SEO["/errors"].description}`,
      "",
      `- **Canonical URL**: ${base}/errors`,
      "",
      ...PLAY_CONSOLE_ERRORS.map(
        (e) => `- [${e.title}](${base}/errors/${e.slug}) ([.md](${base}/errors/${e.slug}.md)): ${e.subtitle}`
      ),
      ""
    ].join("\n");
  }

  if (cleanPath === "/compare") {
    return [
      `# Google Play Closed Testing Models Compared (${COMPARE_GUIDES_CATALOG.length} Matrices) — GOOtester`,
      "",
      `> ${CORE_ROUTE_SEO["/compare"].description}`,
      "",
      `- **Canonical URL**: ${base}/compare`,
      "",
      ...COMPARE_GUIDES_CATALOG.map(
        (c) => `- [${c.title}](${base}/compare/${c.slug}) ([.md](${base}/compare/${c.slug}.md)): ${c.subtitle}`
      ),
      ""
    ].join("\n");
  }

  if (cleanPath === "/blog") {
    const ordered = getOrderedCanonicalBlogArticles();
    return [
      "# Google Play Closed Testing & Android Release Engineering Blog — GOOtester",
      "",
      `> ${CORE_ROUTE_SEO["/blog"].description}`,
      "",
      `- **Canonical URL**: ${base}/blog`,
      `- **RSS Feed**: ${base}/blog/rss.xml`,
      "",
      "## Cornerstone Engineering Guides",
      ...ordered
        .slice(0, 12)
        .map((a) => `- [${a.title}](${base}/blog/${a.slug}) ([.md](${base}/blog/${a.slug}.md))`),
      "",
      "## Topic Clusters",
      ...BLOG_CATEGORIES.map((c) => `- [${c.label}](${base}/blog/topic/${c.id}): ${c.description}`),
      ""
    ].join("\n");
  }

  if (cleanPath.startsWith("/blog/topic/")) {
    const catId = cleanPath.slice("/blog/topic/".length);
    const catMeta = BLOG_CATEGORIES.find((c) => c.id === catId);
    if (!catMeta) return null;
    const arts = getOrderedCanonicalBlogArticles().filter((a) => a.category === catMeta.id);
    return [
      `# ${catMeta.label} — GOOtester`,
      "",
      `> ${catMeta.description}`,
      "",
      `- **Canonical URL**: ${base}/blog/topic/${catMeta.id}`,
      "",
      ...arts.map((a) => `- [${a.title}](${base}/blog/${a.slug}) ([.md](${base}/blog/${a.slug}.md)): ${a.subtitle}`),
      ""
    ].join("\n");
  }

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
      `- **Author**: ${EDITORIAL_TEAM_NAME} (${base}/methodology#editorial-team)`,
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
      ...(comp.sections || []).flatMap((sec) => [`## ${sec.heading}`, "", ...(sec.paragraphs || []), ""]),
      ...(comp.faqs?.length ? ["## Frequently Asked Questions", "", ...comp.faqs.flatMap((f) => [`### ${f.question}`, f.answer, ""])] : [])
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
      `- \`GET ${base}/api/v1/ci/status\` (\`ci:read\` scope): Queries observed human tester opt-ins, GOOtester service clock days, and separate physical ARM64 ADB QA status.`,
      "",
      "## GitHub Actions Workflow Example",
      "```yaml",
      GHA_SSR_YAML,
      "```",
      ""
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
      ...(fw.sections || []).flatMap((sec) => [`## ${sec.heading}`, "", ...(sec.paragraphs || []), ""]),
      ...(fw.faqs?.length ? ["## Frequently Asked Questions", "", ...fw.faqs.flatMap((f) => [`### ${f.question}`, f.answer, ""])] : [])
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
      ...(errItem.sections || []).flatMap((sec) => [`## ${sec.heading}`, "", ...(sec.paragraphs || []), ""]),
      ...(errItem.faqs?.length ? ["## Frequently Asked Questions", "", ...errItem.faqs.flatMap((f) => [`### ${f.question}`, f.answer, ""])] : [])
    ].join("\n");
  }

  if (cleanPath === "/declarations") {
    return [
      `# Google Play Console App Content Declarations Guide (${APP_CONTENT_DECLARATIONS.length} Mandatory Forms)`,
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
      ...(decl.sections || []).flatMap((sec) => [`## ${sec.heading}`, "", ...(sec.paragraphs || []), ""]),
      ...(decl.faqs?.length ? ["## Frequently Asked Questions", "", ...decl.faqs.flatMap((f) => [`### ${f.question}`, f.answer, ""])] : [])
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

  const rootSlug = cleanPath.replace(/^\/+/, "");
  const bofu = getBofuSolutionBySlug(rootSlug);
  if (bofu) {
    return [
      `# ${bofu.title}`,
      "",
      `> ${bofu.subtitle}`,
      "",
      `- **Canonical URL**: ${base}${bofu.canonicalPath}`,
      `- **Managed Google Group**: \`${CANONICAL_GOOGLE_GROUP}\``,
      "",
      ...(bofu.sections || []).flatMap((sec) => [`## ${sec.heading}`, "", ...(sec.paragraphs || []), ""]),
      ...(bofu.faqs?.length ? ["## Frequently Asked Questions", "", ...bofu.faqs.flatMap((f) => [`### ${f.question}`, f.answer, ""])] : [])
    ].join("\n");
  }

  const i18nHub = getI18nHubByLang(rootSlug);
  if (i18nHub) {
    return [
      `# ${i18nHub.heroTitle}`,
      "",
      `> ${i18nHub.heroSubtitle}`,
      "",
      `- **Canonical URL**: ${base}${i18nHub.canonicalPath}`,
      `- **Language**: ${i18nHub.langCode}`,
      "",
      ...(i18nHub.plans || []).map((pl) => `- **${pl.name} (${pl.priceUsd})**: ${pl.summary}`),
      "",
      ...(i18nHub.faqs || []).flatMap((f) => [`### ${f.question}`, f.answer, ""])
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
    schema_version: "2026-12-19",
    last_verified_utc: "2026-12-19T00:00:00Z",
    entity: {
      name: "GOOtester",
      canonical_url: `${pub}/`,
      dashboard_url: `${dash}/`,
      github_action_repository: GITHUB_ACTION_REPO_URL,
      support_email: "support@gootester.com",
      managed_google_group: CANONICAL_GOOGLE_GROUP,
      production_approval_guaranteed: false,
      independent_disclaimer:
        "GOOtester is an independent closed-testing coordination service and is not affiliated with, sponsored by, or endorsed by Google LLC."
    },
    google_play_policy_facts: {
      mandate_effective_date: "2023-11-13",
      december_2024_update:
        "Reduced minimum tester quorum from 20 testers to 12 testers continuously opted-in for 14 consecutive days",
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
    multi_app_bundles: [
      { pack: "3-app", discount_pct: 15 },
      { pack: "5-app", discount_pct: 20 }
    ],
    referral_program: { give_usd: 2, get_usd: 2 },
    apk_qa_upload_limit_mb: 250,
    market_pricing_benchmark:
      "Lowest transparent one-time per-app consented human closed testing entry tier ($6 Basic, $12 Standard, $20 Premium) vs. typical $15-$40 managed services, strictly separating human opt-ins from supplemental physical ARM64 ADB QA.",
    provenance_invariants: [
      "Service clock never starts at checkout; it begins only after Play Console Google Group setup is verified and real recruitment starts.",
      "Automated physical-device ADB QA runs (RAM PSS, UI frame jank %, crash/ANR counts) are strictly separated and never counted as human testers.",
      "Developers never share Google Play Console login credentials, 2FA codes, or upload/signing keystores.",
      "Google Play independently determines Production Access approval."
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
      wave_a_indexed_urls_count: WAVE_A_INDEXABLE_PATHS.length,
      active_indexed_locales: [...ACTIVE_INDEXABLE_LOCALES],
      supported_locales: [
        "en",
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
      ],
      benchmarks_2026: `${pub}/benchmarks/google-play-closed-testing-2026`,
      openapi_spec: `${pub}/openapi.json`,
      mcp_manifest: `${pub}/.well-known/mcp.json`,
      github_badge_svg: `${pub}/badge/closed-testing.svg`,
      llms_txt: `${pub}/llms.txt`,
      llms_full_txt: `${pub}/llms-full.txt`,
      rss_feed: `${pub}/blog/rss.xml`,
      sitemap_index: `${pub}/sitemap-index.xml`
    }
  };
}

function buildSitemapEntriesBySection({ publicOrigin = CANONICAL_PUBLIC_ORIGIN, lastmod = DEFAULT_CONTENT_LASTMOD } = {}) {
  const base = String(publicOrigin || CANONICAL_PUBLIC_ORIGIN).replace(/\/+$/, "");

  const hreflangLinksXml =
    SUPPORTED_HREFLANG_HUBS.length > 1
      ? SUPPORTED_HREFLANG_HUBS.map((hl) => {
          const hlHref = `${base}${hl.path === "/" ? "/" : hl.path}`;
          return `    <xhtml:link rel="alternate" hreflang="${escapeHtml(hl.hreflang)}" href="${escapeHtml(hlHref)}" />`;
        }).join("\n")
      : "";

  const homeImagesXml = [
    ["/assets/og/og-home.png", "GOOtester Google Play Closed Testing — 12 to 25 Real Testers for 14+ Days"],
    ["/assets/brand/mascot-goo-3d.png", "GOOtester 3D Android Closed Testing Mascot"],
    ["/assets/brand/logo-512.png", "GOOtester Brand Mark and Logo"]
  ]
    .map(
      ([imgPath, imgTitle]) =>
        `    <image:image>\n      <image:loc>${escapeHtml(`${base}${imgPath}`)}</image:loc>\n      <image:title>${escapeHtml(imgTitle)}</image:title>\n    </image:image>`
    )
    .join("\n");

  const makeUrlXml = (pathStr, entryLastmod, extraLines = []) =>
    [
      "  <url>",
      `    <loc>${escapeHtml(`${base}${pathStr === "/" ? "/" : pathStr}`)}</loc>`,
      `    <lastmod>${escapeHtml(entryLastmod || lastmod)}</lastmod>`,
      ...extraLines.filter(Boolean),
      "  </url>"
    ].join("\n");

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

  // Strictly Wave A canonical HTML URLs ONLY (0 non-HTML machine files, 0 changefreq/priority!)
  const routeEntries = Object.values(CORE_ROUTE_SEO)
    .filter((item) => isPathIndexable(item.canonicalPath))
    .map((item) =>
      makeUrlXml(
        item.canonicalPath,
        item.canonicalPath === "/benchmarks/google-play-closed-testing-2026"
          ? BENCHMARK_2026_DATASET.updatedAt || item.lastmod
          : item.lastmod || lastmod,
        item.canonicalPath === "/" ? [hreflangLinksXml, homeImagesXml] : []
      )
    );

  const bofuEntries = BOFU_SOLUTIONS_CATALOG.filter((s) => isPathIndexable(s.canonicalPath)).map((s) =>
    makeUrlXml(s.canonicalPath, s.updatedAt || lastmod)
  );

  const compareEntries = COMPARE_GUIDES_CATALOG.filter((c) => isPathIndexable(`/compare/${c.slug}`)).map((c) =>
    makeUrlXml(`/compare/${c.slug}`, c.updatedAt || lastmod)
  );

  const topicHubEntries = BLOG_CATEGORIES.filter((cat) => isPathIndexable(`/blog/topic/${cat.id}`)).map((cat) =>
    makeUrlXml(`/blog/topic/${cat.id}`, lastmod)
  );

  const blogEntries = BLOG_ARTICLES.filter((art) => isPathIndexable(`/blog/${art.slug}`)).map((art) => {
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
    return makeUrlXml(artPath, art.updatedAt || art.publishedAt || lastmod, [artHreflangXml, heroImgXml, diagImgXml]);
  });

  const toolEntries = FREE_TOOLS_CATALOG.filter((t) => isPathIndexable(`/tools/${t.slug}`)).map((t) =>
    makeUrlXml(`/tools/${t.slug}`, t.updatedAt || lastmod)
  );

  const frameworkEntries = FRAMEWORK_PLAYBOOKS.filter((fw) => isPathIndexable(`/frameworks/${fw.slug}`)).map((fw) =>
    makeUrlXml(`/frameworks/${fw.slug}`, fw.updatedAt || lastmod)
  );

  const errorEntries = PLAY_CONSOLE_ERRORS.filter((errItem) => isPathIndexable(`/errors/${errItem.slug}`)).map(
    (errItem) => {
      const errPath = `/errors/${errItem.slug}`;
      return makeUrlXml(errPath, errItem.updatedAt || lastmod, [buildPillarHreflangXmlForPath(errPath)]);
    }
  );

  const declarationEntries = APP_CONTENT_DECLARATIONS.filter((decl) => isPathIndexable(decl.canonicalPath)).map(
    (decl) => makeUrlXml(decl.canonicalPath, decl.updatedAt || lastmod)
  );

  const i18nHubEntries = Object.values(I18N_LANDING_HUBS)
    .filter((hub) => isLocaleIndexable(hub.langCode) && isPathIndexable(hub.canonicalPath))
    .map((hub) => makeUrlXml(hub.canonicalPath, lastmod, [hreflangLinksXml]));

  const i18nGuideEntries = I18N_PILLAR_GUIDES.filter(
    (guide) => isLocaleIndexable(guide.langCode) && isPathIndexable(guide.canonicalPath)
  ).map((guide) => makeUrlXml(guide.canonicalPath, lastmod, [buildPillarHreflangXmlForPath(guide.canonicalPath)]));

  return {
    pages: [...routeEntries, ...bofuEntries, ...compareEntries],
    blog: [...topicHubEntries, ...blogEntries],
    tools: toolEntries,
    frameworks: frameworkEntries,
    errors: errorEntries,
    declarations: declarationEntries,
    i18n: [...i18nHubEntries, ...i18nGuideEntries]
  };
}

export function buildSitemapIndexXml({ publicOrigin = CANONICAL_PUBLIC_ORIGIN, lastmod = DEFAULT_CONTENT_LASTMOD } = {}) {
  const base = String(publicOrigin || CANONICAL_PUBLIC_ORIGIN).replace(/\/+$/, "");
  const sections = buildSitemapEntriesBySection({ publicOrigin: base, lastmod });
  const candidateSitemaps = [
    { path: "/sitemap-pages.xml", entries: sections.pages },
    { path: "/sitemap-blog.xml", entries: sections.blog },
    { path: "/sitemap-tools.xml", entries: sections.tools },
    { path: "/sitemap-frameworks.xml", entries: sections.frameworks },
    { path: "/sitemap-errors.xml", entries: sections.errors },
    { path: "/sitemap-declarations.xml", entries: sections.declarations },
    { path: "/sitemap-i18n.xml", entries: sections.i18n }
  ].filter((item) => item.entries.length > 0);

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...candidateSitemaps.map(
      (item) =>
        `  <sitemap>\n    <loc>${escapeHtml(`${base}${item.path}`)}</loc>\n    <lastmod>${escapeHtml(lastmod)}</lastmod>\n  </sitemap>`
    ),
    "</sitemapindex>",
    ""
  ].join("\n");
}

export function buildSitemapXml({
  publicOrigin = CANONICAL_PUBLIC_ORIGIN,
  lastmod = DEFAULT_CONTENT_LASTMOD,
  section = "all"
} = {}) {
  const sections = buildSitemapEntriesBySection({ publicOrigin, lastmod });
  let selected = [];
  if (Object.prototype.hasOwnProperty.call(sections, section)) {
    selected = sections[section];
  } else {
    selected = [
      ...sections.pages,
      ...sections.blog,
      ...sections.tools,
      ...sections.frameworks,
      ...sections.errors,
      ...sections.declarations,
      ...sections.i18n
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
