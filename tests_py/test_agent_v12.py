"""
tests_py/test_agent_v12.py — WP5 Hardware Runner, Vitals, Daemon & Protocol v2 Cross-Language Tests
---------------------------------------------------------------------------------------------------
Covers acceptance IDs H01–H06, Q04 (JS/Python canonical vectors), and C03 (environment guards).
ZERO real ADB calls and ZERO live network calls; strictly uses injected fake runners & HTTP stubs.
"""

from __future__ import annotations

import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from typing import Any

from agent.adb_core import (
    collect_app_vitals,
    get_device_telemetry,
    parse_installed_version,
    redact_log_text,
)
from agent.app_runner import (
    aggregate_run_telemetry,
    compute_manifest_sha256,
    explore_app_screens,
    run_app_qa_session,
)
from agent.cloud_daemon import (
    DaemonConfig,
    DaemonConfigError,
    PendingCompletionStore,
    canonicalize_query,
    resolve_daemon_config,
    run_single_cycle,
    sign_worker_v2_request,
)

REPO_ROOT = Path(__file__).resolve().parent.parent
NO_SLEEP = lambda _sec: None


def make_fake_adb(responses: dict[str, tuple[int, str, str]], calls_log: list[list[str]] | None = None):
    """Build a deterministic fake ADB runner keyed by command substring."""

    def runner(cmd: list[str], _timeout: int) -> tuple[int, str, str]:
        if calls_log is not None:
            calls_log.append(list(cmd))
        joined = " ".join(cmd[3:])  # strip ['adb', '-s', serial]
        for key, result in responses.items():
            if key in joined:
                return result
        return 0, "", ""

    return runner


class TestH01AdbFailures(unittest.TestCase):
    def test_adb_missing_returns_inconclusive_never_passed(self) -> None:
        runner = make_fake_adb({"get-state": (127, "", "adb binary not found")})
        res = run_app_qa_session("sim_dev_01", "com.example.synth", runner_fn=runner, sleep_fn=NO_SLEEP)
        self.assertFalse(res["ok"])
        self.assertEqual(res["outcome"], "inconclusive")
        self.assertEqual(res["reason_code"], "ADB_MISSING")
        self.assertIsNone(res["metrics"]["ram_pss_mb"])
        self.assertEqual(res["metrics"]["ram_status"], "not_measured")
        self.assertEqual(len(res["manifest_sha256"]), 64)

    def test_device_offline_returns_inconclusive(self) -> None:
        runner = make_fake_adb({"get-state": (1, "", "error: device offline")})
        res = run_app_qa_session("sim_dev_01", "com.example.synth", runner_fn=runner, sleep_fn=NO_SLEEP)
        self.assertEqual(res["outcome"], "inconclusive")
        self.assertEqual(res["reason_code"], "DEVICE_OFFLINE")
        self.assertIsNone(res["metrics"]["crash_count"])
        self.assertEqual(res["metrics"]["crash_status"], "not_measured")

    def test_adb_timeout_returns_inconclusive_with_timeout_metric_status(self) -> None:
        runner = make_fake_adb({"get-state": (124, "", "ADB timeout after 6s")})
        res = run_app_qa_session("sim_dev_01", "com.example.synth", runner_fn=runner, sleep_fn=NO_SLEEP)
        self.assertEqual(res["outcome"], "inconclusive")
        self.assertEqual(res["reason_code"], "ADB_TIMEOUT")
        self.assertEqual(res["metrics"]["ram_status"], "timeout")
        self.assertEqual(res["metrics"]["crash_status"], "timeout")
        self.assertIsNone(res["metrics"]["crash_count"])


