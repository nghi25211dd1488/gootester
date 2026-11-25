"""
tests_py/test_v12d_wp1_ram_governor.py — V12-D WP-D1 Verification Suite
-----------------------------------------------------------------------
Covers TINNO P780 Quantitative RAM Governor, 3-Tier Memory Hygiene,
24/7 Display/Thermal Duty-Cycle Supervisor, Protected Resident Package Guards,
Compressed UI Dump fallback, and Compound Vitals ADB Probe.
Strictly offline & deterministic (zero live ADB or network calls).
"""

from __future__ import annotations

import unittest
from typing import Any, Optional

from agent.adb_core import (
    ForbiddenAdbCommandError,
    collect_app_vitals_compound,
    dump_ui_nodes,
    ensure_device_awake_low_brightness,
    is_protected_resident_package,
    safe_adb_exec,
    validate_adb_command_safety,
)
from agent.account_contract import ApprovedIdentity
from agent.ram_governor import (
    MAX_AUT_LARGE_HEAP_PSS_MB,
    MAX_AUT_STANDARD_PSS_MB,
    MAX_SLAB_UNRECLAIM_MB,
    MAX_SYSTEM_SERVER_PSS_MB,
    MIN_MEM_AVAILABLE_MB,
    P780_TOTAL_RAM_MB,
    RED_COOLDOWN_SEC,
    SESSION_LEAK_DELTA_WARN_MB,
    TARGET_MAX_CACHED_PROCESSES,
    TARGET_MAX_PHANTOM_PROCESSES,
    TARGET_MEM_AVAILABLE_MB,
    YELLOW_INTER_APP_PAUSE_SEC,
    P780RamGovernor,
    apply_duty_cycle_controls,
    build_device_memory_snapshot,
    classify_thermal_battery_duty_cycle,
    parse_proc_meminfo,
    run_deep_anti_leak_maintenance,
    run_inter_app_hygiene,
    run_inter_identity_cleanup,
)
from agent.runner_v12c import (
    LocalDeviceLeaseLock,
    default_qa_intent_identity_switcher,
    run_v12c_qa_job,
)

SIM_SERIAL = "sim_p780_v12d_01"
SIM_CUSTOMER_PKG = "com.customer.demoapp"


def make_proc_meminfo(
    *,
    mem_total_kb: int = 3557496,
    mem_free_kb: int = 180000,
    mem_avail_kb: int = 920000,
    cached_kb: int = 680000,
    swap_total_kb: int = 2097148,
    swap_free_kb: int = 1600000,
    slab_kb: int = 410000,
    sunreclaim_kb: int = 260000,
) -> str:
    return (
        f"MemTotal:        {mem_total_kb} kB\n"
        f"MemFree:          {mem_free_kb} kB\n"
        f"MemAvailable:     {mem_avail_kb} kB\n"
        f"Cached:           {cached_kb} kB\n"
        f"SwapTotal:       {swap_total_kb} kB\n"
        f"SwapFree:        {swap_free_kb} kB\n"
        f"Slab:             {slab_kb} kB\n"
        f"SUnreclaim:       {sunreclaim_kb} kB\n"
    )


def make_dumpsys_meminfo(
    *,
    system_pss_kb: int = 240000,
    cached_oom_kb: int = 155000,
    aut_pkg: str = SIM_CUSTOMER_PKG,
    aut_pss_kb: int = 180000,
) -> str:
    return (
        "Total PSS by process:\n"
        f"    {system_pss_kb:,}K: system (pid 1412)\n"
        f"    {aut_pss_kb:,}K: {aut_pkg} (pid 8801 / activities)\n"
        "Total PSS by OOM adjustment:\n"
        f"    {cached_oom_kb:,}K: Cached\n"
    )


