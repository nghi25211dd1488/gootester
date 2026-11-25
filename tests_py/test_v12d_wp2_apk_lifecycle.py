"""
tests_py/test_v12d_wp2_apk_lifecycle.py — V12-D WP-D2 Verification Suite
------------------------------------------------------------------------
Covers Closed-Loop 7-Phase APK Lifecycle Manager, PROTECTED_RESIDENT_PACKAGES guard,
HostApkCache (10 GiB LRU + fail-closed SHA-256 + background prefetch), and
DeviceHotCacheManager (15-app hybrid hot-cache, LRU eviction, dangerous perm revocation,
INSTALL_FAILED_UPDATE_INCOMPATIBLE auto-recovery, and Phase 7 teardown policies).
Strictly offline & deterministic.
"""

from __future__ import annotations

import hashlib
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Optional

from agent.account_contract import ApprovedIdentity
from agent.adb_core import (
    ForbiddenAdbCommandError,
    is_protected_resident_package,
    safe_adb_exec,
    validate_adb_command_safety,
)
from agent.apk_lifecycle import (
    DANGEROUS_SYSTEM_PERMISSIONS,
    DEFAULT_HOST_CACHE_MAX_BYTES,
    MAX_HOT_CACHE_APPS,
    MIN_FREE_DATA_STORAGE_MB,
    ApkHashMismatchError,
    DeviceHotCacheManager,
    HostApkCache,
)
from agent.runner_v12c import (
    LocalDeviceLeaseLock,
    default_qa_intent_identity_switcher,
    run_v12c_qa_job,
)

SIM_SERIAL = "sim_p780_wp2_01"


class SteppingClock:
    def __init__(self) -> None:
        self.t = datetime(2026, 11, 25, 1, 0, 0, tzinfo=timezone.utc)

    def __call__(self) -> datetime:
        val = self.t
        self.t += timedelta(seconds=10)
        return val


