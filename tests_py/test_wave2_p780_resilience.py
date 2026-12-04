"""
tests_py/test_wave2_p780_resilience.py — Wave-2 P780 Hardware Resilience & Operational Hardening Tests
------------------------------------------------------------------------------------------------------
Covers all 6 Wave-2 resilience upgrades:
1. Bounded ADB auto-recovery (`attempt_adb_usb_recovery` + 3 consecutive offline probes + 300s rate limit).
2. Lockscreen verification (`is_keyguard_locked` -> fail-fast `DEVICE_LOCKSCREEN_ACTIVE`) & Doze disable
   (`disable_device_doze` during preflight/wake).
3. Chunked 1 MiB streaming APK download (`HostApkCache.put_stream` / `fetch_verified_apk_v2`) with
   incremental SHA-256 verification, `max_bytes` enforcement, atomic `os.replace`, and `.part` cleanup.
4. Startup hot-cache reconciliation (`DeviceHotCacheManager.reconcile_on_device_packages`) skipping
   `PROTECTED_RESIDENT_PACKAGES` & system/test tooling, enabling LRU eviction + safe `main()` startup hook.
5. Anonymous guest smoke synthesis (`allow_anonymous_smoke=True` + empty inventory -> `qa_smoke_01` with
   `updates_human_tester_count=False` & `anonymous_smoke=True`) and narrowed in-app password-prompt guard
   for `ui_credential_form` inside `target_package` while still strictly blocking GMS/Chrome/OTP/CAPTCHA/2-step/passkey/biometric.
6. Optional `--log-file <path>` CLI argument configuring `RotatingFileHandler(maxBytes=10 MiB, backupCount=5)`.

Strictly offline & deterministic (zero live ADB or network calls, zero real serials or PII).
"""

from __future__ import annotations

import hashlib
import io
import json
import logging
import logging.handlers
import tempfile
import unittest
from contextlib import redirect_stderr
from pathlib import Path
from typing import Any, Optional
from unittest import mock

from agent.account_contract import ApprovedIdentity
from agent.account_rotation import AccountLeaseCredential, AccountRotationManager
from agent.adb_core import (
    attempt_adb_usb_recovery,
    collect_device_preflight,
    disable_device_doze,
    ensure_device_awake_and_portrait,
    ensure_device_awake_low_brightness,
    is_keyguard_locked,
)
from agent.apk_lifecycle import DeviceHotCacheManager, HostApkCache, STREAM_CHUNK_BYTES
from agent.cloud_daemon import (
    ADB_RECOVERY_MIN_INTERVAL_SEC,
    ADB_RECOVERY_OFFLINE_THRESHOLD,
    DAEMON_LOGGER_NAME,
    LOG_FILE_BACKUP_COUNT,
    LOG_FILE_MAX_BYTES,
    AdbRecoveryTracker,
    DaemonConfig,
    close_daemon_logger_handlers,
    configure_daemon_logger,
    fetch_verified_apk_v2,
    main as daemon_main,
    run_v12c_daemon_cycle,
)
from agent.ram_governor import P780RamGovernor
from agent.runner_v12c import (
    LocalDeviceLeaseLock,
    detect_security_challenge,
    run_v12c_qa_job,
)

SIM_SERIAL = "sim_p780_wave2_99"
SIM_PKG = "com.customer.wave2app"
NO_SLEEP = lambda _s: None


def _make_config(state_dir: Path, *, serial: str = SIM_SERIAL) -> DaemonConfig:
    return DaemonConfig(
        cloud_url="http://127.0.0.1:8787",
        device_id="dev_p780_wave2_01",
        device_secret="synthetic_wave2_device_secret_0123456789",
        adb_serial=serial,
        state_dir=state_dir,
        authorized_packages=frozenset({SIM_PKG}),
    )


def _make_fake_adb(
    *,
    pkg: str = SIM_PKG,
    serial: str = SIM_SERIAL,
    device_state: str = "device",
    window_policy_out: str = "isStatusBarKeyguard=false\nmShowingLockscreen=false",
    doze_resp: tuple[int, str, str] = (0, "Deep idle mode disabled", ""),
    ui_xml_fn=None,
    fg_fn=None,
    calls_log: Optional[list[list[str]]] = None,
):
    state = {"pid": 8200, "tapped_submit": False}

    def _runner(cmd: list[str], _timeout: int = 10) -> tuple[int, str, str]:
        if calls_log is not None:
            calls_log.append(list(cmd))
        if cmd[:3] == ["adb", "devices", "-l"]:
            if device_state == "disconnected":
                return 0, "List of devices attached\n", ""
            return 0, f"List of devices attached\n{serial} {device_state} model:P780\n", ""
        if len(cmd) >= 2 and cmd[0] == "adb" and cmd[1] in ("reconnect", "kill-server", "start-server"):
            return 0, "", ""
        sub = " ".join(cmd[3:])
        if sub == "get-state":
            if device_state == "device":
                return 0, "device", ""
            if device_state == "offline":
                return 1, "", "error: device offline"
            return 1, "", "error: device not found"
        if "dumpsys window policy" in sub:
            return 0, window_policy_out, ""
        if "dumpsys deviceidle disable" in sub:
            return doze_resp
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
            return 0, f"package:/data/app/{pkg}/base.apk", ""
        if "dumpsys package" in sub:
            return 0, "versionCode=21\nversionName=2.1.0", ""
        if "resolve-activity" in sub:
            return 0, f"{pkg}/.MainActivity", ""
        if "input tap" in sub:
            state["tapped_submit"] = True
            return 0, "", ""
        if "dumpsys window" in sub:
            fg = fg_fn() if fg_fn else pkg
            return 0, f"mCurrentFocus=Window{{1 u0 {fg}/.MainActivity}}", ""
        if "pidof" in sub:
            return 0, str(state["pid"]), ""
        if "uiautomator dump" in sub:
            return 0, "dumped", ""
        if "cat /sdcard/gootester_ui.xml" in sub:
            if ui_xml_fn is not None:
                return 0, ui_xml_fn(state), ""
            return 0, f'<hierarchy><node package="{pkg}" text="Welcome Home" bounds="[0,0][200,100]" /></hierarchy>', ""
        if "===GT_V12D_MEMINFO===" in sub:
            return (
                0,
                "===GT_V12D_MEMINFO===\nTOTAL PSS: 65536\n===GT_V12D_GFXINFO===\nTotal frames rendered: 60\nJanky frames: 1 (1.67%)\n===GT_V12D_LOGCAT===\n===GT_V12D_LOGCAT_RC:0===\n",
                "",
            )
        if "dumpsys meminfo" in sub:
            return 0, "TOTAL PSS: 65536", ""
        if "dumpsys gfxinfo" in sub:
            return 0, "Total frames rendered: 60\nJanky frames: 1 (1.67%)", ""
        if "logcat -d -b crash" in sub:
            return 0, "", ""
        if "logcat -d -t" in sub:
            return 0, f"I ActivityManager: Displayed {pkg}/.MainActivity", ""
        return 0, "Status: ok", ""

    return _runner


