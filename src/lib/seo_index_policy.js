/**
 * GOOtester — Strategic Indexation Tiering Manifest (Wave A / B / C / D — GSC Quality Focus)
 * ------------------------------------------------------------------------------------------
 * Single source of truth controlling:
 *  - `<meta name="robots">` and `X-Robots-Tag` headers on public HTML routes
 *  - XML Sitemap inclusion (`/sitemap-index.xml` and all 6 active English child sitemaps)
 *  - Reciprocal `hreflang` emission (zero `hreflang` links to `noindex` locales!)
 *  - Wave D `301 Permanent Redirect` duplicate consolidation
 *
 * GSC-Backed English Authority Architecture (269 Canonical Indexable HTML URLs):
 *  - All 19 Core commercial/documentation routes
 *  - All 16 Interactive Free Developer Tools
 *  - All 15 BOFU Commercial Solution landing pages + 20 Comparison Matrices
 *  - All 6 Engineering Blog Topic Hubs + 117 unique canonical Blog Guides (excluding 3 Wave D 301 duplicates)
 *  - All 28 Framework & No-Code Playbooks + 36 Play Console Error Diagnostics + 12 App Content Declarations
 *
 * ZERO routes are deleted: all 15 non-English localized hubs and 60 translated pillar guides (75 Wave C URLs)
 * remain `200 OK` for direct human visitors with `noindex, follow` so Googlebot focuses 100% of crawl budget
 * on high-depth canonical English documentation until domain authority justifies gradual locale graduation.
 */

import { BLOG_ARTICLES, BLOG_CATEGORIES } from "./blog_articles.js";
import { BOFU_SOLUTIONS_CATALOG, COMPARE_GUIDES_CATALOG, FREE_TOOLS_CATALOG } from "./seo_hubs_data.js";
import { FRAMEWORK_PLAYBOOKS, PLAY_CONSOLE_ERRORS } from "./seo_wave3_data.js";
import { APP_CONTENT_DECLARATIONS } from "./seo_wave7_hubs.js";
import { I18N_PILLAR_GUIDES } from "./seo_wave6_i18n.js";

export const INDEX_TIERS = Object.freeze({
  WAVE_A: "wave_a",
  WAVE_B: "wave_b",
  WAVE_C: "wave_c",
  WAVE_D: "wave_d"
});

export const INDEX_ROBOTS_ALLOW =
  "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";
export const INDEX_ROBOTS_NOINDEX_FOLLOW = "noindex, follow";
export const INDEX_ROBOTS_NOINDEX_NOFOLLOW = "noindex, nofollow";

/**
 * Wave D: Literal duplicate blog articles consolidated permanently via 301 Redirect.
 */
export const WAVE_D_REDIRECTS = Object.freeze({
  "/blog/install-and-test-android-aab-locally-bundletool-guide":
    "/blog/install-aab-locally-bundletool-android-testing",
  "/blog/how-to-remove-or-pause-closed-testing-after-production-access":
    "/blog/how-to-end-or-remove-closed-testing-after-production-access",
  "/blog/unity-godot-mobile-game-closed-testing-vitals-pad-guide":
    "/blog/unity-godot-indie-mobile-games-google-play-closed-testing"
});

/**
 * Only currently indexable locales may appear in `<link rel="alternate" hreflang="...">`
 * and `/sitemap-i18n.xml`.
 * GSC Quality Focus: Keep canonical English (`en`, 269 high-depth pages) indexed while holding
 * the 75 translated Wave C hubs/guides as `200 OK` + `noindex, follow` for humans so crawl
 * budget concentrates on converting English queries instead of diluting across rejected locales.
 */
export const ACTIVE_INDEXABLE_LOCALES = Object.freeze(["en"]);

const ACTIVE_NON_EN_LOCALES = Object.freeze(ACTIVE_INDEXABLE_LOCALES.filter((l) => l !== "en"));
const ACTIVE_NON_EN_LOCALE_SET = new Set(ACTIVE_NON_EN_LOCALES);

