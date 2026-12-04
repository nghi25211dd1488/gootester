"""
agent/adb_core.py — Standardized ADB Execution, Version Parser & Honest Android Vitals Collector (V12)
------------------------------------------------------------------------------------------------------
- Injectable `runner_fn` for deterministic unit testing without invoking a live `adb` binary.
- Explicit subprocess argv execution with explicit return codes and timeouts (never `shell=True`).
- Zero synthetic metric defaults (`None` + explicit status whenever unmeasured/parse_error/timeout).
- True zero crash/ANR count ONLY when scoped logcat command succeeds (`rc == 0`).
- Never reads or uploads Google account email lists from physical devices.
"""

from __future__ import annotations

import hashlib
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from typing import Any, Callable, Iterable, Optional, Sequence

RunnerFn = Callable[[list[str], int], tuple[int, str, str]]
SleepFn = Callable[[float], None]

BOUNDS_RE = re.compile(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]")
PACKAGE_RE = re.compile(r"^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$")
VERSION_CODE_RE = re.compile(r"(?:^|\s)(?:longVersionCode|versionCode)\s*=\s*(\d+)")
VERSION_NAME_RE = re.compile(r"(?:^|\s)versionName\s*=\s*([^\s]+)")
MEMINFO_PSS_RE = re.compile(r"TOTAL\s+PSS:\s*(\d+)")
MEMINFO_TOTAL_RE = re.compile(r"^\s*TOTAL\s+(\d+)\b", re.MULTILINE)
GFXINFO_JANK_RE = re.compile(r"Janky frames:\s*(\d+)\s*\(([\d.]+)%\)")
GFXINFO_TOTAL_FRAMES_RE = re.compile(r"Total frames rendered:\s*(\d+)")
KEYGUARD_STATUS_BAR_RE = re.compile(r"\bisStatusBarKeyguard\s*=\s*(true|false)\b", re.IGNORECASE)
KEYGUARD_LOCKSCREEN_RE = re.compile(r"\bmShowingLockscreen\s*=\s*(true|false)\b", re.IGNORECASE)
KEYGUARD_SHOWING_RE = re.compile(r"\bisKeyguardShowing\s*=\s*(true|false)\b", re.IGNORECASE)
KEYGUARD_DREAMING_RE = re.compile(r"\bmDreamingLockscreen\s*=\s*(true|false)\b", re.IGNORECASE)

