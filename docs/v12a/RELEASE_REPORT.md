# GOOtester V12-A Revision 2 — Release Candidate Report (`RELEASE_REPORT.md`)

- **Repository:** `hello-tako/gootester`
- **Branch:** `fix/v12-security-data-integrity` (PR #1 — `main` untouched at `1ad9e911dbf014e109465f1928dd8d62cb9b1467`)
- **Tested Code Candidate SHA:** `96256f62cd228282c86cb42e5ad55343d5ab47b0` *(code, migrations, UI, OpenAPI & tests verified in clean `/tmp` checkout BEFORE writing this documentation commit — zero circular proof)*
- **Generated At (UTC):** `2026-11-24T13:34:01.354Z`
- **Production Deployed:** `false` | **Staging Deployed:** `false`
- **Release Verdict:** **READY FOR REVIEW & STAGING PROVISIONING ONLY — NOT YET PRODUCTION-READY** *(5 conditional external/hardware deep-matrix gates and 3 original external gates remain explicitly `BLOCKED`, and 9 owner decisions `O01`–`O09` await sign-off)*

---

## 1. Execution Summary (PASS and BLOCKED Reported Strictly Separately)

### Automated Local Verification (`npm run test:all` at `96256f62cd22`)
| Suite | Command | Passed | Failed | Skipped | Exit Code |
|---|---|---:|---:|---:|---:|
| Static Lint, Syntax, DDL, CSP/XSS & Redacted PII/Secret Scan | `npm run lint` | 81 files (0 err / 0 warn) | 0 | 0 | `0` |
| WP0 Baseline Defect Reproduction | `npm run test:baseline` | 11 | 0 | 0 | `0` |
| WP1 Migrations, Backfill, Quarantine & Restore Rehearsal | `npm run test:migrations` | 5 | 0 | 0 | `0` |
| WP2/WP3 Auth, Security, Rate Limit & Dodo Payments | `npm run test:unit` (part 1) | 16 | 0 | 0 | `0` |
| WP4/WP5 Honest QA Evidence, Queue v2, CI Bridge & Pagination | `npm run test:unit` (part 2) | 18 | 0 | 0 | `0` |
| WP6 XSS/CSP Hardening, Rev 2 UI Truthfulness & OpenAPI Parity | `npm run test:ui` | 12 | 0 | 0 | `0` |
| WP7 Full HTTP Integration E2E | `npm run test:integration` | 4 | 0 | 0 | `0` |
| V12-A Rev 2 Human Testers, Gale-Ryser Capacity & Migration 0003 | `npm run test:r2` (part 1) | 11 | 0 | 0 | `0` |
| V12-A Rev 2 Deep Test Matrix & Full Product Scenario (§61–62) | `npm run test:r2` (part 2) | 4 | 0 | 0 | `0` |
| Python Hardware Agent v12 & Cross-Language HMAC v2 Vectors | `npm run test:py` | 17 | 0 | 0 | `0` |
| **Total Automated Tests Executed** | **`npm run test:all`** | **98** | **0** | **0** | **`0`** |
| Clean `/tmp` Checkout Rehearsal (`OPS-04`) | `git clone && git checkout 96256f62cd22 && npm ci && npm run test:all` | **98** | **0** | **0** | **`0`** |
| Headless Chrome CDP UI Matrix (`index`, `login`, `app`, `admin` × `320/390/768/920/1280px`) | Local ephemeral Worker + Chrome CDP | **20/20** (0 overflow, 0 CSP/JS err) | **0** | **0** | **`0`** |

### Acceptance & Deep Matrix Ledger Totals (`docs/v12a/TEST_RESULTS.csv`)
- **Original 68 Acceptance IDs:** **65 PASS**, **3 BLOCKED** (`H07`, `C02`, `C04`), **0 FAIL**, **0 NOT_RUN**
- **Revision 2 Deep Matrix 125 IDs:** **120 PASS**, **5 BLOCKED** (`QA-11`, `OPS-05`, `OPS-06`, `OPS-07`, `OPS-08`), **0 FAIL**, **0 NOT_RUN**
- **Combined 193 Matrix Rows:** **185 PASS**, **8 BLOCKED**, **0 FAIL**, **0 NOT_RUN** *(never combined into a single total)*

---

## 2. V12-A Revision 2 Deep Engineering Capabilities Delivered

1. **Additive Domain Contracts (`migrations/0003_v12a_rev2_domain_contracts.sql` & `src/lib/human_testers_v12a.js`):**
   - 15 additive tables/contracts (`applications`, `plan_snapshots`, `testers`, `capacity_reservations`, `service_windows`, `tester_assignments`, `tester_optin_events`, `tester_feedback`, `google_outcomes`, `support_cases`, `support_messages`, `refund_retest_cases`, `report_versions`, `campaign_events`, `idempotency_receipts`) with zero destructive DDL.
   - Strict Gale-Ryser $s$-campaign prefix capacity bound (`INV-05` / `CAM-09`) and atomic cross-campaign assignment CAS (`1 person = max 1 count per campaign`, zero synthetic testers counted outside `local`/`test`).
   - Developer-selected `target_countries` honored cleanly with zero forced "All Countries" requirement.
   - Contractual **Service Window Clock** strictly separated from independent **Google Play Outcome** (`INV-04` / `INV-06`); opt-out breaks continuity, replacement starts fresh at Day 0 with zero inherited days, Day-13/unverified evidence triggers `review_required` on expiry.
2. **Capacity-Gated Dodo Billing & Operations (`src/lib/payments_dodo.js` & `src/worker.js`):**
   - Exact contractual plans (`$14 / 12 humans / 14d+0`, `$24 / 15 humans / 14d+2`, `$49 / 25 humans / 21d+3`) immutably snapshotted at order creation (`INV-03`).
   - `POST /api/app/checkout/dodo` enforces `Idempotency-Key` replay/conflict (`PAY-01`/`02`), rejects client price/currency/quantity overrides (`422`, `PAY-03`), enforces `INV-05` Capacity Sales Gate (`409 INSUFFICIENT_VERIFIED_TESTER_CAPACITY`), and honors `SALES_ENABLED=false` (`503`) while leaving support open (`OPS-02`).
   - `POST /api/webhooks/dodopayments` detects conflicting payload digests (`409 EVENT_DIGEST_MISMATCH`, `PAY-09`), supports `PAYMENT_FULFILLMENT_PAUSED=true` durable maintenance inbox (`503`, `OPS-03`), blocks late `pending/processing/failed` downgrades (`PAY-22`), handles post-payment capacity shortfall (`blocked_shortfall` preserving paid order & entitlement), and executes idempotent 20-way concurrent settlement safely (`PAY-17`).
   - Refund & linked retest workflow (`POST /api/admin/refunds`) enforces step-up, `REFUND_EXECUTION_ENABLED` gate, `refund_pending` before confirmation (`PAY-24`), concurrent `Idempotency-Key` deduplication (`PAY-26`), linked Retest Attempt 2 without duplicate charge (`CAM-20`), and 100% evidence preservation.
3. **API DTO Bridge, Hardware Queue & Truthful UI (`src/worker.js`, `docs/openapi.v12.json`, `public/*`):**
   - Full OpenAPI 3.1 contract synced across `docs/openapi.v12.json` and `docs/v12a/API_CONTRACT.openapi.json` covering all routes in `contracts/api_registry.csv` and all 10 typed DTOs (`CampaignSummary`, `CampaignDetail`, `HumanSummary`, `QASummary`, `OrderDetail`, `EvidenceDTO`, `FeedbackDTO`, `ReportDTO`, `AdminDeviceSummary`, `AdminAuditDTO`) wrapped in canonical `{ok:true, data, meta:{request_id, as_of, next_cursor?}}`.
   - Worker v2 enforces 20-way atomic single-lease poll (`JOB-01`), capability compatibility filtering (`JOB-02`), artifact SHA-256 & non-zero byte validation (`QA-08`), strict tenant artifact isolation (`QA-09`), and zero human-count inflation (`QA-10`).
   - Standalone `public/*` removes all invented strikethrough prices (`$29/$49/$99`), unverified `2,400+ apps` claims, unconditional guarantees, and forced all-countries checkboxes; renders real per-plan capacity-gated states and separated Service Clock vs Google Outcome.

---

## 3. Explicit Blockers & Owner Decisions Required Before Staging/Production Cutover

| ID | Category | Blocker / Prerequisite | Owner Decision Ref |
|---|---|---|---|
| `H07` / `QA-11` | Physical Hardware | Authorized physical Android USB device smoke test with real APK/Play install | `O09` |
| `C02` | Remote CI | GitHub Actions runner billing/quota enabled for PR #1 remote CI run | `O08` |
| `C04` / `OPS-05` | Staging Migration | Isolated staging D1 snapshot migration & backup/restore rehearsal | `O08` |
| `OPS-06` | Billing Sandbox | Live Dodo Payments sandbox API + signed webhook contract rehearsal | `O04`, `O08` |
| `OPS-07` | Auth Staging | Real OAuth apps, outbound email provider & Cloudflare Access step-up in staging | `O07`, `O08` |
| `OPS-08` | Human Supply | Real consented human tester roster onboarded & approved (sales stay capacity-gated until ready) | `O05` |
| `O01`–`O09` | Governance | Owner legal terms, pricing/refund/retest policy, Dodo sandbox/live sign-off & privacy review (`docs/v12a/OWNER_DECISIONS.md`) | `O01`–`O09` |
