# GOOtester V12-A Revision 2 — Release Candidate Report (`RELEASE_REPORT.md`)

- **Repository:** `hello-tako/gootester`
- **Branch:** `fix/v12-security-data-integrity` (PR #1 — `main` untouched at `1ad9e911dbf014e109465f1928dd8d62cb9b1467`)
- **Tested Code Candidate SHA:** `050dce07f21a6e13deb0d1edf79bab3ad13759f5` *(code, migrations, UI, OpenAPI & tests verified in clean `/tmp` checkout BEFORE writing this documentation commit — zero circular proof)*
- **Generated At (UTC):** `2026-11-24T14:16:25.030Z`
- **Production Deployed:** `false` | **Staging Deployed:** `false`
- **Release Verdict:** **READY FOR REVIEW & STAGING PROVISIONING ONLY — NOT YET PRODUCTION-READY** *(5 conditional external/hardware deep-matrix gates and 3 original external gates remain explicitly `BLOCKED`, and 9 owner decisions `O01`–`O09` await sign-off)*

---

## 1. Execution Summary (PASS and BLOCKED Reported Strictly Separately)

### Automated Local Verification (`npm run test:all` at `050dce07f21a`)
| Suite | Command | Passed | Failed | Skipped | Exit Code |
|---|---|---:|---:|---:|---:|
| Static Lint, Syntax, DDL, CSP/XSS & Redacted PII/Secret Scan | `npm run lint` | 83 files (0 err / 0 warn) | 0 | 0 | `0` |
| WP0 Baseline Defect Reproduction | `npm run test:baseline` | 11 | 0 | 0 | `0` |
| WP1 Migrations, Backfill, Quarantine & Restore Rehearsal | `npm run test:migrations` | 5 | 0 | 0 | `0` |
| WP2/WP3 Auth, Security, Rate Limit & Dodo Payments | `npm run test:unit` (part 1) | 16 | 0 | 0 | `0` |
| WP4/WP5 Honest QA Evidence, Queue v2, CI Bridge & Pagination | `npm run test:unit` (part 2) | 18 | 0 | 0 | `0` |
| WP6 XSS/CSP Hardening, Rev 2 UI Truthfulness & OpenAPI Parity | `npm run test:ui` | 12 | 0 | 0 | `0` |
| WP7 Full HTTP Integration E2E | `npm run test:integration` | 4 | 0 | 0 | `0` |
| V12-A Rev 2 Human Testers, Gale-Ryser Capacity & Migration 0003 | `npm run test:r2` (part 1) | 12 | 0 | 0 | `0` |
| V12-A Rev 2 Deep Test Matrix & Full Product Scenario (§61–62) | `npm run test:r2` (part 2) | 5 | 0 | 0 | `0` |
| Python Hardware Agent v12 & Cross-Language HMAC v2 Vectors | `npm run test:py` | 17 | 0 | 0 | `0` |
| **Total Automated Tests Executed** | **`npm run test:all`** | **100** | **0** | **0** | **`0`** |
| Clean `/tmp` Checkout Rehearsal (`OPS-04`) | `git clone && git checkout 050dce07f21a && npm ci && npm run test:all` | **100** | **0** | **0** | **`0`** |
| Headless Chrome CDP UI Matrix (`index`, `login`, `app`, `admin` × `320/390/768/920/1280px`) | Local ephemeral Worker + Chrome CDP | **20/20** (0 overflow, 0 CSP/JS err) | **0** | **0** | **`0`** |

### Acceptance & Deep Matrix Ledger Totals (`docs/v12a/TEST_RESULTS.csv`)
- **Original 68 Acceptance IDs:** **65 PASS**, **3 BLOCKED** (`H07`, `C02`, `C04`), **0 FAIL**, **0 NOT_RUN**
- **Revision 2 Deep Matrix 125 IDs:** **120 PASS**, **5 BLOCKED** (`QA-11`, `OPS-05`, `OPS-06`, `OPS-07`, `OPS-08`), **0 FAIL**, **0 NOT_RUN**
- **Combined 193 Matrix Rows:** **185 PASS**, **8 BLOCKED**, **0 FAIL**, **0 NOT_RUN** *(never combined into a single total)*

---

## 2. V12-A Revision 2 Deep Engineering Capabilities Delivered

1. **Additive Domain Contracts (`migrations/0003_v12a_rev2_domain_contracts.sql` & `src/lib/human_testers_v12a.js`):**
   - 15 additive tables/contracts with zero destructive DDL.
   - Strict Gale-Ryser $s$-campaign prefix capacity bound (`INV-05` / `CAM-09`) and atomic cross-campaign assignment CAS (`1 person = max 1 count per campaign`, zero synthetic testers counted outside `local`/`test`).
   - `campaigns.testers_assigned` initializes at `0` on draft/CI creation and stays atomically synced to active `tester_assignments` across assign, withdraw, decline, opt-out, rejoin, and replacement (`R2-API-02`).
   - Developer-selected `target_countries` honored cleanly with zero forced "All Countries" requirement.
   - Contractual **Service Window Clock** strictly separated from independent **Google Play Outcome** (`INV-04` / `INV-06`); opt-out breaks continuity, replacement starts fresh at Day 0 with zero inherited days, Day-13/unverified evidence triggers `review_required` on expiry.
2. **Capacity-Gated Dodo Billing & Operations (`src/lib/payments_dodo.js` & `src/worker.js`):**
   - Exact contractual plans (`$14 / 12 humans / 14d+0`, `$24 / 15 humans / 14d+2`, `$49 / 25 humans / 21d+3`) immutably snapshotted at order creation (`INV-03`).
   - `POST /api/app/checkout/dodo` enforces `Idempotency-Key` replay/conflict (`PAY-01`/`02`), rejects client overrides (`422`, `PAY-03`), enforces `INV-05` Capacity Sales Gate (`409 INSUFFICIENT_VERIFIED_TESTER_CAPACITY`), and honors `SALES_ENABLED=false` (`503`) while keeping support open (`OPS-02`).
   - `POST /api/webhooks/dodopayments` detects digest conflicts (`409 EVENT_DIGEST_MISMATCH`, `PAY-09`), supports `PAYMENT_FULFILLMENT_PAUSED=true` durable inbox (`503`, `OPS-03`), blocks late `pending/processing/failed` downgrades (`PAY-22`), handles post-payment shortfall (`blocked_shortfall`), and settles 20-way concurrent races idempotently (`PAY-17`).
   - Refund & linked retest workflow (`POST /api/admin/refunds`) enforces step-up, `REFUND_EXECUTION_ENABLED` gate, `refund_pending` before confirmation (`PAY-24`), concurrent `Idempotency-Key` deduplication (`PAY-26`), linked Retest Attempt 2 without duplicate charge (`CAM-20`), and 100% evidence preservation.
3. **API DTO Bridge, Merged Human/QA Reporting & Truthful UI (`src/worker.js`, `src/lib/evidence_qa.js`, `docs/openapi.v12.json`, `public/*`):**
   - `buildHonestEvidenceReport`, `GET /api/app/dashboard`, and `GET /api/v1/ci/status` merge pseudonymous Rev 2 `tester_assignments`, non-superseded `tester_optin_events`, structured `tester_feedback`, and truthful `continuity_status` (`R2-API-01`).
   - Full OpenAPI 3.1 contract synced across `docs/openapi.v12.json` and `docs/v12a/API_CONTRACT.openapi.json`.
   - Standalone `public/*` removes all invented strikethrough prices (`$29/$49/$99`), unverified `2,400+ apps` claims, unconditional guarantees, forced all-countries checkboxes, and unapproved waitlist copy (`R2-UI-03`).

---

## 3. Explicit Blockers & Owner Decisions Required Before Staging/Production Cutover

| ID | Category | Blocker / Prerequisite | Owner Decision Ref (`OWNER_DECISIONS.md`) |
|---|---|---|---|
| `H07` / `QA-11` | Physical Hardware | Authorized physical Android USB device smoke test & app scope | `O06` |
| `C02` | Remote CI | GitHub Actions runner billing/quota enabled for PR #1 remote CI run | `O08` |
| `C04` / `OPS-05` | Staging Migration | Isolated staging D1 snapshot migration & backup/restore rehearsal | `O08`, `O09` |
| `OPS-06` | Billing Sandbox | Live Dodo Payments sandbox API + product mapping & signed webhook rehearsal | `O03`, `O08` |
| `OPS-07` | Auth Staging | Real OAuth apps, canonical domain, outbound email provider & Cloudflare Access step-up in staging | `O04`, `O05` |
| `OPS-08` | Human Supply | Real consented human tester roster onboarded & approved (sales stay capacity-gated until ready) | `O01` |
| `O01`–`O09` | Governance | Full owner decisions checklist (`docs/v12a/OWNER_DECISIONS.md`) including legal terms (`O02`), privacy/retention (`O07`), and release sign-off (`O09`) | `O01`–`O09` |
