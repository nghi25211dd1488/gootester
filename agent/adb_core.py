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

import re
import subprocess
import time
import xml.etree.ElementTree as ET
from typing import Any, Callable, Optional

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

REDACT_PATTERNS = (
    (re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"), "[REDACTED_EMAIL]"),
    (re.compile(r"Bearer\s+[A-Za-z0-9._\-+/=]+", re.IGNORECASE), "Bearer [REDACTED_TOKEN]"),
    (re.compile(r"\b(?:gt_live|gts|whsec|lease)_[A-Za-z0-9_\-+/=]{6,}\b"), "[REDACTED_SECRET]"),
    (re.compile(r"\b[0-9a-fA-F]{48,}\b"), "[REDACTED_HEX]"),
)


def redact_log_text(text: str) -> str:
    """Redact emails, tokens, and secret-like strings from log snippets."""
    redacted = text or ""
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


def ensure_device_awake_and_portrait(
    serial: str,
    *,
    runner_fn: Optional[RunnerFn] = None,
) -> tuple[bool, str]:
    """Check device online state, wake screen, dismiss keyguard, and set portrait lock."""
    online, reason = is_device_online(serial, runner_fn=runner_fn)
    if not online:
        return False, reason

    for step_args in (
        ("shell", "input", "keyevent", "224"),
        ("shell", "wm", "dismiss-keyguard"),
        ("shell", "settings", "put", "system", "accelerometer_rotation", "0"),
        ("shell", "settings", "put", "system", "user_rotation", "0"),
    ):
        rc, _, _ = adb_exec(serial, *step_args, timeout=5, runner_fn=runner_fn)
        if rc == 124:
            return False, "adb_timeout"
        if rc == 127:
            return False, "adb_missing"

    return True, "ok"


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
    runner_fn: Optional[RunnerFn] = None,
) -> tuple[list[dict[str, Any]], str]:
    """Dump current UI hierarchy XML and parse visible nodes."""
    rc_dump, _, _ = adb_exec(
        serial, "shell", "uiautomator", "dump", "/sdcard/gootester_ui.xml", timeout=10, runner_fn=runner_fn
    )
    if rc_dump == 124:
        return [], "adb_timeout"
    if rc_dump != 0:
        return [], "ui_dump_failed"

    rc_cat, xml_text, _ = adb_exec(serial, "shell", "cat", "/sdcard/gootester_ui.xml", timeout=8, runner_fn=runner_fn)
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
    ram_mb: Optional[float] = None
    ram_status = "not_measured"

    jank_pct: Optional[float] = None
    jank_status = "not_measured"

    crash_count: Optional[int] = None
    crash_status = "not_measured"

    anr_count: Optional[int] = None
    anr_status = "not_measured"

    redacted_crash_excerpt: Optional[str] = None

    # 1. RAM PSS via `dumpsys meminfo <package>`
    rc_mem, mem_out, _ = adb_exec(serial, "shell", "dumpsys", "meminfo", package_name, timeout=10, runner_fn=runner_fn)
    if rc_mem == 124:
        ram_status = "timeout"
    elif rc_mem != 0:
        ram_status = "not_measured"
    elif not mem_out or "no process found" in mem_out.lower():
        ram_status = "not_measured"
    else:
        m_pss = MEMINFO_PSS_RE.search(mem_out) or MEMINFO_TOTAL_RE.search(mem_out)
        if m_pss:
            kb = int(m_pss.group(1))
            if kb >= 0:
                ram_mb = round(kb / 1024.0, 2)
                ram_status = "measured"
            else:
                ram_status = "parse_error"
        else:
            ram_status = "parse_error"

    # 2. GFX Jank % via `dumpsys gfxinfo <package>`
    rc_gfx, gfx_out, _ = adb_exec(serial, "shell", "dumpsys", "gfxinfo", package_name, timeout=10, runner_fn=runner_fn)
    if rc_gfx == 124:
        jank_status = "timeout"
    elif rc_gfx != 0 or not gfx_out or "no process found" in gfx_out.lower():
        jank_status = "not_measured"
    else:
        m_total = GFXINFO_TOTAL_FRAMES_RE.search(gfx_out)
        m_jank = GFXINFO_JANK_RE.search(gfx_out)
        if m_total and int(m_total.group(1)) == 0:
            # Zero frames rendered means jank ratio cannot be measured
            jank_pct = None
            jank_status = "not_measured"
        elif m_jank:
            pct_val = float(m_jank.group(2))
            if 0.0 <= pct_val <= 100.0:
                jank_pct = round(pct_val, 2)
                jank_status = "measured"
            else:
                jank_status = "parse_error"
        else:
            jank_status = "parse_error"

    # 3. Scoped Crash & ANR count via `logcat -d -b crash` (NEVER clears global device logs!)
    logcat_args = ["shell", "logcat", "-d", "-b", "crash"]
    if log_since:
        logcat_args.extend(["-T", log_since])
    else:
        logcat_args.extend(["-t", "200"])

    rc_log, crash_out, _ = adb_exec(serial, *logcat_args, timeout=8, runner_fn=runner_fn)
    if rc_log == 124:
        crash_status = "timeout"
        anr_status = "timeout"
    elif rc_log != 0:
        crash_status = "not_measured"
        anr_status = "not_measured"
    else:
        # Command succeeded (rc == 0) within scope: true 0 is valid!
        pkg_re_escaped = re.escape(package_name)
        proc_matches = re.findall(rf"Process:\s*{pkg_re_escaped}(?:\b|,)", crash_out)
        anr_matches = re.findall(rf"ANR in\s+{pkg_re_escaped}(?:\b|\s|\()", crash_out)
        crash_count = len(proc_matches)
        anr_count = len(anr_matches)
        crash_status = "measured"
        anr_status = "measured"
        if crash_count > 0 or anr_count > 0:
            scoped_lines = [
                line for line in crash_out.splitlines()
                if package_name in line or "FATAL EXCEPTION" in line or "ANR in" in line
            ][:15]
            redacted_crash_excerpt = redact_log_text("\n".join(scoped_lines))[:1000]

    return {
        "ram_pss_mb": ram_mb,
        "ram_status": ram_status,
        "jank_pct": jank_pct,
        "jank_status": jank_status,
        "crash_count": crash_count,
        "crash_status": crash_status,
        "anr_count": anr_count,
        "anr_status": anr_status,
        "redacted_crash_excerpt": redacted_crash_excerpt,
    }