class TestWP1RamBudgetAndSnapshots(unittest.TestCase):
    def test_p780_calibrated_constants_match_physical_spec(self) -> None:
        self.assertEqual(P780_TOTAL_RAM_MB, 3474.1)
        self.assertEqual(MIN_MEM_AVAILABLE_MB, 600.0)
        self.assertEqual(TARGET_MEM_AVAILABLE_MB, 764.0)
        self.assertEqual(MAX_AUT_STANDARD_PSS_MB, 350.0)
        self.assertEqual(MAX_AUT_LARGE_HEAP_PSS_MB, 550.0)
        self.assertEqual(MAX_SYSTEM_SERVER_PSS_MB, 320.0)
        self.assertEqual(MAX_SLAB_UNRECLAIM_MB, 480.0)
        self.assertEqual(TARGET_MAX_CACHED_PROCESSES, 8)
        self.assertEqual(TARGET_MAX_PHANTOM_PROCESSES, 16)
        self.assertEqual(SESSION_LEAK_DELTA_WARN_MB, 45.0)

    def test_parse_proc_meminfo_and_healthy_warning_critical_snapshots(self) -> None:
        parsed = parse_proc_meminfo(make_proc_meminfo())
        self.assertAlmostEqual(parsed["mem_total_mb"], 3474.12, places=2)
        self.assertAlmostEqual(parsed["mem_available_mb"], 898.44, places=2)
        self.assertAlmostEqual(parsed["swap_total_mb"], 2048.0, places=1)
        self.assertAlmostEqual(parsed["slab_unreclaim_mb"], 253.91, places=2)

        # Healthy state
        snap_ok = build_device_memory_snapshot(
            make_proc_meminfo(mem_avail_kb=920000),
            make_dumpsys_meminfo(system_pss_kb=220000, aut_pss_kb=180000),
            aut_package=SIM_CUSTOMER_PKG,
        )
        self.assertEqual(snap_ok.pressure_state, "healthy")
        self.assertEqual(snap_ok.flags, ())
        self.assertGreater(snap_ok.phase_budget["headroom_above_floor_mb"], 250.0)

        # Warning state: AUT PSS > 550 MB + session leak delta > 45 MB
        snap_warn = build_device_memory_snapshot(
            make_proc_meminfo(mem_avail_kb=820000),
            make_dumpsys_meminfo(system_pss_kb=350000, aut_pss_kb=600000),
            aut_package=SIM_CUSTOMER_PKG,
            session_leak_delta_mb=52.5,
        )
        self.assertEqual(snap_warn.pressure_state, "warning")
        self.assertIn("HIGH_MEMORY_PRESSURE_RISK", snap_warn.flags)
        self.assertIn("SESSION_MEMORY_LEAK_DETECTED", snap_warn.flags)
        self.assertIn("SYSTEM_SERVER_DRIFT_WARN", snap_warn.flags)

        # Critical state: MemAvailable < 600 MB + SUnreclaim > 480 MB
        snap_crit = build_device_memory_snapshot(
            make_proc_meminfo(mem_avail_kb=512000, sunreclaim_kb=520000),
            make_dumpsys_meminfo(),
            aut_package=SIM_CUSTOMER_PKG,
        )
        self.assertEqual(snap_crit.pressure_state, "critical_reclaim_required")
        self.assertIn("HIGH_MEMORY_PRESSURE_RISK", snap_crit.flags)
        self.assertIn("SLAB_UNRECLAIM_DRIFT_WARN", snap_crit.flags)


