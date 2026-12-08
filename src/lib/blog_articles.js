/**
 * GOOtester V12 — Comprehensive SEO & GEO Engineering Blog Catalog (36 Long-Form Guides)
 * --------------------------------------------------------------------------------------
 * Single source of truth consumed by:
 * - Cloudflare Worker Edge SSR (`src/lib/seo_meta.js`) for pre-rendered semantic HTML inside `#root`,
 *   Schema.org `Blog` / `BlogPosting` / `FAQPage` / `BreadcrumbList` JSON-LD, `/sitemap.xml`,
 *   `/llms.txt`, and `/llms-full.txt`.
 * - Public JSON API (`/api/public/blog` & `/api/public/blog/:slug`).
 * - React 19 Frontend (`frontend/src/routes/public/BlogIndexPage.tsx` & `BlogPostPage.tsx`).
 */

import { CLUSTER_1_POLICY_ARTICLES } from "./blog/cluster_1_policy.js";
import { CLUSTER_2_TROUBLESHOOTING_ARTICLES } from "./blog/cluster_2_troubleshooting.js";
import { CLUSTER_3_REJECTION_ARTICLES } from "./blog/cluster_3_rejection.js";
import { CLUSTER_4_FRAMEWORKS_ARTICLES } from "./blog/cluster_4_frameworks.js";
import { CLUSTER_5_VITALS_QA_ARTICLES } from "./blog/cluster_5_vitals_qa.js";
import { CLUSTER_6_STRATEGY_ARTICLES } from "./blog/cluster_6_strategy.js";
import { CLUSTER_7_2026_UPDATES_ARTICLES } from "./blog/cluster_7_2026_updates.js";
import { CLUSTER_8_ADVANCED_BUILDS_ARTICLES } from "./blog/cluster_8_advanced_builds.js";
import { CLUSTER_9_POST_LAUNCH_ARTICLES } from "./blog/cluster_9_post_launch.js";
import { CLUSTER_10_2027_POLICY_ANXIETY_ARTICLES } from "./blog/cluster_10_2027_policy_anxiety.js";
import { CLUSTER_11_SCALE_TRANSFERS_AI_ARTICLES } from "./blog/cluster_11_scale_transfers_ai.js";
import { CLUSTER_12_2027_VERIFICATION_DECLARATIONS_ARTICLES } from "./blog/cluster_12_2027_verification_declarations.js";
import { CLUSTER_13_GLOBAL_MARKETS_MONETIZATION_ARTICLES } from "./blog/cluster_13_global_markets_monetization.js";
import { CLUSTER_14_COMPETITOR_ALTERNATIVES_BOFU_ARTICLES } from "./blog/cluster_14_competitor_alternatives_bofu.js";
import { CLUSTER_15_NOCODE_BUILDERS_PLAYBOOKS_ARTICLES } from "./blog/cluster_15_nocode_builders_playbooks.js";
import { CLUSTER_16_2026_2027_PLAY_POLICY_FIXES_ARTICLES } from "./blog/cluster_16_2026_2027_play_policy_fixes.js";
import { CLUSTER_17_REVIEW_QUEUES_AND_APPEALS_ARTICLES } from "./blog/cluster_17_review_queues_and_appeals.js";
import { CLUSTER_18_MONETIZATION_STORE_STRATEGY_ARTICLES } from "./blog/cluster_18_monetization_store_strategy.js";
import { CLUSTER_19_DEVICE_COMPATIBILITY_AND_AGENCY_QA_ARTICLES } from "./blog/cluster_19_device_compatibility_and_agency_qa.js";

export const BLOG_CATEGORIES = Object.freeze([
  Object.freeze({
    id: "policy-compliance",
    label: "Play Console Policy & Compliance",
    shortLabel: "Policy & 12-Tester Rule",
    description:
      "Deep dives into Google Play's 12-tester / 14-day closed testing rule (formerly 20 testers), personal vs. D-U-N-S organization accounts, track eligibility, and the 14-consecutive-day opt-in clock."
  }),
  Object.freeze({
    id: "play-console-troubleshooting",
    label: "Play Console Setup & Error Troubleshooting",
    shortLabel: "Setup & 404 Errors",
    description:
      "Step-by-step diagnostics for 'Item not found' / opt-in URL HTTP 404 errors, Google Groups vs. CSV email lists, Publishing Overview traps, country locks, and Play App Signing."
  }),
  Object.freeze({
    id: "rejection-recovery",
    label: "Production Access & Rejection Recovery",
    shortLabel: "Rejection Recovery",
    description:
      "Forensic recovery playbooks for 'More testing required' rejections, templates for Google's 3 mandatory Production Access prompts, engagement telemetry, and iterative release schedules."
  }),
  Object.freeze({
    id: "frameworks-vibe-coding",
    label: "Indie Frameworks, Vibe Coding & CI/CD",
    shortLabel: "Frameworks & Vibe Coding",
    description:
      "Build and release guides for Google AI Studio, Cursor, Claude Code, Expo (React Native), Flutter, Capacitor, Unity/Godot, and GitHub Actions CI/CD release sync."
  }),
  Object.freeze({
    id: "android-vitals-qa",
    label: "Physical-Device QA & Android Vitals",
    shortLabel: "Android Vitals & ADB QA",
    description:
      "Why human opt-ins and physical-device ADB QA must stay separate, Android Vitals crash/ANR thresholds, Pre-Launch Reports, Android 15 (API 35) 16 KB page alignment, and RAM PSS profiling."
  }),
  Object.freeze({
    id: "strategy-comparisons",
    label: "Testing Strategy, Comparisons & Security",
    shortLabel: "Strategy & Security",
    description:
      "Objective comparisons of free vs. paid tester channels, why P2P credit-exchange apps suffer Day-9 dropouts, avoiding device-farm account bans, and zero-credential Play Console security."
  })
]);

