# GOOtester V12-B Performance & Accessibility Report (`B36`–`B44`)

- **Branch**: `feat/v12b-closed-testing-ux`
- **Verified Commit SHA**: `c4d0b0e957e6e704817a25b4c29f9f72a51256aa`
- **Build Command**: `npm run build` (`tsc --noEmit && vite build && node scripts/postbuild_v12b.mjs`, completed in `1.61s`)

## 1. Production Bundle Budget Verification (`specs/10_PERFORMANCE_ACCESSIBILITY.md`)

Admin routes (`A01`–`A18`) and Customer routes (`C01`–`C17`) are route-split via `React.lazy` + Vite `manualChunks` so public marketing visitors never download admin or console code, and customer console sessions never download admin chunks.

| Asset / Chunk | Raw Size | Gzip Size | Route Scope |
|---|---:|---:|---|
| `dist/index.html` / `dist/v12b-app.html` | `1.58 kB` | `0.65 kB` | SPA shell (strict CSP, zero inline JS/CSS) |
| `dist/assets/main-*.css` | `7.26 kB` | `2.16 kB` | Global Cream/Charcoal/Lime design tokens & base layout |
| `dist/assets/main-*.js` | `71.67 kB` | `16.94 kB` | App shell, router, public routes (`P01`–`P06`) & auth (`U01`–`U04`) |
| `dist/assets/vendor-react-*.js` | `263.16 kB` | `83.46 kB` | React 19 + React DOM + React Router 7 |
| `dist/assets/vendor-data-*.js` | `89.85 kB` | `22.51 kB` | TanStack Query 5 + Zod 3 |
| `dist/assets/vendor-icons-*.js` | `30.48 kB` | `6.20 kB` | Tree-shaken Lucide icons |
| `dist/assets/chunk-customer-*.js` + `.css` | `203.56 kB` + `40.65 kB` | `53.14 kB` + `6.45 kB` | Lazy-loaded Customer Console (`C01`–`C17`) |
| `dist/assets/chunk-admin-*.js` + `.css` | `170.38 kB` + `10.66 kB` | `41.59 kB` + `1.79 kB` | Lazy-loaded Admin Operations Portal (`A01`–`A18`) |

- **Public Initial Route Total (gzipped)**: `~131.9 kB` JS/CSS (`main` + `vendor-react` + `vendor-data` + `vendor-icons` + `main.css`) — **well within** the `200 kB` gzipped initial-load target!
- **Customer Route Split**: Admin chunk (`43.4 kB` gz) is **never requested** on public or customer sessions.
- **External Font/CDN Dependencies**: **0** — system-ui/editorial font stack and local first-party SVG assets eliminate third-party network stalls, CLS font swaps, and CSP leakage.
- **Live Staging Lighthouse Audit (`B44` staging portion)**: **NOT_RUN** (remote Cloudflare staging deployment is governance-blocked in this session; see `STAGING_REPORT.md` & `RESIDUAL_RISKS.md`).

## 2. Responsive Layout & Zero-Overflow Verification (`B38`, `B39`, `B43`)

Executed in real headless Chromium (`frontend/e2e/v12b_full_suite.spec.ts`) across all `46` views:
- **Viewports Tested**:
  - Every enabled route (`46/46`) verified at **`1440×900`** (desktop) and **`390×844`** (mobile).
  - Critical high-density routes (`P01`, `C01`, `C06`, `C07`, `A01`, `A03`, `A08`, `A13`) additionally verified at **`320×568`** (minimum WCAG reflow width), **`768×1024`** (tablet portrait), **`920×900`** (split/narrow desktop), and **`1280×800`** (laptop).
- **Horizontal Overflow Result**: **`0px` overflow** (`document.documentElement.scrollWidth <= window.innerWidth + 1`) across all `101` runtime captures.
- **Console / Runtime / CSP Errors**: **`0` console errors, `0` uncaught page errors, `0` CSP violations** across all `46` screens.
- **Long-String & Text-Wrapping Resilience**: Package IDs (`com.example.*`), long SHA-256 digests, and table labels use `.gt-mono` / `word-break: break-word` / responsive card-table scroll containers; primary CTAs remain visible and single-line inline with icons.

## 3. Accessibility Verification — WCAG 2.2 AA (`B36`, `B37`)

| Check | Evidence | Status |
|---|---|---|
| **Automated `axe-core` WCAG 2.2 AA Scans** | Executed via `vitest-axe` inside `frontend/src/tests/components.test.tsx`, `customer_routes.test.tsx`, and `admin_routes.test.tsx` covering core components, public landing/pricing, auth forms, customer dashboard/setup/campaign overview, and admin overview/campaign detail/payments (`0` critical/serious/moderate violations). | **PASS** |
| **Keyboard Navigation & Focus Management** | Skip-to-content link (`.gt-skip-link`) in Public, Customer, and Admin shells; `3px` high-contrast `:focus-visible` outlines (`#1D4ED8`) on all interactive controls; `Modal` & `ConfirmActionModal` implement keyboard focus trap, `Escape` dismissal, `aria-modal="true"`, `aria-labelledby`, and focus return to trigger; `Tabs` support `ArrowLeft`/`ArrowRight`/`Home`/`End` roving tabindex. | **PASS** |
| **Color Contrast & Non-Color Status Indicators** | Cream canvas `#F7F6EF` + Charcoal ink `#151A16` (`15.4:1`), Electric Lime `#C1FA45` CTA with `#151A16` ink (`14.1:1`), Dark Admin sidebar `#161E19` with `#F7F6EF` ink (`15.8:1`). Every `StatusChip` and `AlertBanner` pairs semantic color with an explicit icon and readable text label (never color-only). | **PASS** |
| **Data Visualization Accessibility** | Custom zero-dependency `SimpleLineChart` and `SimpleDonutChart` expose `<svg role="img" aria-label="...">` AND a **"View accessible table"** toggle providing full screen-reader/keyboard tabular equivalents (`A01`, `A14`, `A15`). | **PASS** |
| **Reduced Motion (`prefers-reduced-motion`)** | `frontend/src/design/base.css` disables non-essential transitions and skeleton pulse animations under `@media (prefers-reduced-motion: reduce)`. | **PASS** |
| **Manual Assistive-Technology (VoiceOver / NVDA) QA** | Not executed interactively on physical screen-reader audio output in headless automation; marked **NOT_RUN** in `RESIDUAL_RISKS.md` for pre-launch manual spot-check. | **NOT_RUN** |