class TestH02InstallAndVersionChecks(unittest.TestCase):
    def test_parse_installed_version_variations(self) -> None:
        self.assertEqual(
            parse_installed_version("  versionCode=12 minSdk=24 targetSdk=34\n  versionName=1.2.3\n"),
            (12, "1.2.3"),
        )
        self.assertEqual(
            parse_installed_version("longVersionCode=405\nversionName=2.0.0-beta.1"),
            (405, "2.0.0-beta.1"),
        )
        self.assertEqual(parse_installed_version(""), (None, None))
        self.assertEqual(parse_installed_version("corrupted garbage without fields"), (None, None))

    def test_app_not_installed_fails_explicitly(self) -> None:
        runner = make_fake_adb(
            {
                "get-state": (0, "device", ""),
                "pm path": (1, "", ""),
            }
        )
        res = run_app_qa_session(
            "sim_dev_01",
            "com.example.missing",
            expected_version_code=10,
            runner_fn=runner,
            sleep_fn=NO_SLEEP,
        )
        self.assertFalse(res["ok"])
        self.assertEqual(res["outcome"], "failed")
        self.assertEqual(res["reason_code"], "APP_NOT_INSTALLED")
        self.assertIsNone(res["observed_package"])
        self.assertIsNone(res["observed_version_code"])

    def test_wrong_version_code_fails_explicitly(self) -> None:
        runner = make_fake_adb(
            {
                "get-state": (0, "device", ""),
                "pm path": (0, "package:/data/app/com.example.synth/base.apk", ""),
                "dumpsys package": (0, "versionCode=9 minSdk=24\nversionName=0.9.0", ""),
            }
        )
        res = run_app_qa_session(
            "sim_dev_01",
            "com.example.synth",
            expected_version_code=12,
            runner_fn=runner,
            sleep_fn=NO_SLEEP,
        )
        self.assertFalse(res["ok"])
        self.assertEqual(res["outcome"], "failed")
        self.assertEqual(res["reason_code"], "VERSION_MISMATCH")
        self.assertEqual(res["observed_version_code"], 9)
        self.assertEqual(res["observed_version_name"], "0.9.0")

    def test_unauthorized_package_rejected_before_adb(self) -> None:
        calls: list[list[str]] = []
        runner = make_fake_adb({"get-state": (0, "device", "")}, calls_log=calls)
        res = run_app_qa_session(
            "sim_dev_01",
            "com.evil.unapproved",
            authorized_packages=["com.example.synth"],
            runner_fn=runner,
            sleep_fn=NO_SLEEP,
        )
        self.assertEqual(res["outcome"], "failed")
        self.assertEqual(res["reason_code"], "UNAUTHORIZED_PACKAGE")
        self.assertEqual(calls, [])


