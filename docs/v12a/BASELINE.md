# GOOtester V12-A Revision 2 — Baseline Inventory & Delta Audit (`G0 / WP0`)

## 1. Repository & Git Identity
- **Repository:** `hello-tako/gootester` (private)
- **Original Audited Baseline SHA (`main` / `origin/main`):** `1ad9e911dbf014e109465f1928dd8d62cb9b1467`
- **V12-A Revision 1 Checkpoint SHA (`fix/v12-security-data-integrity`):** `0e3920f1bc190af600a623ac72b5e3416c328a12` (code SHA `73bbe81f9ddd73ee9246b731269064b3c3442115`, PR #1 `OPEN`)
- **Working Branch:** `fix/v12-security-data-integrity` (`main` strictly untouched)
- **Authoritative Spec Baseline:** `GOOtester-V12A-Engineering-Kit` Revision 2 (verified `2026-11-24`)
- **Production / Staging Mutation Status:** None executed (`main` untouched, zero remote D1 migrations, zero live provider charges, zero deploys).

---

## 2. Local Toolchain & Runtime Environment (Observed)
- **Node.js:** `v25.9.0` (built-in `node:sqlite`, `node:test`, Web Crypto API)
- **npm:** `11.12.1` (`0` external dependencies, `0` vulnerabilities)
- **Python:** `3.9.6` (`unittest`, `py_compile`)
- **Browser Runtime:** Google Chrome Headless via CDP (local verification only)
- **Cloudflare Workers Config:** `wrangler.toml` (`compatibility_date = "2025-03-01"`, `run_worker_first = true`, `workers_dev = false` on production & staging, isolated `[env.staging]` and `[env.local]`).

---

## 3. Baseline vs Revision 1 vs Revision 2 Gap Inventory

| Area | Baseline (`1ad9e91`) | Revision 1 (`0e3920f`) | Revision 2 Deep Engineering Target |
|---|---|---|---|
| **Product & Plan Contract (`INV-03`, `INV-05`)** | Plans `$14/$24/$49` in `worker.js`; legacy marketing claimed `2,400+ apps`, fake device fleet, guaranteed approval, forced all countries. | Removed `2,400+ apps`, fake fleet, guaranteed approval; integer cents orders & atomic fulfillment. | Immutable `plan_snapshots` / `terms_version` on order creation; **Capacity Sales Gate** (`INV-05`) blocking checkout with `409 INSUFFICIENT_VERIFIED_TESTER_CAPACITY` when verified consented human roster `< target_testers`; explicit `14 + 0 / 14 + 2 / 21 + 3` service + buffer day copy; region-compatible selection without forced all-countries. |
| **Schema & Migrations (`INV-10`)** | Destructive `schema.sql` (`13 DROP TABLE`), 13 tables, zero FKs, PII seeds. | Additive `0001` + `0002`, `migrate_reconcile.mjs` parity + quarantine + backup/restore. | Additive `0003_v12a_rev2_domain_contracts.sql`: `applications`, `testers`, `capacity_reservations`, `tester_assignments`, `tester_optin_events`, `service_windows`, `google_outcomes`, `support_cases`, `refund_retest_cases`, `campaign_events`, `plan_snapshots`, `report_versions`, `idempotency_receipts`, `preflight_legacy.sql` integration. |
| **Human Closed Testing & Continuity (`INV-05`, `INV-06`)** | `tester_nodes` fabricated from plan templates; `advance_day` faked 14-day streaks. | `human_tester_enrollments` separated from `qa_runs`; `advance_day` disabled (`403`). | Authoritative `src/lib/human_testers_v12a.js`: consented real human roster (`1 person = max 1 count`), temporary capacity hold & `blocked_shortfall` handling after payment, opt-out breaking individual continuous interval (no combining disjoint intervals), replacement starting at day 0, separate `service_clock` (starts after setup ready + actual recruitment start, never at checkout) vs independent `google_outcome`. |
| **Payments & Reconciliation (`INV-03`)** | Missing signature/metadata checks; read-before-write fulfillment races; waiver created fake order. | Raw-byte `whsec_` HMAC, `payment_events` inbox, `DB.batch` single fulfillment, refund/dispute handling, audited waiver. | Checkout `Idempotency-Key` replay (`PAY-01`) & tier-mismatch conflict (`409`, `PAY-02`), explicit client amount/currency override rejection (`422`, `PAY-03`), same-event-ID digest mismatch conflict (`409`, `PAY-09`), late pending/processing non-downgrade (`PAY-22`), capacity reservation hold & `blocked_shortfall` on post-payment shortfall, finance refund/retest workflow (`PAY-24`–`PAY-26`). |
| **API Envelope & Typed DTOs (`08_API_AND_FRONTEND_BRIDGE`)** | Ad-hoc flat JSON responses, HTML 404 on unknown API routes, raw exceptions. | Safe error envelope `{ok:false,error:{code,message,request_id}}`, strict CSP, JSON 404/405. | Canonical `{ok:true, data:<typed DTO>, meta:{request_id, as_of, next_cursor?}}` (retaining documented compatible top-level fields); full `contracts/api_registry.csv` route set including `/api/app/campaigns/{id}/{feedback,report,google-outcome}`, `/api/app/support`, `/api/admin/{testers,assignments,observations,refunds,devices,evidence,support}`, `/api/auth/{reset-request,reset}`; `CampaignSummary`, `CampaignDetail`, `HumanSummary`, `QASummary` (measurement array), `OrderDetail`, `EvidenceDTO`, `FeedbackDTO`, `ReportDTO`, `AdminDeviceSummary`, `AdminAuditDTO`. |
| **Hardware QA & Worker v2 (`INV-07`, `INV-08`, `INV-09`)** | Shared secret v1, default RAM/jank, missing app marked completed. | Signed Protocol v2, per-device keys, atomic nonce & lease CAS, nullable metrics, fake-ADB Python tests (`17/17`). | Preserve all Rev 1 `H01`–`H06` & `Q01`–`Q09` guarantees; add `QASummary` structured measurement array, evidence review endpoint (`GET/POST /api/admin/evidence`), cross-tenant artifact isolation (`QA-09`), and zero human-count inflation (`QA-10`). `H07`/`QA-11` physical smoke remains `BLOCKED` pending owner device authorization. |
| **Verification & Traceability (`09_TEST_ENGINEERING`)** | Zero `package.json`, zero tests, zero CI. | 82 automated tests (`65 PASS / 3 BLOCKED` of 68 criteria). | Add `test/wp_v12a_r2_human_migration.test.mjs` + `test/wp_v12a_r2_deep_matrix.test.mjs` covering all 68 original criteria + all 125 `contracts/deep_test_matrix.csv` cases + all `contracts/state_transitions.csv` transitions + complete end-to-end synthetic business scenario (`01_PRODUCT_AND_INVARIANTS.md` §61–62). |

---

## 4. Redacted Legacy PII / Sensitive Artifact Baseline Inventory
Observed at baseline `1ad9e91` (already removed from HEAD on `fix/v12-security-data-integrity` via `git rm` and enforced by `scripts/lint_and_scan.mjs`):
- `config.json` (removed from index, added to `.gitignore`)
- `reports/*` including screenshots with personal account identifiers in filenames/images (removed from index, added to `.gitignore`)
- Legacy seed personal emails and physical device serial in `schema.sql`, `src/worker.js`, `README.md` (scrubbed; irreversible SHA-256 blocklist guards regression in `scripts/lint_and_scan.mjs`)
- Git history scrubbing (`git filter-repo`) and credential rotation remain owner-authorized actions (`O04`, `O07`, `O09`).
