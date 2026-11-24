# GOOtester V12-C Baseline Audit — Account Selection, Truncation & Conflation Trace

- **Audit Date:** 2026-11-24
- **Historical Baseline Commit:** `1ad9e911dbf014e109465f1928dd8d62cb9b1467`
- **V12-A Rev 2 Base Commit:** `e0c501e7903f1c5aeaac394b0b827732feb79336`
- **V12-C Worktree / Branch:** `feat/v12c-hardware-qa-engine`
- **Privacy Guarantee:** Zero raw hardware serials and zero real email addresses appear in this document (`[REDACTED_SERIAL]` / `[REDACTED_EMAIL]` placeholders used throughout).

---

## 1. Repository Baseline Inventory (`e0c501e`)

Before making any V12-C modifications, we inventoried the V12-A Rev 2 repository state at `e0c501e7903f1c5aeaac394b0b827732feb79336`:

| Layer | Files | Current V12-A Rev 2 Capabilities | Remaining V12-C Gaps |
|---|---|---|---|
| **Python Hardware Agent** | `agent/adb_core.py`, `agent/app_runner.py`, `agent/cloud_daemon.py` | Protocol v2 HMAC-SHA256 signing, `is_device_online`, `get_device_telemetry` (no email scraping), `get_installed_package_info`, `collect_app_vitals` (honest `None` + status), `run_app_qa_session`, `aggregate_run_telemetry`, `PendingCompletionStore` (redacted + sealed lease token), env guards (`C03`). | No operator-approved opaque account inventory or multi-identity sequential orchestration (1..20); no legacy `ALL_8_ACCOUNTS` rejection/adapter; no app session identity verification, security-challenge halt, or restart re-verification; no thermal/free-storage/connectivity preflight or unsafe-condition stop; no explicit destructive ADB command guard; no deterministic test-case contract separating `assertion_failed` / `app_crash` / `anr` / `infra_failure` / `timeout` / `blocked`; no per-identity durable checkpoints or transient-vs-permanent HTTP retry distinction; no artifact manifest SHA-256 verification/missing-artifact status. |
| **Cloud Worker & D1 Queue** | `src/worker.js`, `src/lib/hardware_queue.js`, `src/lib/evidence_qa.js`, `src/lib/human_testers_v12a.js`, `migrations/0001..0003` | Signed `/api/worker/v2/{heartbeat,poll,renew,complete}`, atomic single-claim lease (`changes === 1`), anti-replay nonces, `qa_jobs`/`qa_runs`/`qa_artifacts`, human-tester separation (`human_tester_enrollments`). | No `qa_approved_identities`, `qa_attempt_identities`, `qa_case_results`, `device_health_events`, monotonic `fencing_token`, per-identity `/api/worker/v2/checkpoint`, configurable 1..20 limit setting, or engine feature-flag safe-drain rollback (`0005` owned by V12-C cloud track). |
| **Test Suites** | `tests_py/test_agent_v12.py` (17 tests), `test/wp0..wp7` + `wp_v12a_r2_*` (100/100 PASS) | Baseline Python suite passes 17/17 (`0.101s`) under Python 3.9.6. | Needs full V12-C 30-case matrix (`C-001`..`C-030`) covering Python engine (`tests_py/test_v12c_matrix.py`) and Cloud/D1 (`test/wp_v12c_cloud_matrix.test.mjs`). |

---

## 2. Historical Trace: `ALL_8_ACCOUNTS` & Silent `accounts[:2]` Truncation (`1ad9e911`)

Direct inspection of `git show 1ad9e911:agent/app_runner.py`, `1ad9e911:agent/adb_core.py`, `1ad9e911:agent/cloud_daemon.py`, and `1ad9e911:src/worker.js` confirms the exact mechanics of the legacy defects:

