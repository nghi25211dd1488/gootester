# GOOtester V12.2 — Purchase-First Commerce & UX Redesign Implementation Handoff

- **Base SHA:** `043e1eea947cfc24de3c851f2c5f5ab789660722` (`main`)
- **Verified Code Commit SHA:** `293f643f58bda6177e8413dbdb4bac23470b9997` (`293f643`)
- **Branch / PR / Date:** `feat/v12.2-commerce-first-dashboard` / PR not opened (isolated worktree; zero mutation to `main` or production) / `2026-11-26`
- **Atomic Commits:**
  - `f558142` — `docs(v12.2-g0-g1): baseline audit, delta report, commerce-first ADRs & schema/API contracts`
  - `ee73d66` — `feat(v12.2-g2): additive migration 0010 & purchase-first commerce/entitlement/bind vertical slice`
  - `0a89ec4` — `feat(v12.2-g3-g4): commerce-first customer workspace, 3-tab campaign view, unbound connect flow & admin ops queue`
  - `4c781f7` — `test(v12.2-g5): 20-way commerce/bind/promo/refund race suite, UI/WCAG tests & G0-G7 handoff package`
  - `293f643` — `fix(v12.2-audit): dual-read legacy billing, preserve auth resume, snapshot duration & admin order controls`
  - Evidence & template alignment commit (`HEAD`) — `docs(v12.2-audit): align review templates, commit SHAs & regenerated screenshot evidence`
- **Actual Production Version:** `UNKNOWN` (remote production read/write deliberately not touched per strict zero-production-mutation guardrail)

---

## Gate G0–G7 Status Summary

| Gate | Scope | Status | Evidence |
|---|---|---|---|
| **G0** | Baseline audit, sibling branch delta & risk map | **PASS** | [00_BASELINE_REPORT.md](00_BASELINE_REPORT.md), commit `f558142` |
| **G1** | Commerce domain ADRs, schema/API map & Owner Decisions (`O01..O09`) | **PASS** | [01_ADR_COMMERCE_AND_BINDING.md](01_ADR_COMMERCE_AND_BINDING.md), [02_SCHEMA_AND_API_MAP.md](02_SCHEMA_AND_API_MAP.md), [OWNER_DECISIONS.csv](OWNER_DECISIONS.csv) |
| **G2** | Additive migration `0010_v122_purchase_first.sql` + `API01..API20` backend vertical slice | **PASS** | `migrations/0010_v122_purchase_first.sql`, `src/lib/commerce_v122.js`, `src/lib/payments_dodo.js`, commits `ee73d66`, `293f643` |
| **G3** | Calm storefront customer workspace (`S01..S16`, `S18`), 3-tab campaign view & strict CSP | **PASS** | `frontend/src/routes/customer/*`, `CommerceShell.tsx`, `CustomerShell.tsx`, `CampaignSubNav.tsx`, commits `0a89ec4`, `293f643` |
| **G4** | Admin unbound orders/entitlements queue, backlog separation & step-up reconcile/refund decisions (`S17`) | **PASS** | `frontend/src/routes/admin/AdminOrdersPage.tsx`, `src/lib/v12b_routes.js`, `docs/openapi.v12.json`, commits `0a89ec4`, `293f643` |
| **G5** | Local verification: 268/268 automated tests, 8× 20-way concurrency races, 19 Chromium responsive captures, 0 prod vulns | **PASS** | [TEST_RESULTS.csv](TEST_RESULTS.csv) (`118 PASS`, `7 BLOCKED` external), [TRACEABILITY.csv](TRACEABILITY.csv), [SCREENSHOT_MANIFEST.json](SCREENSHOT_MANIFEST.json) |
| **G6** | Remote Cloudflare D1 staging migration, live Dodo sandbox checkout/cancel/refund & staging rollback/audit | **BLOCKED** | Blocked pending owner-provisioned remote staging environment & sandbox credentials (`PAY-028`, `PAY-029`, `REF-009`, `DB-008`, `DB-009`, `REG-008`) |
| **G7** | Production release approval & owner signoff of `O01..O09` | **BLOCKED** | Blocked pending independent reviewer reproduction & owner signoff in [OWNER_DECISIONS.csv](OWNER_DECISIONS.csv) (`REG-009`) |

