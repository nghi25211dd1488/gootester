# GOOtester V13 — Gate G0 Baseline Audit Report

- **Pinned Baseline Commit SHA:** `c73a12725a44f8a835449389858a7106101cac4e` (`origin/main`)
- **Isolated Worktree Branch:** `feat/v13-conversational-workspace`
- **Audit Timestamp (UTC):** `2026-11-26T00:00:00Z`
- **Production Mutation:** `NONE` (strictly isolated local worktree + LocalD1 + synthetic fixtures)
- **Production Live Deployment Verification:** `UNKNOWN / NOT_RUN` (zero remote Cloudflare reads/writes executed per non-interference guardrails)

---

## 1. Repository & Architecture Baseline (`c73a127`)

| Layer | Verified Implementation at `c73a127` | V13 Architectural Implication |
|---|---|---|
| **Edge Runtime** | Cloudflare Worker (`src/worker.js`, 4,953 LOC), `wrangler.toml` with `run_worker_first = true`, `directory = "./dist"` | Preserve host routing (`gootester.com`, `dashboard.gootester.com`, `admin.gootester.com`, legacy 301s), strict CSP, and Worker-first authz on every route. |
| **Database** | Cloudflare D1 (`migrations/0001..0010`, `schema.sql`, `scripts/migrate_reconcile.mjs`) | Add strictly additive `migrations/0011_v13_conversational_workspace.sql` (`I13`). Zero destructive DDL, zero mutation of historical orders/entitlements/campaigns. |
| **Object Storage** | Cloudflare R2 (`QA_ARTIFACTS_BUCKET`) via `src/lib/r2_storage_v12d.js` | Reuse tenant-scoped R2 reads (`redacted=1`, `artifact_status='present'`) and streaming APK upload rules. Never persist binaries/screenshots in D1 messages. |
| **Commerce Engine** | `src/lib/commerce_v122.js` + `src/lib/payments_dodo.js` + `src/lib/promo_codes.js` | Single source of truth for plans, purchase intents, checkout, Dodo webhooks, promos, entitlements, bindings, and refunds. V13 delegates via server `ActionRegistry`; zero second billing ledger. |
| **Customer Routes & Shell** | `frontend/src/components/CustomerShell.tsx`, `CommerceShell.tsx`, `frontend/src/app/router.tsx` (28 customer routes/aliases) | Replace customer shell on V13 workspace routes when `v13_workspace_enabled=true`; keep all 28 legacy routes + `?view=classic` fallback fully functional (`I12`). |
| **Unified Events Feed (V12-F)** | `src/lib/webhooks_v12f.js:648-874` pulls capped windows (`LIMIT 30` sync/QA/checkins, `LIMIT 20` webhook deliveries) and swallows source query errors in `catch` | Cannot serve as durable V13 conversation stream. G2 adds append-only `workspace_events` journal with monotonic cursor, explicit `earliest_cursor` / `CURSOR_RESET_REQUIRED`, and `partial` degraded reporting. |
| **Auth, CSRF & Step-Up** | `src/lib/auth_security.js` (PBKDF2 v2, hashed sessions, absolute + idle expiry, strict Origin/CSRF, fail-closed rate limit, single-use admin step-up) | Preserve 100%. All `/api/app/workspace/*` endpoints require verified customer session, CSRF Origin check on mutations, and server-derived `user.id` (`I01`). |
| **MCP / Agent APIs** | `src/lib/mcp_server_v12e.js`, `src/lib/agent_api_v12e.js` | Keep strictly scoped to API keys; never expose privileged MCP or admin tools to browser workspace assistant. |
| **Primary Action Ordering** | `src/lib/commerce_v122.js:2960-3079` (`getCustomerOverviewV122`) | V13 bootstrap enforces `specs/02_PRODUCT_IA.md` priority: financial review/hold -> pending order -> unbound paid entitlement -> setup required -> active campaign update -> completed results -> no plans/no apps welcome (never upsell active/completed users by default). |

---

## 2. Strict Content-Security-Policy (CSP) & V13 Motion Mandate

Verified in `src/lib/crypto_utils.js:18-37`, `scripts/postbuild_v12b.mjs:20-31`, and `scripts/lint_and_scan.mjs:96-164`:

```http
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'
```

### Mandatory Engineering Consequence for V13 Motion (`M01–M15`)
1. **`style-src 'self'` prohibits `'unsafe-inline'`.** Any animation library that writes runtime inline `style="transform: ..."` attributes or injects runtime `<style>` tags (such as standard Framer Motion / React inline `style={...}` spring interpolation) triggers CSP violations (`Refused to apply inline style because it violates style-src 'self'`) in strict Chromium/Firefox/WebKit builds and violates `postbuild_v12b.mjs` HTML checks.
2. **`frontend/src/` static scanner (`scripts/lint_and_scan.mjs:140-164`)** strictly bans `dangerouslySetInnerHTML`, `.innerHTML`, `eval()`, `new Function()`, `localStorage`, and `sessionStorage`.
3. **V13 Architecture Mandate (formalized in ADR-002):**
   - All V13 animations (`M01–M15`) MUST be implemented via **Web Animations API (`Element.prototype.animate()`)** (compositor-accelerated `transform` and `opacity` keyframes that operate on the CSSOM Animation layer with **zero** inline `style="..."` attribute mutations) combined with **static CSS classes / `@keyframes`** compiled into the external Vite stylesheet (`'self'`).
   - Zero runtime inline `style="..."` attributes, zero injected `<style>` elements, zero `localStorage`/`sessionStorage` (preferences persist server-side in `workspace_preferences` via `PATCH /api/app/workspace/preferences`).
   - Full `prefers-reduced-motion` + user `reduced_motion` toggle immediately cancels active WAAPI `Animation` handles (`animation.cancel()`) and settles state cleanly.