class TestH03HonestTelemetryAndRedaction(unittest.TestCase):
    def test_empty_malformed_and_timeout_vitals_never_fabricate_defaults(self) -> None:
        runner = make_fake_adb(
            {
                "dumpsys meminfo": (0, "No process found for: com.example.synth", ""),
                "dumpsys gfxinfo": (0, "malformed unparseable gfx blob", ""),
                "logcat -d -b crash": (124, "", "ADB timeout after 8s"),
            }
        )
        vitals = collect_app_vitals("sim_dev_01", "com.example.synth", runner_fn=runner)
        self.assertIsNone(vitals["ram_pss_mb"])
        self.assertEqual(vitals["ram_status"], "not_measured")
        self.assertIsNone(vitals["jank_pct"])
        self.assertEqual(vitals["jank_status"], "parse_error")
        self.assertIsNone(vitals["crash_count"])
        self.assertEqual(vitals["crash_status"], "timeout")
        self.assertIsNone(vitals["anr_count"])
        self.assertEqual(vitals["anr_status"], "timeout")

    def test_zero_frames_rendered_marks_jank_not_measured(self) -> None:
        runner = make_fake_adb(
            {
                "dumpsys meminfo": (0, "TOTAL PSS:   92160", ""),
                "dumpsys gfxinfo": (0, "Total frames rendered: 0\nJanky frames: 0 (0.00%)", ""),
                "logcat -d -b crash": (0, "", ""),
            }
        )
        vitals = collect_app_vitals("sim_dev_01", "com.example.synth", runner_fn=runner)
        self.assertEqual(vitals["ram_pss_mb"], 90.0)
        self.assertEqual(vitals["ram_status"], "measured")
        self.assertIsNone(vitals["jank_pct"])
        self.assertEqual(vitals["jank_status"], "not_measured")
        # True 0 ONLY because logcat succeeded with rc == 0!
        self.assertEqual(vitals["crash_count"], 0)
        self.assertEqual(vitals["crash_status"], "measured")
        self.assertEqual(vitals["anr_count"], 0)
        self.assertEqual(vitals["anr_status"], "measured")

    def test_failed_logcat_command_returns_none_not_zero(self) -> None:
        runner = make_fake_adb(
            {
                "dumpsys meminfo": (1, "", "permission denied"),
                "dumpsys gfxinfo": (1, "", "permission denied"),
                "logcat -d -b crash": (1, "", "read error"),
            }
        )
        vitals = collect_app_vitals("sim_dev_01", "com.example.synth", runner_fn=runner)
        self.assertIsNone(vitals["crash_count"])
        self.assertEqual(vitals["crash_status"], "not_measured")
        self.assertIsNone(vitals["anr_count"])
        self.assertEqual(vitals["anr_status"], "not_measured")

    def test_crash_detected_fails_session_and_redacts_pii(self) -> None:
        crash_log = (
            "E AndroidRuntime: FATAL EXCEPTION: main\n"
            "E AndroidRuntime: Process: com.example.synth, PID: 4210\n"
            "E AndroidRuntime: User leak: dev1@example.test Bearer gt_live_secretvalue12345678\n"
        )
        runner = make_fake_adb(
            {
                "get-state": (0, "device", ""),
                "pm path": (0, "package:/data/app/base.apk", ""),
                "dumpsys package": (0, "versionCode=5\nversionName=1.0.5", ""),
                "dumpsys window": (0, "mCurrentFocus=Window{abc u0 com.example.synth/MainActivity}", ""),
                "cat /sdcard/gootester_ui.xml": (
                    0,
                    '<hierarchy><node package="com.example.synth" text="Home" clickable="true" bounds="[10,10][200,100]" /></hierarchy>',
                    "",
                ),
                "dumpsys meminfo": (0, "TOTAL PSS: 102400", ""),
                "dumpsys gfxinfo": (0, "Total frames rendered: 120\nJanky frames: 3 (2.50%)", ""),
                "logcat -d -b crash": (0, crash_log, ""),
            }
        )
        res = run_app_qa_session(
            "sim_dev_01",
            "com.example.synth",
            expected_version_code=5,
            max_steps=1,
            runner_fn=runner,
            sleep_fn=NO_SLEEP,
        )
        self.assertEqual(res["outcome"], "failed")
        self.assertEqual(res["reason_code"], "CRASH_OR_ANR_DETECTED")
        self.assertEqual(res["metrics"]["crash_count"], 1)
        self.assertEqual(res["metrics"]["crash_status"], "measured")

        redacted = redact_log_text(crash_log)
        self.assertNotIn("dev1@example.test", redacted)
        self.assertNotIn("gt_live_secretvalue12345678", redacted)

    def test_device_telemetry_never_uploads_google_accounts(self) -> None:
        calls: list[list[str]] = []
        runner = make_fake_adb(
            {
                "get-state": (0, "device", ""),
                "ro.product.model": (0, "Synthetic Model X", ""),
                "ro.build.version.release": (1, "", "probe failed"),
                "ro.build.version.sdk": (0, "34", ""),
                "dumpsys battery": (0, "Current Battery Service state:\n  level: 78", ""),
            },
            calls_log=calls,
        )
        tel = get_device_telemetry("sim_dev_01", runner_fn=runner)
        self.assertTrue(tel["online"])
        self.assertNotIn("accounts", tel)
        self.assertEqual(tel["model"], "Synthetic Model X")
        self.assertIsNone(tel["android_ver"])
        self.assertEqual(tel["capabilities"]["os_probe"], "unknown")
        self.assertEqual(tel["capabilities"]["battery_pct"], 78)
        self.assertEqual(tel["capabilities"]["battery_status"], "measured")
        # Ensure dumpsys account was NEVER called
        self.assertFalse(any("account" in " ".join(c) for c in calls))


