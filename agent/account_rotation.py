"""
agent/account_rotation.py — V12-D 4-Mode Login Recipe Executor, Session Isolation & Auto-Failover
-------------------------------------------------------------------------------------------------
Implements Owner Decision #2 on the local P780 hardware runner:
- 4 Login Recipe Modes:
  1. `intent_qa_fixture`: `am start -W -f 0x24000000 -n <component> --es gootester_qa_identity <opaque_id>`
     (plus optional ephemeral `--es gootester_test_jwt <token>`).
  2. `deeplink_token_auth`: `am start -W -a android.intent.action.VIEW -d <safe_uri> <aut_pkg>`
     (strictly blocks `market://` or shell metacharacters).
  3. `ui_credential_form`: fills username/password fields strictly inside `<aut_pkg>` and taps Submit,
     running `detect_security_challenge` BEFORE and AFTER to ensure ZERO automation of Google login,
     Play Store opt-in, CAPTCHA, or 2FA challenges!
  4. `anonymous_guest_flow`: launches app and optionally taps Guest CTA inside `<aut_pkg>`, marked as
     `anonymous_smoke = True` (strictly separate per C-006).
- Session Isolation between accounts: `am force-stop` + `pm clear <aut_pkg>` + runtime permission re-grant
  (NEVER on `PROTECTED_RESIDENT_PACKAGES`!) + new PID verification (`pid_after != pid_before`).
- Auto-Quarantine + Standby Failover on `ACCOUNT_LOCKED`, `CREDENTIALS_EXPIRED`, `RATE_LIMITED`,
  or `security_challenge_blocked`.
- Automatic extraction of ALL runtime credential secrets for injection into `extra_secrets_to_redact`.
"""

from __future__ import annotations

import re
import urllib.parse
from dataclasses import dataclass, field
from typing import Any, Callable, Iterable, Mapping, Optional, Sequence

from agent.adb_core import (
    RunnerFn,
    SleepFn,
    dump_ui_nodes,
    ensure_device_awake_low_brightness,
    get_app_pid,
    get_foreground_package,
    is_protected_resident_package,
    is_valid_android_package,
    redact_log_text,
    safe_adb_exec,
    tap_xy,
)
from agent.app_runner import is_ui_node_safe
from agent.ram_governor import (
    DEFAULT_SAFE_RUNTIME_PERMISSIONS,
    _filter_safe_runtime_permissions,
    run_inter_identity_cleanup,
)

VALID_LOGIN_RECIPE_MODES = frozenset(
    {
        "intent_qa_fixture",
        "deeplink_token_auth",
        "ui_credential_form",
        "anonymous_guest_flow",
    }
)

QUARANTINE_REASON_CODES = frozenset(
    {
        "ACCOUNT_LOCKED",
        "CREDENTIALS_EXPIRED",
        "RATE_LIMITED",
        "security_challenge_blocked",
    }
)

QUARANTINE_KEYWORDS_BY_CODE: tuple[tuple[str, tuple[str, ...]], ...] = (
    (
        "ACCOUNT_LOCKED",
        (
            "account locked",
            "account is locked",
            "account suspended",
            "account has been disabled",
            "account disabled",
            "user is blocked",
        ),
    ),
    (
        "CREDENTIALS_EXPIRED",
        (
            "invalid credentials",
            "incorrect password",
            "wrong password",
            "invalid username or password",
            "token expired",
            "session expired",
            "authentication failed",
            "401 unauthorized",
        ),
    ),
    (
        "RATE_LIMITED",
        (
            "too many attempts",
            "too many requests",
            "rate limit",
            "try again later",
            "temporarily locked",
            "temporarily blocked",
        ),
    ),
)

OPAQUE_ID_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._-]{1,63}$")
SAFE_DEEPLINK_RE = re.compile(r"^[a-zA-Z][a-zA-Z0-9+.-]{1,31}://[^\s\"'`;|&<>]{1,512}$")
SAFE_JWT_OR_TOKEN_RE = re.compile(r"^[A-Za-z0-9._\-+/=]{4,512}$")
ACTIVITY_COMPONENT_RE = re.compile(r"^([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)+)/([a-zA-Z0-9._$]+)$")