class FakeDevicePackageState:
    """Stateful fake ADB device tracking installed packages, version codes, storage, and calls."""

    def __init__(self, *, free_data_mb: int = 8192) -> None:
        self.installed: dict[str, dict[str, Any]] = {
            "com.takolingo.app": {"version_code": 100, "version_name": "5.0.0"},
            "com.takolingo.app.staging": {"version_code": 101, "version_name": "5.0.1-staging"},
        }
        self.free_data_mb = free_data_mb
        self.calls: list[list[str]] = []
        self.fail_first_install_incompatible: set[str] = set()
        self.next_install_pkg: Optional[str] = None
        self.next_install_vcode: int = 10
        self.active_identity: str = "qa_acct_01"

    def runner(self, cmd: list[str], _timeout: int) -> tuple[int, str, str]:
        self.calls.append(list(cmd))
        if cmd[:3] == ["adb", "devices", "-l"]:
            return 0, f"List of devices attached\n{SIM_SERIAL} device model:P780\n", ""

        sub_args = cmd[3:]
        sub = " ".join(sub_args)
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
        if "dumpsys connectivity" in sub:
            return 0, "WIFI state: CONNECTED/CONNECTED VALIDATED", ""
        if "df -k /data" in sub:
            avail_kb = self.free_data_mb * 1024
            return 0, f"Filesystem 1K-blocks Used Available Use% Mounted on\n/dev/dm-0 90000000 10000000 {avail_kb} 11% /data", ""

        if sub_args and sub_args[0] == "install":
            target_pkg = self.next_install_pkg or "com.customer.unknown"
            if target_pkg in self.fail_first_install_incompatible:
                self.fail_first_install_incompatible.remove(target_pkg)
                return 1, "", "Failure [INSTALL_FAILED_UPDATE_INCOMPATIBLE: signatures do not match]"
            self.installed[target_pkg] = {"version_code": self.next_install_vcode, "version_name": "1.0.0"}
            return 0, "Performing Streamed Install\nSuccess", ""

        if "cmd package uninstall" in sub:
            pkg = sub_args[-1]
            if pkg in self.installed:
                del self.installed[pkg]
                # Reclaiming an app frees 512 MB in simulation
                self.free_data_mb += 512
                return 0, "Success", ""
            return 1, "Failure [DELETE_FAILED_INTERNAL_ERROR]", "Unknown package"

        if "pm path" in sub:
            pkg = sub_args[-1]
            if pkg in self.installed:
                return 0, f"package:/data/app/{pkg}/base.apk", ""
            return 1, "", ""

        if "dumpsys package" in sub:
            pkg = sub_args[-1]
            meta = self.installed.get(pkg)
            if not meta:
                return 1, "", ""
            return 0, f"  versionCode={meta['version_code']}\n  versionName={meta['version_name']}\n", ""

        if "resolve-activity" in sub:
            pkg = sub_args[-1]
            return 0, f"{pkg}/.MainActivity", ""

        if "am start -W" in sub and "--es" in cmd:
            idx = cmd.index("--es")
            self.active_identity = cmd[idx + 2]
            return 0, "Status: ok", ""

        if "dumpsys window" in sub:
            pkg = self.next_install_pkg or "com.customer.app01"
            return 0, f"mCurrentFocus=Window{{1 u0 {pkg}/.MainActivity}}", ""

        if "pidof" in sub:
            return 0, "7777", ""

        if "uiautomator dump" in sub:
            return 0, "UI hierchary dumped", ""

        if "cat /sdcard/gootester_ui.xml" in sub:
            pkg = self.next_install_pkg or "com.customer.app01"
            return (
                0,
                f'<hierarchy><node package="{pkg}" content-desc="qa_identity:{self.active_identity}" bounds="[0,0][200,100]" /></hierarchy>',
                "",
            )

        if "dumpsys meminfo" in sub:
            return 0, "TOTAL PSS: 90112", ""
        if "dumpsys gfxinfo" in sub:
            return 0, "Total frames rendered: 60\nJanky frames: 1 (1.67%)", ""
        if "logcat -d -b crash" in sub:
            return 0, "", ""
        if "logcat -d -t" in sub:
            return 0, "I ActivityManager: Displayed", ""
        return 0, "Success", ""


class TestWP2ProtectedResidentAndSafetyGuards(unittest.TestCase):
    def test_protected_resident_packages_strictly_forbidden_from_uninstall_and_clear(self) -> None:
        protected_list = [
            "com.takolingo.app",
            "com.takolingo.app.staging",
            "app.takolio.mobile",
            "android",
            "com.android.vending",
            "com.google.android.gms",
            "com.qualcomm.qti.ims",
            "jp.co.rakuten.link",
            "com.tinno.settings",
            "com.ape.camera",
            "org.codeaurora.gallery",
            "vendor.qti.iwlan",
        ]
        for pkg in protected_list:
            self.assertTrue(is_protected_resident_package(pkg), pkg)
            for argv in (
                ["shell", "pm", "clear", pkg],
                ["shell", "cmd", "package", "uninstall", pkg],
                ["shell", "pm", "uninstall", pkg],
                ["uninstall", pkg],
                ["install", "-r", "-g", "--fastdeploy", "/tmp/evil.apk"],
            ):
                safe, reason = validate_adb_command_safety(
                    argv,
                    allow_app_data_isolation=True,
                    allow_ephemeral_apk_lifecycle=True,
                    authorized_packages=[pkg],
                )
                self.assertFalse(safe, f"Protected pkg {pkg} allowed for {argv}!")
                self.assertEqual(reason, "forbidden_protected_resident_package")

        # Customer AUT: rejected by default, allowed ONLY with explicit opt-in flags + allowlist
        cust = "com.customer.ephemeral"
        self.assertFalse(is_protected_resident_package(cust))

        self.assertFalse(validate_adb_command_safety(["shell", "cmd", "package", "uninstall", cust])[0])
        self.assertFalse(validate_adb_command_safety(["install", "-r", "-g", "--fastdeploy", "/tmp/app.apk"])[0])

        self.assertTrue(
            validate_adb_command_safety(
                ["install", "-r", "-g", "--fastdeploy", "/tmp/app.apk"],
                allow_ephemeral_apk_lifecycle=True,
                authorized_packages=[cust],
            )[0]
        )
        self.assertTrue(
            validate_adb_command_safety(
                ["shell", "cmd", "package", "uninstall", cust],
                allow_ephemeral_apk_lifecycle=True,
                authorized_packages=[cust],
            )[0]
        )
        self.assertTrue(
            validate_adb_command_safety(
                ["shell", "pm", "clear", cust],
                allow_app_data_isolation=True,
                authorized_packages=[cust],
            )[0]
        )
        with self.assertRaises(ForbiddenAdbCommandError):
            safe_adb_exec(
                SIM_SERIAL,
                "shell",
                "cmd",
                "package",
                "uninstall",
                "com.takolingo.app",
                allow_ephemeral_apk_lifecycle=True,
                authorized_packages=["com.takolingo.app"],
            )


