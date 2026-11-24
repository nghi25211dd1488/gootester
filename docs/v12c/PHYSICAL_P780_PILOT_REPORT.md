# GOOtester V12-C Staged Physical Hardware Pilot Report (`TINNO P780`)

- **Pilot Date (UTC):** `2026-11-24T15:01:40Z` – `2026-11-24T15:03:58Z`
- **Branch / Base Commit:** `feat/v12c-hardware-qa-engine` (branched from V12-A Rev 2 `e0c501e7903f1c5aeaac394b0b827732feb79336`)
- **Physical Device Under Test:** `TINNO P780` (`ro.product.model=P780`), `Android 11` (SDK `30`), connected via local USB ADB
- **Target Owner-Authorized App:** `com.takolingo.app` (observed `versionCode=12`, `versionName=0.6.0`)
- **Cloud Harness:** Isolated local HTTP server on `127.0.0.1` running real `src/lib/hardware_queue.js` + `src/lib/hardware_v12c.js` backed by in-memory `LocalD1` migrated through `0001..0005` (**zero connection to live `totentung.tech`**)
- **Privacy & Safety Compliance (`05_HANDOFF.md`):**
  - Zero raw USB device serials and zero real email addresses appear anywhere in this report, database rows, artifacts, or committed files.
  - Physical serial & opaque-ID local reference map (`qa_acct_01`..`qa_acct_20`, stored with truncated SHA-256 digests) live exclusively in gitignored `.env.v12c.local` (`chmod 0600`, matched by `.gitignore:5:.env*`).
  - Strictly non-destructive: zero Google accounts added/removed, zero `pm clear` / factory reset / data wipe, zero Play Store opt-in automation, zero CAPTCHA / security prompt bypass.

---

## 1. Strict Separation: Mocked Unit/Matrix Suite vs. Physical `TINNO P780` Results

Per `00_MASTER.md` and `05_HANDOFF.md`, mocked ADB tests and physical hardware runs are reported strictly separately and never conflated:

| Verification Track | Environment | Scope | Achieved Result | Verified Identity-Specific Completions |
|---|---|---|---|---|
| **Mocked Python Unit & V12-C Matrix Suite** (`tests_py/test_agent_v12.py` + `tests_py/test_v12c_matrix.py`) | Offline fake ADB transport + synthetic serial (`sim_p780_unit_01`) + synthetic test-fixture identity markers (`qa_acct_01`..`qa_acct_21`) | `H01`–`H06`, `Q04`, `C03`, Gate 2 contrast, `C-001`–`C-016`, `C-019`–`C-026`, `C-030` daemon, `AUD-V12C-01..04` | **42 / 42 PASS** (`0.198s`, exit `0`) | **20 / 20** verified in mock fixture (`test_c001`) |
| **Physical `TINNO P780` Staged Pilot** (this report) | Live USB ADB to physical `TINNO P780` (`Android 11`, SDK `30`) + live local signed Protocol v2 Worker + `LocalD1` (`0001..0005`) | Staged `1`, `1b (anonymous smoke)`, `2`, `5`, `20` approved opaque IDs + negative `21 > limit` on `com.takolingo.app` v12 (`0.6.0`) | **All 5 stages + negative check executed cleanly (`exit 0`); zero false `PASS`; zero `[:2]` truncation** | **0 / 20 verified** (explicitly `blocked: identity_unverified` — see Section 4 blocker) + **1 / 1 separately labeled `anonymous_smoke` PASS** |

---

## 2. Physical Handset Preflight & Post-Pilot Health Telemetry

Collected via `agent.adb_core.collect_device_preflight` (read-only ADB probes; never calls `dumpsys account`):