---

## Scope Implemented vs Deferred / Deviations

- **Implemented in Full:**
  - Complete purchase-first commerce lifecycle (`API01..API20`) with zero app metadata or placeholder campaigns before payment (`I01`).
  - Additive migration `migrations/0010_v122_purchase_first.sql` (numbered `0010` per ADR to leave `0007..0009` reserved for parallel hardware/agent branches so branch unification has zero filename collision).
  - Global cross-flow settlement uniqueness (`order_settlement_receipts`), version-aware Dodo webhook routing controlled strictly by stored `payment_orders.order_flow`, durable receipt persistence before grant (`PAY-022`), and Step-Up admin grant repair (`POST /api/admin/orders/reconcile`).
  - Atomic D1-safe standalone conditional `UPDATE ... WHERE revision = ?` (`changes === 1`) fencing + compensation rollback for intent consumption, single-flight provider checkout initialization (`PAY-003` + `PAY-006`), global shared promo quota (`PROMO-004`), atomic binding (`BIND-005`), and refund-vs-bind serialization (`BIND-013`).
  - Calm storefront frontend (`#F6F7F5` canvas, `#FFFFFF` surface, `#151A16` ink, `#C1FA45` lime accent, 5-item sidebar + Account Avatar menu, focused `640px` `CommerceShell`, 3-tab campaign workspace with full legacy 8-tab deep-link compatibility).
- **Updated Legacy UI Assertions (Transparent Log):**
  - 6 V12-B assertions in `frontend/src/tests/customer_routes.test.tsx` were intentionally updated to match V12.2's documented UX simplifications (removed global `JourneyStepper` on `CustomerMyAppsPage`, 2-step `CustomerSetupPage`, consolidated 3-tab `CampaignSubNav` + `CustomerCampaignResultsPage`, `/api/app/purchases` billing source, `/api/app/purchases/:id/verify` return endpoint). **Zero** security, XSS, tenant-isolation, or `axe-core` tests were weakened or removed; 10 new comprehensive V12.2 UI/WCAG tests were added in `frontend/src/tests/v122_commerce_ux.test.tsx`.
- **Deferred / Externally Blocked (Never Self-Approved):**
  - Remote staging D1 migration/rollback (`DB-008`, `DB-009`), live Dodo sandbox checkout/cancel/refund (`PAY-028`, `PAY-029`, `REF-009`), remote staging Lighthouse/audit (`REG-008`), and owner production release approval (`REG-009`, `O01..O09`).

---

## Customer Journey Before / After

See [UX_JOURNEY_COMPARISON.md](UX_JOURNEY_COMPARISON.md) and [SCREENSHOT_MANIFEST.json](SCREENSHOT_MANIFEST.json) for full side-by-side metrics and SHA-256 verified PNG evidence from Headless Chromium `153.0.8010.12` across `1440×900`, `1024×768`, `768×1024`, `390×844`, and `320×568` (19 captures, **0** overflow failures, **0** console/page errors, **8/8** Tab focus targets with **0** focus traps).

Key measurable wins:
- Required app fields before payment: **2+ → 0**
- Placeholder unpaid campaigns created before payment: **1+ → 0**
- Plan selections required per purchase: **2 → 1**
- Campaign primary tabs: **8 → 3** (all old deep links preserved)
- Global fake max-progress stepper: **1 → 0**

---

## Engineering Summary

- **ADRs & Contracts:** [01_ADR_COMMERCE_AND_BINDING.md](01_ADR_COMMERCE_AND_BINDING.md), [02_SCHEMA_AND_API_MAP.md](02_SCHEMA_AND_API_MAP.md), `docs/openapi.v12.json` (synced identically with `docs/v12a/API_CONTRACT.openapi.json`).
- **Migration Checksums (SHA-256):**
  - `migrations/0010_v122_purchase_first.sql`: `d112f3515bdee683b46f02a944c150859454843038c8115d18d42175a6fb38fc`