class TestH04UiExplorationBoundaries(unittest.TestCase):
    def test_blocks_billing_settings_uninstall_and_external_packages(self) -> None:
        ui_xml = """<hierarchy>
            <node package="com.android.settings" text="Wi-Fi Settings" clickable="true" bounds="[0,0][200,100]" />
            <node package="com.android.vending" text="Install" clickable="true" bounds="[0,100][200,200]" />
            <node package="com.example.synth" text="Buy Premium Subscription" clickable="true" bounds="[0,200][200,300]" />
            <node package="com.example.synth" text="Delete Account" clickable="true" bounds="[0,300][200,400]" />
            <node package="com.example.synth" text="Explore Lessons" clickable="true" bounds="[100,500][300,600]" />
        </hierarchy>"""
        taps: list[list[str]] = []

        def fake_runner(cmd: list[str], _timeout: int) -> tuple[int, str, str]:
            joined = " ".join(cmd[3:])
            if "input tap" in joined:
                taps.append(cmd)
                return 0, "", ""
            if "dumpsys window" in joined:
                return 0, "mCurrentFocus=Window{1 u0 com.example.synth/MainActivity}", ""
            if "cat /sdcard/gootester_ui.xml" in joined:
                return 0, ui_xml, ""
            return 0, "", ""

        tour = explore_app_screens("sim_dev_01", "com.example.synth", max_steps=1, runner_fn=fake_runner, sleep_fn=NO_SLEEP)
        # Only "Explore Lessons" at center (200, 550) should be tapped!
        self.assertEqual(len(taps), 1)
        self.assertEqual(taps[0][-2:], ["200", "550"])
        self.assertEqual(tour["visited_elements"], ["Explore Lessons"])
        self.assertGreaterEqual(len(tour["blocked_actions"]), 4)
        self.assertEqual(len(tour["steps"]), 1)
        self.assertTrue(tour["steps"][0]["passed"])
        self.assertIn("expected", tour["steps"][0])
        self.assertIn("actual", tour["steps"][0])


class TestH05MultiRunAggregator(unittest.TestCase):
    def test_aggregates_only_measured_samples_with_counts(self) -> None:
        runs = [
            {
                "outcome": "passed",
                "reason_code": "OK",
                "observed_version_code": 12,
                "manifest_sha256": "a" * 64,
                "metrics": {
                    "ram_pss_mb": 100.0,
                    "ram_status": "measured",
                    "jank_pct": 2.0,
                    "jank_status": "measured",
                    "crash_count": 0,
                    "crash_status": "measured",
                    "anr_count": None,
                    "anr_status": "timeout",
                },
            },
            {
                "outcome": "failed",
                "reason_code": "CRASH_OR_ANR_DETECTED",
                "observed_version_code": 12,
                "manifest_sha256": "b" * 64,
                "metrics": {
                    "ram_pss_mb": 140.0,
                    "ram_status": "measured",
                    "jank_pct": None,
                    "jank_status": "not_measured",
                    "crash_count": 2,
                    "crash_status": "measured",
                    "anr_count": None,
                    "anr_status": "not_measured",
                },
            },
            {
                "outcome": "inconclusive",
                "reason_code": "ADB_TIMEOUT",
                "observed_version_code": None,
                "manifest_sha256": "c" * 64,
                "metrics": {
                    "ram_pss_mb": None,
                    "ram_status": "timeout",
                    "jank_pct": None,
                    "jank_status": "timeout",
                    "crash_count": None,
                    "crash_status": "timeout",
                    "anr_count": None,
                    "anr_status": "timeout",
                },
            },
        ]
        agg = aggregate_run_telemetry(runs)
        self.assertEqual(agg["total_runs"], 3)
        self.assertEqual(agg["passed_runs"], 1)
        self.assertEqual(agg["failed_runs"], 1)
        self.assertEqual(agg["inconclusive_runs"], 1)
        self.assertEqual(agg["ram_pss_mb"]["avg"], 120.0)
        self.assertEqual(agg["ram_pss_mb"]["sample_count"], 2)
        self.assertEqual(agg["jank_pct"]["avg"], 2.0)
        self.assertEqual(agg["jank_pct"]["sample_count"], 1)
        self.assertEqual(agg["crash_count"]["total"], 2)
        self.assertEqual(agg["crash_count"]["sample_count"], 2)
        # ANR was never measured -> None, sample_count 0 (never 0!)
        self.assertIsNone(agg["anr_count"]["total"])
        self.assertEqual(agg["anr_count"]["sample_count"], 0)
        self.assertEqual(agg["anr_count"]["status"], "not_measured")
        self.assertEqual(len(agg["per_run_samples"]), 3)