---

## 3. Migrations & Feature Flags Inventory at Baseline

### Migrations Present (`0001..0010`)
- `0001_v11_baseline_safe.sql`
- `0002_v12_security_evidence_expand.sql`
- `0003_v12a_rev2_domain_contracts.sql`
- `0004_v12b_ops_support_feedback.sql`
- `0005_v12c_hardware_qa_engine.sql`
- `0006_v12_promo_codes.sql`
- `0007_v12d_high_throughput_qa.sql`
- `0008_v12e_agent_mcp_pairing.sql`
- `0009_v12f_webhooks_and_play_sync.sql`
- `0010_v122_purchase_first.sql`

### Active Environment / System Flags Checked
- `APP_ENV`: `"production"` in `[vars]`, `"staging"` in `[env.staging.vars]`, `"local"` in `[env.local.vars]`.
- `DODO_ENV` / `DODO_ENVIRONMENT`: `"live"` in prod, `"test"` in staging/local.
- `system_settings` keys observed: `sales_enabled`, `sales_recruitment_mode`, `purchase_first_v1_enabled`, `capacity_policy_approved`, `default_google_group`.
- **Planned V13 Flag (`G2`):** `v13_workspace_enabled` (`system_settings` key + `env.V13_WORKSPACE_ENABLED` override; fail-closed to classic `/app` when `'false'` or DB read error, honoring `V13-207..209`).

---

## 4. Baseline Verification & CI Reproduction Results

- **CI Failure Reproduced & Fixed (`V13-201`):** See [CI_FAILURES.md](CI_FAILURES.md). `SUBDOMAIN-3` reproduced cleanly on unmodified `c73a127` (`test/subdomain_seo_oauth.test.mjs:474`), root-caused to missing fallback OG/SSR injection in `src/lib/seo_meta.js` + `.github/workflows/ci.yml` running `test:all` before `npm run build`. Fixed without deleting or weakening a single assertion; verified both without `dist/` and with `dist/`.
- **Full Automated Suite After `V13-201` Fix (`322 / 322 PASS`):**
  - `npm run lint`: PASS (`0` errors, `0` warnings)
  - `npm run test:baseline`: `11 / 11` PASS
  - `npm run test:migrations`: `5 / 5` PASS
  - `npm run test:unit`: `39 / 39` PASS
  - `npm run test:ui`: `12 / 12` PASS
  - `npm run test:integration`: `4 / 4` PASS
  - `npm run test:r2`: `18 / 18` PASS
  - `npm run test:v12c`: `13 / 13` PASS
  - `npm run test:py`: `72 / 72` PASS
  - `npm run test:v12d`: `7 / 7` PASS
  - `npm run test:v12e`: `7 / 7` PASS
  - `npm run test:v12f`: `4 / 4` PASS
  - `npm run test:v122`: `20 / 20` PASS
  - `npm run test:seo`: `3 / 3` PASS (verified both pre-build and post-build)
  - `npm run test:v12b:api`: `3 / 3` PASS
  - `npm run typecheck:frontend`: `0` TS errors
  - `npm run test:v12b:ui`: `104 / 104` PASS (`4` Vitest suites)
  - `npm run build`: PASS (`dist/v12b-app.html` generated, `csp_checked: true`)

---

## 5. Pre-V13 Baseline Customer Captures (`docs/v13/baseline_screenshots/`)

Captured via Headless Chromium `158.0.8127.18` against isolated `scripts/v12b_local_server.mjs` (ephemeral loopback port `4198`, cleanly shut down after capture; synthetic tenant `dev_demo@example.test`):

| Viewport | Route | Overflow | File | SHA-256 |
|---|---|---:|---|---|
| `320x568` | `/app` | `false` (`0px`) | `docs/v13/baseline_screenshots/pre_v13_customer_overview_320x568.png` | `dd7f1ede1883241592499fa0601563bc47436053b699318d0635f2b39aa5a92c` |
| `390x844` | `/app` | `false` (`0px`) | `docs/v13/baseline_screenshots/pre_v13_customer_overview_390x844.png` | `ebdea09dcd4fc38ada5a8c5f4ddca3aac9c1979254e324d0ccc646c22011e6e0` |
| `768x1024` | `/app` | `false` (`0px`) | `docs/v13/baseline_screenshots/pre_v13_customer_overview_768x1024.png` | `f598e762e68fe89f4ed92c1d10427c7f1552fa974169345e1df73bd682965253` |
| `1024x768` | `/app` | `false` (`0px`) | `docs/v13/baseline_screenshots/pre_v13_customer_overview_1024x768.png` | `d3d7a71db63afae8bfbe5fd1c537b7f7f6f729780e66c7b4aac3b1a0bc3170f7` |
| `1440x900` | `/app` | `false` (`0px`) | `docs/v13/baseline_screenshots/pre_v13_customer_overview_1440x900.png` | `f60a0b8713455d5f9ee7e8141e166cc2909e4ca0b74727ba762ae44180fa2de2` |