class TestWP1ThreeTierMemoryHygiene(unittest.TestCase):
    def test_protected_resident_packages_blocked_from_pm_clear(self) -> None:
        protected_samples = [
            "com.takolingo.app",
            "com.takolingo.app.staging",
            "app.takolio.mobile",
            "android",
            "com.android.systemui",
            "com.google.android.gms",
            "com.qualcomm.qti.telephonyservice",
            "jp.co.rakuten.ecare",
            "com.tinno.launcher",
            "com.ape.factory",
            "org.codeaurora.ims",
            "vendor.qti.hardware.perf",
        ]
        for pkg in protected_samples:
            self.assertTrue(is_protected_resident_package(pkg), f"Expected protected: {pkg}")
            safe, reason = validate_adb_command_safety(
                ["shell", "pm", "clear", pkg],
                allow_app_data_isolation=True,
                authorized_packages=[pkg],
            )
            self.assertFalse(safe, f"pm clear MUST be blocked for protected pkg {pkg}")
            self.assertEqual(reason, "forbidden_protected_resident_package")
            with self.assertRaises(ForbiddenAdbCommandError):
                safe_adb_exec(
                    SIM_SERIAL,
                    "shell",
                    "pm",
                    "clear",
                    pkg,
                    allow_app_data_isolation=True,
                    authorized_packages=[pkg],
                )

        self.assertFalse(is_protected_resident_package(SIM_CUSTOMER_PKG))

    def test_tier1_inter_identity_cleanup_isolation_vs_leak_force_stop(self) -> None:
        # 1. Isolated customer AUT -> compound pm clear + safe runtime permission re-grant (excludes SYSTEM_ALERT_WINDOW!)
        calls_iso: list[list[str]] = []

        def fake_iso(cmd: list[str], _t: int) -> tuple[int, str, str]:
            calls_iso.append(list(cmd))
            return 0, "Success", ""

        res_iso = run_inter_identity_cleanup(
            SIM_SERIAL,
            SIM_CUSTOMER_PKG,
            previous_pss_mb=120.0,
            current_pss_mb=132.0,
            allow_app_data_isolation=True,
            authorized_packages=[SIM_CUSTOMER_PKG],
            runtime_permissions=[
                "android.permission.CAMERA",
                "android.permission.SYSTEM_ALERT_WINDOW",  # MUST be filtered out!
            ],
            runner_fn=fake_iso,
        )
        self.assertTrue(res_iso["ok"])
        self.assertTrue(res_iso["data_cleared"])
        self.assertEqual(res_iso["permissions_regranted"], ["android.permission.CAMERA"])
        self.assertFalse(res_iso["leak_detected"])
        self.assertEqual(len(calls_iso), 1)
        joined_iso = " ".join(calls_iso[0])
        self.assertIn(f"pm clear {SIM_CUSTOMER_PKG}", joined_iso)
        self.assertIn("pm grant com.customer.demoapp android.permission.CAMERA", joined_iso)
        self.assertNotIn("SYSTEM_ALERT_WINDOW", joined_iso)

        # 2. Protected resident package with leak > 45 MB -> NEVER pm clear, DOES force-stop!
        calls_prot: list[list[str]] = []

        def fake_prot(cmd: list[str], _t: int) -> tuple[int, str, str]:
            calls_prot.append(list(cmd))
            return 0, "", ""

        res_prot = run_inter_identity_cleanup(
            SIM_SERIAL,
            "com.takolingo.app.staging",
            previous_pss_mb=110.0,
            current_pss_mb=168.5,
            allow_app_data_isolation=True,
            authorized_packages=["com.takolingo.app.staging"],
            runner_fn=fake_prot,
        )
        self.assertTrue(res_prot["ok"])
        self.assertFalse(res_prot["data_cleared"])
        self.assertEqual(res_prot["pm_clear_skipped_reason"], "protected_resident_package")
        self.assertTrue(res_prot["leak_detected"])
        self.assertEqual(res_prot["session_leak_delta_mb"], 58.5)
        self.assertIn("SESSION_MEMORY_LEAK_DETECTED", res_prot["flags"])
        self.assertTrue(res_prot["forced_stop"])
        self.assertFalse(any("pm clear" in " ".join(c) for c in calls_prot))
        self.assertTrue(any("am force-stop com.takolingo.app.staging" in " ".join(c) for c in calls_prot))

    def test_tier2_inter_app_hygiene_triggers_emergency_reclaim_below_600mb(self) -> None:
        calls: list[list[str]] = []
        mem_reads = {"count": 0}

        def fake_adb(cmd: list[str], _t: int) -> tuple[int, str, str]:
            calls.append(list(cmd))
            joined = " ".join(cmd)
            if "cat /proc/meminfo" in joined:
                mem_reads["count"] += 1
                # First probe below 600 MB -> triggers emergency reclaim; second probe recovers to 820 MB
                avail_kb = 500 * 1024 if mem_reads["count"] == 1 else 820 * 1024
                return 0, make_proc_meminfo(mem_avail_kb=avail_kb), ""
            return 0, "", ""

        res = run_inter_app_hygiene(SIM_SERIAL, SIM_CUSTOMER_PKG, runner_fn=fake_adb)
        self.assertTrue(res["ok"])
        self.assertTrue(res["emergency_reclaim_triggered"])
        self.assertEqual(res["mem_available_before_mb"], 500.0)
        self.assertEqual(res["mem_available_after_mb"], 820.0)
        flat = [" ".join(c) for c in calls]
        self.assertTrue(any(f"am force-stop {SIM_CUSTOMER_PKG}" in s for s in flat))
        self.assertTrue(any("am kill-all" in s for s in flat))
        self.assertTrue(any("pm trim-caches 4G" in s for s in flat))
        self.assertTrue(any("pkill -f uiautomator" in s for s in flat))
        self.assertTrue(any("gt_*" in s for s in flat))

    def test_tier3_deep_anti_leak_maintenance_and_50_app_interval(self) -> None:
        calls: list[list[str]] = []

        def fake_adb(cmd: list[str], _t: int) -> tuple[int, str, str]:
            calls.append(list(cmd))
            joined = " ".join(cmd)
            if "cat /proc/meminfo" in joined:
                return 0, make_proc_meminfo(mem_avail_kb=900 * 1024, sunreclaim_kb=510 * 1024), ""
            if "dumpsys meminfo" in joined:
                return 0, make_dumpsys_meminfo(system_pss_kb=360 * 1024), ""
            return 0, "", ""

        res_deep = run_deep_anti_leak_maintenance(SIM_SERIAL, runner_fn=fake_adb)
        self.assertTrue(res_deep["ok"])
        self.assertTrue(res_deep["drift_detected"])
        self.assertTrue(res_deep["maintenance_alert_required"])
        self.assertEqual(len(res_deep["drift_warnings"]), 2)
        flat = [" ".join(c) for c in calls]
        self.assertTrue(any("device_config put activity_manager max_cached_processes 8" in s for s in flat))
        self.assertTrue(any("device_config put activity_manager max_phantom_processes 16" in s for s in flat))
        self.assertTrue(any("pm trim-caches 4G" in s for s in flat))
        self.assertTrue(any("pkill -f uiautomator" in s for s in flat))

        # Verify P780RamGovernor triggers Tier 3 automatically on every 50th app
        gov = P780RamGovernor(deep_maintenance_interval=50)
        healthy_adb = lambda cmd, _t: (
            (0, make_proc_meminfo(mem_avail_kb=900 * 1024), "")
            if "cat /proc/meminfo" in " ".join(cmd)
            else (0, make_dumpsys_meminfo(system_pss_kb=220 * 1024), "")
            if "dumpsys meminfo" in " ".join(cmd)
            else (0, "", "")
        )
        for idx in range(1, 51):
            out = gov.on_app_complete(SIM_SERIAL, SIM_CUSTOMER_PKG, runner_fn=healthy_adb)
            if idx < 50:
                self.assertIsNone(out["tier3"])
            else:
                self.assertIsNotNone(out["tier3"])
                self.assertEqual(out["deep_maintenance_runs"], 1)
                self.assertEqual(out["apps_since_deep_maintenance"], 0)


