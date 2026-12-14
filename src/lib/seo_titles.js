/**
 * GOOtester — Canonical SEO Titles, Descriptions & Shared Brand Constants
 * -----------------------------------------------------------------------
 * Single lightweight source of truth shared by Cloudflare Worker Edge SSR
 * (`src/lib/seo_meta.js`) and React 19 (`frontend/src/components/PublicShell.tsx`
 * & public routes) so SSR and CSR metadata never diverge.
 *
 * All core/hub titles target 50–60 chars; all core/hub descriptions target 135–155 chars.
 */

export const CANONICAL_PUBLIC_ORIGIN = "https://gootester.com";
export const CANONICAL_GOOGLE_GROUP = "gootester-community@googlegroups.com";
export const EDITORIAL_TEAM_NAME = "GOOtester Engineering & QA Editorial Team";
export const EDITORIAL_TEAM_URL = "https://gootester.com/methodology#editorial-team";

export const CORE_ROUTE_SEO = Object.freeze({
  "/": Object.freeze({
    title: "GOOtester: Google Play Closed Testing (12 Testers, 14 Days)",
    description:
      "One-time per-app Google Play closed testing ($6–$20) with 12–25 real testers for 14+ days, separate physical-device ADB QA, and audit-ready reports.",
    canonicalPath: "/",
    ogType: "website",
    ogImagePath: "/assets/og/og-home.png",
    markdownMirrorPath: "/index.md",
    lastmod: "2026-12-15"
  }),
  "/pricing": Object.freeze({
    title: "Google Play Closed Testing Pricing ($6–$20/App) — GOOtester",
    description:
      "One-time USD pricing per Android app: $6 Basic (12 testers/14d), $12 Standard (15 testers/16d), and $20 Premium (25 testers/24d). Zero subscriptions.",
    canonicalPath: "/pricing",
    ogType: "website",
    ogImagePath: "/assets/og/og-pricing.png",
    markdownMirrorPath: "/pricing.md",
    lastmod: "2026-12-15"
  }),
  "/how-it-works": Object.freeze({
    title: "How 14-Day Google Play Closed Testing Works — GOOtester",
    description:
      "Step-by-step workflow for indie Android developers: add our Google Group to Play Console, verify setup, track 14 consecutive opt-in days, and apply.",
    canonicalPath: "/how-it-works",
    ogType: "article",
    ogImagePath: "/assets/og/og-how-it-works.png",
    markdownMirrorPath: "/how-it-works.md",
    lastmod: "2026-12-15"
  }),
  "/faq": Object.freeze({
    title: "Google Play 12-Tester Closed Testing FAQ — GOOtester",
    description:
      "Honest answers on Google Play's 12-tester, 14-day rule, fixing More testing required rejections, HTTP 404 opt-in links, ADB QA, and retest policy.",
    canonicalPath: "/faq",
    ogType: "website",
    ogImagePath: "/assets/og/og-home.png",
    markdownMirrorPath: "/faq.md",
    lastmod: "2026-12-15"
  }),
  "/blog": Object.freeze({
    title: "Android Release & Play Closed Testing Blog — GOOtester",
    description:
      "In-depth Android release guides on Google Play's 12-tester rule, opt-in 404 errors, Production Access rejection recovery, API 35/36, and ADB QA.",
    canonicalPath: "/blog",
    ogType: "website",
    ogImagePath: "/assets/og/og-blog-policy.png",
    markdownMirrorPath: "/blog.md",
    lastmod: "2026-12-15"
  }),
  "/tools": Object.freeze({
    title: "16 Free Google Play Closed Testing Tools — GOOtester",
    description:
      "16 free browser tools for Android developers: 14-day timeline calculator, readiness audit, 2027 verification checker, 16 KB auditor, and SDK mapper.",
    canonicalPath: "/tools",
    ogType: "website",
    ogImagePath: "/assets/og/og-tools.png",
    markdownMirrorPath: "/tools.md",
    lastmod: "2026-12-15"
  }),
  "/compare": Object.freeze({
    title: "Google Play Closed Testing Options Compared — GOOtester",
    description:
      "Objective matrices comparing $6–$20 managed Google Play closed testing against P2P swap apps, Reddit groups, Fiverr gigs, and D-U-N-S accounts.",
    canonicalPath: "/compare",
    ogType: "website",
    ogImagePath: "/assets/og/og-compare.png",
    markdownMirrorPath: "/compare.md",
    lastmod: "2026-12-15"
  }),
  "/sample-reports": Object.freeze({
    title: "Sample Closed Testing & ADB QA Reports — GOOtester",
    description:
      "Inspect reference deliverable blueprints separating 14-day human opt-in continuity, versioned feedback logs, physical-device ADB QA, and drafts.",
    canonicalPath: "/sample-reports",
    ogType: "website",
    ogImagePath: "/assets/og/og-sample-reports.png",
    markdownMirrorPath: "/sample-reports.md",
    lastmod: "2026-12-15"
  }),
  "/glossary": Object.freeze({
    title: "Google Play Closed Testing & Vitals Glossary — GOOtester",
    description:
      "Technical definitions for Google Play's 12-tester rule, opt-in continuity, Publishing Overview, Play App Signing, Android Vitals, and 16 KB pages.",
    canonicalPath: "/glossary",
    ogType: "website",
    ogImagePath: "/assets/og/og-glossary.png",
    markdownMirrorPath: "/glossary.md",
    lastmod: "2026-12-15"
  }),
  "/frameworks": Object.freeze({
    title: "Android .aab Closed Testing by Framework — GOOtester",
    description:
      "Signed Android App Bundle (.aab) closed testing playbooks for Flutter, Expo, React Native, Kotlin Compose, Unity, Godot, Capacitor, and AI builders.",
    canonicalPath: "/frameworks",
    ogType: "website",
    ogImagePath: "/assets/og/og-blog-frameworks.png",
    markdownMirrorPath: "/frameworks.md",
    lastmod: "2026-12-15"
  }),
  "/errors": Object.freeze({
    title: "Google Play Console Closed Testing Error Fixes — GOOtester",
    description:
      "Root-cause fixes for Play Console closed testing errors: 0 opted-in testers, Item Not Found 404, stuck 14-day counters, 16 KB alignment, and rejects.",
    canonicalPath: "/errors",
    ogType: "website",
    ogImagePath: "/assets/og/og-blog-troubleshooting.png",
    markdownMirrorPath: "/errors.md",
    lastmod: "2026-12-15"
  }),
  "/declarations": Object.freeze({
    title: "Google Play App Content Declarations Guide — GOOtester",
    description:
      "Step-by-step walkthroughs for mandatory Google Play App Content forms: Health apps, CSAE Child Safety, AI content, Data Safety, AD_ID, and FGS.",
    canonicalPath: "/declarations",
    ogType: "website",
    ogImagePath: "/assets/og/og-blog-policy.png",
    markdownMirrorPath: "/declarations.md",
    lastmod: "2026-12-15"
  }),
  "/benchmarks/google-play-closed-testing-2026": Object.freeze({
    title: "2026 Play Closed Testing Survival Benchmarks — GOOtester",
    description:
      "Binomial cohort survival math (12 vs 15 vs 25 testers) and official Android Vitals crash/ANR thresholds for 14-day Google Play closed testing.",
    canonicalPath: "/benchmarks/google-play-closed-testing-2026",
    ogType: "article",
    ogImagePath: "/assets/og/og-sample-reports.png",
    markdownMirrorPath: "/benchmarks/google-play-closed-testing-2026.md",
    lastmod: "2026-12-15"
  }),
  "/methodology": Object.freeze({
    title: "Evidence Provenance & Testing Methodology — GOOtester",
    description:
      "How GOOtester separates consented human testers from physical-device ADB QA, isolates Play Console credentials, and audits every technical guide.",
    canonicalPath: "/methodology",
    ogType: "website",
    ogImagePath: "/assets/og/og-sample-reports.png",
    markdownMirrorPath: "/methodology.md",
    lastmod: "2026-12-15"
  }),
  "/integrations": Object.freeze({
    title: "GitHub Action & CI/CD Closed Testing Sync — GOOtester",
    description:
      "Automate Android .aab release tracking and SHA-256 checksum sync during 14-day closed testing via GitHub Actions, Fastlane, EAS Build, or REST API.",
    canonicalPath: "/integrations",
    ogType: "website",
    ogImagePath: "/assets/og/og-tools.png",
    markdownMirrorPath: "/integrations.md",
    lastmod: "2026-12-15"
  }),
  "/support": Object.freeze({
    title: "Google Play Closed Testing Support Center — GOOtester",
    description:
      "Contact GOOtester support for Play Console Google Group setup, opt-in URL 404 diagnostics, billing verification, or active 14-day campaign help.",
    canonicalPath: "/support",
    ogType: "website",
    ogImagePath: "/assets/og/og-home.png",
    markdownMirrorPath: "/support.md",
    lastmod: "2026-12-15"
  }),
  "/legal/terms": Object.freeze({
    title: "Terms of Service & Closed Testing Scope — GOOtester",
    description:
      "Service scope, developer obligations, zero-credential boundaries, and independent Google Play Production Access review disclosures for GOOtester.",
    canonicalPath: "/legal/terms",
    ogType: "website",
    ogImagePath: "/assets/og/og-home.png",
    markdownMirrorPath: "/legal/terms.md",
    lastmod: "2026-12-15"
  }),
  "/legal/privacy": Object.freeze({
    title: "Privacy Policy & Tester Data Protection — GOOtester",
    description:
      "How GOOtester collects, minimizes, encrypts, and retains developer account data, consented tester opt-in logs, and payment webhook records.",
    canonicalPath: "/legal/privacy",
    ogType: "website",
    ogImagePath: "/assets/og/og-home.png",
    markdownMirrorPath: "/legal/privacy.md",
    lastmod: "2026-12-15"
  }),
  "/legal/refund": Object.freeze({
    title: "Retest & Refund Policy for Closed Testing — GOOtester",
    description:
      "Clear rules for pre-recruitment refunds and complimentary retest eligibility when Google Play requests an additional 14-day closed testing cycle.",
    canonicalPath: "/legal/refund",
    ogType: "website",
    ogImagePath: "/assets/og/og-home.png",
    markdownMirrorPath: "/legal/refund.md",
    lastmod: "2026-12-15"
  })
});

