# GOOtester V12.2 — Gate G0 Baseline Audit & Delta Report

- **Audit Date:** 2026-11-25
- **Audit Anchor SHA:** `043e1eea947cfc24de3c851f2c5f5ab789660722`
- **Current Worktree Base SHA:** `043e1eea947cfc24de3c851f2c5f5ab789660722` (`0` commits ahead/behind anchor on `main`)
- **Implementation Branch:** `feat/v12.2-commerce-first-dashboard` (isolated git worktree)
- **Live Production Deployment SHA:** `UNKNOWN / NOT_VERIFIED` (per invariant `I14`, no remote Cloudflare Workers/D1 calls or mutations were executed; local GitHub `main` MUST NOT be assumed identical to live production).

---

## 1. Repository & Sibling Branch Delta Audit (Read-Only)

Baseline `main` matches the prompt kit audit anchor `043e1eea947cfc24de3c851f2c5f5ab789660722` cleanly. Read-only inspection of sibling local feature branches confirms parallel workstreams reserve migration numbers `0007..0009`:

| Branch (Read-Only Observation) | Tip SHA | Highest Migration Observed | Impact on V12.2 |
|---|---|---|---|
| `main` (anchor) | `043e1ee` | `0006_v12_promo_codes.sql` | Baseline for `feat/v12.2-commerce-first-dashboard` |
| `feat/v12d-high-throughput-p780-engine` | `f2188fe` | `0007_v12d_high_throughput_qa.sql` | Reserves `0007` |
| `feat/v12e-ai-agent-mcp-android-studio` | `91deaf6` | `0008_v12e_agent_mcp_pairing.sql` | Reserves `0008` |
| `feat/v12f-unified-100pct-customer-automation` | `d24d955` | `0008_v12e_agent_mcp_pairing.sql` (`0009` reserved) | Reserves `0009` |

**Decision:** V12.2 additive migration is numbered **`migrations/0010_v122_purchase_first.sql`**. It depends only on `0001..0006`, applies cleanly standalone after `0006`, and merges with zero filename or table collision when parallel branches unify.

---

## 2. Authoritative Server Configuration Observed at Anchor (`043e1ee`)

### 2.1 Pricing & Contractual Plan Snapshots (`src/lib/payments_dodo.js:31-77`)
| Tier | Name | Amount (Minor Units) | Price USD | Currency | Target Testers | Service Days | Buffer Days |
|---|---|---:|---:|---|---:|---:|---:|
| `basic` | Basic | `600` | `$6` | `USD` | `12` | `14` | `0` |
| `standard` | Standard | `1200` | `$12` | `USD` | `15` | `14` | `2` |
| `premium` | Premium | `2000` | `$20` | `USD` | `25` | `21` | `3` |

- Historical legacy orders/campaigns in `0001` / `0003` may retain `$14/$24/$49` historical amounts; V12.2 MUST preserve all historical amounts unchanged (`I08`, `DB-001`).
- No price, tester target, duration, or buffer changes are introduced without explicit Owner Decision `O04`.

### 2.2 Infrastructure & Environment Bindings (`wrangler.toml`)
- `run_worker_first = true` enforced across default, `[env.staging]`, and `[env.local]`.
- Observed custom domains in `wrangler.toml`: `totentung.tech`, `gootester.totentung.tech` (note: prompt kit also references `dashboard.gootester.com` / `admin.gootester.com` — canonical hostnames, cookie scope, and OAuth/Dodo callback URLs remain Owner Decision `O06` before remote deployment).
- Non-production `APP_ENV` (`local`, `test`, `staging`) is hard-capped to `DODO_ENV = 'test'` in `resolveDodoEnvironment()`.

### 2.3 D1 Schema Structural Constraints Observed (`migrations/0001..0006`)
- `payment_orders.campaign_id` is already **nullable** (`0001`), and `capacity_reservations.campaign_id` is already **nullable** (`0003`).
- `campaigns.app_package` is `NOT NULL` (`0001`), `payment_fulfillments.campaign_id` is `NOT NULL` (`0002`), `campaign_entitlements.campaign_id` is `NOT NULL UNIQUE` (`0002`), `promo_redemptions.campaign_id` is `NOT NULL UNIQUE` (`0006`), `refund_retest_cases.campaign_id` is `NOT NULL` (`0003`), `retest_refund_requests.campaign_id` is `NOT NULL` (`0004`), `v12b_support_tickets` has `campaign_id` nullable (`0004`) but no `order_id` column yet.