class TestWave2AdbAutoRecovery(unittest.TestCase):
    def test_attempt_adb_usb_recovery_reconnect_offline_and_server_restart_fallback(self) -> None:
        # 1. `adb reconnect offline` recovers device immediately -> does NOT call kill-server/start-server
        calls_fast: list[tuple[list[str], int]] = []
        reconnected = {"done": False}

        def runner_fast(cmd: list[str], timeout: int) -> tuple[int, str, str]:
            calls_fast.append((list(cmd), timeout))
            if cmd == ["adb", "reconnect", "offline"]:
                reconnected["done"] = True
                return 0, "reconnecting offline", ""
            if cmd == ["adb", "-s", SIM_SERIAL, "get-state"]:
                return (0, "device", "") if reconnected["done"] else (1, "", "error: device offline")
            return 0, "", ""

        res_fast = attempt_adb_usb_recovery(SIM_SERIAL, runner_fn=runner_fast)
        self.assertTrue(res_fast["ok"])
        self.assertTrue(res_fast["recovered"])
        self.assertEqual(res_fast["method"], "reconnect_offline")
        self.assertEqual(res_fast["adb_state"], "device")
        self.assertEqual(calls_fast[0], (["adb", "reconnect", "offline"], 10))
        self.assertEqual(calls_fast[1][0], ["adb", "-s", SIM_SERIAL, "get-state"])
        self.assertFalse(any("kill-server" in c[0] for c in calls_fast))
        self.assertNotIn(SIM_SERIAL, json.dumps(res_fast))

        # 2. Still offline after `reconnect offline` -> escalates to `kill-server` + `start-server` (timeout 15s)
        calls_full: list[tuple[list[str], int]] = []
        restarted = {"done": False}

        def runner_full(cmd: list[str], timeout: int) -> tuple[int, str, str]:
            calls_full.append((list(cmd), timeout))
            if cmd == ["adb", "start-server"]:
                restarted["done"] = True
                return 0, "* daemon started successfully", ""
            if cmd == ["adb", "-s", SIM_SERIAL, "get-state"]:
                return (0, "device", "") if restarted["done"] else (1, "", f"error: device {SIM_SERIAL} offline")
            return 0, "", ""

        res_full = attempt_adb_usb_recovery(SIM_SERIAL, runner_fn=runner_full)
        self.assertTrue(res_full["ok"])
        self.assertTrue(res_full["recovered"])
        self.assertEqual(res_full["method"], "kill_start_server")
        self.assertEqual(calls_full[0], (["adb", "reconnect", "offline"], 10))
        self.assertEqual(calls_full[2], (["adb", "kill-server"], 15))
        self.assertEqual(calls_full[3], (["adb", "start-server"], 15))
        self.assertEqual(calls_full[4][0], ["adb", "-s", SIM_SERIAL, "get-state"])
        self.assertNotIn(SIM_SERIAL, json.dumps(res_full))

    def test_daemon_cycle_triggers_recovery_after_3_offline_cycles_and_rate_limits_300s(self) -> None:
        self.assertEqual(ADB_RECOVERY_OFFLINE_THRESHOLD, 3)
        self.assertEqual(ADB_RECOVERY_MIN_INTERVAL_SEC, 300.0)

        with tempfile.TemporaryDirectory() as td:
            cfg = _make_config(Path(td))
            mono = {"t": 1000.0}
            recovery_invocations: list[str] = []

            def fake_recovery(serial: str, *, runner_fn=None) -> dict[str, Any]:
                recovery_invocations.append(serial)
                return {
                    "ok": False,
                    "recovered": False,
                    "method": "recovery_failed",
                    "adb_state": "device_offline",
                    "serial_redacted": "[REDACTED_SERIAL]",
                    "steps": [],
                }

            tracker = AdbRecoveryTracker(
                offline_threshold=3,
                min_interval_sec=300.0,
                monotonic_fn=lambda: mono["t"],
                recovery_fn=fake_recovery,
            )

            def fake_http(_m: str, url: str, _h: dict[str, str], _b: bytes, _t: int) -> tuple[int, str]:
                if url.endswith("/heartbeat"):
                    return 200, '{"ok":true}'
                if url.endswith("/poll"):
                    return 200, '{"ok":true,"job":null}'
                return 404, "{}"

            offline_adb = _make_fake_adb(device_state="offline")
            online_adb = _make_fake_adb(device_state="device")

            # Cycles 1 & 2 offline: below threshold -> NO recovery invoked
            c1 = run_v12c_daemon_cycle(cfg, runner_fn=offline_adb, http_fn=fake_http, sleep_fn=NO_SLEEP, adb_recovery_tracker=tracker)
            c2 = run_v12c_daemon_cycle(cfg, runner_fn=offline_adb, http_fn=fake_http, sleep_fn=NO_SLEEP, adb_recovery_tracker=tracker)
            self.assertEqual(c1["stage"], "device_not_safe_or_offline")
            self.assertEqual(c2["stage"], "device_not_safe_or_offline")
            self.assertEqual(len(recovery_invocations), 0)
            self.assertEqual(tracker.consecutive_offline, 2)

            # Cycle 3 offline (t=1000s): hits threshold 3 -> invokes recovery and logs redacted outcome!
            stderr_buf = io.StringIO()
            with redirect_stderr(stderr_buf):
                c3 = run_v12c_daemon_cycle(cfg, runner_fn=offline_adb, http_fn=fake_http, sleep_fn=NO_SLEEP, adb_recovery_tracker=tracker)
            self.assertEqual(len(recovery_invocations), 1)
            self.assertTrue(c3["adb_recovery"]["attempted"])
            self.assertFalse(c3["adb_recovery"]["rate_limited"])
            self.assertIn("ADB USB recovery attempted", stderr_buf.getvalue())
            self.assertNotIn(SIM_SERIAL, stderr_buf.getvalue())

            # Cycle 4 offline 120s later (< 300s) -> rate-limited, NO second recovery!
            mono["t"] += 120.0
            c4 = run_v12c_daemon_cycle(cfg, runner_fn=offline_adb, http_fn=fake_http, sleep_fn=NO_SLEEP, adb_recovery_tracker=tracker)
            self.assertEqual(len(recovery_invocations), 1)
            self.assertFalse(c4["adb_recovery"]["attempted"])
            self.assertTrue(c4["adb_recovery"]["rate_limited"])

            # Cycle 5 offline 301s after first recovery (>= 300s) -> invokes recovery again!
            mono["t"] += 181.0
            with redirect_stderr(io.StringIO()):
                c5 = run_v12c_daemon_cycle(cfg, runner_fn=offline_adb, http_fn=fake_http, sleep_fn=NO_SLEEP, adb_recovery_tracker=tracker)
            self.assertEqual(len(recovery_invocations), 2)
            self.assertTrue(c5["adb_recovery"]["attempted"])

            # Online cycle resets consecutive counter back to 0!
            c6 = run_v12c_daemon_cycle(cfg, runner_fn=online_adb, http_fn=fake_http, sleep_fn=NO_SLEEP, adb_recovery_tracker=tracker)
            self.assertTrue(c6["ok"])
            self.assertEqual(tracker.consecutive_offline, 0)

            # 2 more offline probes after reset (even >300s later) do NOT trigger recovery yet!
            mono["t"] += 500.0
            run_v12c_daemon_cycle(cfg, runner_fn=offline_adb, http_fn=fake_http, sleep_fn=NO_SLEEP, adb_recovery_tracker=tracker)
            run_v12c_daemon_cycle(cfg, runner_fn=offline_adb, http_fn=fake_http, sleep_fn=NO_SLEEP, adb_recovery_tracker=tracker)
            self.assertEqual(len(recovery_invocations), 2)