- **Concurrency & Atomicity (D1-Safe):**
  - Every critical race uses standalone conditional SQL `UPDATE ... WHERE <guard> AND revision = ?` checking `meta.changes === 1` backed by SQLite `UNIQUE` constraints (`order_settlement_receipts.order_id`, `order_settlement_receipts.provider_payment_id`, `entitlement_bindings.entitlement_id`, `entitlement_bindings.order_id`, `entitlement_bindings.campaign_id`) and deterministic compensation on injected mid-flight failures (`BIND-010`, `PAY-006`).
  - Single-flight checkout lease (`created` <-> `checkout_pending`) discovered and hardened during 20-way `PAY-003` race testing ensures 20 simultaneous identical-key checkout requests trigger **strictly 1** Dodo API call while still allowing clean timeout retry (`PAY-006`).
- **Security Controls Verified:**
  - Strict CSP build gate (`postbuild_v12b.mjs`: `csp_checked: true`, 0 inline scripts/styles, 0 `localStorage`/`sessionStorage` usage).
  - Unauthenticated (`401`), cross-tenant IDOR (`404`/`422`), CSRF Origin (`403`), OAuth open-redirect sanitization, XSS inertness, SSRF Play Store host allowlist, Dodo hosted checkout host allowlist (`PAY-027`), single-use Admin Step-Up (`403`), bounded JSON payload limit (`413`), promo brute-force rate limit (`429`) + zero raw promo codes in audit logs.
  - `npm --prefix frontend audit --omit=dev`: **0 vulnerabilities** across 14 production dependencies.

---

## Test Evidence (Exact Commands & Measured Counts)

| Command | Exit Code | Executable Count | Notes |
|---|---:|---:|---|
| `npm run lint` | `0` | 291 files scanned | 0 errors, 0 warnings (security, PII, storage, DDL scan) |
| `npm run test:baseline` | `0` | 11 / 11 PASS | V11 baseline regression guards |
| `npm run test:migrations` | `0` | 5 / 5 PASS | D01–D06 DDL, V11 backfill, idempotency, backup/restore |
| `npm run test:unit` | `0` | 39 / 39 PASS | Auth, OAuth PKCE, payments, evidence, hardware queue |
| `npm run test:ui` | `0` | 12 / 12 PASS | XSS, CSP, OpenAPI parity, step-up modal |
| `npm run test:integration` | `0` | 4 / 4 PASS | Full HTTP auth/payment/worker E2E |
| `npm run test:r2` | `0` | 18 / 18 PASS | V12-A Rev 2 human tester & capacity matrix |
| `npm run test:v12c` | `0` | 13 / 13 PASS | V12-C sequential hardware QA engine regression |
| `npm run test:v122` | `0` | 20 / 20 PASS | All 8× (20-parallel × 3-repeat) races, fault injections, `0001..0006 -> 0010` migration/restore, dual-read legacy billing, snapshot duration, admin reconcile authz, security |
| `npm run test:py` | `0` | 45 / 45 PASS | Python hardware QA agent & Protocol v2 cross-language HMAC |
| `npm run test:v12b:api` | `0` | 3 / 3 PASS | V12-B API contract & support isolation |
| `npm run typecheck:frontend` | `0` | 0 TS errors | Strict TypeScript check |
| `npm run build` | `0` | 1.86s build | `dist/v12b-app.html` generated, `csp_checked: true` |
| `npm run test:v12b:ui` | `0` | 98 / 98 PASS | 4 Vitest suites (`components` 29, `admin_routes` 24, `customer_routes` 32, `v122_commerce_ux` 13) + `axe-core` WCAG 2.2 AA scans |
| `node scripts/verify_v122_browser.mjs` | `0` | 19 / 19 captures | Headless Chromium `153.0.8010.12` at `293f643f58bda6177e8413dbdb4bac23470b9997`, 0 overflow, 0 console errors, 8/8 keyboard focus |
| `npm --prefix frontend audit --omit=dev` | `0` | 0 vulns | 14 prod dependencies audited |

- **Total Executable Automated Tests:** **268 / 268 PASS** (+ 19 / 19 Chromium captures)
- **Acceptance Matrix (`docs/v12.2/TEST_RESULTS.csv`, 125 rows):** **118 PASS**, **0 FAIL**, **7 BLOCKED** (`PAY-028`, `PAY-029`, `REF-009`, `DB-008`, `DB-009`, `REG-008`, `REG-009`).

