# GOOtester V13 — Baseline CI Failure Audit & Root-Cause Fix (`V13-201`)

## 1. Observed Baseline CI Failure
- **GitHub Actions Run:** `45689423417` (job `139470606751`) at baseline commit `c73a12725a44f8a835449389858a7106101cac4e`
- **Failing Test:** `SUBDOMAIN-3: SEO metadata, canonical tags, JSON-LD structured data, robots.txt, sitemap.xml & GSC verification tag`
- **Failure Location:** `test/subdomain_seo_oauth.test.mjs:474`
- **Failing Assertion:**
  ```js
  assert.ok(blogIndexHtml.includes("Google Play Closed Testing &amp; Android Release Engineering Hub"));
  ```

## 2. Local Reproduction on Clean Baseline (`c73a127`)
Executed `npm run test:seo` immediately after creating the clean git worktree anchored at `c73a127` (before running `npm run build`):
- `SUBDOMAIN-1`: PASS
- `SUBDOMAIN-2`: PASS
- `SUBDOMAIN-3`: **FAIL** (`AssertionError [ERR_ASSERTION]` at `test/subdomain_seo_oauth.test.mjs:474:12`).

## 3. Root-Cause Diagnosis (Genuine Edge SSR + CI Pipeline Defect — NOT a Bad Test)
Cross-checking `src/lib/seo_meta.js`, `frontend/src/routes/public/BlogIndexPage.tsx`, `src/worker.js`, `test/subdomain_seo_oauth.test.mjs`, and `.github/workflows/ci.yml` established the true public SEO contract and exposed **two compounding root causes**:

1. **True Public SEO Contract Confirmed:**
   - `frontend/src/routes/public/BlogIndexPage.tsx:70-73` renders `<h1>Google Play Closed Testing &amp; Android Release Engineering Hub</h1>`.
   - `src/lib/seo_meta.js:1880` (`buildPrerenderedBodyHtml`) emits `<h1 class="gt-hero-h1">Google Play Closed Testing &amp; Android Release Engineering Hub</h1>`.
   - Therefore, the test assertion at `test/subdomain_seo_oauth.test.mjs:474` was **100% accurate and valid** (zero mismatch with Wave-6 SEO copy in `e97b699`).

2. **Root Cause A — Missing Fallback Open Graph & Edge SSR Body Injection in `src/lib/seo_meta.js`:**
   - When `dist/v12b-app.html` does not exist (as on a clean checkout before `npm run build` or if SPA shell asset lookup falls back to `public/index.html`), `serveProtectedStaticHtml()` in `src/worker.js:410-413` falls back to `public/index.html`.
   - `public/index.html` (legacy V12-A landing page) has neither `<meta property="og:*" ...>` placeholders nor `<div id="root"></div>`.
   - Consequently, `injectSeoHead()` in `src/lib/seo_meta.js`:
     - Failed to insert `og:title`, `og:description`, `og:type`, and `og:image` tags when absent (because `.replace(...)` was a no-op).
     - Skipped `buildPrerenderedBodyHtml()` completely because `transformed.includes('<div id="root"></div>')` was `false`, causing `https://gootester.com/blog` and `https://gootester.com/blog/:slug` to serve the legacy `/` homepage body instead of the route's Edge SSR content!

3. **Root Cause B — CI Step Ordering in `.github/workflows/ci.yml`:**
   - `.github/workflows/ci.yml` executed `npm run test:all` (including `npm run test:seo`) *before* `npm run build`, so CI always hit the `public/index.html` fallback path instead of the compiled `dist/v12b-app.html` SPA shell.

## 4. Fix Applied (Zero Assertions Deleted or Weakened)
1. **`src/lib/seo_meta.js` (`injectSeoHead`):**
   - Emit missing `<meta property="og:title|og:description|og:type|og:image">` tags into `extraTags` when the base HTML shell does not already contain placeholders (zero duplication on `dist/v12b-app.html`, complete OG parity on `public/index.html` fallback).
   - When `!effectiveNoIndex` and `<div id="root"></div>` is absent on non-root public SEO routes (`normPath !== "/" && normPath !== "/index.html"`), replace the fallback `<main>...</main>` element with `<div id="root">${prerenderedBody}</div>` so Edge SSR always serves route-accurate HTML even without `dist/`.
2. **`.github/workflows/ci.yml`:**
   - Run `npm run typecheck:frontend`, `npm run test:v12b:ui`, and `npm run build` prior to `npm run test:all` so CI exercises the real compiled `dist/v12b-app.html` SPA shell just like Cloudflare Workers production (`directory = "./dist"`).
3. **`test/subdomain_seo_oauth.test.mjs`:**
   - Untouched (`0` assertions removed, `0` assertions weakened).

## 5. Verification Evidence
- `npm run test:seo` **without `dist/`** (clean fallback path): **3 / 3 PASS** (`SUBDOMAIN-1`, `SUBDOMAIN-2`, `SUBDOMAIN-3`).
- `npm run build`: **PASS** (`dist/v12b-app.html` built, `csp_checked: true`).
- `npm run test:seo` **with `dist/`** (production SPA shell path): **3 / 3 PASS**.
- Full regression (`npm run test:all && npm run test:v12b:api && npm run typecheck:frontend && npm run test:v12b:ui`): **322 / 322 PASS**, `0` failures.
