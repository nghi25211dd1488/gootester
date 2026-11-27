/**
 * GOOtester — Strategic Indexation Tiering Manifest (Wave A / B / C / D)
 * ----------------------------------------------------------------------
 * Single source of truth controlling:
 *  - `<meta name="robots">` and `X-Robots-Tag` headers on public HTML routes
 *  - XML Sitemap inclusion (`/sitemap-index.xml` and child sitemaps)
 *  - Reciprocal `hreflang` emission (zero `hreflang` links to `noindex` locales!)
 *  - Wave D `301 Permanent Redirect` duplicate consolidation
 *
 * ZERO routes are deleted: Wave B & Wave C routes stay `200 OK` for direct users
 * and interactive navigation while carrying `noindex, follow` until graduated.
 */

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
 * Only currently indexable locales may appear in `<link rel="alternate" hreflang="...">`.
 * Hold all 15 translated locales in Wave C until Wave A English authority stabilizes.
 */
export const ACTIVE_INDEXABLE_LOCALES = Object.freeze(["en"]);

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

export const WAVE_A_TOOL_PATHS = Object.freeze([
  "/tools/closed-testing-timeline-calculator",
  "/tools/do-i-need-12-testers-checker",
  "/tools/play-testing-link-validator",
  "/tools/production-access-questionnaire-builder",
  "/tools/release-notes-changelog-generator",
  "/tools/android-15-16kb-bundle-auditor",
  "/tools/google-play-privacy-policy-data-deletion-generator",
  "/tools/play-store-data-safety-sdk-mapper",
  "/tools/digital-asset-links-assetlinks-generator",
  "/tools/app-ads-txt-admob-validator",
  "/tools/closed-testing-cost-roi-calculator",
  "/tools/play-store-metadata-character-policy-checker",
  "/tools/google-play-pre-submission-readiness-audit",
  "/tools/android-developer-verification-2027-checker",
  "/tools/play-console-app-content-declaration-finder",
  "/tools/aab-version-code-abi-scheme-calculator"
]);

export const WAVE_A_BOFU_COMPARE_PATHS = Object.freeze([
  "/google-play-12-testers",
  "/production-access-rejection-recovery",
  "/vibe-coding-android-publishing",
  "/compare/best-google-play-closed-testing-services-2026",
  "/compare/managed-testing-vs-test-for-test-exchange-apps",
  "/compare/personal-account-closed-testing-vs-duns-organization"
]);

/**
 * 12 Flagship non-overlapping cornerstone blog posts (2 per each of the 6 clusters).
 */
export const WAVE_A_BLOG_PATHS = Object.freeze([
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
 * 9 Highest-demand distinct error, framework & declaration pages
 * (zero intent overlap with the 12 flagship blog pillars).
 */
export const WAVE_A_SPECIALIST_PATHS = Object.freeze([
  "/errors/testers-opted-in-count-stuck-at-zero",
  "/errors/closed-testing-days-counter-not-updating",
  "/errors/unverified-developer-install-blocked-brazil-indonesia-thailand",
  "/frameworks/google-ai-studio",
  "/frameworks/replit-agent-android",
  "/frameworks/kotlin-jetpack-compose",
  "/declarations/health-apps-declaration",
  "/declarations/ai-generated-content-policy",
  "/declarations/child-safety-standards-csae"
]);

export const WAVE_A_INDEXABLE_PATHS = Object.freeze([
  ...WAVE_A_CORE_PATHS,
  ...WAVE_A_TOOL_PATHS,
  ...WAVE_A_BOFU_COMPARE_PATHS,
  ...WAVE_A_BLOG_PATHS,
  ...WAVE_A_SPECIALIST_PATHS
]);

export const WAVE_A_INDEXABLE_SET = new Set(WAVE_A_INDEXABLE_PATHS);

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

const WAVE_C_I18N_PATH_RE = /^\/(vi|pt|es|id|tr|ko|ja|de|fr|hi|pl|it|nl|th|zh)(?:\/guides\/[a-z0-9-]+)?$/;

function normalizePolicyPath(rawPath) {
  const s = String(rawPath || "/").trim();
  if (!s || s === "/" || s === "/index.html") return "/";
  return s.replace(/\/+$/, "") || "/";
}

export function isWaveCInternationalPath(normPath) {
  return WAVE_C_I18N_PATH_RE.test(normalizePolicyPath(normPath));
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

  if (WAVE_C_I18N_PATH_RE.test(normalized)) {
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
