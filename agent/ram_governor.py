"""
agent/ram_governor.py — TINNO P780 Quantitative RAM Governor, 3-Tier Memory Hygiene & 24/7 Duty-Cycle Supervisor (V12-D)
------------------------------------------------------------------------------------------------------------------------
Calibrated from physical `TINNO P780` (Snapdragon 480, Android 11 / SDK 30, 3,557,496 kB physical RAM = 3,474.1 MB):
- Parses `/proc/meminfo` and `dumpsys meminfo` into `DeviceMemorySnapshot` with phase budgets,
  `pressure_state` (`healthy` / `warning` / `critical_reclaim_required`), and risk/leak flags.
- Enforces 3-tier memory hygiene:
  * Tier 1 (`run_inter_identity_cleanup`): tracks `session_leak_delta_mb` across account switches;
    runs compound `pm clear <aut_pkg>` + runtime permission re-grant ONLY for isolated non-protected
    customer AUTs, or `am force-stop <aut_pkg>` if PSS delta > 45.0 MB.
  * Tier 2 (`run_inter_app_hygiene`): `am force-stop <aut_pkg>`, `am kill-all`, cleans `/sdcard/gt_*`,
    and verifies `MemAvailable >= 600.0 MB` (triggers emergency reclaim if below floor).
  * Tier 3 (`run_deep_anti_leak_maintenance`, every 50 apps or on critical memory): enforces
    `max_cached_processes=8`, `max_phantom_processes=16`, `pm trim-caches 4G`, kills hung `uiautomator`,
    and checks `system_server` PSS (>320 MB) & `SUnreclaim` (>480 MB) long-term drift.
- Supervises 24/7 thermal/battery duty cycles (`GREEN` / `YELLOW` / `RED`) and low-brightness stay-awake display.
- NEVER wipes or uninstalls any package in `PROTECTED_RESIDENT_PACKAGES`.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable, Iterable, Optional, Sequence

from agent.adb_core import (
    MEMINFO_PSS_RE,
    MEMINFO_TOTAL_RE,
    RunnerFn,
    SleepFn,
    disable_device_doze,
    ensure_device_awake_low_brightness,
    is_keyguard_locked,
    is_protected_resident_package,
    is_valid_android_package,
    safe_adb_exec,
)

# ---------------------------------------------------------------------------
# Quantitative P780 RAM Budget Constants (calibrated on physical TINNO P780)
# ---------------------------------------------------------------------------

P780_TOTAL_RAM_MB = 3474.1
MIN_MEM_AVAILABLE_MB = 600.0
TARGET_MEM_AVAILABLE_MB = 764.0
MAX_AUT_STANDARD_PSS_MB = 350.0
MAX_AUT_LARGE_HEAP_PSS_MB = 550.0
MAX_SYSTEM_SERVER_PSS_MB = 320.0
MAX_SLAB_UNRECLAIM_MB = 480.0
TARGET_MAX_CACHED_PROCESSES = 8
TARGET_MAX_PHANTOM_PROCESSES = 16
SESSION_LEAK_DELTA_WARN_MB = 45.0
DEEP_MAINTENANCE_APP_INTERVAL = 50

# 24/7 Thermal & Battery Duty-Cycle Thresholds
THERMAL_GREEN_MAX_C = 39.0
THERMAL_YELLOW_MAX_C = 41.5
THERMAL_RED_MIN_C = 42.5
BATTERY_GREEN_MIN_PCT = 30
BATTERY_RED_MIN_PCT = 15
YELLOW_INTER_APP_PAUSE_SEC = 3.0
RED_COOLDOWN_SEC = 180

P780_PHASE_RAM_BUDGET_MB: dict[str, Any] = {
    "total_physical_mb": P780_TOTAL_RAM_MB,
    "kernel_slab_native_mb": 1050.0,
    "system_server_ui_mb": 520.0,
    "gms_ime_mb": 360.0,
    "zram_physical_mb": 180.0,
    "cached_pool_mb": 160.0,
    "test_tools_mb": 90.0,
    "aut_standard_pss_mb": MAX_AUT_STANDARD_PSS_MB,
    "aut_large_heap_pss_mb": MAX_AUT_LARGE_HEAP_PSS_MB,
    "target_mem_available_mb": TARGET_MEM_AVAILABLE_MB,
    "min_mem_available_mb": MIN_MEM_AVAILABLE_MB,
    "max_system_server_pss_mb": MAX_SYSTEM_SERVER_PSS_MB,
    "max_slab_unreclaim_mb": MAX_SLAB_UNRECLAIM_MB,
    "max_cached_processes": TARGET_MAX_CACHED_PROCESSES,
    "max_phantom_processes": TARGET_MAX_PHANTOM_PROCESSES,
}

DEFAULT_SAFE_RUNTIME_PERMISSIONS: tuple[str, ...] = (
    "android.permission.CAMERA",
    "android.permission.RECORD_AUDIO",
    "android.permission.ACCESS_FINE_LOCATION",
    "android.permission.ACCESS_COARSE_LOCATION",
    "android.permission.READ_EXTERNAL_STORAGE",
)

SAFE_RUNTIME_PERMISSION_RE = re.compile(r"^android\.permission\.[A-Z0-9_]{3,64}$")
DISALLOWED_AUTO_GRANT_PERMISSIONS = frozenset(
    {
        "android.permission.SYSTEM_ALERT_WINDOW",
        "android.permission.REQUEST_INSTALL_PACKAGES",
        "android.permission.WRITE_SETTINGS",
        "android.permission.BIND_ACCESSIBILITY_SERVICE",
        "android.permission.BIND_DEVICE_ADMIN",
        "android.permission.WRITE_SECURE_SETTINGS",
    }
)

PROC_MEMINFO_LINE_RE = re.compile(r"^([A-Za-z0-9_()]+):\s*(\d+)\s*(kB)?", re.MULTILINE)
DUMPSYS_SYSTEM_SERVER_RE = re.compile(
    r"^\s*([\d,]+)\s*K:\s*system(?:\s*\(pid|\s*$)",
    re.MULTILINE | re.IGNORECASE,
)
DUMPSYS_CACHED_OOM_RE = re.compile(
    r"^\s*([\d,]+)\s*K:\s*Cached\b",
    re.MULTILINE | re.IGNORECASE,
)


def _utc_iso(observed_at: Optional[str] = None) -> str:
    if observed_at:
        return observed_at
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _kb_to_mb(kb_value: Optional[int]) -> Optional[float]:
    if kb_value is None or kb_value < 0:
        return None
    return round(kb_value / 1024.0, 2)


def parse_proc_meminfo(raw_text: str) -> dict[str, Optional[float]]:
    """
    Parse `/proc/meminfo` fields (`MemTotal`, `MemFree`, `MemAvailable`, `Cached`,
    `SwapTotal`, `SwapFree`, `Slab`, `SUnreclaim`) into MB (rounded to 2 decimals).
    Unmeasured fields stay `None` (never fabricated zeros).
    """
    fields_kb: dict[str, int] = {}
    if raw_text and isinstance(raw_text, str):
        for match in PROC_MEMINFO_LINE_RE.finditer(raw_text):
            key = match.group(1)
            try:
                fields_kb[key] = int(match.group(2))
            except ValueError:
                continue

    mem_total_mb = _kb_to_mb(fields_kb.get("MemTotal"))
    mem_free_mb = _kb_to_mb(fields_kb.get("MemFree"))
    mem_available_mb = _kb_to_mb(fields_kb.get("MemAvailable"))
    cached_mb = _kb_to_mb(fields_kb.get("Cached"))
    swap_total_mb = _kb_to_mb(fields_kb.get("SwapTotal"))
    swap_free_mb = _kb_to_mb(fields_kb.get("SwapFree"))
    slab_mb = _kb_to_mb(fields_kb.get("Slab"))
    slab_unreclaim_mb = _kb_to_mb(fields_kb.get("SUnreclaim"))

    swap_used_mb: Optional[float] = None
    if swap_total_mb is not None and swap_free_mb is not None:
        swap_used_mb = round(max(0.0, swap_total_mb - swap_free_mb), 2)

    return {
        "mem_total_mb": mem_total_mb,
        "mem_free_mb": mem_free_mb,
        "mem_available_mb": mem_available_mb,
        "cached_mb": cached_mb,
        "swap_total_mb": swap_total_mb,
        "swap_free_mb": swap_free_mb,
        "swap_used_mb": swap_used_mb,
        "slab_mb": slab_mb,
        "slab_unreclaim_mb": slab_unreclaim_mb,
    }


def parse_dumpsys_meminfo(
    raw_text: str,
    *,
    aut_package: Optional[str] = None,
    aut_dumpsys_text: Optional[str] = None,
) -> dict[str, Optional[float]]:
    """
    Parse global `dumpsys meminfo` (and optional package-scoped `dumpsys meminfo <pkg>`)
    for `system_server_pss_mb`, `cached_processes_pss_mb`, and `aut_pss_mb`.
    """
    system_server_pss_mb: Optional[float] = None
    cached_processes_pss_mb: Optional[float] = None
    aut_pss_mb: Optional[float] = None

    if raw_text and isinstance(raw_text, str):
        m_sys = DUMPSYS_SYSTEM_SERVER_RE.search(raw_text)
        if m_sys:
            kb = int(m_sys.group(1).replace(",", ""))
            system_server_pss_mb = _kb_to_mb(kb)

        m_cached = DUMPSYS_CACHED_OOM_RE.search(raw_text)
        if m_cached:
            kb = int(m_cached.group(1).replace(",", ""))
            cached_processes_pss_mb = _kb_to_mb(kb)

        if aut_package and is_valid_android_package(aut_package):
            pkg_re = re.compile(
                rf"^\s*([\d,]+)\s*K:\s*{re.escape(aut_package)}(?:\s|\(|$)",
                re.MULTILINE,
            )
            m_pkg = pkg_re.search(raw_text)
            if m_pkg:
                kb = int(m_pkg.group(1).replace(",", ""))
                aut_pss_mb = _kb_to_mb(kb)

    if aut_dumpsys_text and isinstance(aut_dumpsys_text, str) and "no process found" not in aut_dumpsys_text.lower():
        m_pss = MEMINFO_PSS_RE.search(aut_dumpsys_text) or MEMINFO_TOTAL_RE.search(aut_dumpsys_text)
        if m_pss:
            aut_pss_mb = _kb_to_mb(int(m_pss.group(1)))

    return {
        "system_server_pss_mb": system_server_pss_mb,
        "cached_processes_pss_mb": cached_processes_pss_mb,
        "aut_pss_mb": aut_pss_mb,
    }


@dataclass(frozen=True)
class DeviceMemorySnapshot:
    """Quantitative P780 memory snapshot with phase budgets, pressure classification, and risk flags."""

    mem_total_mb: Optional[float]
    mem_free_mb: Optional[float]
    mem_available_mb: Optional[float]
    cached_mb: Optional[float]
    swap_total_mb: Optional[float]
    swap_free_mb: Optional[float]
    swap_used_mb: Optional[float]
    slab_mb: Optional[float]
    slab_unreclaim_mb: Optional[float]
    system_server_pss_mb: Optional[float]
    cached_processes_pss_mb: Optional[float]
    aut_package: Optional[str]
    aut_pss_mb: Optional[float]
    session_leak_delta_mb: Optional[float]
    pressure_state: str  # "healthy" | "warning" | "critical_reclaim_required" | "unknown"
    flags: tuple[str, ...] = ()
    phase_budget: dict[str, Any] = field(default_factory=dict)
    observed_at: str = ""

    def to_dict(self) -> dict[str, Any]:
        return {
            "mem_total_mb": self.mem_total_mb,
            "mem_free_mb": self.mem_free_mb,
            "mem_available_mb": self.mem_available_mb,
            "cached_mb": self.cached_mb,
            "swap_total_mb": self.swap_total_mb,
            "swap_free_mb": self.swap_free_mb,
            "swap_used_mb": self.swap_used_mb,
            "slab_mb": self.slab_mb,
            "slab_unreclaim_mb": self.slab_unreclaim_mb,
            "system_server_pss_mb": self.system_server_pss_mb,
            "cached_processes_pss_mb": self.cached_processes_pss_mb,
            "aut_package": self.aut_package,
            "aut_pss_mb": self.aut_pss_mb,
            "session_leak_delta_mb": self.session_leak_delta_mb,
            "pressure_state": self.pressure_state,
            "flags": list(self.flags),
            "phase_budget": dict(self.phase_budget),
            "observed_at": self.observed_at,
        }


def build_device_memory_snapshot(
    proc_meminfo_text: str,
    dumpsys_meminfo_text: str = "",
    *,
    aut_package: Optional[str] = None,
    aut_dumpsys_text: str = "",
    session_leak_delta_mb: Optional[float] = None,
    observed_at: Optional[str] = None,
) -> DeviceMemorySnapshot:
    """
    Build a `DeviceMemorySnapshot` from raw `/proc/meminfo` and `dumpsys meminfo` text,
    evaluating quantitative P780 phase budgets, pressure state, and memory risk/leak flags.
    """
    pm = parse_proc_meminfo(proc_meminfo_text)
    dm = parse_dumpsys_meminfo(
        dumpsys_meminfo_text,
        aut_package=aut_package,
        aut_dumpsys_text=aut_dumpsys_text,
    )

    mem_avail = pm["mem_available_mb"]
    slab_unreclaim = pm["slab_unreclaim_mb"]
    sys_pss = dm["system_server_pss_mb"]
    aut_pss = dm["aut_pss_mb"]
    swap_free = pm["swap_free_mb"]
    swap_total = pm["swap_total_mb"]

    flags: list[str] = []
    pressure_state = "unknown"

    if mem_avail is not None:
        if mem_avail < MIN_MEM_AVAILABLE_MB:
            pressure_state = "critical_reclaim_required"
            flags.append("HIGH_MEMORY_PRESSURE_RISK")
        elif mem_avail < TARGET_MEM_AVAILABLE_MB:
            pressure_state = "warning"
        else:
            pressure_state = "healthy"

    if aut_pss is not None:
        if aut_pss > MAX_AUT_LARGE_HEAP_PSS_MB:
            if "HIGH_MEMORY_PRESSURE_RISK" not in flags:
                flags.append("HIGH_MEMORY_PRESSURE_RISK")
            if pressure_state in ("healthy", "unknown"):
                pressure_state = "warning"
        elif aut_pss > MAX_AUT_STANDARD_PSS_MB:
            flags.append("AUT_EXCEEDS_STANDARD_BUDGET")

    if session_leak_delta_mb is not None and session_leak_delta_mb > SESSION_LEAK_DELTA_WARN_MB:
        flags.append("SESSION_MEMORY_LEAK_DETECTED")
        if pressure_state in ("healthy", "unknown"):
            pressure_state = "warning"

    if sys_pss is not None and sys_pss > MAX_SYSTEM_SERVER_PSS_MB:
        flags.append("SYSTEM_SERVER_DRIFT_WARN")
        if pressure_state in ("healthy", "unknown"):
            pressure_state = "warning"

    if slab_unreclaim is not None and slab_unreclaim > MAX_SLAB_UNRECLAIM_MB:
        flags.append("SLAB_UNRECLAIM_DRIFT_WARN")
        if pressure_state in ("healthy", "unknown"):
            pressure_state = "warning"

    if swap_total is not None and swap_total > 0 and swap_free is not None and swap_free < 600.0:
        flags.append("ZRAM_LOW_HEADROOM_WARN")
        if pressure_state == "healthy":
            pressure_state = "warning"

    phase_budget = {
        **P780_PHASE_RAM_BUDGET_MB,
        "observed_mem_total_mb": pm["mem_total_mb"],
        "observed_mem_available_mb": mem_avail,
        "headroom_above_floor_mb": (
            round(mem_avail - MIN_MEM_AVAILABLE_MB, 2) if mem_avail is not None else None
        ),
        "headroom_vs_target_mb": (
            round(mem_avail - TARGET_MEM_AVAILABLE_MB, 2) if mem_avail is not None else None
        ),
        "aut_standard_headroom_mb": (
            round(MAX_AUT_STANDARD_PSS_MB - aut_pss, 2) if aut_pss is not None else None
        ),
        "aut_large_heap_headroom_mb": (
            round(MAX_AUT_LARGE_HEAP_PSS_MB - aut_pss, 2) if aut_pss is not None else None
        ),
    }

    return DeviceMemorySnapshot(
        mem_total_mb=pm["mem_total_mb"],
        mem_free_mb=pm["mem_free_mb"],
        mem_available_mb=mem_avail,
        cached_mb=pm["cached_mb"],
        swap_total_mb=swap_total,
        swap_free_mb=swap_free,
        swap_used_mb=pm["swap_used_mb"],
        slab_mb=pm["slab_mb"],
        slab_unreclaim_mb=slab_unreclaim,
        system_server_pss_mb=sys_pss,
        cached_processes_pss_mb=dm["cached_processes_pss_mb"],
        aut_package=aut_package,
        aut_pss_mb=aut_pss,
        session_leak_delta_mb=session_leak_delta_mb,
        pressure_state=pressure_state,
        flags=tuple(flags),
        phase_budget=phase_budget,
        observed_at=_utc_iso(observed_at),
    )


def collect_device_memory_snapshot(
    serial: str,
    *,
    aut_package: Optional[str] = None,
    include_dumpsys_summary: bool = True,
    session_leak_delta_mb: Optional[float] = None,
    runner_fn: Optional[RunnerFn] = None,
    observed_at: Optional[str] = None,
) -> DeviceMemorySnapshot:
    """Read `/proc/meminfo` and optionally `dumpsys meminfo` from device via ADB."""
    rc_proc, proc_out, _ = safe_adb_exec(
        serial, "shell", "cat", "/proc/meminfo", timeout=8, runner_fn=runner_fn
    )
    proc_text = proc_out if rc_proc == 0 else ""

    dumpsys_text = ""
    if include_dumpsys_summary:
        rc_dm, dm_out, _ = safe_adb_exec(
            serial, "shell", "dumpsys", "meminfo", timeout=12, runner_fn=runner_fn
        )
        if rc_dm == 0:
            dumpsys_text = dm_out

    aut_dm_text = ""
    if aut_package and is_valid_android_package(aut_package):
        rc_aut, aut_out, _ = safe_adb_exec(
            serial, "shell", "dumpsys", "meminfo", aut_package, timeout=10, runner_fn=runner_fn
        )
        if rc_aut == 0:
            aut_dm_text = aut_out

    return build_device_memory_snapshot(
        proc_text,
        dumpsys_text,
        aut_package=aut_package,
        aut_dumpsys_text=aut_dm_text,
        session_leak_delta_mb=session_leak_delta_mb,
        observed_at=observed_at,
    )


# ---------------------------------------------------------------------------
# 3-Tier Memory Hygiene
# ---------------------------------------------------------------------------


def _filter_safe_runtime_permissions(permissions: Optional[Iterable[str]]) -> list[str]:
    clean: list[str] = []
    seen: set[str] = set()
    for perm in permissions or []:
        p = str(perm).strip()
        if (
            p
            and p not in seen
            and p not in DISALLOWED_AUTO_GRANT_PERMISSIONS
            and SAFE_RUNTIME_PERMISSION_RE.match(p)
        ):
            seen.add(p)
            clean.append(p)
    return clean


def run_inter_identity_cleanup(
    serial: str,
    aut_package: str,
    *,
    previous_pss_mb: Optional[float] = None,
    current_pss_mb: Optional[float] = None,
    allow_app_data_isolation: bool = False,
    authorized_packages: Optional[Iterable[str]] = None,
    runtime_permissions: Optional[Sequence[str]] = None,
    runner_fn: Optional[RunnerFn] = None,
) -> dict[str, Any]:
    """
    Tier 1 — Inter-Identity Cleanup (between account switches on the same app):
    - Tracks `session_leak_delta_mb` across account switches; raises `SESSION_MEMORY_LEAK_DETECTED`
      if `session_leak_delta_mb > SESSION_LEAK_DELTA_WARN_MB` (45.0 MB).
    - For isolated non-protected customer AUTs (`allow_app_data_isolation=True` and NOT in
      `PROTECTED_RESIDENT_PACKAGES`), runs compound `pm clear <aut_pkg>` + runtime permission re-grant
      in one validated shell invocation.
    - NEVER runs `pm clear` on protected resident packages (`com.takolingo.app`, `com.android.*`, etc.).
    - If not clearing app data and `session_leak_delta_mb > 45.0 MB`, forces `am force-stop <aut_pkg>`.
    """
    if not is_valid_android_package(aut_package):
        return {
            "ok": False,
            "tier": "tier1_inter_identity",
            "aut_package": aut_package,
            "session_leak_delta_mb": None,
            "leak_detected": False,
            "flags": [],
            "data_cleared": False,
            "permissions_regranted": [],
            "forced_stop": False,
            "pm_clear_skipped_reason": "invalid_package",
        }

    session_leak_delta_mb: Optional[float] = None
    if previous_pss_mb is not None and current_pss_mb is not None:
        session_leak_delta_mb = round(float(current_pss_mb) - float(previous_pss_mb), 2)

    leak_detected = (
        session_leak_delta_mb is not None and session_leak_delta_mb > SESSION_LEAK_DELTA_WARN_MB
    )
    flags: list[str] = ["SESSION_MEMORY_LEAK_DETECTED"] if leak_detected else []
    if current_pss_mb is not None and current_pss_mb > MAX_AUT_LARGE_HEAP_PSS_MB:
        flags.append("HIGH_MEMORY_PRESSURE_RISK")

    protected = is_protected_resident_package(aut_package)
    auth_set = set(authorized_packages) if authorized_packages is not None else None
    is_authorized = auth_set is None or aut_package in auth_set

    data_cleared = False
    permissions_regranted: list[str] = []
    forced_stop = False
    pm_clear_skipped_reason: Optional[str] = None
    ok = True

    if allow_app_data_isolation:
        if protected:
            pm_clear_skipped_reason = "protected_resident_package"
        elif not is_authorized:
            pm_clear_skipped_reason = "unauthorized_package"
        else:
            safe_perms = _filter_safe_runtime_permissions(
                DEFAULT_SAFE_RUNTIME_PERMISSIONS if runtime_permissions is None else runtime_permissions
            )
            if safe_perms:
                # Validated single-round-trip compound `pm clear` + runtime `pm grant` via centralized `safe_adb_exec`
                grant_clauses = " && ".join(
                    f"(pm grant {aut_package} {perm} >/dev/null 2>&1 || true)" for perm in safe_perms
                )
                compound_cmd = f"pm clear {aut_package} && {grant_clauses}"
                rc_clear, out_clear, _ = safe_adb_exec(
                    serial,
                    "shell",
                    compound_cmd,
                    timeout=12,
                    runner_fn=runner_fn,
                    allow_app_data_isolation=True,
                    authorized_packages=[aut_package],
                )
            else:
                rc_clear, out_clear, _ = safe_adb_exec(
                    serial,
                    "shell",
                    "pm",
                    "clear",
                    aut_package,
                    timeout=10,
                    runner_fn=runner_fn,
                    allow_app_data_isolation=True,
                    authorized_packages=[aut_package],
                )
            if rc_clear == 0 and "failed" not in out_clear.lower():
                data_cleared = True
                permissions_regranted = safe_perms
            else:
                ok = False
                pm_clear_skipped_reason = f"pm_clear_rc_{rc_clear}"
    else:
        pm_clear_skipped_reason = "isolation_disabled"

    # If we didn't clear data (which already kills process), force-stop on memory leak delta > 45 MB
    if not data_cleared and leak_detected:
        rc_stop, _, _ = safe_adb_exec(
            serial, "shell", "am", "force-stop", aut_package, timeout=8, runner_fn=runner_fn
        )
        forced_stop = rc_stop == 0
        if rc_stop != 0:
            ok = False

    return {
        "ok": ok,
        "tier": "tier1_inter_identity",
        "aut_package": aut_package,
        "protected_package": protected,
        "session_leak_delta_mb": session_leak_delta_mb,
        "leak_detected": leak_detected,
        "flags": flags,
        "data_cleared": data_cleared,
        "permissions_regranted": permissions_regranted,
        "forced_stop": forced_stop,
        "pm_clear_skipped_reason": pm_clear_skipped_reason,
    }


def run_inter_app_hygiene(
    serial: str,
    aut_package: Optional[str] = None,
    *,
    min_mem_available_mb: float = MIN_MEM_AVAILABLE_MB,
    runner_fn: Optional[RunnerFn] = None,
) -> dict[str, Any]:
    """
    Tier 2 — Inter-App Hygiene Sweep (between customer apps):
    - `am force-stop <aut_pkg>` (when valid `aut_package` supplied)
    - `am kill-all`
    - Cleans temporary `/sdcard/gt_*` files non-recursively
    - Verifies `MemAvailable >= 600.0 MB`; runs emergency reclaim (`pm trim-caches 4G`,
      `pkill -f uiautomator`, second `am kill-all`) if below floor.
    """
    actions_executed: list[str] = []

    if aut_package and is_valid_android_package(aut_package):
        rc_stop, _, _ = safe_adb_exec(
            serial, "shell", "am", "force-stop", aut_package, timeout=8, runner_fn=runner_fn
        )
        actions_executed.append(f"am_force_stop:{aut_package}:rc={rc_stop}")

    rc_kill, _, _ = safe_adb_exec(
        serial, "shell", "am", "kill-all", timeout=8, runner_fn=runner_fn
    )
    actions_executed.append(f"am_kill_all:rc={rc_kill}")

    doze_ok = disable_device_doze(serial, runner_fn=runner_fn)
    actions_executed.append(f"disable_device_doze:ok={doze_ok}")

    # Safe non-recursive cleanup of temporary `/sdcard/gt_*` artifacts (never `rm -rf`!)
    rc_clean, _, _ = safe_adb_exec(
        serial,
        "shell",
        "find",
        "/sdcard",
        "-maxdepth",
        "1",
        "-name",
        "gt_*",
        "-type",
        "f",
        "-delete",
        timeout=8,
        runner_fn=runner_fn,
    )
    actions_executed.append(f"clean_sdcard_gt_tmp:rc={rc_clean}")

    before_snap = collect_device_memory_snapshot(
        serial, include_dumpsys_summary=False, runner_fn=runner_fn
    )
    mem_before = before_snap.mem_available_mb
    emergency_reclaim_triggered = False
    after_snap = before_snap

    if mem_before is not None and mem_before < min_mem_available_mb:
        emergency_reclaim_triggered = True
        rc_ui, _, _ = safe_adb_exec(
            serial, "shell", "pkill", "-f", "uiautomator", timeout=6, runner_fn=runner_fn
        )
        actions_executed.append(f"emergency_pkill_uiautomator:rc={rc_ui}")
        rc_trim, _, _ = safe_adb_exec(
            serial, "shell", "pm", "trim-caches", "4G", timeout=12, runner_fn=runner_fn
        )
        actions_executed.append(f"emergency_pm_trim_caches:rc={rc_trim}")
        rc_kill2, _, _ = safe_adb_exec(
            serial, "shell", "am", "kill-all", timeout=8, runner_fn=runner_fn
        )
        actions_executed.append(f"emergency_am_kill_all:rc={rc_kill2}")

        after_snap = collect_device_memory_snapshot(
            serial, include_dumpsys_summary=False, runner_fn=runner_fn
        )

    mem_after = after_snap.mem_available_mb
    mem_ok = mem_after is None or mem_after >= min_mem_available_mb

    return {
        "ok": mem_ok,
        "tier": "tier2_inter_app",
        "aut_package": aut_package,
        "actions_executed": actions_executed,
        "emergency_reclaim_triggered": emergency_reclaim_triggered,
        "mem_available_before_mb": mem_before,
        "mem_available_after_mb": mem_after,
        "min_mem_available_mb": min_mem_available_mb,
        "pressure_state": after_snap.pressure_state,
        "flags": list(after_snap.flags),
    }


def run_deep_anti_leak_maintenance(
    serial: str,
    *,
    max_cached_processes: int = TARGET_MAX_CACHED_PROCESSES,
    max_phantom_processes: int = TARGET_MAX_PHANTOM_PROCESSES,
    runner_fn: Optional[RunnerFn] = None,
) -> dict[str, Any]:
    """
    Tier 3 — Deep Anti-Leak Maintenance (every 50 apps or on critical memory pressure):
    - Sets `cmd device_config put activity_manager max_cached_processes 8`
      & `max_phantom_processes 16` (countering GMS phenotype resets on P780).
    - Runs `pm trim-caches 4G`.
    - Kills hung `uiautomator` processes.
    - Collects full memory snapshot and checks `system_server` PSS (>320 MB) &
      `SUnreclaim` (>480 MB) long-term leak drift.
    """
    max_cached = max(4, min(32, int(max_cached_processes)))
    max_phantom = max(8, min(64, int(max_phantom_processes)))
    actions_executed: list[str] = []

    rc_c, _, _ = safe_adb_exec(
        serial,
        "shell",
        "cmd",
        "device_config",
        "put",
        "activity_manager",
        "max_cached_processes",
        str(max_cached),
        timeout=8,
        runner_fn=runner_fn,
    )
    actions_executed.append(f"device_config_max_cached_processes={max_cached}:rc={rc_c}")

    rc_p, _, _ = safe_adb_exec(
        serial,
        "shell",
        "cmd",
        "device_config",
        "put",
        "activity_manager",
        "max_phantom_processes",
        str(max_phantom),
        timeout=8,
        runner_fn=runner_fn,
    )
    actions_executed.append(f"device_config_max_phantom_processes={max_phantom}:rc={rc_p}")

    rc_trim, _, _ = safe_adb_exec(
        serial, "shell", "pm", "trim-caches", "4G", timeout=15, runner_fn=runner_fn
    )
    actions_executed.append(f"pm_trim_caches_4G:rc={rc_trim}")

    rc_ui, _, _ = safe_adb_exec(
        serial, "shell", "pkill", "-f", "uiautomator", timeout=6, runner_fn=runner_fn
    )
    actions_executed.append(f"pkill_uiautomator:rc={rc_ui}")

    rc_kill, _, _ = safe_adb_exec(
        serial, "shell", "am", "kill-all", timeout=8, runner_fn=runner_fn
    )
    actions_executed.append(f"am_kill_all:rc={rc_kill}")

    doze_ok = disable_device_doze(serial, runner_fn=runner_fn)
    actions_executed.append(f"disable_device_doze:ok={doze_ok}")

    snapshot = collect_device_memory_snapshot(
        serial, include_dumpsys_summary=True, runner_fn=runner_fn
    )

    drift_warnings: list[str] = []
    if (
        snapshot.system_server_pss_mb is not None
        and snapshot.system_server_pss_mb > MAX_SYSTEM_SERVER_PSS_MB
    ):
        drift_warnings.append(
            f"system_server_pss_drift({snapshot.system_server_pss_mb}MB>{MAX_SYSTEM_SERVER_PSS_MB}MB)"
        )
    if (
        snapshot.slab_unreclaim_mb is not None
        and snapshot.slab_unreclaim_mb > MAX_SLAB_UNRECLAIM_MB
    ):
        drift_warnings.append(
            f"slab_unreclaim_drift({snapshot.slab_unreclaim_mb}MB>{MAX_SLAB_UNRECLAIM_MB}MB)"
        )

    return {
        "ok": snapshot.pressure_state != "critical_reclaim_required",
        "tier": "tier3_deep_anti_leak",
        "max_cached_processes": max_cached,
        "max_phantom_processes": max_phantom,
        "actions_executed": actions_executed,
        "drift_detected": len(drift_warnings) > 0,
        "drift_warnings": drift_warnings,
        "maintenance_alert_required": len(drift_warnings) > 0
        or snapshot.pressure_state == "critical_reclaim_required",
        "snapshot": snapshot.to_dict(),
    }


# ---------------------------------------------------------------------------
# 24/7 Thermal & Battery Duty-Cycle Supervisor
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class DutyCycleDecision:
    """24/7 physical device thermal & battery duty-cycle decision."""

    zone: str  # "GREEN" | "YELLOW" | "RED"
    safe_to_run: bool
    reason_code: str
    allowed_lanes: tuple[str, ...]
    throttle_l2: bool
    inter_app_pause_sec: float
    disable_bg_dexopt: bool
    cooldown_sec: int
    thermal_c: Optional[float]
    battery_pct: Optional[int]
    detail: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "zone": self.zone,
            "safe_to_run": self.safe_to_run,
            "reason_code": self.reason_code,
            "allowed_lanes": list(self.allowed_lanes),
            "throttle_l2": self.throttle_l2,
            "inter_app_pause_sec": self.inter_app_pause_sec,
            "disable_bg_dexopt": self.disable_bg_dexopt,
            "cooldown_sec": self.cooldown_sec,
            "thermal_c": self.thermal_c,
            "battery_pct": self.battery_pct,
            "detail": self.detail,
        }


def classify_thermal_battery_duty_cycle(
    thermal_c: Optional[float],
    battery_pct: Optional[int],
) -> DutyCycleDecision:
    """
    Classify physical TINNO P780 operating zone:
    - `RED`: `thermal_c > 42.5°C` OR `battery_pct < 15%` -> `BLOCKED_UNSAFE_DEVICE_CONDITION` + 180s cooldown.
    - `YELLOW`: `39.0°C < thermal_c <= 42.5°C` (primary band 39.0–41.5°C, pre-red 41.5–42.5°C) OR
      `15% <= battery_pct < 30%` -> throttle L2, 3s inter-app pause, disable bg-dexopt.
    - `GREEN`: `thermal_c <= 39.0°C` (or unmeasured) AND `battery_pct >= 30%` (or unmeasured) -> full speed.
    """
    red_reasons: list[str] = []
    if thermal_c is not None and thermal_c > THERMAL_RED_MIN_C:
        red_reasons.append(f"high_thermal({thermal_c}C>{THERMAL_RED_MIN_C}C)")
    if battery_pct is not None and battery_pct < BATTERY_RED_MIN_PCT:
        red_reasons.append(f"low_battery({battery_pct}%<{BATTERY_RED_MIN_PCT}%)")

    if red_reasons:
        return DutyCycleDecision(
            zone="RED",
            safe_to_run=False,
            reason_code="BLOCKED_UNSAFE_DEVICE_CONDITION",
            allowed_lanes=(),
            throttle_l2=True,
            inter_app_pause_sec=0.0,
            disable_bg_dexopt=True,
            cooldown_sec=RED_COOLDOWN_SEC,
            thermal_c=thermal_c,
            battery_pct=battery_pct,
            detail=f"blocked_unsafe_device_condition:{','.join(red_reasons)}",
        )

    yellow_reasons: list[str] = []
    if thermal_c is not None and thermal_c > THERMAL_GREEN_MAX_C:
        band = "elevated_thermal_yellow" if thermal_c <= THERMAL_YELLOW_MAX_C else "pre_red_thermal_yellow"
        yellow_reasons.append(f"{band}({thermal_c}C>{THERMAL_GREEN_MAX_C}C)")
    if battery_pct is not None and battery_pct < BATTERY_GREEN_MIN_PCT:
        yellow_reasons.append(f"moderate_battery({battery_pct}%<{BATTERY_GREEN_MIN_PCT}%)")

    if yellow_reasons:
        return DutyCycleDecision(
            zone="YELLOW",
            safe_to_run=True,
            reason_code="THERMAL_YELLOW_THROTTLE" if thermal_c is not None and thermal_c > THERMAL_GREEN_MAX_C else "BATTERY_YELLOW_THROTTLE",
            allowed_lanes=("L0_express", "L1_standard"),
            throttle_l2=True,
            inter_app_pause_sec=YELLOW_INTER_APP_PAUSE_SEC,
            disable_bg_dexopt=True,
            cooldown_sec=0,
            thermal_c=thermal_c,
            battery_pct=battery_pct,
            detail=",".join(yellow_reasons),
        )

    return DutyCycleDecision(
        zone="GREEN",
        safe_to_run=True,
        reason_code="OK",
        allowed_lanes=("L0_express", "L1_standard", "L2_deep"),
        throttle_l2=False,
        inter_app_pause_sec=0.0,
        disable_bg_dexopt=False,
        cooldown_sec=0,
        thermal_c=thermal_c,
        battery_pct=battery_pct,
        detail="nominal_green_operating_envelope",
    )


def apply_duty_cycle_controls(
    serial: str,
    decision: DutyCycleDecision,
    *,
    apply_inter_app_pause: bool = False,
    runner_fn: Optional[RunnerFn] = None,
    sleep_fn: Optional[SleepFn] = None,
) -> dict[str, Any]:
    """Execute physical ADB safeguards corresponding to a `DutyCycleDecision`."""
    actions: list[str] = []
    paused_sec = 0.0

    if decision.zone == "YELLOW":
        if decision.disable_bg_dexopt:
            rc_dex, _, _ = safe_adb_exec(
                serial,
                "shell",
                "cmd",
                "package",
                "bg-dexopt-job",
                "--disable",
                timeout=8,
                runner_fn=runner_fn,
            )
            actions.append(f"disable_bg_dexopt:rc={rc_dex}")
        if apply_inter_app_pause and decision.inter_app_pause_sec > 0:
            if sleep_fn is not None:
                sleep_fn(decision.inter_app_pause_sec)
            paused_sec = decision.inter_app_pause_sec
            actions.append(f"inter_app_pause:{paused_sec}s")
    elif decision.zone == "RED":
        # Turn screen off during 180s thermal/battery cooldown to shed display heat rapidly
        rc_sleep, _, _ = safe_adb_exec(
            serial, "shell", "input", "keyevent", "223", timeout=5, runner_fn=runner_fn
        )
        actions.append(f"screen_sleep_for_cooldown:rc={rc_sleep}")

    return {
        "zone": decision.zone,
        "safe_to_run": decision.safe_to_run,
        "reason_code": decision.reason_code,
        "cooldown_sec": decision.cooldown_sec,
        "paused_sec": paused_sec,
        "actions": actions,
    }


class P780RamGovernor:
    """
    Stateful V12-D coordinator for a single physical TINNO P780 handset:
    - Tracks apps completed since last Tier 3 deep anti-leak maintenance (interval=50).
    - Coordinates Tier 1 (inter-identity), Tier 2 (inter-app), Tier 3 (deep maintenance),
      low-brightness display guard, and thermal/battery duty-cycle controls.
    """

    def __init__(
        self,
        *,
        deep_maintenance_interval: int = DEEP_MAINTENANCE_APP_INTERVAL,
        min_mem_available_mb: float = MIN_MEM_AVAILABLE_MB,
    ) -> None:
        self.deep_maintenance_interval = max(1, int(deep_maintenance_interval))
        self.min_mem_available_mb = float(min_mem_available_mb)
        self.apps_processed_total: int = 0
        self.apps_since_deep_maintenance: int = 0
        self.deep_maintenance_runs: int = 0
        self.last_snapshot: Optional[DeviceMemorySnapshot] = None
        self.last_duty_cycle: Optional[DutyCycleDecision] = None

    def ensure_display_ready(
        self,
        serial: str,
        *,
        configure_display: bool = True,
        runner_fn: Optional[RunnerFn] = None,
    ) -> dict[str, Any]:
        """Wake screen, dismiss & verify keyguard (fail-fast `DEVICE_LOCKSCREEN_ACTIVE`), and disable Doze."""
        wake_res = ensure_device_awake_low_brightness(
            serial,
            runner_fn=runner_fn,
            configure_display=configure_display,
        )
        if wake_res.get("ok") and not configure_display and not wake_res.get("doze_disabled"):
            wake_res["doze_disabled"] = disable_device_doze(serial, runner_fn=runner_fn)
        return wake_res

    def is_lockscreen_active(
        self,
        serial: str,
        *,
        runner_fn: Optional[RunnerFn] = None,
    ) -> Optional[bool]:
        return is_keyguard_locked(serial, runner_fn=runner_fn)

    def evaluate_duty_cycle(
        self,
        serial: str,
        *,
        thermal_c: Optional[float],
        battery_pct: Optional[int],
        apply_controls: bool = True,
        apply_inter_app_pause: bool = False,
        runner_fn: Optional[RunnerFn] = None,
        sleep_fn: Optional[SleepFn] = None,
    ) -> dict[str, Any]:
        decision = classify_thermal_battery_duty_cycle(thermal_c, battery_pct)
        self.last_duty_cycle = decision
        controls = (
            apply_duty_cycle_controls(
                serial,
                decision,
                apply_inter_app_pause=apply_inter_app_pause,
                runner_fn=runner_fn,
                sleep_fn=sleep_fn,
            )
            if apply_controls
            else {"zone": decision.zone, "actions": [], "paused_sec": 0.0, "cooldown_sec": decision.cooldown_sec}
        )
        return {
            "decision": decision.to_dict(),
            "controls": controls,
        }

    def snapshot(
        self,
        serial: str,
        *,
        aut_package: Optional[str] = None,
        include_dumpsys_summary: bool = False,
        session_leak_delta_mb: Optional[float] = None,
        runner_fn: Optional[RunnerFn] = None,
    ) -> DeviceMemorySnapshot:
        snap = collect_device_memory_snapshot(
            serial,
            aut_package=aut_package,
            include_dumpsys_summary=include_dumpsys_summary,
            session_leak_delta_mb=session_leak_delta_mb,
            runner_fn=runner_fn,
        )
        self.last_snapshot = snap
        return snap

    def on_identity_complete(
        self,
        serial: str,
        aut_package: str,
        *,
        previous_pss_mb: Optional[float] = None,
        current_pss_mb: Optional[float] = None,
        allow_app_data_isolation: bool = False,
        authorized_packages: Optional[Iterable[str]] = None,
        runtime_permissions: Optional[Sequence[str]] = None,
        runner_fn: Optional[RunnerFn] = None,
    ) -> dict[str, Any]:
        return run_inter_identity_cleanup(
            serial,
            aut_package,
            previous_pss_mb=previous_pss_mb,
            current_pss_mb=current_pss_mb,
            allow_app_data_isolation=allow_app_data_isolation,
            authorized_packages=authorized_packages,
            runtime_permissions=runtime_permissions,
            runner_fn=runner_fn,
        )

    def on_app_complete(
        self,
        serial: str,
        aut_package: Optional[str] = None,
        *,
        runner_fn: Optional[RunnerFn] = None,
    ) -> dict[str, Any]:
        """Run Tier 2 inter-app hygiene, and trigger Tier 3 every 50 apps or on critical memory pressure."""
        tier2 = run_inter_app_hygiene(
            serial,
            aut_package=aut_package,
            min_mem_available_mb=self.min_mem_available_mb,
            runner_fn=runner_fn,
        )
        self.apps_processed_total += 1
        self.apps_since_deep_maintenance += 1

        tier3: Optional[dict[str, Any]] = None
        should_run_deep = (
            self.apps_since_deep_maintenance >= self.deep_maintenance_interval
            or tier2.get("pressure_state") == "critical_reclaim_required"
        )
        if should_run_deep:
            tier3 = run_deep_anti_leak_maintenance(serial, runner_fn=runner_fn)
            self.apps_since_deep_maintenance = 0
            self.deep_maintenance_runs += 1

        return {
            "apps_processed_total": self.apps_processed_total,
            "apps_since_deep_maintenance": self.apps_since_deep_maintenance,
            "deep_maintenance_runs": self.deep_maintenance_runs,
            "tier2": tier2,
            "tier3": tier3,
        }
