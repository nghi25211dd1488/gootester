# GOOtester V12-C — Required Engineering Handoff (`05_HANDOFF.md`)

---

## 1. Branch, Commits & Changed Files

- **Repository**: `hello-tako/gootester`
- **Branch**: `feat/v12c-hardware-qa-engine`
- **Pull Request**: `https://github.com/hello-tako/gootester/pull/3` (open against `fix/v12-security-data-integrity`; **DO NOT MERGE**)
- **Production `main` / `origin/main` (100% Untouched)**: `1ad9e911dbf014e109465f1928dd8d62cb9b1467`
- **V12-A Rev 2 Base Ancestor**: `e0c501e7903f1c5aeaac394b0b827732feb79336` (`fix/v12-security-data-integrity`)
- **Tested Code Candidate SHA**: `3224f40d7b30de43072c1f56eccd7f5e3dc6a65e`
- **Logical Commits**:
  1. `0c4a230e2349435acfa552ce4bd87bdc7b8676ad` — `feat(v12c): add non-destructive migration 0005 for sequential hardware QA engine`
  2. `191db87abd32fac90dfc2032e6d0ad1b5644747e` — `feat(v12c): add Worker/D1 scope contract, lease fencing, checkpoints, rollback toggle & Admin hardware monitoring UI`
  3. `65f63e74b9e0d43aeb7a98f47c8fc192337c86db` — `feat(v12c): implement Python sequential hardware QA runner, account contract & fake-ADB matrix suite`
  4. `b549cfb` — `docs(v12c): add 30-case matrix results, P780 pilot report, migration mapping, rollback runbook & handoff`
  5. `3224f40d7b30de43072c1f56eccd7f5e3dc6a65e` — `fix(v12c): resolve audit pass 1 cross-layer parity (AUD-V12C-01..04)`
  6. *(Docs sync commit immediately following `3224f40`)* — `docs(v12c): sync HANDOFF and P780 pilot report with audit pass 1 fixes & PR #3`
- **Production / Staging Deployed**: `false` (no production deploy, no remote D1 command, no PR merge performed).

### Changed & Added Files (`e0c501e...HEAD`)
- **Schema & Migrations**: `migrations/0005_v12c_hardware_qa_engine.sql`, `schema.sql`, `scripts/migrate_reconcile.mjs`, `scripts/lint_and_scan.mjs`
- **Cloud Worker & API Contract**: `src/lib/hardware_v12c.js`, `src/lib/hardware_queue.js`, `src/worker.js`, `docs/openapi.v12.json`, `docs/v12a/API_CONTRACT.openapi.json`
- **Admin Portal Hardware Monitoring UI (Strict CSP, Zero `innerHTML`)**: `public/admin.html`, `public/js/admin.js`, `public/js/dom.js`
- **Python Hardware QA Runner & Account Contract**: `agent/account_contract.py`, `agent/runner_v12c.py`, `agent/adb_core.py`, `agent/app_runner.py`, `agent/cloud_daemon.py`
- **Automated Test Suites**: `test/wp_v12c_cloud_matrix.test.mjs`, `tests_py/test_v12c_matrix.py`, `test/wp_v12a_r2_human_migration.test.mjs`, `package.json`
- **V12-C Documentation & Evidence**: `docs/v12c/BASELINE_AUDIT.md`, `docs/v12c/ARCHITECTURE_AND_MIGRATION.md`, `docs/v12c/ROLLBACK_RUNBOOK.md`, `docs/v12c/PHYSICAL_P780_PILOT_REPORT.md`, `docs/v12c/04_TEST_MATRIX_RESULTS.csv`, `docs/v12c/HANDOFF.md`

---

## 2. Baseline Reproduction (`1ad9e911` vs. V12-C)

Traced in full in `docs/v12c/BASELINE_AUDIT.md` and reproduced in `tests_py/test_v12c_matrix.py::TestGate2BaselineContrast`:
- Historical `1ad9e911:agent/app_runner.py:191` silently truncated `ALL_8_ACCOUNTS` to `chosen_accounts = accounts[:2]` while claiming `accounts_verified_on_device = len(accounts)` and returning `{"ok": True, "status": "completed", "ram_mb": 83.1, "jank_pct": 4.3}` even when the app was not installed.
- Historical `1ad9e911:agent/adb_core.py` scraped `dumpsys account` emails and uploaded raw account lists and hardcoded device serials.
- V12-C replaces all five conflated concepts with explicit separated contracts, opaque IDs (`qa_acct_01`..`qa_acct_20`), configurable max limit `1..20`, independent app session verification, monotonic lease fencing, and strict isolation from human tester counts.