class TestWave2LockscreenAndDozeDisable(unittest.TestCase):
    def test_is_keyguard_locked_and_disable_device_doze(self) -> None:
        self.assertIs(
            is_keyguard_locked(SIM_SERIAL, runner_fn=lambda _c, _t: (0, "  isStatusBarKeyguard=true\n", "")),
            True,
        )
        self.assertIs(
            is_keyguard_locked(SIM_SERIAL, runner_fn=lambda _c, _t: (0, "  mShowingLockscreen=true\n", "")),
            True,
        )
        self.assertIs(
            is_keyguard_locked(
                SIM_SERIAL,
                runner_fn=lambda _c, _t: (0, "isStatusBarKeyguard=false\nmShowingLockscreen=false\n", ""),
            ),
            False,
        )
        self.assertIsNone(
            is_keyguard_locked(SIM_SERIAL, runner_fn=lambda _c, _t: (0, "unrelated window output", ""))
        )
        # Android 11 (TINNO P780 SDK 30): `dumpsys window policy` omits legacy keys;
        # fallback to `dumpsys window` reads `isKeyguardShowing=true|false`.
        def fake_android11_locked(cmd: list[str], _t: int) -> tuple[int, str, str]:
            sub = " ".join(cmd[3:])
            if sub == "shell dumpsys window policy":
                return 0, "  deviceHasKeyguard=true\n  screenState=SCREEN_STATE_ON\n", ""
            if sub == "shell dumpsys window":
                return 0, "  mShowingDream=false isKeyguardShowing=true\n", ""
            return 0, "", ""

        def fake_android11_unlocked(cmd: list[str], _t: int) -> tuple[int, str, str]:
            sub = " ".join(cmd[3:])
            if sub == "shell dumpsys window policy":
                return 0, "  deviceHasKeyguard=true\n  screenState=SCREEN_STATE_ON\n", ""
            if sub == "shell dumpsys window":
                return 0, "  mShowingDream=false isKeyguardShowing=false\n", ""
            return 0, "", ""

        self.assertIs(is_keyguard_locked(SIM_SERIAL, runner_fn=fake_android11_locked), True)
        self.assertIs(is_keyguard_locked(SIM_SERIAL, runner_fn=fake_android11_unlocked), False)
        self.assertIsNone(
            is_keyguard_locked(SIM_SERIAL, runner_fn=lambda _c, _t: (1, "", "error"))
        )

        doze_cmds: list[list[str]] = []
        ok_doze = disable_device_doze(
            SIM_SERIAL,
            runner_fn=lambda cmd, _t: (doze_cmds.append(list(cmd)) or (0, "Deep idle mode disabled", "")),
        )
        self.assertTrue(ok_doze)
        self.assertEqual(doze_cmds[0], ["adb", "-s", SIM_SERIAL, "shell", "dumpsys", "deviceidle", "disable"])
        self.assertFalse(
            disable_device_doze(SIM_SERIAL, runner_fn=lambda _c, _t: (1, "", "SecurityException"))
        )

    def test_preflight_disables_doze_and_active_lockscreen_fails_fast_without_clicking(self) -> None:
        # 1. Preflight calls `dumpsys deviceidle disable` best-effort (non-fatal even if mock returns empty/error)
        pre_calls: list[list[str]] = []
        pre = collect_device_preflight(
            SIM_SERIAL,
            runner_fn=_make_fake_adb(calls_log=pre_calls, doze_resp=(1, "", "")),
        )
        self.assertTrue(pre["ready"])
        self.assertTrue(pre["safe_to_run"])
        self.assertFalse(pre["doze_disabled"])
        self.assertTrue(any("dumpsys deviceidle disable" in " ".join(c) for c in pre_calls))

        # 2. Active PIN/pattern lockscreen after `wm dismiss-keyguard` fails fast with DEVICE_LOCKSCREEN_ACTIVE
        locked_calls: list[list[str]] = []
        locked_adb = _make_fake_adb(
            calls_log=locked_calls,
            window_policy_out="  isStatusBarKeyguard=true\n  mShowingLockscreen=true\n",
        )
        wake_low = ensure_device_awake_low_brightness(SIM_SERIAL, runner_fn=locked_adb, configure_display=True)
        self.assertFalse(wake_low["ok"])
        self.assertEqual(wake_low["reason"], "DEVICE_LOCKSCREEN_ACTIVE")
        self.assertTrue(wake_low["keyguard_locked"])

        ok_p, reason_p = ensure_device_awake_and_portrait(SIM_SERIAL, runner_fn=locked_adb)
        self.assertFalse(ok_p)
        self.assertEqual(reason_p, "DEVICE_LOCKSCREEN_ACTIVE")

        gov = P780RamGovernor()
        disp_res = gov.ensure_display_ready(SIM_SERIAL, runner_fn=locked_adb)
        self.assertFalse(disp_res["ok"])
        self.assertEqual(disp_res["reason"], "DEVICE_LOCKSCREEN_ACTIVE")

        # 3. End-to-end runner_v12c MUST fail fast with DEVICE_LOCKSCREEN_ACTIVE and ZERO app launches or taps!
        runner_calls: list[list[str]] = []
        locked_runner_adb = _make_fake_adb(
            calls_log=runner_calls,
            window_policy_out="  mShowingLockscreen=true\n",
        )
        res = run_v12c_qa_job(
            job_id="job_wave2_lockscreen",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=[ApprovedIdentity(id="qa_acct_01", enabled=True)],
            expected_version_code=21,
            runner_fn=locked_runner_adb,
            sleep_fn=NO_SLEEP,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertFalse(res["ok"])
        self.assertEqual(res["aggregate_outcome"], "blocked")
        self.assertEqual(res["reason_code"], "DEVICE_LOCKSCREEN_ACTIVE")
        self.assertEqual(res["counts"]["completed_count"], 0)
        self.assertTrue(any("wm dismiss-keyguard" in " ".join(c) for c in runner_calls))
        self.assertTrue(any("dumpsys window policy" in " ".join(c) for c in runner_calls))
        self.assertFalse(any("monkey" in c or "input tap" in " ".join(c) or ("am" in c and "start" in c) for c in runner_calls))


class _ChunkTrackingStream:
    """Fake HTTP response stream recording every `.read(n)` chunk size argument."""

    def __init__(self, payload: bytes, *, status: int = 200, fail_after_chunks: Optional[int] = None) -> None:
        self.status = status
        self._buf = io.BytesIO(payload)
        self.read_sizes: list[Optional[int]] = []
        self._fail_after_chunks = fail_after_chunks
        self.closed = False

    def read(self, size: int = -1) -> bytes:
        self.read_sizes.append(size)
        if self._fail_after_chunks is not None and len(self.read_sizes) > self._fail_after_chunks:
            raise OSError("simulated mid-stream socket reset")
        return self._buf.read(size)

    def close(self) -> None:
        self.closed = True

    def __enter__(self) -> "_ChunkTrackingStream":
        return self

    def __exit__(self, _t: Any, _e: Any, _tb: Any) -> None:
        self.close()


class TestWave2ChunkedStreamingApkDownload(unittest.TestCase):
    def test_streaming_apk_download_uses_1mib_chunks_atomic_replace_and_cleans_part_files(self) -> None:
        # 2.25 MiB synthetic APK payload so 1 MiB chunking performs 3 data reads + 1 EOF read!
        apk_bytes = b"PK\x03\x04" + (b"\x5a" * (2 * STREAM_CHUNK_BYTES + 262_144))
        expected_sha = hashlib.sha256(apk_bytes).hexdigest()

        with tempfile.TemporaryDirectory() as td:
            cfg = _make_config(Path(td))
            cache = HostApkCache(Path(td) / "apk_cache")
            stream_ok = _ChunkTrackingStream(apk_bytes, status=200)

            meta_resp = {
                "ok": True,
                "status_code": 200,
                "data": {
                    "ok": True,
                    "apk_sha256": expected_sha,
                    "version_code": 21,
                    "download_path": "/api/worker/v2/apk/download?release_id=rel_stream_1",
                },
                "attempts": 1,
                "permanent_auth_error": False,
                "transient_exhausted": False,
                "error": None,
            }

            with mock.patch("agent.cloud_daemon.signed_worker_v2_call_with_retry", return_value=meta_resp), \
                 mock.patch("urllib.request.urlopen", return_value=stream_ok):
                acq = fetch_verified_apk_v2(
                    cfg,
                    cache,
                    package_name=SIM_PKG,
                    release_id="rel_stream_1",
                    expected_apk_sha256=expected_sha,
                )

            self.assertTrue(acq["ok"], acq)
            self.assertEqual(acq["sha256"], expected_sha)
            self.assertEqual(acq["byte_size"], len(apk_bytes))
            self.assertTrue(Path(acq["apk_path"]).exists())
            self.assertEqual(Path(acq["apk_path"]).read_bytes(), apk_bytes)
            # Confirm 1 MiB chunked reads ONLY (never unbounded read() / read(-1)!)
            self.assertGreaterEqual(len(stream_ok.read_sizes), 4)
            self.assertTrue(all(sz == 1024 * 1024 for sz in stream_ok.read_sizes))
            self.assertTrue(stream_ok.closed)
            # Zero leftover `.part` files!
            self.assertEqual(list(cache.cache_dir.glob("*.part")), [])

    def test_streaming_apk_download_deletes_part_on_hash_mismatch_oversize_and_io_error(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            cfg = _make_config(Path(td))
            cache = HostApkCache(Path(td) / "apk_cache")
            payload = b"PK\x03\x04CORRUPTED_APK_BYTES" * 100
            wrong_sha = "e" * 64

            meta_resp = {
                "ok": True,
                "status_code": 200,
                "data": {
                    "ok": True,
                    "apk_sha256": wrong_sha,
                    "version_code": 21,
                    "download_path": "/api/worker/v2/apk/download?release_id=rel_bad",
                },
                "attempts": 1,
                "permanent_auth_error": False,
                "transient_exhausted": False,
                "error": None,
            }

            # 1. SHA-256 mismatch -> fail-closed & `.part` deleted!
            stream_bad_sha = _ChunkTrackingStream(payload, status=200)
            with mock.patch("agent.cloud_daemon.signed_worker_v2_call_with_retry", return_value=meta_resp), \
                 mock.patch("urllib.request.urlopen", return_value=stream_bad_sha):
                res_mismatch = fetch_verified_apk_v2(
                    cfg,
                    cache,
                    package_name=SIM_PKG,
                    release_id="rel_bad",
                    expected_apk_sha256=wrong_sha,
                )
            self.assertFalse(res_mismatch["ok"])
            self.assertEqual(res_mismatch["reason_code"], "APK_HASH_MISMATCH")
            self.assertEqual(list(cache.cache_dir.glob("*.part")), [])
            self.assertEqual(list(cache.cache_dir.glob("*.apk")), [])

            # 2. Exceeds max_bytes -> fail-closed APK_SIZE_EXCEEDED & `.part` deleted!
            big_payload = b"X" * (2 * 1024 * 1024)
            big_sha = hashlib.sha256(big_payload).hexdigest()
            meta_big = dict(meta_resp, data=dict(meta_resp["data"], apk_sha256=big_sha))
            stream_big = _ChunkTrackingStream(big_payload, status=200)
            with mock.patch("agent.cloud_daemon.signed_worker_v2_call_with_retry", return_value=meta_big), \
                 mock.patch("urllib.request.urlopen", return_value=stream_big):
                res_big = fetch_verified_apk_v2(
                    cfg,
                    cache,
                    package_name=SIM_PKG,
                    release_id="rel_big",
                    expected_apk_sha256=big_sha,
                    max_bytes=512 * 1024,
                )
            self.assertFalse(res_big["ok"])
            self.assertEqual(res_big["reason_code"], "APK_SIZE_EXCEEDED")
            self.assertEqual(list(cache.cache_dir.glob("*.part")), [])

            # 3. Mid-stream network error -> fail-closed & `.part` deleted!
            stream_err = _ChunkTrackingStream(big_payload, status=200, fail_after_chunks=1)
            with mock.patch("agent.cloud_daemon.signed_worker_v2_call_with_retry", return_value=meta_big), \
                 mock.patch("urllib.request.urlopen", return_value=stream_err):
                res_err = fetch_verified_apk_v2(
                    cfg,
                    cache,
                    package_name=SIM_PKG,
                    release_id="rel_err",
                    expected_apk_sha256=big_sha,
                )
            self.assertFalse(res_err["ok"])
            self.assertEqual(res_err["reason_code"], "APK_FETCH_FAILED")
            self.assertEqual(list(cache.cache_dir.glob("*.part")), [])


class TestWave2StartupHotCacheReconciliation(unittest.TestCase):
    def test_reconcile_on_device_packages_filters_protected_and_enables_lru_eviction(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            mgr = DeviceHotCacheManager(
                state_dir=Path(td),
                max_hot_cache_apps=15,
                min_free_data_storage_mb=2048,
                allow_untracked_eviction=True,
            )

            # Seed one already-tracked package so reconciliation preserves its metadata untouched
            existing_sha = "a" * 64
            mgr._save_index(
                {
                    "com.customer.tracked": {
                        "package_name": "com.customer.tracked",
                        "version_code": 7,
                        "apk_sha256": existing_sha,
                        "installed_by_daemon": True,
                        "last_used_at": "2026-11-26T12:00:00Z",
                        "hit_count": 4,
                    }
                }
            )

            pm_list_out = "\n".join(
                [
                    "package:com.takolingo.app",
                    "package:com.takolingo.app.staging",
                    "package:app.takolio.mobile",
                    "package:com.android.vending",
                    "package:com.google.android.gms",
                    "package:androidx.test.runner",
                    "package:com.tinno.factory",
                    "package:com.customer.tracked",
                    "package:com.customer.orphan01",
                    "package:com.customer.orphan02",
                ]
            )
            device_pkgs = {
                "com.takolingo.app",
                "com.customer.tracked",
                "com.customer.orphan01",
                "com.customer.orphan02",
            }
            storage = {"free_mb": 1500}  # Below 2048 MB floor to test LRU eviction of recovered orphans!
            adb_calls: list[list[str]] = []

            def fake_adb(cmd: list[str], _t: int) -> tuple[int, str, str]:
                adb_calls.append(list(cmd))
                sub = " ".join(cmd[3:])
                if sub == "shell pm list packages -3":
                    return 0, pm_list_out, ""
                if "df -k /data" in sub:
                    avail_kb = storage["free_mb"] * 1024
                    return 0, f"Filesystem 1K-blocks Used Available Use% Mounted on\n/dev/dm-0 90000000 10000000 {avail_kb} 80% /data", ""
                if "cmd package uninstall" in sub:
                    target = cmd[-1]
                    device_pkgs.discard(target)
                    storage["free_mb"] += 800
                    return 0, "Success", ""
                if "pm path" in sub:
                    target = cmd[-1]
                    if target in device_pkgs:
                        return 0, f"package:/data/app/{target}/base.apk", ""
                    return 1, "", ""
                if "dumpsys package" in sub:
                    return 0, "versionCode=3\nversionName=1.0.3", ""
                if cmd[3:4] == ["install"]:
                    device_pkgs.add("com.customer.newapp")
                    return 0, "Success", ""
                return 0, "Success", ""

            rec = mgr.reconcile_on_device_packages(SIM_SERIAL, runner_fn=fake_adb)
            self.assertTrue(rec["ok"])
            self.assertEqual(sorted(rec["added_packages"]), ["com.customer.orphan01", "com.customer.orphan02"])
            self.assertIn("com.takolingo.app", rec["skipped_protected"])
            self.assertIn("com.google.android.gms", rec["skipped_protected"])
            self.assertIn("com.android.vending", rec["skipped_protected"])
            self.assertIn("androidx.test.runner", rec["skipped_protected"])
            self.assertEqual(rec["total_tracked"], 3)

            persisted = mgr._load_index()
            self.assertNotIn("com.takolingo.app", persisted)
            self.assertNotIn("com.google.android.gms", persisted)
            self.assertEqual(persisted["com.customer.tracked"]["apk_sha256"], existing_sha)
            self.assertEqual(persisted["com.customer.tracked"]["hit_count"], 4)
            self.assertTrue(persisted["com.customer.orphan01"]["recovered_on_startup"])
            self.assertTrue(persisted["com.customer.orphan02"]["recovered_on_startup"])

            # Now install a new app while free storage is 1500 MB (< 2048 MB):
            # LRU eviction MUST evict recovered orphan first (never com.takolingo.app or newer tracked app)!
            apk_path = Path(td) / "newapp.apk"
            apk_bytes = b"PK\x03\x04NEW_CUSTOMER_APK"
            apk_path.write_bytes(apk_bytes)
            apk_sha = hashlib.sha256(apk_bytes).hexdigest()

            prep = mgr.prepare_app_for_job(
                SIM_SERIAL,
                "com.customer.newapp",
                apk_path=apk_path,
                expected_apk_sha256=apk_sha,
                expected_version_code=3,
                authorized_packages=["com.customer.newapp"],
                runner_fn=fake_adb,
            )
            self.assertTrue(prep["ok"], prep)
            self.assertEqual(len(prep["evicted_packages"]), 1)
            self.assertIn(prep["evicted_packages"][0], ("com.customer.orphan01", "com.customer.orphan02"))
            self.assertIn("com.takolingo.app", device_pkgs)
            self.assertIn("com.customer.tracked", device_pkgs)

    def test_reconcile_default_protects_preexisting_personal_apps_from_eviction(self) -> None:
        """BP-09a regression guard: default fail-closed mode MUST NEVER evict pre-existing personal apps."""
        with tempfile.TemporaryDirectory() as td:
            mgr = DeviceHotCacheManager(state_dir=Path(td), max_hot_cache_apps=2, min_free_data_storage_mb=2048)
            personal_pkgs = [
                "com.tronlinkpro.wallet",
                "jp.co.rakuten_bank.rakutenbank",
                "jp.co.rakuten_sec.ispeed",
                "com.whatsapp",
                "org.telegram.messenger",
            ]
            mgr._save_index(
                {
                    pkg: {
                        "package_name": pkg,
                        "apk_sha256": None,
                        "installed_by_daemon": True,
                        "recovered_on_startup": True,
                        "last_used_at": "1970-01-01T00:00:00Z",
                    }
                    for pkg in personal_pkgs
                }
            )
            pm_list_out = "\n".join(f"package:{p}" for p in personal_pkgs)
            uninstalled: list[str] = []
            device_pkgs = set(personal_pkgs)

            def fake_adb(cmd: list[str], _t: int) -> tuple[int, str, str]:
                sub = " ".join(cmd[3:])
                if sub == "shell pm list packages -3":
                    return 0, pm_list_out, ""
                if "df -k /data" in sub:
                    return 0, "Filesystem 1K-blocks Used Available Use% Mounted on\n/dev/dm-0 90000000 10000000 1024000 90% /data", ""
                if "cmd package uninstall" in sub:
                    uninstalled.append(cmd[-1])
                    device_pkgs.discard(cmd[-1])
                    return 0, "Success", ""
                if "pm path" in sub:
                    return (0, f"package:/data/app/{cmd[-1]}/base.apk", "") if cmd[-1] in device_pkgs else (1, "", "")
                if "dumpsys package" in sub:
                    return 0, "versionCode=5\nversionName=1.0.5", ""
                if cmd[3:4] == ["install"]:
                    device_pkgs.add("com.customer.safeaut")
                    return 0, "Success", ""
                return 0, "Success", ""

            rec = mgr.reconcile_on_device_packages(SIM_SERIAL, runner_fn=fake_adb)
            self.assertTrue(rec["ok"])
            self.assertEqual(sorted(rec["healed_packages"]), sorted(personal_pkgs))
            summary = mgr.get_hot_cache_summary()
            self.assertEqual(summary["active_count"], 0)
            self.assertEqual(summary["preexisting_protected_count"], len(personal_pkgs))

            apk_path = Path(td) / "safeaut.apk"
            apk_bytes = b"PK\x03\x04SAFE_CUSTOMER_APK"
            apk_path.write_bytes(apk_bytes)
            prep = mgr.prepare_app_for_job(
                SIM_SERIAL,
                "com.customer.safeaut",
                apk_path=apk_path,
                expected_apk_sha256=hashlib.sha256(apk_bytes).hexdigest(),
                expected_version_code=5,
                authorized_packages=["com.customer.safeaut"],
                runner_fn=fake_adb,
            )
            self.assertTrue(prep["ok"], prep)
            self.assertEqual(prep["evicted_packages"], [])
            self.assertEqual(uninstalled, [])
            for pkg in personal_pkgs:
                self.assertIn(pkg, device_pkgs)

    def test_main_runs_startup_reconciliation_safely_when_offline(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            env = {
                "GOOTESTER_CLOUD_URL": "http://127.0.0.1:8787",
                "GOOTESTER_DEVICE_ID": "dev_startup_rec",
                "GOOTESTER_DEVICE_SECRET": "synthetic_startup_secret_0123456789",
                "GOOTESTER_ADB_SERIAL": SIM_SERIAL,
                "GOOTESTER_STATE_DIR": td,
            }
            with mock.patch.dict("os.environ", env, clear=True), \
                 mock.patch.object(
                     DeviceHotCacheManager,
                     "reconcile_on_device_packages",
                     side_effect=RuntimeError("simulated offline device"),
                 ) as m_reconcile, \
                 mock.patch("agent.cloud_daemon.run_v12c_daemon_cycle", return_value={"ok": True, "stage": "idle"}) as m_cycle, \
                 mock.patch("builtins.print"):
                rc = daemon_main(["--once"])
            self.assertEqual(rc, 0)
            m_reconcile.assert_called_once_with(SIM_SERIAL, runner_fn=None)
            m_cycle.assert_called_once()


class TestWave2AnonymousSmokeAndNarrowedPasswordGuard(unittest.TestCase):
    def test_allow_anonymous_smoke_with_empty_inventory_synthesizes_qa_smoke_01(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            cfg = _make_config(Path(td))
            completed_payloads: list[dict[str, Any]] = []
            uploaded_artifacts: list[dict[str, Any]] = []

            def fake_http(_m: str, url: str, _h: dict[str, str], body: bytes, _t: int) -> tuple[int, str]:
                payload = json.loads(body.decode("utf-8")) if body else {}
                if url.endswith("/heartbeat"):
                    return 200, '{"ok":true}'
                if url.endswith("/poll"):
                    return 200, json.dumps(
                        {
                            "ok": True,
                            "job": {
                                "job_id": "job_wave2_anon_smoke",
                                "campaign_id": "camp_smoke",
                                "release_id": "rel_smoke",
                                "app_package": SIM_PKG,
                                "operation_type": "sequential_identity_qa",
                                "login_recipe_mode": "intent_qa_fixture",
                                "attempt_no": 1,
                                "fencing_token": 1,
                                "lease_token": "lease_wave2_smoke_1",
                                "selection_mode": "explicit_list",
                                "requested_identities": [],
                                "allow_anonymous_smoke": True,
                                "allow_screenshots": True,
                                "expected_version_code": 21,
                            },
                        }
                    )
                if url.endswith("/renew"):
                    return 200, '{"ok":true}'
                if url.endswith("/checkpoint"):
                    return 200, '{"ok":true}'
                if url.endswith("/artifacts/upload"):
                    uploaded_artifacts.append(payload)
                    return 201, json.dumps({"ok": True, "r2_object_key": f"r2/{payload.get('artifact_id')}"})
                if url.endswith("/complete"):
                    completed_payloads.append(payload)
                    return 200, '{"ok":true}'
                return 404, "{}"

            adb_calls: list[list[str]] = []
            res = run_v12c_daemon_cycle(
                cfg,
                inventory=None,
                runner_fn=_make_fake_adb(calls_log=adb_calls),
                http_fn=fake_http,
                sleep_fn=NO_SLEEP,
                capture_bytes_fn=lambda _s: b"\x89PNG\r\n\x1a\nSMOKEPNG",
                lease_lock=LocalDeviceLeaseLock(),
            )

            self.assertTrue(res["ok"], res)
            self.assertEqual(res["stage"], "completed")
            self.assertNotEqual(res["reason_code"], "EMPTY_INVENTORY")
            self.assertNotEqual(res["reason_code"], "EMPTY_IDENTITY_INVENTORY")
            self.assertTrue(res["anonymous_smoke"])
            self.assertFalse(res["updates_human_tester_count"])
            self.assertEqual(res["counts"]["anonymous_smoke_count"], 1)
            self.assertEqual(res["counts"]["completed_count"], 0)
            self.assertEqual(res["counts"]["verified_count"], 0)

            self.assertEqual(len(completed_payloads), 1)
            comp = completed_payloads[0]
            self.assertFalse(comp["updates_human_tester_count"])
            self.assertTrue(comp["anonymous_smoke"])
            self.assertEqual(len(comp["identity_results"]), 1)
            self.assertEqual(comp["identity_results"][0]["opaque_id"], "qa_smoke_01")
            self.assertTrue(comp["identity_results"][0]["anonymous_smoke"])
            self.assertEqual(comp["identity_results"][0]["lifecycle_state"], "completed")
            # Confirm cold-start, foreground, vitals, and screenshot all executed!
            self.assertTrue(any("monkey" in c for c in adb_calls))
            self.assertTrue(any(a.get("kind") == "screenshot" for a in uploaded_artifacts))

    def test_narrowed_password_prompt_guard_allows_in_app_form_labels_and_blocks_challenges(self) -> None:
        # 1. Direct `detect_security_challenge` tests
        en_pw_nodes = [{"pkg": SIM_PKG, "text": "Enter your password", "desc": "", "res_id": f"{SIM_PKG}:id/pw"}]
        vi_pw_nodes = [{"pkg": SIM_PKG, "text": "Nhập mật khẩu", "desc": "", "res_id": f"{SIM_PKG}:id/pw"}]

        # Inside target_package during ui_credential_form -> allowed!
        self.assertIsNone(
            detect_security_challenge(SIM_PKG, en_pw_nodes, target_package=SIM_PKG, login_recipe_mode="ui_credential_form")
        )
        self.assertIsNone(
            detect_security_challenge(SIM_PKG, vi_pw_nodes, target_package=SIM_PKG, login_recipe_mode="ui_credential_form")
        )

        # Outside ui_credential_form -> still blocked!
        self.assertIsNotNone(
            detect_security_challenge(SIM_PKG, en_pw_nodes, target_package=SIM_PKG, login_recipe_mode="intent_qa_fixture")
        )

        # Out-of-app (GMS / Chrome / other package) -> ALWAYS strictly blocked even during ui_credential_form!
        self.assertIsNotNone(
            detect_security_challenge(
                "com.google.android.gms",
                [{"pkg": "com.google.android.gms", "text": "Enter your password"}],
                target_package=SIM_PKG,
                login_recipe_mode="ui_credential_form",
            )
        )
        self.assertIsNotNone(
            detect_security_challenge(
                "com.android.chrome",
                [{"pkg": "com.android.chrome", "text": "Enter your password"}],
                target_package=SIM_PKG,
                login_recipe_mode="ui_credential_form",
            )
        )
        self.assertIsNotNone(
            detect_security_challenge(
                SIM_PKG,
                [{"pkg": "com.google.android.gms", "text": "Enter your password"}],
                target_package=SIM_PKG,
                login_recipe_mode="ui_credential_form",
            )
        )

        # Real security challenges inside target_package during ui_credential_form -> ALWAYS strictly blocked!
        must_block_texts = [
            "Choose an account",
            "Complete the CAPTCHA below",
            "Verify it's you",
            "Enter your 6-digit verification code",
            "2-step prompt sent to your phone",
            "Sign in with a passkey",
            "Biometric authentication required",
        ]
        for label in must_block_texts:
            ch = detect_security_challenge(
                SIM_PKG,
                [{"pkg": SIM_PKG, "text": label, "desc": "", "res_id": ""}],
                target_package=SIM_PKG,
                login_recipe_mode="ui_credential_form",
            )
            self.assertIsNotNone(ch, f"Expected '{label}' to be strictly blocked!")

        # 2. End-to-end `run_v12c_qa_job` with `ui_credential_form`:
        #    In-app screen containing "Nhập mật khẩu" / "Enter your password" does NOT quarantine!
        login_form_xml = (
            f"<hierarchy>"
            f'<node package="{SIM_PKG}" resource-id="{SIM_PKG}:id/email" text="Email" clickable="true" bounds="[10,100][400,180]" />'
            f'<node package="{SIM_PKG}" resource-id="{SIM_PKG}:id/password" text="Nhập mật khẩu" clickable="true" bounds="[10,200][400,280]" />'
            f'<node package="{SIM_PKG}" resource-id="{SIM_PKG}:id/submit" text="Sign In" clickable="true" bounds="[10,300][400,380]" />'
            f"</hierarchy>"
        )
        post_login_xml_with_pw_hint = (
            f"<hierarchy>"
            f'<node package="{SIM_PKG}" text="Account Security - Enter your password to change email" clickable="false" bounds="[0,0][400,200]" />'
            f"</hierarchy>"
        )
        rot_ok = AccountRotationManager(
            [
                AccountLeaseCredential(
                    opaque_id="form_acct_01",
                    login_recipe_mode="ui_credential_form",
                    username="form01@example.test",
                    password="Wave2FormPassword!99",
                )
            ]
        )
        res_ok = run_v12c_qa_job(
            job_id="job_wave2_inapp_pw_ok",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=[ApprovedIdentity(id="form_acct_01", enabled=True)],
            expected_version_code=21,
            runner_fn=_make_fake_adb(
                ui_xml_fn=lambda st: post_login_xml_with_pw_hint if st["tapped_submit"] else login_form_xml
            ),
            sleep_fn=NO_SLEEP,
            account_rotation_manager=rot_ok,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertTrue(res_ok["ok"], res_ok)
        self.assertEqual(res_ok["counts"]["completed_count"], 1)
        self.assertEqual(res_ok["account_rotation"]["quarantined_accounts"], [])

        # 3. End-to-end `run_v12c_qa_job` with `ui_credential_form` hitting OTP/CAPTCHA -> STILL quarantines!
        otp_xml = (
            f"<hierarchy>"
            f'<node package="{SIM_PKG}" text="Enter your verification code" bounds="[0,0][400,200]" />'
            f"</hierarchy>"
        )
        rot_otp = AccountRotationManager(
            [
                AccountLeaseCredential(
                    opaque_id="form_acct_otp",
                    login_recipe_mode="ui_credential_form",
                    username="formotp@example.test",
                    password="Wave2OtpPassword!99",
                )
            ]
        )
        res_otp = run_v12c_qa_job(
            job_id="job_wave2_otp_block",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=[ApprovedIdentity(id="form_acct_otp", enabled=True)],
            expected_version_code=21,
            runner_fn=_make_fake_adb(ui_xml_fn=lambda st: otp_xml if st["tapped_submit"] else login_form_xml),
            sleep_fn=NO_SLEEP,
            account_rotation_manager=rot_otp,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertFalse(res_otp["ok"])
        self.assertEqual(res_otp["identity_results"][0]["reason_code"], "security_challenge_blocked")
        self.assertEqual(len(res_otp["account_rotation"]["quarantined_accounts"]), 1)
        self.assertEqual(
            res_otp["account_rotation"]["quarantined_accounts"][0]["quarantine_reason"],
            "security_challenge_blocked",
        )


class TestWave2RotatingFileLogger(unittest.TestCase):
    def tearDown(self) -> None:
        close_daemon_logger_handlers()

    def test_cli_log_file_uses_rotating_file_handler_and_rotates_backups(self) -> None:
        self.assertEqual(LOG_FILE_MAX_BYTES, 10 * 1024 * 1024)
        self.assertEqual(LOG_FILE_BACKUP_COUNT, 5)

        with tempfile.TemporaryDirectory() as td:
            log_path = Path(td) / "logs" / "gootester_daemon.log"
            observed_handler: dict[str, Any] = {}

            def inspect_cycle(_cfg: DaemonConfig, **_kwargs: Any) -> dict[str, Any]:
                logger = logging.getLogger(DAEMON_LOGGER_NAME)
                rfh = [h for h in logger.handlers if isinstance(h, logging.handlers.RotatingFileHandler)]
                observed_handler["count"] = len(rfh)
                if rfh:
                    observed_handler["maxBytes"] = rfh[0].maxBytes
                    observed_handler["backupCount"] = rfh[0].backupCount
                    observed_handler["baseFilename"] = rfh[0].baseFilename
                return {"ok": True, "stage": "idle"}

            env = {
                "GOOTESTER_CLOUD_URL": "http://127.0.0.1:8787",
                "GOOTESTER_DEVICE_ID": "dev_log_test",
                "GOOTESTER_DEVICE_SECRET": "synthetic_log_secret_0123456789",
                "GOOTESTER_ADB_SERIAL": SIM_SERIAL,
                "GOOTESTER_STATE_DIR": td,
            }
            with mock.patch.dict("os.environ", env, clear=True), \
                 mock.patch.object(DeviceHotCacheManager, "reconcile_on_device_packages", return_value={"ok": True, "added_packages": [], "skipped_protected": [], "total_tracked": 0}), \
                 mock.patch("agent.cloud_daemon.run_v12c_daemon_cycle", side_effect=inspect_cycle), \
                 mock.patch("builtins.print"):
                rc = daemon_main(["--once", "--log-file", str(log_path)])

            self.assertEqual(rc, 0)
            self.assertEqual(observed_handler.get("count"), 1)
            self.assertEqual(observed_handler.get("maxBytes"), 10 * 1024 * 1024)
            self.assertEqual(observed_handler.get("backupCount"), 5)
            self.assertTrue(log_path.exists())
            log_text = log_path.read_text(encoding="utf-8")
            self.assertIn("--once finished", log_text)
            self.assertNotIn(SIM_SERIAL, log_text)

            # Verify rotation rollover with small max_bytes produces `.1` and `.2` backup files
            rot_path = Path(td) / "rotate_test.log"
            logger = configure_daemon_logger(rot_path, max_bytes=200, backup_count=2)
            for i in range(15):
                logger.info("wave2 rotation probe line %02d %s", i, "x" * 40)
            close_daemon_logger_handlers(logger)
            self.assertTrue(rot_path.exists())
            self.assertTrue(Path(f"{rot_path}.1").exists())
            self.assertTrue(Path(f"{rot_path}.2").exists())
            self.assertFalse(Path(f"{rot_path}.3").exists())


class TestV18SmartKeyguardPrePollGate(unittest.TestCase):
    def test_locked_physical_device_sends_ready_locked_heartbeat_and_skips_poll(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            cfg = _make_config(Path(td))
            calls: list[tuple[str, dict[str, Any]]] = []

            def fake_http(method: str, url: str, _headers: dict[str, str], body: bytes, _timeout: int) -> tuple[int, str]:
                parsed_body = json.loads(body.decode("utf-8")) if body else {}
                calls.append((url, parsed_body))
                return 200, json.dumps({"ok": True})

            def locked_adb(args: list[str], timeout: int = 15) -> tuple[int, str, str]:
                cmd = " ".join(str(a) for a in args)
                if "get-state" in cmd:
                    return 0, "device\n", ""
                if "dumpsys window" in cmd:
                    return 0, "mDreamingLockscreen=true isKeyguardShowing=true\n", ""
                if "dumpsys battery" in cmd:
                    return 0, "level: 78\ntemperature: 310\n", ""
                if "df -k" in cmd:
                    return 0, "Filesystem 1K-blocks Used Available Use% Mounted on\n/data 100000000 10000000 90000000 10% /data\n", ""
                if "ro.product.model" in cmd:
                    return 0, "P780\n", ""
                if "ro.build.version.release" in cmd:
                    return 0, "11\n", ""
                if "ro.build.version.sdk" in cmd:
                    return 0, "30\n", ""
                return 0, "", ""

            res = run_v12c_daemon_cycle(cfg, runner_fn=locked_adb, http_fn=fake_http, sleep_fn=lambda _s: None)
            self.assertTrue(res["ok"])
            self.assertEqual(res["stage"], "idle_keyguard_locked")
            self.assertTrue(res["keyguard_locked"])
            self.assertEqual(res["connection_state"], "ready_locked")
            # MUST call /heartbeat with adb_state=ready_locked, and MUST NOT call /poll!
            self.assertEqual(len(calls), 1)
            self.assertTrue(calls[0][0].endswith("/api/worker/v2/heartbeat"))
            caps = calls[0][1]["capabilities"]
            self.assertEqual(caps["adb_state"], "ready_locked")
            self.assertTrue(caps["keyguard_locked"])
            self.assertEqual(caps["device_class"], "physical_handset")


if __name__ == "__main__":
    unittest.main()