class TestWP1DisplayThermalAndFastAdbProbes(unittest.TestCase):
    def test_duty_cycle_green_yellow_red_classification_and_controls(self) -> None:
        # GREEN
        d_green = classify_thermal_battery_duty_cycle(thermal_c=36.5, battery_pct=65)
        self.assertEqual(d_green.zone, "GREEN")
        self.assertTrue(d_green.safe_to_run)
        self.assertFalse(d_green.throttle_l2)
        self.assertEqual(d_green.allowed_lanes, ("L0_express", "L1_standard", "L2_deep"))

        # YELLOW (39.0 - 41.5 C)
        d_yellow = classify_thermal_battery_duty_cycle(thermal_c=40.4, battery_pct=55)
        self.assertEqual(d_yellow.zone, "YELLOW")
        self.assertTrue(d_yellow.safe_to_run)
        self.assertTrue(d_yellow.throttle_l2)
        self.assertEqual(d_yellow.allowed_lanes, ("L0_express", "L1_standard"))
        self.assertEqual(d_yellow.inter_app_pause_sec, YELLOW_INTER_APP_PAUSE_SEC)
        self.assertTrue(d_yellow.disable_bg_dexopt)

        y_calls: list[list[str]] = []
        y_sleeps: list[float] = []
        ctrl_y = apply_duty_cycle_controls(
            SIM_SERIAL,
            d_yellow,
            apply_inter_app_pause=True,
            runner_fn=lambda cmd, _t: (y_calls.append(list(cmd)) or (0, "", "")),
            sleep_fn=lambda sec: y_sleeps.append(sec),
        )
        self.assertEqual(ctrl_y["paused_sec"], 3.0)
        self.assertEqual(y_sleeps, [3.0])
        self.assertTrue(any("cmd package bg-dexopt-job --disable" in " ".join(c) for c in y_calls))

        # RED (> 42.5 C or < 15% battery)
        d_red_hot = classify_thermal_battery_duty_cycle(thermal_c=42.8, battery_pct=70)
        self.assertEqual(d_red_hot.zone, "RED")
        self.assertFalse(d_red_hot.safe_to_run)
        self.assertEqual(d_red_hot.reason_code, "BLOCKED_UNSAFE_DEVICE_CONDITION")
        self.assertEqual(d_red_hot.cooldown_sec, RED_COOLDOWN_SEC)

        d_red_batt = classify_thermal_battery_duty_cycle(thermal_c=33.0, battery_pct=12)
        self.assertEqual(d_red_batt.zone, "RED")
        self.assertFalse(d_red_batt.safe_to_run)
        self.assertEqual(d_red_batt.cooldown_sec, 180)

        r_calls: list[list[str]] = []
        ctrl_r = apply_duty_cycle_controls(
            SIM_SERIAL,
            d_red_hot,
            runner_fn=lambda cmd, _t: (r_calls.append(list(cmd)) or (0, "", "")),
        )
        self.assertEqual(ctrl_r["cooldown_sec"], 180)
        self.assertTrue(any("input keyevent 223" in " ".join(c) for c in r_calls))

    def test_ensure_device_awake_low_brightness_sets_stayon_brightness_and_zero_animations(self) -> None:
        calls: list[list[str]] = []

        def fake_adb(cmd: list[str], _t: int) -> tuple[int, str, str]:
            calls.append(list(cmd))
            if "get-state" in cmd:
                return 0, "device", ""
            return 0, "", ""

        res = ensure_device_awake_low_brightness(SIM_SERIAL, runner_fn=fake_adb, configure_display=True)
        self.assertTrue(res["ok"])
        self.assertTrue(res["awake_verified"])
        self.assertTrue(res["display_configured"])
        self.assertTrue(res["animations_disabled"])
        flat = [" ".join(c) for c in calls]
        self.assertTrue(any("input keyevent 224" in s for s in flat))
        self.assertTrue(any("wm dismiss-keyguard" in s for s in flat))
        self.assertTrue(any("svc power stayon usb" in s for s in flat))
        self.assertTrue(any("settings put system screen_brightness 1" in s for s in flat))
        self.assertTrue(any("settings put system accelerometer_rotation 0" in s for s in flat))
        self.assertTrue(any("settings put global window_animation_scale 0" in s for s in flat))
        self.assertTrue(any("settings put global transition_animation_scale 0" in s for s in flat))
        self.assertTrue(any("settings put global animator_duration_scale 0" in s for s in flat))

    def test_compressed_ui_dump_with_automatic_fallback(self) -> None:
        calls: list[list[str]] = []
        xml = f'<hierarchy><node package="{SIM_CUSTOMER_PKG}" text="Ready" clickable="true" bounds="[0,0][200,100]" /></hierarchy>'

        def fake_fallback(cmd: list[str], _t: int) -> tuple[int, str, str]:
            calls.append(list(cmd))
            joined = " ".join(cmd)
            if "uiautomator dump --compressed" in joined:
                return 1, "", "Unknown option: --compressed"
            if "uiautomator dump /sdcard/gootester_ui.xml" in joined:
                return 0, "UI hierchary dumped to: /sdcard/gootester_ui.xml", ""
            if "cat /sdcard/gootester_ui.xml" in joined:
                return 0, xml, ""
            return 0, "", ""

        nodes, status = dump_ui_nodes(SIM_SERIAL, compressed=True, runner_fn=fake_fallback)
        self.assertEqual(status, "ok")
        self.assertEqual(len(nodes), 1)
        self.assertEqual(nodes[0]["text"], "Ready")
        self.assertTrue(any("--compressed" in c for c in calls))
        self.assertTrue(any("uiautomator dump /sdcard/gootester_ui.xml" in " ".join(c) for c in calls))

    def test_compound_vitals_single_roundtrip_and_fallback(self) -> None:
        calls: list[list[str]] = []

        def fake_compound(cmd: list[str], _t: int) -> tuple[int, str, str]:
            calls.append(list(cmd))
            out = (
                "===GT_V12D_MEMINFO===\n"
                "TOTAL PSS:   102400\n"
                "===GT_V12D_GFXINFO===\n"
                "Total frames rendered: 100\n"
                "Janky frames: 4 (4.00%)\n"
                "===GT_V12D_LOGCAT===\n"
                "===GT_V12D_LOGCAT_RC:0===\n"
            )
            return 0, out, ""

        vitals = collect_app_vitals_compound(SIM_SERIAL, SIM_CUSTOMER_PKG, runner_fn=fake_compound)
        self.assertEqual(len(calls), 1)  # Single ADB round-trip!
        self.assertEqual(vitals["probe_mode"], "compound")
        self.assertEqual(vitals["ram_pss_mb"], 100.0)
        self.assertEqual(vitals["ram_status"], "measured")
        self.assertEqual(vitals["jank_pct"], 4.0)
        self.assertEqual(vitals["jank_status"], "measured")
        self.assertEqual(vitals["crash_count"], 0)
        self.assertEqual(vitals["anr_count"], 0)

        # Fallback to sequential when mock returns no markers
        fb_calls: list[list[str]] = []

        def fake_seq(cmd: list[str], _t: int) -> tuple[int, str, str]:
            fb_calls.append(list(cmd))
            sub = " ".join(cmd[3:])
            if sub == f"shell dumpsys meminfo {SIM_CUSTOMER_PKG}":
                return 0, "TOTAL PSS: 65536", ""
            if sub == f"shell dumpsys gfxinfo {SIM_CUSTOMER_PKG}":
                return 0, "Total frames rendered: 50\nJanky frames: 1 (2.00%)", ""
            if "logcat -d -b crash" in sub and "===GT_V12D_MEMINFO===" not in sub:
                return 0, "", ""
            return 0, "", ""

        vitals_fb = collect_app_vitals_compound(SIM_SERIAL, SIM_CUSTOMER_PKG, runner_fn=fake_seq)
        self.assertEqual(vitals_fb["probe_mode"], "sequential_fallback")
        self.assertEqual(vitals_fb["ram_pss_mb"], 64.0)
        self.assertEqual(vitals_fb["jank_pct"], 2.0)

    def test_runner_integrates_ram_governor_wake_before_am_start_and_leak_detection(self) -> None:
        calls: list[list[str]] = []
        active = {"id": "qa_acct_01", "ident_idx": 0}
        pss_by_identity = {"qa_acct_01": 100 * 1024, "qa_acct_02": 160 * 1024}  # +60 MB delta > 45 MB!

        def fake_adb(cmd: list[str], _t: int) -> tuple[int, str, str]:
            calls.append(list(cmd))
            sub = " ".join(cmd[3:])
            if cmd[:3] == ["adb", "devices", "-l"]:
                return 0, f"List of devices attached\n{SIM_SERIAL} device model:P780\n", ""
            if "get-state" in sub:
                return 0, "device", ""
            if "ro.product.model" in sub:
                return 0, "TINNO P780", ""
            if "ro.build.version.release" in sub:
                return 0, "11", ""
            if "ro.build.version.sdk" in sub:
                return 0, "30", ""
            if "dumpsys battery" in sub:
                return 0, "  level: 80\n  temperature: 350", ""
            if "df -k /data" in sub:
                return 0, "Filesystem 1K-blocks Used Available Use% Mounted on\n/dev/dm-0 90000000 10000000 80000000 11% /data", ""
            if "dumpsys connectivity" in sub:
                return 0, "WIFI state: CONNECTED/CONNECTED VALIDATED", ""
            if "pm path" in sub:
                return 0, f"package:/data/app/{SIM_CUSTOMER_PKG}/base.apk", ""
            if "dumpsys package" in sub:
                return 0, "versionCode=7\nversionName=1.0.7", ""
            if "cat /proc/meminfo" in sub:
                return 0, make_proc_meminfo(mem_avail_kb=880 * 1024), ""
            if "resolve-activity" in sub:
                return 0, f"{SIM_CUSTOMER_PKG}/.MainActivity", ""
            if "am start -W" in sub and "--es" in cmd:
                idx = cmd.index("--es")
                active["id"] = cmd[idx + 2]
                return 0, "Status: ok", ""
            if "dumpsys window" in sub:
                return 0, f"mCurrentFocus=Window{{1 u0 {SIM_CUSTOMER_PKG}/.MainActivity}}", ""
            if "pidof" in sub:
                return 0, "5100", ""
            if "uiautomator dump" in sub:
                return 0, "UI hierchary dumped", ""
            if "cat /sdcard/gootester_ui.xml" in sub:
                return (
                    0,
                    f'<hierarchy><node package="{SIM_CUSTOMER_PKG}" content-desc="qa_identity:{active["id"]}" bounds="[0,0][200,100]" /></hierarchy>',
                    "",
                )
            if "===GT_V12D_MEMINFO===" in sub:
                pss_kb = pss_by_identity.get(active["id"], 100 * 1024)
                return (
                    0,
                    f"===GT_V12D_MEMINFO===\nTOTAL PSS: {pss_kb}\n===GT_V12D_GFXINFO===\nTotal frames rendered: 60\nJanky frames: 1 (1.67%)\n===GT_V12D_LOGCAT===\n===GT_V12D_LOGCAT_RC:0===",
                    "",
                )
            if "dumpsys meminfo" in sub:
                return 0, f"TOTAL PSS: {pss_by_identity.get(active['id'], 100 * 1024)}", ""
            if "logcat -d -t" in sub:
                return 0, f"I ActivityManager: Displayed {SIM_CUSTOMER_PKG}/.MainActivity", ""
            return 0, "", ""

        gov = P780RamGovernor(deep_maintenance_interval=50)
        inv = [
            ApprovedIdentity(id="qa_acct_01", enabled=True),
            ApprovedIdentity(id="qa_acct_02", enabled=True),
        ]
        res = run_v12c_qa_job(
            job_id="job_wp1_e2e",
            serial=SIM_SERIAL,
            package_name=SIM_CUSTOMER_PKG,
            inventory=inv,
            expected_version_code=7,
            authorized_packages=[SIM_CUSTOMER_PKG],
            allow_app_data_isolation=False,
            runner_fn=fake_adb,
            sleep_fn=lambda _s: None,
            identity_switch_fn=default_qa_intent_identity_switcher,
            lease_lock=LocalDeviceLeaseLock(),
            ram_governor=gov,
            use_compound_vitals=True,
        )
        self.assertTrue(res["ok"])
        self.assertFalse(res["updates_human_tester_count"])
        self.assertEqual(res["duty_cycle"]["zone"], "GREEN")
        self.assertIn("SESSION_MEMORY_LEAK_DETECTED", res["ram_telemetry"]["flags"])
        self.assertEqual(len(res["ram_telemetry"]["inter_identity_cleanups"]), 2)
        self.assertTrue(res["ram_telemetry"]["inter_identity_cleanups"][1]["forced_stop"])
        self.assertIsNotNone(res["ram_telemetry"]["inter_app_hygiene"])
        # Verify wake (`keyevent 224`) occurred before every `am start -W`
        flat = [" ".join(c) for c in calls]
        am_indices = [i for i, s in enumerate(flat) if "am start -W" in s]
        self.assertEqual(len(am_indices), 2)
        for am_idx in am_indices:
            preceding = flat[max(0, am_idx - 5) : am_idx]
            self.assertTrue(any("input keyevent 224" in s for s in preceding))


if __name__ == "__main__":
    unittest.main()