| Metric | Pre-Pilot (`15:01:40Z`) | Post-Pilot (`15:03:57Z`) | Source | Status | Safety Threshold |
|---|---|---|---|---|---|
| Connection State | `ready` | `ready` | `adb devices -l` | `measured` | Must be `ready` |
| Model / OS / SDK | `P780` / `Android 11` / SDK `30` | `P780` / `Android 11` / SDK `30` | `getprop` | `measured` | N/A |
| Battery Level | `100%` | `100%` | `dumpsys battery` | `measured` | Halt if `< 15%` |
| Thermal Temperature | `29.1 °C` | `29.3 °C` | `dumpsys battery` | `measured` | Halt if `>= 43.0 °C` |
| Free `/data` Storage | `82,734 MB` | `82,723 MB` | `df -k /data` | `measured` | Halt if `< 256 MB` |
| Connectivity | `connected_wifi` | `connected_wifi` | `dumpsys connectivity` | `measured` | Informational |
| Unsafe Halt Reason | `null` | `null` | Threshold Guard (`C-012`) | Safe | Clean across all 39 events |

- **Total `device_health_events` persisted to `LocalD1`:** `39` rows (`min_thermal_c = 29.1 °C`, `max_thermal_c = 29.3 °C`, `min_battery_pct = 100%`, `max_battery_pct = 100%`).
- **OS Account Inventory Observation (local-only, read-only count):** Handset currently holds `22` OS-level Google accounts (`dumpsys account` count checked once locally to map `20` operator-approved opaque IDs `qa_acct_01`..`qa_acct_20` into gitignored `.env.v12c.local`). Per `01_ACCOUNT_CONTRACT.md`, OS account count is **never** equated to verified app sessions or human testers.

---

## 3. Staged Physical Pilot Results (`com.takolingo.app`, `versionCode=12`, `versionName=0.6.0`)

Every stage ran end-to-end through signed `POST /api/worker/v2/heartbeat` -> `/poll` -> `/renew` -> per-identity `/checkpoint` -> `/complete` with monotonic `fencing_token = 1`:

| Stage | Job ID | Mode / Policy | Elapsed | Requested | Eligible | Attempted | Verified | Completed (Identity) | Anonymous Smoke | Blocked | Failed | Aggregate Outcome | Artifacts (`present / missing / mismatch`) |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---|
| **Stage 1 (`1` identity)** | `job_68d53c8f4cb5a0a5255e` | `explicit_list` (strict verified-only) | `6.74s` | `1` | `1` | `1` | `0` | `0` | `0` | `1` | `0` | `blocked` | `1 / 0 / 0` |
| **Stage 1b (`1` identity)** | `job_3a53c587bf5d84d98cb3` | `explicit_list` (`allow_anonymous_smoke=true`) | `9.06s` | `1` | `1` | `1` | `0` | `0` | `1` | `0` | `0` | `blocked` (`anonymous_smoke=1`, aligned across runner & server) | `3 / 0 / 0` (`1` manifest + `2` scoped logcat) |
| **Stage 2 (`2` identities)** | `job_8abd374604c0640543fe` | `explicit_list` (strict verified-only) | `10.17s` | `2` | `2` | `2` | `0` | `0` | `0` | `2` | `0` | `blocked` | `1 / 0 / 0` |
| **Stage 3 (`5` identities)** | `job_2622491257c573609298` | `explicit_list` (strict verified-only) | `23.02s` | `5` | `5` | `5` | `0` | `0` | `0` | `5` | `0` | `blocked` | `1 / 0 / 0` |
| **Stage 4 (`20` identities)** | `job_cbea2badf80b5d75aaba` | `explicit_list` (`qa_acct_01..20`, strict) | `87.86s` | `20` | `20` | `20` | `0` | `0` | `0` | `20` | `0` | `blocked` | `1 / 0 / 0` |
| **Stage 5 (Negative `21 > 20`)** | *(rejected before enqueue)* | `explicit_list` (`qa_acct_01..21`, limit `20`) | `<0.1s` | `21` | `20` | `0` | `0` | `0` | `0` | `0` | `0` | **HTTP `422`** (`excluded_count=1`) | N/A |

### Stage 1b Physical Deterministic Case Results & Honest Vitals (`com.takolingo.app`, `anonymous_smoke=1`, `session_verified=0`)

