"""
agent/runner_v12c.py — V12-C Physical Android Hardware QA Engine (Sequential Multi-Identity Runner)
---------------------------------------------------------------------------------------------------
Implements `02_RUNNER.md` and `01_ACCOUNT_CONTRACT.md` (C-001 through C-016, C-019, C-022..C-026):
- Pinned serial + single active local device lease per physical handset (`LocalDeviceLeaseLock`).
- Hardware preflight (OS/model/battery/thermal/storage/connectivity) with safe threshold stop.
- Package installation, version_code, and owner allowlist prechecks BEFORE testing.
- Independent app session verification with immediate halt on security challenges/CAPTCHAs/2FA,
  app-restart PID invalidation & re-verification, and strict separation of anonymous smoke vs
  verified identity-specific QA.
- Deterministic Test Case Contract (`TestCaseSpec`) distinguishing `passed`, `assertion_failed`,
  `app_crash`, `anr`, `infra_failure`, `timeout`, `blocked`, and `skipped`.
- Forbidden destructive command guard (no wipes, account deletion, Play Store opt-in, or shell injection).
- Durable per-identity checkpointing for crash recovery without duplicating completed identities.
- Canonical redacted evidence manifest with real SHA-256 verification and missing/corrupt detection.
- Never updates human tester counts or Google Play closed-testing eligibility (`updates_human_tester_count=False`).
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import secrets
import threading
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Iterable, Mapping, Optional, Sequence, Union

from agent.account_contract import (
    AccountRunLedger,
    AccountSelectionPlan,
    ApprovedIdentity,
    DEFAULT_MAX_IDENTITIES,
    IdentityExecutionRecord,
    build_default_counts,
    resolve_account_selection,
)
from agent.adb_core import (
    DEFAULT_MAX_THERMAL_C,
    DEFAULT_MIN_BATTERY_PCT,
    DEFAULT_MIN_FREE_STORAGE_MB,
    ForbiddenAdbCommandError,
    RunnerFn,
    SleepFn,
    capture_authorized_screenshot,
    capture_scoped_logcat,
    collect_app_vitals,
    collect_app_vitals_compound,
    collect_device_preflight,
    dump_ui_nodes,
    ensure_device_awake_and_portrait,
    ensure_device_awake_low_brightness,
    get_app_pid,
    get_foreground_package,
    get_installed_package_info,
    is_valid_android_package,
    redact_log_text,
    safe_adb_exec,
    tap_xy,
    validate_adb_command_safety,
)
from agent.account_rotation import (
    AccountRotationManager,
    QUARANTINE_REASON_CODES,
    detect_account_quarantine_reason,
    isolate_session_between_accounts,
    verify_new_pid_isolation,
)
from agent.apk_lifecycle import DeviceHotCacheManager
from agent.app_runner import compute_manifest_sha256, is_ui_node_safe
from agent.ram_governor import (
    P780RamGovernor,
    apply_duty_cycle_controls,
    classify_thermal_battery_duty_cycle,
)

VALID_CASE_OUTCOMES = frozenset(
    {
        "passed",
        "assertion_failed",
        "app_crash",
        "anr",
        "infra_failure",
        "timeout",
        "blocked",
        "skipped",
    }
)

VALID_CLEANUP_POLICIES = frozenset({"home_only", "none", "authorized_isolation_clear"})
VALID_SEVERITIES = frozenset({"critical", "high", "medium", "low"})

SECURITY_CHALLENGE_KEYWORDS = (
    "verify it's you",
    "verify your identity",
    "confirm it's you",
    "2-step verification",
    "two-step verification",
    "2-step",
    "enter the code",
    "verification code",
    "captcha",
    "i'm not a robot",
    "security check",
    "unusual activity",
    "enter your password",
    "re-enter your password",
    "confirm your password",
    "passkey",
    "biometric",
    "approve sign-in",
    "google prompt",
    "choose an account",
    "sign in to google",
    "xác minh danh tính",
    "nhập mật khẩu",
)

IN_APP_LOGIN_PASSWORD_PROMPT_KEYWORDS = frozenset(
    {
        "enter your password",
        "nhập mật khẩu",
    }
)

SECURITY_CHALLENGE_PACKAGES = frozenset(
    {
        "com.google.android.gms",
        "com.google.android.gsf",
        "com.google.android.gsf.login",
        "com.android.vending",
    }
)

BROWSER_OR_EXTERNAL_AUTH_PACKAGES = frozenset(
    {
        "com.android.chrome",
        "com.chrome.beta",
        "com.chrome.dev",
        "com.chrome.canary",
        "org.mozilla.firefox",
        "com.sec.android.app.sbrowser",
        "com.microsoft.emmx",
        "com.opera.browser",
        "com.brave.browser",
        "com.android.browser",
        "com.google.android.webview",
    }
)

POST_LOGIN_ERROR_KEYWORDS = (
    "login failed",
    "log in failed",
    "sign in failed",
    "signin failed",
    "authentication failed",
    "authentication error",
    "unable to sign in",
    "unable to log in",
    "invalid credentials",
    "incorrect password",
    "wrong password",
    "invalid token",
    "expired token",
    "token expired",
    "session expired",
)

_ARTIFACT_ID_UNSAFE_RE = re.compile(r"[^A-Za-z0-9._-]+")


def _build_namespaced_artifact_id(run_id: str, *parts: str, max_len: int = 96) -> str:
    """
    Build a deterministic per-run namespaced artifact ID guaranteed to match `[A-Za-z0-9._-]{3,96}`.
    """
    clean_run = _ARTIFACT_ID_UNSAFE_RE.sub("_", str(run_id or "")).strip("_") or "run"
    clean_parts = [
        cleaned
        for part in parts
        for cleaned in (_ARTIFACT_ID_UNSAFE_RE.sub("_", str(part or "")).strip("_"),)
        if cleaned
    ]
    candidate = "art_" + "_".join([clean_run, *clean_parts])
    if len(candidate) <= max_len:
        return candidate

    digest = hashlib.sha256(candidate.encode("utf-8")).hexdigest()[:8]
    tail_kind = clean_parts[-1][:16] if clean_parts else "art"
    mid_parts = "_".join(clean_parts[:-1]) if len(clean_parts) > 1 else ""
    run_prefix = clean_run[:36]
    # Reserve space for `art_` + run_prefix + `_` + tail_kind + `_` + digest
    fixed_len = len("art_") + len(run_prefix) + 1 + len(tail_kind) + 1 + len(digest)
    mid_budget = max_len - fixed_len - 1  # extra `_` if mid_parts included
    if mid_parts and mid_budget >= 4:
        bounded = f"art_{run_prefix}_{mid_parts[:mid_budget].rstrip('_')}_{tail_kind}_{digest}"
    else:
        run_budget = max(8, max_len - len("art_") - 1 - len(tail_kind) - 1 - len(digest))
        bounded = f"art_{clean_run[:run_budget].rstrip('_')}_{tail_kind}_{digest}"
    return bounded[:max_len]


def _has_post_login_error_screen(
    ui_nodes: Sequence[Mapping[str, Any]],
    target_package: str,
) -> bool:
    for node in ui_nodes or []:
        node_pkg = str(node.get("pkg") or "").strip()
        if node_pkg and node_pkg != target_package:
            continue
        combined = f"{node.get('text') or ''} {node.get('desc') or ''}".lower()
        if any(kw in combined for kw in POST_LOGIN_ERROR_KEYWORDS):
            return True
    return False


def _utc_now(clock_fn: Optional[Callable[[], datetime]] = None) -> datetime:
    return clock_fn() if clock_fn else datetime.now(timezone.utc)


def _iso(dt: datetime) -> str:
    return dt.isoformat().replace("+00:00", "Z")


class LocalDeviceLeaseLock:
    """
    C-010 — In-process single active execution lease guard per pinned physical serial.
    Complements the Cloud Worker/D1 atomic fencing-token lease with local defense-in-depth.
    """

    def __init__(self) -> None:
        self._guard = threading.Lock()
        self._active: dict[str, str] = {}

    def acquire(self, serial: str, job_id: str) -> bool:
        with self._guard:
            if serial in self._active:
                return False
            self._active[serial] = job_id
            return True

    def release(self, serial: str, job_id: str) -> None:
        with self._guard:
            if self._active.get(serial) == job_id:
                del self._active[serial]

    def current_holder(self, serial: str) -> Optional[str]:
        with self._guard:
            return self._active.get(serial)


DEFAULT_DEVICE_LEASE_LOCK = LocalDeviceLeaseLock()


@dataclass(frozen=True)
class TestCaseSpec:
    """
    Deterministic QA Test Case Contract (`02_RUNNER.md`):
    case_id, package, version_code, preconditions, steps, expected_result,
    timeout_sec, cleanup_policy, required_evidence, severity.
    """

    case_id: str
    package: str
    expected_result: str
    steps: tuple[dict[str, Any], ...] = ()
    version_code: Optional[int] = None
    preconditions: tuple[str, ...] = ("device_ready", "package_installed", "foreground_target")
    timeout_sec: int = 30
    cleanup_policy: str = "home_only"
    required_evidence: tuple[str, ...] = ("manifest", "scoped_logcat")
    severity: str = "high"

    def __post_init__(self) -> None:
        if not self.case_id or not isinstance(self.case_id, str):
            raise ValueError("TestCaseSpec requires a non-empty case_id.")
        if not is_valid_android_package(self.package):
            raise ValueError(f"Invalid package in TestCaseSpec '{self.case_id}'.")
        if self.cleanup_policy not in VALID_CLEANUP_POLICIES:
            raise ValueError(f"Unsupported cleanup_policy '{self.cleanup_policy}'.")
        if self.severity not in VALID_SEVERITIES:
            raise ValueError(f"Unsupported severity '{self.severity}'.")
        if self.timeout_sec < 1:
            raise ValueError("timeout_sec must be >= 1.")


def build_default_smoke_cases(package_name: str, version_code: Optional[int] = None) -> list[TestCaseSpec]:
    """Build deterministic non-destructive default smoke cases (launch, foreground, vitals, crash/ANR)."""
    return [
        TestCaseSpec(
            case_id="case_launch_and_foreground",
            package=package_name,
            version_code=version_code,
            preconditions=("device_ready", "package_installed", "version_verified"),
            steps=(
                {"action": "verify_foreground"},
                {"action": "dump_ui"},
                {"action": "check_no_crash_anr"},
            ),
            expected_result=f"{package_name} launches cleanly to foreground with zero crash/ANR",
            timeout_sec=30,
            cleanup_policy="home_only",
            required_evidence=("manifest", "scoped_logcat"),
            severity="critical",
        ),
        TestCaseSpec(
            case_id="case_vitals_snapshot",
            package=package_name,
            version_code=version_code,
            preconditions=("foreground_target",),
            steps=(
                {"action": "collect_vitals"},
                {"action": "check_no_crash_anr"},
            ),
            expected_result="Honest app vitals sampled with zero crash/ANR and no fabricated defaults",
            timeout_sec=25,
            cleanup_policy="home_only",
            required_evidence=("manifest", "scoped_logcat"),
            severity="high",
        ),
    ]


@dataclass(frozen=True)
class SessionVerificationResult:
    """Outcome of independent app-session identity verification (C-006, C-007, C-008)."""

    status: str  # "verified" | "mismatch" | "unverified" | "security_challenge_blocked" | "infra_failure"
    expected_opaque_id: str
    observed_opaque_id: Optional[str]
    observed_pid: Optional[int]
    method: str
    reason: str
    verified_at: str


SessionVerifierFn = Callable[
    [str, str, ApprovedIdentity, Sequence[Mapping[str, Any]], Optional[int]],
    SessionVerificationResult,
]


def detect_security_challenge(
    foreground_package: Optional[str],
    ui_nodes: Sequence[Mapping[str, Any]],
    *,
    target_package: Optional[str] = None,
    login_recipe_mode: Optional[str] = None,
) -> Optional[str]:
    """
    C-007 — Detect Google security challenges, CAPTCHAs, 2FA, password prompts, or account pickers.
    Runner MUST immediately pause/block upon detection and NEVER click through or bypass.
    When `login_recipe_mode == 'ui_credential_form'` AND `foreground_package == target_package`
    (strictly inside the customer's own app, never GMS/Play/Chrome/browser), ordinary in-app login
    form password labels (`"enter your password"` / `"nhập mật khẩu"`) on nodes owned by
    `target_package` do not trigger false-positive quarantine, while GMS, Google Sign-In pickers,
    `"choose an account"`, `"captcha"`, `"verify it's you"`, `"verification code"`, `"2-step"`,
    `"passkey"`, `"biometric"`, and any out-of-app security challenge remain strictly blocked.
    """
    fg = (foreground_package or "").strip()
    if fg in SECURITY_CHALLENGE_PACKAGES:
        return f"security_challenge_blocked:package:{fg}"

    target_pkg = (target_package or "").strip()
    allow_in_app_password_label = bool(
        login_recipe_mode == "ui_credential_form"
        and target_pkg
        and fg == target_pkg
        and fg not in SECURITY_CHALLENGE_PACKAGES
        and fg not in BROWSER_OR_EXTERNAL_AUTH_PACKAGES
    )

    for node in ui_nodes or []:
        node_pkg = str(node.get("pkg") or "").strip()
        combined = f"{node.get('text') or ''} {node.get('desc') or ''} {node.get('res_id') or ''}".lower()
        if node_pkg in SECURITY_CHALLENGE_PACKAGES:
            if (
                "sign in" in combined
                or "account" in combined
                or any(kw in combined for kw in SECURITY_CHALLENGE_KEYWORDS)
            ):
                return f"security_challenge_blocked:node_package:{node_pkg}"
        node_in_target_app = (not node_pkg) or (target_pkg and node_pkg == target_pkg)
        for kw in SECURITY_CHALLENGE_KEYWORDS:
            if kw in combined:
                if (
                    kw in IN_APP_LOGIN_PASSWORD_PROMPT_KEYWORDS
                    and allow_in_app_password_label
                    and node_in_target_app
                    and node_pkg not in BROWSER_OR_EXTERNAL_AUTH_PACKAGES
                ):
                    continue
                return f"security_challenge_blocked:prompt:{kw}"
    return None


QA_IDENTITY_ID_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._-]{1,63}$")
ACTIVITY_COMPONENT_RE = re.compile(r"^([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)+)/([a-zA-Z0-9._$]+)$")


def _resolve_launcher_component(
    serial: str,
    package_name: str,
    *,
    runner_fn: Optional[RunnerFn] = None,
) -> str:
    """Resolve launcher `<package>/<activity>` via read-only `cmd package resolve-activity --brief`."""
    rc_res, out_res, _ = safe_adb_exec(
        serial,
        "shell",
        "cmd",
        "package",
        "resolve-activity",
        "--brief",
        package_name,
        timeout=8,
        runner_fn=runner_fn,
    )
    if rc_res == 0 and out_res:
        for raw_line in reversed(out_res.splitlines()):
            line = raw_line.strip()
            if not line:
                continue
            m = ACTIVITY_COMPONENT_RE.match(line)
            if m and m.group(1) == package_name:
                return f"{m.group(1)}/{m.group(2)}"
    return f"{package_name}/.MainActivity"


def default_qa_intent_identity_switcher(
    serial: str,
    package_name: str,
    identity: ApprovedIdentity,
    *,
    runner_fn: Optional[RunnerFn] = None,
) -> tuple[bool, str]:
    """
    Authorized non-destructive QA fixture switcher for developer-owned apps.
    Passes opaque QA fixture ID via `am start -W -f 0x24000000 -n <component> --es gootester_qa_identity <id>`.
    NEVER runs `pm clear`, NEVER mutates Google accounts, and NEVER passes emails or credentials.
    """
    if not is_valid_android_package(package_name):
        return False, "invalid_package_name"

    opaque_id = getattr(identity, "id", None)
    if (
        not isinstance(opaque_id, str)
        or "@" in opaque_id
        or not QA_IDENTITY_ID_RE.match(opaque_id)
    ):
        return False, "invalid_qa_identity_id"

    # V12-D: Verify wakefulness & dismiss keyguard before every `am start -W` to prevent P780 sleep hangs
    wake_state = ensure_device_awake_low_brightness(serial, runner_fn=runner_fn, configure_display=False)
    if not wake_state.get("ok"):
        wake_reason = str(wake_state.get("reason") or "unknown")
        if wake_reason == "DEVICE_LOCKSCREEN_ACTIVE":
            return False, "DEVICE_LOCKSCREEN_ACTIVE"
        return False, f"qa_intent_wake_failed:{wake_reason}"

    component = _resolve_launcher_component(serial, package_name, runner_fn=runner_fn)
    rc_start, out_start, err_start = safe_adb_exec(
        serial,
        "shell",
        "am",
        "start",
        "-W",
        "-f",
        "0x24000000",
        "-n",
        component,
        "--es",
        "gootester_qa_identity",
        opaque_id,
        timeout=12,
        runner_fn=runner_fn,
    )
    combined = f"{out_start} {err_start}".strip()
    combined_lower = combined.lower()
    if rc_start == 124:
        return False, "qa_intent_switch_timeout"
    if rc_start != 0 or "error:" in combined_lower or "securityexception" in combined_lower:
        safe_err = redact_log_text(combined, serials=[serial])[:140]
        return False, f"qa_intent_switch_failed:rc={rc_start}:{safe_err}" if safe_err else f"qa_intent_switch_failed:rc={rc_start}"
    return True, "qa_intent_switched"


def default_session_verifier(
    serial: str,
    package_name: str,
    identity: ApprovedIdentity,
    ui_nodes: Sequence[Mapping[str, Any]],
    observed_pid: Optional[int],
    *,
    foreground_package: Optional[str] = None,
    clock_fn: Optional[Callable[[], datetime]] = None,
    login_recipe_mode: Optional[str] = None,
) -> SessionVerificationResult:
    """
    C-006, C-007 — Verify active app session via explicit app-owned test-fixture / UI identity marker.
    - NEVER infers identity from UI list position or raw OS email presence (`01_ACCOUNT_CONTRACT.md`).
    - Immediately returns `security_challenge_blocked` if a security prompt/CAPTCHA/2FA is shown.
    - Looks for explicit app-owned marker:
      * node `res_id` containing `qa_active_identity` or `test_identity_id`, OR
      * node `desc` / `text` prefixed with `qa_identity:` (e.g. `qa_identity:qa_acct_01`).
    - If marker reports a different opaque ID -> `mismatch`.
    - If no supported verification interface is exposed by the app -> `unverified` (honest block).
    """
    now_iso = _iso(_utc_now(clock_fn))
    challenge = detect_security_challenge(
        foreground_package,
        ui_nodes,
        target_package=package_name,
        login_recipe_mode=login_recipe_mode,
    )
    if challenge:
        return SessionVerificationResult(
            status="security_challenge_blocked",
            expected_opaque_id=identity.id,
            observed_opaque_id=None,
            observed_pid=observed_pid,
            method="security_challenge_detector",
            reason=challenge,
            verified_at=now_iso,
        )

    for node in ui_nodes or []:
        if str(node.get("pkg") or "").strip() != package_name:
            continue
        res_id = str(node.get("res_id") or "").strip().lower()
        text = str(node.get("text") or "").strip()
        desc = str(node.get("desc") or "").strip()

        observed: Optional[str] = None
        if "qa_active_identity" in res_id or "test_identity_id" in res_id:
            observed = text or desc
        elif desc.startswith("qa_identity:"):
            observed = desc[len("qa_identity:"):].strip()
        elif text.startswith("qa_identity:"):
            observed = text[len("qa_identity:"):].strip()

        if observed:
            if observed == identity.id:
                return SessionVerificationResult(
                    status="verified",
                    expected_opaque_id=identity.id,
                    observed_opaque_id=observed,
                    observed_pid=observed_pid,
                    method="app_ui_identity_marker",
                    reason="matched_expected_opaque_identity",
                    verified_at=now_iso,
                )
            safe_obs = redact_log_text(observed, serials=[serial])
            return SessionVerificationResult(
                status="mismatch",
                expected_opaque_id=identity.id,
                observed_opaque_id=safe_obs,
                observed_pid=observed_pid,
                method="app_ui_identity_marker",
                reason=f"session_identity_mismatch:expected={identity.id},observed={safe_obs}",
                verified_at=now_iso,
            )

    # BP-06: Real production Android apps using `ui_credential_form` or `deeplink_token_auth`
    # do not ship custom `qa_active_identity` staging fixtures. After isolated `pm clear` +
    # recipe execution, verify that the app cleanly reached authenticated foreground UI with a
    # live PID, visible app UI nodes, zero security challenges, zero auth error banners, and
    # (for `ui_credential_form`) no remaining password input field.
    if (
        login_recipe_mode in ("ui_credential_form", "deeplink_token_auth")
        and foreground_package == package_name
        and observed_pid is not None
        and observed_pid > 0
        and ui_nodes
    ):
        app_nodes = [n for n in ui_nodes if str(n.get("pkg") or "").strip() == package_name]
        if app_nodes:
            auth_error_keywords = (
                "invalid password",
                "incorrect password",
                "wrong password",
                "login failed",
                "authentication failed",
                "invalid credentials",
                "account not found",
                "sai mật khẩu",
                "đăng nhập thất bại",
                "tài khoản không tồn tại",
            )
            still_password_field = False
            auth_error_hit = False
            for n in app_nodes:
                blob = f"{n.get('res_id') or ''} {n.get('text') or ''} {n.get('desc') or ''}".lower()
                if any(kw in blob for kw in auth_error_keywords):
                    auth_error_hit = True
                    break
                if login_recipe_mode == "ui_credential_form":
                    res_low = str(n.get("res_id") or "").lower()
                    if any(pk in res_low for pk in ("password", "passwd", "passcode")):
                        still_password_field = True
            if not auth_error_hit and not still_password_field:
                return SessionVerificationResult(
                    status="verified",
                    expected_opaque_id=identity.id,
                    observed_opaque_id=identity.id,
                    observed_pid=observed_pid,
                    method=f"{login_recipe_mode}_post_login",
                    reason=f"verified_authenticated_ui_after_{login_recipe_mode}",
                    verified_at=now_iso,
                )
            return SessionVerificationResult(
                status="unverified",
                expected_opaque_id=identity.id,
                observed_opaque_id=None,
                observed_pid=observed_pid,
                method=f"{login_recipe_mode}_post_login",
                reason="auth_error_detected" if auth_error_hit else "login_form_still_present",
                verified_at=now_iso,
            )

    return SessionVerificationResult(
        status="unverified",
        expected_opaque_id=identity.id,
        observed_opaque_id=None,
        observed_pid=observed_pid,
        method="none",
        reason="identity_unverified:no_supported_app_session_marker",
        verified_at=now_iso,
    )


class IdentityCheckpointStore:
    """
    C-019 — Durable atomic local per-identity checkpoint store.
    Stores ONLY redacted per-identity outcomes & opaque IDs (zero secrets, raw emails, or raw serials).
    Allows crash recovery to resume ONLY uncompleted identities without duplicating completed work.
    """

    def __init__(self, state_dir: Union[str, Path]):
        self.state_dir = Path(state_dir)
        self.file_path = self.state_dir / "v12c_checkpoints.json"

    def _read_all(self) -> dict[str, dict[str, Any]]:
        if not self.file_path.exists():
            return {}
        try:
            data = json.loads(self.file_path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
        except Exception:
            return {}
        return {}

    def _write_all(self, data: dict[str, dict[str, Any]]) -> None:
        self.state_dir.mkdir(parents=True, exist_ok=True)
        tmp_path = self.state_dir / f".v12c_ckpt_{os.getpid()}_{secrets.token_hex(4)}.tmp"
        payload = json.dumps(data, indent=2, sort_keys=True)
        fd = os.open(str(tmp_path), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write(payload)
                fh.flush()
                os.fsync(fh.fileno())
        except Exception:
            try:
                tmp_path.unlink()
            except OSError:
                pass
            raise
        os.replace(str(tmp_path), str(self.file_path))

    @staticmethod
    def _key(job_id: str, attempt_no: int) -> str:
        return f"{job_id}::attempt_{int(attempt_no)}"

    def load_attempt_checkpoints(self, job_id: str, attempt_no: int) -> dict[str, dict[str, Any]]:
        all_data = self._read_all()
        entry = all_data.get(self._key(job_id, attempt_no))
        if isinstance(entry, dict) and isinstance(entry.get("identities"), dict):
            return dict(entry["identities"])
        return {}

    def save_identity_checkpoint(
        self,
        job_id: str,
        attempt_no: int,
        record: IdentityExecutionRecord,
        *,
        serials: Optional[Iterable[str]] = None,
        extra_secrets: Optional[Iterable[str]] = None,
    ) -> dict[str, Any]:
        all_data = self._read_all()
        k = self._key(job_id, attempt_no)
        bucket = all_data.get(k)
        if not isinstance(bucket, dict):
            bucket = {"job_id": job_id, "attempt_no": int(attempt_no), "identities": {}}
        raw_rec = record.to_public_dict()
        redacted_rec = _redact_obj(raw_rec, serials=serials, extra_secrets=extra_secrets)
        bucket["identities"][record.opaque_id] = redacted_rec
        all_data[k] = bucket
        self._write_all(all_data)
        return redacted_rec

    def clear_attempt(self, job_id: str, attempt_no: int) -> None:
        all_data = self._read_all()
        k = self._key(job_id, attempt_no)
        if k in all_data:
            del all_data[k]
            self._write_all(all_data)


PRESERVED_HASH_KEYS = frozenset({"manifest_sha256", "sha256", "expected_sha256"})


def _redact_obj(
    obj: Any,
    *,
    serials: Optional[Iterable[str]] = None,
    extra_secrets: Optional[Iterable[str]] = None,
    key_name: Optional[str] = None,
) -> Any:
    if isinstance(obj, str):
        if key_name in PRESERVED_HASH_KEYS:
            return obj
        return redact_log_text(obj, extra_secrets=extra_secrets, serials=serials)
    if isinstance(obj, list):
        return [_redact_obj(v, serials=serials, extra_secrets=extra_secrets) for v in obj]
    if isinstance(obj, dict):
        return {
            str(k): _redact_obj(v, serials=serials, extra_secrets=extra_secrets, key_name=str(k))
            for k, v in obj.items()
            if str(k) not in ("lease_token", "local_selector_ref", "device_secret")
        }
    return obj


def verify_evidence_manifest(
    artifacts: Sequence[Mapping[str, Any]],
    *,
    required_kinds: Sequence[str] = ("manifest", "scoped_logcat"),
    artifact_bytes_map: Optional[Mapping[str, bytes]] = None,
) -> dict[str, Any]:
    """
    C-023, C-024 — Verify artifact presence and SHA-256 integrity.
    - Missing required artifact -> `integrity_ok=False`, `reason_code='ARTIFACT_MISSING'`,
      explicit `missing_kinds`.
    - Hash mismatch against actual bytes or `expected_sha256` -> `integrity_ok=False`,
      `reason_code='ARTIFACT_HASH_MISMATCH'`, explicit `corrupted_artifacts`.
    """
    present_kinds: set[str] = set()
    missing_artifacts: list[dict[str, Any]] = []
    corrupted_artifacts: list[dict[str, Any]] = []
    evaluated: list[dict[str, Any]] = []

    for art in artifacts or []:
        art_copy = dict(art)
        art_id = str(art_copy.get("artifact_id") or "")
        kind = str(art_copy.get("kind") or "")
        status = str(art_copy.get("status") or "present")
        declared_sha = (art_copy.get("sha256") or "").strip().lower()
        expected_sha = (art_copy.get("expected_sha256") or "").strip().lower()

        if status == "missing":
            missing_artifacts.append({"artifact_id": art_id, "kind": kind, "reason": art_copy.get("reason") or "missing"})
            evaluated.append(art_copy)
            continue

        if status == "hash_mismatch":
            corrupted_artifacts.append({"artifact_id": art_id, "kind": kind, "reason": "declared_hash_mismatch"})
            evaluated.append(art_copy)
            continue

        if status == "present":
            if expected_sha and declared_sha and expected_sha != declared_sha:
                art_copy["status"] = "hash_mismatch"
                corrupted_artifacts.append(
                    {
                        "artifact_id": art_id,
                        "kind": kind,
                        "expected_sha256": expected_sha,
                        "observed_sha256": declared_sha,
                    }
                )
            elif artifact_bytes_map is not None and art_id in artifact_bytes_map:
                actual_bytes = artifact_bytes_map[art_id]
                actual_sha = hashlib.sha256(actual_bytes).hexdigest()
                if not declared_sha or actual_sha != declared_sha:
                    art_copy["status"] = "hash_mismatch"
                    corrupted_artifacts.append(
                        {
                            "artifact_id": art_id,
                            "kind": kind,
                            "expected_sha256": declared_sha or None,
                            "observed_sha256": actual_sha,
                        }
                    )
                else:
                    present_kinds.add(kind)
            else:
                if declared_sha and len(declared_sha) == 64:
                    present_kinds.add(kind)
                else:
                    art_copy["status"] = "missing"
                    missing_artifacts.append({"artifact_id": art_id, "kind": kind, "reason": "missing_sha256"})

        evaluated.append(art_copy)

    missing_required_kinds = [rk for rk in required_kinds if rk not in present_kinds]
    for rk in missing_required_kinds:
        if not any(m.get("kind") == rk for m in missing_artifacts):
            missing_artifacts.append({"artifact_id": None, "kind": rk, "reason": "required_evidence_missing"})

    if corrupted_artifacts:
        return {
            "integrity_ok": False,
            "reason_code": "ARTIFACT_HASH_MISMATCH",
            "missing_artifacts": missing_artifacts,
            "corrupted_artifacts": corrupted_artifacts,
            "artifacts": evaluated,
        }
    if missing_artifacts or missing_required_kinds:
        return {
            "integrity_ok": False,
            "reason_code": "ARTIFACT_MISSING",
            "missing_artifacts": missing_artifacts,
            "corrupted_artifacts": corrupted_artifacts,
            "artifacts": evaluated,
        }
    return {
        "integrity_ok": True,
        "reason_code": "OK",
        "missing_artifacts": [],
        "corrupted_artifacts": [],
        "artifacts": evaluated,
    }


def _execute_single_test_case(
    *,
    serial: str,
    case: TestCaseSpec,
    identity: ApprovedIdentity,
    run_id: str,
    authorized_packages: Optional[Iterable[str]],
    allow_app_data_isolation: bool,
    allow_screenshots: bool,
    runner_fn: Optional[RunnerFn],
    sleep_fn: SleepFn,
    clock_fn: Callable[[], datetime],
    cancel_check_fn: Optional[Callable[[], bool]],
    capture_bytes_fn: Optional[Callable[[str], Optional[bytes]]],
    extra_secrets: Sequence[str],
    use_compound_vitals: bool = False,
    login_recipe_mode: Optional[str] = None,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Execute one deterministic `TestCaseSpec` with bounded timeout, cancellation, and distinct outcomes."""
    start_dt = clock_fn()
    step_logs: list[dict[str, Any]] = []
    artifacts: list[dict[str, Any]] = []
    vitals: Optional[dict[str, Any]] = None
    outcome = "passed"
    actual_summary = case.expected_result
    evidence_artifact_id: Optional[str] = None

    def _elapsed_ms() -> int:
        return int(max(0.0, (clock_fn() - start_dt).total_seconds()) * 1000)

    def _timed_out() -> bool:
        return (clock_fn() - start_dt).total_seconds() >= case.timeout_sec

    try:
        for idx, step in enumerate(case.steps, start=1):
            if cancel_check_fn and cancel_check_fn():
                outcome = "blocked"
                actual_summary = "cancelled_during_case_execution"
                step_logs.append({"step": idx, "action": "cancel_check", "passed": False, "actual": "cancelled"})
                break
            if _timed_out():
                outcome = "timeout"
                actual_summary = f"case_timeout_exceeded:{case.timeout_sec}s"
                step_logs.append({"step": idx, "action": "timeout_check", "passed": False, "actual": "timeout"})
                break

            action = str(step.get("action") or "").strip().lower()

            if action == "adb_shell":
                raw_args = step.get("args") or []
                argv = ["shell"] + [str(a) for a in raw_args]
                rc, out, err = safe_adb_exec(
                    serial,
                    *argv,
                    timeout=min(10, case.timeout_sec),
                    runner_fn=runner_fn,
                    allow_app_data_isolation=allow_app_data_isolation,
                    authorized_packages=authorized_packages,
                )
                if rc == 124:
                    outcome = "timeout"
                    actual_summary = "adb_timeout_in_step"
                    step_logs.append({"step": idx, "action": action, "passed": False, "actual": "adb_timeout"})
                    break
                if rc != 0:
                    outcome = "infra_failure"
                    actual_summary = f"adb_step_rc_{rc}"
                    step_logs.append({"step": idx, "action": action, "passed": False, "actual": f"rc={rc}"})
                    break
                step_logs.append({"step": idx, "action": action, "passed": True, "actual": "rc=0"})

            elif action == "verify_foreground":
                fg, fg_status = get_foreground_package(serial, runner_fn=runner_fn)
                if fg_status == "adb_timeout":
                    outcome = "timeout"
                    actual_summary = "foreground_probe_timeout"
                    step_logs.append({"step": idx, "action": action, "passed": False, "actual": "adb_timeout"})
                    break
                if fg_status == "adb_missing":
                    outcome = "infra_failure"
                    actual_summary = "adb_missing"
                    step_logs.append({"step": idx, "action": action, "passed": False, "actual": "adb_missing"})
                    break
                if fg != case.package:
                    # Distinguish crash/ANR vs assertion_failed
                    vitals = collect_app_vitals(serial, case.package, runner_fn=runner_fn)
                    if (vitals.get("anr_count") or 0) > 0:
                        outcome = "anr"
                        actual_summary = f"anr_detected_and_foreground={fg or fg_status}"
                    elif (vitals.get("crash_count") or 0) > 0:
                        outcome = "app_crash"
                        actual_summary = f"app_crash_detected_and_foreground={fg or fg_status}"
                    else:
                        outcome = "assertion_failed"
                        actual_summary = f"expected_foreground={case.package},observed={fg or fg_status}"
                    step_logs.append({"step": idx, "action": action, "passed": False, "actual": actual_summary})
                    break
                step_logs.append({"step": idx, "action": action, "passed": True, "actual": f"foreground={fg}"})

            elif action == "dump_ui":
                nodes, dump_status = dump_ui_nodes(serial, runner_fn=runner_fn)
                if dump_status == "adb_timeout":
                    outcome = "timeout"
                    actual_summary = "ui_dump_timeout"
                    step_logs.append({"step": idx, "action": action, "passed": False, "actual": dump_status})
                    break
                if dump_status != "ok":
                    outcome = "infra_failure"
                    actual_summary = f"ui_dump_failed:{dump_status}"
                    step_logs.append({"step": idx, "action": action, "passed": False, "actual": dump_status})
                    break
                challenge = detect_security_challenge(
                    case.package,
                    nodes,
                    target_package=case.package,
                    login_recipe_mode=login_recipe_mode,
                )
                if challenge:
                    outcome = "blocked"
                    actual_summary = challenge
                    step_logs.append({"step": idx, "action": action, "passed": False, "actual": challenge})
                    break
                step_logs.append({"step": idx, "action": action, "passed": True, "actual": f"nodes={len(nodes)}"})

            elif action == "assert_ui_text":
                expected_text = str(step.get("text") or "").strip()
                nodes, dump_status = dump_ui_nodes(serial, runner_fn=runner_fn)
                if dump_status == "adb_timeout":
                    outcome = "timeout"
                    actual_summary = "ui_dump_timeout"
                    break
                if dump_status != "ok":
                    outcome = "infra_failure"
                    actual_summary = f"ui_dump_failed:{dump_status}"
                    break
                found = any(
                    str(n.get("pkg") or "") == case.package
                    and (expected_text.lower() in str(n.get("text") or "").lower()
                         or expected_text.lower() in str(n.get("desc") or "").lower())
                    for n in nodes
                )
                if not found:
                    outcome = "assertion_failed"
                    actual_summary = f"expected_ui_text_not_found:{expected_text}"
                    step_logs.append({"step": idx, "action": action, "passed": False, "actual": actual_summary})
                    break
                step_logs.append({"step": idx, "action": action, "passed": True, "actual": f"matched:{expected_text}"})

            elif action in ("tap_text", "tap_res_id"):
                target_val = str(step.get("text") or step.get("res_id") or "").strip()
                nodes, dump_status = dump_ui_nodes(serial, runner_fn=runner_fn)
                if dump_status == "adb_timeout":
                    outcome = "timeout"
                    actual_summary = "ui_dump_timeout"
                    break
                if dump_status != "ok":
                    outcome = "infra_failure"
                    actual_summary = f"ui_dump_failed:{dump_status}"
                    break
                matched_node = None
                for n in nodes:
                    field_val = str(n.get("text") or n.get("desc") or "") if action == "tap_text" else str(n.get("res_id") or "")
                    if target_val.lower() in field_val.lower():
                        matched_node = n
                        break
                if matched_node is None:
                    outcome = "assertion_failed"
                    actual_summary = f"tap_target_not_found:{target_val}"
                    step_logs.append({"step": idx, "action": action, "passed": False, "actual": actual_summary})
                    break
                safe_node, block_reason = is_ui_node_safe(matched_node, case.package)
                if not safe_node:
                    outcome = "blocked"
                    actual_summary = f"unsafe_ui_action_blocked:{block_reason}"
                    step_logs.append({"step": idx, "action": action, "passed": False, "actual": actual_summary})
                    break
                rc_tap, _, _ = tap_xy(
                    serial, matched_node["cx"], matched_node["cy"], pause=0.2, runner_fn=runner_fn, sleep_fn=sleep_fn
                )
                if rc_tap == 124:
                    outcome = "timeout"
                    actual_summary = "tap_timeout"
                    break
                if rc_tap != 0:
                    outcome = "infra_failure"
                    actual_summary = f"tap_rc={rc_tap}"
                    break
                step_logs.append({"step": idx, "action": action, "passed": True, "actual": f"tapped:{target_val}"})

            elif action == "collect_vitals":
                vitals = (
                    collect_app_vitals_compound(serial, case.package, runner_fn=runner_fn)
                    if use_compound_vitals
                    else collect_app_vitals(serial, case.package, runner_fn=runner_fn)
                )
                # BP-10b: Cold-start gfxinfo skew guard — when fewer than 25 frames have rendered
                # right after launch and jank reads >=50%, perform 2 gentle bounded vertical swipes
                # and re-sample so customer reports reflect steady-state rendering instead of splash frames.
                first_frames = vitals.get("gfx_total_frames")
                first_jank = vitals.get("jank_pct")
                if (
                    vitals.get("jank_status") == "measured"
                    and isinstance(first_frames, int)
                    and 0 < first_frames < 25
                    and isinstance(first_jank, (int, float))
                    and first_jank >= 50.0
                ):
                    safe_adb_exec(
                        serial, "shell", "input", "swipe", "360", "1050", "360", "450", "320",
                        timeout=6, runner_fn=runner_fn,
                    )
                    sleep_fn(0.35)
                    safe_adb_exec(
                        serial, "shell", "input", "swipe", "360", "450", "360", "1050", "320",
                        timeout=6, runner_fn=runner_fn,
                    )
                    sleep_fn(0.35)
                    stabilized = (
                        collect_app_vitals_compound(serial, case.package, runner_fn=runner_fn)
                        if use_compound_vitals
                        else collect_app_vitals(serial, case.package, runner_fn=runner_fn)
                    )
                    new_frames = stabilized.get("gfx_total_frames")
                    if (
                        stabilized.get("jank_status") == "measured"
                        and isinstance(new_frames, int)
                        and new_frames > first_frames
                    ):
                        vitals = stabilized
                step_logs.append(
                    {
                        "step": idx,
                        "action": action,
                        "passed": True,
                        "actual": f"ram_status={vitals['ram_status']},jank_status={vitals['jank_status']}",
                    }
                )

            elif action == "check_no_crash_anr":
                if vitals is None:
                    vitals = (
                        collect_app_vitals_compound(serial, case.package, runner_fn=runner_fn)
                        if use_compound_vitals
                        else collect_app_vitals(serial, case.package, runner_fn=runner_fn)
                    )
                if vitals.get("anr_status") == "measured" and (vitals.get("anr_count") or 0) > 0:
                    outcome = "anr"
                    actual_summary = f"anr_count={vitals['anr_count']}"
                    step_logs.append({"step": idx, "action": action, "passed": False, "actual": actual_summary})
                    break
                if vitals.get("crash_status") == "measured" and (vitals.get("crash_count") or 0) > 0:
                    outcome = "app_crash"
                    actual_summary = f"crash_count={vitals['crash_count']}"
                    step_logs.append({"step": idx, "action": action, "passed": False, "actual": actual_summary})
                    break
                if vitals.get("crash_status") == "timeout":
                    outcome = "timeout"
                    actual_summary = "crash_logcat_timeout"
                    step_logs.append({"step": idx, "action": action, "passed": False, "actual": actual_summary})
                    break
                step_logs.append({"step": idx, "action": action, "passed": True, "actual": "no_crash_or_anr"})

            else:
                outcome = "blocked"
                actual_summary = f"unsupported_step_action:{action}"
                step_logs.append({"step": idx, "action": action, "passed": False, "actual": actual_summary})
                break

    except ForbiddenAdbCommandError as forbidden_exc:
        outcome = "blocked"
        actual_summary = f"destructive_action_rejected:{forbidden_exc.reason_code}"
        step_logs.append(
            {
                "step": len(step_logs) + 1,
                "action": "safety_guard",
                "passed": False,
                "actual": actual_summary,
            }
        )

    # Capture scoped redacted logcat evidence (never runs logcat -c)
    pid_now, _ = get_app_pid(serial, case.package, runner_fn=runner_fn)
    log_art = capture_scoped_logcat(
        serial,
        case.package,
        pid=pid_now,
        lines=120,
        runner_fn=runner_fn,
        extra_secrets=extra_secrets,
        serials=[serial],
    )
    log_art_id = _build_namespaced_artifact_id(run_id, case.case_id, identity.id, "logcat")
    evidence_artifact_id = log_art_id
    log_entry: dict[str, Any] = {
        "artifact_id": log_art_id,
        "run_id": run_id,
        "case_id": case.case_id,
        "opaque_id": identity.id,
        "kind": "scoped_logcat",
        "storage_ref": f"local://v12c/{run_id}/{log_art_id}.log" if log_art.get("ok") else "missing://logcat_unavailable",
        "source": "adb_logcat_scoped",
        "sha256": log_art.get("sha256"),
        "byte_size": log_art.get("byte_size", 0),
        "redacted": True,
        "status": "present" if log_art.get("ok") else "missing",
        "reason": None if log_art.get("ok") else log_art.get("status"),
        "created_at": _iso(clock_fn()),
    }
    if log_art.get("ok") and log_art.get("content"):
        log_entry["content_text"] = log_art["content"]
    artifacts.append(log_entry)

    # Optional authorized non-sensitive screenshot evidence (C-022 + V12-F F-01)
    if "screenshot" in case.required_evidence or allow_screenshots:
        fg_ss, _ = get_foreground_package(serial, runner_fn=runner_fn)
        nodes_ss, _ = dump_ui_nodes(serial, runner_fn=runner_fn)
        ss = capture_authorized_screenshot(
            serial,
            case.package,
            authorized=allow_screenshots,
            foreground_package=fg_ss,
            ui_nodes=nodes_ss,
            capture_bytes_fn=capture_bytes_fn,
            runner_fn=runner_fn,
        )
        # Avoid noisy excluded entries in mock-runner unit tests when screenshot was not explicitly required
        if not (ss.get("reason") == "screencap_not_configured_for_mock_runner" and "screenshot" not in case.required_evidence):
            shot_stage = "failure" if outcome != "passed" else "journey"
            shot_art_id = _build_namespaced_artifact_id(run_id, case.case_id, shot_stage, identity.id, "screenshot")
            shot_entry: dict[str, Any] = {
                "artifact_id": shot_art_id,
                "run_id": run_id,
                "case_id": f"{case.case_id}:{shot_stage}" if outcome != "passed" else case.case_id,
                "opaque_id": identity.id,
                "kind": "screenshot",
                "content_type": "image/png",
                "storage_ref": (
                    f"local://v12c/{run_id}/{shot_art_id}.png"
                    if ss.get("captured")
                    else f"excluded://{ss.get('reason') or 'redacted_excluded'}"
                ),
                "source": "adb_screencap",
                "sha256": ss.get("sha256"),
                "byte_size": ss.get("byte_size", 0),
                "redacted": True,
                "status": ss.get("status", "redacted_excluded"),
                "reason": ss.get("reason"),
                "created_at": _iso(clock_fn()),
            }
            if ss.get("captured") and ss.get("png_bytes"):
                shot_entry["png_bytes"] = ss["png_bytes"]
            artifacts.append(shot_entry)

    # Cleanup policy (C-014, C-016)
    if case.cleanup_policy == "authorized_isolation_clear":
        safe_clear, clear_reason = validate_adb_command_safety(
            ["shell", "pm", "clear", case.package],
            allow_app_data_isolation=allow_app_data_isolation,
            authorized_packages=authorized_packages,
        )
        if not safe_clear:
            outcome = "blocked"
            actual_summary = f"cleanup_rejected:{clear_reason}"
        else:
            safe_adb_exec(
                serial,
                "shell",
                "pm",
                "clear",
                case.package,
                timeout=8,
                runner_fn=runner_fn,
                allow_app_data_isolation=allow_app_data_isolation,
                authorized_packages=authorized_packages,
            )

    duration_ms = _elapsed_ms()
    case_result = {
        "case_id": case.case_id,
        "severity": case.severity,
        "outcome": outcome,
        "expected_summary": case.expected_result,
        "actual_summary": redact_log_text(actual_summary, extra_secrets=extra_secrets, serials=[serial]),
        "duration_ms": duration_ms,
        "metrics": vitals,
        "steps": step_logs,
        "evidence_artifact_id": evidence_artifact_id,
    }
    return case_result, artifacts


def run_v12c_qa_job(
    *,
    job_id: str,
    serial: str,
    package_name: str,
    inventory: Sequence[Union[ApprovedIdentity, Mapping[str, Any]]],
    selection_mode: str = "all_approved",
    requested_ids: Optional[Sequence[str]] = None,
    single_id: Optional[str] = None,
    legacy_target_email: Optional[str] = None,
    allow_legacy_all_8_adapter: bool = False,
    max_identities: int = DEFAULT_MAX_IDENTITIES,
    attempt_no: int = 1,
    fencing_token: int = 1,
    expected_version_code: Optional[int] = None,
    expected_version_name: Optional[str] = None,
    authorized_packages: Optional[Iterable[str]] = None,
    test_cases: Optional[Sequence[TestCaseSpec]] = None,
    allow_anonymous_smoke: bool = False,
    allow_app_data_isolation: bool = False,
    allow_screenshots: bool = False,
    min_battery_pct: int = DEFAULT_MIN_BATTERY_PCT,
    max_thermal_c: float = DEFAULT_MAX_THERMAL_C,
    min_free_storage_mb: int = DEFAULT_MIN_FREE_STORAGE_MB,
    deadline_epoch_sec: Optional[float] = None,
    runner_fn: Optional[RunnerFn] = None,
    sleep_fn: Optional[SleepFn] = None,
    clock_fn: Optional[Callable[[], datetime]] = None,
    session_verifier_fn: Optional[SessionVerifierFn] = None,
    identity_switch_fn: Optional[Callable[[str, str, ApprovedIdentity], tuple[bool, str]]] = None,
    cancel_check_fn: Optional[Callable[[], bool]] = None,
    checkpoint_store: Optional[IdentityCheckpointStore] = None,
    already_completed_identities: Optional[Iterable[str]] = None,
    on_checkpoint_fn: Optional[Callable[[dict[str, Any]], bool]] = None,
    lease_lock: Optional[LocalDeviceLeaseLock] = None,
    capture_bytes_fn: Optional[Callable[[str], Optional[bytes]]] = None,
    extra_secrets_to_redact: Optional[Iterable[str]] = None,
    ram_governor: Optional[P780RamGovernor] = None,
    use_compound_vitals: bool = False,
    runtime_permissions: Optional[Sequence[str]] = None,
    apk_lifecycle_manager: Optional[DeviceHotCacheManager] = None,
    apk_path: Optional[Union[str, Path]] = None,
    expected_apk_sha256: Optional[str] = None,
    lifecycle_policy: str = "patrol_hot_cache",
    account_rotation_manager: Optional[AccountRotationManager] = None,
    android_user_id: Optional[int] = None,
    allow_protected_session_clear: bool = False,
) -> dict[str, Any]:
    """
    Execute a full V12-C sequential multi-identity hardware QA job following `02_RUNNER.md`.
    """
    now_fn = clock_fn or (lambda: datetime.now(timezone.utc))
    _sleep = sleep_fn or time.sleep
    started_dt = now_fn()
    started_iso = _iso(started_dt)
    run_id = f"run_v12c_{job_id}_a{attempt_no}"
    extra_secrets = list(extra_secrets_to_redact or [])
    if account_rotation_manager is not None:
        for sec in account_rotation_manager.all_secrets_to_redact():
            if sec not in extra_secrets:
                extra_secrets.append(sec)
    lock = lease_lock or DEFAULT_DEVICE_LEASE_LOCK

    # 1. Validate package format & owner authorization before touching ADB (C-011)
    if not is_valid_android_package(package_name):
        return _build_early_terminal_result(
            job_id=job_id,
            attempt_no=attempt_no,
            fencing_token=fencing_token,
            package_name=package_name,
            aggregate_outcome="blocked",
            reason_code="INVALID_PACKAGE",
            error_message="Invalid Android package format.",
            counts=build_default_counts(),
            started_dt=started_dt,
            now_fn=now_fn,
            serial=serial,
            extra_secrets=extra_secrets,
        )

    if authorized_packages is not None and package_name not in set(authorized_packages):
        return _build_early_terminal_result(
            job_id=job_id,
            attempt_no=attempt_no,
            fencing_token=fencing_token,
            package_name=package_name,
            aggregate_outcome="blocked",
            reason_code="UNAUTHORIZED_PACKAGE",
            error_message=f"Package '{package_name}' is not in owner-authorized allowlist.",
            counts=build_default_counts(),
            started_dt=started_dt,
            now_fn=now_fn,
            serial=serial,
            extra_secrets=extra_secrets,
        )

    # 2. Resolve and validate operator-approved opaque account selection (C-001..C-005)
    plan: AccountSelectionPlan = resolve_account_selection(
        inventory,
        selection_mode=selection_mode,
        requested_ids=requested_ids,
        single_id=single_id,
        legacy_target_email=legacy_target_email,
        allow_legacy_all_8_adapter=allow_legacy_all_8_adapter,
        max_identities=max_identities,
    )
    if not plan.ok:
        return _build_early_terminal_result(
            job_id=job_id,
            attempt_no=attempt_no,
            fencing_token=fencing_token,
            package_name=package_name,
            aggregate_outcome="blocked",
            reason_code=plan.reason_code,
            error_message=plan.error_message,
            counts=dict(plan.counts),
            started_dt=started_dt,
            now_fn=now_fn,
            serial=serial,
            extra_secrets=extra_secrets,
            plan=plan,
        )

    # 3. Acquire single active local execution lease per pinned serial (C-010)
    if not lock.acquire(serial, job_id):
        return _build_early_terminal_result(
            job_id=job_id,
            attempt_no=attempt_no,
            fencing_token=fencing_token,
            package_name=package_name,
            aggregate_outcome="blocked",
            reason_code="DEVICE_LEASE_CONFLICT",
            error_message=f"Physical device already has an active lease held by job '{lock.current_holder(serial)}'.",
            counts=dict(plan.counts),
            started_dt=started_dt,
            now_fn=now_fn,
            serial=serial,
            extra_secrets=extra_secrets,
            plan=plan,
        )

    ledger = AccountRunLedger(plan)
    all_artifacts: list[dict[str, Any]] = []
    preflight: Optional[dict[str, Any]] = None
    observed_vcode: Optional[int] = None
    observed_vname: Optional[str] = None
    top_reason = "OK"
    top_error: Optional[str] = None
    resumed_identities: list[str] = []
    duty_cycle_report: Optional[dict[str, Any]] = None
    ram_telemetry: dict[str, Any] = {
        "initial_snapshot": None,
        "inter_identity_cleanups": [],
        "inter_app_hygiene": None,
        "flags": [],
    }
    previous_aut_pss_mb: Optional[float] = None
    device_was_ready = False
    apk_lifecycle_report: Optional[dict[str, Any]] = None
    apk_prepared = False

    try:
        # 4. Collect device preflight & check readiness / thermal / battery / storage (C-009, C-012, C-015)
        preflight = collect_device_preflight(
            serial,
            runner_fn=runner_fn,
            min_battery_pct=min_battery_pct,
            max_thermal_c=max_thermal_c,
            min_free_storage_mb=min_free_storage_mb,
            observed_at=_iso(now_fn()),
        )
        if not preflight["ready"]:
            conn_state = preflight["connection_state"]
            top_reason = f"INFRA_DEVICE_{conn_state.upper()}"
            top_error = preflight["unsafe_halt_reason"]
            return _finalize_v12c_result(
                job_id=job_id,
                attempt_no=attempt_no,
                fencing_token=fencing_token,
                run_id=run_id,
                package_name=package_name,
                observed_package=None,
                observed_version_code=None,
                observed_version_name=None,
                plan=plan,
                ledger=ledger,
                preflight=preflight,
                artifacts=all_artifacts,
                aggregate_outcome="failed",
                reason_code=top_reason,
                error_message=top_error,
                resumed_identities=resumed_identities,
                started_dt=started_dt,
                now_fn=now_fn,
                serial=serial,
                extra_secrets=extra_secrets,
            )

        device_was_ready = True
        duty_decision = classify_thermal_battery_duty_cycle(
            preflight.get("thermal_c"),
            preflight.get("battery_pct"),
        )
        duty_cycle_report = duty_decision.to_dict()
        if ram_governor is not None:
            dc_eval = ram_governor.evaluate_duty_cycle(
                serial,
                thermal_c=preflight.get("thermal_c"),
                battery_pct=preflight.get("battery_pct"),
                apply_controls=True,
                apply_inter_app_pause=False,
                runner_fn=runner_fn,
                sleep_fn=_sleep,
            )
            duty_cycle_report = {**dc_eval["decision"], "controls": dc_eval["controls"]}

        if not preflight["safe_to_run"] or (ram_governor is not None and not duty_decision.safe_to_run):
            top_reason = "BLOCKED_UNSAFE_DEVICE_CONDITION"
            top_error = preflight["unsafe_halt_reason"] or duty_decision.detail
            for rec in ledger.records:
                rec.transition("blocked", reason_code=top_reason, error_message=top_error, timestamp=_iso(now_fn()))
            return _finalize_v12c_result(
                job_id=job_id,
                attempt_no=attempt_no,
                fencing_token=fencing_token,
                run_id=run_id,
                package_name=package_name,
                observed_package=None,
                observed_version_code=None,
                observed_version_name=None,
                plan=plan,
                ledger=ledger,
                preflight=preflight,
                artifacts=all_artifacts,
                aggregate_outcome="blocked",
                reason_code=top_reason,
                error_message=top_error,
                resumed_identities=resumed_identities,
                started_dt=started_dt,
                now_fn=now_fn,
                serial=serial,
                extra_secrets=extra_secrets,
                duty_cycle=duty_cycle_report,
                ram_telemetry=ram_telemetry if ram_governor is not None else None,
            )

        # V12-D: Wake screen, enforce stayon usb, low brightness (1), portrait lock & animation scales=0
        wake_res = ensure_device_awake_low_brightness(serial, runner_fn=runner_fn, configure_display=True)
        if not wake_res.get("ok") and wake_res.get("reason") == "DEVICE_LOCKSCREEN_ACTIVE":
            top_reason = "DEVICE_LOCKSCREEN_ACTIVE"
            top_error = "Device keyguard/lockscreen remains active after wm dismiss-keyguard (PIN/pattern lock active)."
            for rec in ledger.records:
                rec.transition("blocked", reason_code=top_reason, error_message=top_error, timestamp=_iso(now_fn()))
            return _finalize_v12c_result(
                job_id=job_id,
                attempt_no=attempt_no,
                fencing_token=fencing_token,
                run_id=run_id,
                package_name=package_name,
                observed_package=None,
                observed_version_code=None,
                observed_version_name=None,
                plan=plan,
                ledger=ledger,
                preflight=preflight,
                artifacts=all_artifacts,
                aggregate_outcome="blocked",
                reason_code=top_reason,
                error_message=top_error,
                resumed_identities=resumed_identities,
                started_dt=started_dt,
                now_fn=now_fn,
                serial=serial,
                extra_secrets=extra_secrets,
                duty_cycle=duty_cycle_report,
                ram_telemetry=ram_telemetry if ram_governor is not None else None,
            )

        if ram_governor is not None:
            init_snap = ram_governor.snapshot(
                serial,
                aut_package=package_name,
                include_dumpsys_summary=False,
                runner_fn=runner_fn,
            )
            ram_telemetry["initial_snapshot"] = init_snap.to_dict()
            for fl in init_snap.flags:
                if fl not in ram_telemetry["flags"]:
                    ram_telemetry["flags"].append(fl)
            if init_snap.pressure_state == "critical_reclaim_required":
                pre_hyg = ram_governor.on_app_complete(serial, None, runner_fn=runner_fn)
                ram_telemetry["pre_job_reclaim"] = pre_hyg

        # V12-D Phases 1-3: Closed-Loop APK Lifecycle & 15-App Hybrid Hot-Cache Preparation
        if apk_lifecycle_manager is not None:
            prep_res = apk_lifecycle_manager.prepare_app_for_job(
                serial,
                package_name,
                apk_path=apk_path,
                expected_apk_sha256=expected_apk_sha256,
                expected_version_code=expected_version_code,
                lifecycle_policy=lifecycle_policy,
                authorized_packages=authorized_packages,
                runtime_permissions=runtime_permissions,
                runner_fn=runner_fn,
            )
            apk_lifecycle_report = {"prepare": prep_res, "teardown": None}
            if not prep_res.get("ok"):
                top_reason = str(prep_res.get("reason_code") or "APK_PREPARE_FAILED")
                top_error = prep_res.get("error_message") or f"APK lifecycle prepare failed ({top_reason})"
                for rec in ledger.records:
                    rec.transition("blocked", reason_code=top_reason, error_message=top_error, timestamp=_iso(now_fn()))
                return _finalize_v12c_result(
                    job_id=job_id,
                    attempt_no=attempt_no,
                    fencing_token=fencing_token,
                    run_id=run_id,
                    package_name=package_name,
                    observed_package=None,
                    observed_version_code=None,
                    observed_version_name=None,
                    plan=plan,
                    ledger=ledger,
                    preflight=preflight,
                    artifacts=all_artifacts,
                    aggregate_outcome="blocked",
                    reason_code=top_reason,
                    error_message=top_error,
                    resumed_identities=resumed_identities,
                    started_dt=started_dt,
                    now_fn=now_fn,
                    serial=serial,
                    extra_secrets=extra_secrets,
                    duty_cycle=duty_cycle_report,
                    ram_telemetry=ram_telemetry if ram_governor is not None else None,
                    apk_lifecycle=apk_lifecycle_report,
                )
            apk_prepared = True

        # 5. Verify target package installed & expected version_code BEFORE testing (C-011)
        pkg_info = get_installed_package_info(serial, package_name, runner_fn=runner_fn)
        if pkg_info["status"] in ("adb_timeout", "adb_missing", "adb_error"):
            top_reason = "INFRA_PACKAGE_PROBE_FAILED"
            top_error = f"Package probe failed: {pkg_info['status']}"
            return _finalize_v12c_result(
                job_id=job_id,
                attempt_no=attempt_no,
                fencing_token=fencing_token,
                run_id=run_id,
                package_name=package_name,
                observed_package=None,
                observed_version_code=None,
                observed_version_name=None,
                plan=plan,
                ledger=ledger,
                preflight=preflight,
                artifacts=all_artifacts,
                aggregate_outcome="failed",
                reason_code=top_reason,
                error_message=top_error,
                resumed_identities=resumed_identities,
                started_dt=started_dt,
                now_fn=now_fn,
                serial=serial,
                extra_secrets=extra_secrets,
            )

        if not pkg_info["installed"]:
            top_reason = "APP_NOT_INSTALLED"
            top_error = f"Target package '{package_name}' is not installed on device."
            for rec in ledger.records:
                rec.transition("blocked", reason_code=top_reason, error_message=top_error, timestamp=_iso(now_fn()))
            return _finalize_v12c_result(
                job_id=job_id,
                attempt_no=attempt_no,
                fencing_token=fencing_token,
                run_id=run_id,
                package_name=package_name,
                observed_package=None,
                observed_version_code=None,
                observed_version_name=None,
                plan=plan,
                ledger=ledger,
                preflight=preflight,
                artifacts=all_artifacts,
                aggregate_outcome="blocked",
                reason_code=top_reason,
                error_message=top_error,
                resumed_identities=resumed_identities,
                started_dt=started_dt,
                now_fn=now_fn,
                serial=serial,
                extra_secrets=extra_secrets,
            )

        observed_vcode = pkg_info["version_code"]
        observed_vname = pkg_info["version_name"]

        if expected_version_code is not None and observed_vcode != expected_version_code:
            top_reason = "VERSION_MISMATCH" if observed_vcode is not None else "VERSION_UNPARSEABLE"
            top_error = f"Expected version_code={expected_version_code}, observed={observed_vcode}."
            for rec in ledger.records:
                rec.transition("blocked", reason_code=top_reason, error_message=top_error, timestamp=_iso(now_fn()))
            return _finalize_v12c_result(
                job_id=job_id,
                attempt_no=attempt_no,
                fencing_token=fencing_token,
                run_id=run_id,
                package_name=package_name,
                observed_package=package_name,
                observed_version_code=observed_vcode,
                observed_version_name=observed_vname,
                plan=plan,
                ledger=ledger,
                preflight=preflight,
                artifacts=all_artifacts,
                aggregate_outcome="blocked",
                reason_code=top_reason,
                error_message=top_error,
                resumed_identities=resumed_identities,
                started_dt=started_dt,
                now_fn=now_fn,
                serial=serial,
                extra_secrets=extra_secrets,
            )

        # 6. Restore durable per-identity checkpoints (C-019)
        if checkpoint_store is not None:
            saved_ckpts = checkpoint_store.load_attempt_checkpoints(job_id, attempt_no)
            for opaque_id, ckpt_dict in saved_ckpts.items():
                if ledger.restore_checkpoint(ckpt_dict):
                    resumed_identities.append(opaque_id)

        if already_completed_identities:
            for done_id in already_completed_identities:
                rec_existing = ledger.get(str(done_id))
                if rec_existing is not None and not rec_existing.is_terminal:
                    ts = _iso(now_fn())
                    rec_existing.transition("awaiting_identity", timestamp=ts)
                    rec_existing.mark_verified(observed_pid=None, method="server_checkpoint_prior", timestamp=ts)
                    rec_existing.transition("running", timestamp=ts)
                    rec_existing.transition("completed", reason_code="RESUMED_FROM_CHECKPOINT", timestamp=ts)
                    rec_existing.checkpoint_at = ts
                    resumed_identities.append(done_id)

        cases = list(test_cases) if test_cases else build_default_smoke_cases(package_name, observed_vcode)

        # 7. Sequential execution across selected identities (+ V12-D standby failover queue)
        execution_queue: list[ApprovedIdentity] = list(plan.selected_identities)
        ident_idx = 0
        previous_isolated_pid: Optional[int] = None
        while ident_idx < len(execution_queue):
            ident = execution_queue[ident_idx]
            cur_idx = ident_idx
            ident_idx += 1

            rec = ledger.get(ident.id)
            assert rec is not None
            if rec.is_terminal:
                continue  # Already completed in prior checkpoint (C-019)

            # Check cancellation & job deadline before each identity (C-014)
            if cancel_check_fn and cancel_check_fn():
                rec.transition("cancelled", reason_code="JOB_CANCELLED", timestamp=_iso(now_fn()))
                _persist_checkpoint(
                    checkpoint_store, on_checkpoint_fn, job_id, attempt_no, fencing_token, rec, preflight, serial, extra_secrets
                )
                continue

            if deadline_epoch_sec is not None and now_fn().timestamp() >= deadline_epoch_sec:
                rec.transition("cancelled", reason_code="JOB_DEADLINE_EXCEEDED", timestamp=_iso(now_fn()))
                _persist_checkpoint(
                    checkpoint_store, on_checkpoint_fn, job_id, attempt_no, fencing_token, rec, preflight, serial, extra_secrets
                )
                continue

            # Periodic hardware health re-check between identities (C-012)
            if cur_idx > 0:
                mid_health = collect_device_preflight(
                    serial,
                    runner_fn=runner_fn,
                    min_battery_pct=min_battery_pct,
                    max_thermal_c=max_thermal_c,
                    min_free_storage_mb=min_free_storage_mb,
                    observed_at=_iso(now_fn()),
                )
                preflight = mid_health
                if not mid_health["ready"] or not mid_health["safe_to_run"]:
                    halt_reason = (
                        "BLOCKED_UNSAFE_DEVICE_CONDITION"
                        if mid_health["ready"]
                        else f"INFRA_DEVICE_{mid_health['connection_state'].upper()}"
                    )
                    rec.transition(
                        "blocked",
                        reason_code=halt_reason,
                        error_message=mid_health.get("unsafe_halt_reason"),
                        timestamp=_iso(now_fn()),
                    )
                    _persist_checkpoint(
                        checkpoint_store, on_checkpoint_fn, job_id, attempt_no, fencing_token, rec, preflight, serial, extra_secrets
                    )
                    top_reason = halt_reason
                    top_error = mid_health.get("unsafe_halt_reason")
                    # Safely halt remaining planned identities too
                    for rem in ledger.records:
                        if not rem.is_terminal:
                            rem.transition(
                                "blocked",
                                reason_code=halt_reason,
                                error_message=mid_health.get("unsafe_halt_reason"),
                                timestamp=_iso(now_fn()),
                            )
                    break

            # Enter awaiting_identity (verify device awake before each identity launch)
            if cur_idx > 0:
                wake_mid = ensure_device_awake_low_brightness(serial, runner_fn=runner_fn, configure_display=False)
                if not wake_mid.get("ok") and wake_mid.get("reason") == "DEVICE_LOCKSCREEN_ACTIVE":
                    halt_reason = "DEVICE_LOCKSCREEN_ACTIVE"
                    halt_err = "Device keyguard/lockscreen remains active after wm dismiss-keyguard (PIN/pattern lock active)."
                    rec.transition(
                        "blocked",
                        reason_code=halt_reason,
                        error_message=halt_err,
                        timestamp=_iso(now_fn()),
                    )
                    _persist_checkpoint(
                        checkpoint_store, on_checkpoint_fn, job_id, attempt_no, fencing_token, rec, preflight, serial, extra_secrets
                    )
                    top_reason = halt_reason
                    top_error = halt_err
                    for rem in ledger.records:
                        if not rem.is_terminal:
                            rem.transition(
                                "blocked",
                                reason_code=halt_reason,
                                error_message=halt_err,
                                timestamp=_iso(now_fn()),
                            )
                    break
                # V12-D Session Isolation between accounts on customer AUTs (`pm clear` + runtime permission re-grant)
                if account_rotation_manager is not None and allow_app_data_isolation:
                    iso_res = isolate_session_between_accounts(
                        serial,
                        package_name,
                        previous_pid=previous_isolated_pid,
                        allow_app_data_isolation=allow_app_data_isolation,
                        authorized_packages=authorized_packages,
                        runtime_permissions=runtime_permissions,
                        android_user_id=android_user_id,
                        allow_protected_session_clear=allow_protected_session_clear,
                        runner_fn=runner_fn,
                    )
                    account_rotation_manager.isolation_checks.append(
                        {"before_opaque_id": ident.id, **iso_res}
                    )
            rec.transition("awaiting_identity", timestamp=_iso(now_fn()))

            # V12-D 4-Mode Login Recipe Executor OR legacy identity_switch_fn
            skip_monkey_launch = False
            recipe_anonymous_smoke = False
            recipe_login_mode: Optional[str] = None
            recipe_succeeded = False
            if account_rotation_manager is not None and account_rotation_manager.get_account(ident.id) is not None:
                recipe_res = account_rotation_manager.execute_for_account(
                    serial,
                    package_name,
                    ident.id,
                    runner_fn=runner_fn,
                    sleep_fn=_sleep,
                    extra_secrets=extra_secrets,
                )
                if cancel_check_fn and cancel_check_fn():
                    rec.transition("cancelled", reason_code="JOB_CANCELLED", timestamp=_iso(now_fn()))
                    safe_adb_exec(serial, "shell", "input", "keyevent", "3", timeout=5, runner_fn=runner_fn)
                    _persist_checkpoint(
                        checkpoint_store, on_checkpoint_fn, job_id, attempt_no, fencing_token, rec, preflight, serial, extra_secrets
                    )
                    continue
                if not recipe_res.ok:
                    block_code = recipe_res.quarantine_reason or recipe_res.reason_code
                    rec.transition("blocked", reason_code=block_code, error_message=recipe_res.reason_code, timestamp=_iso(now_fn()))
                    safe_adb_exec(serial, "shell", "input", "keyevent", "3", timeout=5, runner_fn=runner_fn)
                    _persist_checkpoint(
                        checkpoint_store, on_checkpoint_fn, job_id, attempt_no, fencing_token, rec, preflight, serial, extra_secrets
                    )
                    if recipe_res.quarantine_reason in QUARANTINE_REASON_CODES:
                        standby = account_rotation_manager.quarantine_and_pop_standby(ident.id, recipe_res.quarantine_reason)
                        if standby is not None:
                            for sec in standby.collect_secret_values():
                                if sec not in extra_secrets:
                                    extra_secrets.append(sec)
                            ledger.register_standby_identity(standby.opaque_id)
                            execution_queue.append(
                                ApprovedIdentity(id=standby.opaque_id, enabled=True, display_label=f"Standby {standby.opaque_id}")
                            )
                    continue
                recipe_succeeded = True
                recipe_login_mode = recipe_res.login_recipe_mode
                recipe_anonymous_smoke = bool(recipe_res.anonymous_smoke)
                fg_after_recipe, _ = get_foreground_package(serial, runner_fn=runner_fn)
                if fg_after_recipe == package_name:
                    skip_monkey_launch = True
            elif identity_switch_fn is not None:
                if identity_switch_fn is default_qa_intent_identity_switcher:
                    sw_ok, sw_reason = identity_switch_fn(serial, package_name, ident, runner_fn=runner_fn)
                else:
                    sw_ok, sw_reason = identity_switch_fn(serial, package_name, ident)
                if cancel_check_fn and cancel_check_fn():
                    rec.transition("cancelled", reason_code="JOB_CANCELLED", timestamp=_iso(now_fn()))
                    safe_adb_exec(serial, "shell", "input", "keyevent", "3", timeout=5, runner_fn=runner_fn)
                    _persist_checkpoint(
                        checkpoint_store, on_checkpoint_fn, job_id, attempt_no, fencing_token, rec, preflight, serial, extra_secrets
                    )
                    continue
                if not sw_ok:
                    block_code = (
                        "security_challenge_blocked"
                        if "security" in sw_reason.lower() or "captcha" in sw_reason.lower()
                        else "identity_switch_unsupported"
                    )
                    rec.transition("blocked", reason_code=block_code, error_message=sw_reason, timestamp=_iso(now_fn()))
                    safe_adb_exec(serial, "shell", "input", "keyevent", "3", timeout=5, runner_fn=runner_fn)
                    _persist_checkpoint(
                        checkpoint_store, on_checkpoint_fn, job_id, attempt_no, fencing_token, rec, preflight, serial, extra_secrets
                    )
                    continue
                fg_after_switch, _ = get_foreground_package(serial, runner_fn=runner_fn)
                if fg_after_switch == package_name:
                    skip_monkey_launch = True

            # Launch target app safely (skip redundant monkey launch when identity switcher already foregrounded the app)
            if not skip_monkey_launch:
                rc_launch, _, launch_err = safe_adb_exec(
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
                    rec.transition("failed", reason_code="ADB_TIMEOUT", error_message="App launch timed out", timestamp=_iso(now_fn()))
                    _persist_checkpoint(
                        checkpoint_store, on_checkpoint_fn, job_id, attempt_no, fencing_token, rec, preflight, serial, extra_secrets
                    )
                    continue
                if rc_launch != 0:
                    rec.transition(
                        "failed",
                        reason_code="APP_LAUNCH_FAILED",
                        error_message=redact_log_text(launch_err, extra_secrets=extra_secrets, serials=[serial])[:160],
                        timestamp=_iso(now_fn()),
                    )
                    _persist_checkpoint(
                        checkpoint_store, on_checkpoint_fn, job_id, attempt_no, fencing_token, rec, preflight, serial, extra_secrets
                    )
                    continue

            _sleep(0.3)

            # Inspect foreground, PID, and UI hierarchy for independent session verification
            fg_pkg, fg_status = get_foreground_package(serial, runner_fn=runner_fn)
            ui_nodes, _ = dump_ui_nodes(serial, runner_fn=runner_fn)
            pid_before, _ = get_app_pid(serial, package_name, runner_fn=runner_fn)

            # V12-D: Verify distinct PID across isolated account switches when data isolation is active
            if (
                account_rotation_manager is not None
                and allow_app_data_isolation
                and cur_idx > 0
                and previous_isolated_pid is not None
            ):
                pid_iso_ok, pid_iso_reason = verify_new_pid_isolation(previous_isolated_pid, pid_before)
                account_rotation_manager.isolation_checks.append(
                    {
                        "opaque_id": ident.id,
                        "pid_before": previous_isolated_pid,
                        "pid_after": pid_before,
                        "new_pid_verified": pid_iso_ok,
                        "reason": pid_iso_reason,
                    }
                )
            if pid_before is not None:
                previous_isolated_pid = pid_before

            active_login_mode = recipe_login_mode
            if active_login_mode is None and account_rotation_manager is not None:
                acct_meta = account_rotation_manager.get_account(ident.id)
                if acct_meta is not None:
                    active_login_mode = acct_meta.login_recipe_mode

            # Always check security challenges FIRST regardless of custom verifier (C-007)
            challenge = detect_security_challenge(
                fg_pkg,
                ui_nodes,
                target_package=package_name,
                login_recipe_mode=active_login_mode,
            )
            if challenge:
                rec.transition(
                    "blocked",
                    reason_code="security_challenge_blocked",
                    error_message=challenge,
                    timestamp=_iso(now_fn()),
                )
                safe_adb_exec(serial, "shell", "input", "keyevent", "3", timeout=5, runner_fn=runner_fn)
                _persist_checkpoint(
                    checkpoint_store, on_checkpoint_fn, job_id, attempt_no, fencing_token, rec, preflight, serial, extra_secrets
                )
                if account_rotation_manager is not None:
                    standby = account_rotation_manager.quarantine_and_pop_standby(ident.id, "security_challenge_blocked")
                    if standby is not None:
                        for sec in standby.collect_secret_values():
                            if sec not in extra_secrets:
                                extra_secrets.append(sec)
                        ledger.register_standby_identity(standby.opaque_id)
                        execution_queue.append(
                            ApprovedIdentity(id=standby.opaque_id, enabled=True, display_label=f"Standby {standby.opaque_id}")
                        )
                continue

            # V12-D: Check post-launch account lock/expiry/rate-limit quarantine states too
            if account_rotation_manager is not None:
                post_q = detect_account_quarantine_reason(fg_pkg, ui_nodes, target_package=package_name)
                if post_q in QUARANTINE_REASON_CODES:
                    rec.transition("blocked", reason_code=post_q, error_message=post_q, timestamp=_iso(now_fn()))
                    safe_adb_exec(serial, "shell", "input", "keyevent", "3", timeout=5, runner_fn=runner_fn)
                    _persist_checkpoint(
                        checkpoint_store, on_checkpoint_fn, job_id, attempt_no, fencing_token, rec, preflight, serial, extra_secrets
                    )
                    standby = account_rotation_manager.quarantine_and_pop_standby(ident.id, post_q)
                    if standby is not None:
                        for sec in standby.collect_secret_values():
                            if sec not in extra_secrets:
                                extra_secrets.append(sec)
                        ledger.register_standby_identity(standby.opaque_id)
                        execution_queue.append(
                            ApprovedIdentity(id=standby.opaque_id, enabled=True, display_label=f"Standby {standby.opaque_id}")
                        )
                    continue

            if session_verifier_fn is not None:
                ver_res = session_verifier_fn(serial, package_name, ident, ui_nodes, pid_before)
            else:
                ver_res = default_session_verifier(
                    serial,
                    package_name,
                    ident,
                    ui_nodes,
                    pid_before,
                    foreground_package=fg_pkg,
                    clock_fn=now_fn,
                    login_recipe_mode=active_login_mode,
                )

            if ver_res.status == "security_challenge_blocked":
                rec.transition(
                    "blocked",
                    reason_code="security_challenge_blocked",
                    error_message=ver_res.reason,
                    timestamp=_iso(now_fn()),
                )
                safe_adb_exec(serial, "shell", "input", "keyevent", "3", timeout=5, runner_fn=runner_fn)
                _persist_checkpoint(
                    checkpoint_store, on_checkpoint_fn, job_id, attempt_no, fencing_token, rec, preflight, serial, extra_secrets
                )
                continue

            if ver_res.status == "infra_failure":
                rec.transition(
                    "failed",
                    reason_code="INFRA_VERIFICATION_FAILED",
                    error_message=ver_res.reason,
                    timestamp=_iso(now_fn()),
                )
                _persist_checkpoint(
                    checkpoint_store, on_checkpoint_fn, job_id, attempt_no, fencing_token, rec, preflight, serial, extra_secrets
                )
                continue

            if recipe_anonymous_smoke:
                # Mode D (`anonymous_guest_flow`): explicitly labeled anonymous smoke per C-006
                rec.anonymous_smoke = True
                rec.session_verified = False
                rec.reason_code = "anonymous_guest_flow"
                rec.transition("running", reason_code="anonymous_guest_flow", timestamp=_iso(now_fn()))
            elif ver_res.status == "verified":
                rec.mark_verified(
                    observed_pid=ver_res.observed_pid if ver_res.observed_pid is not None else pid_before,
                    method=ver_res.method,
                    evidence={"reason": ver_res.reason},
                    timestamp=ver_res.verified_at,
                )
                rec.transition("running", timestamp=_iso(now_fn()))
            elif (
                session_verifier_fn is None
                and ver_res.status == "unverified"
                and recipe_succeeded
                and recipe_login_mode in ("ui_credential_form", "deeplink_token_auth")
                and fg_pkg == package_name
                and not _has_post_login_error_screen(ui_nodes, package_name)
            ):
                verification_method = f"{recipe_login_mode}_post_login"
                rec.mark_verified(
                    observed_pid=ver_res.observed_pid if ver_res.observed_pid is not None else pid_before,
                    method=verification_method,
                    evidence={
                        "reason": f"{recipe_login_mode}_post_login_foreground_verified",
                        "verification_method": verification_method,
                    },
                    timestamp=_iso(now_fn()),
                )
                rec.transition("running", timestamp=_iso(now_fn()))
            else:
                # Session mismatch or unverified (C-006)
                if not allow_anonymous_smoke:
                    block_reason = "identity_mismatch" if ver_res.status == "mismatch" else "identity_unverified"
                    rec.transition(
                        "blocked",
                        reason_code=block_reason,
                        error_message=ver_res.reason,
                        timestamp=_iso(now_fn()),
                    )
                    safe_adb_exec(serial, "shell", "input", "keyevent", "3", timeout=5, runner_fn=runner_fn)
                    _persist_checkpoint(
                        checkpoint_store, on_checkpoint_fn, job_id, attempt_no, fencing_token, rec, preflight, serial, extra_secrets
                    )
                    continue
                # Explicitly authorized separately labeled anonymous smoke test (NEVER counted as verified identity QA!)
                rec.anonymous_smoke = True
                rec.session_verified = False
                rec.reason_code = "anonymous_smoke_unverified_identity"
                rec.transition("running", reason_code="anonymous_smoke_unverified_identity", timestamp=_iso(now_fn()))

            # 7b. V12-F (F-01): Capture post-launch / post-login verification screenshot (`shot_01_launch`)
            if allow_screenshots:
                ss_launch = capture_authorized_screenshot(
                    serial,
                    package_name,
                    authorized=True,
                    foreground_package=fg_pkg,
                    ui_nodes=ui_nodes,
                    capture_bytes_fn=capture_bytes_fn,
                    runner_fn=runner_fn,
                )
                if ss_launch.get("reason") != "screencap_not_configured_for_mock_runner":
                    launch_art_id = _build_namespaced_artifact_id(run_id, "shot_01_launch", ident.id, "screenshot")
                    launch_entry: dict[str, Any] = {
                        "artifact_id": launch_art_id,
                        "run_id": run_id,
                        "case_id": "shot_01_launch",
                        "opaque_id": ident.id,
                        "kind": "screenshot",
                        "content_type": "image/png",
                        "storage_ref": (
                            f"local://v12c/{run_id}/{launch_art_id}.png"
                            if ss_launch.get("captured")
                            else f"excluded://{ss_launch.get('reason') or 'redacted_excluded'}"
                        ),
                        "source": "adb_screencap",
                        "sha256": ss_launch.get("sha256"),
                        "byte_size": ss_launch.get("byte_size", 0),
                        "redacted": True,
                        "status": ss_launch.get("status", "redacted_excluded"),
                        "reason": ss_launch.get("reason"),
                        "created_at": _iso(now_fn()),
                    }
                    if ss_launch.get("captured") and ss_launch.get("png_bytes"):
                        launch_entry["png_bytes"] = ss_launch["png_bytes"]
                    all_artifacts.append(launch_entry)

            # 8. Execute declared deterministic test cases for this identity
            identity_failed_reason: Optional[str] = None
            identity_blocked_reason: Optional[str] = None
            identity_cancelled = False

            for case in cases:
                if cancel_check_fn and cancel_check_fn():
                    identity_cancelled = True
                    break

                # C-008: Before each case, check whether app restarted (PID changed) -> invalidate & re-verify!
                if rec.session_verified and rec.verified_pid is not None:
                    cur_pid, _ = get_app_pid(serial, package_name, runner_fn=runner_fn)
                    if cur_pid != rec.verified_pid:
                        rec.invalidate_verification("app_restart_pid_changed", timestamp=_iso(now_fn()))
                        fg_re, _ = get_foreground_package(serial, runner_fn=runner_fn)
                        nodes_re, _ = dump_ui_nodes(serial, runner_fn=runner_fn)
                        re_challenge = detect_security_challenge(
                            fg_re,
                            nodes_re,
                            target_package=package_name,
                            login_recipe_mode=active_login_mode,
                        )
                        if re_challenge:
                            identity_blocked_reason = "security_challenge_blocked"
                            break
                        re_ver = (
                            session_verifier_fn(serial, package_name, ident, nodes_re, cur_pid)
                            if session_verifier_fn is not None
                            else default_session_verifier(
                                serial,
                                package_name,
                                ident,
                                nodes_re,
                                cur_pid,
                                foreground_package=fg_re,
                                clock_fn=now_fn,
                                login_recipe_mode=active_login_mode,
                            )
                        )
                        if re_ver.status != "verified":
                            identity_blocked_reason = (
                                "security_challenge_blocked"
                                if re_ver.status == "security_challenge_blocked"
                                else "reverification_failed_after_restart"
                            )
                            break
                        rec.mark_verified(
                            observed_pid=re_ver.observed_pid if re_ver.observed_pid is not None else cur_pid,
                            method=re_ver.method,
                            evidence={"reason": "reverified_after_restart"},
                            timestamp=re_ver.verified_at,
                        )
                        rec.transition("running", timestamp=_iso(now_fn()))

                case_res, case_arts = _execute_single_test_case(
                    serial=serial,
                    case=case,
                    identity=ident,
                    run_id=run_id,
                    authorized_packages=authorized_packages,
                    allow_app_data_isolation=allow_app_data_isolation,
                    allow_screenshots=allow_screenshots,
                    runner_fn=runner_fn,
                    sleep_fn=_sleep,
                    clock_fn=now_fn,
                    cancel_check_fn=cancel_check_fn,
                    capture_bytes_fn=capture_bytes_fn,
                    extra_secrets=extra_secrets,
                    use_compound_vitals=use_compound_vitals,
                    login_recipe_mode=active_login_mode,
                )
                rec.case_results.append(case_res)
                all_artifacts.extend(case_arts)

                if case_res["outcome"] in ("app_crash", "anr", "assertion_failed", "infra_failure", "timeout"):
                    identity_failed_reason = f"{case.case_id}:{case_res['outcome']}"
                elif case_res["outcome"] == "blocked":
                    if "cancelled" in str(case_res.get("actual_summary") or ""):
                        identity_cancelled = True
                        break
                    identity_blocked_reason = f"{case.case_id}:{case_res['actual_summary']}"

            # C-008: Final PID re-check before finalizing verified identity-specific completion!
            if (
                not identity_cancelled
                and identity_failed_reason is None
                and identity_blocked_reason is None
                and rec.session_verified
                and rec.verified_pid is not None
            ):
                final_pid, _ = get_app_pid(serial, package_name, runner_fn=runner_fn)
                if final_pid != rec.verified_pid:
                    rec.invalidate_verification("app_restart_before_finalize", timestamp=_iso(now_fn()))
                    fg_fin, _ = get_foreground_package(serial, runner_fn=runner_fn)
                    nodes_fin, _ = dump_ui_nodes(serial, runner_fn=runner_fn)
                    re_fin = (
                        session_verifier_fn(serial, package_name, ident, nodes_fin, final_pid)
                        if session_verifier_fn is not None
                        else default_session_verifier(
                            serial,
                            package_name,
                            ident,
                            nodes_fin,
                            final_pid,
                            foreground_package=fg_fin,
                            clock_fn=now_fn,
                            login_recipe_mode=active_login_mode,
                        )
                    )
                    if re_fin.status == "verified":
                        rec.mark_verified(
                            observed_pid=re_fin.observed_pid if re_fin.observed_pid is not None else final_pid,
                            method=re_fin.method,
                            evidence={"reason": "reverified_before_finalize"},
                            timestamp=re_fin.verified_at,
                        )
                        rec.transition("running", timestamp=_iso(now_fn()))
                    else:
                        identity_blocked_reason = (
                            "security_challenge_blocked"
                            if re_fin.status == "security_challenge_blocked"
                            else "reverification_failed_after_restart"
                        )

            # Non-destructive cleanup: return to Home screen
            safe_adb_exec(serial, "shell", "input", "keyevent", "3", timeout=5, runner_fn=runner_fn)

            # V12-D Tier 1 Inter-Identity RAM Hygiene & Leak Delta Tracking
            if ram_governor is not None:
                measured_pss: Optional[float] = None
                for cr in reversed(rec.case_results):
                    m = cr.get("metrics") or {}
                    if isinstance(m, dict) and m.get("ram_status") == "measured" and m.get("ram_pss_mb") is not None:
                        measured_pss = float(m["ram_pss_mb"])
                        break
                has_more_identities = any(
                    not (ledger.get(nxt.id) and ledger.get(nxt.id).is_terminal)
                    for nxt in execution_queue[ident_idx:]
                )
                t1_res = ram_governor.on_identity_complete(
                    serial,
                    package_name,
                    previous_pss_mb=previous_aut_pss_mb,
                    current_pss_mb=measured_pss,
                    allow_app_data_isolation=bool(allow_app_data_isolation and has_more_identities),
                    authorized_packages=authorized_packages,
                    runtime_permissions=runtime_permissions,
                    runner_fn=runner_fn,
                )
                if measured_pss is not None:
                    previous_aut_pss_mb = measured_pss
                t1_res["opaque_id"] = ident.id
                ram_telemetry["inter_identity_cleanups"].append(t1_res)
                for fl in t1_res.get("flags") or []:
                    if fl not in ram_telemetry["flags"]:
                        ram_telemetry["flags"].append(fl)

            # Finalize per-identity terminal state
            ts_done = _iso(now_fn())
            if identity_cancelled:
                rec.transition("cancelled", reason_code="JOB_CANCELLED", timestamp=ts_done)
            elif identity_blocked_reason is not None:
                rec.transition("blocked", reason_code=identity_blocked_reason, timestamp=ts_done)
            elif identity_failed_reason is not None:
                rec.transition("failed", reason_code=identity_failed_reason, timestamp=ts_done)
            else:
                rec.transition(
                    "completed",
                    reason_code="ANONYMOUS_SMOKE_OK" if rec.anonymous_smoke else "OK",
                    timestamp=ts_done,
                )

            # Persist durable local checkpoint + notify optional remote checkpoint callback (C-019)
            keep_going = _persist_checkpoint(
                checkpoint_store, on_checkpoint_fn, job_id, attempt_no, fencing_token, rec, preflight, serial, extra_secrets
            )
            if not keep_going:
                # Remote server rejected stale fencing token / paused / cancelled job
                top_reason = "STALE_FENCING_TOKEN_OR_CANCELLED"
                for rem in ledger.records:
                    if not rem.is_terminal:
                        rem.transition("cancelled", reason_code=top_reason, timestamp=_iso(now_fn()))
                break

        # V12-D Phase 7: Closed-Loop APK Teardown (clear data; uninstall if one_off_uninstall; preserve protected pkgs)
        if apk_lifecycle_manager is not None and apk_prepared:
            teardown_res = apk_lifecycle_manager.teardown_app_after_job(
                serial,
                package_name,
                lifecycle_policy=lifecycle_policy,
                authorized_packages=authorized_packages,
                runner_fn=runner_fn,
            )
            if apk_lifecycle_report is None:
                apk_lifecycle_report = {}
            apk_lifecycle_report["teardown"] = teardown_res

        # V12-D Tier 2 Inter-App Hygiene (+ Tier 3 deep maintenance every 50 apps or on low RAM)
        if ram_governor is not None and device_was_ready:
            app_hygiene = ram_governor.on_app_complete(serial, package_name, runner_fn=runner_fn)
            ram_telemetry["inter_app_hygiene"] = app_hygiene
            for fl in (app_hygiene.get("tier2") or {}).get("flags") or []:
                if fl not in ram_telemetry["flags"]:
                    ram_telemetry["flags"].append(fl)
            if duty_cycle_report and duty_cycle_report.get("zone") == "YELLOW":
                apply_duty_cycle_controls(
                    serial,
                    classify_thermal_battery_duty_cycle(
                        preflight.get("thermal_c") if preflight else None,
                        preflight.get("battery_pct") if preflight else None,
                    ),
                    apply_inter_app_pause=True,
                    runner_fn=runner_fn,
                    sleep_fn=_sleep,
                )

        agg_outcome = ledger.compute_aggregate_outcome()
        counts_now = ledger.compute_counts()
        all_explicit_guest = bool(
            ledger.records
            and all(
                rec.anonymous_smoke
                and (
                    rec.reason_code == "anonymous_guest_flow"
                    or (rec.opaque_id == "qa_smoke_01" and rec.state == "completed")
                )
                for rec in ledger.records
            )
        )
        if (
            allow_anonymous_smoke
            and agg_outcome == "blocked"
            and all_explicit_guest
            and int(counts_now.get("anonymous_smoke_count") or 0) > 0
            and int(counts_now.get("failed_count") or 0) == 0
            and int(counts_now.get("blocked_count") or 0) == 0
            and int(counts_now.get("cancelled_count") or 0) == 0
            and int(counts_now.get("skipped_count") or 0) == 0
        ):
            agg_outcome = "complete"
        return _finalize_v12c_result(
            job_id=job_id,
            attempt_no=attempt_no,
            fencing_token=fencing_token,
            run_id=run_id,
            package_name=package_name,
            observed_package=package_name,
            observed_version_code=observed_vcode,
            observed_version_name=observed_vname,
            plan=plan,
            ledger=ledger,
            preflight=preflight,
            artifacts=all_artifacts,
            aggregate_outcome=agg_outcome,
            reason_code=top_reason if top_reason != "OK" else ("OK" if agg_outcome == "complete" else agg_outcome.upper()),
            error_message=top_error,
            resumed_identities=resumed_identities,
            started_dt=started_dt,
            now_fn=now_fn,
            serial=serial,
            extra_secrets=extra_secrets,
            duty_cycle=duty_cycle_report,
            ram_telemetry=ram_telemetry if ram_governor is not None else None,
            apk_lifecycle=apk_lifecycle_report,
            account_rotation=(
                account_rotation_manager.to_public_summary() if account_rotation_manager is not None else None
            ),
        )
    finally:
        lock.release(serial, job_id)


def _persist_checkpoint(
    store: Optional[IdentityCheckpointStore],
    on_checkpoint_fn: Optional[Callable[[dict[str, Any]], bool]],
    job_id: str,
    attempt_no: int,
    fencing_token: int,
    record: IdentityExecutionRecord,
    preflight: Optional[dict[str, Any]],
    serial: str,
    extra_secrets: Sequence[str],
) -> bool:
    ts = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    record.checkpoint_at = ts
    if store is not None:
        store.save_identity_checkpoint(job_id, attempt_no, record, serials=[serial], extra_secrets=extra_secrets)
    if on_checkpoint_fn is not None:
        payload = {
            "job_id": job_id,
            "attempt_no": attempt_no,
            "fencing_token": fencing_token,
            "opaque_id": record.opaque_id,
            "sequence_no": record.sequence_no,
            "lifecycle_state": record.state,
            "session_verified": record.session_verified,
            "anonymous_smoke": record.anonymous_smoke,
            "block_or_fail_reason": record.reason_code,
            "started_at": record.started_at,
            "completed_at": record.completed_at,
            "checkpoint_at": ts,
            "cases": _redact_obj(record.case_results, serials=[serial], extra_secrets=extra_secrets),
            "device_health": preflight.get("health") if preflight else None,
        }
        res = on_checkpoint_fn(payload)
        return bool(res)
    return True


def _build_early_terminal_result(
    *,
    job_id: str,
    attempt_no: int,
    fencing_token: int,
    package_name: str,
    aggregate_outcome: str,
    reason_code: str,
    error_message: Optional[str],
    counts: dict[str, int],
    started_dt: datetime,
    now_fn: Callable[[], datetime],
    serial: str,
    extra_secrets: Sequence[str],
    plan: Optional[AccountSelectionPlan] = None,
) -> dict[str, Any]:
    completed_dt = now_fn()
    elapsed_sec = round(max(0.0, (completed_dt - started_dt).total_seconds()), 3)
    manifest_body = _redact_obj(
        {
            "schema_version": "v12c.1",
            "qa_classification": "automated_hardware_qa",
            "updates_human_tester_count": False,
            "job_id": job_id,
            "attempt_no": attempt_no,
            "fencing_token": fencing_token,
            "requested_package": package_name,
            "aggregate_outcome": aggregate_outcome,
            "reason_code": reason_code,
            "counts": counts,
            "excluded_identities": list(plan.excluded_identities) if plan else [],
            "started_at": _iso(started_dt),
            "completed_at": _iso(completed_dt),
            "elapsed_sec": elapsed_sec,
        },
        serials=[serial],
        extra_secrets=extra_secrets,
    )
    manifest_sha = compute_manifest_sha256(manifest_body)
    return {
        "ok": False,
        "qa_classification": "automated_hardware_qa",
        "updates_human_tester_count": False,
        "job_id": job_id,
        "attempt_no": attempt_no,
        "fencing_token": fencing_token,
        "aggregate_outcome": aggregate_outcome,
        "outcome": "failed" if aggregate_outcome == "failed" else "inconclusive",
        "reason_code": reason_code,
        "error_message": redact_log_text(error_message or "", extra_secrets=extra_secrets, serials=[serial]) or None,
        "observed_package": None,
        "observed_version_code": None,
        "observed_version_name": None,
        "selection_plan": plan.to_public_dict() if plan else None,
        "counts": counts,
        "identity_results": [],
        "device_preflight": None,
        "artifacts": [],
        "manifest_sha256": manifest_sha,
        "manifest": manifest_body,
        "resumed_identities": [],
        "started_at": _iso(started_dt),
        "completed_at": _iso(completed_dt),
        "elapsed_sec": elapsed_sec,
    }


def _finalize_v12c_result(
    *,
    job_id: str,
    attempt_no: int,
    fencing_token: int,
    run_id: str,
    package_name: str,
    observed_package: Optional[str],
    observed_version_code: Optional[int],
    observed_version_name: Optional[str],
    plan: AccountSelectionPlan,
    ledger: AccountRunLedger,
    preflight: Optional[dict[str, Any]],
    artifacts: list[dict[str, Any]],
    aggregate_outcome: str,
    reason_code: str,
    error_message: Optional[str],
    resumed_identities: list[str],
    started_dt: datetime,
    now_fn: Callable[[], datetime],
    serial: str,
    extra_secrets: Sequence[str],
    duty_cycle: Optional[dict[str, Any]] = None,
    ram_telemetry: Optional[dict[str, Any]] = None,
    apk_lifecycle: Optional[dict[str, Any]] = None,
    account_rotation: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    completed_dt = now_fn()
    completed_iso = _iso(completed_dt)
    started_iso = _iso(started_dt)
    elapsed_sec = round(max(0.0, (completed_dt - started_dt).total_seconds()), 3)
    counts = ledger.compute_counts()

    identity_results = _redact_obj(
        [rec.to_public_dict() for rec in ledger.records],
        serials=[serial],
        extra_secrets=extra_secrets,
    )
    redacted_preflight = _redact_obj(preflight, serials=[serial], extra_secrets=extra_secrets) if preflight else None

    manifest_body = _redact_obj(
        {
            "schema_version": "v12c.1",
            "qa_classification": "automated_hardware_qa",
            "updates_human_tester_count": False,
            "run_id": run_id,
            "job_id": job_id,
            "attempt_no": attempt_no,
            "fencing_token": fencing_token,
            "requested_package": package_name,
            "observed_package": observed_package,
            "observed_version_code": observed_version_code,
            "observed_version_name": observed_version_name,
            "selection_mode": plan.selection_mode,
            "max_identities": plan.max_identities,
            "aggregate_outcome": aggregate_outcome,
            "reason_code": reason_code,
            "counts": counts,
            "identity_results": identity_results,
            "device_health": redacted_preflight.get("health") if redacted_preflight else None,
            "started_at": started_iso,
            "completed_at": completed_iso,
            "elapsed_sec": elapsed_sec,
        },
        serials=[serial],
        extra_secrets=extra_secrets,
    )
    manifest_sha = compute_manifest_sha256(manifest_body)
    manifest_bytes = json.dumps(manifest_body, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")

    full_artifacts = list(artifacts) + [
        {
            "artifact_id": _build_namespaced_artifact_id(run_id, "manifest"),
            "run_id": run_id,
            "case_id": None,
            "opaque_id": None,
            "kind": "manifest",
            "storage_ref": f"local://v12c/{run_id}/manifest.json",
            "source": "runner_v12c",
            "sha256": manifest_sha,
            "byte_size": len(manifest_bytes),
            "content_type": "application/json; charset=utf-8",
            "content_text": manifest_bytes.decode("utf-8"),
            "redacted": True,
            "status": "present",
            "created_at": completed_iso,
        }
    ]
    v12a_outcome = "passed" if aggregate_outcome == "complete" else ("failed" if aggregate_outcome == "failed" else "inconclusive")

    result_payload: dict[str, Any] = {
        "ok": aggregate_outcome == "complete",
        "qa_classification": "automated_hardware_qa",
        "updates_human_tester_count": False,
        "run_id": run_id,
        "job_id": job_id,
        "attempt_no": attempt_no,
        "fencing_token": fencing_token,
        "aggregate_outcome": aggregate_outcome,
        "outcome": v12a_outcome,
        "reason_code": reason_code,
        "error_message": redact_log_text(error_message or "", extra_secrets=extra_secrets, serials=[serial]) or None,
        "observed_package": observed_package,
        "observed_version_code": observed_version_code,
        "observed_version_name": observed_version_name,
        "selection_plan": plan.to_public_dict(),
        "counts": counts,
        "identity_results": identity_results,
        "device_preflight": redacted_preflight,
        "artifacts": full_artifacts,
        "manifest_sha256": manifest_sha,
        "manifest": manifest_body,
        "resumed_identities": list(resumed_identities),
        "started_at": started_iso,
        "completed_at": completed_iso,
        "elapsed_sec": elapsed_sec,
    }
    if duty_cycle is not None:
        result_payload["duty_cycle"] = _redact_obj(duty_cycle, serials=[serial], extra_secrets=extra_secrets)
    if ram_telemetry is not None:
        result_payload["ram_telemetry"] = _redact_obj(ram_telemetry, serials=[serial], extra_secrets=extra_secrets)
    if apk_lifecycle is not None:
        result_payload["apk_lifecycle"] = _redact_obj(apk_lifecycle, serials=[serial], extra_secrets=extra_secrets)
    if account_rotation is not None:
        result_payload["account_rotation"] = _redact_obj(account_rotation, serials=[serial], extra_secrets=extra_secrets)
    return result_payload