class TestWP2HostApkCache(unittest.TestCase):
    def test_host_lru_eviction_sha256_fail_closed_and_background_prefetch(self) -> None:
        self.assertEqual(DEFAULT_HOST_CACHE_MAX_BYTES, 10 * 1024 * 1024 * 1024)
        clock = SteppingClock()
        with tempfile.TemporaryDirectory() as td:
            # Small 2500-byte cache budget for deterministic LRU eviction testing
            cache = HostApkCache(Path(td), max_bytes=2500, clock_fn=clock)

            apk1 = b"A" * 1000
            sha1 = hashlib.sha256(apk1).hexdigest()
            apk2 = b"B" * 1000
            sha2 = hashlib.sha256(apk2).hexdigest()
            apk3 = b"C" * 1000
            sha3 = hashlib.sha256(apk3).hexdigest()

            # 1. Fail-closed SHA-256 mismatch
            with self.assertRaises(ApkHashMismatchError):
                cache.put_bytes(apk1, expected_sha256=sha2, package_name="com.customer.bad")

            bad_res = cache.acquire_apk(sha2, package_name="com.customer.bad", fetch_fn=lambda: apk1)
            self.assertFalse(bad_res["ok"])
            self.assertEqual(bad_res["reason_code"], "APK_HASH_MISMATCH")

            # 2. Store apk1 & apk2 -> touch apk1 so apk2 becomes LRU -> store apk3 -> apk2 evicted!
            r1 = cache.acquire_apk(sha1, package_name="com.customer.one", version_code=1, fetch_fn=lambda: apk1)
            self.assertTrue(r1["ok"])
            self.assertFalse(r1["cache_hit"])
            r2 = cache.acquire_apk(sha2, package_name="com.customer.two", version_code=2, fetch_fn=lambda: apk2)
            self.assertTrue(r2["ok"])

            # Touch apk1 (cache hit) -> apk2 is now oldest LRU
            r1_hit = cache.acquire_apk(sha1, package_name="com.customer.one", version_code=1)
            self.assertTrue(r1_hit["ok"])
            self.assertTrue(r1_hit["cache_hit"])

            # Insert apk3 -> evicts apk2
            r3 = cache.acquire_apk(sha3, package_name="com.customer.three", version_code=3, fetch_fn=lambda: apk3)
            self.assertTrue(r3["ok"])
            self.assertEqual(r3["evicted"], [sha2])
            self.assertIsNone(cache.get_verified(sha2))
            self.assertIsNotNone(cache.get_verified(sha1))

            # 3. Background prefetch of apk4
            apk4 = b"D" * 900
            sha4 = hashlib.sha256(apk4).hexdigest()
            fetch_calls = {"n": 0}

            def fetch4() -> bytes:
                fetch_calls["n"] += 1
                return apk4

            cache.prefetch_next_apk(sha4, package_name="com.customer.four", version_code=4, fetch_fn=fetch4)
            pf_res = cache.wait_prefetch(sha4, timeout=5.0)
            self.assertIsNotNone(pf_res)
            self.assertTrue(pf_res["ok"])
            self.assertEqual(fetch_calls["n"], 1)

            # Subsequent acquire is an instant verified cache hit without re-fetching
            hit4 = cache.acquire_apk(sha4, package_name="com.customer.four", fetch_fn=fetch4)
            self.assertTrue(hit4["cache_hit"])
            self.assertEqual(fetch_calls["n"], 1)


