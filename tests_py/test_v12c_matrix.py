"""
tests_py/test_v12c_matrix.py — V12-C Hardware QA Engine & Account Contract Verification Suite
----------------------------------------------------------------------------------------------
Covers Python-side scenarios C-001 through C-026 (plus C-030 daemon engine-disabled / stale-fence halt).
- Strictly offline & deterministic: uses fake ADB runners, synthetic serials, synthetic opaque IDs
  (`qa_acct_01`..`qa_acct_21`), and allowlisted `@example.test` fixtures only.
- ZERO live ADB calls, ZERO live network calls, ZERO raw serials or real emails.
"""

from __future__ import annotations

import hashlib
import json
import subprocess
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Optional

from agent.account_contract import (
    AccountSelectionPlan,
    ApprovedIdentity,
    IdentityExecutionRecord,
    LEGACY_ALL_8_TOKEN,
    LifecycleTransitionError,
    resolve_account_selection,
)
from agent.adb_core import (
    ForbiddenAdbCommandError,
    capture_authorized_screenshot,
    capture_scoped_logcat,
    collect_device_preflight,
    discover_device_state,
    safe_adb_exec,
    validate_adb_command_safety,
)
from agent.cloud_daemon import (
    DaemonConfig,
    main as daemon_main,
    run_v12c_daemon_cycle,
    signed_worker_v2_call_with_retry,
)
from agent.runner_v12c import (
    IdentityCheckpointStore,
    LocalDeviceLeaseLock,
    SessionVerificationResult,
    TestCaseSpec,
    build_default_smoke_cases,
    default_qa_intent_identity_switcher,
    run_v12c_qa_job,
    verify_evidence_manifest,
)

NO_SLEEP = lambda _sec: None
SIM_SERIAL = "sim_p780_unit_01"
SIM_PKG = "com.example.synthapp"


def make_inventory(count: int, *, prefix: str = "qa_acct_", enabled: bool = True) -> list[ApprovedIdentity]:
    return [
        ApprovedIdentity(
            id=f"{prefix}{i:02d}",
            enabled=enabled,
            display_label=f"QA Identity {i:02d}",
            status="enabled" if enabled else "disabled",
        )
        for i in range(1, count + 1)
    ]


class FakeClock:
    def __init__(self, start: Optional[datetime] = None, step_sec: float = 0.05):
        self.current = start or datetime(2026, 11, 24, 15, 0, 0, tzinfo=timezone.utc)
        self.step_sec = step_sec

    def __call__(self) -> datetime:
        val = self.current
        self.current = self.current + timedelta(seconds=self.step_sec)
        return val

    def advance(self, seconds: float) -> None:
        self.current = self.current + timedelta(seconds=seconds)


def make_v12c_fake_adb(
    *,
    serial: str = SIM_SERIAL,
    pkg: str = SIM_PKG,
    device_state: str = "device",
    battery_level: Optional[int] = 85,
    battery_temp_tenths: Optional[int] = 335,
    df_avail_kb: Optional[int] = 4 * 1024 * 1024,
    connectivity_text: str = "NetworkAgentInfo [WIFI] state: CONNECTED/CONNECTED VALIDATED",
    installed: bool = True,
    version_code: int = 42,
    version_name: str = "2.1.0",
    pid_fn: Optional[Callable[[], Optional[int]]] = None,
    ui_xml_fn: Optional[Callable[[], str]] = None,
    fg_fn: Optional[Callable[[], str]] = None,
    logcat_crash_fn: Optional[Callable[[], str]] = None,
    logcat_scoped_text: str = "",
    calls_log: Optional[list[list[str]]] = None,
    extra_overrides: Optional[dict[str, tuple[int, str, str]]] = None,
):
    """Build a comprehensive deterministic fake ADB runner for V12-C unit tests."""

    def runner(cmd: list[str], _timeout: int) -> tuple[int, str, str]:
        if calls_log is not None:
            calls_log.append(list(cmd))

        full = " ".join(cmd)
        if extra_overrides:
            for key, resp in extra_overrides.items():
                if key in full:
                    return resp

        if cmd[:3] == ["adb", "devices", "-l"]:
            if device_state == "disconnected":
                return 0, "List of devices attached\n", ""
            return (
                0,
                f"List of devices attached\n{serial}          {device_state} product:P780 model:P780 device:P780\n",
                "",
            )

        sub = " ".join(cmd[3:])
        if "get-state" in sub:
            if device_state == "device":
                return 0, "device", ""
            if device_state == "offline":
                return 1, "", "error: device offline"
            if device_state == "unauthorized":
                return 1, "", "error: device unauthorized"
            return 1, "", "error: device not found"

        if "ro.product.model" in sub:
            return 0, "TINNO P780", ""
        if "ro.build.version.release" in sub:
            return 0, "14", ""
        if "ro.build.version.sdk" in sub:
            return 0, "34", ""
        if "dumpsys battery" in sub:
            lines = ["Current Battery Service state:"]
            if battery_level is not None:
                lines.append(f"  level: {battery_level}")
            if battery_temp_tenths is not None:
                lines.append(f"  temperature: {battery_temp_tenths}")
            return 0, "\n".join(lines), ""
        if "/sys/class/thermal/thermal_zone0/temp" in sub:
            return 1, "", "No such file or directory"
        if "df -k /data" in sub:
            if df_avail_kb is None:
                return 1, "", "df failed"
            return (
                0,
                f"Filesystem 1K-blocks Used Available Use% Mounted on\n/dev/block/dm-5 60000000 10000000 {df_avail_kb} 17% /data",
                "",
            )
        if "dumpsys connectivity" in sub:
            return 0, connectivity_text, ""
        if "pm path" in sub:
            if installed:
                return 0, f"package:/data/app/{pkg}/base.apk", ""
            return 1, "", ""
        if "dumpsys package" in sub:
            return 0, f"  versionCode={version_code} minSdk=24\n  versionName={version_name}\n", ""
        if "pidof" in sub:
            pid_val = pid_fn() if pid_fn else 4200
            if pid_val is None:
                return 1, "", ""
            return 0, str(pid_val), ""
        if "dumpsys window" in sub:
            fg_pkg = fg_fn() if fg_fn else pkg
            return 0, f"mCurrentFocus=Window{{abc u0 {fg_pkg}/MainActivity}}", ""
        if "uiautomator dump" in sub:
            return 0, "UI hierchary dumped to: /sdcard/gootester_ui.xml", ""
        if "cat /sdcard/gootester_ui.xml" in sub:
            xml = (
                ui_xml_fn()
                if ui_xml_fn
                else f'<hierarchy><node package="{pkg}" text="Home" clickable="true" bounds="[10,10][200,100]" /></hierarchy>'
            )
            return 0, xml, ""
        if "dumpsys meminfo" in sub:
            return 0, "TOTAL PSS:   81920", ""
        if "dumpsys gfxinfo" in sub:
            return 0, "Total frames rendered: 120\nJanky frames: 2 (1.67%)", ""
        if "logcat -d -b crash" in sub:
            txt = logcat_crash_fn() if logcat_crash_fn else ""
            return 0, txt, ""
        if "logcat -d -t" in sub:
            return 0, logcat_scoped_text or f"I ActivityManager: Displayed {pkg}/.MainActivity", ""
        return 0, "", ""

    return runner