---

## 3. Confirmed Defect Inventory at Anchor (`043e1ee`)

| ID | Observed Source Anchor | Verified Baseline Defect | V12.2 Remediation |
|---|---|---|---|
| `UX01` | `frontend/src/routes/public/PricingPage.tsx` | Authenticated plan click routes to `/app/new?plan=...`; unauth routes to `/register?plan=...` leading into app draft form | Create/resume server purchase intent via `/app/plans` -> `/app/purchases/checkout` with safe `next` auth resume; zero app fields before pay |
| `UX02` | `frontend/src/routes/customer/CustomerAddAppPage.tsx` | Forces app metadata + top config importer + plan picker before checkout | Move minimal 2-field app form (`App name`, `Android package ID`) post-purchase to `/app/entitlements/:id/connect`; importer collapsed under `<details>` |
| `UX03` | `frontend/src/api/schemas.ts` | Purchase flow coupled to `createDraftSchema` requiring `app_name` & `app_package` | Separate `purchaseIntentSchema` / `purchaseCheckoutSchema` from `bindEntitlementSchema` |
| `UX04` | `frontend/src/routes/customer/CustomerPlanSelectPage.tsx` | Re-selects plan after creating app draft; resets selection from campaign | Select plan once on `/pricing` or `/app/plans` -> order summary in `/app/purchases/checkout` |
| `UX05` | `frontend/src/routes/customer/CustomerCheckoutPage.tsx` | Posts `{campaign_id, plan_tier}`; client `useRef` key resets on remount | Server-persisted `purchase_intents` + `POST /api/app/purchases/checkout` with server uniqueness per intent |
| `UX06` | `frontend/src/routes/customer/CustomerPaymentReturnPage.tsx` | Assumes `campaign_id` exists on return | Support unbound verified `service_entitlement` recovery with `Connect my Android app` + `I'll do this later`, plus legacy campaign return compatibility |
| `UX07` | `frontend/src/routes/customer/CustomerMyAppsPage.tsx` | Computes `highestStep` across all campaigns and renders global `JourneyStepper` | Split `/app` Overview (3 real counters, prioritized action, recent apps <= 5, ZERO global stepper) and `/app/apps` My Apps list |
| `UX08` | `frontend/src/features/customer/CampaignSubNav.tsx` | 8 tabs + duplicate status chips | Consolidate to 3 primary tabs: `Overview`, `Test results`, `App settings`; map all legacy deep links cleanly |
| `UX09` | `frontend/src/routes/customer/CustomerCampaignDetailPage.tsx` | Duplicated primary CTAs, 2 progress trackers, technical stats on overview | Single progress module + next action + latest update on Overview; telemetry/evidence in `Test results`, releases/CI/setup in `App settings` |
| `UX10` | `frontend/src/features/customer/JourneyStepper.tsx`, `src/lib/statusLabels.ts` | Hardcoded 14-day / prices in labels | Derive service duration & prices strictly from immutable server plan snapshot |
| `UX11` | `frontend/src/routes/customer/CustomerSetupPage.tsx` | Duplicate shell/content steppers + cluttered technical preflight | Focused 2-step guide (Google Group + Opt-in URL & attestation), collapsed preflight details, honest 404 handling |
| `UX12` | `frontend/src/components/CustomerShell.tsx` | Sidebar mixes `Start New App`, `Account & Settings`, `API & CI` | Calm 5-item sidebar (`Overview`, `My apps`, `Buy a plan`, `Billing`, `Support`) + top-right Account Avatar Menu (`Account settings`, `Developer API & CI`, conditional `Admin`, `Sign out`) |
| `UX13` | `frontend/src/routes/customer/CustomerBillingPage.tsx` | Empty state asks to add app first; no unbound plans grouping | Grouped `Available plans` + `Orders` panels; order detail `/app/billing/orders/:id` |
| `BE01` | `src/lib/payments_dodo.js:271-286` | `createDodoCheckoutOrder` requires `campaign_id` | New `POST /api/app/purchases/checkout` creates `order_flow = 'purchase_first_v1'` order with `campaign_id = NULL` |
| `BE02` | `src/lib/payments_dodo.js:521-566,1258-1578` | Fulfillment & entitlement hard-require `campaign_id` | Version-aware webhook/verify router keying off stored `payment_orders.order_flow` + global `order_settlement_receipts` + `service_entitlements` |
| `BE03` | `src/lib/promo_codes.js:191-206,303-323` | `previewPromoCode`/`redeemPromoCode` require `campaign_id` | Unbound promo preview/redeem sharing atomic `promo_codes.redeemed_count` quota via `order_promo_claims`, zero Dodo calls |
| `DB01..04` | `migrations/0001..0006` | `campaign_id NOT NULL` on fulfillments/entitlements/promos/refunds | Additive `0010_v122_purchase_first.sql` + idempotent backfill in `scripts/migrate_reconcile.mjs` |
| `OPS01` | `src/lib/human_testers_v12a.js` | No separate unbound paid liability tracking or managed backlog cap | Track unbound liabilities separately in capacity & Admin Orders/Payments/Pipeline; enforce configurable `managed_backlog_max` |