---

## 3. Architecture Decisions, Migration Mapping & Configuration

See `docs/v12c/ARCHITECTURE_AND_MIGRATION.md` for full entity/table mapping:
- **Migration Numbering (`0005`)**: Uses non-colliding table names (`qa_approved_identities`, `qa_attempt_identities`, `qa_case_results`, `device_health_events`) plus strictly additive columns on `qa_jobs` and `qa_artifacts` so it composes cleanly with both V12-A (`0001`–`0003`) and V12-B (`0004`).
- **Runtime Configuration (`system_settings`)**:
  - `qa_max_identities_limit`: integer `1..20`, default `20` (read with safe default when absent so legacy `system_settings` checksums remain invariant across migrations; updated via step-up audited `POST /api/admin/hardware-v12c/config`).
  - `qa_v12c_engine_enabled`: `'1'` (enabled, default) or `'0'` (disabled rollback drain, updated via step-up audited `POST /api/admin/hardware-v12c/engine-toggle`).
- **Local Host Config (Never Committed)**: Physical device USB serial and opaque-ID local reference map reside exclusively in gitignored `.env.v12c.local` (`chmod 0600`, ignored via `.gitignore:5:.env*` and guarded in `scripts/lint_and_scan.mjs`).

---

## 4. Actual Test Commands, Exit Codes & Pass Counts

All automated verification commands executed locally in `/Users/tunbee27/Projects/gootester-v12c-hardware` at tested code SHA `3224f40d7b30de43072c1f56eccd7f5e3dc6a65e`:

| Command | Exit Code | Result | Breakdown |
|---|---:|---|---|
| `npm run lint` | `0` | **PASS** | `0` errors, `0` warnings across `95` scanned files (`25` JS, `8` Py, `6` SQL, `11` public); `0` raw serials/emails, `0` forbidden DOM/CSP sinks, `0` destructive DDL |
| `npm run test:baseline` (`wp0`) | `0` | **11 / 11 PASS** | Baseline defect reproductions intact |
| `npm run test:migrations` (`wp1`) | `0` | **5 / 5 PASS** | `D01`–`D06` including `0001..0005` schema integrity, interruption recovery, backup/restore |
| `npm run test:unit` (`wp2`–`wp5`) | `0` | **34 / 34 PASS** | `A01`–`A06`, `P01`–`P10`, `E01`–`E10`, `Q01`–`Q09`, `S01`–`S03`, `B01`–`B06` |
| `npm run test:ui` (`wp6`) | `0` | **12 / 12 PASS** | Strict CSP, zero `innerHTML`/inline style/event, accessibility labels/regions, OpenAPI parity |
| `npm run test:integration` (`wp7`) | `0` | **4 / 4 PASS** | Full HTTP E2E + local asset server |
| `npm run test:r2` (`wp_v12a_r2_*`) | `0` | **17 / 17 PASS** | V12-A Rev 2 human testers, Gale-Ryser capacity gate, continuity & deep matrix |
| `npm run test:v12c` (`wp_v12c_cloud_matrix`) | `0` | **13 / 13 PASS** | **All 30 scenarios `C-001`..`C-030`** against real `worker.fetch` + `LocalD1` + Admin DOM |
| `npm run test:py` (`unittest discover -s tests_py -v`) | `0` | **42 / 42 PASS** | `17 / 17` V12-A `test_agent_v12.py` + `25 / 25` V12-C `test_v12c_matrix.py` (`0.182s`) |
| **`npm run test:all`** | **`0`** | **138 / 138 PASS** | **`100` V12-A preserved + `38` new V12-C tests (`0` fail, `0` skip)** |

---

## 5. Strict Separation: Mocked Verification vs. Physical `TINNO P780` Pilot

Per `05_HANDOFF.md`, mock test evidence and physical hardware results are reported strictly separately and never conflated:

### A. Offline Automated / Mocked Suites (`npm run test:all`)
- **Matrix Coverage**: **30 / 30 PASS** (`C-001` through `C-030` in `docs/v12c/04_TEST_MATRIX_RESULTS.csv`).
- **20-Identity Verified QA (Mock Fixture)**: `20 / 20` verified and completed in both `test/wp_v12c_cloud_matrix.test.mjs` (`C-001`, `C-025`) and `tests_py/test_v12c_matrix.py` (`test_c001`), with **`0` delta** on all human-tester tables.

