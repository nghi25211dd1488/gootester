"""
tests_py/test_v12d_wp3_account_rotation.py — V12-D WP-D3 Python Verification Suite
----------------------------------------------------------------------------------
Covers 4-Mode Login Recipe Executor (`intent_qa_fixture`, `deeplink_token_auth`,
`ui_credential_form`, `anonymous_guest_flow`), mandatory security-challenge abort,
session isolation (`pm clear` + runtime permission re-grant + new PID verification),
Auto-Quarantine + Standby Failover inside `run_v12c_qa_job`, and automatic redaction
of runtime credentials from checkpoints, logs, and evidence manifests.
Strictly offline & deterministic (uses `@example.test` synthetic credentials only).
"""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path
from typing import Any

from agent.account_contract import ApprovedIdentity
from agent.account_rotation import (
    AccountLeaseCredential,
    AccountRotationManager,
    execute_login_recipe,
    isolate_session_between_accounts,
    verify_new_pid_isolation,
)
from agent.runner_v12c import (
    IdentityCheckpointStore,
    LocalDeviceLeaseLock,
    run_v12c_qa_job,
)

SIM_SERIAL = "sim_p780_wp3_01"
SIM_AUT_PKG = "com.customer.vaultapp"


class TestWP3FourLoginRecipesAndSafety(unittest.TestCase):
    def test_mode1_intent_qa_fixture_and_mode2_deeplink_token_auth(self) -> None:
        calls: list[list[str]] = []

        def fake_adb(cmd: list[str], _t: int) -> tuple[int, str, str]:
            calls.append(list(cmd))
            sub = " ".join(cmd[3:])
            if sub == "get-state":
                return 0, "device", ""
            if "resolve-activity" in sub:
                return 0, f"{SIM_AUT_PKG}/.MainActivity", ""
            if "dumpsys window" in sub:
                return 0, f"mCurrentFocus=Window{{1 u0 {SIM_AUT_PKG}/.MainActivity}}", ""
            if "uiautomator dump" in sub:
                return 0, "UI hierchary dumped", ""
            if "cat /sdcard/gootester_ui.xml" in sub:
                return 0, f'<hierarchy><node package="{SIM_AUT_PKG}" text="Welcome" bounds="[0,0][200,100]" /></hierarchy>', ""
            if "pidof" in sub:
                return 0, "3101", ""
            return 0, "Status: ok", ""

        # Mode 1: intent_qa_fixture with ephemeral test JWT
        acct_intent = AccountLeaseCredential(
            opaque_id="qa_acct_01",
            login_recipe_mode="intent_qa_fixture",
            auth_token="eyJhbGciOiJIUzI1NiJ9.synthetic_payload.sig1234",
        )
        res1 = execute_login_recipe(SIM_SERIAL, SIM_AUT_PKG, acct_intent, runner_fn=fake_adb)
        self.assertTrue(res1.ok)
        self.assertEqual(res1.reason_code, "INTENT_QA_FIXTURE_OK")
        self.assertEqual(res1.pid_after, 3101)
        self.assertTrue(any("gootester_qa_identity" in c and "gootester_test_jwt" in c for c in calls))

        # Mode 2: deeplink_token_auth
        calls.clear()
        acct_dl = AccountLeaseCredential(
            opaque_id="qa_acct_02",
            login_recipe_mode="deeplink_token_auth",
            deeplink_uri="vaultapp://qa-auth?token=one_time_qa_tok_98765",
        )
        res2 = execute_login_recipe(SIM_SERIAL, SIM_AUT_PKG, acct_dl, runner_fn=fake_adb)
        self.assertTrue(res2.ok)
        self.assertEqual(res2.reason_code, "DEEPLINK_TOKEN_AUTH_OK")
        self.assertTrue(any("android.intent.action.VIEW" in c and "vaultapp://qa-auth?token=one_time_qa_tok_98765" in c for c in calls))

        # Mode 2 MUST block `market://` Play Store URIs
        bad_dl = AccountLeaseCredential(
            opaque_id="qa_acct_03",
            login_recipe_mode="deeplink_token_auth",
            deeplink_uri="market://details?id=com.customer.vaultapp",
        )
        res_bad = execute_login_recipe(SIM_SERIAL, SIM_AUT_PKG, bad_dl, runner_fn=fake_adb)
        self.assertFalse(res_bad.ok)
        self.assertEqual(res_bad.reason_code, "INVALID_DEEPLINK_URI")

    def test_mode3_ui_credential_form_and_security_challenge_zero_taps(self) -> None:
        # 1. Valid in-app login form succeeds
        calls_ok: list[list[str]] = []
        submitted = {"done": False}
        login_form_xml = (
            f'<hierarchy>'
            f'<node package="{SIM_AUT_PKG}" resource-id="{SIM_AUT_PKG}:id/email_input" text="Email" clickable="true" bounds="[10,100][400,180]" />'
            f'<node package="{SIM_AUT_PKG}" resource-id="{SIM_AUT_PKG}:id/password_input" text="Password" clickable="true" bounds="[10,200][400,280]" />'
            f'<node package="{SIM_AUT_PKG}" resource-id="{SIM_AUT_PKG}:id/login_btn" text="Sign In" clickable="true" bounds="[10,300][400,380]" />'
            f'</hierarchy>'
        )
        home_xml = (
            f'<hierarchy>'
            f'<node package="{SIM_AUT_PKG}" content-desc="qa_identity:app_user_01" text="Dashboard" bounds="[0,0][400,200]" />'
            f'</hierarchy>'
        )

        def fake_form_adb(cmd: list[str], _t: int) -> tuple[int, str, str]:
            calls_ok.append(list(cmd))
            sub = " ".join(cmd[3:])
            if sub == "get-state":
                return 0, "device", ""
            if "resolve-activity" in sub:
                return 0, f"{SIM_AUT_PKG}/.LoginActivity", ""
            if "input tap 205 340" in sub:
                submitted["done"] = True
                return 0, "", ""
            if "dumpsys window" in sub:
                return 0, f"mCurrentFocus=Window{{1 u0 {SIM_AUT_PKG}/.LoginActivity}}", ""
            if "uiautomator dump" in sub:
                return 0, "dumped", ""
            if "cat /sdcard/gootester_ui.xml" in sub:
                return 0, home_xml if submitted["done"] else login_form_xml, ""
            if "pidof" in sub:
                return 0, "4400", ""
            return 0, "Status: ok", ""

        acct_form = AccountLeaseCredential(
            opaque_id="app_user_01",
            login_recipe_mode="ui_credential_form",
            username="tester01@example.test",
            password="SynthSecretPassword!42",
        )
        res_form = execute_login_recipe(SIM_SERIAL, SIM_AUT_PKG, acct_form, runner_fn=fake_form_adb)
        self.assertTrue(res_form.ok)
        self.assertEqual(res_form.reason_code, "UI_CREDENTIAL_FORM_SUBMITTED")
        self.assertIn("username_entered", res_form.steps_taken)
        self.assertIn("password_entered", res_form.steps_taken)
        self.assertIn("submit_tapped", res_form.steps_taken)

        # 2. Google 2FA / CAPTCHA screen MUST abort immediately with ZERO taps or text inputs!
        calls_sec: list[list[str]] = []
        challenge_xml = (
            '<hierarchy>'
            '<node package="com.google.android.gms" text="Verify it\'s you - 2-step verification" clickable="true" bounds="[0,0][400,200]" />'
            '</hierarchy>'
        )

        def fake_challenge_adb(cmd: list[str], _t: int) -> tuple[int, str, str]:
            calls_sec.append(list(cmd))
            sub = " ".join(cmd[3:])
            if sub == "get-state":
                return 0, "device", ""
            if "dumpsys window" in sub:
                return 0, "mCurrentFocus=Window{1 u0 com.google.android.gms/.AuthActivity}", ""
            if "uiautomator dump" in sub:
                return 0, "dumped", ""
            if "cat /sdcard/gootester_ui.xml" in sub:
                return 0, challenge_xml, ""
            return 0, "Status: ok", ""

        res_sec = execute_login_recipe(SIM_SERIAL, SIM_AUT_PKG, acct_form, runner_fn=fake_challenge_adb)
        self.assertFalse(res_sec.ok)
        self.assertEqual(res_sec.quarantine_reason, "security_challenge_blocked")
        self.assertFalse(any("input tap" in " ".join(c) or "input text" in " ".join(c) for c in calls_sec))

    def test_mode4_anonymous_guest_flow_marked_anonymous_smoke(self) -> None:
        calls: list[list[str]] = []
        guest_xml = (
            f'<hierarchy>'
            f'<node package="{SIM_AUT_PKG}" text="Continue as Guest" clickable="true" bounds="[20,400][380,480]" />'
            f'</hierarchy>'
        )

        def fake_guest_adb(cmd: list[str], _t: int) -> tuple[int, str, str]:
            calls.append(list(cmd))
            sub = " ".join(cmd[3:])
            if sub == "get-state":
                return 0, "device", ""
            if "dumpsys window" in sub:
                return 0, f"mCurrentFocus=Window{{1 u0 {SIM_AUT_PKG}/.MainActivity}}", ""
            if "uiautomator dump" in sub:
                return 0, "dumped", ""
            if "cat /sdcard/gootester_ui.xml" in sub:
                return 0, guest_xml, ""
            if "pidof" in sub:
                return 0, "5501", ""
            return 0, "Status: ok", ""

        acct_guest = AccountLeaseCredential(opaque_id="guest_01", login_recipe_mode="anonymous_guest_flow")
        res = execute_login_recipe(SIM_SERIAL, SIM_AUT_PKG, acct_guest, runner_fn=fake_guest_adb)
        self.assertTrue(res.ok)
        self.assertTrue(res.anonymous_smoke)
        self.assertIn("guest_cta_tapped", res.steps_taken)