function countWordsInString(str) {
  if (!str || typeof str !== "string") return 0;
  const trimmed = str.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function computeArticleWordCount(article) {
  if (!article || typeof article !== "object") return 0;
  let total = 0;
  total += countWordsInString(article.title);
  total += countWordsInString(article.subtitle);
  total += countWordsInString(article.metaDescription);

  for (const t of article.keyTakeaways || []) {
    total += countWordsInString(t);
  }

  for (const sec of article.sections || []) {
    total += countWordsInString(sec.heading);
    for (const p of sec.paragraphs || []) {
      total += countWordsInString(p);
    }
    for (const b of sec.bullets || []) {
      total += countWordsInString(b);
    }
    for (const st of sec.numberedSteps || []) {
      total += countWordsInString(st.title);
      total += countWordsInString(st.detail);
    }
    if (sec.table) {
      total += countWordsInString(sec.table.caption);
      for (const h of sec.table.headers || []) total += countWordsInString(h);
      for (const row of sec.table.rows || []) {
        for (const cell of row || []) total += countWordsInString(cell);
      }
    }
    if (sec.codeBlock) {
      total += countWordsInString(sec.codeBlock.code);
    }
    if (sec.callout) {
      total += countWordsInString(sec.callout.title);
      total += countWordsInString(sec.callout.body);
    }
    for (const sub of sec.subsections || []) {
      total += countWordsInString(sub.subheading);
      for (const p of sub.paragraphs || []) total += countWordsInString(p);
      for (const b of sub.bullets || []) total += countWordsInString(b);
      if (sub.codeBlock) total += countWordsInString(sub.codeBlock.code);
      if (sub.callout) {
        total += countWordsInString(sub.callout.title);
        total += countWordsInString(sub.callout.body);
      }
    }
  }

  for (const c of article.checklist || []) {
    total += countWordsInString(c);
  }

  for (const f of article.faqs || []) {
    total += countWordsInString(f.question);
    total += countWordsInString(f.answer);
  }

  return total;
}

const RAW_ARTICLES = [
  ...CLUSTER_1_POLICY_ARTICLES,
  ...CLUSTER_2_TROUBLESHOOTING_ARTICLES,
  ...CLUSTER_3_REJECTION_ARTICLES,
  ...CLUSTER_4_FRAMEWORKS_ARTICLES,
  ...CLUSTER_5_VITALS_QA_ARTICLES,
  ...CLUSTER_6_STRATEGY_ARTICLES,
  ...CLUSTER_7_2026_UPDATES_ARTICLES,
  ...CLUSTER_8_ADVANCED_BUILDS_ARTICLES,
  ...CLUSTER_9_POST_LAUNCH_ARTICLES,
  ...CLUSTER_10_2027_POLICY_ANXIETY_ARTICLES,
  ...CLUSTER_11_SCALE_TRANSFERS_AI_ARTICLES,
  ...CLUSTER_12_2027_VERIFICATION_DECLARATIONS_ARTICLES,
  ...CLUSTER_13_GLOBAL_MARKETS_MONETIZATION_ARTICLES,
  ...CLUSTER_14_COMPETITOR_ALTERNATIVES_BOFU_ARTICLES,
  ...CLUSTER_15_NOCODE_BUILDERS_PLAYBOOKS_ARTICLES,
  ...CLUSTER_16_2026_2027_PLAY_POLICY_FIXES_ARTICLES,
  ...CLUSTER_17_REVIEW_QUEUES_AND_APPEALS_ARTICLES,
  ...CLUSTER_18_MONETIZATION_STORE_STRATEGY_ARTICLES,
  ...CLUSTER_19_DEVICE_COMPATIBILITY_AND_AGENCY_QA_ARTICLES
];

export const BLOG_ARTICLES = Object.freeze(
  RAW_ARTICLES.map((art, index) => {
    const wordCount = computeArticleWordCount(art);
    const readingTimeMinutes = Math.max(7, Math.round(wordCount / 180));
    return Object.freeze({
      ...art,
      guideNumber: index + 1,
      wordCount,
      readingTimeMinutes,
      canonicalPath: `/blog/${art.slug}`
    });
  })
);

export const BLOG_ARTICLES_BY_SLUG = Object.freeze(
  Object.fromEntries(BLOG_ARTICLES.map((art) => [art.slug, art]))
);

export function getBlogArticleBySlug(slug) {
  if (!slug || typeof slug !== "string") return null;
  const clean = slug.trim().toLowerCase().replace(/^\/+|\/+$/g, "");
  return BLOG_ARTICLES_BY_SLUG[clean] || null;
}

export function getRelatedBlogArticles(article, limit = 3) {
  if (!article) return [];
  const results = [];
  const seen = new Set([article.slug]);

  for (const relSlug of article.relatedSlugs || []) {
    const found = BLOG_ARTICLES_BY_SLUG[relSlug];
    if (found && !seen.has(found.slug)) {
      seen.add(found.slug);
      results.push(found);
      if (results.length >= limit) return results;
    }
  }

  for (const candidate of BLOG_ARTICLES) {
    if (candidate.category === article.category && !seen.has(candidate.slug)) {
      seen.add(candidate.slug);
      results.push(candidate);
      if (results.length >= limit) return results;
    }
  }

  for (const candidate of BLOG_ARTICLES) {
    if (!seen.has(candidate.slug)) {
      seen.add(candidate.slug);
      results.push(candidate);
      if (results.length >= limit) return results;
    }
  }

  return results;
}