export const WAVE_A_CORE_PATHS = Object.freeze([
  "/",
  "/pricing",
  "/how-it-works",
  "/faq",
  "/tools",
  "/frameworks",
  "/errors",
  "/declarations",
  "/compare",
  "/sample-reports",
  "/glossary",
  "/benchmarks/google-play-closed-testing-2026",
  "/methodology",
  "/integrations",
  "/blog",
  "/support",
  "/legal/terms",
  "/legal/privacy",
  "/legal/refund"
]);

export const WAVE_A_TOOL_PATHS = Object.freeze(
  FREE_TOOLS_CATALOG.map((item) => `/tools/${item.slug}`)
);

export const WAVE_A_BOFU_COMPARE_PATHS = Object.freeze([
  ...BOFU_SOLUTIONS_CATALOG.map((item) => item.canonicalPath),
  ...COMPARE_GUIDES_CATALOG.map((item) => `/compare/${item.slug}`)
]);

/**
 * 12 Flagship non-overlapping cornerstone blog posts (2 per each of the 6 clusters).
 * Used to pin Page 1 of `/blog` and keep `/llms.txt` under its strict 10 KB budget.
 */
export const FLAGSHIP_BLOG_PATHS = Object.freeze([
  // Cluster 1: policy-compliance
  "/blog/google-play-12-testers-14-days-complete-guide",
  "/blog/how-google-play-counts-14-consecutive-days-opt-in-clock",
  // Cluster 2: play-console-troubleshooting
  "/blog/fix-google-play-closed-testing-item-not-found-404-error",
  "/blog/google-play-publishing-overview-managed-publishing-traps",
  // Cluster 3: rejection-recovery
  "/blog/fix-google-play-production-access-rejected-more-testing-required",
  "/blog/how-to-answer-google-play-production-access-3-mandatory-questions",
  // Cluster 4: frameworks-vibe-coding
  "/blog/expo-react-native-eas-build-google-play-closed-testing-guide",
  "/blog/flutter-appbundle-google-play-closed-testing-12-testers-guide",
  // Cluster 5: android-vitals-qa
  "/blog/android-vitals-crash-rate-anr-thresholds-production-access",
  "/blog/android-15-target-sdk-35-16kb-page-size-closed-testing-checklist",
  // Cluster 6: strategy-comparisons
  "/blog/how-to-get-12-testers-for-google-play-free-vs-paid-methods",
  "/blog/zero-credential-security-never-share-play-console-login-or-keystore"
]);

/**
 * All 6 Engineering Blog Topic Hubs + all 97 non-duplicate canonical Blog Articles (103 URLs).
 */
export const WAVE_A_BLOG_PATHS = Object.freeze([
  ...BLOG_CATEGORIES.map((cat) => `/blog/topic/${cat.id}`),
  ...BLOG_ARTICLES.map((art) => `/blog/${art.slug}`).filter((p) => !WAVE_D_REDIRECTS[p])
]);

/**
 * All 24 Framework Playbooks + 30 Play Console Error Diagnostics + 12 App Content Declarations (66 URLs).
 */
export const WAVE_A_SPECIALIST_PATHS = Object.freeze([
  ...FRAMEWORK_PLAYBOOKS.map((fw) => `/frameworks/${fw.slug}`),
  ...PLAY_CONSOLE_ERRORS.map((err) => `/errors/${err.slug}`),
  ...APP_CONTENT_DECLARATIONS.map((decl) => decl.canonicalPath)
]);

/**
 * Graduated Tier-1 International Android Market Hubs + Localized Pillar Guides (25 URLs across vi, pt, es, id, ja).
 */
export const WAVE_A_I18N_PATHS = Object.freeze([
  ...ACTIVE_NON_EN_LOCALES.map((lang) => `/${lang}`),
  ...I18N_PILLAR_GUIDES.filter((g) => ACTIVE_NON_EN_LOCALE_SET.has(g.langCode)).map(
    (g) => g.canonicalPath
  )
]);

/**
 * Curated ~64 core canonical URLs included verbatim in `/llms-full.txt` so the compendium
 * stays fast and clean inside its 18–45 KB token budget while XML sitemaps index all 258 URLs.
 */