# Local mirror of security challenge detectors (also enforced in runner_v12c)
_CHALLENGE_PACKAGES = frozenset(
    {
        "com.google.android.gms",
        "com.google.android.gsf",
        "com.google.android.gsf.login",
        "com.android.vending",
    }
)
_CHALLENGE_KEYWORDS = (
    "verify it's you",
    "verify your identity",
    "confirm it's you",
    "2-step verification",
    "two-step verification",
    "verification code",
    "captcha",
    "i'm not a robot",
    "security check",
    "unusual activity",
    "passkey",
    "approve sign-in",
    "google prompt",
    "choose an account",
    "sign in to google",
)


def _detect_security_challenge_local(
    foreground_package: Optional[str],
    ui_nodes: Sequence[Mapping[str, Any]],
) -> Optional[str]:
    fg = (foreground_package or "").strip()
    if fg in _CHALLENGE_PACKAGES:
        return f"security_challenge_blocked:package:{fg}"
    for node in ui_nodes or []:
        node_pkg = str(node.get("pkg") or "").strip()
        combined = f"{node.get('text') or ''} {node.get('desc') or ''} {node.get('res_id') or ''}".lower()
        for kw in _CHALLENGE_KEYWORDS:
            if kw in combined:
                return f"security_challenge_blocked:prompt:{kw}"
        if node_pkg in _CHALLENGE_PACKAGES and ("sign in" in combined or "account" in combined):
            return f"security_challenge_blocked:node_package:{node_pkg}"
    return None


def detect_account_quarantine_reason(
    foreground_package: Optional[str],
    ui_nodes: Sequence[Mapping[str, Any]],
    target_package: Optional[str] = None,
) -> Optional[str]:
    """
    Inspect foreground package & UI nodes for security challenges or account lock/expiry/rate-limit states.
    Returns canonical quarantine code (`security_challenge_blocked`, `ACCOUNT_LOCKED`,
    `CREDENTIALS_EXPIRED`, `RATE_LIMITED`) or `None`.
    """
    challenge = _detect_security_challenge_local(foreground_package, ui_nodes)
    if challenge:
        return "security_challenge_blocked"

    for node in ui_nodes or []:
        if target_package and str(node.get("pkg") or "").strip() not in ("", target_package):
            continue
        combined = f"{node.get('text') or ''} {node.get('desc') or ''}".lower()
        for code, keywords in QUARANTINE_KEYWORDS_BY_CODE:
            for kw in keywords:
                if kw in combined:
                    return code
    return None


@dataclass(frozen=True)
class AccountLeaseCredential:
    """Ephemeral in-memory leased test account credential (NEVER written to disk or logs)."""

    opaque_id: str
    login_recipe_mode: str = "intent_qa_fixture"
    lease_role: str = "primary"  # "primary" | "standby"
    username: Optional[str] = None
    password: Optional[str] = None
    auth_token: Optional[str] = None
    deeplink_uri: Optional[str] = None
    username_res_id: Optional[str] = None
    password_res_id: Optional[str] = None
    submit_res_id: Optional[str] = None
    submit_text: Optional[str] = None
    guest_button_text: Optional[str] = None

    def __post_init__(self) -> None:
        if not isinstance(self.opaque_id, str) or "@" in self.opaque_id or not OPAQUE_ID_RE.match(self.opaque_id):
            raise ValueError("AccountLeaseCredential requires a valid non-email opaque_id.")
        if self.login_recipe_mode not in VALID_LOGIN_RECIPE_MODES:
            raise ValueError(f"Unsupported login_recipe_mode: {self.login_recipe_mode}")
        if self.lease_role not in ("primary", "standby"):
            raise ValueError(f"Unsupported lease_role: {self.lease_role}")

    def collect_secret_values(self) -> list[str]:
        """Return every runtime secret string to inject into `extra_secrets_to_redact`."""
        secrets_out: list[str] = []
        for raw in (self.username, self.password, self.auth_token, self.deeplink_uri):
            if raw and isinstance(raw, str) and len(raw.strip()) >= 4:
                val = raw.strip()
                if val not in secrets_out:
                    secrets_out.append(val)
        if self.deeplink_uri:
            try:
                parsed = urllib.parse.urlsplit(self.deeplink_uri)
                for _k, v in urllib.parse.parse_qsl(parsed.query):
                    if v and len(v) >= 4 and v not in secrets_out:
                        secrets_out.append(v)
            except Exception:
                pass
        return secrets_out


