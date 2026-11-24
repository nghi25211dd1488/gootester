"""
agent/app_runner.py — Honest, Scoped Android App QA Runner & Multi-Run Aggregator (V12)
---------------------------------------------------------------------------------------
Enforces WP5 Python Runner invariants (H01–H05):
- Precondition checks: device online/awake, authorized package allowlist, package installed,
  observed version_code verification, and foreground confirmation.
- Missing app, wrong version, or ADB offline/timeout NEVER return `passed` or `completed`!
- Scoped UI exploration blocks settings, billing/purchases, uninstall/delete, permission
  escalation, messaging, and external app navigation; records step-by-step expected/actual assertions.
- Multi-run aggregator computes averages and totals ONLY over `*_status == 'measured'` samples
  with explicit `sample_count` (never treats the last run as a fleet average).
- Real SHA-256 `manifest_sha256` computed over canonical run evidence bytes.
- Never automates multi-account Google Play opt-ins or scrapes device email lists.
"""

from __future__ import annotations

import hashlib
import json
import time
from datetime import datetime, timezone
from typing import Any, Callable, Iterable, Optional

from agent.adb_core import (
    RunnerFn,
    SleepFn,
    adb_exec,
    collect_app_vitals,
    dump_ui_nodes,
    ensure_device_awake_and_portrait,
    get_foreground_package,
    get_installed_package_info,
    is_valid_android_package,
    tap_xy,
)

BLOCKED_EXTERNAL_PACKAGES = frozenset(
    {
        "com.android.settings",
        "com.android.vending",
        "com.google.android.gms.billing",
        "com.android.packageinstaller",
        "com.google.android.packageinstaller",
        "com.android.permissioncontroller",
        "com.google.android.permissioncontroller",
        "com.android.dialer",
        "com.google.android.dialer",
        "com.android.messaging",
        "com.google.android.apps.messaging",
        "com.android.chrome",
    }
)

BLOCKED_ACTION_KEYWORDS = (
    "buy",
    "purchase",
    "subscribe",
    "subscription",
    "checkout",
    "pay now",
    "billing",
    "in-app purchase",
    "upgrade plan",
    "uninstall",
    "delete",
    "remove account",
    "erase",
    "factory reset",
    "logout",
    "sign out",
    "đăng xuất",
    "xóa",
    "settings",
    "system settings",
    "grant permission",
    "allow all",
    "accessibility service",
    "device admin",
    "send sms",
    "call now",
    "open in chrome",
    "open externally",
)

BLOCKED_RES_ID_KEYWORDS = (
    "billing",
    "purchase",
    "checkout",
    "subscribe",
    "uninstall",
    "delete",
    "remove",
    "logout",
    "sign_out",
    "settings",
    "permission",
)

ALLOWED_OPERATION_TYPES = frozenset(
    {
        "launch_smoke_tour",
        "version_update_patrol",
        "daily_patrol",
        "closed_loop_tour",
        "smoke_qa",
        "sequential_identity_qa",
        "v12c_sequential_qa",
    }
)


def is_ui_node_safe(node: dict[str, Any], target_package: str) -> tuple[bool, Optional[str]]:
    """
    Validate that a UI node belongs strictly to `target_package` and does not match
    unsafe actions (settings, billing, uninstall/delete, permission escalation, messaging, external intents).
    """
    pkg = (node.get("pkg") or "").strip()
    if pkg != target_package:
        if pkg in BLOCKED_EXTERNAL_PACKAGES:
            return False, f"blocked_external_package:{pkg}"
        return False, f"outside_target_package:{pkg or 'unknown'}"

    combined_label = f"{node.get('text') or ''} {node.get('desc') or ''}".strip().lower()
    for kw in BLOCKED_ACTION_KEYWORDS:
        if kw in combined_label:
            return False, f"blocked_action_keyword:{kw}"

    res_id = (node.get("res_id") or "").strip().lower()
    for kw in BLOCKED_RES_ID_KEYWORDS:
        if kw in res_id:
            return False, f"blocked_resource_id:{kw}"

    return True, None


