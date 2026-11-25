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

export const CANONICAL_PUBLIC_ORIGIN = "https://gootester.com";
export const CANONICAL_DASHBOARD_ORIGIN = "https://dashboard.gootester.com";
export const CANONICAL_ADMIN_ORIGIN = "https://admin.gootester.com";
export const DEFAULT_GSC_VERIFICATION_TOKEN = "ytrMS-apUyXuT6sQHMmQWT1U1WMI53W-5wmYw-_V1sI";
export const INDEXNOW_KEY = "b9b454f39965498792688a516d56e802";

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
  return {
    host,
    isMainPublicHost: host === "gootester.com",
    isWwwHost: host === "www.gootester.com" || host === "www.totentung.tech",
    isDashboardHost: host === "dashboard.gootester.com",
    isAdminHost: host === "admin.gootester.com",
    isLegacyProductionHost: host === "totentung.tech" || host === "gootester.totentung.tech",
    isGootesterFamily:
      host === "gootester.com" ||
      host === "www.gootester.com" ||
      host === "dashboard.gootester.com" ||
      host === "admin.gootester.com"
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
    title: "Google Play Closed Testing & Android Release Engineering Blog (36 In-Depth Guides) — GOOtester",
    description:
      "36 comprehensive engineering guides on Google Play's 12-tester / 14-day closed testing rule, fixing 'Item not found' 404 opt-in errors, Production Access rejection recovery, physical-device ADB QA, and shipping Expo, Flutter, Capacitor, and AI Studio apps.",
    canonicalPath: "/blog",
    ogType: "website",
    changefreq: "daily",
    priority: "0.95"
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

  if (normalized.startsWith("/blog/")) {
    const slug = normalized.slice("/blog/".length);
    const article = getBlogArticleBySlug(slug);
    if (article && !noIndex) {
      return {
        title: article.metaTitle || `${article.title} — GOOtester`,
        description: article.metaDescription || article.subtitle,
        canonicalPath: `/blog/${article.slug}`,
        ogType: "article",
        ogImagePath: article.heroImage?.src || "/assets/brand/og-card.svg",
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
    logo: `${base}/assets/brand/favicon.svg`,
    email: "support@gootester.com",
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
          "@type": "SoftwareApplication",
          "@id": `${base}/#software`,
          name: "GOOtester Developer Console & Android Closed Testing Platform",
          applicationCategory: "DeveloperApplication",
          operatingSystem: "Android, Web",
          url: `${base}/`,
          provider: { "@id": `${base}/#organization` },
          featureList: [
            "12 to 25 real consented human testers for Google Play 14-day closed testing",
            "Smart config importer for Gradle, AndroidManifest.xml, Expo app.json, Capacitor, and Flutter",
            "Separate automated physical-device Android ADB QA (RAM PSS, Jank %, Crash/ANR)",
            "Scoped CI/CD Release API Bridge (/api/v1/ci/release)",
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
          availableLanguage: ["en", "vi"],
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
          mainEntity: GEO_FAQ_ENTITIES.slice(0, 5).map((item) => ({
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
            image: `${base}${art.heroImage?.src || "/assets/brand/og-card.svg"}`,
            author: {
              "@type": "Organization",
              name: art.author?.name || "GOOtester Android Release Engineering"
            }
          }))
        }
      ]
    };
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
            { "@type": "ListItem", position: 3, name: article.title, item: articleUrl }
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
            `${base}${article.heroImage?.src || "/assets/brand/og-card.svg"}`,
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
        `<article class="gt-plan-card"><img src="${escapeHtml(r.heroImage.src)}" alt="${escapeHtml(r.heroImage.alt)}" width="800" height="450" loading="lazy" class="gt-blog-card-img" /><h3 class="gt-card-title"><a href="${pub}/blog/${escapeHtml(r.slug)}">${escapeHtml(r.title)}</a></h3><p class="gt-small gt-muted">${escapeHtml(r.subtitle)}</p></article>`
    )
    .join("\n");

  return [
    `<section class="gt-public-hero"><div class="gt-container-public gt-stack-lg">`,
    `  <nav aria-label="Breadcrumb" class="gt-blog-breadcrumb"><a href="${pub}/">Home</a> / <a href="${pub}/blog">Engineering Blog</a> / <span>${escapeHtml(article.categoryLabel)}</span> / <span>Guide #${String(article.guideNumber).padStart(2, "0")}</span></nav>`,
    `  <header class="gt-blog-post-header gt-stack-md">`,
    `    <p class="gt-small gt-muted">Guide #${String(article.guideNumber).padStart(2, "0")} · ${escapeHtml(article.categoryLabel)} · ${article.readingTimeMinutes} min read · ${article.wordCount} words · Verified ${escapeHtml(article.updatedAt)}</p>`,
    `    <h1 class="gt-page-title gt-blog-h1">${escapeHtml(article.title)}</h1>`,
    `    <p class="gt-hero-sub">${escapeHtml(article.subtitle)}</p>`,
    `    <p class="gt-small">By <strong>${escapeHtml(article.author?.name || "GOOtester Android Release Engineering")}</strong> (${escapeHtml(article.author?.role || "Play Console Operations")})</p>`,
    `  </header>`,
    `  <figure class="gt-blog-figure"><img src="${escapeHtml(article.heroImage.src)}" alt="${escapeHtml(article.heroImage.alt)}" width="800" height="450" class="gt-blog-hero-img" /><figcaption class="gt-blog-figcaption">${escapeHtml(article.heroImage.caption)}</figcaption></figure>`,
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
  const blogArticle = normalized.startsWith("/blog/")
    ? getBlogArticleBySlug(normalized.slice("/blog/".length))
    : null;
  const seo = PUBLIC_ROUTE_SEO[normalized];
  if (!seo && !blogArticle) return "";

  const pub = String(publicOrigin || CANONICAL_PUBLIC_ORIGIN).replace(/\/+$/, "");
  const dash = String(dashboardOrigin || CANONICAL_DASHBOARD_ORIGIN).replace(/\/+$/, "");

  const navHtml = [
    `<header class="gt-public-header">`,
    `  <div class="gt-container-public gt-public-header__inner">`,
    `    <a href="${pub}/"><strong>GOOtester</strong></a>`,
    `    <nav class="gt-public-nav" aria-label="Primary">`,
    `      <a href="${pub}/how-it-works" class="gt-public-nav__link">How It Works</a>`,
    `      <a href="${pub}/pricing" class="gt-public-nav__link">Pricing</a>`,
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
    `      <a href="${pub}/blog">Engineering Blog (36 Guides)</a> · `,
    `      <a href="${pub}/faq">FAQ &amp; Rejection Recovery</a> · `,
    `      <a href="${pub}/support">Support</a> · `,
    `      <a href="${pub}/legal/terms">Terms of Service</a> · `,
    `      <a href="${pub}/legal/privacy">Privacy Policy</a> · `,
    `      <a href="${pub}/legal/refund">Retest &amp; Refund Policy</a> · `,
    `      <a href="${pub}/llms.txt">LLMs Context (llms.txt)</a>`,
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
    mainBody = [
      `<section class="gt-public-hero"><div class="gt-container-public">`,
      `  <p class="gt-hero-eyebrow">Per-app Google Play Closed Testing for Indie Android &amp; AI Studio / Vibe-Coded Apps</p>`,
      `  <h1 class="gt-hero-h1">You build the app. We handle the Google Play 12-tester, 14-day closed testing.</h1>`,
      `  <p class="gt-hero-sub">${escapeHtml(seo.description)}</p>`,
      `  <div class="gt-row"><a href="${dash}/register?plan=standard" class="gt-cta-link gt-cta-primary">Get started ($6–$20 / app)</a> <a href="${pub}/how-it-works" class="gt-cta-link gt-cta-secondary">See how it works</a></div>`,
      `</div></section>`,
      `<section class="gt-public-section"><div class="gt-container-public">`,
      `  <h2 class="gt-section-title">Why Independent Android Developers &amp; Vibe Coders Choose GOOtester</h2>`,
      `  <p class="gt-muted">Google Play requires personal developer accounts created after November 13, 2023 to complete a closed test with at least 12 testers continuously opted-in for 14 consecutive days (updated from the former 20-tester requirement in December 2024). GOOtester coordinates real consented human testers, keeps automated hardware QA strictly separate, and never asks for your Play Console login.</p>`,
      `  ${pricingCardsHtml}`,
      `</div></section>`,
      `<section class="gt-public-section"><div class="gt-container-public">`,
      `  <h2 class="gt-section-title">How 14-Day Google Play Closed Testing Works</h2>`,
      `  ${stepsHtml}`,
      `</div></section>`,
      `<section class="gt-public-section"><div class="gt-container-public">`,
      `  <h2 class="gt-section-title">Frequently Asked Questions &amp; Rejection Recovery</h2>`,
      `  ${faqListHtml}`,
      `</div></section>`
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
  } else if (blogArticle) {
    mainBody = renderPrerenderedBlogArticleHtml(blogArticle, { pub, dash });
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
  const ogImageUrl = `${publicOrigin}${seo.ogImagePath || "/assets/brand/og-card.svg"}`;
  const gscToken = String(env?.GSC_VERIFICATION_TOKEN || DEFAULT_GSC_VERIFICATION_TOKEN).trim();

  const safeTitle = escapeHtml(seo.title);
  const safeDesc = escapeHtml(seo.description);
  const safeOgType = escapeHtml(seo.ogType || "website");
  const safeOgImage = escapeHtml(ogImageUrl);

  let transformed = html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`)
    .replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i, `<meta name="description" content="${safeDesc}" />`)
    .replace(/<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:title" content="${safeTitle}" />`)
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:description" content="${safeDesc}" />`
    )
    .replace(/<meta\s+property="og:type"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:type" content="${safeOgType}" />`)
    .replace(/<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:image" content="${safeOgImage}" />`);

  const extraTags = [];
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
    extraTags.push(`    <link rel="alternate" hreflang="en" href="${safeCanonical}" />`);
    extraTags.push(`    <link rel="alternate" hreflang="x-default" href="${safeCanonical}" />`);
    extraTags.push(`    <link rel="alternate" type="text/plain" title="LLMs Context" href="${escapeHtml(publicOrigin)}/llms.txt" />`);
    extraTags.push(`    <meta property="og:url" content="${safeCanonical}" />`);
  }

  extraTags.push(`    <meta property="og:site_name" content="GOOtester" />`);
  extraTags.push(`    <meta property="og:locale" content="en_US" />`);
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
      `    <link rel="preload" as="image" href="/assets/brand/hero-phone-checklist.svg" type="image/svg+xml" />`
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

  if (!effectiveNoIndex && transformed.includes('<div id="root"></div>')) {
    const prerenderedBody = buildPrerenderedBodyHtml(normPath, { publicOrigin, dashboardOrigin });
    if (prerenderedBody) {
      transformed = transformed.replace('<div id="root"></div>', `<div id="root">${prerenderedBody}</div>`);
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
    "## Core Public Pages",
    `- [Home — Google Play Closed Testing Coordination](${pub}/): Overview of 12-tester / 14-day workflow, pricing, and evidence transparency.`,
    `- [Per-App Pricing & Live Tester Capacity](${pub}/pricing): Live USD pricing ($6 Basic, $12 Standard, $20 Premium) and real-time consented human tester supply.`,
    `- [How 14-Day Closed Testing Works & Bundle Guide](${pub}/how-it-works): 6-step process plus build guides for Google AI Studio, Capacitor, Expo, Flutter, and Gradle.`,
    `- [Engineering Blog — 36 Google Play Closed Testing & Android QA Guides](${pub}/blog): Complete technical library covering Play Console policy, opt-in 404 troubleshooting, rejection recovery, frameworks, and Android Vitals.`,
    `- [FAQ & Production Access Rejection Recovery](${pub}/faq): Answers on 12 vs 20 testers, fixing 'Testers were not engaged' rejections, and Play Console opt-in URL 404 troubleshooting.`,
    `- [Developer Support](${pub}/support): Direct operational help (support@gootester.com).`,
    `- [Full LLM Technical Context](${pub}/llms-full.txt): Complete workflow, Production Access questionnaire guide, CI API specifications, and policy reference.`,
    "",
    "## Engineering Blog Guides (36 Deep Technical Articles)",
    ...BLOG_ARTICLES.map(
      (art) =>
        `- [Guide #${String(art.guideNumber).padStart(2, "0")}: ${art.title}](${pub}/blog/${art.slug}): ${art.metaDescription || art.subtitle}`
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
    "",
    `Sitemap: ${base}/sitemap.xml`,
    `# LLMs Context: ${base}/llms.txt`,
    `# LLMs Full Context: ${base}/llms-full.txt`,
    ""
  ].join("\n");
}

export function buildSitemapXml({ publicOrigin = CANONICAL_PUBLIC_ORIGIN, lastmod = "2026-11-25" } = {}) {
  const base = String(publicOrigin || CANONICAL_PUBLIC_ORIGIN).replace(/\/+$/, "");
  const routeEntries = Object.values(PUBLIC_ROUTE_SEO).map((item) => {
    const loc = `${base}${item.canonicalPath === "/" ? "/" : item.canonicalPath}`;
    return [
      "  <url>",
      `    <loc>${escapeHtml(loc)}</loc>`,
      `    <lastmod>${escapeHtml(lastmod)}</lastmod>`,
      `    <changefreq>${escapeHtml(item.changefreq || "weekly")}</changefreq>`,
      `    <priority>${escapeHtml(item.priority || "0.8")}</priority>`,
      "  </url>"
    ].join("\n");
  });

  const blogEntries = BLOG_ARTICLES.map((art) =>
    [
      "  <url>",
      `    <loc>${escapeHtml(`${base}/blog/${art.slug}`)}</loc>`,
      `    <lastmod>${escapeHtml(art.updatedAt || lastmod)}</lastmod>`,
      "    <changefreq>weekly</changefreq>",
      "    <priority>0.85</priority>",
      "  </url>"
    ].join("\n")
  );

  const geoEntries = [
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

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...routeEntries,
    ...blogEntries,
    ...geoEntries,
    "</urlset>",
    ""
  ].join("\n");
}