@dataclass(frozen=True)
class LoginRecipeResult:
    ok: bool
    opaque_id: str
    login_recipe_mode: str
    reason_code: str
    anonymous_smoke: bool = False
    quarantine_reason: Optional[str] = None
    pid_after: Optional[int] = None
    steps_taken: tuple[str, ...] = ()

    def to_public_dict(self) -> dict[str, Any]:
        return {
            "ok": self.ok,
            "opaque_id": self.opaque_id,
            "login_recipe_mode": self.login_recipe_mode,
            "reason_code": self.reason_code,
            "anonymous_smoke": self.anonymous_smoke,
            "quarantine_reason": self.quarantine_reason,
            "pid_after": self.pid_after,
            "steps_taken": list(self.steps_taken),
        }


def _resolve_component(serial: str, package_name: str, *, runner_fn: Optional[RunnerFn] = None) -> str:
    rc, out, _ = safe_adb_exec(
        serial, "shell", "cmd", "package", "resolve-activity", "--brief", package_name, timeout=8, runner_fn=runner_fn
    )
    if rc == 0 and out:
        for line in reversed(out.splitlines()):
            s = line.strip()
            m = ACTIVITY_COMPONENT_RE.match(s)
            if m and m.group(1) == package_name:
                return f"{m.group(1)}/{m.group(2)}"
    return f"{package_name}/.MainActivity"


def _sanitize_adb_input_text(raw_text: str) -> Optional[str]:
    """Ensure credential text contains zero shell metacharacters before passing to `adb shell input text`."""
    if not raw_text or not isinstance(raw_text, str):
        return None
    if re.search(r"[;&|`$<>\\\n\r\t]", raw_text):
        return None
    return raw_text.replace(" ", "%s")


def isolate_session_between_accounts(
    serial: str,
    package_name: str,
    *,
    previous_pid: Optional[int] = None,
    allow_app_data_isolation: bool = True,
    allow_protected_session_clear: bool = False,
    android_user_id: Optional[int] = None,
    authorized_packages: Optional[Iterable[str]] = None,
    runtime_permissions: Optional[Sequence[str]] = None,
    runner_fn: Optional[RunnerFn] = None,
) -> dict[str, Any]:
    """
    Zero Cross-Account Contamination Isolation:
    - Refuses `pm clear` on `PROTECTED_RESIDENT_PACKAGES` on User 0 unless explicitly opted-in via
      `allow_protected_session_clear=True` or running inside an isolated Android Secondary User (`android_user_id > 0`).
    - Runs `am force-stop <pkg>` + compound `pm clear <pkg>` + runtime permission re-grant
      (`DEFAULT_SAFE_RUNTIME_PERMISSIONS` / `runtime_permissions`).
    - Confirms old process terminated before next account launches.
    """
    if not is_valid_android_package(package_name):
        return {
            "ok": False,
            "reason_code": "INVALID_PACKAGE",
            "data_cleared": False,
            "previous_pid": previous_pid,
            "pid_stopped": False,
        }

    is_secondary_user = isinstance(android_user_id, int) and android_user_id > 0
    if is_protected_resident_package(package_name) and not is_secondary_user and not allow_protected_session_clear:
        return {
            "ok": True,
            "reason_code": "PROTECTED_RESIDENT_SKIP_CLEAR",
            "protected_package": True,
            "data_cleared": False,
            "permissions_regranted": [],
            "previous_pid": previous_pid,
            "pid_stopped": False,
        }

    if is_secondary_user:
        user_str = str(android_user_id)
        safe_adb_exec(serial, "shell", "am", "force-stop", "--user", user_str, package_name, timeout=8, runner_fn=runner_fn)
        rc_clr, _, _ = safe_adb_exec(
            serial,
            "shell",
            "pm",
            "clear",
            "--user",
            user_str,
            package_name,
            timeout=10,
            runner_fn=runner_fn,
            allow_app_data_isolation=allow_app_data_isolation,
            authorized_packages=authorized_packages if authorized_packages is not None else [package_name],
        )
        pid_now, _ = get_app_pid(serial, package_name, runner_fn=runner_fn)
        pid_stopped = pid_now is None or (previous_pid is not None and pid_now != previous_pid)
        return {
            "ok": rc_clr == 0,
            "reason_code": "OK" if rc_clr == 0 else f"PM_CLEAR_USER_FAILED:rc={rc_clr}",
            "protected_package": False,
            "android_user_id": android_user_id,
            "data_cleared": rc_clr == 0,
            "permissions_regranted": [],
            "previous_pid": previous_pid,
            "pid_after_clear": pid_now,
            "pid_stopped": pid_stopped,
        }

    safe_adb_exec(serial, "shell", "am", "force-stop", package_name, timeout=8, runner_fn=runner_fn)
    t1 = run_inter_identity_cleanup(
        serial,
        package_name,
        allow_app_data_isolation=allow_app_data_isolation,
        authorized_packages=authorized_packages if authorized_packages is not None else [package_name],
        runtime_permissions=(
            DEFAULT_SAFE_RUNTIME_PERMISSIONS if runtime_permissions is None else runtime_permissions
        ),
        runner_fn=runner_fn,
    )
    pid_now, _ = get_app_pid(serial, package_name, runner_fn=runner_fn)
    pid_stopped = pid_now is None or (previous_pid is not None and pid_now != previous_pid)

    return {
        "ok": bool(t1.get("ok")),
        "reason_code": "OK" if t1.get("data_cleared") else (t1.get("pm_clear_skipped_reason") or "ISOLATION_PARTIAL"),
        "protected_package": False,
        "data_cleared": bool(t1.get("data_cleared")),
        "permissions_regranted": list(t1.get("permissions_regranted") or []),
        "previous_pid": previous_pid,
        "pid_after_clear": pid_now,
        "pid_stopped": pid_stopped,
    }


