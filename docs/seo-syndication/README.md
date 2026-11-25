# GOOtester Zero-Cost Off-Page Entity & Canonical Syndication Kit

This directory contains **ready-to-publish Markdown articles with `canonical_url` frontmatter** engineered for **Dev.to**, **Hashnode**, **Medium (Import Story / Canonical Link)**, and **GitHub Discussions**.

## Why Canonical Syndication Accelerates Both Google SEO & AI/GEO Citations

1. **100% Link Equity Consolidation (`rel="canonical"`):** Dev.to, Hashnode, and Medium render `<link rel="canonical" href="https://gootester.com/...">` directly in `<head>` when `canonical_url` is set. Google attributes original authorship to `gootester.com` rather than penalizing duplicate content.
2. **Third-Party Domain Entity Grounding for LLMs (ChatGPT Search, Perplexity, Claude, Gemini):** Generative search engines weight multi-domain corroboration (`gootester.com` + `github.com` + `dev.to` + `hashnode.dev`) much higher than single-domain self-claims.
3. **High-Intent Developer Referral Traffic:** Indie Android developers actively search Dev.to and GitHub when debugging `ApiException: 10`, `Item not found` HTTP 404 opt-in errors, and `16 KB memory page sizes`.

---

## Publishing Checklist (15 Minutes Total · $0 Cost)

1. **GitHub Public Action Repository:**
   - Create a public repository `gootester-ci-release-action` on GitHub and push the contents of `integrations/github-action/`.
   - Add repository website URL `https://gootester.com` and topics: `android`, `google-play`, `closed-testing`, `github-actions`, `flutter`, `expo`, `react-native`.
2. **Dev.to & Hashnode:**
   - Paste each `.md` file below directly into Dev.to (`dev.to/new` — supports Jekyll/YAML frontmatter natively!) and Hashnode (`Article Settings -> Original Article URL`).
   - Space publications 1–2 days apart over 10 days for natural crawl velocity.
3. **Medium:**
   - Open `medium.com/p/import` and paste the canonical `https://gootester.com/...` URL, or paste the Markdown body and set **More settings → Advanced Settings → Customize Canonical Link** to the exact `canonical_url` in each file.

---

## Included Canonical Articles

| # | File | Target Canonical URL on `gootester.com` | Primary Search / AI Query |
| :- | :--- | :--- | :--- |
| 01 | `01-google-play-12-testers-14-days-2026-blueprint.md` | `https://gootester.com/blog/google-play-12-testers-14-days-complete-guide` | `google play 12 testers 14 days` |
| 02 | `02-fix-closed-testing-item-not-found-http-404.md` | `https://gootester.com/errors/item-not-found-testing-url` | `google play closed testing item not found 404` |
| 03 | `03-fix-google-signin-apiexception-10-sha1-play-signing.md` | `https://gootester.com/errors/google-sign-in-api-exception-10` | `ApiException: 10 DEVELOPER_ERROR closed testing` |
| 04 | `04-android-15-16kb-memory-page-sizes-ndk-r28-fix.md` | `https://gootester.com/errors/16kb-memory-page-size-not-supported` | `this app does not support 16 kb memory page sizes` |
| 05 | `05-vibe-coding-ai-studio-cursor-to-google-play-aab.md` | `https://gootester.com/frameworks/google-ai-studio` | `publish google ai studio cursor app to google play` |