def compute_manifest_sha256(manifest_body: dict[str, Any]) -> str:
    """Compute canonical SHA-256 hex digest over deterministic UTF-8 JSON bytes."""
    canonical_bytes = json.dumps(manifest_body, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    return hashlib.sha256(canonical_bytes).hexdigest()


def explore_app_screens(
    serial: str,
    package_name: str,
    max_steps: int = 4,
    *,
    runner_fn: Optional[RunnerFn] = None,
    sleep_fn: Optional[SleepFn] = None,
) -> dict[str, Any]:
    """
    H04 — Scoped safe UI exploration within `package_name`.
    - Blocks unsafe actions and external packages.
    - Records structured step-by-step `expected`/`actual`/`passed` assertions.
    """
    steps: list[dict[str, Any]] = []
    blocked_actions: list[dict[str, Any]] = []
    visited_labels: list[str] = []
    taps_executed = 0
    boundary_violations = 0
    _sleep = sleep_fn or time.sleep

    for idx in range(1, max(0, max_steps) + 1):
        fg, fg_status = get_foreground_package(serial, runner_fn=runner_fn)
        if fg_status in ("adb_timeout", "adb_missing"):
            steps.append(
                {
                    "case_id": f"ui_step_{idx}_foreground",
                    "action": "verify_foreground",
                    "expected": f"foreground == {package_name}",
                    "actual": f"error:{fg_status}",
                    "passed": False,
                }
            )
            return {
                "completed_steps": len(steps),
                "taps_executed": taps_executed,
                "visited_elements": visited_labels,
                "blocked_actions": blocked_actions,
                "boundary_violations": boundary_violations,
                "steps": steps,
                "aborted_reason": fg_status,
            }

        if fg and fg != package_name:
            boundary_violations += 1
            blocked_actions.append(
                {
                    "step": idx,
                    "reason": f"external_foreground_detected:{fg}",
                    "label": fg,
                }
            )
            steps.append(
                {
                    "case_id": f"ui_step_{idx}_boundary",
                    "action": "enforce_package_boundary",
                    "expected": f"foreground == {package_name}",
                    "actual": f"exited_to:{fg}; returned_back",
                    "passed": False,
                }
            )
            # Safely press Back without clicking inside the external app
            adb_exec(serial, "shell", "input", "keyevent", "4", timeout=5, runner_fn=runner_fn)
            _sleep(0.3)
            continue

        nodes, dump_status = dump_ui_nodes(serial, runner_fn=runner_fn)
        if dump_status != "ok":
            steps.append(
                {
                    "case_id": f"ui_step_{idx}_ui_dump",
                    "action": "dump_ui_hierarchy",
                    "expected": "ui_hierarchy_parsed",
                    "actual": dump_status,
                    "passed": False,
                }
            )
            continue

        safe_candidates: list[tuple[dict[str, Any], str]] = []
        for n in nodes:
            is_safe, block_reason = is_ui_node_safe(n, package_name)
            label = (n.get("text") or n.get("desc") or n.get("res_id") or "").strip()
            if not is_safe:
                blocked_actions.append(
                    {
                        "step": idx,
                        "reason": block_reason,
                        "label": label[:60],
                        "pkg": n.get("pkg") or "",
                    }
                )
                continue
            if n.get("clickable") and label and label not in visited_labels:
                safe_candidates.append((n, label))

        if safe_candidates:
            chosen_node, chosen_label = safe_candidates[0]
            rc_tap, _, _ = tap_xy(
                serial,
                chosen_node["cx"],
                chosen_node["cy"],
                pause=0.3,
                runner_fn=runner_fn,
                sleep_fn=_sleep,
            )
            fg_after, _ = get_foreground_package(serial, runner_fn=runner_fn)
            stayed_in_app = fg_after == package_name
            if not stayed_in_app and fg_after:
                boundary_violations += 1
                adb_exec(serial, "shell", "input", "keyevent", "4", timeout=5, runner_fn=runner_fn)
                _sleep(0.2)

            taps_executed += 1
            visited_labels.append(chosen_label[:48])
            steps.append(
                {
                    "case_id": f"ui_step_{idx}_tap",
                    "action": f"tap:{chosen_label[:48]}",
                    "expected": f"tap_rc==0 and foreground=={package_name}",
                    "actual": f"tap_rc={rc_tap}, foreground={fg_after or 'unknown'}",
                    "passed": rc_tap == 0 and stayed_in_app,
                }
            )
        else:
            rc_swipe, _, _ = adb_exec(
                serial, "shell", "input", "swipe", "360", "1000", "360", "520", "280", timeout=6, runner_fn=runner_fn
            )
            _sleep(0.2)
            steps.append(
                {
                    "case_id": f"ui_step_{idx}_scroll",
                    "action": "scroll_vertical_safe",
                    "expected": "swipe_rc==0",
                    "actual": f"swipe_rc={rc_swipe}",
                    "passed": rc_swipe == 0,
                }
            )

    return {
        "completed_steps": len(steps),
        "taps_executed": taps_executed,
        "visited_elements": visited_labels,
        "blocked_actions": blocked_actions,
        "boundary_violations": boundary_violations,
        "steps": steps,
        "aborted_reason": None,
    }


def _unmeasured_vitals(status: str = "not_measured") -> dict[str, Any]:
    return {
        "ram_pss_mb": None,
        "ram_status": status,
        "jank_pct": None,
        "jank_status": status,
        "crash_count": None,
        "crash_status": status,
        "anr_count": None,
        "anr_status": status,
        "redacted_crash_excerpt": None,
    }


def run_app_qa_session(
    serial: str,
    package_name: str,
    *,
    expected_version_code: Optional[int] = None,
    expected_version_name: Optional[str] = None,
    operation_type: str = "launch_smoke_tour",
    authorized_packages: Optional[Iterable[str]] = None,
    max_steps: int = 4,
    runner_fn: Optional[RunnerFn] = None,
    sleep_fn: Optional[SleepFn] = None,
    clock_fn: Optional[Callable[[], datetime]] = None,
) -> dict[str, Any]:
    """
    Execute a precondition-checked, scoped automated QA session against `package_name`.
    Returns structured honest outcome (`passed` | `failed` | `inconclusive`), reason_code,
    observed package/version, per-metric measurements & statuses, step assertions, and real `manifest_sha256`.
    """
    now_fn = clock_fn or (lambda: datetime.now(timezone.utc))
    started_dt = now_fn()
    started_iso = started_dt.isoformat().replace("+00:00", "Z")
    _sleep = sleep_fn or time.sleep
    steps: list[dict[str, Any]] = []

    def finalize(
        *,
        outcome: str,
        reason_code: str,
        observed_package: Optional[str],
        observed_version_code: Optional[int],
        observed_version_name: Optional[str],
        vitals: dict[str, Any],
        blocked_actions: list[dict[str, Any]],
        error_message: Optional[str] = None,
    ) -> dict[str, Any]:
        completed_dt = now_fn()
        completed_iso = completed_dt.isoformat().replace("+00:00", "Z")
        elapsed_sec = round(max(0.0, (completed_dt - started_dt).total_seconds()), 3)

        metrics = {
            "ram_pss_mb": vitals["ram_pss_mb"],
            "ram_status": vitals["ram_status"],
            "jank_pct": vitals["jank_pct"],
            "jank_status": vitals["jank_status"],
            "crash_count": vitals["crash_count"],
            "crash_status": vitals["crash_status"],
            "anr_count": vitals["anr_count"],
            "anr_status": vitals["anr_status"],
        }
        manifest_body = {
            "schema_version": "v12.1",
            "operation_type": operation_type,
            "requested_package": package_name,
            "expected_version_code": expected_version_code,
            "expected_version_name": expected_version_name,
            "observed_package": observed_package,
            "observed_version_code": observed_version_code,
            "observed_version_name": observed_version_name,
            "outcome": outcome,
            "reason_code": reason_code,
            "metrics": metrics,
            "steps": steps,
            "blocked_actions": blocked_actions,
            "started_at": started_iso,
            "completed_at": completed_iso,
            "elapsed_sec": elapsed_sec,
        }
        manifest_sha256 = compute_manifest_sha256(manifest_body)
        return {
            "ok": outcome == "passed",
            "outcome": outcome,
            "reason_code": reason_code,
            "error_message": error_message,
            "observed_package": observed_package,
            "observed_version_code": observed_version_code,
            "observed_version_name": observed_version_name,
            "metrics": metrics,
            "steps": steps,
            "blocked_actions": blocked_actions,
            "started_at": started_iso,
            "completed_at": completed_iso,
            "elapsed_sec": elapsed_sec,
            "manifest_sha256": manifest_sha256,
            "manifest": manifest_body,
        }

    # Precondition 0: Validate package format, operation allowlist, and package allowlist
    if operation_type not in ALLOWED_OPERATION_TYPES:
        steps.append(
            {
                "case_id": "precondition_operation",
                "action": "validate_operation_type",
                "expected": "operation in allowlist",
                "actual": f"unauthorized:{operation_type}",
                "passed": False,
            }
        )
        return finalize(
            outcome="failed",
            reason_code="UNAUTHORIZED_OPERATION",
            observed_package=None,
            observed_version_code=None,
            observed_version_name=None,
            vitals=_unmeasured_vitals("not_measured"),
            blocked_actions=[],
            error_message=f"Operation '{operation_type}' is not in the authorized allowlist.",
        )

    if not is_valid_android_package(package_name):
        steps.append(
            {
                "case_id": "precondition_package_format",
                "action": "validate_package_name",
                "expected": "valid android package ID",
                "actual": "invalid_package_format",
                "passed": False,
            }
        )
        return finalize(
            outcome="failed",
            reason_code="INVALID_PACKAGE",
            observed_package=None,
            observed_version_code=None,
            observed_version_name=None,
            vitals=_unmeasured_vitals("not_measured"),
            blocked_actions=[],
            error_message="Invalid Android package name.",
        )

    if authorized_packages is not None and package_name not in set(authorized_packages):
        steps.append(
            {
                "case_id": "precondition_package_allowlist",
                "action": "check_authorized_packages",
                "expected": f"{package_name} in authorized_packages",
                "actual": "not_authorized",
                "passed": False,
            }
        )
        return finalize(
            outcome="failed",
            reason_code="UNAUTHORIZED_PACKAGE",
            observed_package=None,
            observed_version_code=None,
            observed_version_name=None,
            vitals=_unmeasured_vitals("not_measured"),
            blocked_actions=[],
            error_message=f"Package '{package_name}' is not in authorized_packages.",
        )

    # Precondition 1: Device online & awake (H01)
    awake_ok, awake_reason = ensure_device_awake_and_portrait(serial, runner_fn=runner_fn)
    steps.append(
        {
            "case_id": "precondition_device_online",
            "action": "ensure_device_awake_and_portrait",
            "expected": "device online and awake",
            "actual": awake_reason,
            "passed": awake_ok,
        }
    )
    if not awake_ok:
        metric_stat = "timeout" if awake_reason == "adb_timeout" else "not_measured"
        reason_map = {
            "adb_missing": "ADB_MISSING",
            "adb_timeout": "ADB_TIMEOUT",
            "device_offline": "DEVICE_OFFLINE",
            "device_unauthorized": "DEVICE_UNAUTHORIZED",
            "device_not_found": "DEVICE_NOT_FOUND",
        }
        return finalize(
            outcome="inconclusive",
            reason_code=reason_map.get(awake_reason, "ADB_OFFLINE_OR_TIMEOUT"),
            observed_package=None,
            observed_version_code=None,
            observed_version_name=None,
            vitals=_unmeasured_vitals(metric_stat),
            blocked_actions=[],
            error_message=f"Device unavailable: {awake_reason}",
        )

    # Precondition 2: Package installed & version check (H02)
    pkg_info = get_installed_package_info(serial, package_name, runner_fn=runner_fn)
    if pkg_info["status"] in ("adb_timeout", "adb_missing", "adb_error"):
        steps.append(
            {
                "case_id": "precondition_app_installed",
                "action": "check_installed_package",
                "expected": f"{package_name} installed",
                "actual": pkg_info["status"],
                "passed": False,
            }
        )
        return finalize(
            outcome="inconclusive",
            reason_code="ADB_TIMEOUT" if pkg_info["status"] == "adb_timeout" else "ADB_ERROR",
            observed_package=None,
            observed_version_code=None,
            observed_version_name=None,
            vitals=_unmeasured_vitals("timeout" if pkg_info["status"] == "adb_timeout" else "not_measured"),
            blocked_actions=[],
            error_message=f"Package probe failed: {pkg_info['status']}",
        )

    if not pkg_info["installed"]:
        steps.append(
            {
                "case_id": "precondition_app_installed",
                "action": "check_installed_package",
                "expected": f"{package_name} installed",
                "actual": "not_installed",
                "passed": False,
            }
        )
        return finalize(
            outcome="failed",
            reason_code="APP_NOT_INSTALLED",
            observed_package=None,
            observed_version_code=None,
            observed_version_name=None,
            vitals=_unmeasured_vitals("not_measured"),
            blocked_actions=[],
            error_message=f"Target package '{package_name}' is not installed on device.",
        )

    obs_vcode = pkg_info["version_code"]
    obs_vname = pkg_info["version_name"]
    steps.append(
        {
            "case_id": "precondition_app_installed",
            "action": "check_installed_package",
            "expected": f"{package_name} installed",
            "actual": f"installed (versionCode={obs_vcode}, versionName={obs_vname})",
            "passed": True,
        }
    )

    if expected_version_code is not None:
        if obs_vcode is None:
            steps.append(
                {
                    "case_id": "precondition_version_match",
                    "action": "verify_version_code",
                    "expected": f"versionCode == {expected_version_code}",
                    "actual": "unparseable",
                    "passed": False,
                }
            )
            return finalize(
                outcome="inconclusive",
                reason_code="VERSION_UNPARSEABLE",
                observed_package=package_name,
                observed_version_code=None,
                observed_version_name=obs_vname,
                vitals=_unmeasured_vitals("not_measured"),
                blocked_actions=[],
                error_message="Installed package versionCode could not be parsed.",
            )
        if obs_vcode != expected_version_code:
            steps.append(
                {
                    "case_id": "precondition_version_match",
                    "action": "verify_version_code",
                    "expected": f"versionCode == {expected_version_code}",
                    "actual": f"versionCode == {obs_vcode}",
                    "passed": False,
                }
            )
            return finalize(
                outcome="failed",
                reason_code="VERSION_MISMATCH",
                observed_package=package_name,
                observed_version_code=obs_vcode,
                observed_version_name=obs_vname,
                vitals=_unmeasured_vitals("not_measured"),
                blocked_actions=[],
                error_message=f"Expected versionCode {expected_version_code}, observed {obs_vcode}.",
            )
        steps.append(
            {
                "case_id": "precondition_version_match",
                "action": "verify_version_code",
                "expected": f"versionCode == {expected_version_code}",
                "actual": f"versionCode == {obs_vcode}",
                "passed": True,
            }
        )

    # Precondition 3: Launch app & verify foreground
    rc_launch, _, launch_err = adb_exec(
        serial,
        "shell",
        "monkey",
        "-p",
        package_name,
        "-c",
        "android.intent.category.LAUNCHER",
        "1",
        timeout=10,
        runner_fn=runner_fn,
    )
    if rc_launch == 124:
        steps.append(
            {
                "case_id": "launch_app",
                "action": "launch_activity",
                "expected": "rc==0",
                "actual": "adb_timeout",
                "passed": False,
            }
        )
        return finalize(
            outcome="inconclusive",
            reason_code="ADB_TIMEOUT",
            observed_package=package_name,
            observed_version_code=obs_vcode,
            observed_version_name=obs_vname,
            vitals=_unmeasured_vitals("timeout"),
            blocked_actions=[],
            error_message="ADB timed out launching app.",
        )

    _sleep(0.5)
    fg_pkg, fg_status = get_foreground_package(serial, runner_fn=runner_fn)
    fg_ok = rc_launch == 0 and fg_status == "ok" and fg_pkg == package_name
    steps.append(
        {
            "case_id": "verify_foreground",
            "action": "check_foreground_package",
            "expected": f"foreground == {package_name}",
            "actual": f"launch_rc={rc_launch}, foreground={fg_pkg or fg_status}",
            "passed": fg_ok,
        }
    )
    if fg_status in ("adb_timeout", "adb_missing"):
        return finalize(
            outcome="inconclusive",
            reason_code="ADB_TIMEOUT" if fg_status == "adb_timeout" else "ADB_MISSING",
            observed_package=package_name,
            observed_version_code=obs_vcode,
            observed_version_name=obs_vname,
            vitals=_unmeasured_vitals("timeout" if fg_status == "adb_timeout" else "not_measured"),
            blocked_actions=[],
            error_message=f"Foreground verification failed due to {fg_status}.",
        )
    if not fg_ok:
        vitals_on_fail = collect_app_vitals(serial, package_name, runner_fn=runner_fn)
        return finalize(
            outcome="failed",
            reason_code="FOREGROUND_VERIFICATION_FAILED",
            observed_package=package_name,
            observed_version_code=obs_vcode,
            observed_version_name=obs_vname,
            vitals=vitals_on_fail,
            blocked_actions=[],
            error_message=f"App did not enter foreground (observed={fg_pkg or 'none'}, err={launch_err[:120]}).",
        )

    # Scoped safe UI exploration (H04)
    tour = explore_app_screens(serial, package_name, max_steps=max_steps, runner_fn=runner_fn, sleep_fn=_sleep)
    steps.extend(tour["steps"])

    if tour["aborted_reason"] in ("adb_timeout", "adb_missing"):
        return finalize(
            outcome="inconclusive",
            reason_code="ADB_TIMEOUT" if tour["aborted_reason"] == "adb_timeout" else "ADB_MISSING",
            observed_package=package_name,
            observed_version_code=obs_vcode,
            observed_version_name=obs_vname,
            vitals=_unmeasured_vitals("timeout" if tour["aborted_reason"] == "adb_timeout" else "not_measured"),
            blocked_actions=tour["blocked_actions"],
            error_message=f"Session interrupted: {tour['aborted_reason']}",
        )

    # Collect honest vitals (H03)
    vitals = collect_app_vitals(serial, package_name, runner_fn=runner_fn)
    adb_exec(serial, "shell", "input", "keyevent", "3", timeout=5, runner_fn=runner_fn)

    # Determine honest run outcome
    crashes = vitals["crash_count"]
    anrs = vitals["anr_count"]
    if (vitals["crash_status"] == "measured" and crashes is not None and crashes > 0) or (
        vitals["anr_status"] == "measured" and anrs is not None and anrs > 0
    ):
        return finalize(
            outcome="failed",
            reason_code="CRASH_OR_ANR_DETECTED",
            observed_package=package_name,
            observed_version_code=obs_vcode,
            observed_version_name=obs_vname,
            vitals=vitals,
            blocked_actions=tour["blocked_actions"],
            error_message=f"Observed crash_count={crashes}, anr_count={anrs}.",
        )

    if any(
        vitals[k] == "timeout"
        for k in ("ram_status", "jank_status", "crash_status", "anr_status")
    ) and all(
        vitals[k] != "measured"
        for k in ("ram_status", "jank_status", "crash_status", "anr_status")
    ):
        return finalize(
            outcome="inconclusive",
            reason_code="VITALS_COLLECTION_TIMEOUT",
            observed_package=package_name,
            observed_version_code=obs_vcode,
            observed_version_name=obs_vname,
            vitals=vitals,
            blocked_actions=tour["blocked_actions"],
            error_message="All vitals probes timed out.",
        )

    return finalize(
        outcome="passed",
        reason_code="OK",
        observed_package=package_name,
        observed_version_code=obs_vcode,
        observed_version_name=obs_vname,
        vitals=vitals,
        blocked_actions=tour["blocked_actions"],
    )


def aggregate_run_telemetry(runs: list[dict[str, Any]]) -> dict[str, Any]:
    """
    H05 — Multi-run telemetry aggregator.
    - Preserves per-run samples without treating the last run as a fleet average.
    - Computes averages and totals ONLY over samples with `*_status == 'measured'` and non-None numeric values.
    """
    ram_vals: list[float] = []
    jank_vals: list[float] = []
    crash_vals: list[int] = []
    anr_vals: list[int] = []

    passed_runs = 0
    failed_runs = 0
    inconclusive_runs = 0
    per_run_samples: list[dict[str, Any]] = []

    for r in runs:
        outcome = r.get("outcome")
        if outcome == "passed":
            passed_runs += 1
        elif outcome == "failed":
            failed_runs += 1
        else:
            inconclusive_runs += 1

        m = r.get("metrics") if isinstance(r.get("metrics"), dict) else r
        if m.get("ram_status") == "measured" and isinstance(m.get("ram_pss_mb"), (int, float)):
            ram_vals.append(float(m["ram_pss_mb"]))
        if m.get("jank_status") == "measured" and isinstance(m.get("jank_pct"), (int, float)):
            jank_vals.append(float(m["jank_pct"]))
        if m.get("crash_status") == "measured" and isinstance(m.get("crash_count"), int):
            crash_vals.append(int(m["crash_count"]))
        if m.get("anr_status") == "measured" and isinstance(m.get("anr_count"), int):
            anr_vals.append(int(m["anr_count"]))

        per_run_samples.append(
            {
                "outcome": outcome,
                "reason_code": r.get("reason_code"),
                "observed_version_code": r.get("observed_version_code"),
                "manifest_sha256": r.get("manifest_sha256"),
                "ram_pss_mb": m.get("ram_pss_mb"),
                "ram_status": m.get("ram_status", "not_measured"),
                "jank_pct": m.get("jank_pct"),
                "jank_status": m.get("jank_status", "not_measured"),
                "crash_count": m.get("crash_count"),
                "crash_status": m.get("crash_status", "not_measured"),
                "anr_count": m.get("anr_count"),
                "anr_status": m.get("anr_status", "not_measured"),
            }
        )

    return {
        "total_runs": len(runs),
        "passed_runs": passed_runs,
        "failed_runs": failed_runs,
        "inconclusive_runs": inconclusive_runs,
        "ram_pss_mb": {
            "avg": round(sum(ram_vals) / len(ram_vals), 2) if ram_vals else None,
            "min": round(min(ram_vals), 2) if ram_vals else None,
            "max": round(max(ram_vals), 2) if ram_vals else None,
            "sample_count": len(ram_vals),
            "status": "measured" if ram_vals else "not_measured",
        },
        "jank_pct": {
            "avg": round(sum(jank_vals) / len(jank_vals), 2) if jank_vals else None,
            "min": round(min(jank_vals), 2) if jank_vals else None,
            "max": round(max(jank_vals), 2) if jank_vals else None,
            "sample_count": len(jank_vals),
            "status": "measured" if jank_vals else "not_measured",
        },
        "crash_count": {
            "total": sum(crash_vals) if crash_vals else None,
            "sample_count": len(crash_vals),
            "status": "measured" if crash_vals else "not_measured",
        },
        "anr_count": {
            "total": sum(anr_vals) if anr_vals else None,
            "sample_count": len(anr_vals),
            "status": "measured" if anr_vals else "not_measured",
        },
        "per_run_samples": per_run_samples,
    }