class TestWP2DeviceHotCacheAndClosedLoop(unittest.TestCase):
    def test_15_app_hybrid_hot_cache_hit_miss_eviction_and_dangerous_perm_revocation(self) -> None:
        self.assertEqual(MAX_HOT_CACHE_APPS, 15)
        self.assertEqual(MIN_FREE_DATA_STORAGE_MB, 2048)

        clock = SteppingClock()
        dev = FakeDevicePackageState(free_data_mb=12000)

        with tempfile.TemporaryDirectory() as td:
            apk_file = Path(td) / "demo.apk"
            apk_bytes = b"PK\x03\x04SYNTHETIC_APK_PAYLOAD_V12D"
            apk_file.write_bytes(apk_bytes)
            apk_sha = hashlib.sha256(apk_bytes).hexdigest()

            mgr = DeviceHotCacheManager(state_dir=Path(td), clock_fn=clock)

            # Install 15 patrol apps (filling hot cache to 15/15)
            for i in range(1, 16):
                pkg = f"com.customer.patrol{i:02d}"
                dev.next_install_pkg = pkg
                dev.next_install_vcode = i
                prep = mgr.prepare_app_for_job(
                    SIM_SERIAL,
                    pkg,
                    apk_path=apk_file,
                    expected_apk_sha256=apk_sha,
                    expected_version_code=i,
                    lifecycle_policy="patrol_hot_cache",
                    authorized_packages=[pkg],
                    runner_fn=dev.runner,
                )
                self.assertTrue(prep["ok"], prep)
                self.assertFalse(prep["cache_hit"])
                self.assertEqual(prep["evicted_packages"], [])
                # Verify all 4 dangerous system permissions were revoked
                for perm_name, _ in DANGEROUS_SYSTEM_PERMISSIONS:
                    self.assertIn(perm_name, prep["dangerous_permissions_revoked"])

            self.assertEqual(mgr.get_hot_cache_summary()["active_count"], 15)

            # Hot-Cache Hit on patrol01 (updates its LRU timestamp so patrol02 becomes oldest LRU!)
            dev.calls.clear()
            dev.next_install_pkg = "com.customer.patrol01"
            hit_res = mgr.prepare_app_for_job(
                SIM_SERIAL,
                "com.customer.patrol01",
                apk_path=apk_file,
                expected_apk_sha256=apk_sha,
                expected_version_code=1,
                lifecycle_policy="patrol_hot_cache",
                authorized_packages=["com.customer.patrol01"],
                runner_fn=dev.runner,
            )
            self.assertTrue(hit_res["ok"])
            self.assertTrue(hit_res["cache_hit"])
            self.assertTrue(hit_res["install_skipped"])
            self.assertTrue(hit_res["data_cleared"])
            self.assertFalse(any(c[3:4] == ["install"] for c in dev.calls))
            self.assertTrue(any("pm clear com.customer.patrol01" in " ".join(c) for c in dev.calls))

            # Install 16th app -> MUST evict LRU `com.customer.patrol02` (never com.takolingo.app!)
            dev.next_install_pkg = "com.customer.patrol16"
            dev.next_install_vcode = 16
            prep16 = mgr.prepare_app_for_job(
                SIM_SERIAL,
                "com.customer.patrol16",
                apk_path=apk_file,
                expected_apk_sha256=apk_sha,
                expected_version_code=16,
                lifecycle_policy="patrol_hot_cache",
                authorized_packages=["com.customer.patrol16"],
                runner_fn=dev.runner,
            )
            self.assertTrue(prep16["ok"])
            self.assertEqual(prep16["evicted_packages"], ["com.customer.patrol02"])
            self.assertNotIn("com.customer.patrol02", dev.installed)
            self.assertIn("com.takolingo.app", dev.installed)
            self.assertIn("com.takolingo.app.staging", dev.installed)
            self.assertEqual(mgr.get_hot_cache_summary()["active_count"], 15)

    def test_low_storage_eviction_and_incompatible_signature_reinstall(self) -> None:
        clock = SteppingClock()
        dev = FakeDevicePackageState(free_data_mb=1800)  # Below 2048 MB floor!
        with tempfile.TemporaryDirectory() as td:
            apk_file = Path(td) / "signed.apk"
            apk_bytes = b"PK\x03\x04RESIGNED_CUSTOMER_APK"
            apk_file.write_bytes(apk_bytes)
            apk_sha = hashlib.sha256(apk_bytes).hexdigest()

            mgr = DeviceHotCacheManager(state_dir=Path(td), clock_fn=clock)
            # Seed one old cached app in index & device
            dev.installed["com.customer.oldcached"] = {"version_code": 1, "version_name": "1.0"}
            mgr._save_index(
                {
                    "com.customer.oldcached": {
                        "package_name": "com.customer.oldcached",
                        "version_code": 1,
                        "apk_sha256": "0" * 64,
                        "installed_by_daemon": True,
                        "last_used_at": "2026-11-24T00:00:00Z",
                    }
                }
            )

            # Target app has incompatible old signature on device
            target = "com.customer.resigned"
            dev.installed[target] = {"version_code": 2, "version_name": "2.0"}
            dev.fail_first_install_incompatible.add(target)
            dev.next_install_pkg = target
            dev.next_install_vcode = 3

            prep = mgr.prepare_app_for_job(
                SIM_SERIAL,
                target,
                apk_path=apk_file,
                expected_apk_sha256=apk_sha,
                expected_version_code=3,
                authorized_packages=[target],
                runner_fn=dev.runner,
            )
            self.assertTrue(prep["ok"], prep)
            # Evicted oldcached because free storage was 1800 MB < 2048 MB
            self.assertEqual(prep["evicted_packages"], ["com.customer.oldcached"])
            # Recovered INSTALL_FAILED_UPDATE_INCOMPATIBLE automatically
            self.assertTrue(prep["incompatible_reinstall"])
            self.assertIn(target, dev.installed)

    def test_phase7_teardown_policies_and_runner_end_to_end(self) -> None:
        clock = SteppingClock()
        dev = FakeDevicePackageState(free_data_mb=9000)
        with tempfile.TemporaryDirectory() as td:
            apk_file = Path(td) / "oneoff.apk"
            apk_bytes = b"PK\x03\x04ONE_OFF_CUSTOMER_APK_DATA"
            apk_file.write_bytes(apk_bytes)
            apk_sha = hashlib.sha256(apk_bytes).hexdigest()

            mgr = DeviceHotCacheManager(state_dir=Path(td), clock_fn=clock)

            # 1. Protected resident package: prepare & teardown NEVER clear or uninstall
            dev.calls.clear()
            prep_prot = mgr.prepare_app_for_job(
                SIM_SERIAL,
                "com.takolingo.app.staging",
                expected_version_code=101,
                runner_fn=dev.runner,
            )
            self.assertTrue(prep_prot["ok"])
            self.assertEqual(prep_prot["mode"], "protected_resident_preserved")
            td_prot = mgr.teardown_app_after_job(
                SIM_SERIAL,
                "com.takolingo.app.staging",
                lifecycle_policy="one_off_uninstall",
                runner_fn=dev.runner,
            )
            self.assertTrue(td_prot["ok"])
            self.assertEqual(td_prot["mode"], "protected_resident_preserved")
            self.assertFalse(td_prot["data_cleared"])
            self.assertFalse(td_prot["uninstalled"])
            self.assertIn("com.takolingo.app.staging", dev.installed)
            self.assertFalse(any("uninstall" in " ".join(c) or "pm clear" in " ".join(c) for c in dev.calls))

            # 2. End-to-end runner with APK_HASH_MISMATCH blocks fail-closed before testing
            res_bad = run_v12c_qa_job(
                job_id="job_wp2_bad_hash",
                serial=SIM_SERIAL,
                package_name="com.customer.oneoff",
                inventory=[ApprovedIdentity(id="qa_acct_01", enabled=True)],
                expected_version_code=9,
                authorized_packages=["com.customer.oneoff"],
                runner_fn=dev.runner,
                sleep_fn=lambda _s: None,
                lease_lock=LocalDeviceLeaseLock(),
                apk_lifecycle_manager=mgr,
                apk_path=apk_file,
                expected_apk_sha256="f" * 64,
                lifecycle_policy="one_off_uninstall",
            )
            self.assertFalse(res_bad["ok"])
            self.assertEqual(res_bad["reason_code"], "APK_HASH_MISMATCH")
            self.assertEqual(res_bad["counts"]["completed_count"], 0)

            # 3. End-to-end runner with `one_off_uninstall` installs, verifies, clears & uninstalls cleanly
            dev.next_install_pkg = "com.customer.oneoff"
            dev.next_install_vcode = 9
            res_oneoff = run_v12c_qa_job(
                job_id="job_wp2_oneoff",
                serial=SIM_SERIAL,
                package_name="com.customer.oneoff",
                inventory=[ApprovedIdentity(id="qa_acct_01", enabled=True)],
                expected_version_code=9,
                authorized_packages=["com.customer.oneoff"],
                runner_fn=dev.runner,
                sleep_fn=lambda _s: None,
                identity_switch_fn=default_qa_intent_identity_switcher,
                lease_lock=LocalDeviceLeaseLock(),
                apk_lifecycle_manager=mgr,
                apk_path=apk_file,
                expected_apk_sha256=apk_sha,
                lifecycle_policy="one_off_uninstall",
            )
            self.assertTrue(res_oneoff["ok"], res_oneoff)
            self.assertFalse(res_oneoff["updates_human_tester_count"])
            self.assertEqual(res_oneoff["apk_lifecycle"]["prepare"]["mode"], "fresh_install")
            self.assertEqual(res_oneoff["apk_lifecycle"]["teardown"]["mode"], "one_off_uninstalled")
            self.assertTrue(res_oneoff["apk_lifecycle"]["teardown"]["uninstall_verified"])
            self.assertNotIn("com.customer.oneoff", dev.installed)

            # 4. End-to-end runner with `patrol_hot_cache` clears data and retains binary in hot cache
            dev.next_install_pkg = "com.customer.patrolkeep"
            dev.next_install_vcode = 12
            res_patrol = run_v12c_qa_job(
                job_id="job_wp2_patrol",
                serial=SIM_SERIAL,
                package_name="com.customer.patrolkeep",
                inventory=[ApprovedIdentity(id="qa_acct_01", enabled=True)],
                expected_version_code=12,
                authorized_packages=["com.customer.patrolkeep"],
                runner_fn=dev.runner,
                sleep_fn=lambda _s: None,
                identity_switch_fn=default_qa_intent_identity_switcher,
                lease_lock=LocalDeviceLeaseLock(),
                apk_lifecycle_manager=mgr,
                apk_path=apk_file,
                expected_apk_sha256=apk_sha,
                lifecycle_policy="patrol_hot_cache",
            )
            self.assertTrue(res_patrol["ok"], res_patrol)
            self.assertEqual(res_patrol["apk_lifecycle"]["teardown"]["mode"], "patrol_hot_cache_retained")
            self.assertTrue(res_patrol["apk_lifecycle"]["teardown"]["data_cleared"])
            self.assertTrue(res_patrol["apk_lifecycle"]["teardown"]["binary_retained_in_hot_cache"])
            self.assertIn("com.customer.patrolkeep", dev.installed)


if __name__ == "__main__":
    unittest.main()
