# GOOtester SEO/GEO Rescue V2 — Operations & Re-Indexing Runbook

## 1. Strategic Indexation Tiering (`src/lib/seo_index_policy.js`)

GOOtester separates public routes into four deterministic indexation waves without deleting any user-facing pages:

- **Wave A (`62` canonical English URLs — `index, follow`, included in `/sitemap-index.xml`):**
  - `19` core pages (`/`, `/pricing`, `/how-it-works`, `/faq`, `/tools`, `/frameworks`, `/errors`, `/declarations`, `/compare`, `/sample-reports`, `/glossary`, `/benchmarks/google-play-closed-testing-2026`, `/methodology`, `/integrations`, `/blog`, `/support`, `/legal/terms`, `/legal/privacy`, `/legal/refund`)
  - `16` interactive free browser tools (`/tools/*`)
  - `6` core BOFU & comparison pages (`/google-play-12-testers`, `/production-access-rejection-recovery`, `/vibe-coding-android-publishing`, `/compare/best-google-play-closed-testing-services-2026`, `/compare/managed-testing-vs-test-for-test-exchange-apps`, `/compare/personal-account-closed-testing-vs-duns-organization`)
  - `12` flagship non-overlapping cornerstone blog posts (2 per each of the 6 engineering clusters)
  - `9` distinct error, framework, and declaration pages (non-overlapping with the 12 blog pillars)
- **Wave B (remaining English programmatic guides & topic hubs):** `200 OK` with `<meta name="robots" content="noindex, follow">` + `X-Robots-Tag: noindex, follow`, excluded from XML sitemaps until promoted.
- **Wave C (`75` translated i18n locale hubs & guides):** `200 OK` with `noindex, follow`, excluded from XML sitemaps and omitted from `<link rel="alternate" hreflang="...">` until promoted.
- **Wave D (`3` literal duplicate blog posts + `/legal/refunds`):** Permanent `301` redirect at the Edge (`src/worker.js`) to their canonical targets.

## 2. Post-Deploy Google Search Console (GSC) Checklist

1. Confirm **Security & Manual Actions → Manual Actions** shows `0` issues.
2. Under **Indexing → Sitemaps**:
   - Remove monolithic `https://gootester.com/sitemap.xml` if previously submitted.
   - Submit **only** `https://gootester.com/sitemap-index.xml` (6 non-empty child sitemaps, exact `62` Wave-A HTML URLs).
3. Verify `https://staging.gootester.com/robots.txt` returns `Disallow: /`, `https://staging.gootester.com/` returns `X-Robots-Tag: noindex, nofollow`, and `https://staging.gootester.com/sitemap-index.xml` returns `404`.
4. Run **URL Inspection** on the top 10 Wave-A pillar URLs only (`/`, `/pricing`, `/how-it-works`, `/tools`, `/faq`, `/benchmarks/google-play-closed-testing-2026`, `/methodology`, `/blog/google-play-12-testers-14-days-complete-guide`, `/blog/fix-google-play-closed-testing-item-not-found-404-error`, `/blog/fix-google-play-production-access-rejected-more-testing-required`).
5. Submit **only** the `62` Wave-A URLs to IndexNow (`https://api.indexnow.org/indexnow`) using verified key `7f4e9c2a1b8d463095e1c7a3d8b204f6`.

## 3. Wave B / Wave C Promotion Gate Criteria

Promote `10–15` curated URLs per week only when ALL four gates hold:
1. GSC Wave-A indexation ratio `>= 80%` (`>= 50/62` indexed) with steady impressions.
2. `0` Structured Data warnings or errors in GSC Enhancements.
3. `0` WRS hydration blanking frames, `0` CSP violations, and `0` SSR-vs-CSR parity regressions.
4. Editorial verification completed (zero raw markdown, canonical Google Group `gootester-community@googlegroups.com`, truthful retest/independent-approval disclosures, unique search intent, `<title>` `<= 60` chars).