---

## 4. Reproducible Pre-Change Baseline Verification (`043e1ee`)

Executed on 2026-11-25 in clean worktree at `043e1eea947cfc24de3c851f2c5f5ab789660722`:

| Command | Exit Code | Passed | Failed | Notes |
|---|---:|---:|---:|---|
| `npm run lint` | `0` | 266 files scanned | 0 | Zero syntax/CSP/secret/DDL violations |
| `npm run test:baseline` | `0` | 11 | 0 | `test/wp0_baseline_repro.test.mjs` |
| `npm run test:migrations` | `0` | 5 | 0 | `test/wp1_migrations.test.mjs` |
| `npm run test:unit` | `0` | 39 | 0 | `wp2_wp3_auth_payments` + `wp4_wp5_evidence_queue` |
| `npm run test:ui` | `0` | 12 | 0 | `test/wp6_xss_csp_ui.test.mjs` |
| `npm run test:integration` | `0` | 4 | 0 | `test/wp7_full_integration_e2e.test.mjs` |
| `npm run test:r2` | `0` | 18 | 0 | `wp_v12a_r2_human_migration` + `wp_v12a_r2_deep_matrix` |
| `npm run test:v12c` | `0` | 13 | 0 | `test/wp_v12c_cloud_matrix.test.mjs` |
| `npm run test:py` | `0` | 45 | 0 | `tests_py` Python agent/hardware mock suite |
| `npm run test:v12b:api` | `0` | 3 | 0 | `test/v12b_api_contract.test.mjs` |
| `npm run typecheck:frontend` | `0` | clean | 0 | `tsc --noEmit` |
| `npm run test:v12b:ui` | `0` | 85 | 0 | Vitest (`components`, `customer_routes`, `admin_routes`) + axe-core |

---

## 5. Baseline Risk Register

| Risk ID | Severity | Area | Description | Mitigation |
|---|---|---|---|---|
| `R-01` | P0 | Money / Concurrency | D1 `batch()` conditional `UPDATE` returning 0 rows does NOT abort subsequent statements in the batch (`I10`) | Fence mutations with standalone atomic conditional `UPDATE ... WHERE revision = ?` (`changes === 1`) + SQL `UNIQUE` constraints + explicit compensation rollback; verify with 20-way × 3 races |
| `R-02` | P0 | Settlement / Migration | Dual-path issuance could grant both a legacy `campaign_entitlements` row and a spendable `service_entitlements` row for one order | Global `UNIQUE(order_id)` and `UNIQUE(provider, environment, provider_payment_id)` in `order_settlement_receipts`; legacy backfill inserts `state='bound'` only |
| `R-03` | P0 | Promo Quota | Legacy campaign promo and unbound purchase-first promo could race over `max_redemptions` | Both paths atomically increment `promo_codes.redeemed_count` under `WHERE status='active' AND redeemed_count < max_redemptions` |
| `R-04` | P0 | Refund vs Bind Race | Concurrent refund request and app bind could produce a revoked-and-bound campaign | Both serialize on `service_entitlements.revision` (`WHERE state='available' AND hold_state='none' AND revision=?`) |
| `R-05` | P0 | Release Governance | Missing owner policy signoff (`O01..O09`), remote staging, and live Dodo sandbox credentials | Feature flag `v122_purchase_first_enabled` defaults safely; remote/sandbox tests recorded honestly as `BLOCKED` |
| `R-06` | P1 | CSP / Storage | `scripts/lint_and_scan.mjs` forbids `localStorage`, `sessionStorage`, `dangerouslySetInnerHTML`, and inline scripts/styles | Persist purchase intent strictly server-side via opaque URL `intent=` param and React Query cache; zero browser storage usage |