class TestH06DaemonInterruptionAndRecovery(unittest.TestCase):
    def test_interrupted_completion_retries_idempotently_without_rerun_and_redacts_disk_file(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            secret = "dev_secret_synthetic_0123456789abcdef"
            lease_token = "lease_synthetic_token_abcdef1234567890"
            config = DaemonConfig(
                cloud_url="http://127.0.0.1:8787",
                device_id="dev_sim_001",
                device_secret=secret,
                adb_serial="sim_serial_001",
                state_dir=Path(tmpdir),
            )

            launch_invocations = 0

            def fake_adb(cmd: list[str], _timeout: int) -> tuple[int, str, str]:
                nonlocal launch_invocations
                joined = " ".join(cmd[3:])
                if "monkey" in joined:
                    launch_invocations += 1
                    return 0, "", ""
                if "get-state" in joined:
                    return 0, "device", ""
                if "ro.product.model" in joined:
                    return 0, "Sim Phone V12", ""
                if "ro.build.version.release" in joined:
                    return 0, "14", ""
                if "ro.build.version.sdk" in joined:
                    return 0, "34", ""
                if "dumpsys battery" in joined:
                    return 0, "level: 88", ""
                if "pm path" in joined:
                    return 0, "package:/data/app/base.apk", ""
                if "dumpsys package" in joined:
                    return 0, "versionCode=7\nversionName=1.0.7", ""
                if "dumpsys window" in joined:
                    return 0, "mCurrentFocus=Window{1 u0 com.example.synth/MainActivity}", ""
                if "cat /sdcard/gootester_ui.xml" in joined:
                    return 0, '<hierarchy><node package="com.example.synth" text="Start" clickable="true" bounds="[10,10][200,100]" /></hierarchy>', ""
                if "dumpsys meminfo" in joined:
                    return 0, "TOTAL PSS: 65536", ""
                if "dumpsys gfxinfo" in joined:
                    return 0, "Total frames rendered: 100\nJanky frames: 2 (2.00%)", ""
                if "logcat -d -b crash" in joined:
                    return 0, "", ""
                return 0, "", ""

            complete_attempts: list[dict[str, Any]] = []
            fail_first_complete = True

            def fake_http(method: str, url: str, headers: dict[str, str], body_bytes: bytes, _timeout: int) -> tuple[int, str]:
                nonlocal fail_first_complete
                self.assertEqual(headers["X-Worker-Protocol"], "v2")
                self.assertEqual(headers["X-Worker-Device-Id"], "dev_sim_001")
                body = json.loads(body_bytes.decode("utf-8")) if body_bytes else {}
                if url.endswith("/api/worker/v2/heartbeat"):
                    self.assertNotIn("accounts", body)
                    return 200, json.dumps({"ok": True})
                if url.endswith("/api/worker/v2/poll"):
                    if launch_invocations == 0:
                        return 200, json.dumps(
                            {
                                "ok": True,
                                "job": {
                                    "job_id": "job_sim_01",
                                    "campaign_id": "camp_sim_01",
                                    "release_id": "rel_sim_01",
                                    "app_package": "com.example.synth",
                                    "operation_type": "launch_smoke_tour",
                                    "attempt_no": 1,
                                    "expected_version_code": 7,
                                    "expected_version_name": "1.0.7",
                                    "lease_token": lease_token,
                                },
                            }
                        )
                    return 200, json.dumps({"ok": True, "job": None})
                if url.endswith("/api/worker/v2/renew"):
                    return 200, json.dumps({"ok": True, "job_status": "running"})
                if url.endswith("/api/worker/v2/complete"):
                    complete_attempts.append(body)
                    if fail_first_complete:
                        fail_first_complete = False
                        raise ConnectionError("Simulated network interruption before ack")
                    return 200, json.dumps({"ok": True, "run_id": "run_sim_01"})
                return 404, json.dumps({"ok": False})

            # Cycle 1: executes app, saves pending completion, hits simulated network crash
            res1 = run_single_cycle(config, runner_fn=fake_adb, http_fn=fake_http, sleep_fn=NO_SLEEP)
            self.assertFalse(res1["ok"])
            self.assertEqual(res1["stage"], "complete_deferred")
            self.assertTrue(res1["pending_retry"])
            self.assertEqual(launch_invocations, 1)

            # Inspect pending_completions.json on disk: ZERO plaintext secret, lease_token, or emails!
            pending_file = Path(tmpdir) / "pending_completions.json"
            self.assertTrue(pending_file.exists())
            raw_disk = pending_file.read_text(encoding="utf-8")
            self.assertNotIn(secret, raw_disk)
            self.assertNotIn(lease_token, raw_disk)
            self.assertIn(res1["manifest_sha256"], raw_disk)

            # Cycle 2 (after restart): flushes exact saved completion idempotently without re-running app!
            res2 = run_single_cycle(config, runner_fn=fake_adb, http_fn=fake_http, sleep_fn=NO_SLEEP)
            self.assertTrue(res2["ok"])
            self.assertEqual(res2["flush"]["flushed"], 1)
            self.assertEqual(launch_invocations, 1)  # App was NOT re-executed!
            self.assertEqual(len(complete_attempts), 2)
            self.assertEqual(complete_attempts[0]["manifest_sha256"], complete_attempts[1]["manifest_sha256"])
            self.assertEqual(complete_attempts[1]["lease_token"], lease_token)
            self.assertEqual(PendingCompletionStore(Path(tmpdir), secret).load_all(), [])


class TestQ04CrossLanguageCanonicalVectors(unittest.TestCase):
    def test_python_and_js_v2_signatures_match_byte_for_byte(self) -> None:
        vectors = [
            {
                "deviceId": "dev_sim_001",
                "secret": "synthetic_device_secret_v12_0001",
                "method": "POST",
                "pathWithQuery": "/api/worker/v2/poll",
                "rawBody": '{"device_id":"dev_sim_001"}',
                "timestampSec": 1764000000,
                "nonce": "nc_vector_0001",
            },
            {
                "deviceId": "dev_sim_002",
                "secret": "synthetic_device_secret_v12_0002",
                "method": "post",
                "pathWithQuery": "/api/worker/v2/complete?z=last&a=hello+world&a=1&special=%21%27%28%29%2A~-._&empty=",
                "rawBody": '{"job_id":"job_1","outcome":"passed","ram_pss_mb":null}',
                "timestampSec": 1764000123,
                "nonce": "nc_vector_0002",
            },
            {
                "deviceId": "dev_sim_003",
                "secret": "synthetic_device_secret_v12_0003",
                "method": "POST",
                "pathWithQuery": "/api/worker/v2/heartbeat?k=a%2Bb&k=a+b",
                "rawBody": "",
                "timestampSec": 1764000456,
                "nonce": "nc_vector_0003",
            },
        ]

        js_script = (
            "import { signWorkerV2Request } from './src/lib/hardware_queue.js';\n"
            f"const vectors = {json.dumps(vectors)};\n"
            "const out = [];\n"
            "for (const v of vectors) {\n"
            "  const signed = await signWorkerV2Request({\n"
            "    deviceId: v.deviceId, secret: v.secret, method: v.method,\n"
            "    urlOrPath: v.pathWithQuery, rawBody: v.rawBody,\n"
            "    timestampSec: v.timestampSec, nonce: v.nonce\n"
            "  });\n"
            "  out.push({ canonical: signed.canonical, signature: signed.signature, bodySha256Hex: signed.bodySha256Hex });\n"
            "}\n"
            "console.log(JSON.stringify(out));\n"
        )
        proc = subprocess.run(
            ["node", "--input-type=module", "-e", js_script],
            cwd=str(REPO_ROOT),
            capture_output=True,
            text=True,
            check=True,
        )
        js_results = json.loads(proc.stdout)

        for vec, js_res in zip(vectors, js_results):
            py_res = sign_worker_v2_request(
                device_id=vec["deviceId"],
                secret=vec["secret"],
                method=vec["method"],
                path_with_query=vec["pathWithQuery"],
                raw_body=vec["rawBody"],
                timestamp_sec=vec["timestampSec"],
                nonce=vec["nonce"],
            )
            self.assertEqual(py_res["canonical"], js_res["canonical"])
            self.assertEqual(py_res["body_sha256_hex"], js_res["bodySha256Hex"])
            self.assertEqual(py_res["signature"], js_res["signature"])

        # Direct canonicalize_query RFC 3986 check
        self.assertEqual(
            canonicalize_query("b=2&a=hello+world&a=1&p=!'()*~-._"),
            "a=1&a=hello%20world&b=2&p=%21%27%28%29%2A~-._",
        )


class TestC03EnvironmentGuards(unittest.TestCase):
    def test_refuses_missing_url_and_accidental_live_targets(self) -> None:
        with self.assertRaises(DaemonConfigError):
            resolve_daemon_config({"GOOTESTER_DEVICE_ID": "dev_1", "GOOTESTER_DEVICE_SECRET": "x" * 20, "GOOTESTER_ADB_SERIAL": "s1"})

        with self.assertRaises(DaemonConfigError):
            resolve_daemon_config(
                {
                    "GOOTESTER_CLOUD_URL": "https://totentung.tech",
                    "GOOTESTER_DEVICE_ID": "dev_1",
                    "GOOTESTER_DEVICE_SECRET": "x" * 20,
                    "GOOTESTER_ADB_SERIAL": "s1",
                }
            )

        with self.assertRaises(DaemonConfigError):
            resolve_daemon_config(
                {
                    "GOOTESTER_CLOUD_URL": "http://staging.example.test",
                    "GOOTESTER_DEVICE_ID": "dev_1",
                    "GOOTESTER_DEVICE_SECRET": "x" * 20,
                    "GOOTESTER_ADB_SERIAL": "s1",
                }
            )

        # Shared WORKER_HMAC_SECRET is NOT accepted as fallback
        with self.assertRaises(DaemonConfigError):
            resolve_daemon_config(
                {
                    "GOOTESTER_CLOUD_URL": "http://127.0.0.1:8787",
                    "GOOTESTER_DEVICE_ID": "dev_1",
                    "WORKER_HMAC_SECRET": "x" * 20,
                    "GOOTESTER_ADB_SERIAL": "s1",
                }
            )

        cfg = resolve_daemon_config(
            {
                "GOOTESTER_CLOUD_URL": "http://127.0.0.1:8787",
                "GOOTESTER_DEVICE_ID": "dev_sim_01",
                "GOOTESTER_DEVICE_SECRET": "synthetic_secret_0123456789",
                "GOOTESTER_ADB_SERIAL": "sim_serial_01",
            }
        )
        self.assertEqual(cfg.cloud_url, "http://127.0.0.1:8787")
        self.assertEqual(cfg.device_id, "dev_sim_01")


if __name__ == "__main__":
    unittest.main()