### B. Physical `TINNO P780` Staged USB Pilot (`docs/v12c/PHYSICAL_P780_PILOT_REPORT.md`)
- **Device Model & OS**: `TINNO P780` (`ro.product.model=P780`), `Android 11` (SDK `30`), connected via local USB ADB (**zero raw serials or account emails recorded**).
- **Target Owner-Authorized App**: `com.takolingo.app` (`versionCode=12`, `versionName=0.6.0`), executed against isolated local `127.0.0.1` Worker + `LocalD1` (`0001..0005`, zero live production traffic).
- **Observed Preflight Health (`39` `device_health_events` recorded)**: Connection `ready`, battery `100%`, thermal `29.1–29.3 °C`, free `/data` storage `82,723–82,734 MB`, Wi-Fi connected, `unsafe_halt_reason = null`.
- **Staged Pilot Counts**:
  - **Stage 1 (`1` identity, strict)**: `selected=1, verified=0, completed=0, failed=0, blocked=1` (`identity_unverified:no_supported_app_session_marker`).
  - **Stage 1b (`1` identity, `allow_anonymous_smoke=true`)**: `selected=1, verified=0, completed=0, anonymous_smoke=1, failed=0, blocked=0` — **2 / 2 physical deterministic cases PASSED** (`case_launch_and_foreground`, `case_vitals_snapshot`: real `ram_pss_mb=82.78 MB`, `0` crashes, `0` ANRs, `3 / 3` SHA-256 verified redacted artifacts).
  - **Stage 2 (`2` identities, strict)**: `selected=2, verified=0, completed=0, failed=0, blocked=2`.
  - **Stage 3 (`5` identities, strict)**: `selected=5, verified=0, completed=0, failed=0, blocked=5`.
  - **Stage 4 (`20` identities, strict)**: `selected=20, verified=0, completed=0, failed=0, blocked=20` (all `20` executed sequentially without legacy `[:2]` truncation in `87.86s`).
  - **Stage 5 (Negative `21 > limit 20`)**: Rejected before enqueue with HTTP `422 IDENTITY_LIMIT_EXCEEDED` (`excluded_count=1`).
- **Achieved Physical Verified Identity Count**: **`0 / 20`** (`1 / 1` separately labeled `anonymous_smoke` PASS). **We do NOT claim 20-identity verified physical QA completion.**
- **Physical `C-025` Human-Tester Isolation**: Exact **`0 -> 0` delta** across `testers`, `tester_assignments`, `human_tester_enrollments`, and `campaigns.testers_opted_in` after all 29 physical identity runs.

---

## 6. Unresolved Issues / Explicit Blockers

1. **Physical 20-Identity Verified App Session Hook (`com.takolingo.app` v12)**:
   - The installed build of `com.takolingo.app` does not expose an authorized QA test-fixture identity marker (`qa_active_identity` / `qa_identity:<opaque_id>`) or non-destructive test account switcher. Per `01_ACCOUNT_CONTRACT.md`, V12-C refuses to infer app identity from OS `dumpsys account` or automate Google account picker / security prompts, so strict runs honestly report `blocked: identity_unverified`.
   - **Resolution**: Install a developer-provided staging/QA build exposing a non-PII session verification marker and supported test login fixture for the 20 approved opaque identities.
2. **Remote Cloudflare Staging Deploy & Remote D1 Cutover**:
   - Intentionally not executed per governance rules; requires explicit owner approval after independent audit and PR review.
3. **GitHub Actions Hosted Runner Billing**:
   - Known repository-level GitHub Actions billing limit (observed in V12-A/B); local `npm run test:all` + `npm run lint` provide full deterministic verification.

---

## 7. Rollback Instructions

See `docs/v12c/ROLLBACK_RUNBOOK.md` for full runbook:
1. Execute `POST /api/admin/hardware-v12c/engine-toggle` with `{"enabled": false, "drain_mode": "cancel_active", "reason": "..."}` (requires Admin Step-Up + audit reason; also available via **Disable Engine (Safe Drain)** in Super-Admin Portal -> `Registered Devices & Queue`).
2. Confirm new job creation returns `503 V12C_ENGINE_DISABLED`, worker polls return `job: null (v12c_engine_disabled)`, stale worker writes return `409 STALE_FENCING_TOKEN`, and all completed `qa_runs`, `qa_attempt_identities`, `qa_case_results`, `qa_artifacts`, and legacy records remain 100% preserved.
3. Stop local Python bridge daemon cleanly via `SIGTERM`.
4. Never roll back by dropping tables or deleting rows.