class TestWP3IsolationFailoverAndSecretRedaction(unittest.TestCase):
    def test_session_isolation_clears_customer_aut_never_protected_and_verifies_new_pid(self) -> None:
        calls: list[list[str]] = []

        def fake_adb(cmd: list[str], _t: int) -> tuple[int, str, str]:
            calls.append(list(cmd))
            if "pidof" in cmd:
                return 1, "", ""  # Process terminated cleanly after pm clear
            return 0, "Success", ""

        # Customer AUT -> pm clear + runtime permission re-grant
        iso = isolate_session_between_accounts(
            SIM_SERIAL,
            SIM_AUT_PKG,
            previous_pid=1001,
            allow_app_data_isolation=True,
            authorized_packages=[SIM_AUT_PKG],
            runtime_permissions=["android.permission.CAMERA"],
            runner_fn=fake_adb,
        )
        self.assertTrue(iso["ok"])
        self.assertTrue(iso["data_cleared"])
        self.assertTrue(iso["pid_stopped"])
        self.assertEqual(iso["permissions_regranted"], ["android.permission.CAMERA"])

        # Protected resident package -> NEVER pm clear
        calls.clear()
        iso_prot = isolate_session_between_accounts(
            SIM_SERIAL,
            "com.takolingo.app.staging",
            previous_pid=2002,
            allow_app_data_isolation=True,
            authorized_packages=["com.takolingo.app.staging"],
            runner_fn=fake_adb,
        )
        self.assertTrue(iso_prot["protected_package"])
        self.assertFalse(iso_prot["data_cleared"])
        self.assertEqual(calls, [])

        # PID isolation verifier
        self.assertEqual(verify_new_pid_isolation(1001, 2002), (True, "new_pid_verified"))
        self.assertEqual(verify_new_pid_isolation(1001, 1001)[0], False)

    def test_runner_auto_quarantine_standby_failover_pid_isolation_and_secret_redaction(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            ckpt_store = IdentityCheckpointStore(Path(td))
            calls: list[list[str]] = []
            state: dict[str, Any] = {"active_id": "none", "pid": 6000}

            secret_pw_1 = "SuperSecretCustomerPw_Acct1!"
            secret_pw_2 = "SuperSecretCustomerPw_Acct2!"
            secret_pw_spare = "SuperSecretCustomerPw_Spare!"

            primary = [
                AccountLeaseCredential(
                    opaque_id="acct_01",
                    login_recipe_mode="intent_qa_fixture",
                    auth_token="tok_secret_acct01_abcdef",
                    password=secret_pw_1,
                ),
                AccountLeaseCredential(
                    opaque_id="acct_02",
                    login_recipe_mode="intent_qa_fixture",
                    auth_token="tok_secret_acct02_abcdef",
                    password=secret_pw_2,
                ),
            ]
            standby = [
                AccountLeaseCredential(
                    opaque_id="acct_spare_01",
                    login_recipe_mode="intent_qa_fixture",
                    lease_role="standby",
                    auth_token="tok_secret_spare01_abcdef",
                    password=secret_pw_spare,
                ),
            ]
            rot_mgr = AccountRotationManager(primary, standby)

            def fake_adb(cmd: list[str], _t: int) -> tuple[int, str, str]:
                calls.append(list(cmd))
                if cmd[:3] == ["adb", "devices", "-l"]:
                    return 0, f"List of devices attached\n{SIM_SERIAL} device model:P780\n", ""
                sub = " ".join(cmd[3:])
                if sub == "get-state":
                    return 0, "device", ""
                if "ro.product.model" in sub:
                    return 0, "TINNO P780", ""
                if "ro.build.version.release" in sub:
                    return 0, "11", ""
                if "ro.build.version.sdk" in sub:
                    return 0, "30", ""
                if "dumpsys battery" in sub:
                    return 0, "  level: 85\n  temperature: 340", ""
                if "df -k /data" in sub:
                    return 0, "Filesystem 1K-blocks Used Available Use% Mounted on\n/dev/dm-0 90000000 10000000 80000000 11% /data", ""
                if "dumpsys connectivity" in sub:
                    return 0, "WIFI state: CONNECTED/CONNECTED VALIDATED", ""
                if "pm path" in sub:
                    return 0, f"package:/data/app/{SIM_AUT_PKG}/base.apk", ""
                if "dumpsys package" in sub:
                    return 0, "versionCode=5\nversionName=1.5.0", ""
                if "resolve-activity" in sub:
                    return 0, f"{SIM_AUT_PKG}/.MainActivity", ""
                if "pm clear" in sub:
                    state["pid"] += 100  # Fresh PID after isolation clear!
                    return 0, "Success", ""
                if "am start -W" in sub and "--es" in cmd:
                    idx = cmd.index("--es")
                    state["active_id"] = cmd[idx + 2]
                    state["pid"] += 1
                    return 0, "Status: ok", ""
                if "dumpsys window" in sub:
                    return 0, f"mCurrentFocus=Window{{1 u0 {SIM_AUT_PKG}/.MainActivity}}", ""
                if "pidof" in sub:
                    return 0, str(state["pid"]), ""
                if "uiautomator dump" in sub:
                    return 0, "dumped", ""
                if "cat /sdcard/gootester_ui.xml" in sub:
                    # Simulate acct_01 hitting ACCOUNT_LOCKED!
                    if state["active_id"] == "acct_01":
                        return (
                            0,
                            f'<hierarchy><node package="{SIM_AUT_PKG}" text="Your account is locked. Contact support." bounds="[0,0][200,100]" /></hierarchy>',
                            "",
                        )
                    return (
                        0,
                        f'<hierarchy><node package="{SIM_AUT_PKG}" content-desc="qa_identity:{state["active_id"]}" bounds="[0,0][200,100]" /></hierarchy>',
                        "",
                    )
                if "dumpsys meminfo" in sub:
                    return 0, "TOTAL PSS: 81920", ""
                if "dumpsys gfxinfo" in sub:
                    return 0, "Total frames rendered: 50\nJanky frames: 1 (2.00%)", ""
                if "logcat -d -b crash" in sub:
                    return 0, "", ""
                if "logcat -d -t" in sub:
                    # Simulate app accidentally logging secret password in logcat -> MUST be redacted!
                    return 0, f"I {SIM_AUT_PKG}: debug auth {secret_pw_2} {secret_pw_spare}", ""
                return 0, "Success", ""

            inv = [
                ApprovedIdentity(id="acct_01", enabled=True),
                ApprovedIdentity(id="acct_02", enabled=True),
            ]
            res = run_v12c_qa_job(
                job_id="job_wp3_failover",
                serial=SIM_SERIAL,
                package_name=SIM_AUT_PKG,
                inventory=inv,
                expected_version_code=5,
                authorized_packages=[SIM_AUT_PKG],
                allow_app_data_isolation=True,
                runner_fn=fake_adb,
                sleep_fn=lambda _s: None,
                checkpoint_store=ckpt_store,
                lease_lock=LocalDeviceLeaseLock(),
                account_rotation_manager=rot_mgr,
            )

            # acct_01 was quarantined (`ACCOUNT_LOCKED`), standby `acct_spare_01` promoted & passed!
            # So BOTH `acct_02` and `acct_spare_01` completed verified (2 verified completions!)
            self.assertEqual(res["counts"]["completed_count"], 2)
            self.assertEqual(res["counts"]["blocked_count"], 1)
            self.assertFalse(res["updates_human_tester_count"])

            rot_summary = res["account_rotation"]
            self.assertEqual(len(rot_summary["quarantined_accounts"]), 1)
            self.assertEqual(rot_summary["quarantined_accounts"][0]["opaque_id"], "acct_01")
            self.assertEqual(rot_summary["quarantined_accounts"][0]["quarantine_reason"], "ACCOUNT_LOCKED")
            self.assertEqual(len(rot_summary["failover_events"]), 1)
            self.assertEqual(rot_summary["failover_events"][0]["standby_opaque_id"], "acct_spare_01")

            # Verify session isolation (`pm clear`) and distinct new PIDs occurred between accounts
            self.assertTrue(any(c.get("data_cleared") for c in rot_summary["isolation_checks"]))
            self.assertTrue(any(c.get("new_pid_verified") for c in rot_summary["isolation_checks"]))

            # Verify ZERO plaintext secrets leaked into result JSON or disk checkpoints!
            res_blob = json.dumps(res)
            ckpt_blob = (Path(td) / "v12c_checkpoints.json").read_text(encoding="utf-8")
            for secret in (
                secret_pw_1,
                secret_pw_2,
                secret_pw_spare,
                "tok_secret_acct01_abcdef",
                "tok_secret_acct02_abcdef",
                "tok_secret_spare01_abcdef",
            ):
                self.assertNotIn(secret, res_blob)
                self.assertNotIn(secret, ckpt_blob)


if __name__ == "__main__":
    unittest.main()
