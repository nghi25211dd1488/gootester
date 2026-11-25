"""
tests_py/test_v12f_seams_and_screenshots.py — V12-F End-to-End Daemon Wiring & Seam Verification
------------------------------------------------------------------------------------------------
Verifies:
- F-02: `build_default_v12d_controllers` and `run_v12c_daemon_cycle(..., enable_v12d_defaults=True)`
  instantiate P780RamGovernor, DeviceHotCacheManager, and HostApkCache by default, and merge
  server-signed `job["app_package"]` into effective `authorized_packages` while keeping
  `PROTECTED_RESIDENT_PACKAGES` strictly protected against destructive commands.
- F-03: `leased_account_recipes` from `/api/worker/v2/poll` builds `AccountRotationManager`,
  injects credential secrets into `extra_secrets_to_redact`, executes login recipes & standby
  failover, and reports sanitized `account_rotation_summary` to `/api/worker/v2/complete` with
  zero plaintext secret leakage.
"""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path
from typing import Any

from agent.adb_core import PROTECTED_RESIDENT_PACKAGES, capture_authorized_screenshot, validate_adb_command_safety
from agent.cloud_daemon import (
    DaemonConfig,
    _build_account_rotation_manager_from_job,
    build_default_v12d_controllers,
    run_v12c_daemon_cycle,
)
from agent.runner_v12c import SessionVerificationResult


def _stub_verifier(serial, pkg, ident, nodes, pid):
    return SessionVerificationResult(
        status="verified",
        expected_opaque_id=ident.id,
        observed_opaque_id=ident.id,
        observed_pid=pid or 4117,
        method="test_stub",
        reason="verified_in_test",
        verified_at="2026-11-25T12:00:00Z",
    )


def _make_fake_adb_runner(package_name: str, *, fail_first_account_locked: bool = False):
    """Deterministic fake ADB runner supporting V12-D preflight, RAM governor, hot-cache, and login recipes."""
    state = {"ui_dump_calls": 0, "pid": 4100, "launch_count": 0}

    def _runner(args: list[str], timeout: int = 10) -> tuple[int, str, str]:
        cmd = " ".join(args)
        if "get-state" in cmd:
            return 0, "device\n", ""
        if "ro.product.model" in cmd:
            return 0, "P780\n", ""
        if "ro.build.version.release" in cmd:
            return 0, "14\n", ""
        if "ro.build.version.sdk" in cmd:
            return 0, "34\n", ""
        if "dumpsys battery" in cmd:
            return 0, "  level: 86\n  temperature: 335\n", ""
        if "df -k /data" in cmd:
            return 0, "Filesystem 1K-blocks Used Available Use% Mounted on\n/dev/block/dm-0 60000000 10000000 50000000 17% /data\n", ""
        if "dumpsys connectivity" in cmd:
            return 0, "NetworkAgentInfo [WIFI () - 100] VALIDATED\n", ""
        if "dumpsys power" in cmd:
            return 0, "mWakefulness=Awake\nDisplay Power: state=ON\n", ""
        if "cat /proc/meminfo" in cmd:
            return 0, "MemTotal: 4096000 kB\nMemAvailable: 1900000 kB\nSwapTotal: 2048000 kB\nSwapFree: 1900000 kB\n", ""
        if "pm path" in cmd and package_name in cmd:
            return 0, f"package:/data/app/{package_name}/base.apk\n", ""
        if "pm list packages" in cmd:
            return 0, f"package:{package_name}\n", ""
        if "dumpsys package" in cmd and package_name in cmd:
            return 0, f"Package [{package_name}]\n    versionCode=12 minSdk=24 targetSdk=35\n    versionName=1.2.0\n", ""
        if "resolve-activity" in cmd:
            return 0, f"{package_name}/.MainActivity\n", ""
        if "am start" in cmd or "monkey" in cmd:
            state["launch_count"] += 1
            state["pid"] += 17
            return 0, "Starting: Intent { cmp=" + package_name + "/.MainActivity }\nStatus: ok\nComplete\n", ""
        if "pidof" in cmd:
            return 0, f"{state['pid']}\n", ""
        if "dumpsys window" in cmd or "dumpsys activity activities" in cmd:
            return 0, f"mCurrentFocus=Window{{abc u0 {package_name}/{package_name}.MainActivity}}\n", ""
        if "uiautomator dump" in cmd or "gootester_ui.xml" in cmd or "window_dump.xml" in cmd:
            state["ui_dump_calls"] += 1
            if fail_first_account_locked and state["launch_count"] == 1:
                xml = (
                    f'<?xml version="1.0" encoding="UTF-8"?><hierarchy>'
                    f'<node package="{package_name}" text="Your account is locked" resource-id="{package_name}:id/err" bounds="[0,0][100,100]" clickable="false"/>'
                    f"</hierarchy>"
                )
            else:
                xml = (
                    f'<?xml version="1.0" encoding="UTF-8"?><hierarchy>'
                    f'<node package="{package_name}" text="Welcome Home" resource-id="{package_name}:id/home" bounds="[0,0][100,100]" clickable="true"/>'
                    f"</hierarchy>"
                )
            return 0, xml, ""
        if "dumpsys meminfo" in cmd:
            return 0, "        TOTAL PSS:   61440\n", ""
        if "dumpsys gfxinfo" in cmd:
            return 0, "Total frames rendered: 100\nJanky frames: 2 (2.00%)\n", ""
        if "logcat" in cmd:
            return 0, f"11-25 12:00:00.000 {state['pid']} {state['pid']} I {package_name}: session_ok\n", ""
        return 0, "ok\n", ""

    return _runner