export const BLOG_TOPIC_SEO = Object.freeze({
  "policy-compliance": Object.freeze({
    title: "Google Play 12-Tester Policy & Compliance — GOOtester",
    description:
      "Guides on Google Play's 12-tester, 14-day closed testing mandate, personal vs. D-U-N-S organization accounts, opt-in continuity, and verification."
  }),
  "play-console-troubleshooting": Object.freeze({
    title: "Play Console Setup & 404 Troubleshooting — GOOtester",
    description:
      "Diagnostic fixes for Play Console Item Not Found 404 opt-in links, Google Groups permissions, Publishing Overview traps, and upload key errors."
  }),
  "rejection-recovery": Object.freeze({
    title: "Play Production Access Rejection Recovery — GOOtester",
    description:
      "Recovery playbooks for More testing required rejections, answering Google Play's 3 Production Access questions, engagement signals, and re-applying."
  }),
  "frameworks-vibe-coding": Object.freeze({
    title: "Android Frameworks & Vibe-Coding Guides — GOOtester",
    description:
      "Android App Bundle (.aab) release and closed testing playbooks for Expo, Flutter, Capacitor, Unity, Godot, Google AI Studio, and GitHub Actions."
  }),
  "android-vitals-qa": Object.freeze({
    title: "Android Vitals, 16 KB Pages & Device QA — GOOtester",
    description:
      "Physical-device ADB QA guides covering Android Vitals crash/ANR caps, Pre-Launch Reports, API 35/36 16 KB page alignment, and RAM PSS profiling."
  }),
  "strategy-comparisons": Object.freeze({
    title: "Closed Testing Strategy & Safety Guides — GOOtester",
    description:
      "Objective comparisons of managed testing vs. P2P swap apps and device farms, Day-9 dropout math, and zero-credential Play Console security rules."
  })
});