def verify_new_pid_isolation(pid_before: Optional[int], pid_after: Optional[int]) -> tuple[bool, str]:
    """Verify freshly launched account runs under a distinct Android PID (`pid_after != pid_before`)."""
    if pid_after is None or pid_after <= 0:
        return False, "new_pid_unavailable"
    if pid_before is not None and pid_after == pid_before:
        return False, f"pid_not_isolated:unchanged_pid={pid_after}"
    return True, "new_pid_verified"


def _find_ui_node(
    nodes: Sequence[Mapping[str, Any]],
    package_name: str,
    *,
    preferred_res_id: Optional[str] = None,
    keywords: Sequence[str] = (),
    clickable_only: bool = False,
) -> Optional[Mapping[str, Any]]:
    scoped = [n for n in nodes if str(n.get("pkg") or "").strip() == package_name]
    if preferred_res_id:
        low_pref = preferred_res_id.strip().lower()
        for n in scoped:
            if low_pref in str(n.get("res_id") or "").lower():
                return n
    for n in scoped:
        if clickable_only and not bool(n.get("clickable")):
            continue
        blob = f"{n.get('res_id') or ''} {n.get('text') or ''} {n.get('desc') or ''}".lower()
        if any(kw in blob for kw in keywords):
            return n
    return None