1. **OS Account Scraping (`1ad9e911:agent/adb_core.py:16,51-61,64-87`):**
   - `get_logged_in_google_accounts(serial)` executed `adb -s <serial> shell dumpsys account` and scraped every `com.google` email address via regex (`EMAIL_RE`).
   - `get_device_telemetry(serial)` returned raw `"serial": serial`, raw `"accounts": accounts`, and fabricated fallback strings `"Android Hardware Node"` and `"battery": "100%"` whenever probes failed.
2. **Hardcoded Serial, Live URL Default & Raw Account Upload (`1ad9e911:agent/cloud_daemon.py:88-118,174-175`):**
   - Heartbeat posted raw `"accounts": telemetry["accounts"]` and `"serial": serial` to `/api/worker/heartbeat`.
   - Line 117 defaulted job target scope to `target_email = job.get("target_email", "ALL_8_ACCOUNTS")`.
   - Lines 174–175 defaulted `GOOTESTER_CLOUD_URL` to live production and `GOOTESTER_ADB_SERIAL` to a hardcoded physical device serial (`[REDACTED_SERIAL]`).
   - Worker routes (`1ad9e911:src/worker.js:718,1242,1836,1998`) enqueued `job_queue` rows with `'ALL_8_ACCOUNTS'` and hardcoded `[REDACTED_SERIAL]`.
3. **Silent Two-Account Truncation (`1ad9e911:agent/app_runner.py:180-191`):**
   - `run_closed_loop_patrol(serial, package_name, target_email="ALL_8_ACCOUNTS", action_type="closed_loop_tour")`:
     - Line 190: `accounts = get_logged_in_google_accounts(serial)`
     - Line 191:
       ```python
       chosen_accounts = accounts[:2] if target_email == "ALL_8_ACCOUNTS" and accounts else ([target_email] if target_email != "ALL_8_ACCOUNTS" else ["device_primary"])
       ```
   - **Defect:** Even when a job declared `ALL_8_ACCOUNTS` and the phone had 8 (or 20) Google accounts in `dumpsys account`, line 191 silently sliced `accounts[:2]`, running at most 2 iterations while reporting `"accounts_verified_on_device": len(accounts)` (line 233) and returning `"ok": True, "status": "completed"` (lines 242–243).
4. **False-Success, Synthetic Vitals, Destructive Log Wipe & Play Store Automation (`1ad9e911:agent/app_runner.py:42-112,193-250`):**
   - Line 193 executed `logcat -c`, globally clearing Android system crash logs.
   - Line 194 (`check_or_update_from_play_store`) opened `market://details?id=<pkg>` and clicked Play Store Install/Update buttons.
   - Line 198 initialized `vitals = {"ram_pss_mb": 83.1, "jank_pct": 4.3, "crash_count": 0, "anr_count": 0}`. If `installed` was `False`, the `if installed:` block was skipped and line 241 **still returned `{"ok": True, "status": "completed", "ram_mb": 83.1, "jank_pct": 4.3, "crash_count": 0, "anr_count": 0}`**!
   - Lines 74–112 (`attempt_optional_google_login`): When no Google Sign-In button appeared on screen, it returned `"no_login_screen_needed"` and treated the run as authenticated for `acct` without checking what account the app was actually signed in as. When a picker appeared without `target_email`, lines 106–110 clicked the **first visible email containing `@`**, substituting a completely different identity!
   - Lines 216 & 244–247: Inside the `for acct in chosen_accounts:` loop, `vitals` was overwritten each iteration so top-level telemetry reflected only the final iteration.

---

## 3. Conflation Matrix Across Five Distinct Identity Concepts

Per `01_ACCOUNT_CONTRACT.md`, five distinct concepts were collapsed into one in `1ad9e911`:

| Concept | What `1ad9e911` Did (Conflated) | V12-A Rev 2 (`e0c501e`) Status | V12-C Target Contract |
|---|---|---|---|
| **1. Android Device** | Hardcoded `[REDACTED_SERIAL]` in `worker.js` & `cloud_daemon.py`; treated device presence as tester fleet. | Replaced with `registered_devices` (`device_id` + per-device HMAC secret hash); env requires explicit `GOOTESTER_ADB_SERIAL`. | Explicit `discover_device_state()` (`ready` / `offline` / `unauthorized` / `disconnected`), pinned serial + single active lease with monotonic fencing token, hardware health preflight (OS/model/battery/thermal/storage/connectivity). |
| **2. OS Profile / OS Account** | Scraped `dumpsys account` emails and uploaded raw list in heartbeats; claimed `len(accounts)` as `"accounts_verified_on_device"`. | Removed `dumpsys account` scraping & rejected `accounts` fields in `/api/worker/v2/heartbeat`. | Never uploads raw emails or credentials. Operator maintains approved opaque IDs (`qa_acct_01`..`qa_acct_20`); any local mapping to test-fixture selectors stays strictly local in gitignored `.env.v12c.local` and is redacted in all outputs. |
| **3. Google Play Identity** | Opened `market://details?id=...` and tapped Play Store Install/Update buttons as part of every patrol. | Removed Play Store UI automation (`com.android.vending` blocked in `BLOCKED_EXTERNAL_PACKAGES`). | Strictly prohibited: zero Play Store opt-in cycling, zero Google account creation/deletion, zero credential modification. |
| **4. Application Login / Session Identity** | Assumed `no_login_screen_needed` or clicking first `@` email meant the app was authenticated as `acct`. | Single-session `run_app_qa_session` with no identity claim. | Explicit per-identity lifecycle (`planned -> awaiting_identity -> verified -> running -> completed|failed|skipped|blocked|cancelled`). Requires independent session verification via supported app/fixture interface; security challenges/CAPTCHAs halt (`security_challenge_blocked`); session mismatch or unverifiable identity records `blocked` / `identity_unverified` (or separately labeled `anonymous_smoke` only when explicitly authorized); app restart/PID change invalidates prior verification and forces re-verification. |
| **5. Human Tester** | Equated automated device patrols with Google Play closed-testing human tester participation (`ALL_8_ACCOUNTS` -> tester metrics). | Separated `human_tester_enrollments` from `qa_runs`. | Completing 1..20 automated QA identities on a physical handset is strictly labeled automated QA and **never** increments human tester counts, opt-ins, or Google Play eligibility (`C-025`). |

---

## 4. V12-C Remediation Summary

Based on this baseline audit, V12-C introduces:
1. `agent/account_contract.py`: Explicit operator-approved opaque account inventory, selection modes (`explicit_list`, `all_approved`, `single_identity`), configurable limit (default 20, max 20), zero silent truncation (`C-001`–`C-004`), explicit non-expanding legacy `ALL_8_ACCOUNTS` rejection/compatibility guard (`C-005`), per-identity lifecycle state machine, and separated count accounting (`requested`, `eligible`, `excluded`, `attempted`, `verified`, `completed`, `skipped`, `failed`, `blocked`).
2. `agent/adb_core.py` + `agent/runner_v12c.py`: Device state discovery (`C-009`), hardware health preflight & unsafe thermal/battery stop (`C-012`, `C-015`), destructive command rejection (`C-016`), package/version/authorization precheck (`C-011`), independent app session verification, security challenge halt (`C-007`), restart PID re-verification (`C-008`), deterministic test-case contract with distinct outcomes (`C-013`, `C-014`), scoped logcat/screenshot redaction (`C-022`), and artifact integrity/missing verification (`C-023`, `C-024`).
3. `agent/cloud_daemon.py`: Durable per-identity checkpoint store & crash-resume without duplicating completed identities (`C-019`), bounded retry on transient network/5xx failures (`C-020`), and immediate halt without retry loop on `401`/`403` permanent auth failures (`C-021`), while preserving 100% backward compatibility with all V12-A exports and `tests_py/test_agent_v12.py`.