export const PUBLIC_PAGE_TITLES = Object.freeze({
  ...Object.fromEntries(Object.entries(CORE_ROUTE_SEO).map(([path, meta]) => [path, meta.title])),
  "/legal/refunds": CORE_ROUTE_SEO["/legal/refund"].title
});

export const PUBLIC_PAGE_DESCRIPTIONS = Object.freeze({
  ...Object.fromEntries(Object.entries(CORE_ROUTE_SEO).map(([path, meta]) => [path, meta.description])),
  "/legal/refunds": CORE_ROUTE_SEO["/legal/refund"].description
});

export function getCoreRouteSeo(pathname) {
  const normalized = pathname === "/index.html" ? "/" : String(pathname || "/").replace(/\/+$/, "") || "/";
  if (normalized === "/legal/refunds") return CORE_ROUTE_SEO["/legal/refund"];
  return CORE_ROUTE_SEO[normalized] || null;
}

/**
 * Strips any dangling unbalanced opening parenthesis and trailing punctuation.
 */
function cleanTrailingFragment(str) {
  let out = String(str || "")
    .replace(/[\s,.;:|\-–—(/&+]+$/g, "")
    .replace(/\s+(?:and|or|for|with|to|of|in|on|the|a|an|vs\.?)$/i, "")
    .replace(/[\s,.;:|\-–—(/&+]+$/g, "")
    .trim();

  const openParens = (out.match(/\(/g) || []).length;
  const closeParens = (out.match(/\)/g) || []).length;
  if (openParens > closeParens) {
    out = out.replace(/\s*\([^)]*$/, "").replace(/[\s,.;:|\-–—/&+]+$/g, "").trim();
  }
  return out;
}

/**
 * Formats detail page titles cleanly to <= maxChars (default 60) on word boundaries
 * with a consistent " — GOOtester" brand suffix and zero mid-word or unclosed-paren cuts.
 */
export function formatDetailSeoTitle(rawTitle, { suffix = " — GOOtester", maxChars = 60 } = {}) {
  const cleanSuffix = String(suffix || "");
  const cleaned = String(rawTitle || "")
    .replace(/\s*[—–|-]\s*GOOtester\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return `GOOtester`;

  const candidate = `${cleaned}${cleanSuffix}`;
  if (candidate.length <= maxChars) return candidate;

  const budget = Math.max(20, maxChars - cleanSuffix.length);

  // First try keeping the lead clause before a true clause separator (em-dash, spaced en-dash,
  // pipe, or non-error-code colon) — NEVER splitting inside price ranges like ($6–$20) or "ApiException: 10".
  const sepMatch = cleaned.match(/\s+(?:—|–|\|)\s+|:\s+(?!\d)/);
  if (sepMatch && typeof sepMatch.index === "number" && sepMatch.index > 0) {
    const leadClause = cleanTrailingFragment(cleaned.slice(0, sepMatch.index));
    if (leadClause.length >= 24 && leadClause.length <= budget) {
      return `${leadClause}${cleanSuffix}`;
    }
  }

  // Otherwise trim cleanly on a word boundary
  let slice = cleaned.slice(0, budget + 1);
  const lastSpace = slice.lastIndexOf(" ");
  if (lastSpace >= Math.floor(budget * 0.55)) {
    slice = slice.slice(0, lastSpace);
  } else {
    slice = cleaned.slice(0, budget);
  }

  slice = cleanTrailingFragment(slice);
  return `${slice}${cleanSuffix}`;
}

/**
 * Formats meta descriptions cleanly to <= maxChars (default 155) on word/sentence boundaries
 * with zero unclosed parentheses or dangling fragments.
 */
export function formatSeoDescription(rawDescription, { maxChars = 155 } = {}) {
  const cleaned = String(rawDescription || "")
    .replace(/\*\*/g, "")
    .replace(/`/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return CORE_ROUTE_SEO["/"].description;
  if (cleaned.length <= maxChars) return cleaned;

  const windowSlice = cleaned.slice(0, maxChars);
  // Prefer clean sentence boundary if >= 115 chars
  const lastPeriod = windowSlice.lastIndexOf(". ");
  if (lastPeriod >= 115) {
    const candidate = windowSlice.slice(0, lastPeriod + 1).trim();
    const openP = (candidate.match(/\(/g) || []).length;
    const closeP = (candidate.match(/\)/g) || []).length;
    if (openP === closeP) return candidate;
  }

  let cut = cleaned.slice(0, maxChars - 1);
  const lastSpace = cut.lastIndexOf(" ");
  if (lastSpace >= Math.floor(maxChars * 0.65)) {
    cut = cut.slice(0, lastSpace);
  }
  cut = cleanTrailingFragment(cut);
  return `${cut}.`;
}