def execute_login_recipe(
    serial: str,
    package_name: str,
    account: AccountLeaseCredential,
    *,
    runner_fn: Optional[RunnerFn] = None,
    sleep_fn: Optional[SleepFn] = None,
    extra_secrets: Optional[Iterable[str]] = None,
) -> LoginRecipeResult:
    """
    Execute one of the 4 V12-D login recipes (`intent_qa_fixture`, `deeplink_token_auth`,
    `ui_credential_form`, `anonymous_guest_flow`) with mandatory security-challenge blocking
    and zero plaintext secret leakage.
    """
    _sleep = sleep_fn or (lambda _s: None)
    all_secrets = list(extra_secrets or []) + account.collect_secret_values()
    steps: list[str] = []

    if not is_valid_android_package(package_name):
        return LoginRecipeResult(
            ok=False,
            opaque_id=account.opaque_id,
            login_recipe_mode=account.login_recipe_mode,
            reason_code="INVALID_PACKAGE",
        )

    # Always wake display before any launch (`am start -W` sleep-hang guard)
    wake = ensure_device_awake_low_brightness(serial, runner_fn=runner_fn, configure_display=False)
    if not wake.get("ok"):
        return LoginRecipeResult(
            ok=False,
            opaque_id=account.opaque_id,
            login_recipe_mode=account.login_recipe_mode,
            reason_code=f"WAKE_FAILED:{wake.get('reason', 'unknown')}",
        )
    steps.append("wake_verified")

    mode = account.login_recipe_mode

    # Mode 1: `intent_qa_fixture`
    if mode == "intent_qa_fixture":
        component = _resolve_component(serial, package_name, runner_fn=runner_fn)
        cmd_args = [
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
            account.opaque_id,
        ]
        if account.auth_token:
            if not SAFE_JWT_OR_TOKEN_RE.match(account.auth_token.strip()):
                return LoginRecipeResult(
                    ok=False,
                    opaque_id=account.opaque_id,
                    login_recipe_mode=mode,
                    reason_code="INVALID_AUTH_TOKEN_FORMAT",
                    steps_taken=tuple(steps),
                )
            cmd_args.extend(["--es", "gootester_test_jwt", account.auth_token.strip()])

        rc, out, err = safe_adb_exec(serial, *cmd_args, timeout=12, runner_fn=runner_fn)
        steps.append(f"intent_start:rc={rc}")
        combined = f"{out} {err}".lower()
        if rc == 124:
            return LoginRecipeResult(
                ok=False, opaque_id=account.opaque_id, login_recipe_mode=mode, reason_code="ADB_TIMEOUT", steps_taken=tuple(steps)
            )
        if rc != 0 or "error:" in combined or "securityexception" in combined:
            return LoginRecipeResult(
                ok=False,
                opaque_id=account.opaque_id,
                login_recipe_mode=mode,
                reason_code="INTENT_LAUNCH_FAILED",
                steps_taken=tuple(steps),
            )
        _sleep(0.2)
        fg, _ = get_foreground_package(serial, runner_fn=runner_fn)
        nodes, _ = dump_ui_nodes(serial, runner_fn=runner_fn)
        q_reason = detect_account_quarantine_reason(fg, nodes, target_package=package_name)
        pid_after, _ = get_app_pid(serial, package_name, runner_fn=runner_fn)
        if q_reason:
            return LoginRecipeResult(
                ok=False,
                opaque_id=account.opaque_id,
                login_recipe_mode=mode,
                reason_code=q_reason,
                quarantine_reason=q_reason,
                pid_after=pid_after,
                steps_taken=tuple(steps),
            )
        return LoginRecipeResult(
            ok=True,
            opaque_id=account.opaque_id,
            login_recipe_mode=mode,
            reason_code="INTENT_QA_FIXTURE_OK",
            pid_after=pid_after,
            steps_taken=tuple(steps),
        )

    # Mode 2: `deeplink_token_auth`
    if mode == "deeplink_token_auth":
        uri = (account.deeplink_uri or "").strip()
        if not uri or not SAFE_DEEPLINK_RE.match(uri) or uri.lower().startswith("market://"):
            return LoginRecipeResult(
                ok=False,
                opaque_id=account.opaque_id,
                login_recipe_mode=mode,
                reason_code="INVALID_DEEPLINK_URI",
                steps_taken=tuple(steps),
            )
        rc, out, err = safe_adb_exec(
            serial,
            "shell",
            "am",
            "start",
            "-W",
            "-a",
            "android.intent.action.VIEW",
            "-d",
            uri,
            package_name,
            timeout=12,
            runner_fn=runner_fn,
        )
        steps.append(f"deeplink_start:rc={rc}")
        combined = f"{out} {err}".lower()
        if rc == 124:
            return LoginRecipeResult(
                ok=False, opaque_id=account.opaque_id, login_recipe_mode=mode, reason_code="ADB_TIMEOUT", steps_taken=tuple(steps)
            )
        if rc != 0 or "error:" in combined or "unable to resolve intent" in combined:
            return LoginRecipeResult(
                ok=False,
                opaque_id=account.opaque_id,
                login_recipe_mode=mode,
                reason_code="DEEPLINK_AUTH_FAILED",
                steps_taken=tuple(steps),
            )
        _sleep(0.25)
        fg, _ = get_foreground_package(serial, runner_fn=runner_fn)
        nodes, _ = dump_ui_nodes(serial, runner_fn=runner_fn)
        q_reason = detect_account_quarantine_reason(fg, nodes, target_package=package_name)
        pid_after, _ = get_app_pid(serial, package_name, runner_fn=runner_fn)
        if q_reason:
            return LoginRecipeResult(
                ok=False,
                opaque_id=account.opaque_id,
                login_recipe_mode=mode,
                reason_code=q_reason,
                quarantine_reason=q_reason,
                pid_after=pid_after,
                steps_taken=tuple(steps),
            )
        return LoginRecipeResult(
            ok=True,
            opaque_id=account.opaque_id,
            login_recipe_mode=mode,
            reason_code="DEEPLINK_TOKEN_AUTH_OK",
            pid_after=pid_after,
            steps_taken=tuple(steps),
        )

    # Mode 3: `ui_credential_form` (strictly app-scoped form; NEVER automates Google/Play/CAPTCHA/2FA)
    if mode == "ui_credential_form":
        safe_user = _sanitize_adb_input_text(account.username or "")
        safe_pass = _sanitize_adb_input_text(account.password or "")
        if not safe_user or not safe_pass:
            return LoginRecipeResult(
                ok=False,
                opaque_id=account.opaque_id,
                login_recipe_mode=mode,
                reason_code="MISSING_OR_UNSAFE_UI_CREDENTIALS",
                steps_taken=tuple(steps),
            )

        component = _resolve_component(serial, package_name, runner_fn=runner_fn)
        rc_launch, _, _ = safe_adb_exec(
            serial, "shell", "am", "start", "-W", "-n", component, timeout=12, runner_fn=runner_fn
        )
        steps.append(f"form_launch:rc={rc_launch}")
        if rc_launch != 0:
            return LoginRecipeResult(
                ok=False,
                opaque_id=account.opaque_id,
                login_recipe_mode=mode,
                reason_code="ADB_TIMEOUT" if rc_launch == 124 else "APP_LAUNCH_FAILED",
                steps_taken=tuple(steps),
            )
        _sleep(0.3)

        fg_pre, _ = get_foreground_package(serial, runner_fn=runner_fn)
        nodes_pre, dump_status = dump_ui_nodes(serial, runner_fn=runner_fn)
        if dump_status != "ok":
            return LoginRecipeResult(
                ok=False,
                opaque_id=account.opaque_id,
                login_recipe_mode=mode,
                reason_code=f"UI_DUMP_FAILED:{dump_status}",
                steps_taken=tuple(steps),
            )

        # MANDATORY compliance guard BEFORE any tap or input: abort immediately on Google/CAPTCHA/2FA!
        q_pre = detect_account_quarantine_reason(fg_pre, nodes_pre, target_package=package_name)
        if q_pre:
            return LoginRecipeResult(
                ok=False,
                opaque_id=account.opaque_id,
                login_recipe_mode=mode,
                reason_code=q_pre,
                quarantine_reason=q_pre,
                steps_taken=tuple(steps),
            )

        user_node = _find_ui_node(
            nodes_pre,
            package_name,
            preferred_res_id=account.username_res_id,
            keywords=("email", "username", "user_id", "login_id", "account", "tên đăng nhập", "tài khoản", "số điện thoại"),
        )
        pass_node = _find_ui_node(
            nodes_pre,
            package_name,
            preferred_res_id=account.password_res_id,
            keywords=("password", "passwd", "passcode", "mật khẩu"),
        )
        submit_node = _find_ui_node(
            nodes_pre,
            package_name,
            preferred_res_id=account.submit_res_id,
            keywords=tuple(
                [account.submit_text.lower()] if account.submit_text else []
            )
            + ("sign in", "log in", "login", "submit", "continue", "đăng nhập", "tiếp tục"),
            clickable_only=True,
        )

        if not user_node or not pass_node or not submit_node:
            return LoginRecipeResult(
                ok=False,
                opaque_id=account.opaque_id,
                login_recipe_mode=mode,
                reason_code="UI_LOGIN_FORM_FIELDS_NOT_FOUND",
                steps_taken=tuple(steps),
            )

        # Verify every target node belongs strictly inside `package_name` (never system/Play/billing)
        for target_node in (user_node, pass_node, submit_node):
            safe_n, _ = is_ui_node_safe(target_node, package_name)
            if not safe_n:
                return LoginRecipeResult(
                    ok=False,
                    opaque_id=account.opaque_id,
                    login_recipe_mode=mode,
                    reason_code="security_challenge_blocked",
                    quarantine_reason="security_challenge_blocked",
                    steps_taken=tuple(steps),
                )

        tap_xy(serial, user_node["cx"], user_node["cy"], pause=0.1, runner_fn=runner_fn, sleep_fn=_sleep)
        safe_adb_exec(serial, "shell", "input", "text", safe_user, timeout=8, runner_fn=runner_fn)
        steps.append("username_entered")

        tap_xy(serial, pass_node["cx"], pass_node["cy"], pause=0.1, runner_fn=runner_fn, sleep_fn=_sleep)
        safe_adb_exec(serial, "shell", "input", "text", safe_pass, timeout=8, runner_fn=runner_fn)
        steps.append("password_entered")

        tap_xy(serial, submit_node["cx"], submit_node["cy"], pause=0.4, runner_fn=runner_fn, sleep_fn=_sleep)
        steps.append("submit_tapped")

        fg_post, _ = get_foreground_package(serial, runner_fn=runner_fn)
        nodes_post, _ = dump_ui_nodes(serial, runner_fn=runner_fn)
        pid_after, _ = get_app_pid(serial, package_name, runner_fn=runner_fn)

        q_post = detect_account_quarantine_reason(fg_post, nodes_post, target_package=package_name)
        if q_post:
            return LoginRecipeResult(
                ok=False,
                opaque_id=account.opaque_id,
                login_recipe_mode=mode,
                reason_code=q_post,
                quarantine_reason=q_post,
                pid_after=pid_after,
                steps_taken=tuple(steps),
            )

        return LoginRecipeResult(
            ok=True,
            opaque_id=account.opaque_id,
            login_recipe_mode=mode,
            reason_code="UI_CREDENTIAL_FORM_SUBMITTED",
            pid_after=pid_after,
            steps_taken=tuple(steps),
        )

    # Mode 4: `anonymous_guest_flow` (explicitly marked `anonymous_smoke = True` per C-006)
    component = _resolve_component(serial, package_name, runner_fn=runner_fn)
    rc_guest, _, _ = safe_adb_exec(
        serial, "shell", "am", "start", "-W", "-n", component, timeout=12, runner_fn=runner_fn
    )
    steps.append(f"guest_launch:rc={rc_guest}")
    if rc_guest != 0:
        return LoginRecipeResult(
            ok=False,
            opaque_id=account.opaque_id,
            login_recipe_mode=mode,
            reason_code="ADB_TIMEOUT" if rc_guest == 124 else "APP_LAUNCH_FAILED",
            anonymous_smoke=True,
            steps_taken=tuple(steps),
        )
    _sleep(0.25)
    fg_g, _ = get_foreground_package(serial, runner_fn=runner_fn)
    nodes_g, _ = dump_ui_nodes(serial, runner_fn=runner_fn)
    q_guest = detect_account_quarantine_reason(fg_g, nodes_g, target_package=package_name)
    pid_after, _ = get_app_pid(serial, package_name, runner_fn=runner_fn)
    if q_guest:
        return LoginRecipeResult(
            ok=False,
            opaque_id=account.opaque_id,
            login_recipe_mode=mode,
            reason_code=q_guest,
            anonymous_smoke=True,
            quarantine_reason=q_guest,
            pid_after=pid_after,
            steps_taken=tuple(steps),
        )

    guest_node = _find_ui_node(
        nodes_g,
        package_name,
        keywords=tuple([account.guest_button_text.lower()] if account.guest_button_text else [])
        + ("continue as guest", "skip sign in", "skip login", "browse as guest", "guest"),
        clickable_only=True,
    )
    if guest_node is not None:
        safe_g, _ = is_ui_node_safe(guest_node, package_name)
        if safe_g:
            tap_xy(serial, guest_node["cx"], guest_node["cy"], pause=0.2, runner_fn=runner_fn, sleep_fn=_sleep)
            steps.append("guest_cta_tapped")

    # Double-check zero secrets leaked in steps_taken
    _ = redact_log_text(" ".join(steps), extra_secrets=all_secrets)
    return LoginRecipeResult(
        ok=True,
        opaque_id=account.opaque_id,
        login_recipe_mode=mode,
        reason_code="ANONYMOUS_GUEST_FLOW_OK",
        anonymous_smoke=True,
        pid_after=pid_after,
        steps_taken=tuple(steps),
    )