| Case ID | Outcome | Observed Package & Version | Real Physical Vitals Measured on `TINNO P780` |
|---|---|---|---|
| `case_launch_and_foreground` | `passed` | `com.takolingo.app` (`v12` / `0.6.0`) | Foreground verified, UI hierarchy dumped, `0` crashes, `0` ANRs |
| `case_vitals_snapshot` | `passed` | `com.takolingo.app` (`v12` / `0.6.0`) | `ram_pss_mb = 82.78 MB` (`measured`), `jank_pct = 100.0%` (`measured`, cold-start frame window), `crash_count = 0` (`measured`, `logcat rc == 0`), `anr_count = 0` (`measured`, `logcat rc == 0`) |

- **Evidence Integrity (`qa_runs` & `qa_artifacts`):** Stage 1b recorded `evidence_status = verified` with `3` SHA-256 verified artifacts (`1` canonical manifest + `2` scoped redacted logcats, `0` missing, `0` hash mismatch).
- **Strict Unmeasured Honesty in Strict Stages 1, 2, 3, 4:** Because strict identity verification blocked before test-case execution, `ram_pss_mb`, `jank_pct`, `crash_count`, and `anr_count` stayed `null` (`not_measured`) — zero fabricated defaults!

---

## 4. Explicit Blocker for 20-Identity Verified Physical Completion (`05_HANDOFF.md`)

- **Achieved Verified Physical Identity Count:** **`0 / 20`** (`29 / 29` scheduled identities across Stages 1, 1b, 2, 3, 4 were attempted sequentially without legacy `[:2]` truncation; `28` strict identities recorded honest `blocked: identity_unverified:no_supported_app_session_marker` and `1` authorized anonymous smoke identity recorded `anonymous_smoke=1, session_verified=0, completed=0`).
- **Root-Cause Blocker (Non-Code / Target Build Prerequisite):**
  1. The installed build of `com.takolingo.app` (`versionCode=12`, `versionName=0.6.0`) is a standard build without a developer-provided QA test-fixture interface (`qa_active_identity` / `qa_identity:<opaque_id>` marker or authorized non-destructive test account switcher).
  2. Per `01_ACCOUNT_CONTRACT.md`, the V12-C runner strictly prohibits:
     - Inferring app login identity from OS `dumpsys account` presence or UI list position;
     - Clicking through Google Account Picker / OAuth / 2FA / security prompts;
     - Clearing app data (`pm clear`) or modifying Google accounts on the physical handset.
  3. **Path to 20/20 Verified Physical Completion:** Install an owner-authorized QA/staging build of `com.takolingo.app` that exposes a non-PII opaque session marker (`content-desc="qa_identity:<opaque_id>"` or `resource-id="...:id/qa_active_identity"`) and a supported developer test-login fixture for the 20 approved opaque QA identities.

---

## 5. Strict Human-Tester Isolation Audit (`C-025`)

Verified directly against `LocalD1` after all 5 physical hardware stages (`29` total physical identity executions, including `20` sequential identities in Stage 4):

| Human-Tester Table / Column | Before Pilot | After All 5 Physical Stages | Verdict |
|---|---:|---:|---|
| `testers` row count | `0` | `0` | **PASS (`0` delta)** |
| `tester_assignments` row count | `0` | `0` | **PASS (`0` delta)** |
| `human_tester_enrollments` row count | `0` | `0` | **PASS (`0` delta)** |
| `campaigns.testers_opted_in` (`camp_p780_pilot_01`) | `0` | `0` | **PASS (`0` delta)** |

---

## 6. Reproducible Verification Commands (Local Hardware & Unit Suites)

```bash
# 1. Offline Python V12-A + V12-C unit/matrix suite (42 tests, zero live ADB/network)
cd /Users/tunbee27/Projects/gootester-v12c-hardware
python3 -m unittest discover -s tests_py -v

# 2. Static lint, syntax, CSP, and redacted PII/serial scanner
npm run lint
```

- **Observed Python Exit Code:** `0` (`Ran 42 tests in 0.198s — OK`)
- **Observed Physical Pilot Exit Code:** `0` (`PILOT_EXIT=0`, all 5 stages + negative `21 > limit` verified against local isolated SQLite Worker)