class TestV12fSeams(unittest.TestCase):
    def test_f02_default_v12d_controllers_and_dynamic_authorized_package(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            cfg = DaemonConfig(
                cloud_url="http://127.0.0.1:8787",
                device_id="dev_p780_f02",
                device_secret="secret_v12f_device_key_0001",
                adb_serial="P780F02SERIAL",
                state_dir=Path(tmp),
                # Static allowlist does NOT contain the new customer package!
                authorized_packages=frozenset({"com.existing.other"}),
            )
            ram_gov, hot_cache, apk_cache = build_default_v12d_controllers(cfg)
            self.assertIsNotNone(ram_gov)
            self.assertIsNotNone(hot_cache)
            self.assertIsNotNone(apk_cache)

            # PROTECTED_RESIDENT_PACKAGES remains strictly protected against pm clear/uninstall
            for prot in ("com.takolingo.app", "com.takolingo.app.staging"):
                self.assertIn(prot, PROTECTED_RESIDENT_PACKAGES)
                safe, reason = validate_adb_command_safety(
                    ["shell", "pm", "clear", prot],
                    allow_app_data_isolation=True,
                    authorized_packages={prot},
                )
                self.assertFalse(safe)
                self.assertIn("protected", reason.lower())

            new_customer_pkg = "com.brandnew.customerapp"
            captured_calls: list[tuple[str, str, dict[str, Any]]] = []

            def fake_http(method: str, url: str, headers: dict[str, str], body: bytes, timeout: int) -> tuple[int, str]:
                payload = json.loads(body.decode("utf-8")) if body else {}
                captured_calls.append((method, url, payload))
                if url.endswith("/api/worker/v2/heartbeat"):
                    return 200, json.dumps({"ok": True})
                if url.endswith("/api/worker/v2/poll"):
                    return 200, json.dumps(
                        {
                            "ok": True,
                            "job": {
                                "job_id": "job_f02_01",
                                "campaign_id": "camp_f02_01",
                                "release_id": "rel_f02_01",
                                "app_package": new_customer_pkg,
                                "operation_type": "sequential_identity_qa",
                                "attempt_no": 1,
                                "fencing_token": 1,
                                "lease_token": "lease_f02_token_xyz",
                                "selection_mode": "explicit_list",
                                "requested_identities": ["pool_acct_01"],
                                "expected_version_code": 12,
                                "expected_version_name": "1.2.0",
                                "lifecycle_policy": "resident_no_install",
                            },
                        }
                    )
                if url.endswith("/api/worker/v2/renew"):
                    return 200, json.dumps({"ok": True})
                if url.endswith("/api/worker/v2/checkpoint"):
                    return 200, json.dumps({"ok": True})
                if url.endswith("/api/worker/v2/complete"):
                    return 200, json.dumps({"ok": True, "job_status": "succeeded"})
                return 404, "{}"

            res = run_v12c_daemon_cycle(
                cfg,
                runner_fn=_make_fake_adb_runner(new_customer_pkg),
                http_fn=fake_http,
                sleep_fn=lambda _s: None,
                session_verifier_fn=_stub_verifier,
                enable_v12d_defaults=True,
            )
            self.assertTrue(res["ok"], f"Expected ok cycle, got: {res}")
            self.assertEqual(res["stage"], "completed")
            # Heartbeat must include hot_cache telemetry because enable_v12d_defaults=True instantiated hot_cache
            hb_payload = captured_calls[0][2]
            self.assertIn("hot_cache_packages", hb_payload)
            comp_payload = [p for _m, u, p in captured_calls if u.endswith("/complete")][0]
            self.assertIn("hot_cache_packages", comp_payload)
            self.assertEqual(comp_payload["observed_package"], new_customer_pkg)

    def test_f03_leased_account_recipes_rotation_failover_and_redaction(self) -> None:
        secret_jwt = "eyJhbGciOiJIUzI1NiJ9.SuperSecretF03TokenValue999"
        secret_pw = "UltraSecretF03Password!888"
        job = {
            "job_id": "job_f03_01",
            "campaign_id": "camp_f03_01",
            "release_id": "rel_f03_01",
            "app_package": "com.customer.f03app",
            "operation_type": "sequential_identity_qa",
            "attempt_no": 1,
            "fencing_token": 1,
            "lease_token": "lease_f03_token_xyz",
            "selection_mode": "explicit_list",
            "requested_identities": ["pool_primary_01"],
            "expected_version_code": 12,
            "expected_version_name": "1.2.0",
            "lifecycle_policy": "resident_no_install",
            "login_recipe_mode": "intent_qa_fixture",
            "leased_account_recipes": {
                "primary": [
                    {
                        "opaque_id": "pool_primary_01",
                        "login_recipe_mode": "intent_qa_fixture",
                        "lease_role": "primary",
                        "credentials": {"auth_token": secret_jwt, "password": secret_pw},
                    }
                ],
                "standby": [
                    {
                        "opaque_id": "pool_standby_01",
                        "login_recipe_mode": "intent_qa_fixture",
                        "lease_role": "standby",
                        "credentials": {"auth_token": "StandbyTokenF03SafeValue"},
                    }
                ],
            },
        }
        mgr = _build_account_rotation_manager_from_job(job)
        self.assertIsNotNone(mgr)
        assert mgr is not None
        self.assertIn(secret_jwt, mgr.all_secrets_to_redact())
        self.assertIn(secret_pw, mgr.all_secrets_to_redact())

        with tempfile.TemporaryDirectory() as tmp:
            cfg = DaemonConfig(
                cloud_url="http://127.0.0.1:8787",
                device_id="dev_p780_f03",
                device_secret="secret_v12f_device_key_0002",
                adb_serial="P780F03SERIAL",
                state_dir=Path(tmp),
            )
            completed_payloads: list[dict[str, Any]] = []

            def fake_http(method: str, url: str, headers: dict[str, str], body: bytes, timeout: int) -> tuple[int, str]:
                payload = json.loads(body.decode("utf-8")) if body else {}
                if url.endswith("/api/worker/v2/heartbeat"):
                    return 200, json.dumps({"ok": True})
                if url.endswith("/api/worker/v2/poll"):
                    return 200, json.dumps({"ok": True, "job": job})
                if url.endswith("/api/worker/v2/renew"):
                    return 200, json.dumps({"ok": True})
                if url.endswith("/api/worker/v2/checkpoint"):
                    return 200, json.dumps({"ok": True})
                if url.endswith("/api/worker/v2/complete"):
                    completed_payloads.append(payload)
                    return 200, json.dumps({"ok": True})
                return 404, "{}"

            res = run_v12c_daemon_cycle(
                cfg,
                runner_fn=_make_fake_adb_runner("com.customer.f03app", fail_first_account_locked=True),
                http_fn=fake_http,
                sleep_fn=lambda _s: None,
                session_verifier_fn=_stub_verifier,
            )
            self.assertTrue(res["ok"], f"Expected ok cycle, got: {res}")
            self.assertEqual(len(completed_payloads), 1)
            comp = completed_payloads[0]
            comp_str = json.dumps(comp)
            self.assertNotIn(secret_jwt, comp_str)
            self.assertNotIn(secret_pw, comp_str)
            rot_summary = comp.get("account_rotation_summary") or {}
            self.assertEqual(len(rot_summary.get("quarantined_accounts") or []), 1)
            self.assertEqual(rot_summary["quarantined_accounts"][0]["opaque_id"], "pool_primary_01")
            self.assertEqual(rot_summary["quarantined_accounts"][0]["quarantine_reason"], "ACCOUNT_LOCKED")
            self.assertEqual(len(rot_summary.get("failover_events") or []), 1)
            self.assertEqual(rot_summary["failover_events"][0]["standby_opaque_id"], "pool_standby_01")

    def test_f01_png_screenshot_capture_c022_exclusion_and_r2_auto_upload(self) -> None:
        import base64
        import hashlib

        fake_png = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDRSYNTHETIC_P780_PNG_BYTES"
        expected_sha = hashlib.sha256(fake_png).hexdigest()

        # 1. C-022 sensitive screen exclusion returns png_bytes=None
        sens = capture_authorized_screenshot(
            "P780F01SERIAL",
            "com.customer.f01app",
            authorized=True,
            foreground_package="com.google.android.gms",
            ui_nodes=[{"pkg": "com.google.android.gms", "text": "Sign in to Google"}],
            capture_bytes_fn=lambda _s: fake_png,
        )
        self.assertFalse(sens["captured"])
        self.assertEqual(sens["status"], "redacted_excluded")
        self.assertIsNone(sens.get("png_bytes"))

        # 2. Authorized non-sensitive screen returns actual png_bytes + exact sha256
        ok_ss = capture_authorized_screenshot(
            "P780F01SERIAL",
            "com.customer.f01app",
            authorized=True,
            foreground_package="com.customer.f01app",
            ui_nodes=[{"pkg": "com.customer.f01app", "text": "Dashboard"}],
            capture_bytes_fn=lambda _s: fake_png,
        )
        self.assertTrue(ok_ss["captured"])
        self.assertEqual(ok_ss["status"], "present")
        self.assertEqual(ok_ss["png_bytes"], fake_png)
        self.assertEqual(ok_ss["sha256"], expected_sha)

        # 3. Full daemon cycle defaults allow_screenshots=True, auto-uploads PNGs to R2,
        #    strips png_bytes before saving pending_store / calling /complete, and records r2_object_key!
        with tempfile.TemporaryDirectory() as tmp:
            cfg = DaemonConfig(
                cloud_url="http://127.0.0.1:8787",
                device_id="dev_p780_f01",
                device_secret="secret_v12f_device_key_0003",
                adb_serial="P780F01SERIAL",
                state_dir=Path(tmp),
            )
            uploaded_artifacts: list[dict[str, Any]] = []
            completed_payloads: list[dict[str, Any]] = []

            def fake_http(method: str, url: str, headers: dict[str, str], body: bytes, timeout: int) -> tuple[int, str]:
                payload = json.loads(body.decode("utf-8")) if body else {}
                if url.endswith("/api/worker/v2/heartbeat"):
                    return 200, json.dumps({"ok": True})
                if url.endswith("/api/worker/v2/poll"):
                    return 200, json.dumps(
                        {
                            "ok": True,
                            "job": {
                                "job_id": "job_f01_01",
                                "campaign_id": "camp_f01_01",
                                "release_id": "rel_f01_01",
                                "app_package": "com.customer.f01app",
                                "operation_type": "sequential_identity_qa",
                                "attempt_no": 1,
                                "fencing_token": 1,
                                "lease_token": "lease_f01_token_xyz",
                                "selection_mode": "explicit_list",
                                "requested_identities": ["qa_acct_01"],
                                "expected_version_code": 12,
                                "expected_version_name": "1.2.0",
                                "lifecycle_policy": "resident_no_install",
                            },
                        }
                    )
                if url.endswith("/api/worker/v2/renew"):
                    return 200, json.dumps({"ok": True})
                if url.endswith("/api/worker/v2/checkpoint"):
                    return 200, json.dumps({"ok": True})
                if url.endswith("/api/worker/v2/artifacts/upload"):
                    uploaded_artifacts.append(payload)
                    aid = payload.get("artifact_id") or f"art_up_{len(uploaded_artifacts)}"
                    r2_key = f"job_f01_01/1/{aid}"
                    return 201, json.dumps(
                        {
                            "ok": True,
                            "artifact_id": aid,
                            "r2_object_key": r2_key,
                            "storage_ref": f"r2://gootester-evidence/{r2_key}",
                            "content_type": payload.get("content_type"),
                            "storage_backend": "r2_object",
                        }
                    )
                if url.endswith("/api/worker/v2/complete"):
                    completed_payloads.append(payload)
                    return 200, json.dumps({"ok": True, "job_status": "succeeded"})
                return 404, "{}"

            res = run_v12c_daemon_cycle(
                cfg,
                runner_fn=_make_fake_adb_runner("com.customer.f01app"),
                http_fn=fake_http,
                sleep_fn=lambda _s: None,
                session_verifier_fn=_stub_verifier,
                capture_bytes_fn=lambda _s: fake_png,
            )
            self.assertTrue(res["ok"], f"Expected ok cycle, got: {res}")
            png_uploads = [u for u in uploaded_artifacts if u.get("kind") == "screenshot"]
            self.assertGreaterEqual(len(png_uploads), 2, "Expected launch + journey PNG uploads")
            for u in png_uploads:
                self.assertEqual(u["content_type"], "image/png")
                self.assertEqual(u["sha256"], expected_sha)
                self.assertEqual(base64.b64decode(u["content_base64"]), fake_png)

            self.assertEqual(len(completed_payloads), 1)
            comp_shots = [a for a in completed_payloads[0]["artifacts"] if a.get("kind") == "screenshot"]
            self.assertGreaterEqual(len(comp_shots), 2)
            for shot in comp_shots:
                self.assertNotIn("png_bytes", shot)
                self.assertEqual(shot["storage_backend"], "r2_object")
                self.assertTrue(str(shot.get("r2_object_key") or "").startswith("job_f01_01/1/"))


if __name__ == "__main__":
    unittest.main()