export const FLAGSHIP_LLMS_PATHS = Object.freeze([
  ...WAVE_A_CORE_PATHS,
  ...WAVE_A_TOOL_PATHS,
  "/google-play-12-testers",
  "/hire-12-google-play-testers",
  "/no-code-android-closed-testing",
  "/production-access-rejection-recovery",
  "/vibe-coding-android-publishing",
  "/compare/best-google-play-closed-testing-services-2026",
  "/compare/gootester-vs-testers-community",
  "/compare/gootester-vs-12tester",
  "/compare/gootester-vs-ontest-app",
  ...FLAGSHIP_BLOG_PATHS,
  "/errors/testers-opted-in-count-stuck-at-zero",
  "/errors/closed-testing-days-counter-not-updating",
  "/errors/billing-library-version-deprecated-upgrade-required",
  "/frameworks/flutterflow",
  "/frameworks/google-ai-studio",
  "/frameworks/replit-agent-android",
  "/declarations/health-apps-declaration",
  "/declarations/play-age-signals-and-minor-safety",
  "/declarations/ai-generated-content-policy"
]);

export const WAVE_A_INDEXABLE_PATHS = Object.freeze([
  ...WAVE_A_CORE_PATHS,
  ...WAVE_A_TOOL_PATHS,
  ...WAVE_A_BOFU_COMPARE_PATHS,
  ...WAVE_A_BLOG_PATHS,
  ...WAVE_A_SPECIALIST_PATHS,
  ...WAVE_A_I18N_PATHS
]);

export const WAVE_A_INDEXABLE_SET = new Set(WAVE_A_INDEXABLE_PATHS);

const ALL_I18N_PATH_RE = /^\/(vi|pt|es|id|tr|ko|ja|de|fr|hi|pl|it|nl|th|zh)(?:\/guides\/[a-z0-9-]+)?$/;

function normalizePolicyPath(rawPath) {
  const s = String(rawPath || "/").trim();
  if (!s || s === "/" || s === "/index.html") return "/";
  return s.replace(/\/+$/, "") || "/";
}

export function isWaveCInternationalPath(normPath) {
  const normalized = normalizePolicyPath(normPath);
  const match = normalized.match(ALL_I18N_PATH_RE);
  if (!match) return false;
  return !ACTIVE_NON_EN_LOCALE_SET.has(match[1]);
}

export function getWaveDRedirectTarget(normPath) {
  const normalized = normalizePolicyPath(normPath);
  return WAVE_D_REDIRECTS[normalized] || null;
}

export function isLocaleIndexable(langCode) {
  return ACTIVE_INDEXABLE_LOCALES.includes(String(langCode || "").trim().toLowerCase());
}

export function getRouteIndexPolicy(normPath) {
  const normalized = normalizePolicyPath(normPath);

  const redirectTarget = WAVE_D_REDIRECTS[normalized] || null;
  if (redirectTarget) {
    return {
      path: normalized,
      tier: INDEX_TIERS.WAVE_D,
      indexable: false,
      inSitemap: false,
      robotsMeta: INDEX_ROBOTS_NOINDEX_FOLLOW,
      xRobotsTag: INDEX_ROBOTS_NOINDEX_FOLLOW,
      redirectTarget
    };
  }

  if (WAVE_A_INDEXABLE_SET.has(normalized)) {
    return {
      path: normalized,
      tier: INDEX_TIERS.WAVE_A,
      indexable: true,
      inSitemap: true,
      robotsMeta: INDEX_ROBOTS_ALLOW,
      xRobotsTag: null,
      redirectTarget: null
    };
  }

  if (isWaveCInternationalPath(normalized)) {
    return {
      path: normalized,
      tier: INDEX_TIERS.WAVE_C,
      indexable: false,
      inSitemap: false,
      robotsMeta: INDEX_ROBOTS_NOINDEX_FOLLOW,
      xRobotsTag: INDEX_ROBOTS_NOINDEX_FOLLOW,
      redirectTarget: null
    };
  }

  return {
    path: normalized,
    tier: INDEX_TIERS.WAVE_B,
    indexable: false,
    inSitemap: false,
    robotsMeta: INDEX_ROBOTS_NOINDEX_FOLLOW,
    xRobotsTag: INDEX_ROBOTS_NOINDEX_FOLLOW,
    redirectTarget: null
  };
}

export function isPathIndexable(normPath) {
  return getRouteIndexPolicy(normPath).indexable;
}