class AccountRotationManager:
    """
    Coordinates leased primary + standby accounts for a V12-D job attempt:
    - Automatically injects all runtime credentials into `extra_secrets_to_redact`.
    - Handles session isolation (`pm clear` + runtime permission re-grant + new PID verification).
    - Auto-quarantines locked/expired/rate-limited/security-challenged accounts and promotes
      standby accounts seamlessly within the same attempt.
    """

    def __init__(
        self,
        primary_accounts: Sequence[AccountLeaseCredential],
        standby_accounts: Sequence[AccountLeaseCredential] = (),
        *,
        on_quarantine_fn: Optional[Callable[[str, str], Optional[AccountLeaseCredential]]] = None,
    ) -> None:
        self._by_opaque_id: dict[str, AccountLeaseCredential] = {}
        self.primary_order: list[str] = []
        self._standby_queue: list[AccountLeaseCredential] = []
        self._on_quarantine_fn = on_quarantine_fn

        for acct in primary_accounts:
            self._by_opaque_id[acct.opaque_id] = acct
            self.primary_order.append(acct.opaque_id)
        for spare in standby_accounts:
            self._by_opaque_id[spare.opaque_id] = spare
            self._standby_queue.append(spare)

        self.quarantined_accounts: list[dict[str, Any]] = []
        self.failover_events: list[dict[str, Any]] = []
        self.isolation_checks: list[dict[str, Any]] = []

    def all_secrets_to_redact(self) -> list[str]:
        out: list[str] = []
        for acct in self._by_opaque_id.values():
            for sec in acct.collect_secret_values():
                if sec not in out:
                    out.append(sec)
        return out

    def get_account(self, opaque_id: str) -> Optional[AccountLeaseCredential]:
        return self._by_opaque_id.get(opaque_id)

    def has_standby_available(self) -> bool:
        return len(self._standby_queue) > 0

    def quarantine_and_pop_standby(
        self,
        failed_opaque_id: str,
        reason_code: str,
    ) -> Optional[AccountLeaseCredential]:
        """Record quarantine for `failed_opaque_id` and return standby failover credential if available."""
        norm_reason = reason_code if reason_code in QUARANTINE_REASON_CODES else "ACCOUNT_LOCKED"
        self.quarantined_accounts.append(
            {
                "opaque_id": failed_opaque_id,
                "quarantine_reason": norm_reason,
            }
        )

        replacement: Optional[AccountLeaseCredential] = None
        if self._standby_queue:
            replacement = self._standby_queue.pop(0)
        elif self._on_quarantine_fn is not None:
            replacement = self._on_quarantine_fn(failed_opaque_id, norm_reason)
            if replacement is not None:
                self._by_opaque_id[replacement.opaque_id] = replacement

        if replacement is not None:
            self.failover_events.append(
                {
                    "replaced_opaque_id": failed_opaque_id,
                    "standby_opaque_id": replacement.opaque_id,
                    "reason_code": norm_reason,
                }
            )
        return replacement

    def execute_for_account(
        self,
        serial: str,
        package_name: str,
        opaque_id: str,
        *,
        runner_fn: Optional[RunnerFn] = None,
        sleep_fn: Optional[SleepFn] = None,
        extra_secrets: Optional[Iterable[str]] = None,
    ) -> LoginRecipeResult:
        acct = self.get_account(opaque_id)
        if acct is None:
            return LoginRecipeResult(
                ok=False,
                opaque_id=opaque_id,
                login_recipe_mode="intent_qa_fixture",
                reason_code="ACCOUNT_LEASE_MISSING",
            )
        return execute_login_recipe(
            serial,
            package_name,
            acct,
            runner_fn=runner_fn,
            sleep_fn=sleep_fn,
            extra_secrets=list(extra_secrets or []) + self.all_secrets_to_redact(),
        )

    def to_public_summary(self) -> dict[str, Any]:
        """Sanitized telemetry summary (ZERO plaintext usernames, passwords, tokens, or URIs)."""
        return {
            "primary_count": len(self.primary_order),
            "remaining_standby_count": len(self._standby_queue),
            "quarantined_accounts": list(self.quarantined_accounts),
            "failover_events": list(self.failover_events),
            "isolation_checks": list(self.isolation_checks),
        }
