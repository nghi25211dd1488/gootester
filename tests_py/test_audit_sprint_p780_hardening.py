"""
tests_py/test_audit_sprint_p780_hardening.py — Sprint 1-4 P780 Agent & CLI Hardening Tests
------------------------------------------------------------------------------------------
Covers:
- P0-13: `SingleInstanceSerialLock` (`fcntl.flock`) OS-level contention + `main()` exit code 2
- P0-4:  `_build_early_terminal_result` includes `observed_*` keys + `cloud_daemon` zero `KeyError`
- P1-2:  `flush_pending_completions` & `/complete` dead-lettering HTTP 413/422/426/401 & retry/age caps
- P1-3:  `deeplink_url` alias support in `_build_account_rotation_manager_from_job`
- P1-6:  `extend_sec: 300` on initial `/renew` + background `_LeaseKeepalive` stopping cleanly in `finally`
- P1-9:  `fetch_verified_apk_v2` failure / missing cache aborts fail-closed without running stale APK
- P1-10: `yield_for_express` early yield before work + never discarding completed runs
- P0-1:  Explicit R2 upload error logging + `upload_error` recorded on artifact metadata
- P2-5/P2-6: `use_compound_vitals=True`, auto QA intent switcher for `intent_qa_fixture`, and
         centralized `safe_adb_exec` allowlist validation for compound ADB commands
- P0-2:  Per-`run_id` namespaced `artifact_id`s strictly matching `^[A-Za-z0-9._-]{3,96}$`
- P0-7:  `ui_credential_form` & `deeplink_token_auth` post-login verification without `qa_identity:` marker
         while preserving strict `qa_identity:` verification for `intent_qa_fixture`
- P2-4:  `scripts/gootester-play-sync.mjs` accepting `--sa-key` flag cleanly
Strictly offline & deterministic (zero live ADB or network calls).
"""

from __future__ import annotations

import hashlib
import io
import json
import os
import re
import subprocess
import tempfile
import threading
import time
import unittest
from contextlib import redirect_stderr
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from unittest import mock

from agent.account_contract import ApprovedIdentity, build_default_counts
from agent.account_rotation import AccountLeaseCredential, AccountRotationManager
from agent.adb_core import (
    ForbiddenAdbCommandError,
    collect_app_vitals_compound,
    safe_adb_exec,
    validate_adb_command_safety,
)
from agent.apk_lifecycle import HostApkCache
from agent.cloud_daemon import (
    DaemonConfig,
    PendingCompletionStore,
    SingleInstanceLockError,
    SingleInstanceSerialLock,
    _build_account_rotation_manager_from_job,
    flush_pending_completions,
    main as daemon_main,
    run_single_cycle,
    run_v12c_daemon_cycle,
)
from agent.ram_governor import run_inter_identity_cleanup
from agent.runner_v12c import (
    LocalDeviceLeaseLock,
    _build_early_terminal_result,
    _build_namespaced_artifact_id,
    run_v12c_qa_job,
)

REPO_ROOT = Path(__file__).resolve().parent.parent
SIM_SERIAL = "sim_p780_audit_01"
SIM_PKG = "com.customer.hardenedapp"
NO_SLEEP = lambda _s: None


def _make_config(state_dir: Path, *, serial: str = SIM_SERIAL) -> DaemonConfig:
    return DaemonConfig(
        cloud_url="http://127.0.0.1:8787",
        device_id="dev_p780_audit_01",
        device_secret="synthetic_audit_device_secret_0123456789",
        adb_serial=serial,
        state_dir=state_dir,
        authorized_packages=frozenset({SIM_PKG}),
    )


def _make_fake_adb(
    *,
    pkg: str = SIM_PKG,
    serial: str = SIM_SERIAL,
    ui_xml_fn=None,
    fg_fn=None,
    calls_log: list[list[str]] | None = None,
    compound_vitals: bool = False,
):
    state = {"pid": 7100, "tapped_submit": False}

    def _runner(cmd: list[str], _timeout: int = 10) -> tuple[int, str, str]:
        if calls_log is not None:
            calls_log.append(list(cmd))
        if cmd[:3] == ["adb", "devices", "-l"]:
            return 0, f"List of devices attached\n{serial} device model:P780\n", ""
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
            return 0, f"package:/data/app/{pkg}/base.apk", ""
        if "dumpsys package" in sub:
            return 0, "versionCode=14\nversionName=1.4.0", ""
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
            return 0, f'<hierarchy><node package="{pkg}" text="Home" bounds="[0,0][200,100]" /></hierarchy>', ""
        if compound_vitals and "===GT_V12D_MEMINFO===" in sub:
            return (
                0,
                "===GT_V12D_MEMINFO===\nTOTAL PSS: 73728\n===GT_V12D_GFXINFO===\nTotal frames rendered: 80\nJanky frames: 1 (1.25%)\n===GT_V12D_LOGCAT===\n===GT_V12D_LOGCAT_RC:0===\n",
                "",
            )
        if "dumpsys meminfo" in sub:
            return 0, "TOTAL PSS: 73728", ""
        if "dumpsys gfxinfo" in sub:
            return 0, "Total frames rendered: 80\nJanky frames: 1 (1.25%)", ""
        if "logcat -d -b crash" in sub:
            return 0, "", ""
        if "logcat -d -t" in sub:
            return 0, f"I ActivityManager: Displayed {pkg}/.MainActivity", ""
        return 0, "Status: ok", ""

    return _runner