REDACT_PATTERNS = (
    (re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"), "[REDACTED_EMAIL]"),
    (re.compile(r"Bearer\s+[A-Za-z0-9._\-+/=]+", re.IGNORECASE), "Bearer [REDACTED_TOKEN]"),
    (re.compile(r"\b(?:gt_live|gts|whsec|lease)_[A-Za-z0-9_\-+/=]{6,}\b"), "[REDACTED_SECRET]"),
    (re.compile(r"\b[0-9a-fA-F]{48,}\b"), "[REDACTED_HEX]"),
)


def redact_log_text(
    text: str,
    *,
    extra_secrets: Optional[Iterable[str]] = None,
    serials: Optional[Iterable[str]] = None,
) -> str:
    """Redact emails, tokens, hardware serials, and secret-like strings from log snippets."""
    redacted = text or ""
    if serials:
        for ser in serials:
            if ser and isinstance(ser, str) and len(ser) >= 4:
                redacted = redacted.replace(ser, "[REDACTED_SERIAL]")
    if extra_secrets:
        for sec in extra_secrets:
            if sec and isinstance(sec, str) and len(sec) >= 4:
                redacted = redacted.replace(sec, "[REDACTED_SECRET]")
    for pattern, replacement in REDACT_PATTERNS:
        redacted = pattern.sub(replacement, redacted)
    return redacted


def is_valid_android_package(package_name: str) -> bool:
    return isinstance(package_name, str) and 3 <= len(package_name) <= 150 and bool(PACKAGE_RE.match(package_name))


def _default_subprocess_runner(cmd: list[str], timeout: int) -> tuple[int, str, str]:
    try:
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
        return proc.returncode, (proc.stdout or "").strip(), (proc.stderr or "").strip()
    except subprocess.TimeoutExpired:
        return 124, "", f"ADB timeout after {timeout}s"
    except FileNotFoundError:
        return 127, "", "adb binary not found"
    except OSError as exc:
        return 1, "", str(exc)


def adb_exec(
    serial: str,
    *args: str,
    timeout: int = 15,
    runner_fn: Optional[RunnerFn] = None,
) -> tuple[int, str, str]:
    """Execute an ADB argv command against `serial` and always return `(rc, stdout, stderr)`."""
    if not serial or not isinstance(serial, str):
        return 2, "", "Missing ADB device serial"
    cmd = ["adb", "-s", serial, *args]
    exec_fn = runner_fn or _default_subprocess_runner
    try:
        rc, out, err = exec_fn(cmd, timeout)
        return int(rc), (out or "").strip(), (err or "").strip()
    except subprocess.TimeoutExpired:
        return 124, "", f"ADB timeout after {timeout}s"
    except FileNotFoundError:
        return 127, "", "adb binary not found"
    except Exception as exc:
        return 1, "", redact_log_text(str(exc))


def is_device_online(serial: str, *, runner_fn: Optional[RunnerFn] = None) -> tuple[bool, str]:
    """Verify whether the target ADB device is connected and authorized (`device`)."""
    rc, out, err = adb_exec(serial, "get-state", timeout=6, runner_fn=runner_fn)
    combined = f"{out} {err}".lower()
    if rc == 127 or "not found" in combined and "adb" in combined:
        return False, "adb_missing"
    if rc == 124 or "timeout" in combined:
        return False, "adb_timeout"
    if "unauthorized" in combined:
        return False, "device_unauthorized"
    if "offline" in combined:
        return False, "device_offline"
    if rc == 0 and out.strip() == "device":
        return True, "device"
    return False, "device_not_found"


def _run_global_adb(
    args: Sequence[str],
    *,
    timeout: int = 15,
    runner_fn: Optional[RunnerFn] = None,
    serials: Optional[Iterable[str]] = None,
) -> tuple[int, str, str]:
    """Execute a non-serial-scoped ADB argv command (strictly argv list, never shell=True)."""
    cmd = ["adb", *[str(a) for a in args]]
    exec_fn = runner_fn or _default_subprocess_runner
    try:
        rc, out, err = exec_fn(cmd, int(timeout))
        return int(rc), (out or "").strip(), (err or "").strip()
    except subprocess.TimeoutExpired:
        return 124, "", f"ADB timeout after {timeout}s"
    except FileNotFoundError:
        return 127, "", "adb binary not found"
    except Exception as exc:
        return 1, "", redact_log_text(str(exc), serials=serials)


def attempt_adb_usb_recovery(
    serial: str,
    runner_fn: Optional[RunnerFn] = None,
) -> dict[str, Any]:
    """
    Bounded ADB USB auto-recovery (strictly argv lists, never shell=True):
    1. Runs `adb reconnect offline` (timeout 10s) and checks `adb -s <serial> get-state`.
    2. If still not `device` (and adb binary is present), runs `adb kill-server` (timeout 15s)
       followed by `adb start-server` (timeout 15s) and re-checks `get-state`.
    """
    if not serial or not isinstance(serial, str):
        return {
            "ok": False,
            "recovered": False,
            "method": "invalid_serial",
            "adb_state": "missing_serial",
            "serial_redacted": "[REDACTED_SERIAL]",
            "steps": [],
        }

    steps: list[dict[str, Any]] = []
    rc_rec, out_rec, err_rec = _run_global_adb(
        ["reconnect", "offline"],
        timeout=10,
        runner_fn=runner_fn,
        serials=[serial],
    )
    steps.append(
        {
            "cmd": "adb reconnect offline",
            "rc": rc_rec,
            "detail": redact_log_text(f"{out_rec} {err_rec}".strip(), serials=[serial])[:120],
        }
    )

    online, state_after_reconnect = is_device_online(serial, runner_fn=runner_fn)
    steps.append({"cmd": "adb get-state", "rc": 0 if online else 1, "state": state_after_reconnect})
    if online and state_after_reconnect == "device":
        return {
            "ok": True,
            "recovered": True,
            "method": "reconnect_offline",
            "adb_state": "device",
            "serial_redacted": "[REDACTED_SERIAL]",
            "steps": steps,
        }

    if rc_rec == 127 or state_after_reconnect == "adb_missing":
        return {
            "ok": False,
            "recovered": False,
            "method": "adb_missing",
            "adb_state": "adb_missing",
            "serial_redacted": "[REDACTED_SERIAL]",
            "steps": steps,
        }

    rc_kill, out_kill, err_kill = _run_global_adb(
        ["kill-server"],
        timeout=15,
        runner_fn=runner_fn,
        serials=[serial],
    )
    steps.append(
        {
            "cmd": "adb kill-server",
            "rc": rc_kill,
            "detail": redact_log_text(f"{out_kill} {err_kill}".strip(), serials=[serial])[:120],
        }
    )

    rc_start, out_start, err_start = _run_global_adb(
        ["start-server"],
        timeout=15,
        runner_fn=runner_fn,
        serials=[serial],
    )
    steps.append(
        {
            "cmd": "adb start-server",
            "rc": rc_start,
            "detail": redact_log_text(f"{out_start} {err_start}".strip(), serials=[serial])[:120],
        }
    )

    online_after_restart, state_after_restart = is_device_online(serial, runner_fn=runner_fn)
    steps.append(
        {
            "cmd": "adb get-state",
            "rc": 0 if online_after_restart else 1,
            "state": state_after_restart,
        }
    )
    recovered = bool(online_after_restart and state_after_restart == "device")
    return {
        "ok": recovered,
        "recovered": recovered,
        "method": "kill_start_server" if recovered else "recovery_failed",
        "adb_state": state_after_restart,
        "serial_redacted": "[REDACTED_SERIAL]",
        "steps": steps,
    }


def is_keyguard_locked(
    serial: str,
    runner_fn: Optional[RunnerFn] = None,
) -> Optional[bool]:
    """
    Inspect `dumpsys window policy` (and fallback to `dumpsys window` on Android 10/11+
    devices such as TINNO P780 where `isKeyguardShowing=` lives under `dumpsys window`):
    - Returns `True` if any keyguard/lockscreen indicator is `true`.
    - Returns `False` if indicator(s) are explicitly `false` and none are `true`.
    - Returns `None` if output is unreadable, empty, or reports no keyguard fields.
    """
    patterns = (
        KEYGUARD_STATUS_BAR_RE,
        KEYGUARD_LOCKSCREEN_RE,
        KEYGUARD_SHOWING_RE,
        KEYGUARD_DREAMING_RE,
    )

    def _scan_keyguard_values(raw_text: str) -> list[bool]:
        found: list[bool] = []
        if not raw_text:
            return found
        for pattern in patterns:
            for match in pattern.finditer(raw_text):
                found.append(match.group(1).strip().lower() == "true")
        return found

    rc, out, _ = safe_adb_exec(
        serial, "shell", "dumpsys", "window", "policy", timeout=8, runner_fn=runner_fn
    )
    if rc != 0 or not out:
        return None

    observed_values = _scan_keyguard_values(out)
    if not observed_values:
        # Android 10/11+ (e.g. TINNO P780 SDK 30) reports `isKeyguardShowing=true|false`
        # under `dumpsys window` instead of `dumpsys window policy`.
        rc_win, out_win, _ = safe_adb_exec(
            serial, "shell", "dumpsys", "window", timeout=8, runner_fn=runner_fn
        )
        if rc_win == 0 and out_win:
            observed_values = _scan_keyguard_values(out_win)

    if not observed_values:
        return None
    if any(observed_values):
        return True
    return False


def disable_device_doze(
    serial: str,
    runner_fn: Optional[RunnerFn] = None,
) -> bool:
    """Best-effort disable Android Doze / DeviceIdle via `adb -s <serial> shell dumpsys deviceidle disable`."""
    rc, out, err = safe_adb_exec(
        serial, "shell", "dumpsys", "deviceidle", "disable", timeout=8, runner_fn=runner_fn
    )
    if rc != 0:
        return False
    combined = f"{out} {err}".lower()
    if "unknown command" in combined or "securityexception" in combined:
        return False
    return True


def ensure_device_awake_and_portrait(
    serial: str,
    *,
    runner_fn: Optional[RunnerFn] = None,
) -> tuple[bool, str]:
    """Check device online state, wake screen, dismiss & verify keyguard, disable Doze, and set portrait lock."""
    online, reason = is_device_online(serial, runner_fn=runner_fn)
    if not online:
        return False, reason

    for step_args in (
        ("shell", "input", "keyevent", "224"),
        ("shell", "wm", "dismiss-keyguard"),
    ):
        rc, _, _ = adb_exec(serial, *step_args, timeout=5, runner_fn=runner_fn)
        if rc == 124:
            return False, "adb_timeout"
        if rc == 127:
            return False, "adb_missing"

    if is_keyguard_locked(serial, runner_fn=runner_fn) is True:
        return False, "DEVICE_LOCKSCREEN_ACTIVE"

    # Best-effort Doze disable (non-fatal if unsupported or mock returns empty)
    disable_device_doze(serial, runner_fn=runner_fn)

    for step_args in (
        ("shell", "settings", "put", "system", "accelerometer_rotation", "0"),
        ("shell", "settings", "put", "system", "user_rotation", "0"),
    ):
        rc, _, _ = adb_exec(serial, *step_args, timeout=5, runner_fn=runner_fn)
        if rc == 124:
            return False, "adb_timeout"
        if rc == 127:
            return False, "adb_missing"

    return True, "ok"


def ensure_device_awake_low_brightness(
    serial: str,
    *,
    runner_fn: Optional[RunnerFn] = None,
    configure_display: bool = True,
) -> dict[str, Any]:
    """
    V12-D 24/7 Display & Animation Guard:
    - Verifies device online, wakes screen (`input keyevent 224`), dismisses keyguard (`wm dismiss-keyguard`),
      and verifies `is_keyguard_locked(...)` so active PIN/pattern locks fail fast with
      `DEVICE_LOCKSCREEN_ACTIVE` instead of blindly clicking the lockscreen.
    - When `configure_display=True`, disables Doze best-effort (`dumpsys deviceidle disable`) and applies
      low-heat 24/7 settings: `svc power stayon usb`, `screen_brightness 1`, portrait lock
      (`accelerometer_rotation 0`, `user_rotation 0`), and zero window/transition/animator animation scales.
    """
    online, reason = is_device_online(serial, runner_fn=runner_fn)
    if not online:
        return {
            "ok": False,
            "reason": reason,
            "awake_verified": False,
            "keyguard_locked": None,
            "display_configured": False,
            "animations_disabled": False,
            "doze_disabled": False,
        }

    wake_steps: list[tuple[str, ...]] = [
        ("shell", "input", "keyevent", "224"),
        ("shell", "wm", "dismiss-keyguard"),
    ]
    for step_args in wake_steps:
        rc, _, _ = adb_exec(serial, *step_args, timeout=5, runner_fn=runner_fn)
        if rc == 124:
            return {
                "ok": False,
                "reason": "adb_timeout",
                "awake_verified": False,
                "keyguard_locked": None,
                "display_configured": False,
                "animations_disabled": False,
                "doze_disabled": False,
            }
        if rc == 127:
            return {
                "ok": False,
                "reason": "adb_missing",
                "awake_verified": False,
                "keyguard_locked": None,
                "display_configured": False,
                "animations_disabled": False,
                "doze_disabled": False,
            }

    keyguard_locked = is_keyguard_locked(serial, runner_fn=runner_fn)
    if keyguard_locked is True:
        return {
            "ok": False,
            "reason": "DEVICE_LOCKSCREEN_ACTIVE",
            "awake_verified": False,
            "keyguard_locked": True,
            "display_configured": False,
            "animations_disabled": False,
            "doze_disabled": False,
        }

    display_configured = False
    animations_disabled = False
    doze_disabled = False
    if configure_display:
        # Best-effort Doze disable during wake/display configuration (non-fatal if empty/unsupported)
        doze_disabled = disable_device_doze(serial, runner_fn=runner_fn)

        display_steps: tuple[tuple[str, ...], ...] = (
            ("shell", "svc", "power", "stayon", "usb"),
            ("shell", "settings", "put", "system", "screen_brightness", "1"),
            ("shell", "settings", "put", "system", "accelerometer_rotation", "0"),
            ("shell", "settings", "put", "system", "user_rotation", "0"),
        )
        anim_steps: tuple[tuple[str, ...], ...] = (
            ("shell", "settings", "put", "global", "window_animation_scale", "0"),
            ("shell", "settings", "put", "global", "transition_animation_scale", "0"),
            ("shell", "settings", "put", "global", "animator_duration_scale", "0"),
        )
        all_display_ok = True
        for step_args in display_steps:
            rc, _, _ = adb_exec(serial, *step_args, timeout=5, runner_fn=runner_fn)
            if rc == 124:
                return {
                    "ok": False,
                    "reason": "adb_timeout",
                    "awake_verified": True,
                    "keyguard_locked": keyguard_locked,
                    "display_configured": False,
                    "animations_disabled": False,
                    "doze_disabled": doze_disabled,
                }
            if rc == 127:
                return {
                    "ok": False,
                    "reason": "adb_missing",
                    "awake_verified": True,
                    "keyguard_locked": keyguard_locked,
                    "display_configured": False,
                    "animations_disabled": False,
                    "doze_disabled": doze_disabled,
                }
            if rc != 0:
                all_display_ok = False
        display_configured = all_display_ok

        all_anim_ok = True
        for step_args in anim_steps:
            rc, _, _ = adb_exec(serial, *step_args, timeout=5, runner_fn=runner_fn)
            if rc == 124:
                return {
                    "ok": False,
                    "reason": "adb_timeout",
                    "awake_verified": True,
                    "keyguard_locked": keyguard_locked,
                    "display_configured": display_configured,
                    "animations_disabled": False,
                    "doze_disabled": doze_disabled,
                }
            if rc == 127:
                return {
                    "ok": False,
                    "reason": "adb_missing",
                    "awake_verified": True,
                    "keyguard_locked": keyguard_locked,
                    "display_configured": display_configured,
                    "animations_disabled": False,
                    "doze_disabled": doze_disabled,
                }
            if rc != 0:
                all_anim_ok = False
        animations_disabled = all_anim_ok

    return {
        "ok": True,
        "reason": "ok",
        "awake_verified": True,
        "keyguard_locked": keyguard_locked,
        "display_configured": display_configured,
        "animations_disabled": animations_disabled,
        "doze_disabled": doze_disabled,
    }


def get_device_telemetry(
    serial: str,
    *,
    runner_fn: Optional[RunnerFn] = None,
) -> dict[str, Any]:
    """
    Read observed device model, Android version, and battery/capability probes.
    - Failed probes report `None` / `'unknown'` / `'timeout'` (never synthetic defaults).
    - NEVER collects or returns Google account email lists.
    """
    online, state_reason = is_device_online(serial, runner_fn=runner_fn)
    if not online:
        return {
            "online": False,
            "adb_state": state_reason,
            "model": None,
            "android_ver": None,
            "capabilities": {
                "adb_state": state_reason,
                "sdk_int": None,
                "battery_pct": None,
                "battery_status": "timeout" if state_reason == "adb_timeout" else "not_measured",
            },
        }

    rc_model, model_out, _ = adb_exec(serial, "shell", "getprop", "ro.product.model", timeout=6, runner_fn=runner_fn)
    rc_ver, ver_out, _ = adb_exec(serial, "shell", "getprop", "ro.build.version.release", timeout=6, runner_fn=runner_fn)
    rc_sdk, sdk_out, _ = adb_exec(serial, "shell", "getprop", "ro.build.version.sdk", timeout=6, runner_fn=runner_fn)
    rc_batt, batt_out, _ = adb_exec(serial, "shell", "dumpsys", "battery", timeout=8, runner_fn=runner_fn)

    model = model_out if (rc_model == 0 and model_out) else None
    android_ver = f"Android {ver_out}" if (rc_ver == 0 and ver_out) else None

    sdk_int: Optional[int] = None
    if rc_sdk == 0 and sdk_out.isdigit():
        sdk_int = int(sdk_out)

    battery_pct: Optional[int] = None
    battery_status = "not_measured"
    if rc_batt == 124:
        battery_status = "timeout"
    elif rc_batt == 0 and batt_out:
        m_level = re.search(r"level:\s*(\d+)", batt_out)
        if m_level:
            val = int(m_level.group(1))
            if 0 <= val <= 100:
                battery_pct = val
                battery_status = "measured"
            else:
                battery_status = "parse_error"
        else:
            battery_status = "parse_error"

    return {
        "online": True,
        "adb_state": "device",
        "model": model,
        "android_ver": android_ver,
        "capabilities": {
            "adb_state": "device",
            "model_probe": "measured" if model else ("timeout" if rc_model == 124 else "unknown"),
            "os_probe": "measured" if android_ver else ("timeout" if rc_ver == 124 else "unknown"),
            "sdk_int": sdk_int,
            "battery_pct": battery_pct,
            "battery_status": battery_status,
        },
    }


def parse_installed_version(dumpsys_pkg_out: str) -> tuple[Optional[int], Optional[str]]:
    """
    Parse `(version_code, version_name)` from `dumpsys package <pkg>` output across Android OS versions.
    Returns `(None, None)` on empty or malformed input.
    """
    if not dumpsys_pkg_out or not isinstance(dumpsys_pkg_out, str):
        return None, None

    version_code: Optional[int] = None
    version_name: Optional[str] = None

    m_code = VERSION_CODE_RE.search(dumpsys_pkg_out)
    if m_code:
        try:
            parsed_code = int(m_code.group(1))
            if parsed_code > 0:
                version_code = parsed_code
        except ValueError:
            version_code = None

    m_name = VERSION_NAME_RE.search(dumpsys_pkg_out)
    if m_name:
        cleaned = m_name.group(1).strip().strip('"').strip("'")
        if cleaned and cleaned.lower() != "null":
            version_name = cleaned[:64]

    return version_code, version_name


def is_package_installed(
    serial: str,
    package_name: str,
    *,
    runner_fn: Optional[RunnerFn] = None,
) -> tuple[Optional[bool], str]:
    """
    Check if `package_name` is installed via `pm path`.
    Returns `(True, 'installed')`, `(False, 'not_installed')`, or `(None, '<error_reason>')`.
    """
    if not is_valid_android_package(package_name):
        return False, "invalid_package"
    rc, out, _ = adb_exec(serial, "shell", "pm", "path", package_name, timeout=8, runner_fn=runner_fn)
    if rc == 124:
        return None, "adb_timeout"
    if rc == 127:
        return None, "adb_missing"
    if rc == 0 and "package:" in out:
        return True, "installed"
    if rc == 0 and not out:
        return False, "not_installed"
    if rc == 1 and not out:
        return False, "not_installed"
    return None, "adb_error"


def get_installed_package_info(
    serial: str,
    package_name: str,
    *,
    runner_fn: Optional[RunnerFn] = None,
) -> dict[str, Any]:
    """Verify package installation and parse its observed version_code & version_name."""
    installed, status = is_package_installed(serial, package_name, runner_fn=runner_fn)
    if installed is None:
        return {
            "installed": False,
            "status": status,
            "observed_package": None,
            "version_code": None,
            "version_name": None,
        }
    if not installed:
        return {
            "installed": False,
            "status": "not_installed",
            "observed_package": None,
            "version_code": None,
            "version_name": None,
        }

    rc, dump_out, _ = adb_exec(serial, "shell", "dumpsys", "package", package_name, timeout=10, runner_fn=runner_fn)
    if rc == 124:
        return {
            "installed": True,
            "status": "adb_timeout",
            "observed_package": package_name,
            "version_code": None,
            "version_name": None,
        }
    if rc != 0:
        return {
            "installed": True,
            "status": "version_probe_failed",
            "observed_package": package_name,
            "version_code": None,
            "version_name": None,
        }

    v_code, v_name = parse_installed_version(dump_out)
    return {
        "installed": True,
        "status": "installed",
        "observed_package": package_name,
        "version_code": v_code,
        "version_name": v_name,
    }


def get_foreground_package(
    serial: str,
    *,
    runner_fn: Optional[RunnerFn] = None,
) -> tuple[Optional[str], str]:
    """Inspect current foreground package without fabricating a fallback."""
    rc_win, out, _ = adb_exec(serial, "shell", "dumpsys", "window", "windows", timeout=8, runner_fn=runner_fn)
    if rc_win == 124:
        return None, "adb_timeout"
    if rc_win == 127:
        return None, "adb_missing"
    if rc_win == 0 and out:
        m = re.search(r"mCurrentFocus=Window\{[^}]*\s([a-zA-Z0-9_.]+)/", out)
        if m:
            return m.group(1), "ok"

    rc_act, act_out, _ = adb_exec(serial, "shell", "dumpsys", "activity", "activities", timeout=8, runner_fn=runner_fn)
    if rc_act == 124:
        return None, "adb_timeout"
    if rc_act == 0 and act_out:
        m2 = re.search(r"(?:mResumedActivity|topResumedActivity)[:=]\s*ActivityRecord\{[^}]*\s([a-zA-Z0-9_.]+)/", act_out)
        if m2:
            return m2.group(1), "ok"
    return None, "foreground_unknown"


def dump_ui_nodes(
    serial: str,
    *,
    compressed: bool = True,
    runner_fn: Optional[RunnerFn] = None,
) -> tuple[list[dict[str, Any]], str]:
    """
    Dump current UI hierarchy XML and parse visible nodes.
    Uses `uiautomator dump --compressed` by default on V12-D with automatic fallback
    to standard `uiautomator dump` when a device or mock does not accept `--compressed`.
    """
    dump_path = "/sdcard/gootester_ui.xml"
    if compressed:
        rc_dump, dump_out, dump_err = adb_exec(
            serial, "shell", "uiautomator", "dump", "--compressed", dump_path, timeout=10, runner_fn=runner_fn
        )
        combined_dump = f"{dump_out} {dump_err}".lower()
        if rc_dump != 124 and (
            rc_dump != 0
            or "unknown option" in combined_dump
            or "invalid option" in combined_dump
            or "usage:" in combined_dump
        ):
            rc_dump, _, _ = adb_exec(
                serial, "shell", "uiautomator", "dump", dump_path, timeout=10, runner_fn=runner_fn
            )
    else:
        rc_dump, _, _ = adb_exec(
            serial, "shell", "uiautomator", "dump", dump_path, timeout=10, runner_fn=runner_fn
        )

    if rc_dump == 124:
        return [], "adb_timeout"
    if rc_dump != 0:
        return [], "ui_dump_failed"

    rc_cat, xml_text, _ = adb_exec(serial, "shell", "cat", dump_path, timeout=8, runner_fn=runner_fn)
    if rc_cat == 124:
        return [], "adb_timeout"
    if rc_cat != 0 or "<hierarchy" not in xml_text:
        return [], "ui_xml_unavailable"

    xml_start = xml_text.find("<hierarchy")
    clean_xml = xml_text[xml_start:]
    nodes: list[dict[str, Any]] = []

    try:
        root = ET.fromstring(clean_xml)
    except ET.ParseError:
        return [], "ui_xml_parse_error"

    for elem in root.iter("node"):
        bounds_str = elem.attrib.get("bounds", "")
        m = BOUNDS_RE.match(bounds_str)
        if not m:
            continue
        x1, y1, x2, y2 = map(int, m.groups())
        if x2 <= x1 or y2 <= y1:
            continue
        nodes.append(
            {
                "text": (elem.attrib.get("text") or "").strip(),
                "desc": (elem.attrib.get("content-desc") or "").strip(),
                "res_id": (elem.attrib.get("resource-id") or "").strip(),
                "pkg": (elem.attrib.get("package") or "").strip(),
                "clickable": elem.attrib.get("clickable") == "true",
                "scrollable": elem.attrib.get("scrollable") == "true",
                "cx": (x1 + x2) // 2,
                "cy": (y1 + y2) // 2,
                "bounds": (x1, y1, x2, y2),
            }
        )
    return nodes, "ok"


def tap_xy(
    serial: str,
    x: int,
    y: int,
    pause: float = 0.8,
    *,
    runner_fn: Optional[RunnerFn] = None,
    sleep_fn: Optional[SleepFn] = None,
) -> tuple[int, str, str]:
    res = adb_exec(serial, "shell", "input", "tap", str(int(x)), str(int(y)), timeout=6, runner_fn=runner_fn)
    if pause > 0:
        (sleep_fn or time.sleep)(pause)
    return res


LOG_SINCE_SAFE_RE = re.compile(r"^[0-9T:\-.\s]{4,32}$")
COMPOUND_MEMINFO_MARKER = "===GT_V12D_MEMINFO==="
COMPOUND_GFXINFO_MARKER = "===GT_V12D_GFXINFO==="
COMPOUND_LOGCAT_MARKER = "===GT_V12D_LOGCAT==="
COMPOUND_LOGCAT_RC_RE = re.compile(r"===GT_V12D_LOGCAT_RC:(\d+)===")


def _parse_meminfo_output(rc_mem: int, mem_out: str) -> tuple[Optional[float], str]:
    if rc_mem == 124:
        return None, "timeout"
    if rc_mem != 0 or not mem_out or "no process found" in mem_out.lower():
        return None, "not_measured"
    m_pss = MEMINFO_PSS_RE.search(mem_out) or MEMINFO_TOTAL_RE.search(mem_out)
    if m_pss:
        kb = int(m_pss.group(1))
        if kb >= 0:
            return round(kb / 1024.0, 2), "measured"
        return None, "parse_error"
    return None, "parse_error"


def _extract_gfxinfo_total_frames(gfx_out: str) -> Optional[int]:
    if not gfx_out:
        return None
    m_total = GFXINFO_TOTAL_FRAMES_RE.search(gfx_out)
    if not m_total:
        return None
    try:
        return int(m_total.group(1))
    except ValueError:
        return None


def _parse_gfxinfo_output(rc_gfx: int, gfx_out: str) -> tuple[Optional[float], str]:
    if rc_gfx == 124:
        return None, "timeout"
    if rc_gfx != 0 or not gfx_out or "no process found" in gfx_out.lower():
        return None, "not_measured"
    m_total = GFXINFO_TOTAL_FRAMES_RE.search(gfx_out)
    m_jank = GFXINFO_JANK_RE.search(gfx_out)
    if m_total and int(m_total.group(1)) == 0:
        return None, "not_measured"
    if m_jank:
        pct_val = float(m_jank.group(2))
        if 0.0 <= pct_val <= 100.0:
            return round(pct_val, 2), "measured"
        return None, "parse_error"
    return None, "parse_error"


def _parse_crash_logcat_output(
    rc_log: int,
    crash_out: str,
    package_name: str,
) -> tuple[Optional[int], str, Optional[int], str, Optional[str]]:
    if rc_log == 124:
        return None, "timeout", None, "timeout", None
    if rc_log != 0:
        return None, "not_measured", None, "not_measured", None
    pkg_re_escaped = re.escape(package_name)
    proc_matches = re.findall(rf"Process:\s*{pkg_re_escaped}(?:\b|,)", crash_out)
    anr_matches = re.findall(rf"ANR in\s+{pkg_re_escaped}(?:\b|\s|\()", crash_out)
    crash_count = len(proc_matches)
    anr_count = len(anr_matches)
    redacted_crash_excerpt: Optional[str] = None
    if crash_count > 0 or anr_count > 0:
        scoped_lines = [
            line
            for line in crash_out.splitlines()
            if package_name in line or "FATAL EXCEPTION" in line or "ANR in" in line
        ][:15]
        redacted_crash_excerpt = redact_log_text("\n".join(scoped_lines))[:1000]
    return crash_count, "measured", anr_count, "measured", redacted_crash_excerpt


def collect_app_vitals(
    serial: str,
    package_name: str,
    *,
    runner_fn: Optional[RunnerFn] = None,
    log_since: Optional[str] = None,
) -> dict[str, Any]:
    """
    Collect honest RAM PSS (MB), GFX Jank %, Crash count, and ANR count for `package_name`.
    - ZERO synthetic defaults (never 82.4 MB or 4.2% jank!).
    - Unmeasured / parse_error / timeout metrics stay `None` with explicit status.
    - True `0` for crash_count / anr_count ONLY when logcat command succeeds (`rc == 0`).
    """
    # 1. RAM PSS via `dumpsys meminfo <package>`
    rc_mem, mem_out, _ = adb_exec(serial, "shell", "dumpsys", "meminfo", package_name, timeout=10, runner_fn=runner_fn)
    ram_mb, ram_status = _parse_meminfo_output(rc_mem, mem_out)

    # 2. GFX Jank % via `dumpsys gfxinfo <package>`
    rc_gfx, gfx_out, _ = adb_exec(serial, "shell", "dumpsys", "gfxinfo", package_name, timeout=10, runner_fn=runner_fn)
    jank_pct, jank_status = _parse_gfxinfo_output(rc_gfx, gfx_out)
    gfx_total_frames = _extract_gfxinfo_total_frames(gfx_out) if rc_gfx == 0 else None

    # 3. Scoped Crash & ANR count via `logcat -d -b crash` (NEVER clears global device logs!)
    logcat_args = ["shell", "logcat", "-d", "-b", "crash"]
    if log_since:
        logcat_args.extend(["-T", log_since])
    else:
        logcat_args.extend(["-t", "200"])

    rc_log, crash_out, _ = adb_exec(serial, *logcat_args, timeout=8, runner_fn=runner_fn)
    crash_count, crash_status, anr_count, anr_status, redacted_crash_excerpt = _parse_crash_logcat_output(
        rc_log, crash_out, package_name
    )

    return {
        "ram_pss_mb": ram_mb,
        "ram_status": ram_status,
        "jank_pct": jank_pct,
        "jank_status": jank_status,
        "gfx_total_frames": gfx_total_frames,
        "crash_count": crash_count,
        "crash_status": crash_status,
        "anr_count": anr_count,
        "anr_status": anr_status,
        "redacted_crash_excerpt": redacted_crash_excerpt,
    }


def collect_app_vitals_compound(
    serial: str,
    package_name: str,
    *,
    runner_fn: Optional[RunnerFn] = None,
    log_since: Optional[str] = None,
) -> dict[str, Any]:
    """
    V12-D Compound Vitals Shell Probe:
    Collects `dumpsys meminfo`, `dumpsys gfxinfo`, and scoped `logcat -d -b crash` in ONE ADB shell
    round-trip to cut per-identity ADB latency. Validates package name strictly before constructing
    the shell command and falls back to `collect_app_vitals` if compound markers are absent.
    """
    if not is_valid_android_package(package_name):
        return {
            "ram_pss_mb": None,
            "ram_status": "not_measured",
            "jank_pct": None,
            "jank_status": "not_measured",
            "crash_count": None,
            "crash_status": "not_measured",
            "anr_count": None,
            "anr_status": "not_measured",
            "redacted_crash_excerpt": None,
            "probe_mode": "invalid_package",
        }

    log_clause = "logcat -d -b crash -t 200"
    if log_since and LOG_SINCE_SAFE_RE.match(log_since.strip()):
        log_clause = f"logcat -d -b crash -T '{log_since.strip()}'"

    script = (
        f"echo {COMPOUND_MEMINFO_MARKER}; "
        f"dumpsys meminfo {package_name}; "
        f"echo {COMPOUND_GFXINFO_MARKER}; "
        f"dumpsys gfxinfo {package_name}; "
        f"echo {COMPOUND_LOGCAT_MARKER}; "
        f"{log_clause}; "
        f"echo ===GT_V12D_LOGCAT_RC:$?==="
    )
    rc, out, _ = safe_adb_exec(serial, "shell", script, timeout=14, runner_fn=runner_fn)
    if rc == 124:
        return {
            "ram_pss_mb": None,
            "ram_status": "timeout",
            "jank_pct": None,
            "jank_status": "timeout",
            "crash_count": None,
            "crash_status": "timeout",
            "anr_count": None,
            "anr_status": "timeout",
            "redacted_crash_excerpt": None,
            "probe_mode": "compound_timeout",
        }

    if (
        rc == 0
        and COMPOUND_MEMINFO_MARKER in out
        and COMPOUND_GFXINFO_MARKER in out
        and COMPOUND_LOGCAT_MARKER in out
    ):
        _, after_mem = out.split(COMPOUND_MEMINFO_MARKER, 1)
        mem_section, after_gfx = after_mem.split(COMPOUND_GFXINFO_MARKER, 1)
        gfx_section, log_section_raw = after_gfx.split(COMPOUND_LOGCAT_MARKER, 1)
        m_rc = COMPOUND_LOGCAT_RC_RE.search(log_section_raw)
        log_rc = int(m_rc.group(1)) if m_rc else 0
        log_section = COMPOUND_LOGCAT_RC_RE.sub("", log_section_raw).strip()

        ram_mb, ram_status = _parse_meminfo_output(0, mem_section.strip())
        jank_pct, jank_status = _parse_gfxinfo_output(0, gfx_section.strip())
        gfx_total_frames = _extract_gfxinfo_total_frames(gfx_section.strip())
        crash_count, crash_status, anr_count, anr_status, redacted_crash_excerpt = _parse_crash_logcat_output(
            log_rc, log_section, package_name
        )
        return {
            "ram_pss_mb": ram_mb,
            "ram_status": ram_status,
            "jank_pct": jank_pct,
            "jank_status": jank_status,
            "gfx_total_frames": gfx_total_frames,
            "crash_count": crash_count,
            "crash_status": crash_status,
            "anr_count": anr_count,
            "anr_status": anr_status,
            "redacted_crash_excerpt": redacted_crash_excerpt,
            "probe_mode": "compound",
        }

    fallback = collect_app_vitals(serial, package_name, runner_fn=runner_fn, log_since=log_since)
    fallback["probe_mode"] = "sequential_fallback"
    return fallback


# ---------------------------------------------------------------------------
# V12-C Hardware Runner Primitives (C-009, C-012, C-015, C-016, C-022)
# ---------------------------------------------------------------------------

DEFAULT_MIN_BATTERY_PCT = 15
DEFAULT_MAX_THERMAL_C = 43.0
DEFAULT_MIN_FREE_STORAGE_MB = 256

SENSITIVE_SCREEN_PACKAGES = frozenset(
    {
        "com.google.android.gms",
        "com.google.android.gsf",
        "com.google.android.gsf.login",
        "com.android.vending",
        "com.android.settings",
        "com.android.systemui",
        "com.google.android.apps.authenticator2",
    }
)

SENSITIVE_SCREEN_KEYWORDS = (
    "choose an account",
    "google account",
    "add another account",
    "sign in to google",
    "enter your password",
    "re-enter your password",
    "verify it's you",
    "verify your identity",
    "2-step verification",
    "two-step verification",
    "captcha",
    "i'm not a robot",
    "recovery code",
    "credit card",
    "payment method",
)

PROTECTED_RESIDENT_EXACT_PACKAGES = frozenset(
    {
        "com.takolingo.app",
        "com.takolingo.app.staging",
        "app.takolio.mobile",
        "android",
    }
)

PROTECTED_RESIDENT_PREFIXES = (
    "com.android.",
    "com.google.",
    "com.qualcomm.",
    "jp.co.rakuten.",
    "com.tinno.",
    "com.ape.",
    "org.codeaurora.",
    "vendor.",
)

PROTECTED_RESIDENT_PACKAGES = PROTECTED_RESIDENT_EXACT_PACKAGES | frozenset(
    f"{prefix}*" for prefix in PROTECTED_RESIDENT_PREFIXES
)


def is_protected_resident_package(package_name: str) -> bool:
    """
    V12-D Non-Negotiable Safety Guard:
    Returns True for owner resident packages (`com.takolingo.app`, `com.takolingo.app.staging`,
    `app.takolio.mobile`) and OS/OEM system namespaces (`android`, `com.android.*`, `com.google.*`,
    `com.qualcomm.*`, `jp.co.rakuten.*`, `com.tinno.*`, `com.ape.*`, `org.codeaurora.*`, `vendor.*`).
    These packages MUST NEVER be uninstalled or wiped (`pm clear`) under any circumstances.
    """
    if not package_name or not isinstance(package_name, str):
        return False
    pkg = package_name.strip()
    if pkg in PROTECTED_RESIDENT_EXACT_PACKAGES:
        return True
    return any(pkg.startswith(prefix) for prefix in PROTECTED_RESIDENT_PREFIXES)


SHELL_METACHAR_RE = re.compile(r"(?:;|&&|\|\||\||`|\$\(|>|<|\n|\r)")

FORBIDDEN_COMMAND_PATTERNS = (
    (re.compile(r"\brm\s+-[a-z]*r", re.IGNORECASE), "destructive_rm_recursive"),
    (re.compile(r"\b(?:mkfs|wipe|master_clear|factory_reset|recovery\s+--wipe)\b", re.IGNORECASE), "destructive_wipe_or_format"),
    (re.compile(r"\bdd\s+if=", re.IGNORECASE), "destructive_dd_write"),
    (re.compile(r"\b(?:reboot|shutdown)\b", re.IGNORECASE), "forbidden_device_power_control"),
    (re.compile(r"\bsvc\s+power\s+shutdown\b", re.IGNORECASE), "forbidden_device_power_control"),
    (re.compile(r"\bpm\s+(?:disable(?:-user)?|hide)\b", re.IGNORECASE), "forbidden_package_mutation"),
    (re.compile(r"\bcmd\s+package\s+(?:disable(?:-user)?|hide)\b", re.IGNORECASE), "forbidden_package_mutation"),
    (re.compile(r"\blogcat\s+[^\n]*-c\b", re.IGNORECASE), "forbidden_global_logcat_clear"),
    (re.compile(r"\bdumpsys\s+account\b", re.IGNORECASE), "forbidden_account_scrape"),
    (re.compile(r"\b(?:locksettings|sqlite3|accounts\.db|/data/system)\b", re.IGNORECASE), "forbidden_credential_or_system_access"),
    (re.compile(r"(?:market://|com\.android\.vending|inappbilling|AddAccount|AccountSync)", re.IGNORECASE), "forbidden_play_or_account_automation"),
    (re.compile(r"\b(?:billing|checkout|purchase)\b", re.IGNORECASE), "forbidden_billing_intent"),
)

ALLOWED_ADB_INSTALL_FLAGS = frozenset({"-r", "-g", "--fastdeploy", "-t"})

DISALLOWED_COMPOUND_GRANT_PERMISSIONS = frozenset(
    {
        "android.permission.SYSTEM_ALERT_WINDOW",
        "android.permission.REQUEST_INSTALL_PACKAGES",
        "android.permission.WRITE_SETTINGS",
        "android.permission.BIND_ACCESSIBILITY_SERVICE",
        "android.permission.BIND_DEVICE_ADMIN",
        "android.permission.WRITE_SECURE_SETTINGS",
    }
)

_COMPOUND_VITALS_RE = re.compile(
    r"^echo ===GT_V12D_MEMINFO===; "
    r"dumpsys meminfo (?P<pkg1>[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)+); "
    r"echo ===GT_V12D_GFXINFO===; "
    r"dumpsys gfxinfo (?P<pkg2>[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)+); "
    r"echo ===GT_V12D_LOGCAT===; "
    r"logcat -d -b crash (?:-t 200|-T '[0-9T:\-.\s]{4,32}'); "
    r"echo ===GT_V12D_LOGCAT_RC:\$\?===\Z"
)

_COMPOUND_CLEAR_PREFIX_RE = re.compile(
    r"^pm clear (?P<pkg>[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)+) && (?P<rest>.+)\Z"
)

_COMPOUND_GRANT_CLAUSE_RE = re.compile(
    r"^\(pm grant (?P<pkg>[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)+) "
    r"(?P<perm>android\.permission\.[A-Z0-9_]{3,64}) >/dev/null 2>&1 \|\| true\)\Z"
)


def _validate_allowlisted_compound_shell(
    script: str,
    *,
    allow_app_data_isolation: bool,
    auth_set: set[str],
) -> tuple[bool, Optional[str]]:
    """
    Validate strictly allowlisted V12-D single-roundtrip compound ADB shell commands so zero
    production ADB calls bypass centralized policy enforcement in `validate_adb_command_safety`.
    """
    if not script or "\n" in script or "\r" in script:
        return False, "forbidden_shell_metacharacter"

    for pattern, reason in FORBIDDEN_COMMAND_PATTERNS:
        if pattern.search(script):
            return False, reason

    # 1. Allowlisted read-only compound vitals probe (`collect_app_vitals_compound`)
    m_vitals = _COMPOUND_VITALS_RE.match(script)
    if m_vitals:
        pkg1 = m_vitals.group("pkg1")
        pkg2 = m_vitals.group("pkg2")
        if pkg1 == pkg2 and is_valid_android_package(pkg1):
            return True, None
        return False, "forbidden_shell_metacharacter"

    # 2. Allowlisted isolated customer AUT `pm clear` + safe runtime `pm grant` (`run_inter_identity_cleanup`)
    m_clear = _COMPOUND_CLEAR_PREFIX_RE.match(script)
    if m_clear:
        pkg = m_clear.group("pkg")
        rest = m_clear.group("rest")
        if not is_valid_android_package(pkg):
            return False, "forbidden_shell_metacharacter"
        if is_protected_resident_package(pkg):
            return False, "forbidden_protected_resident_package"
        if not allow_app_data_isolation or pkg not in auth_set:
            return False, "forbidden_unauthorized_pm_clear"
        clauses = rest.split(" && ")
        if not clauses or len(clauses) > 20:
            return False, "forbidden_shell_metacharacter"
        for clause in clauses:
            m_grant = _COMPOUND_GRANT_CLAUSE_RE.match(clause)
            if not m_grant or m_grant.group("pkg") != pkg:
                return False, "forbidden_shell_metacharacter"
            if m_grant.group("perm") in DISALLOWED_COMPOUND_GRANT_PERMISSIONS:
                return False, "forbidden_disallowed_permission_grant"
        return True, None

    return False, "forbidden_shell_metacharacter"


class ForbiddenAdbCommandError(ValueError):
    """Raised when an unauthorized, destructive, or credential-scraping ADB command is attempted (C-016)."""

    def __init__(self, reason_code: str, message: str):
        super().__init__(message)
        self.reason_code = reason_code


def _extract_uninstall_target(arg_list: list[str]) -> Optional[str]:
    """Extract target package from `adb uninstall`, `shell pm uninstall`, or `shell cmd package uninstall`."""
    lower = [a.strip().lower() for a in arg_list]
    if not lower:
        return None

    start_idx: Optional[int] = None
    if lower[0] == "uninstall":
        start_idx = 1
    elif len(lower) >= 3 and lower[0] == "shell" and lower[1] == "pm" and lower[2] == "uninstall":
        start_idx = 3
    elif (
        len(lower) >= 4
        and lower[0] == "shell"
        and lower[1] == "cmd"
        and lower[2] == "package"
        and lower[3] == "uninstall"
    ):
        start_idx = 4

    if start_idx is None:
        return None

    idx = start_idx
    while idx < len(arg_list):
        tok = arg_list[idx].strip()
        if tok in ("-k", "--keep-data"):
            idx += 1
            continue
        if tok in ("--user", "-u") and idx + 1 < len(arg_list):
            idx += 2
            continue
        if tok.startswith("-"):
            idx += 1
            continue
        return tok
    return ""


def validate_adb_command_safety(
    args: Sequence[str],
    *,
    allow_app_data_isolation: bool = False,
    allow_ephemeral_apk_lifecycle: bool = False,
    authorized_packages: Optional[Iterable[str]] = None,
) -> tuple[bool, Optional[str]]:
    """
    C-016 / V12-D — Validate ADB argv tokens before execution.
    - Rejects destructive wipes, account/credential commands, Play Store automation, billing intents,
      global logcat clears, device reboots, shell metacharacters, and unauthorized package mutations.
    - STRICTLY FORBIDS `uninstall` or `pm clear` on ANY package in `PROTECTED_RESIDENT_PACKAGES`
      under ALL circumstances.
    - Allows `install -r -g [--fastdeploy]`, `cmd package uninstall <pkg>`, and `pm clear <pkg>`
      ONLY for non-protected, allowlisted customer AUT packages when explicitly opted in via
      `allow_app_data_isolation=True` / `allow_ephemeral_apk_lifecycle=True`.
    """
    if not args:
        return False, "empty_adb_command"

    arg_list = [str(a) for a in args]
    auth_set = set(authorized_packages or [])

    if (
        len(arg_list) == 2
        and arg_list[0].strip().lower() == "shell"
        and SHELL_METACHAR_RE.search(arg_list[1])
    ):
        return _validate_allowlisted_compound_shell(
            arg_list[1],
            allow_app_data_isolation=allow_app_data_isolation,
            auth_set=auth_set,
        )

    for tok in arg_list:
        if SHELL_METACHAR_RE.search(tok):
            return False, "forbidden_shell_metacharacter"

    joined = " ".join(arg_list)

    # Direct top-level ADB destructive subcommands
    first_sub = arg_list[0].strip().lower()
    if first_sub in ("reboot", "root", "remount", "sideload", "disable-verity"):
        return False, f"forbidden_adb_subcommand:{first_sub}"

    # Top-level `adb install ... <apk_path>` (V12-D closed-loop customer AUT install)
    if first_sub == "install":
        if not allow_ephemeral_apk_lifecycle:
            return False, "forbidden_adb_subcommand:install"
        if not auth_set:
            return False, "forbidden_unauthorized_apk_install"
        if any(is_protected_resident_package(p) for p in auth_set):
            return False, "forbidden_protected_resident_package"
        rest = arg_list[1:]
        if not rest:
            return False, "invalid_apk_install_args"
        apk_arg = rest[-1].strip()
        flags = [t.strip() for t in rest[:-1]]
        if not apk_arg.lower().endswith(".apk") or any(f not in ALLOWED_ADB_INSTALL_FLAGS for f in flags):
            return False, "invalid_apk_install_args"

    # Check uninstall (`adb uninstall`, `shell pm uninstall`, `shell cmd package uninstall`)
    uninstall_target = _extract_uninstall_target(arg_list)
    if uninstall_target is not None:
        if is_protected_resident_package(uninstall_target):
            return False, "forbidden_protected_resident_package"
        if not allow_ephemeral_apk_lifecycle:
            if first_sub == "uninstall":
                return False, "forbidden_adb_subcommand:uninstall"
            return False, "forbidden_package_mutation"
        if not is_valid_android_package(uninstall_target) or uninstall_target not in auth_set:
            return False, "forbidden_unauthorized_uninstall"
    elif re.search(r"\b(?:pm|cmd\s+package)\s+uninstall\b", joined, re.IGNORECASE):
        return False, "forbidden_package_mutation"

    # Check `pm clear <pkg>` carefully: NEVER allowed on protected resident packages;
    # otherwise allowed only when explicitly authorized for an allowlisted customer AUT.
    m_clear = re.search(r"\bpm\s+clear\s+([^\s]+)", joined, re.IGNORECASE)
    if m_clear:
        target_pkg = m_clear.group(1).strip()
        if is_protected_resident_package(target_pkg):
            return False, "forbidden_protected_resident_package"
        if not allow_app_data_isolation or target_pkg not in auth_set:
            return False, "forbidden_unauthorized_pm_clear"

    for pattern, reason in FORBIDDEN_COMMAND_PATTERNS:
        if pattern.search(joined):
            return False, reason

    return True, None


def safe_adb_exec(
    serial: str,
    *args: str,
    timeout: int = 15,
    runner_fn: Optional[RunnerFn] = None,
    allow_app_data_isolation: bool = False,
    allow_ephemeral_apk_lifecycle: bool = False,
    authorized_packages: Optional[Iterable[str]] = None,
) -> tuple[int, str, str]:
    """Execute an ADB command ONLY after passing `validate_adb_command_safety` (C-016 / V12-D)."""
    safe, reason = validate_adb_command_safety(
        args,
        allow_app_data_isolation=allow_app_data_isolation,
        allow_ephemeral_apk_lifecycle=allow_ephemeral_apk_lifecycle,
        authorized_packages=authorized_packages,
    )
    if not safe:
        raise ForbiddenAdbCommandError(
            reason or "forbidden_command",
            f"Blocked unauthorized/destructive ADB command ({reason}).",
        )
    return adb_exec(serial, *args, timeout=timeout, runner_fn=runner_fn)


def discover_device_state(
    serial: str,
    *,
    runner_fn: Optional[RunnerFn] = None,
) -> dict[str, Any]:
    """
    C-009 — Discover physical ADB device state explicitly distinguishing:
    `ready`, `offline`, `unauthorized`, and `disconnected`.
    Never exposes raw serials in returned metadata.
    """
    if not serial or not isinstance(serial, str):
        return {
            "serial_redacted": "[REDACTED_SERIAL]",
            "connection_state": "disconnected",
            "ready": False,
            "reason": "missing_serial",
            "transport_detail": None,
        }

    exec_fn = runner_fn or _default_subprocess_runner
    try:
        rc_list, list_out, list_err = exec_fn(["adb", "devices", "-l"], 6)
    except subprocess.TimeoutExpired:
        return {
            "serial_redacted": "[REDACTED_SERIAL]",
            "connection_state": "disconnected",
            "ready": False,
            "reason": "adb_timeout",
            "transport_detail": None,
        }
    except FileNotFoundError:
        return {
            "serial_redacted": "[REDACTED_SERIAL]",
            "connection_state": "disconnected",
            "ready": False,
            "reason": "adb_missing",
            "transport_detail": None,
        }
    except Exception as exc:
        return {
            "serial_redacted": "[REDACTED_SERIAL]",
            "connection_state": "disconnected",
            "ready": False,
            "reason": f"adb_error:{redact_log_text(str(exc), serials=[serial])[:80]}",
            "transport_detail": None,
        }

    combined_list = f"{list_out} {list_err}".lower()
    if rc_list == 127 or ("not found" in combined_list and "adb" in combined_list):
        return {
            "serial_redacted": "[REDACTED_SERIAL]",
            "connection_state": "disconnected",
            "ready": False,
            "reason": "adb_missing",
            "transport_detail": None,
        }
    if rc_list == 124 or "timeout" in combined_list:
        return {
            "serial_redacted": "[REDACTED_SERIAL]",
            "connection_state": "disconnected",
            "ready": False,
            "reason": "adb_timeout",
            "transport_detail": None,
        }

    if rc_list == 0 and "list of devices attached" in list_out.lower():
        for raw_line in list_out.splitlines()[1:]:
            line = raw_line.strip()
            if not line:
                continue
            parts = line.split()
            if len(parts) >= 2 and parts[0] == serial:
                adb_tok = parts[1].lower()
                detail_tokens = [tok for tok in parts[2:] if not tok.startswith("usb:")]
                detail = redact_log_text(" ".join(detail_tokens), serials=[serial]) or None
                if adb_tok == "device":
                    return {
                        "serial_redacted": "[REDACTED_SERIAL]",
                        "connection_state": "ready",
                        "ready": True,
                        "reason": "device",
                        "transport_detail": detail,
                    }
                if adb_tok == "offline":
                    return {
                        "serial_redacted": "[REDACTED_SERIAL]",
                        "connection_state": "offline",
                        "ready": False,
                        "reason": "device_offline",
                        "transport_detail": detail,
                    }
                if adb_tok == "unauthorized":
                    return {
                        "serial_redacted": "[REDACTED_SERIAL]",
                        "connection_state": "unauthorized",
                        "ready": False,
                        "reason": "device_unauthorized",
                        "transport_detail": detail,
                    }
                return {
                    "serial_redacted": "[REDACTED_SERIAL]",
                    "connection_state": "disconnected",
                    "ready": False,
                    "reason": f"device_{adb_tok}",
                    "transport_detail": detail,
                }
        return {
            "serial_redacted": "[REDACTED_SERIAL]",
            "connection_state": "disconnected",
            "ready": False,
            "reason": "device_not_found",
            "transport_detail": None,
        }

    # Fallback to `get-state` (e.g. test doubles mocking `get-state` directly)
    online, reason = is_device_online(serial, runner_fn=runner_fn)
    if online:
        conn_state = "ready"
    elif reason == "device_offline":
        conn_state = "offline"
    elif reason == "device_unauthorized":
        conn_state = "unauthorized"
    else:
        conn_state = "disconnected"
    return {
        "serial_redacted": "[REDACTED_SERIAL]",
        "connection_state": conn_state,
        "ready": online,
        "reason": reason,
        "transport_detail": None,
    }


def _parse_thermal_celsius_from_sysfs(raw_out: str) -> Optional[float]:
    clean = (raw_out or "").strip()
    if not clean:
        return None
    m = re.search(r"(-?\d+(?:\.\d+)?)", clean)
    if not m:
        return None
    val = float(m.group(1))
    if val >= 1000.0:
        val = val / 1000.0
    elif val >= 150.0:
        val = val / 10.0
    if -20.0 <= val <= 110.0:
        return round(val, 1)
    return None


def _parse_df_avail_mb(df_out: str) -> Optional[int]:
    if not df_out or not isinstance(df_out, str):
        return None
    lines = [ln.strip() for ln in df_out.splitlines() if ln.strip()]
    for ln in reversed(lines):
        if ln.lower().startswith("filesystem"):
            continue
        parts = ln.split()
        # Standard `df -k /data`: Filesystem 1K-blocks Used Available Use% Mounted
        if len(parts) >= 4 and parts[3].isdigit():
            avail_kb = int(parts[3])
            return avail_kb // 1024
        # Wrapped line where filesystem is on previous line: Blocks Used Avail Use% Mounted
        if len(parts) >= 3 and parts[2].isdigit() and parts[0].isdigit():
            avail_kb = int(parts[2])
            return avail_kb // 1024
    return None


def collect_device_preflight(
    serial: str,
    *,
    runner_fn: Optional[RunnerFn] = None,
    min_battery_pct: int = DEFAULT_MIN_BATTERY_PCT,
    max_thermal_c: float = DEFAULT_MAX_THERMAL_C,
    min_free_storage_mb: int = DEFAULT_MIN_FREE_STORAGE_MB,
    observed_at: Optional[str] = None,
) -> dict[str, Any]:
    """
    C-009, C-012, C-015 — Collect device hardware preflight telemetry & enforce safety thresholds.
    - Captures OS version, model, battery %, thermal °C (if supported), free `/data` storage MB,
      and connectivity state with explicit source, unit, status, and unavailable_reason.
    - Unmeasured / unsupported metrics stay `None` (NEVER `0`!).
    - Stops safely (`safe_to_run=False`, `unsafe_halt_reason='blocked_unsafe_device_condition:...'`)
      when battery < `min_battery_pct`, thermal >= `max_thermal_c`, or free storage < `min_free_storage_mb`.
    - NEVER scrapes Google account emails.
    """
    from datetime import datetime, timezone

    obs_iso = observed_at or datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    disc = discover_device_state(serial, runner_fn=runner_fn)
    conn_state = disc["connection_state"]

    if not disc["ready"]:
        unmeasured_reason = disc["reason"]
        return {
            "connection_state": conn_state,
            "ready": False,
            "safe_to_run": False,
            "unsafe_halt_reason": f"device_{conn_state}:{unmeasured_reason}",
            "model": None,
            "os_version": None,
            "sdk_int": None,
            "battery_pct": None,
            "thermal_c": None,
            "free_storage_mb": None,
            "connectivity": None,
            "observed_at": obs_iso,
            "health": {
                "connection_state": conn_state,
                "battery_pct": None,
                "thermal_c": None,
                "free_storage_mb": None,
                "connectivity": None,
                "unsafe_halt_reason": f"device_{conn_state}:{unmeasured_reason}",
                "observed_at": obs_iso,
            },
            "metric_sources": {
                "battery_pct": {"source": "dumpsys battery", "unit": "percent", "status": "not_measured", "unavailable_reason": unmeasured_reason},
                "thermal_c": {"source": "dumpsys battery/thermal", "unit": "celsius", "status": "not_measured", "unavailable_reason": unmeasured_reason},
                "free_storage_mb": {"source": "df -k /data", "unit": "MB", "status": "not_measured", "unavailable_reason": unmeasured_reason},
                "connectivity": {"source": "dumpsys connectivity", "unit": "state", "status": "not_measured", "unavailable_reason": unmeasured_reason},
            },
        }

    rc_model, model_out, _ = safe_adb_exec(serial, "shell", "getprop", "ro.product.model", timeout=6, runner_fn=runner_fn)
    rc_ver, ver_out, _ = safe_adb_exec(serial, "shell", "getprop", "ro.build.version.release", timeout=6, runner_fn=runner_fn)
    rc_sdk, sdk_out, _ = safe_adb_exec(serial, "shell", "getprop", "ro.build.version.sdk", timeout=6, runner_fn=runner_fn)
    rc_batt, batt_out, _ = safe_adb_exec(serial, "shell", "dumpsys", "battery", timeout=8, runner_fn=runner_fn)
    rc_df, df_out, _ = safe_adb_exec(serial, "shell", "df", "-k", "/data", timeout=8, runner_fn=runner_fn)
    rc_conn, conn_out, _ = safe_adb_exec(serial, "shell", "dumpsys", "connectivity", timeout=8, runner_fn=runner_fn)
    doze_disabled = disable_device_doze(serial, runner_fn=runner_fn)

    model = model_out if (rc_model == 0 and model_out) else None
    os_version = f"Android {ver_out}" if (rc_ver == 0 and ver_out) else None
    sdk_int: Optional[int] = int(sdk_out) if (rc_sdk == 0 and sdk_out.isdigit()) else None

    # Battery % & Battery thermal °C
    battery_pct: Optional[int] = None
    battery_status = "unsupported"
    battery_reason: Optional[str] = "battery_probe_unavailable"

    thermal_c: Optional[float] = None
    thermal_status = "unsupported"
    thermal_source = "dumpsys battery"
    thermal_reason: Optional[str] = "thermal_sensor_not_reported"

    if rc_batt == 124:
        battery_status = "timeout"
        battery_reason = "adb_timeout"
        thermal_status = "timeout"
        thermal_reason = "adb_timeout"
    elif rc_batt == 0 and batt_out:
        m_level = re.search(r"level:\s*(\d+)", batt_out)
        if m_level:
            val = int(m_level.group(1))
            if 0 <= val <= 100:
                battery_pct = val
                battery_status = "measured"
                battery_reason = None
            else:
                battery_status = "parse_error"
                battery_reason = "battery_level_out_of_range"
        else:
            battery_status = "unsupported"
            battery_reason = "battery_level_field_missing"

        m_temp = re.search(r"temperature:\s*(-?\d+)", batt_out)
        if m_temp:
            tenths = int(m_temp.group(1))
            c_val = round(tenths / 10.0, 1)
            if -20.0 <= c_val <= 110.0:
                thermal_c = c_val
                thermal_status = "measured"
                thermal_reason = None
            else:
                thermal_status = "parse_error"
                thermal_reason = "thermal_out_of_range"

    # Secondary read-only thermal probe only if battery dumpsys didn't expose temperature
    if thermal_c is None and thermal_status != "timeout":
        rc_th, th_out, _ = safe_adb_exec(
            serial, "shell", "cat", "/sys/class/thermal/thermal_zone0/temp", timeout=5, runner_fn=runner_fn
        )
        if rc_th == 124:
            thermal_status = "timeout"
            thermal_reason = "adb_timeout"
            thermal_source = "/sys/class/thermal/thermal_zone0/temp"
        elif rc_th == 0 and th_out:
            parsed_c = _parse_thermal_celsius_from_sysfs(th_out)
            if parsed_c is not None:
                thermal_c = parsed_c
                thermal_status = "measured"
                thermal_reason = None
                thermal_source = "/sys/class/thermal/thermal_zone0/temp"
            else:
                thermal_status = "unsupported"
                thermal_reason = "thermal_sensor_unparseable"
        else:
            thermal_status = "unsupported"
            thermal_reason = "thermal_sensor_unsupported_on_device"

    # Free storage MB on `/data`
    free_storage_mb: Optional[int] = None
    storage_status = "unsupported"
    storage_reason: Optional[str] = "storage_probe_unavailable"
    if rc_df == 124:
        storage_status = "timeout"
        storage_reason = "adb_timeout"
    elif rc_df == 0 and df_out:
        parsed_mb = _parse_df_avail_mb(df_out)
        if parsed_mb is not None and parsed_mb >= 0:
            free_storage_mb = parsed_mb
            storage_status = "measured"
            storage_reason = None
        else:
            storage_status = "parse_error"
            storage_reason = "df_output_unparseable"

    # Connectivity state
    connectivity: Optional[str] = None
    conn_status = "unsupported"
    conn_reason: Optional[str] = "connectivity_probe_unavailable"
    if rc_conn == 124:
        conn_status = "timeout"
        conn_reason = "adb_timeout"
    elif rc_conn == 0 and conn_out:
        low_c = conn_out.lower()
        if "wifi" in low_c and ("connected" in low_c or "validated" in low_c):
            connectivity = "connected_wifi"
            conn_status = "measured"
            conn_reason = None
        elif ("mobile" in low_c or "cellular" in low_c) and ("connected" in low_c or "validated" in low_c):
            connectivity = "connected_mobile"
            conn_status = "measured"
            conn_reason = None
        elif "validated" in low_c or "state: connected" in low_c or "connected/connected" in low_c:
            connectivity = "connected"
            conn_status = "measured"
            conn_reason = None
        elif "disconnected" in low_c or "no active network" in low_c:
            connectivity = "disconnected"
            conn_status = "measured"
            conn_reason = None
        else:
            connectivity = None
            conn_status = "unknown"
            conn_reason = "connectivity_state_unrecognized"

    # Evaluate safe hardware threshold guards (C-012)
    unsafe_reasons: list[str] = []
    if battery_pct is not None and battery_pct < min_battery_pct:
        unsafe_reasons.append(f"low_battery({battery_pct}%<{min_battery_pct}%)")
    if thermal_c is not None and thermal_c >= max_thermal_c:
        unsafe_reasons.append(f"high_thermal({thermal_c}C>={max_thermal_c}C)")
    if free_storage_mb is not None and free_storage_mb < min_free_storage_mb:
        unsafe_reasons.append(f"low_storage({free_storage_mb}MB<{min_free_storage_mb}MB)")

    unsafe_halt_reason = (
        f"blocked_unsafe_device_condition:{','.join(unsafe_reasons)}" if unsafe_reasons else None
    )
    safe_to_run = unsafe_halt_reason is None

    return {
        "connection_state": "ready",
        "ready": True,
        "safe_to_run": safe_to_run,
        "unsafe_halt_reason": unsafe_halt_reason,
        "model": model,
        "os_version": os_version,
        "sdk_int": sdk_int,
        "battery_pct": battery_pct,
        "thermal_c": thermal_c,
        "free_storage_mb": free_storage_mb,
        "connectivity": connectivity,
        "doze_disabled": doze_disabled,
        "observed_at": obs_iso,
        "health": {
            "connection_state": "ready",
            "battery_pct": battery_pct,
            "thermal_c": thermal_c,
            "free_storage_mb": free_storage_mb,
            "connectivity": connectivity,
            "unsafe_halt_reason": unsafe_halt_reason,
            "observed_at": obs_iso,
        },
        "metric_sources": {
            "battery_pct": {
                "source": "dumpsys battery",
                "unit": "percent",
                "status": battery_status,
                "unavailable_reason": battery_reason,
            },
            "thermal_c": {
                "source": thermal_source,
                "unit": "celsius",
                "status": thermal_status,
                "unavailable_reason": thermal_reason,
            },
            "free_storage_mb": {
                "source": "df -k /data",
                "unit": "MB",
                "status": storage_status,
                "unavailable_reason": storage_reason,
            },
            "connectivity": {
                "source": "dumpsys connectivity",
                "unit": "state",
                "status": conn_status,
                "unavailable_reason": conn_reason,
            },
        },
    }


def get_app_pid(
    serial: str,
    package_name: str,
    *,
    runner_fn: Optional[RunnerFn] = None,
) -> tuple[Optional[int], str]:
    """Read active PID of `package_name` for app-restart session invalidation checks (C-008)."""
    if not is_valid_android_package(package_name):
        return None, "invalid_package"
    rc, out, _ = safe_adb_exec(serial, "shell", "pidof", "-s", package_name, timeout=6, runner_fn=runner_fn)
    if rc == 124:
        return None, "adb_timeout"
    if rc == 127:
        return None, "adb_missing"
    if rc == 0 and out:
        first_tok = out.strip().split()[0]
        if first_tok.isdigit():
            return int(first_tok), "ok"
    return None, "not_running"


def capture_scoped_logcat(
    serial: str,
    package_name: str,
    *,
    pid: Optional[int] = None,
    lines: int = 200,
    runner_fn: Optional[RunnerFn] = None,
    extra_secrets: Optional[Iterable[str]] = None,
    serials: Optional[Iterable[str]] = None,
) -> dict[str, Any]:
    """
    C-022 — Capture read-only scoped logcat (NEVER runs `logcat -c`) and redact PII, tokens, and serials.
    """
    args = ["shell", "logcat", "-d", "-t", str(max(10, min(1000, int(lines))))]
    if pid is not None and pid > 0:
        args.append(f"--pid={int(pid)}")
    rc, out, err = safe_adb_exec(serial, *args, timeout=10, runner_fn=runner_fn)
    if rc == 124:
        return {"ok": False, "status": "timeout", "content": None, "sha256": None, "byte_size": 0, "redacted": True}
    if rc != 0:
        return {
            "ok": False,
            "status": "unavailable",
            "error": redact_log_text(err, extra_secrets=extra_secrets, serials=list(serials or []) + [serial])[:160],
            "content": None,
            "sha256": None,
            "byte_size": 0,
            "redacted": True,
        }

    scoped_lines = [
        ln
        for ln in (out or "").splitlines()
        if (pid is not None)
        or (package_name in ln)
        or ("FATAL EXCEPTION" in ln)
        or ("ANR in" in ln)
        or ("AndroidRuntime" in ln)
    ]
    if scoped_lines:
        joined = "\n".join(scoped_lines[:lines])
    else:
        # AUD-V12C-02: Emit deterministic redacted header on clean rc == 0 capture with 0 matching lines
        # so server artifact verification distinguishes clean empty capture (byte_size > 0) from missing.
        pid_label = str(int(pid)) if (pid is not None and pid > 0) else "any"
        joined = f"# scoped_logcat package={package_name} pid={pid_label} matched_lines=0 rc=0\n"
    all_serials = list(serials or []) + [serial]
    redacted_text = redact_log_text(joined, extra_secrets=extra_secrets, serials=all_serials)
    raw_bytes = redacted_text.encode("utf-8")
    digest = hashlib.sha256(raw_bytes).hexdigest()
    return {
        "ok": True,
        "status": "present",
        "content": redacted_text,
        "sha256": digest,
        "byte_size": len(raw_bytes),
        "redacted": True,
    }


def is_sensitive_screen(
    foreground_package: Optional[str],
    target_package: str,
    ui_nodes: Optional[Sequence[Mapping[str, Any]]] = None,
) -> tuple[bool, Optional[str]]:
    """Detect whether the current screen is sensitive (Google account picker, auth, settings, billing, external)."""
    fg = (foreground_package or "").strip()
    if fg in SENSITIVE_SCREEN_PACKAGES:
        return True, f"sensitive_package:{fg}"
    if fg and fg != target_package:
        return True, f"outside_target_package:{fg}"
    for node in ui_nodes or []:
        node_pkg = str(node.get("pkg") or "").strip()
        if node_pkg in SENSITIVE_SCREEN_PACKAGES:
            return True, f"sensitive_node_package:{node_pkg}"
        combined = f"{node.get('text') or ''} {node.get('desc') or ''} {node.get('res_id') or ''}".lower()
        if "@" in combined and re.search(r"[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}", combined):
            return True, "sensitive_email_visible"
        for kw in SENSITIVE_SCREEN_KEYWORDS:
            if kw in combined:
                return True, f"sensitive_keyword:{kw}"
    return False, None


def capture_authorized_screenshot(
    serial: str,
    target_package: str,
    *,
    authorized: bool = False,
    foreground_package: Optional[str] = None,
    ui_nodes: Optional[Sequence[Mapping[str, Any]]] = None,
    capture_bytes_fn: Optional[Callable[[str], Optional[bytes]]] = None,
    runner_fn: Optional[RunnerFn] = None,
) -> dict[str, Any]:
    """
    C-022 — Capture a screenshot ONLY when explicitly authorized AND NOT on a sensitive/account screen.
    V12-F (F-01): Returns `png_bytes` when captured so `cloud_daemon.py` can upload real PNG evidence to R2.
    """
    if not authorized:
        return {
            "captured": False,
            "status": "redacted_excluded",
            "reason": "screenshot_not_authorized",
            "sha256": None,
            "byte_size": 0,
            "redacted": True,
            "png_bytes": None,
        }

    sensitive, sens_reason = is_sensitive_screen(foreground_package, target_package, ui_nodes)
    if sensitive:
        return {
            "captured": False,
            "status": "redacted_excluded",
            "reason": f"excluded_sensitive_screen:{sens_reason}",
            "sha256": None,
            "byte_size": 0,
            "redacted": True,
            "png_bytes": None,
        }

    if capture_bytes_fn is not None:
        png_bytes = capture_bytes_fn(serial)
    elif runner_fn is not None:
        # Mock runner without explicit `capture_bytes_fn`: do not spawn host `adb` binary against synthetic serials.
        return {
            "captured": False,
            "status": "redacted_excluded",
            "reason": "screencap_not_configured_for_mock_runner",
            "sha256": None,
            "byte_size": 0,
            "redacted": True,
            "png_bytes": None,
        }
    else:
        try:
            proc = subprocess.run(
                ["adb", "-s", serial, "exec-out", "screencap", "-p"],
                capture_output=True,
                timeout=10,
                check=False,
            )
            png_bytes = proc.stdout if proc.returncode == 0 and proc.stdout else None
        except Exception:
            png_bytes = None

    if not png_bytes:
        return {
            "captured": False,
            "status": "missing",
            "reason": "screencap_unavailable",
            "sha256": None,
            "byte_size": 0,
            "redacted": True,
            "png_bytes": None,
        }

    return {
        "captured": True,
        "status": "present",
        "reason": "ok",
        "sha256": hashlib.sha256(png_bytes).hexdigest(),
        "byte_size": len(png_bytes),
        "redacted": True,
        "png_bytes": png_bytes,
    }