### Independent Audit Remediation Log (`293f643`)
1. **Dual-Read Legacy Billing (`UX-024`, `REG-001`, Phase D):** `listCustomerPurchasesV122`, `getCustomerPurchaseDetailV122`, `verifyPurchaseV122`, and `getCustomerOverviewV122` now dual-read `campaign_entitlements`, resolving paid legacy orders to `Connected to app` (`fulfilled`, `view_app`) while keeping genuinely `review_required` and ambiguous unbacked orders isolated (visually confirmed in regenerated `s12_billing_desktop_1440x900.png`).
2. **End-to-End Auth Resume (`UX-002`, `UX-026`, `S16`):** Preserved safe local `next` + `plan` across `RequireCustomer`, `LoginPage <-> RegisterPage <-> VerifyEmailPage`, and `src/worker.js` OAuth fallback (`&start=1`), verified end-to-end in `v122_commerce_ux.test.tsx`.
3. **Snapshot Service Duration on My Apps (`UX-019`, `S02`):** Exposed authoritative `service_days` and `target_testers` in `deriveCampaignDimensions` & `getCampaignDetailInternal` and rendered `camp.service_days` on `CustomerMyAppsPage.tsx` with zero hardcoded tier duration fallback.
4. **Admin Order Queue Provider Re-Check & Unbound Refund Decisions (`S17`, `API20`, `REF-004`):** Replaced customer-scoped `verifyDodoCheckout` with admin Step-Up `POST /api/admin/orders/reconcile`, and wired Step-Up Approve/Deny refund decision controls (`POST /api/admin/refunds/decision`) on `AdminOrdersPage.tsx`.
5. **Review Template & SHA Alignment:** Aligned `TEST_RESULTS.csv`, `TRACEABILITY.csv`, `SCREENSHOT_MANIFEST.json`, and `HANDOFF.md` to exact kit template schemas pinned to `293f643f58bda6177e8413dbdb4bac23470b9997`.

---

## Migration & Financial Reconciliation

See [MIGRATION_RECONCILIATION.csv](MIGRATION_RECONCILIATION.csv).
- Legacy historical prices (`$14` / `$24` / `$49` USD) preserved byte-for-byte (`beforeHash === afterHash === restoredHash`).
- Zero spendable `available` entitlements created from legacy data (`0` duplicate grants).
- Ambiguous paid legacy order without `campaign_entitlements` cleanly quarantined in `legacy_reconciliation` (`1` quarantined row, `0` false verified grants).
- Zero foreign-key violations (`PRAGMA foreign_key_check` = `0`).

---

## Release / Rollback Readiness & Residual Risks

See [ROLLBACK_RUNBOOK.md](ROLLBACK_RUNBOOK.md) and [OWNER_DECISIONS.csv](OWNER_DECISIONS.csv).

| Readiness Stage | Status | Blocking Requirements |
|---|---|---|
| **Code-Ready (Local Isolation / PR Review)** | **READY** | All G0–G5 gates passed cleanly (`268/268` tests + `19/19` Chromium captures) |
| **Staging-Ready (Gate G6)** | **BLOCKED** | Requires owner-provisioned remote staging D1 & Worker target + Dodo sandbox credentials (`DB-008`, `DB-009`, `PAY-028`, `PAY-029`, `REF-009`, `REG-008`) |
| **Production-Ready (Gate G7)** | **BLOCKED** | Requires passing Gate G6 on staging + independent reviewer reproduction + signed owner approval of `O01..O09` (`REG-009`) |

### Residual Risks Requiring Owner Action
1. **P0 — Owner Policy Approvals (`O01..O09`):** `capacity_policy_approved` fails closed on `live` until explicitly approved; refund cutoff window, entitlement expiry window, and managed backlog cap require written owner ratification.
2. **P0 — Staging D1 & Dodo Sandbox Verification (`G6`):** Remote D1 transaction latency and live Dodo sandbox webhook payload headers must be confirmed in staging before production cutover.
3. **P1 — Parallel Branch Migration Unification:** `0010_v122_purchase_first.sql` reserves `0007..0009` for parallel hardware/agent branches; verify `scripts/migrate_reconcile.mjs` ordering when unifying branches.