class TestP013SingleInstanceSerialLock(unittest.TestCase):
    def test_single_instance_lock_contention_and_main_exit_code_2(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            state_dir = Path(td)
            lock1 = SingleInstanceSerialLock(state_dir, "USB:SER/01", device_id="dev_lock_1")
            lock2 = SingleInstanceSerialLock(state_dir, "USB:SER/01", device_id="dev_lock_2")
            with lock1:
                self.assertTrue(lock1.lock_path.exists())
                self.assertEqual(lock1.lock_path.name, "daemon_USB_SER_01.lock")
                meta = json.loads(lock1.lock_path.read_text(encoding="utf-8"))
                self.assertEqual(meta["pid"], os.getpid())
                self.assertEqual(meta["device_id"], "dev_lock_1")
                self.assertTrue(meta["acquired_at"].endswith("Z"))

                # Contending instance MUST fail cleanly with SingleInstanceLockError
                with self.assertRaises(SingleInstanceLockError):
                    lock2.acquire()

                # Calling daemon_main while lock is held MUST exit with code 2 and explicit error
                env = {
                    "GOOTESTER_CLOUD_URL": "http://127.0.0.1:8787",
                    "GOOTESTER_DEVICE_ID": "dev_lock_2",
                    "GOOTESTER_DEVICE_SECRET": "synthetic_lock_secret_0123456789",
                    "GOOTESTER_ADB_SERIAL": "USB:SER/01",
                    "GOOTESTER_STATE_DIR": str(state_dir),
                }
                stderr_buf = io.StringIO()
                with mock.patch.dict("os.environ", env, clear=True), redirect_stderr(stderr_buf):
                    rc = daemon_main(["--v12c", "--once"])
                self.assertEqual(rc, 2)
                self.assertIn("LOCK ERROR:", stderr_buf.getvalue())

            # After release, second lock acquires cleanly
            with lock2:
                meta2 = json.loads(lock2.lock_path.read_text(encoding="utf-8"))
                self.assertEqual(meta2["device_id"], "dev_lock_2")


class TestP04EarlyTerminalObservedKeys(unittest.TestCase):
    def test_early_terminal_result_has_observed_keys_and_daemon_no_keyerror(self) -> None:
        now = datetime(2026, 11, 26, 12, 0, 0, tzinfo=timezone.utc)
        early = _build_early_terminal_result(
            job_id="job_early_01",
            attempt_no=1,
            fencing_token=1,
            package_name=SIM_PKG,
            aggregate_outcome="blocked",
            reason_code="EMPTY_INVENTORY",
            error_message="No approved identities",
            counts=build_default_counts(),
            started_dt=now,
            now_fn=lambda: now,
            serial=SIM_SERIAL,
            extra_secrets=[],
        )
        self.assertIn("observed_package", early)
        self.assertIn("observed_version_code", early)
        self.assertIn("observed_version_name", early)
        self.assertIsNone(early["observed_package"])
        self.assertIsNone(early["observed_version_code"])
        self.assertIsNone(early["observed_version_name"])

        # End-to-end daemon cycle when job has empty inventory (triggers _build_early_terminal_result)
        with tempfile.TemporaryDirectory() as td:
            cfg = _make_config(Path(td))
            completed_payloads: list[dict[str, Any]] = []

            def fake_http(_m: str, url: str, _h: dict[str, str], body: bytes, _t: int) -> tuple[int, str]:
                payload = json.loads(body.decode("utf-8")) if body else {}
                if url.endswith("/heartbeat"):
                    return 200, '{"ok":true}'
                if url.endswith("/poll"):
                    return 200, json.dumps({
                        "ok": True,
                        "job": {
                            "job_id": "job_empty_inv_p04",
                            "campaign_id": "camp_1",
                            "release_id": "rel_1",
                            "app_package": SIM_PKG,
                            "operation_type": "sequential_identity_qa",
                            "attempt_no": 1,
                            "fencing_token": 1,
                            "lease_token": "lease_p04_tok_001",
                            "selection_mode": "all_approved",
                            "requested_identities": [],
                        },
                    })
                if url.endswith("/renew"):
                    return 200, '{"ok":true,"job_status":"running"}'
                if url.endswith("/complete"):
                    completed_payloads.append(payload)
                    return 200, '{"ok":true}'
                return 404, "{}"

            res = run_v12c_daemon_cycle(
                cfg,
                inventory=[],
                runner_fn=_make_fake_adb(),
                http_fn=fake_http,
                sleep_fn=NO_SLEEP,
                lease_lock=LocalDeviceLeaseLock(),
            )
            self.assertTrue(res["ok"])
            self.assertEqual(res["stage"], "completed")
            self.assertEqual(res["reason_code"], "EMPTY_INVENTORY")
            self.assertEqual(len(completed_payloads), 1)
            self.assertIsNone(completed_payloads[0]["observed_package"])
            self.assertIsNone(completed_payloads[0]["observed_version_code"])
            self.assertIsNone(completed_payloads[0]["observed_version_name"])


class TestP12FlushPendingDeadLetterAndRetryCaps(unittest.TestCase):
    def test_terminal_4xx_413_422_426_401_dead_lettered_without_wedging(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            cfg = _make_config(Path(td))
            store = PendingCompletionStore(cfg.state_dir, cfg.device_secret)
            lease_secret = "lease_secret_token_must_not_leak_999"

            for idx, status in enumerate((413, 422, 426, 401), start=1):
                store.save(
                    {
                        "job_id": f"job_term_{status}",
                        "attempt_no": idx,
                        "manifest_sha256": "a" * 64,
                        "outcome": "passed",
                    },
                    lease_secret,
                    now_sec=1_700_000_000,
                )

            def fake_http(_m: str, _u: str, _h: dict[str, str], body: bytes, _t: int) -> tuple[int, str]:
                payload = json.loads(body.decode("utf-8"))
                code = int(str(payload["job_id"]).split("_")[-1])
                return code, json.dumps({"ok": False, "code": f"ERR_{code}"})

            summary = flush_pending_completions(
                cfg,
                store,
                http_fn=fake_http,
                clock_sec_fn=lambda: 1_700_000_010,
            )
            self.assertEqual(summary["flushed"], 0)
            self.assertEqual(summary["retained"], 0)
            self.assertEqual(summary["rejected"], 4)
            self.assertEqual(summary["dead_lettered"], 4)
            self.assertEqual(store.load_all(), [])

            dl_text = store.dead_letter_path.read_text(encoding="utf-8")
            self.assertNotIn(lease_secret, dl_text)
            self.assertNotIn(cfg.device_secret, dl_text)
            lines = [json.loads(ln) for ln in dl_text.splitlines() if ln.strip()]
            self.assertEqual(len(lines), 4)
            self.assertEqual({ln["http_status"] for ln in lines}, {401, 413, 422, 426})

    def test_transient_429_and_503_capped_by_max_retries_and_max_age(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            cfg = _make_config(Path(td))
            store = PendingCompletionStore(cfg.state_dir, cfg.device_secret)

            # 1. Retry cap: HTTP 429 retained until retry 3, dead-lettered on retry 3 (with max_retries=3)
            store.save(
                {"job_id": "job_cap_retry", "attempt_no": 1, "manifest_sha256": "b" * 64},
                "lease_tok_retry_1",
                now_sec=1_700_000_000,
            )
            for expected_retained, expected_dl in ((1, 0), (1, 0), (0, 1)):
                s = flush_pending_completions(
                    cfg,
                    store,
                    http_fn=lambda *_a: (429, '{"ok":false,"error":"rate_limited"}'),
                    clock_sec_fn=lambda: 1_700_000_100,
                    max_retries=3,
                )
                self.assertEqual(s["retained"], expected_retained)
                self.assertEqual(s["dead_lettered"], expected_dl)
            self.assertEqual(store.load_all(), [])

            # 2. Age cap: >24h old entry immediately archived without HTTP call
            store.save(
                {"job_id": "job_cap_age", "attempt_no": 1, "manifest_sha256": "c" * 64},
                "lease_tok_age_1",
                now_sec=1_700_000_000,
            )
            called = {"n": 0}
            s_age = flush_pending_completions(
                cfg,
                store,
                http_fn=lambda *_a: (called.__setitem__("n", called["n"] + 1) or (503, "{}")),
                clock_sec_fn=lambda: 1_700_000_000 + 24 * 3600 + 5,
            )
            self.assertEqual(called["n"], 0)
            self.assertEqual(s_age["retained"], 0)
            self.assertEqual(s_age["dead_lettered"], 1)
            self.assertEqual(store.load_all(), [])


class TestP13DeeplinkUrlAlias(unittest.TestCase):
    def test_deeplink_url_alias_in_credentials_and_top_level(self) -> None:
        secret_tok = "OneTimeDeepLinkTokSecret_777"
        job = {
            "login_recipe_mode": "deeplink_token_auth",
            "leased_account_recipes": {
                "primary": [
                    {
                        "opaque_id": "dl_acct_01",
                        "credentials": {
                            "deeplink_url": f"myapp://qa-login?token={secret_tok}",
                        },
                    }
                ],
                "standby": [
                    {
                        "opaque_id": "dl_acct_02",
                        "deeplink_url": "myapp://qa-login?token=StandbyDeepLinkTok_888",
                    }
                ],
            },
        }
        mgr = _build_account_rotation_manager_from_job(job)
        self.assertIsNotNone(mgr)
        assert mgr is not None
        acct1 = mgr.get_account("dl_acct_01")
        acct2 = mgr.get_account("dl_acct_02")
        self.assertIsNotNone(acct1)
        self.assertIsNotNone(acct2)
        assert acct1 is not None and acct2 is not None
        self.assertEqual(acct1.deeplink_uri, f"myapp://qa-login?token={secret_tok}")
        self.assertEqual(acct2.deeplink_uri, "myapp://qa-login?token=StandbyDeepLinkTok_888")
        self.assertIn(secret_tok, mgr.all_secrets_to_redact())


class TestP19ApkFetchFailClosed(unittest.TestCase):
    def test_apk_fetch_failure_aborts_without_falling_through_to_preinstalled_apk(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            cfg = _make_config(Path(td))
            apk_cache = HostApkCache(Path(td) / "apk_cache")
            completed_payloads: list[dict[str, Any]] = []
            adb_calls: list[list[str]] = []

            def fake_http(_m: str, url: str, _h: dict[str, str], body: bytes, _t: int) -> tuple[int, str]:
                payload = json.loads(body.decode("utf-8")) if body else {}
                if url.endswith("/heartbeat"):
                    return 200, '{"ok":true}'
                if url.endswith("/poll"):
                    return 200, json.dumps({
                        "ok": True,
                        "job": {
                            "job_id": "job_apk_fail_p19",
                            "campaign_id": "camp_1",
                            "release_id": "rel_1",
                            "app_package": SIM_PKG,
                            "operation_type": "sequential_identity_qa",
                            "attempt_no": 1,
                            "fencing_token": 1,
                            "lease_token": "lease_apk_fail_1",
                            "apk_r2_key": "apks/rel_1/base.apk",
                            "apk_sha256": "f" * 64,
                            "selection_mode": "explicit_list",
                            "requested_identities": ["qa_acct_01"],
                            "expected_version_code": 14,
                        },
                    })
                if url.endswith("/renew"):
                    return 200, '{"ok":true,"job_status":"running"}'
                if url.endswith("/apk/fetch-meta"):
                    return 404, json.dumps({"ok": False, "error": "APK_OBJECT_MISSING"})
                if url.endswith("/complete"):
                    completed_payloads.append(payload)
                    return 200, '{"ok":true}'
                return 404, "{}"

            with mock.patch("agent.cloud_daemon.run_v12c_qa_job") as m_runner:
                res = run_v12c_daemon_cycle(
                    cfg,
                    runner_fn=_make_fake_adb(calls_log=adb_calls),
                    http_fn=fake_http,
                    sleep_fn=NO_SLEEP,
                    apk_cache=apk_cache,
                    lease_lock=LocalDeviceLeaseLock(),
                )
                m_runner.assert_not_called()

            self.assertTrue(res["ok"])
            self.assertEqual(res["stage"], "completed")
            self.assertEqual(res["outcome"], "failed")
            self.assertEqual(res["aggregate_outcome"], "failed")
            self.assertEqual(res["reason_code"], "APK_META_FETCH_FAILED")
            self.assertEqual(len(completed_payloads), 1)
            self.assertEqual(completed_payloads[0]["outcome"], "failed")
            self.assertEqual(completed_payloads[0]["counts"]["completed_count"], 0)
            # Zero monkey/am start calls on preinstalled APK!
            self.assertFalse(any("monkey" in c or ("am" in c and "start" in c) for c in adb_calls))

    def test_apk_r2_key_with_none_cache_aborts_fail_closed(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            cfg = _make_config(Path(td))
            completed_payloads: list[dict[str, Any]] = []

            def fake_http(_m: str, url: str, _h: dict[str, str], body: bytes, _t: int) -> tuple[int, str]:
                payload = json.loads(body.decode("utf-8")) if body else {}
                if url.endswith("/heartbeat"):
                    return 200, '{"ok":true}'
                if url.endswith("/poll"):
                    return 200, json.dumps({
                        "ok": True,
                        "job": {
                            "job_id": "job_apk_nocache_p19",
                            "campaign_id": "camp_1",
                            "release_id": "rel_1",
                            "app_package": SIM_PKG,
                            "operation_type": "sequential_identity_qa",
                            "attempt_no": 1,
                            "fencing_token": 1,
                            "lease_token": "lease_apk_nocache_1",
                            "apk_r2_key": "apks/rel_1/base.apk",
                            "selection_mode": "explicit_list",
                            "requested_identities": ["qa_acct_01"],
                        },
                    })
                if url.endswith("/renew"):
                    return 200, '{"ok":true}'
                if url.endswith("/complete"):
                    completed_payloads.append(payload)
                    return 200, '{"ok":true}'
                return 404, "{}"

            with mock.patch("agent.cloud_daemon.run_v12c_qa_job") as m_runner:
                res = run_v12c_daemon_cycle(
                    cfg,
                    runner_fn=_make_fake_adb(),
                    http_fn=fake_http,
                    sleep_fn=NO_SLEEP,
                    apk_cache=None,
                    lease_lock=LocalDeviceLeaseLock(),
                )
                m_runner.assert_not_called()

            self.assertEqual(res["outcome"], "failed")
            self.assertEqual(res["reason_code"], "APK_FETCH_FAILED")
            self.assertEqual(len(completed_payloads), 1)


class TestP110YieldForExpressAndP16Keepalive(unittest.TestCase):
    def test_yield_for_express_on_initial_renew_yields_before_apk_and_execution(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            cfg = _make_config(Path(td))
            yield_calls: list[dict[str, Any]] = []
            renew_calls: list[dict[str, Any]] = []

            def fake_http(_m: str, url: str, _h: dict[str, str], body: bytes, _t: int) -> tuple[int, str]:
                payload = json.loads(body.decode("utf-8")) if body else {}
                if url.endswith("/heartbeat"):
                    return 200, '{"ok":true}'
                if url.endswith("/poll"):
                    return 200, json.dumps({
                        "ok": True,
                        "job": {
                            "job_id": "job_early_yield_1",
                            "campaign_id": "camp_1",
                            "release_id": "rel_1",
                            "app_package": SIM_PKG,
                            "operation_type": "sequential_identity_qa",
                            "attempt_no": 1,
                            "fencing_token": 2,
                            "lease_token": "lease_early_yield_1",
                            "apk_r2_key": "apks/rel_1/base.apk",
                            "selection_mode": "explicit_list",
                            "requested_identities": ["qa_acct_01"],
                        },
                    })
                if url.endswith("/renew"):
                    renew_calls.append(payload)
                    return 200, json.dumps({"ok": True, "yield_for_express": True})
                if url.endswith("/yield"):
                    yield_calls.append(payload)
                    return 200, json.dumps({"ok": True, "yielded": True})
                return 404, "{}"

            with mock.patch("agent.cloud_daemon.fetch_verified_apk_v2") as m_apk, \
                 mock.patch("agent.cloud_daemon.run_v12c_qa_job") as m_run:
                res = run_v12c_daemon_cycle(
                    cfg,
                    runner_fn=_make_fake_adb(),
                    http_fn=fake_http,
                    sleep_fn=NO_SLEEP,
                    apk_cache=HostApkCache(Path(td) / "apk_cache"),
                    lease_lock=LocalDeviceLeaseLock(),
                )
                m_apk.assert_not_called()
                m_run.assert_not_called()

            self.assertTrue(res["ok"])
            self.assertEqual(res["stage"], "yielded_for_express")
            self.assertTrue(res["yielded_before_execution"])
            self.assertEqual(len(yield_calls), 1)
            self.assertEqual(renew_calls[0]["extend_sec"], 300)

    def test_yield_on_final_identity_never_discards_completed_run(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            cfg = _make_config(Path(td))
            yield_calls: list[dict[str, Any]] = []
            complete_calls: list[dict[str, Any]] = []

            def fake_http(_m: str, url: str, _h: dict[str, str], body: bytes, _t: int) -> tuple[int, str]:
                payload = json.loads(body.decode("utf-8")) if body else {}
                if url.endswith("/heartbeat"):
                    return 200, '{"ok":true}'
                if url.endswith("/poll"):
                    return 200, json.dumps({
                        "ok": True,
                        "job": {
                            "job_id": "job_final_complete_no_discard",
                            "campaign_id": "camp_1",
                            "release_id": "rel_1",
                            "app_package": SIM_PKG,
                            "operation_type": "sequential_identity_qa",
                            "attempt_no": 1,
                            "fencing_token": 1,
                            "lease_token": "lease_no_discard_1",
                            "selection_mode": "single_identity",
                            "requested_identities": ["qa_acct_01"],
                            "expected_version_code": 14,
                        },
                    })
                if url.endswith("/renew"):
                    return 200, '{"ok":true,"yield_for_express":false}'
                if url.endswith("/checkpoint"):
                    # Express job arrived right as the ONLY identity finished!
                    return 200, '{"ok":true,"yield_for_express":true}'
                if url.endswith("/yield"):
                    yield_calls.append(payload)
                    return 200, '{"ok":true}'
                if url.endswith("/complete"):
                    complete_calls.append(payload)
                    return 200, '{"ok":true}'
                return 404, "{}"

            adb = _make_fake_adb(
                ui_xml_fn=lambda _st: f'<hierarchy><node package="{SIM_PKG}" content-desc="qa_identity:qa_acct_01" bounds="[0,0][200,100]" /></hierarchy>'
            )
            res = run_v12c_daemon_cycle(
                cfg,
                runner_fn=adb,
                http_fn=fake_http,
                sleep_fn=NO_SLEEP,
                identity_switch_fn=lambda _s, _p, _i: (True, "ok"),
                lease_lock=LocalDeviceLeaseLock(),
            )
            self.assertTrue(res["ok"])
            self.assertEqual(res["stage"], "completed")
            self.assertEqual(len(complete_calls), 1)
            self.assertEqual(len(yield_calls), 0)

    def test_background_lease_keepalive_renews_with_300s_and_stops_cleanly(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            cfg = _make_config(Path(td))
            renew_calls: list[dict[str, Any]] = []
            renew_lock = threading.Lock()
            completed = threading.Event()

            def fake_http(_m: str, url: str, _h: dict[str, str], body: bytes, _t: int) -> tuple[int, str]:
                payload = json.loads(body.decode("utf-8")) if body else {}
                if url.endswith("/heartbeat"):
                    return 200, '{"ok":true}'
                if url.endswith("/poll"):
                    return 200, json.dumps({
                        "ok": True,
                        "job": {
                            "job_id": "job_bg_keepalive_1",
                            "campaign_id": "camp_1",
                            "release_id": "rel_1",
                            "app_package": SIM_PKG,
                            "operation_type": "sequential_identity_qa",
                            "attempt_no": 1,
                            "fencing_token": 1,
                            "lease_token": "lease_bg_keepalive_1",
                            "selection_mode": "single_identity",
                            "requested_identities": ["qa_acct_01"],
                            "expected_version_code": 14,
                        },
                    })
                if url.endswith("/renew"):
                    with renew_lock:
                        renew_calls.append(payload)
                    return 200, '{"ok":true}'
                if url.endswith("/checkpoint"):
                    return 200, '{"ok":true}'
                if url.endswith("/complete"):
                    completed.set()
                    return 200, '{"ok":true}'
                return 404, "{}"

            def slow_switch(_s: str, _p: str, _i: ApprovedIdentity) -> tuple[bool, str]:
                time.sleep(0.12)
                return True, "ok"

            adb = _make_fake_adb(
                ui_xml_fn=lambda _st: f'<hierarchy><node package="{SIM_PKG}" content-desc="qa_identity:qa_acct_01" bounds="[0,0][200,100]" /></hierarchy>'
            )
            res = run_v12c_daemon_cycle(
                cfg,
                runner_fn=adb,
                http_fn=fake_http,
                sleep_fn=NO_SLEEP,
                identity_switch_fn=slow_switch,
                lease_lock=LocalDeviceLeaseLock(),
                lease_keepalive_interval_sec=0.04,
            )
            self.assertTrue(res["ok"])
            self.assertTrue(completed.is_set())
            with renew_lock:
                count_after_done = len(renew_calls)
                self.assertGreaterEqual(count_after_done, 2)
                self.assertTrue(all(c.get("extend_sec") == 300 for c in renew_calls))
            # Confirm background keepalive thread actually stopped (no further renews)
            time.sleep(0.1)
            with renew_lock:
                self.assertEqual(len(renew_calls), count_after_done)

    def test_run_single_cycle_initial_renew_passes_extend_sec_300(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            cfg = _make_config(Path(td))
            renew_calls: list[dict[str, Any]] = []

            def fake_http(_m: str, url: str, _h: dict[str, str], body: bytes, _t: int) -> tuple[int, str]:
                payload = json.loads(body.decode("utf-8")) if body else {}
                if url.endswith("/heartbeat"):
                    return 200, '{"ok":true}'
                if url.endswith("/poll"):
                    return 200, json.dumps({
                        "ok": True,
                        "job": {
                            "job_id": "job_v12a_renew300",
                            "campaign_id": "camp_1",
                            "release_id": "rel_1",
                            "app_package": SIM_PKG,
                            "operation_type": "launch_smoke_tour",
                            "attempt_no": 1,
                            "expected_version_code": 14,
                            "lease_token": "lease_v12a_300",
                        },
                    })
                if url.endswith("/renew"):
                    renew_calls.append(payload)
                    return 200, '{"ok":true}'
                if url.endswith("/complete"):
                    return 200, '{"ok":true}'
                return 404, "{}"

            res = run_single_cycle(cfg, runner_fn=_make_fake_adb(), http_fn=fake_http, sleep_fn=NO_SLEEP)
            self.assertTrue(res["ok"])
            self.assertEqual(len(renew_calls), 1)
            self.assertEqual(renew_calls[0]["extend_sec"], 300)


class TestP01R2ErrorLoggingAndP25AutoIntentAndCompoundVitals(unittest.TestCase):
    def test_r2_upload_error_logged_and_recorded_and_auto_intent_switcher_enabled(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            cfg = _make_config(Path(td))
            completed_payloads: list[dict[str, Any]] = []
            adb_calls: list[list[str]] = []

            def fake_http(_m: str, url: str, _h: dict[str, str], body: bytes, _t: int) -> tuple[int, str]:
                payload = json.loads(body.decode("utf-8")) if body else {}
                if url.endswith("/heartbeat"):
                    return 200, '{"ok":true}'
                if url.endswith("/poll"):
                    return 200, json.dumps({
                        "ok": True,
                        "job": {
                            "job_id": "job_p01_r2_err",
                            "campaign_id": "camp_1",
                            "release_id": "rel_1",
                            "app_package": SIM_PKG,
                            "operation_type": "sequential_identity_qa",
                            "login_recipe_mode": "intent_qa_fixture",
                            "attempt_no": 1,
                            "fencing_token": 1,
                            "lease_token": "lease_p01_r2_1",
                            "selection_mode": "explicit_list",
                            "requested_identities": ["qa_acct_01"],
                            "expected_version_code": 14,
                        },
                    })
                if url.endswith("/renew"):
                    return 200, '{"ok":true}'
                if url.endswith("/checkpoint"):
                    return 200, '{"ok":true}'
                if url.endswith("/artifacts/upload"):
                    return 500, json.dumps({"ok": False, "error": "R2_BUCKET_UNAVAILABLE"})
                if url.endswith("/complete"):
                    completed_payloads.append(payload)
                    return 200, '{"ok":true}'
                return 404, "{}"

            adb = _make_fake_adb(
                calls_log=adb_calls,
                compound_vitals=True,
                ui_xml_fn=lambda _st: f'<hierarchy><node package="{SIM_PKG}" content-desc="qa_identity:qa_acct_01" bounds="[0,0][200,100]" /></hierarchy>',
            )
            stderr_buf = io.StringIO()
            with redirect_stderr(stderr_buf):
                res = run_v12c_daemon_cycle(
                    cfg,
                    runner_fn=adb,
                    http_fn=fake_http,
                    sleep_fn=NO_SLEEP,
                    qa_intent_switch=False,  # NOT manually passed -> auto-enabled by login_recipe_mode!
                    capture_bytes_fn=lambda _s: b"\x89PNG\r\n\x1a\nFAKEPNG",
                    lease_lock=LocalDeviceLeaseLock(),
                )
            self.assertTrue(res["ok"])
            # Confirm default_qa_intent_identity_switcher ran (`am start ... --es gootester_qa_identity qa_acct_01`)
            self.assertTrue(any("gootester_qa_identity" in c and "qa_acct_01" in c for c in adb_calls))
            # Confirm compound vitals probe ran by default!
            self.assertTrue(any("===GT_V12D_MEMINFO===" in " ".join(c) for c in adb_calls))
            # Confirm R2 upload error was logged to stderr and recorded on artifact metadata!
            self.assertIn("R2 artifact upload failed", stderr_buf.getvalue())
            self.assertIn("http_status=500", stderr_buf.getvalue())
            arts = completed_payloads[0]["artifacts"]
            errored_arts = [a for a in arts if a.get("upload_error")]
            self.assertGreaterEqual(len(errored_arts), 1)
            self.assertEqual(errored_arts[0]["upload_error"]["http_status"], 500)


class TestP02NamespacedArtifactIds(unittest.TestCase):
    def test_artifact_ids_namespaced_with_run_id_and_bounded_to_96_chars(self) -> None:
        id_re = re.compile(r"^[A-Za-z0-9._-]{3,96}$")

        # Long inputs MUST stay <= 96 chars and distinct across run_ids
        long_a = _build_namespaced_artifact_id(
            "run_v12c_job_0123456789abcdef0123456789abcdef_a1",
            "case_very_long_deterministic_foreground_launch_verification",
            "journey",
            "qa_identity_account_number_01",
            "screenshot",
        )
        long_b = _build_namespaced_artifact_id(
            "run_v12c_job_0123456789abcdef0123456789abcdef_a2",
            "case_very_long_deterministic_foreground_launch_verification",
            "journey",
            "qa_identity_account_number_01",
            "screenshot",
        )
        self.assertRegex(long_a, id_re)
        self.assertRegex(long_b, id_re)
        self.assertLessEqual(len(long_a), 96)
        self.assertNotEqual(long_a, long_b)

        # End-to-end runner produces per-run namespaced IDs on all artifact kinds
        adb = _make_fake_adb(
            ui_xml_fn=lambda _st: f'<hierarchy><node package="{SIM_PKG}" content-desc="qa_identity:qa_acct_01" bounds="[0,0][200,100]" /></hierarchy>'
        )
        run1 = run_v12c_qa_job(
            job_id="job_ns_01",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=[ApprovedIdentity(id="qa_acct_01", enabled=True)],
            attempt_no=1,
            expected_version_code=14,
            allow_screenshots=True,
            runner_fn=adb,
            sleep_fn=NO_SLEEP,
            capture_bytes_fn=lambda _s: b"\x89PNG\r\n\x1a\nSHOT1",
            lease_lock=LocalDeviceLeaseLock(),
        )
        run2 = run_v12c_qa_job(
            job_id="job_ns_02",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=[ApprovedIdentity(id="qa_acct_01", enabled=True)],
            attempt_no=1,
            expected_version_code=14,
            allow_screenshots=True,
            runner_fn=adb,
            sleep_fn=NO_SLEEP,
            capture_bytes_fn=lambda _s: b"\x89PNG\r\n\x1a\nSHOT2",
            lease_lock=LocalDeviceLeaseLock(),
        )
        ids1 = {a["artifact_id"] for a in run1["artifacts"]}
        ids2 = {a["artifact_id"] for a in run2["artifacts"]}
        self.assertTrue(ids1.isdisjoint(ids2), f"Expected disjoint artifact IDs across runs, overlap: {ids1 & ids2}")
        for aid in ids1:
            self.assertRegex(aid, id_re)
            self.assertIn("run_v12c_job_ns_01_a1", aid)
        for aid in ids2:
            self.assertRegex(aid, id_re)
            self.assertIn("run_v12c_job_ns_02_a1", aid)


class TestP07PostLoginVerification(unittest.TestCase):
    def test_ui_credential_form_and_deeplink_token_auth_verify_without_qa_identity_marker(self) -> None:
        login_form_xml = (
            f"<hierarchy>"
            f'<node package="{SIM_PKG}" resource-id="{SIM_PKG}:id/email" text="Email" clickable="true" bounds="[10,100][400,180]" />'
            f'<node package="{SIM_PKG}" resource-id="{SIM_PKG}:id/password" text="Password" clickable="true" bounds="[10,200][400,280]" />'
            f'<node package="{SIM_PKG}" resource-id="{SIM_PKG}:id/submit" text="Sign In" clickable="true" bounds="[10,300][400,380]" />'
            f"</hierarchy>"
        )
        standard_home_xml = (
            f"<hierarchy>"
            f'<node package="{SIM_PKG}" text="Welcome to Dashboard" clickable="false" bounds="[0,0][400,200]" />'
            f"</hierarchy>"
        )

        # 1. ui_credential_form without qa_identity: marker -> verified with ui_credential_form_post_login!
        rot_ui = AccountRotationManager(
            [
                AccountLeaseCredential(
                    opaque_id="std_user_01",
                    login_recipe_mode="ui_credential_form",
                    username="std01@example.test",
                    password="ValidTestPassword!123",
                )
            ]
        )
        res_ui = run_v12c_qa_job(
            job_id="job_p07_ui_form",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=[ApprovedIdentity(id="std_user_01", enabled=True)],
            expected_version_code=14,
            runner_fn=_make_fake_adb(
                ui_xml_fn=lambda st: standard_home_xml if st["tapped_submit"] else login_form_xml
            ),
            sleep_fn=NO_SLEEP,
            account_rotation_manager=rot_ui,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertTrue(res_ui["ok"], f"Expected ui_credential_form pass, got: {res_ui}")
        self.assertEqual(res_ui["counts"]["completed_count"], 1)
        self.assertEqual(res_ui["counts"]["verified_count"], 1)
        self.assertEqual(
            res_ui["identity_results"][0]["verification_evidence"]["method"],
            "ui_credential_form_post_login",
        )

        # 2. deeplink_token_auth without qa_identity: marker -> verified with deeplink_token_auth_post_login!
        rot_dl = AccountRotationManager(
            [
                AccountLeaseCredential(
                    opaque_id="dl_user_01",
                    login_recipe_mode="deeplink_token_auth",
                    deeplink_uri="hardenedapp://auth?token=tok_dl_valid_001",
                )
            ]
        )
        res_dl = run_v12c_qa_job(
            job_id="job_p07_deeplink",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=[ApprovedIdentity(id="dl_user_01", enabled=True)],
            expected_version_code=14,
            runner_fn=_make_fake_adb(ui_xml_fn=lambda _st: standard_home_xml),
            sleep_fn=NO_SLEEP,
            account_rotation_manager=rot_dl,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertTrue(res_dl["ok"], f"Expected deeplink_token_auth pass, got: {res_dl}")
        self.assertEqual(
            res_dl["identity_results"][0]["verification_evidence"]["method"],
            "deeplink_token_auth_post_login",
        )

        # 3. intent_qa_fixture STILL strictly requires qa_identity: XML marker!
        rot_intent = AccountRotationManager(
            [
                AccountLeaseCredential(
                    opaque_id="fix_user_01",
                    login_recipe_mode="intent_qa_fixture",
                )
            ]
        )
        res_intent = run_v12c_qa_job(
            job_id="job_p07_intent_strict",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=[ApprovedIdentity(id="fix_user_01", enabled=True)],
            expected_version_code=14,
            runner_fn=_make_fake_adb(ui_xml_fn=lambda _st: standard_home_xml),
            sleep_fn=NO_SLEEP,
            account_rotation_manager=rot_intent,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertFalse(res_intent["ok"])
        self.assertEqual(res_intent["counts"]["completed_count"], 0)
        self.assertEqual(res_intent["identity_results"][0]["reason_code"], "identity_unverified")

        # 4. ui_credential_form showing post-login error banner ("Login failed") MUST stay blocked!
        err_home_xml = (
            f'<hierarchy><node package="{SIM_PKG}" text="Login failed, try again" bounds="[0,0][400,200]" /></hierarchy>'
        )
        res_err = run_v12c_qa_job(
            job_id="job_p07_ui_err",
            serial=SIM_SERIAL,
            package_name=SIM_PKG,
            inventory=[ApprovedIdentity(id="std_user_01", enabled=True)],
            expected_version_code=14,
            runner_fn=_make_fake_adb(
                ui_xml_fn=lambda st: err_home_xml if st["tapped_submit"] else login_form_xml
            ),
            sleep_fn=NO_SLEEP,
            account_rotation_manager=rot_ui,
            lease_lock=LocalDeviceLeaseLock(),
        )
        self.assertFalse(res_err["ok"])
        self.assertEqual(res_err["counts"]["completed_count"], 0)
        self.assertEqual(res_err["identity_results"][0]["reason_code"], "identity_unverified")


class TestP26CentralizedSafeCompoundAdbPolicy(unittest.TestCase):
    def test_compound_vitals_and_cleanup_route_through_safe_adb_exec_and_block_injections(self) -> None:
        # 1. Legitimate compound vitals probe passes safe_adb_exec
        vitals = collect_app_vitals_compound(
            SIM_SERIAL,
            SIM_PKG,
            runner_fn=_make_fake_adb(compound_vitals=True),
        )
        self.assertEqual(vitals["probe_mode"], "compound")
        self.assertEqual(vitals["ram_pss_mb"], 72.0)

        # 2. Legitimate compound pm clear + safe runtime pm grant passes safe_adb_exec
        res_clean = run_inter_identity_cleanup(
            SIM_SERIAL,
            SIM_PKG,
            allow_app_data_isolation=True,
            authorized_packages=[SIM_PKG],
            runtime_permissions=["android.permission.CAMERA"],
            runner_fn=_make_fake_adb(),
        )
        self.assertTrue(res_clean["ok"])
        self.assertTrue(res_clean["data_cleared"])

        # 3. Malicious compound injections MUST be blocked by centralized policy!
        malicious_cases = [
            (
                ("shell", f"pm clear {SIM_PKG} && rm -rf /sdcard"),
                True,
                [SIM_PKG],
            ),
            (
                ("shell", "pm clear com.takolingo.app && (pm grant com.takolingo.app android.permission.CAMERA >/dev/null 2>&1 || true)"),
                True,
                ["com.takolingo.app"],
            ),
            (
                ("shell", f"pm clear {SIM_PKG} && (pm grant {SIM_PKG} android.permission.SYSTEM_ALERT_WINDOW >/dev/null 2>&1 || true)"),
                True,
                [SIM_PKG],
            ),
            (
                ("shell", f"echo ===GT_V12D_MEMINFO===; dumpsys meminfo {SIM_PKG}; rm -rf /"),
                False,
                None,
            ),
        ]
        for argv, allow_iso, auth_pkgs in malicious_cases:
            safe, _reason = validate_adb_command_safety(
                argv,
                allow_app_data_isolation=allow_iso,
                authorized_packages=auth_pkgs,
            )
            self.assertFalse(safe, f"Expected malicious compound command rejected: {argv}")
            with self.assertRaises(ForbiddenAdbCommandError):
                safe_adb_exec(
                    SIM_SERIAL,
                    *argv,
                    allow_app_data_isolation=allow_iso,
                    authorized_packages=auth_pkgs,
                    runner_fn=_make_fake_adb(),
                )


class TestP06DefaultV12cCli(unittest.TestCase):
    def test_v12c_enabled_by_default_and_legacy_v12_opt_in(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            env = {
                "GOOTESTER_CLOUD_URL": "http://127.0.0.1:8787",
                "GOOTESTER_DEVICE_ID": "dev_p06_cli",
                "GOOTESTER_DEVICE_SECRET": "synthetic_p06_secret_0123456789",
                "GOOTESTER_ADB_SERIAL": SIM_SERIAL,
                "GOOTESTER_STATE_DIR": td,
            }
            # Default invocation (no --v12c flag) MUST dispatch run_v12c_daemon_cycle
            with mock.patch.dict("os.environ", env, clear=True), \
                 mock.patch("agent.cloud_daemon.run_v12c_daemon_cycle", return_value={"ok": True, "stage": "idle"}) as m_v12c, \
                 mock.patch("agent.cloud_daemon.run_single_cycle") as m_v12a, \
                 mock.patch("builtins.print"):
                self.assertEqual(daemon_main(["--once"]), 0)
                m_v12c.assert_called_once()
                m_v12a.assert_not_called()

            # --legacy-v12 opts back into V12-A run_single_cycle
            with mock.patch.dict("os.environ", env, clear=True), \
                 mock.patch("agent.cloud_daemon.run_v12c_daemon_cycle") as m_v12c, \
                 mock.patch("agent.cloud_daemon.run_single_cycle", return_value={"ok": True, "stage": "idle"}) as m_v12a, \
                 mock.patch("builtins.print"):
                self.assertEqual(daemon_main(["--legacy-v12", "--once"]), 0)
                m_v12a.assert_called_once()
                m_v12c.assert_not_called()


class TestP24PlaySyncCliSaKeyFlag(unittest.TestCase):
    def test_gootester_play_sync_accepts_sa_key_flag_and_group_default(self) -> None:
        script_path = REPO_ROOT / "scripts" / "gootester-play-sync.mjs"
        # Passing --sa-key pointing to a nonexistent file verifies `--sa-key` was parsed as serviceAccountPath
        # (returns SERVICE_ACCOUNT_FILE_NOT_FOUND rather than SERVICE_ACCOUNT_PATH_REQUIRED!)
        proc = subprocess.run(
            [
                "node",
                str(script_path),
                "--package",
                SIM_PKG,
                "--sa-key",
                "/nonexistent/path/to/play-sa-key.json",
            ],
            cwd=str(REPO_ROOT),
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 1)
        data = json.loads(proc.stdout)
        self.assertEqual(data["code"], "SERVICE_ACCOUNT_FILE_NOT_FOUND")

        # Verify --help documents --sa-key and GOOTESTER_GOOGLE_GROUP default
        help_proc = subprocess.run(
            ["node", str(script_path), "--help"],
            cwd=str(REPO_ROOT),
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(help_proc.returncode, 0)
        self.assertIn("--sa-key", help_proc.stdout)
        self.assertIn("GOOTESTER_GOOGLE_GROUP", help_proc.stdout)


if __name__ == "__main__":
    unittest.main()