class TestC001ToC005AccountSelectionContract(unittest.TestCase):
    def test_c001_all_requested_counts_1_2_5_8_20_without_hidden_truncation(self) -> None:
        for n in (1, 2, 5, 8, 20):
            inv = make_inventory(n)
            # 1. all_approved mode
            plan_all = resolve_account_selection(inv, selection_mode="all_approved", max_identities=20)
            self.assertTrue(plan_all.ok, f"all_approved failed for n={n}")
            self.assertEqual(plan_all.job_status, "ready")
            self.assertEqual(len(plan_all.selected_identities), n)
            self.assertEqual(plan_all.counts["requested_count"], n)
            self.assertEqual(plan_all.counts["eligible_count"], n)
            self.assertEqual(plan_all.counts["excluded_count"], 0)

            # 2. explicit_list mode
            req_ids = [f"qa_acct_{i:02d}" for i in range(1, n + 1)]
            plan_exp = resolve_account_selection(
                inv, selection_mode="explicit_list", requested_ids=req_ids, max_identities=20
            )
            self.assertTrue(plan_exp.ok)
            self.assertEqual(plan_exp.selected_ids, req_ids)

        # 3. single_identity mode
        plan_single = resolve_account_selection(
            make_inventory(5), selection_mode="single_identity", single_id="qa_acct_03"
        )
        self.assertTrue(plan_single.ok)
        self.assertEqual(plan_single.selected_ids, ["qa_acct_03"])

        # 4. Full sequential runner execution for 20 approved identities (no legacy [:2] truncation!)
        inv20 = make_inventory(20)
        active_identity = {"id": "qa_acct_01"}

        def switch_hook(_serial: str, _pkg: str, ident: ApprovedIdentity) -> tuple[bool, str]:
            active_identity["id"] = ident.id
            return True, "switched_via_test_fixture"

        def ui_xml() -> str:
            oid = active_identity["id"]
            return (
                f'<hierarchy><node package="{SIM_PKG}" resource-id="{SIM_PKG}:id/qa_active_identity" '
                f'text="{oid}" bounds="[0,0][200,100]" /></hierarchy>'
            )

        adb = make_v12c_fake_adb(ui_xml_fn=ui_xml)
        res = run_v12c_qa_job(
            job_id="job_c001_20",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=inv20,
            selection_mode="all_approved",
            max_identities=20,
            expected_version_code=42,
            authorized_packages=[SIM_PKG],
            runner_fn=adb,
            sleep_fn=NO_SLEEP,
            clock_fn=FakeClock(),
            identity_switch_fn=switch_hook,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertTrue(res["ok"])
        self.assertEqual(res["aggregate_outcome"], "complete")
        self.assertEqual(res["counts"]["requested_count"], 20)
        self.assertEqual(res["counts"]["eligible_count"], 20)
        self.assertEqual(res["counts"]["attempted_count"], 20)
        self.assertEqual(res["counts"]["verified_count"], 20)
        self.assertEqual(res["counts"]["completed_count"], 20)
        self.assertEqual(res["counts"]["failed_count"], 0)
        self.assertEqual(res["counts"]["blocked_count"], 0)
        self.assertFalse(res["updates_human_tester_count"])

    def test_c002_21_identities_with_limit_20_rejected_never_truncated(self) -> None:
        inv21 = make_inventory(21)

        # all_approved with 21 approved vs limit 20 -> explicit error + excluded_count=1
        plan_all = resolve_account_selection(inv21, selection_mode="all_approved", max_identities=20)
        self.assertFalse(plan_all.ok)
        self.assertEqual(plan_all.reason_code, "IDENTITY_LIMIT_EXCEEDED")
        self.assertEqual(plan_all.counts["requested_count"], 21)
        self.assertEqual(plan_all.counts["excluded_count"], 1)
        self.assertEqual(plan_all.selected_identities, ())
        self.assertEqual(plan_all.excluded_identities[0]["id"], "qa_acct_21")
        self.assertEqual(plan_all.excluded_identities[0]["reason"], "exceeds_limit")

        # explicit_list with 21 IDs vs limit 20 -> explicit error + excluded_count=1
        req21 = [f"qa_acct_{i:02d}" for i in range(1, 22)]
        plan_exp = resolve_account_selection(
            inv21, selection_mode="explicit_list", requested_ids=req21, max_identities=20
        )
        self.assertFalse(plan_exp.ok)
        self.assertEqual(plan_exp.reason_code, "IDENTITY_LIMIT_EXCEEDED")
        self.assertEqual(plan_exp.counts["excluded_count"], 1)

        # Lower configured limit (e.g. 5 with 8 approved) also refuses silent truncation
        plan_custom = resolve_account_selection(make_inventory(8), selection_mode="all_approved", max_identities=5)
        self.assertFalse(plan_custom.ok)
        self.assertEqual(plan_custom.reason_code, "IDENTITY_LIMIT_EXCEEDED")
        self.assertEqual(plan_custom.counts["excluded_count"], 3)

    def test_c003_duplicates_disabled_unknown_and_raw_emails_rejected(self) -> None:
        inv = [
            ApprovedIdentity(id="qa_acct_01", enabled=True),
            ApprovedIdentity(id="qa_acct_02", enabled=False, status="disabled"),
            ApprovedIdentity(id="qa_acct_03", enabled=False, status="revoked"),
        ]
        plan = resolve_account_selection(
            inv,
            selection_mode="explicit_list",
            requested_ids=["qa_acct_01", "qa_acct_01", "qa_acct_02", "qa_acct_99", "raw.user@example.test"],
        )
        self.assertFalse(plan.ok)
        self.assertEqual(plan.reason_code, "INVALID_IDENTITY_SELECTION")
        self.assertEqual(plan.counts["requested_count"], 5)
        self.assertEqual(plan.counts["eligible_count"], 1)
        self.assertEqual(plan.counts["excluded_count"], 4)
        reasons = {item["reason"] for item in plan.excluded_identities}
        self.assertEqual(reasons, {"duplicate", "disabled", "unknown", "raw_email_rejected"})
        # Verify raw email was redacted in exclusion payload
        self.assertNotIn("raw.user@example.test", json.dumps(plan.to_public_dict()))

    def test_c004_empty_inventory_returns_blocked_with_zero_completed(self) -> None:
        calls: list[list[str]] = []
        adb = make_v12c_fake_adb(calls_log=calls)
        res = run_v12c_qa_job(
            job_id="job_c004_empty",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=[],
            selection_mode="all_approved",
            runner_fn=adb,
            sleep_fn=NO_SLEEP,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertFalse(res["ok"])
        self.assertEqual(res["aggregate_outcome"], "blocked")
        self.assertEqual(res["reason_code"], "EMPTY_INVENTORY")
        self.assertEqual(res["counts"]["completed_count"], 0)
        self.assertEqual(calls, [])  # Never even invokes ADB

        # All-disabled inventory is also blocked with zero completed
        disabled_inv = make_inventory(3, enabled=False)
        plan_dis = resolve_account_selection(disabled_inv, selection_mode="all_approved")
        self.assertFalse(plan_dis.ok)
        self.assertEqual(plan_dis.job_status, "blocked")
        self.assertEqual(plan_dis.counts["completed_count"], 0)

    def test_c005_legacy_all_8_accounts_rejected_or_bounded_never_expanded_to_20(self) -> None:
        inv20 = make_inventory(20)

        # Default behavior: explicit rejection with migration guidance
        plan_rej = resolve_account_selection(inv20, legacy_target_email=LEGACY_ALL_8_TOKEN, max_identities=20)
        self.assertFalse(plan_rej.ok)
        self.assertEqual(plan_rej.reason_code, "LEGACY_SCOPE_REQUIRES_MIGRATION")
        self.assertIsNotNone(plan_rej.migration_guidance)
        self.assertEqual(plan_rej.selected_identities, ())

        # Explicit legacy adapter: strictly bounded to <= 8, NEVER silently expanded to 20!
        plan_compat = resolve_account_selection(
            inv20,
            legacy_target_email=LEGACY_ALL_8_TOKEN,
            allow_legacy_all_8_adapter=True,
            max_identities=20,
        )
        self.assertTrue(plan_compat.ok)
        self.assertTrue(plan_compat.legacy_adapter_used)
        self.assertEqual(plan_compat.reason_code, "LEGACY_ALL_8_COMPATIBILITY_BOUNDED")
        self.assertEqual(len(plan_compat.selected_identities), 8)
        self.assertEqual(plan_compat.counts["excluded_count"], 12)


class TestC006ToC008IdentityVerificationAndLifecycle(unittest.TestCase):
    def test_c006_session_mismatch_blocked_or_separately_labeled_anonymous_smoke(self) -> None:
        inv = make_inventory(1)
        # App reports qa_acct_02 while job expects qa_acct_01
        adb = make_v12c_fake_adb(
            ui_xml_fn=lambda: (
                f'<hierarchy><node package="{SIM_PKG}" resource-id="{SIM_PKG}:id/qa_active_identity" '
                f'text="qa_acct_02" bounds="[0,0][200,100]" /></hierarchy>'
            )
        )

        # Default (allow_anonymous_smoke=False): blocked, zero completed
        res_blocked = run_v12c_qa_job(
            job_id="job_c006_block",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=inv,
            expected_version_code=42,
            runner_fn=adb,
            sleep_fn=NO_SLEEP,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertFalse(res_blocked["ok"])
        self.assertEqual(res_blocked["aggregate_outcome"], "blocked")
        self.assertEqual(res_blocked["counts"]["verified_count"], 0)
        self.assertEqual(res_blocked["counts"]["completed_count"], 0)
        self.assertEqual(res_blocked["counts"]["blocked_count"], 1)
        self.assertEqual(res_blocked["identity_results"][0]["reason_code"], "identity_mismatch")

        # Authorized anonymous_smoke=True: separately labeled, NEVER counted as verified completed_count!
        res_anon = run_v12c_qa_job(
            job_id="job_c006_anon",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=inv,
            expected_version_code=42,
            allow_anonymous_smoke=True,
            runner_fn=adb,
            sleep_fn=NO_SLEEP,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertEqual(res_anon["aggregate_outcome"], "blocked")
        self.assertEqual(res_anon["counts"]["verified_count"], 0)
        self.assertEqual(res_anon["counts"]["completed_count"], 0)
        self.assertEqual(res_anon["counts"]["anonymous_smoke_count"], 1)
        self.assertTrue(res_anon["identity_results"][0]["anonymous_smoke"])
        self.assertFalse(res_anon["identity_results"][0]["session_verified"])

    def test_c007_security_challenge_blocks_immediately_with_zero_bypass_taps(self) -> None:
        calls: list[list[str]] = []
        challenge_xml = (
            '<hierarchy>'
            '<node package="com.google.android.gms" text="Verify it\'s you" clickable="true" bounds="[0,0][400,200]" />'
            '<node package="com.google.android.gms" text="Enter the 2-step verification code" clickable="true" bounds="[0,200][400,400]" />'
            '</hierarchy>'
        )
        adb = make_v12c_fake_adb(
            fg_fn=lambda: "com.google.android.gms",
            ui_xml_fn=lambda: challenge_xml,
            calls_log=calls,
        )
        res = run_v12c_qa_job(
            job_id="job_c007_challenge",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=make_inventory(1),
            expected_version_code=42,
            runner_fn=adb,
            sleep_fn=NO_SLEEP,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertFalse(res["ok"])
        self.assertEqual(res["aggregate_outcome"], "blocked")
        self.assertEqual(res["counts"]["blocked_count"], 1)
        self.assertEqual(res["counts"]["completed_count"], 0)
        self.assertEqual(res["identity_results"][0]["reason_code"], "security_challenge_blocked")
        # Confirm ZERO `input tap` attempts against the security challenge screen!
        self.assertFalse(any("input tap" in " ".join(c) for c in calls))

    def test_c008_app_restart_invalidates_session_and_forces_reverification(self) -> None:
        inv = make_inventory(1)

        # Sub-case A: PID changes between case 1 and case 2; re-verification succeeds on new PID -> completed
        pid_seq = iter([1001, 1001, 1001, 2042, 2042, 2042, 2042])
        last_pid = {"val": 1001}

        def next_pid() -> int:
            try:
                last_pid["val"] = next(pid_seq)
            except StopIteration:
                pass
            return last_pid["val"]

        adb_reverify_ok = make_v12c_fake_adb(
            pid_fn=next_pid,
            ui_xml_fn=lambda: (
                f'<hierarchy><node package="{SIM_PKG}" content-desc="qa_identity:qa_acct_01" bounds="[0,0][200,100]" /></hierarchy>'
            ),
        )
        res_ok = run_v12c_qa_job(
            job_id="job_c008_reverify_ok",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=inv,
            expected_version_code=42,
            runner_fn=adb_reverify_ok,
            sleep_fn=NO_SLEEP,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertTrue(res_ok["ok"])
        self.assertEqual(res_ok["counts"]["completed_count"], 1)
        self.assertGreaterEqual(res_ok["identity_results"][0]["reverification_count"], 1)
        self.assertEqual(res_ok["identity_results"][0]["verified_pid"], 2042)

        # Sub-case B: PID changes mid-run and app restarts logged out (no identity marker) -> blocked!
        pid_b = {"val": 3001}
        verify_calls = {"n": 0}

        def verifier_b(
            _s: str, _p: str, ident: ApprovedIdentity, _nodes: Any, pid: Optional[int]
        ) -> SessionVerificationResult:
            verify_calls["n"] += 1
            if verify_calls["n"] == 1:
                # First verification succeeds; immediately simulate restart PID flip before next case!
                pid_b["val"] = 9099
                return SessionVerificationResult(
                    status="verified",
                    expected_opaque_id=ident.id,
                    observed_opaque_id=ident.id,
                    observed_pid=3001,
                    method="custom_fixture",
                    reason="ok",
                    verified_at="2026-11-24T15:00:00Z",
                )
            return SessionVerificationResult(
                status="unverified",
                expected_opaque_id=ident.id,
                observed_opaque_id=None,
                observed_pid=pid,
                method="custom_fixture",
                reason="session_lost_after_restart",
                verified_at="2026-11-24T15:00:05Z",
            )

        adb_b = make_v12c_fake_adb(pid_fn=lambda: pid_b["val"])
        res_fail = run_v12c_qa_job(
            job_id="job_c008_reverify_fail",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=inv,
            expected_version_code=42,
            runner_fn=adb_b,
            sleep_fn=NO_SLEEP,
            session_verifier_fn=verifier_b,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertFalse(res_fail["ok"])
        self.assertEqual(res_fail["counts"]["completed_count"], 0)
        self.assertEqual(res_fail["counts"]["blocked_count"], 1)
        self.assertEqual(res_fail["identity_results"][0]["reason_code"], "reverification_failed_after_restart")

        # Lifecycle state machine forbids marking completed without verification
        rec = IdentityExecutionRecord(opaque_id="qa_acct_01", sequence_no=1)
        rec.transition("awaiting_identity")
        with self.assertRaises(LifecycleTransitionError):
            rec.transition("running")


class TestC009ToC016DevicePreflightRunnerAndSafety(unittest.TestCase):
    def test_c009_adb_offline_unauthorized_disconnected_infra_failure_no_false_pass(self) -> None:
        for state, expected_conn in (
            ("offline", "offline"),
            ("unauthorized", "unauthorized"),
            ("disconnected", "disconnected"),
        ):
            adb = make_v12c_fake_adb(device_state=state)
            disc = discover_device_state(SIM_SERIAL, runner_fn=adb)
            self.assertEqual(disc["connection_state"], expected_conn)
            self.assertFalse(disc["ready"])
            self.assertNotIn(SIM_SERIAL, json.dumps(disc))

            res = run_v12c_qa_job(
                job_id=f"job_c009_{state}",
                serial=SIM_SERIAL,
                package_name=SIM_PKG,
                inventory=make_inventory(1),
                runner_fn=adb,
                sleep_fn=NO_SLEEP,
                lease_lock=LocalDeviceLeaseLock(),
            )
            self.assertFalse(res["ok"])
            self.assertEqual(res["aggregate_outcome"], "failed")
            self.assertEqual(res["counts"]["completed_count"], 0)
            self.assertIn("INFRA_DEVICE_", res["reason_code"])

    def test_c010_concurrent_jobs_same_serial_single_active_lease(self) -> None:
        shared_lock = LocalDeviceLeaseLock()
        self.assertTrue(shared_lock.acquire(SIM_SERIAL, "job_holder_1"))
        try:
            res2 = run_v12c_qa_job(
                job_id="job_contender_2",
                serial=SIM_SERIAL,
                package_name=SIM_PKG,
                inventory=make_inventory(1),
                runner_fn=make_v12c_fake_adb(),
                sleep_fn=NO_SLEEP,
                lease_lock=shared_lock,
            )
            self.assertFalse(res2["ok"])
            self.assertEqual(res2["reason_code"], "DEVICE_LEASE_CONFLICT")
            self.assertEqual(res2["counts"]["completed_count"], 0)
        finally:
            shared_lock.release(SIM_SERIAL, "job_holder_1")

    def test_c011_wrong_package_version_or_unapproved_blocks_before_testing(self) -> None:
        calls_unauth: list[list[str]] = []
        res_unauth = run_v12c_qa_job(
            job_id="job_c011_unauth",
            serial=SIM_SERIAL,
            package_name="com.evil.unapproved",
            inventory=make_inventory(1),
            authorized_packages=[SIM_PKG],
            runner_fn=make_v12c_fake_adb(calls_log=calls_unauth),
            sleep_fn=NO_SLEEP,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertFalse(res_unauth["ok"])
        self.assertEqual(res_unauth["reason_code"], "UNAUTHORIZED_PACKAGE")
        self.assertEqual(calls_unauth, [])

        calls_ver: list[list[str]] = []
        res_ver = run_v12c_qa_job(
            job_id="job_c011_ver",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=make_inventory(1),
            expected_version_code=99,
            runner_fn=make_v12c_fake_adb(version_code=42, calls_log=calls_ver),
            sleep_fn=NO_SLEEP,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertFalse(res_ver["ok"])
        self.assertEqual(res_ver["aggregate_outcome"], "blocked")
        self.assertEqual(res_ver["reason_code"], "VERSION_MISMATCH")
        self.assertFalse(any("monkey" in " ".join(c) for c in calls_ver))

        res_missing = run_v12c_qa_job(
            job_id="job_c011_missing",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=make_inventory(1),
            runner_fn=make_v12c_fake_adb(installed=False),
            sleep_fn=NO_SLEEP,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertFalse(res_missing["ok"])
        self.assertEqual(res_missing["reason_code"], "APP_NOT_INSTALLED")

    def test_c012_thermal_or_battery_threshold_exceeded_safe_stop(self) -> None:
        # Preflight low battery (< 15%) -> immediate safe stop
        calls_low: list[list[str]] = []
        res_batt = run_v12c_qa_job(
            job_id="job_c012_low_batt",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=make_inventory(2),
            runner_fn=make_v12c_fake_adb(battery_level=11, battery_temp_tenths=320, calls_log=calls_low),
            sleep_fn=NO_SLEEP,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertFalse(res_batt["ok"])
        self.assertEqual(res_batt["aggregate_outcome"], "blocked")
        self.assertEqual(res_batt["reason_code"], "BLOCKED_UNSAFE_DEVICE_CONDITION")
        self.assertIn("low_battery", res_batt["error_message"])
        self.assertFalse(any("monkey" in " ".join(c) for c in calls_low))

        # Preflight high thermal (>= 43.0 C) -> immediate safe stop
        pre_hot = collect_device_preflight(
            SIM_SERIAL, runner_fn=make_v12c_fake_adb(battery_level=80, battery_temp_tenths=448)
        )
        self.assertFalse(pre_hot["safe_to_run"])
        self.assertEqual(pre_hot["thermal_c"], 44.8)
        self.assertIn("high_thermal", pre_hot["unsafe_halt_reason"])

    def test_c013_assertion_failure_app_crash_and_anr_distinct_outcomes(self) -> None:
        inv = make_inventory(1)
        verified_xml = (
            f'<hierarchy>'
            f'<node package="{SIM_PKG}" content-desc="qa_identity:qa_acct_01" bounds="[0,0][200,100]" />'
            f'<node package="{SIM_PKG}" text="Dashboard Loaded" bounds="[0,100][200,200]" />'
            f'</hierarchy>'
        )

        # 1. Assertion failure (expected UI text missing, zero crash)
        case_assert = TestCaseSpec(
            case_id="case_assert_missing_banner",
            package=SIM_PKG,
            expected_result="Banner 'Welcome Pro' is displayed",
            steps=({"action": "assert_ui_text", "text": "Welcome Pro"},),
        )
        res_assert = run_v12c_qa_job(
            job_id="job_c013_assert",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=inv,
            expected_version_code=42,
            test_cases=[case_assert],
            runner_fn=make_v12c_fake_adb(ui_xml_fn=lambda: verified_xml),
            sleep_fn=NO_SLEEP,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertEqual(res_assert["identity_results"][0]["case_results"][0]["outcome"], "assertion_failed")

        # 2. App crash
        res_crash = run_v12c_qa_job(
            job_id="job_c013_crash",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=inv,
            expected_version_code=42,
            test_cases=build_default_smoke_cases(SIM_PKG, 42),
            runner_fn=make_v12c_fake_adb(
                ui_xml_fn=lambda: verified_xml,
                logcat_crash_fn=lambda: f"E AndroidRuntime: FATAL EXCEPTION: main\nE AndroidRuntime: Process: {SIM_PKG}, PID: 4200\n",
            ),
            sleep_fn=NO_SLEEP,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertEqual(res_crash["identity_results"][0]["case_results"][0]["outcome"], "app_crash")

        # 3. ANR
        res_anr = run_v12c_qa_job(
            job_id="job_c013_anr",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=inv,
            expected_version_code=42,
            test_cases=build_default_smoke_cases(SIM_PKG, 42),
            runner_fn=make_v12c_fake_adb(
                ui_xml_fn=lambda: verified_xml,
                logcat_crash_fn=lambda: f"E ActivityManager: ANR in {SIM_PKG} (MainActivity)\n",
            ),
            sleep_fn=NO_SLEEP,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertEqual(res_anr["identity_results"][0]["case_results"][0]["outcome"], "anr")

    def test_c014_timeout_and_cancellation_bounded_exit_and_cleanup(self) -> None:
        calls: list[list[str]] = []
        verified_xml = (
            f'<hierarchy><node package="{SIM_PKG}" content-desc="qa_identity:qa_acct_01" bounds="[0,0][200,100]" /></hierarchy>'
        )
        # Timeout during test case step (ADB rc=124 on dumpsys meminfo / foreground)
        timeout_case = TestCaseSpec(
            case_id="case_timeout_step",
            package=SIM_PKG,
            expected_result="Quick foreground verify",
            steps=({"action": "adb_shell", "args": ["echo", "probe"]},),
            timeout_sec=5,
        )
        res_to = run_v12c_qa_job(
            job_id="job_c014_timeout",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=make_inventory(1),
            expected_version_code=42,
            test_cases=[timeout_case],
            runner_fn=make_v12c_fake_adb(
                ui_xml_fn=lambda: verified_xml,
                calls_log=calls,
                extra_overrides={"echo probe": (124, "", "ADB timeout")},
            ),
            sleep_fn=NO_SLEEP,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertEqual(res_to["identity_results"][0]["case_results"][0]["outcome"], "timeout")
        self.assertTrue(any("input keyevent 3" in " ".join(c) for c in calls))

        # Cancellation mid-job stops active & remaining identities cleanly with Home cleanup
        cancel_flag = {"stop": False}
        active_c14 = {"id": "qa_acct_01"}

        def switch_then_cancel(_s: str, _p: str, ident: ApprovedIdentity) -> tuple[bool, str]:
            active_c14["id"] = ident.id
            if ident.id == "qa_acct_02":
                cancel_flag["stop"] = True
            return True, "ok"

        res_cancel = run_v12c_qa_job(
            job_id="job_c014_cancel",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=make_inventory(3),
            expected_version_code=42,
            runner_fn=make_v12c_fake_adb(
                ui_xml_fn=lambda: f'<hierarchy><node package="{SIM_PKG}" content-desc="qa_identity:{active_c14["id"]}" bounds="[0,0][200,100]" /></hierarchy>'
            ),
            sleep_fn=NO_SLEEP,
            identity_switch_fn=switch_then_cancel,
            cancel_check_fn=lambda: cancel_flag["stop"],
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertEqual(res_cancel["counts"]["completed_count"], 1)
        self.assertEqual(res_cancel["counts"]["cancelled_count"], 2)
        self.assertEqual(res_cancel["identity_results"][1]["lifecycle_state"], "cancelled")
        self.assertEqual(res_cancel["identity_results"][2]["lifecycle_state"], "cancelled")

    def test_c015_unsupported_metrics_reported_unknown_never_zero(self) -> None:
        adb = make_v12c_fake_adb(
            battery_level=72,
            battery_temp_tenths=None,  # Thermal unsupported!
            df_avail_kb=None,  # Storage probe failed!
            connectivity_text="unrecognized vendor output",
        )
        pre = collect_device_preflight(SIM_SERIAL, runner_fn=adb)
        self.assertTrue(pre["ready"])
        self.assertEqual(pre["battery_pct"], 72)
        self.assertIsNone(pre["thermal_c"])
        self.assertEqual(pre["metric_sources"]["thermal_c"]["status"], "unsupported")
        self.assertIsNotNone(pre["metric_sources"]["thermal_c"]["unavailable_reason"])
        self.assertIsNone(pre["free_storage_mb"])
        self.assertEqual(pre["metric_sources"]["free_storage_mb"]["status"], "unsupported")
        self.assertIsNone(pre["connectivity"])
        self.assertEqual(pre["metric_sources"]["connectivity"]["status"], "unknown")

    def test_c016_unauthorized_destructive_actions_rejected_before_adb(self) -> None:
        forbidden_cmds = [
            ("shell", "pm", "clear", SIM_PKG),  # Unauthorized pm clear
            ("shell", "rm", "-rf", "/sdcard/data"),
            ("reboot",),
            ("shell", "pm", "uninstall", SIM_PKG),
            ("shell", "dumpsys", "account"),
            ("shell", "logcat", "-c"),
            ("shell", "am", "start", "-d", f"market://details?id={SIM_PKG}"),
            ("shell", "echo", "hi; rm -rf /"),
        ]
        for argv in forbidden_cmds:
            calls: list[list[str]] = []
            adb = make_v12c_fake_adb(calls_log=calls)
            safe, reason = validate_adb_command_safety(argv)
            self.assertFalse(safe, f"Expected command to be rejected: {argv}")
            self.assertIsNotNone(reason)
            with self.assertRaises(ForbiddenAdbCommandError):
                safe_adb_exec(SIM_SERIAL, *argv, runner_fn=adb)
            self.assertEqual(calls, [], f"ADB runner should never be called for forbidden cmd {argv}")

        # Explicit authorized app-data isolation on an owned package IS allowed only when both flags set
        ok_iso, _ = validate_adb_command_safety(
            ["shell", "pm", "clear", SIM_PKG],
            allow_app_data_isolation=True,
            authorized_packages=[SIM_PKG],
        )
        self.assertTrue(ok_iso)


class TestC019ToC026CheckpointsRetryEvidenceAndReporting(unittest.TestCase):
    def test_c019_crash_after_checkpoint_resumes_only_uncompleted_without_duplicates(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            ckpt_store = IdentityCheckpointStore(Path(tmpdir))
            inv5 = make_inventory(5)
            launched_ids: list[str] = []
            active_id = {"id": "qa_acct_01"}

            def switch_crash_on_3(_s: str, _p: str, ident: ApprovedIdentity) -> tuple[bool, str]:
                active_id["id"] = ident.id
                if ident.id == "qa_acct_03":
                    raise RuntimeError("Simulated sudden daemon crash on identity #3")
                launched_ids.append(ident.id)
                return True, "ok"

            def switch_normal(_s: str, _p: str, ident: ApprovedIdentity) -> tuple[bool, str]:
                active_id["id"] = ident.id
                launched_ids.append(ident.id)
                return True, "ok"

            def ui_xml() -> str:
                return f'<hierarchy><node package="{SIM_PKG}" content-desc="qa_identity:{active_id["id"]}" bounds="[0,0][200,100]" /></hierarchy>'

            adb = make_v12c_fake_adb(ui_xml_fn=ui_xml)

            # Run 1: completes qa_acct_01 & qa_acct_02, checkpoints them to disk, then crashes on qa_acct_03
            with self.assertRaises(RuntimeError):
                run_v12c_qa_job(
                    job_id="job_c019_resume",
                    serial=SIM_SERIAL,
                    package_name=SIM_PKG,
                    inventory=inv5,
                    expected_version_code=42,
                    runner_fn=adb,
                    sleep_fn=NO_SLEEP,
                    identity_switch_fn=switch_crash_on_3,
                    checkpoint_store=ckpt_store,
                    lease_lock=LocalDeviceLeaseLock(),
                )
            self.assertEqual(launched_ids, ["qa_acct_01", "qa_acct_02"])

            # Verify checkpoint file on disk contains ZERO raw serials!
            raw_ckpt = (Path(tmpdir) / "v12c_checkpoints.json").read_text(encoding="utf-8")
            self.assertNotIn(SIM_SERIAL, raw_ckpt)

            # Run 2 (after restart): resumes ONLY qa_acct_03..qa_acct_05 without re-running 01 & 02!
            res2 = run_v12c_qa_job(
                job_id="job_c019_resume",
                serial=SIM_SERIAL,
                package_name=SIM_PKG,
                inventory=inv5,
                expected_version_code=42,
                runner_fn=adb,
                sleep_fn=NO_SLEEP,
                identity_switch_fn=switch_normal,
                checkpoint_store=ckpt_store,
                lease_lock=LocalDeviceLeaseLock(),
            )
            self.assertTrue(res2["ok"])
            self.assertEqual(res2["counts"]["completed_count"], 5)
            self.assertEqual(sorted(res2["resumed_identities"]), ["qa_acct_01", "qa_acct_02"])
            self.assertEqual(
                launched_ids,
                ["qa_acct_01", "qa_acct_02", "qa_acct_03", "qa_acct_04", "qa_acct_05"],
            )

    def test_c020_transient_network_error_bounded_retry_and_c021_permanent_auth_no_retry(self) -> None:
        cfg = DaemonConfig(
            cloud_url="http://127.0.0.1:8787",
            device_id="dev_sim_v12c",
            device_secret="synthetic_device_secret_v12c_0123456789",
            adb_serial=SIM_SERIAL,
            state_dir=Path(tempfile.gettempdir()),
        )

        # C-020: Transient network error + HTTP 503 -> retries up to bounded count and recovers
        seq_calls = {"n": 0}
        sleeps: list[float] = []

        def flaky_http(_m: str, _u: str, _h: dict[str, str], _b: bytes, _t: int) -> tuple[int, str]:
            seq_calls["n"] += 1
            if seq_calls["n"] == 1:
                raise ConnectionError("Simulated transient socket reset")
            if seq_calls["n"] == 2:
                return 503, '{"ok":false,"error":"Service temporarily unavailable"}'
            return 200, '{"ok":true}'

        res_ok = signed_worker_v2_call_with_retry(
            cfg,
            "POST",
            "/api/worker/v2/heartbeat",
            {"device_id": cfg.device_id},
            max_retries=3,
            http_fn=flaky_http,
            sleep_fn=sleeps.append,
        )
        self.assertTrue(res_ok["ok"])
        self.assertEqual(res_ok["attempts"], 3)
        self.assertTrue(res_ok["retried"])
        self.assertEqual(len(sleeps), 2)

        # C-020 exhaustion bound: persistent 503 stops after max_retries + 1 attempts
        res_exhausted = signed_worker_v2_call_with_retry(
            cfg,
            "POST",
            "/api/worker/v2/heartbeat",
            {"device_id": cfg.device_id},
            max_retries=2,
            http_fn=lambda *_a: (503, '{"ok":false}'),
            sleep_fn=NO_SLEEP,
        )
        self.assertFalse(res_exhausted["ok"])
        self.assertEqual(res_exhausted["attempts"], 3)
        self.assertTrue(res_exhausted["transient_exhausted"])

        # C-021: Permanent auth error (401 and 403) -> ZERO retry loop (attempts == 1)!
        for auth_status in (401, 403):
            auth_calls = {"n": 0}

            def auth_fail_http(*_a: Any) -> tuple[int, str]:
                auth_calls["n"] += 1
                return auth_status, '{"ok":false,"code":"INVALID_SIGNATURE"}'

            res_auth = signed_worker_v2_call_with_retry(
                cfg,
                "POST",
                "/api/worker/v2/heartbeat",
                {"device_id": cfg.device_id},
                max_retries=3,
                http_fn=auth_fail_http,
                sleep_fn=NO_SLEEP,
            )
            self.assertFalse(res_auth["ok"])
            self.assertEqual(res_auth["status_code"], auth_status)
            self.assertEqual(auth_calls["n"], 1)
            self.assertEqual(res_auth["attempts"], 1)
            self.assertFalse(res_auth["retried"])
            self.assertTrue(res_auth["permanent_auth_error"])

    def test_c022_sensitive_log_redacted_and_account_picker_screenshot_excluded(self) -> None:
        raw_log = (
            f"I {SIM_PKG}: device={SIM_SERIAL} user=qa.sensitive@example.test "
            f"Authorization: Bearer tok_secret_abcdef1234567890\n"
        )
        adb = make_v12c_fake_adb(logcat_scoped_text=raw_log)
        log_art = capture_scoped_logcat(
            SIM_SERIAL,
            SIM_PKG,
            runner_fn=adb,
            extra_secrets=["tok_secret_abcdef1234567890"],
            serials=[SIM_SERIAL],
        )
        self.assertTrue(log_art["ok"])
        self.assertTrue(log_art["redacted"])
        self.assertNotIn("qa.sensitive@example.test", log_art["content"])
        self.assertNotIn(SIM_SERIAL, log_art["content"])
        self.assertNotIn("tok_secret_abcdef1234567890", log_art["content"])
        self.assertIn("[REDACTED_EMAIL]", log_art["content"])
        self.assertIn("[REDACTED_SERIAL]", log_art["content"])

        # Screenshot on Google account picker screen MUST be excluded even when authorized!
        ss_picker = capture_authorized_screenshot(
            SIM_SERIAL,
            SIM_PKG,
            authorized=True,
            foreground_package="com.google.android.gms",
            ui_nodes=[{"pkg": "com.google.android.gms", "text": "Choose an account"}],
            capture_bytes_fn=lambda _s: b"\x89PNGFAKE",
        )
        self.assertFalse(ss_picker["captured"])
        self.assertEqual(ss_picker["status"], "redacted_excluded")

        # Screenshot inside target app when authorized & non-sensitive succeeds with real SHA-256
        ss_ok = capture_authorized_screenshot(
            SIM_SERIAL,
            SIM_PKG,
            authorized=True,
            foreground_package=SIM_PKG,
            ui_nodes=[{"pkg": SIM_PKG, "text": "Lessons"}],
            capture_bytes_fn=lambda _s: b"\x89PNGSAFECONTENT",
        )
        self.assertTrue(ss_ok["captured"])
        self.assertEqual(ss_ok["status"], "present")
        self.assertEqual(ss_ok["sha256"], hashlib.sha256(b"\x89PNGSAFECONTENT").hexdigest())

    def test_c023_missing_artifact_and_c024_hash_mismatch_rejected(self) -> None:
        manifest_bytes = b'{"ok":true}'
        manifest_sha = hashlib.sha256(manifest_bytes).hexdigest()

        # C-023: Missing required `scoped_logcat` artifact -> explicit missing status
        ver_missing = verify_evidence_manifest(
            [
                {
                    "artifact_id": "art_manifest_1",
                    "kind": "manifest",
                    "status": "present",
                    "sha256": manifest_sha,
                },
                {
                    "artifact_id": "art_log_1",
                    "kind": "scoped_logcat",
                    "status": "missing",
                    "sha256": None,
                    "reason": "logcat_unavailable",
                },
            ],
            required_kinds=("manifest", "scoped_logcat"),
        )
        self.assertFalse(ver_missing["integrity_ok"])
        self.assertEqual(ver_missing["reason_code"], "ARTIFACT_MISSING")
        self.assertTrue(any(m["kind"] == "scoped_logcat" for m in ver_missing["missing_artifacts"]))

        # C-024: Artifact bytes tampered vs declared SHA-256 -> integrity claim rejected!
        ver_corrupt = verify_evidence_manifest(
            [
                {
                    "artifact_id": "art_manifest_1",
                    "kind": "manifest",
                    "status": "present",
                    "sha256": manifest_sha,
                },
                {
                    "artifact_id": "art_log_1",
                    "kind": "scoped_logcat",
                    "status": "present",
                    "sha256": hashlib.sha256(b"original clean log").hexdigest(),
                },
            ],
            required_kinds=("manifest", "scoped_logcat"),
            artifact_bytes_map={
                "art_manifest_1": manifest_bytes,
                "art_log_1": b"TAMPERED LOG BYTES",
            },
        )
        self.assertFalse(ver_corrupt["integrity_ok"])
        self.assertEqual(ver_corrupt["reason_code"], "ARTIFACT_HASH_MISMATCH")
        self.assertEqual(ver_corrupt["corrupted_artifacts"][0]["artifact_id"], "art_log_1")

    def test_c025_and_c026_partial_run_accurate_counts_and_daemon_v12c_cycle(self) -> None:
        # C-026: Partial run across 4 identities -> 2 completed, 1 security blocked, 1 assertion failed
        inv4 = make_inventory(4)
        cur = {"id": "qa_acct_01"}

        def sw(_s: str, _p: str, ident: ApprovedIdentity) -> tuple[bool, str]:
            cur["id"] = ident.id
            return True, "ok"

        def ui_for_cur() -> str:
            if cur["id"] == "qa_acct_03":
                return '<hierarchy><node package="com.google.android.gms" text="Verify it\'s you" bounds="[0,0][200,100]" /></hierarchy>'
            if cur["id"] == "qa_acct_04":
                return f'<hierarchy><node package="{SIM_PKG}" content-desc="qa_identity:qa_acct_04" bounds="[0,0][200,100]" /></hierarchy>'
            return (
                f'<hierarchy>'
                f'<node package="{SIM_PKG}" content-desc="qa_identity:{cur["id"]}" bounds="[0,0][200,100]" />'
                f'<node package="{SIM_PKG}" text="ReadyHome" bounds="[0,100][200,200]" />'
                f'</hierarchy>'
            )

        case_home = TestCaseSpec(
            case_id="case_ready_home",
            package=SIM_PKG,
            expected_result="ReadyHome visible",
            steps=({"action": "assert_ui_text", "text": "ReadyHome"},),
        )
        res_partial = run_v12c_qa_job(
            job_id="job_c026_partial",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=inv4,
            expected_version_code=42,
            test_cases=[case_home],
            runner_fn=make_v12c_fake_adb(ui_xml_fn=ui_for_cur),
            sleep_fn=NO_SLEEP,
            identity_switch_fn=sw,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertEqual(res_partial["aggregate_outcome"], "partial")
        self.assertFalse(res_partial["updates_human_tester_count"])
        self.assertEqual(res_partial["counts"]["requested_count"], 4)
        self.assertEqual(res_partial["counts"]["eligible_count"], 4)
        self.assertEqual(res_partial["counts"]["attempted_count"], 4)
        self.assertEqual(res_partial["counts"]["verified_count"], 3)
        self.assertEqual(res_partial["counts"]["completed_count"], 2)
        self.assertEqual(res_partial["counts"]["blocked_count"], 1)
        self.assertEqual(res_partial["counts"]["failed_count"], 1)

        # V12-C daemon cycle integration check (heartbeat health + engine disabled C-030 + checkpoint + complete)
        with tempfile.TemporaryDirectory() as tmpdir:
            cfg = DaemonConfig(
                cloud_url="http://127.0.0.1:8787",
                device_id="dev_sim_v12c",
                device_secret="synthetic_device_secret_v12c_0123456789",
                adb_serial=SIM_SERIAL,
                state_dir=Path(tmpdir),
            )
            seen_paths: list[str] = []
            checkpoints_sent: list[dict[str, Any]] = []

            def fake_http_disabled(
                _m: str, url: str, _h: dict[str, str], body_bytes: bytes, _t: int
            ) -> tuple[int, str]:
                seen_paths.append(url)
                body = json.loads(body_bytes.decode("utf-8")) if body_bytes else {}
                if url.endswith("/heartbeat"):
                    self.assertIn("health", body)
                    self.assertNotIn("accounts", body)
                    return 200, '{"ok":true}'
                if url.endswith("/poll"):
                    return 200, json.dumps({"ok": True, "job": None, "reason": "v12c_engine_disabled"})
                return 404, "{}"

            res_disabled = run_v12c_daemon_cycle(
                cfg,
                runner_fn=make_v12c_fake_adb(),
                http_fn=fake_http_disabled,
                sleep_fn=NO_SLEEP,
                lease_lock=LocalDeviceLeaseLock(),
            )
            self.assertTrue(res_disabled["ok"])
            self.assertEqual(res_disabled["stage"], "idle")
            self.assertEqual(res_disabled["reason"], "v12c_engine_disabled")

            # Full daemon cycle with 2 identities sending /checkpoint & /complete
            active_d = {"id": "qa_acct_01"}

            def sw_d(_s: str, _p: str, ident: ApprovedIdentity) -> tuple[bool, str]:
                active_d["id"] = ident.id
                return True, "ok"

            def fake_http_full(
                _m: str, url: str, _h: dict[str, str], body_bytes: bytes, _t: int
            ) -> tuple[int, str]:
                body = json.loads(body_bytes.decode("utf-8")) if body_bytes else {}
                if url.endswith("/heartbeat"):
                    return 200, '{"ok":true}'
                if url.endswith("/poll"):
                    return 200, json.dumps(
                        {
                            "ok": True,
                            "job": {
                                "job_id": "job_daemon_v12c_1",
                                "campaign_id": "camp_1",
                                "release_id": "rel_1",
                                "app_package": SIM_PKG,
                                "operation_type": "v12c_sequential_qa",
                                "attempt_no": 1,
                                "fencing_token": 7,
                                "selection_mode": "explicit_list",
                                "requested_identities": ["qa_acct_01", "qa_acct_02"],
                                "max_identities_limit": 20,
                                "expected_version_code": 42,
                                "lease_token": "lease_v12c_synthetic_token_0001",
                            },
                        }
                    )
                if url.endswith("/renew"):
                    self.assertEqual(body["fencing_token"], 7)
                    return 200, '{"ok":true,"job_status":"running"}'
                if url.endswith("/checkpoint"):
                    self.assertEqual(body["fencing_token"], 7)
                    checkpoints_sent.append(body)
                    return 200, '{"ok":true}'
                if url.endswith("/complete"):
                    self.assertEqual(body["fencing_token"], 7)
                    self.assertEqual(body["aggregate_outcome"], "complete")
                    self.assertEqual(body["counts"]["completed_count"], 2)
                    self.assertFalse(body["updates_human_tester_count"])
                    return 200, '{"ok":true,"run_id":"run_v12c_1"}'
                return 404, "{}"

            res_full = run_v12c_daemon_cycle(
                cfg,
                runner_fn=make_v12c_fake_adb(
                    ui_xml_fn=lambda: f'<hierarchy><node package="{SIM_PKG}" content-desc="qa_identity:{active_d["id"]}" bounds="[0,0][200,100]" /></hierarchy>'
                ),
                http_fn=fake_http_full,
                sleep_fn=NO_SLEEP,
                identity_switch_fn=sw_d,
                lease_lock=LocalDeviceLeaseLock(),
            )
            self.assertTrue(res_full["ok"])
            self.assertEqual(res_full["aggregate_outcome"], "complete")
            self.assertEqual(len(checkpoints_sent), 2)
            self.assertEqual([c["opaque_id"] for c in checkpoints_sent], ["qa_acct_01", "qa_acct_02"])


class TestGate2BaselineContrast(unittest.TestCase):
    def test_gate2_reproduces_historical_1ad9e911_truncation_and_false_success_baseline(self) -> None:
        repo_root = Path(__file__).resolve().parent.parent
        proc = subprocess.run(
            ["git", "-C", str(repo_root), "show", "1ad9e911:agent/app_runner.py"],
            capture_output=True,
            text=True,
            check=False,
        )
        if proc.returncode != 0:
            self.skipTest("Historical commit 1ad9e911 unavailable in shallow checkout")
        src = proc.stdout
        # Verify historical silent 2-account truncation, ALL_8_ACCOUNTS default, synthetic vitals & false-success
        self.assertIn("accounts[:2]", src)
        self.assertIn('target_email: str = "ALL_8_ACCOUNTS"', src)
        self.assertIn('"ram_pss_mb": 83.1', src)
        self.assertIn('"status": "completed"', src)

        # Contrast with V12-C: 20 approved identities never truncate to 2, and missing app never succeeds!
        plan = resolve_account_selection(make_inventory(20), selection_mode="all_approved", max_identities=20)
        self.assertTrue(plan.ok)
        self.assertEqual(len(plan.selected_identities), 20)
        res_uninstalled = run_v12c_qa_job(
            job_id="job_gate2_uninstalled",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=make_inventory(5),
            runner_fn=make_v12c_fake_adb(installed=False),
            sleep_fn=NO_SLEEP,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertFalse(res_uninstalled["ok"])
        self.assertEqual(res_uninstalled["aggregate_outcome"], "blocked")
        self.assertEqual(res_uninstalled["counts"]["completed_count"], 0)


class TestAuditPass1CrossLayerFixes(unittest.TestCase):
    def test_aud_v12c_01_legacy_compat_wire_parity_and_8_cap(self) -> None:
        inv20 = make_inventory(20)
        # 1. legacy_compat with <=8 requested IDs succeeds and marks legacy_adapter_used=True
        plan_8 = resolve_account_selection(
            inv20,
            selection_mode="legacy_compat",
            requested_ids=[f"qa_acct_{i:02d}" for i in range(1, 9)],
            max_identities=20,
        )
        self.assertTrue(plan_8.ok)
        self.assertTrue(plan_8.legacy_adapter_used)
        self.assertEqual(len(plan_8.selected_identities), 8)
        self.assertEqual(plan_8.max_identities, 8)

        # 2. legacy_compat strictly refuses >8 (never expands to 20!)
        plan_9 = resolve_account_selection(
            inv20,
            selection_mode="legacy_compat",
            requested_ids=[f"qa_acct_{i:02d}" for i in range(1, 10)],
            max_identities=20,
        )
        self.assertFalse(plan_9.ok)
        self.assertEqual(plan_9.reason_code, "IDENTITY_LIMIT_EXCEEDED")
        self.assertEqual(plan_9.counts["excluded_count"], 1)

        # 3. End-to-end run_v12c_daemon_cycle when server polls selection_mode='legacy_compat'
        with tempfile.TemporaryDirectory() as tmpdir:
            cfg = DaemonConfig(
                cloud_url="http://127.0.0.1:8787",
                device_id="dev_sim_v12c",
                device_secret="synthetic_device_secret_v12c_0123456789",
                adb_serial=SIM_SERIAL,
                state_dir=Path(tmpdir),
            )
            active = {"id": "qa_acct_01"}
            checkpoints_seen: list[str] = []

            def sw(_s: str, _p: str, ident: ApprovedIdentity) -> tuple[bool, str]:
                active["id"] = ident.id
                return True, "ok"

            def fake_http(_m: str, url: str, _h: dict[str, str], body_bytes: bytes, _t: int) -> tuple[int, str]:
                body = json.loads(body_bytes.decode("utf-8")) if body_bytes else {}
                if url.endswith("/heartbeat"):
                    return 200, '{"ok":true}'
                if url.endswith("/poll"):
                    return 200, json.dumps(
                        {
                            "ok": True,
                            "job": {
                                "job_id": "job_legacy_compat_1",
                                "campaign_id": "camp_1",
                                "release_id": "rel_1",
                                "app_package": SIM_PKG,
                                "operation_type": "sequential_identity_qa",
                                "attempt_no": 1,
                                "fencing_token": 2,
                                "selection_mode": "legacy_compat",
                                "requested_identities": ["qa_acct_01", "qa_acct_02", "qa_acct_03"],
                                "max_identities_limit": 8,
                                "expected_version_code": 42,
                                "lease_token": "lease_legacy_compat_token_001",
                            },
                        }
                    )
                if url.endswith("/renew"):
                    return 200, '{"ok":true,"job_status":"running"}'
                if url.endswith("/checkpoint"):
                    checkpoints_seen.append(body["opaque_id"])
                    return 200, '{"ok":true}'
                if url.endswith("/complete"):
                    self.assertEqual(body["aggregate_outcome"], "complete")
                    self.assertEqual(body["counts"]["completed_count"], 3)
                    return 200, '{"ok":true,"run_id":"run_legacy_1"}'
                return 404, "{}"

            res = run_v12c_daemon_cycle(
                cfg,
                inventory=inv20,
                runner_fn=make_v12c_fake_adb(
                    ui_xml_fn=lambda: f'<hierarchy><node package="{SIM_PKG}" content-desc="qa_identity:{active["id"]}" bounds="[0,0][200,100]" /></hierarchy>'
                ),
                http_fn=fake_http,
                sleep_fn=NO_SLEEP,
                identity_switch_fn=sw,
                lease_lock=LocalDeviceLeaseLock(),
            )
            self.assertTrue(res["ok"])
            self.assertEqual(res["aggregate_outcome"], "complete")
            self.assertEqual(checkpoints_seen, ["qa_acct_01", "qa_acct_02", "qa_acct_03"])

    def test_aud_v12c_02_empty_rc0_scoped_logcat_emits_redacted_header_nonzero_bytes(self) -> None:
        # Clean rc == 0 capture with 0 matching lines emits deterministic redacted header (byte_size > 0)
        adb_empty = make_v12c_fake_adb(
            extra_overrides={"logcat -d -t": (0, "I OtherPkg: unrelated background line\n", "")}
        )
        res_ok = capture_scoped_logcat(SIM_SERIAL, SIM_PKG, pid=None, runner_fn=adb_empty)
        self.assertTrue(res_ok["ok"])
        self.assertEqual(res_ok["status"], "present")
        self.assertGreater(res_ok["byte_size"], 0)
        self.assertEqual(len(res_ok["sha256"]), 64)
        self.assertIn("matched_lines=0 rc=0", res_ok["content"])
        self.assertNotIn(SIM_SERIAL, res_ok["content"])

        # Failed logcat (rc != 0) STILL returns ok=False, byte_size=0, sha256=None (-> missing)
        adb_fail = make_v12c_fake_adb(extra_overrides={"logcat -d -t": (1, "", "read error")})
        res_fail = capture_scoped_logcat(SIM_SERIAL, SIM_PKG, runner_fn=adb_fail)
        self.assertFalse(res_fail["ok"])
        self.assertEqual(res_fail["byte_size"], 0)
        self.assertIsNone(res_fail["sha256"])

    def test_aud_v12c_03_cli_v12c_flag_and_env_dispatch(self) -> None:
        from unittest import mock

        base_env = {
            "GOOTESTER_CLOUD_URL": "http://127.0.0.1:8787",
            "GOOTESTER_DEVICE_ID": "dev_cli_test",
            "GOOTESTER_DEVICE_SECRET": "synthetic_cli_secret_0123456789",
            "GOOTESTER_ADB_SERIAL": SIM_SERIAL,
        }

        # 1. --v12c --once dispatches run_v12c_daemon_cycle
        with mock.patch.dict("os.environ", base_env, clear=True), \
             mock.patch("agent.cloud_daemon.run_v12c_daemon_cycle", return_value={"ok": True, "stage": "idle"}) as m_v12c, \
             mock.patch("agent.cloud_daemon.run_single_cycle") as m_v12a, \
             mock.patch("builtins.print"):
            rc = daemon_main(["--v12c", "--once"])
            self.assertEqual(rc, 0)
            m_v12c.assert_called_once()
            m_v12a.assert_not_called()

        # 2. GOOTESTER_V12C_ENGINE=1 --once also dispatches run_v12c_daemon_cycle
        env_v12c = dict(base_env, GOOTESTER_V12C_ENGINE="1")
        with mock.patch.dict("os.environ", env_v12c, clear=True), \
             mock.patch("agent.cloud_daemon.run_v12c_daemon_cycle", return_value={"ok": True, "stage": "idle"}) as m_v12c, \
             mock.patch("agent.cloud_daemon.run_single_cycle") as m_v12a, \
             mock.patch("builtins.print"):
            rc = daemon_main(["--once"])
            self.assertEqual(rc, 0)
            m_v12c.assert_called_once()
            m_v12a.assert_not_called()

        # 3. Default --once uses V12-C run_v12c_daemon_cycle (P0-6); --legacy-v12 --once opts into V12-A run_single_cycle
        with mock.patch.dict("os.environ", base_env, clear=True), \
             mock.patch("agent.cloud_daemon.run_v12c_daemon_cycle", return_value={"ok": True, "stage": "idle"}) as m_v12c, \
             mock.patch("agent.cloud_daemon.run_single_cycle") as m_v12a, \
             mock.patch("builtins.print"):
            rc = daemon_main(["--once"])
            self.assertEqual(rc, 0)
            m_v12c.assert_called_once()
            m_v12a.assert_not_called()

        with mock.patch.dict("os.environ", base_env, clear=True), \
             mock.patch("agent.cloud_daemon.run_v12c_daemon_cycle") as m_v12c, \
             mock.patch("agent.cloud_daemon.run_single_cycle", return_value={"ok": True, "stage": "idle"}) as m_v12a, \
             mock.patch("builtins.print"):
            rc = daemon_main(["--legacy-v12", "--once"])
            self.assertEqual(rc, 0)
            m_v12a.assert_called_once()
            m_v12c.assert_not_called()


        # 4. --v12c --once --qa-intent-switch and GOOTESTER_QA_INTENT_SWITCH=1 forward qa_intent_switch=True
        with mock.patch.dict("os.environ", base_env, clear=True), \
             mock.patch("agent.cloud_daemon.run_v12c_daemon_cycle", return_value={"ok": True, "stage": "idle"}) as m_v12c, \
             mock.patch("builtins.print"):
            rc = daemon_main(["--v12c", "--once", "--qa-intent-switch"])
            self.assertEqual(rc, 0)
            m_v12c.assert_called_once()
            self.assertTrue(m_v12c.call_args.kwargs.get("qa_intent_switch"))

        env_qa_sw = dict(base_env, GOOTESTER_V12C_ENGINE="1", GOOTESTER_QA_INTENT_SWITCH="1")
        with mock.patch.dict("os.environ", env_qa_sw, clear=True), \
             mock.patch("agent.cloud_daemon.run_v12c_daemon_cycle", return_value={"ok": True, "stage": "idle"}) as m_v12c, \
             mock.patch("builtins.print"):
            rc = daemon_main(["--once"])
            self.assertEqual(rc, 0)
            m_v12c.assert_called_once()
            self.assertTrue(m_v12c.call_args.kwargs.get("qa_intent_switch"))

    def test_wave5_qa_intent_identity_switcher_validation_and_launch(self) -> None:
        calls: list[list[str]] = []
        ident = ApprovedIdentity(id="qa_acct_07", enabled=True, display_label="QA 07")

        # 1. Resolves activity from `cmd package resolve-activity --brief` and invokes `am start -W -f 0x24000000`
        adb_ok = make_v12c_fake_adb(
            calls_log=calls,
            extra_overrides={
                "cmd package resolve-activity --brief": (
                    0,
                    f"priority=0 preferredOrder=0 match=0x108000\n{SIM_PKG}/.LauncherActivity\n",
                    "",
                ),
                "am start -W": (0, f"Starting: Intent {{ cmp={SIM_PKG}/.LauncherActivity }}\nStatus: ok\n", ""),
            },
        )
        ok, reason = default_qa_intent_identity_switcher(SIM_SERIAL, SIM_PKG, ident, runner_fn=adb_ok)
        self.assertTrue(ok)
        self.assertEqual(reason, "qa_intent_switched")
        am_cmds = [c for c in calls if "am" in c and "start" in c]
        self.assertEqual(len(am_cmds), 1)
        self.assertIn(f"{SIM_PKG}/.LauncherActivity", am_cmds[0])
        self.assertIn("0x24000000", am_cmds[0])
        self.assertIn("gootester_qa_identity", am_cmds[0])
        self.assertIn("qa_acct_07", am_cmds[0])

        # 2. Falls back to `<pkg>/.MainActivity` when resolve-activity returns no component line
        calls_fb: list[list[str]] = []
        adb_fb = make_v12c_fake_adb(
            calls_log=calls_fb,
            extra_overrides={
                "cmd package resolve-activity --brief": (1, "", "not found"),
                "am start -W": (0, "Status: ok\n", ""),
            },
        )
        ok_fb, reason_fb = default_qa_intent_identity_switcher(SIM_SERIAL, SIM_PKG, ident, runner_fn=adb_fb)
        self.assertTrue(ok_fb)
        self.assertEqual(reason_fb, "qa_intent_switched")
        am_fb = [c for c in calls_fb if "am" in c and "start" in c]
        self.assertIn(f"{SIM_PKG}/.MainActivity", am_fb[0])

        # 3. Rejects invalid package names, email-like IDs (`@`), and shell metacharacters without calling ADB
        calls_bad: list[list[str]] = []
        adb_bad = make_v12c_fake_adb(calls_log=calls_bad)
        ok_pkg, reason_pkg = default_qa_intent_identity_switcher(SIM_SERIAL, "badpkg", ident, runner_fn=adb_bad)
        self.assertFalse(ok_pkg)
        self.assertEqual(reason_pkg, "invalid_package_name")

        from types import SimpleNamespace

        for bad_id in ("user@example.test", "qa_acct;rm -rf /", "-leading-dash", "a"):
            bad_ident = SimpleNamespace(id=bad_id)
            ok_id, reason_id = default_qa_intent_identity_switcher(SIM_SERIAL, SIM_PKG, bad_ident, runner_fn=adb_bad)
            self.assertFalse(ok_id)
            self.assertEqual(reason_id, "invalid_qa_identity_id")
        self.assertEqual(calls_bad, [])

        # 4. Fails closed when `am start` reports Error: or non-zero rc
        adb_err = make_v12c_fake_adb(
            extra_overrides={
                "am start -W": (0, "Error: Activity class does not exist.\n", ""),
            }
        )
        ok_err, reason_err = default_qa_intent_identity_switcher(SIM_SERIAL, SIM_PKG, ident, runner_fn=adb_err)
        self.assertFalse(ok_err)
        self.assertTrue(reason_err.startswith("qa_intent_switch_failed"))

    def test_wave5_qa_intent_switcher_skips_redundant_monkey_and_verifies_identities(self) -> None:
        calls: list[list[str]] = []
        active = {"id": "none"}

        base_adb = make_v12c_fake_adb(
            calls_log=calls,
            fg_fn=lambda: SIM_PKG if active["id"] != "none" else "com.android.launcher",
            ui_xml_fn=lambda: f'<hierarchy><node package="{SIM_PKG}" content-desc="qa_identity:{active["id"]}" bounds="[0,0][200,100]" /></hierarchy>',
        )

        def stateful_adb(cmd: list[str], timeout: int) -> tuple[int, str, str]:
            if "am" in cmd and "start" in cmd and "--es" in cmd:
                idx = cmd.index("--es")
                if idx + 2 < len(cmd) and cmd[idx + 1] == "gootester_qa_identity":
                    active["id"] = cmd[idx + 2]
                calls.append(list(cmd))
                return 0, f"Starting: Intent {{ cmp={SIM_PKG}/.MainActivity }}\nStatus: ok\n", ""
            if "resolve-activity" in cmd:
                calls.append(list(cmd))
                return 0, f"{SIM_PKG}/.MainActivity\n", ""
            return base_adb(cmd, timeout)

        inv = make_inventory(3)
        res = run_v12c_qa_job(
            job_id="job_wave5_qa_sw",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=inv,
            selection_mode="all_approved",
            expected_version_code=42,
            runner_fn=stateful_adb,
            sleep_fn=NO_SLEEP,
            clock_fn=FakeClock(),
            identity_switch_fn=default_qa_intent_identity_switcher,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertEqual(res["aggregate_outcome"], "complete")
        self.assertEqual(res["counts"]["completed_count"], 3)
        self.assertEqual(res["counts"]["verified_count"], 3)
        self.assertEqual(res["counts"]["blocked_count"], 0)
        # Redundant `monkey` launch MUST be skipped since `am start` already foregrounded SIM_PKG!
        monkey_calls = [c for c in calls if "monkey" in c]
        self.assertEqual(monkey_calls, [])
        am_calls = [c for c in calls if "am" in c and "start" in c]
        self.assertEqual(len(am_calls), 3)

    def test_wave5_v12c_daemon_renews_lease_periodically_during_long_checkpoints(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            cfg = DaemonConfig(
                cloud_url="http://127.0.0.1:8787",
                device_id="dev_sim_v12c",
                device_secret="secret_device_key_at_least_16_chars",
                adb_serial=SIM_SERIAL,
                state_dir=Path(td),
                authorized_packages=frozenset({SIM_PKG}),
                allow_live_env=False,
            )
            renew_calls: list[dict[str, Any]] = []
            ckpt_calls: list[dict[str, Any]] = []
            sim_sec = [1_700_000_000]

            def advancing_clock() -> int:
                return sim_sec[0]

            def fake_http(method: str, url: str, headers: dict[str, str], body: bytes, timeout: int) -> tuple[int, str]:
                payload = json.loads(body.decode("utf-8")) if body else {}
                if url.endswith("/heartbeat"):
                    return 200, json.dumps({"ok": True, "engine_enabled": True})
                if url.endswith("/poll"):
                    return 200, json.dumps({
                        "ok": True,
                        "job": {
                            "job_id": "job_long_renew",
                            "campaign_id": "camp_1",
                            "release_id": "rel_1",
                            "app_package": SIM_PKG,
                            "attempt_no": 1,
                            "lease_token": "lease_tok_long_123",
                            "fencing_token": 1,
                            "operation_type": "v12c_sequential_qa",
                            "selection_mode": "explicit_list",
                            "requested_identities": ["qa_acct_01", "qa_acct_02", "qa_acct_03"],
                            "expected_version_code": 42,
                        },
                    })
                if url.endswith("/renew"):
                    renew_calls.append(payload)
                    return 200, json.dumps({"ok": True, "job_status": "running", "fencing_token": 1})
                if url.endswith("/checkpoint"):
                    ckpt_calls.append(payload)
                    # Simulate 70 seconds elapsed per identity so periodic renew fires on checkpoints
                    sim_sec[0] += 70
                    return 200, json.dumps({"ok": True})
                if url.endswith("/complete"):
                    return 200, json.dumps({"ok": True, "status": "succeeded"})
                return 404, json.dumps({"ok": False})

            active = {"id": "qa_acct_01"}
            base_adb = make_v12c_fake_adb(
                fg_fn=lambda: SIM_PKG,
                ui_xml_fn=lambda: f'<hierarchy><node package="{SIM_PKG}" content-desc="qa_identity:{active["id"]}" bounds="[0,0][200,100]" /></hierarchy>',
            )

            def switch_fn(serial: str, pkg: str, ident: ApprovedIdentity) -> tuple[bool, str]:
                active["id"] = ident.id
                return True, "switched"

            res = run_v12c_daemon_cycle(
                cfg,
                http_fn=fake_http,
                runner_fn=base_adb,
                sleep_fn=NO_SLEEP,
                clock_sec_fn=advancing_clock,
                identity_switch_fn=switch_fn,
                lease_lock=LocalDeviceLeaseLock(),
            )
            self.assertTrue(res["ok"])
            self.assertEqual(len(ckpt_calls), 3)
            # 1 initial renew + 3 periodic keepalive renews (since each checkpoint advanced clock by 70s >= 60s)
            self.assertGreaterEqual(len(renew_calls), 3)
            self.assertTrue(any(c.get("extend_sec") == 180 for c in renew_calls))


if __name__ == "__main__":
    unittest.main()
