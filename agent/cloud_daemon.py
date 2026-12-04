"""
agent/cloud_daemon.py — Signed Protocol v2 Hardware Bridge Daemon (V12)
-----------------------------------------------------------------------
Enforces WP5 + Q04 + Q09 + H06 + C03 invariants:
- Protocol v2 canonical signing matching `src/lib/hardware_queue.js` byte-for-byte.
- Requires explicit `GOOTESTER_CLOUD_URL`, `GOOTESTER_DEVICE_ID`, `GOOTESTER_DEVICE_SECRET`,
  and `GOOTESTER_ADB_SERIAL` (refuses live production URLs unless `GOOTESTER_ALLOW_LIVE_ENV=1`).
- Uses signed `POST /api/worker/v2/heartbeat`, `/v2/poll`, `/v2/renew`, and `/v2/complete`.
- Never uploads Google account email lists in heartbeats or logs.
- Local durable pending-completion store (redacted, zero plaintext secrets/PII; lease token sealed
  with per-device secret) so interrupted daemons retry completion idempotently without re-running.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import hmac
import io
import json
import logging
import logging.handlers
import os
import re
import secrets
import signal
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Iterable, Mapping, Optional, Sequence, Union

try:
    import fcntl
except ImportError:  # pragma: no cover - non-POSIX fallback
    fcntl = None  # type: ignore[assignment]

from agent.account_contract import ApprovedIdentity, DEFAULT_MAX_IDENTITIES, build_default_counts
from agent.account_rotation import AccountLeaseCredential, AccountRotationManager
from agent.adb_core import (
    RunnerFn,
    SleepFn,
    attempt_adb_usb_recovery,
    collect_device_preflight,
    get_device_telemetry,
    is_keyguard_locked,
    is_protected_resident_package,
    is_valid_android_package,
    redact_log_text,
)
from agent.apk_lifecycle import DeviceHotCacheManager, HostApkCache, STREAM_CHUNK_BYTES
from agent.app_runner import ALLOWED_OPERATION_TYPES, run_app_qa_session
from agent.ram_governor import P780RamGovernor, classify_thermal_battery_duty_cycle
from agent.runner_v12c import (
    IdentityCheckpointStore,
    LocalDeviceLeaseLock,
    SessionVerifierFn,
    TestCaseSpec,
    _build_early_terminal_result,
    default_qa_intent_identity_switcher,
    run_v12c_qa_job,
)

ROOT_DIR = Path(__file__).resolve().parent.parent
WORKER_PROTOCOL_VERSION = "v2"
LIVE_PROTECTED_HOSTS = (
    "totentung.tech",
    "gootester.com",
    "workers.dev",
)

# Signature: (method, url, headers, body_bytes, timeout_sec) -> (status_code, response_body_text)
HttpFn = Callable[[str, str, dict[str, str], bytes, int], tuple[int, str]]

ADB_RECOVERY_OFFLINE_THRESHOLD = 3
ADB_RECOVERY_MIN_INTERVAL_SEC = 300.0
LOG_FILE_MAX_BYTES = 10 * 1024 * 1024  # 10 MiB
LOG_FILE_BACKUP_COUNT = 5
DAEMON_LOGGER_NAME = "gootester.cloud_daemon"


def close_daemon_logger_handlers(logger: Optional[logging.Logger] = None) -> None:
    """Close and detach any rotating file handlers attached to the daemon logger."""
    target = logger or logging.getLogger(DAEMON_LOGGER_NAME)
    for handler in list(target.handlers):
        target.removeHandler(handler)
        try:
            handler.close()
        except Exception:
            pass


def configure_daemon_logger(
    log_file: Optional[Union[str, Path]] = None,
    *,
    max_bytes: int = LOG_FILE_MAX_BYTES,
    backup_count: int = LOG_FILE_BACKUP_COUNT,
) -> logging.Logger:
    """
    Configure the daemon logger with an optional `logging.handlers.RotatingFileHandler`
    (default 10 MiB maxBytes, 5 backups) so LaunchAgent logs auto-rotate without filling disk.
    """
    logger = logging.getLogger(DAEMON_LOGGER_NAME)
    logger.propagate = False
    logger.setLevel(logging.INFO)
    close_daemon_logger_handlers(logger)
    if log_file:
        path = Path(log_file)
        path.parent.mkdir(parents=True, exist_ok=True)
        handler = logging.handlers.RotatingFileHandler(
            str(path),
            maxBytes=int(max_bytes),
            backupCount=int(backup_count),
            encoding="utf-8",
        )
        formatter = logging.Formatter("%(asctime)sZ %(levelname)s %(message)s")
        formatter.converter = time.gmtime
        handler.setFormatter(formatter)
        logger.addHandler(handler)
    return logger


def _daemon_log(
    level: str,
    message: str,
    *,
    serials: Optional[Iterable[str]] = None,
    extra_secrets: Optional[Iterable[str]] = None,
    emit_console: bool = False,
    to_stderr: bool = False,
) -> str:
    """Redact message and emit to rotating file logger (if configured) and optionally console."""
    safe_msg = redact_log_text(message, extra_secrets=extra_secrets, serials=serials)
    logger = logging.getLogger(DAEMON_LOGGER_NAME)
    if logger.handlers:
        log_fn = getattr(logger, level.lower(), logger.info)
        log_fn("%s", safe_msg)
    if emit_console:
        stream = sys.stderr if to_stderr else sys.stdout
        print(safe_msg, file=stream, flush=True)
    return safe_msg


class AdbRecoveryTracker:
    """
    Bounded ADB USB auto-recovery tracker:
    - Counts consecutive offline/disconnected preflight cycles.
    - After `offline_threshold` (default 3) consecutive offline probes, and rate-limited to at most
      once every `min_interval_sec` (default 300s) via monotonic clock, invokes
      `attempt_adb_usb_recovery(serial, runner_fn=runner_fn)` and returns the redacted outcome.
    """

    def __init__(
        self,
        *,
        offline_threshold: int = ADB_RECOVERY_OFFLINE_THRESHOLD,
        min_interval_sec: float = ADB_RECOVERY_MIN_INTERVAL_SEC,
        monotonic_fn: Optional[Callable[[], float]] = None,
        recovery_fn: Optional[Callable[..., dict[str, Any]]] = None,
    ) -> None:
        self.offline_threshold = max(1, int(offline_threshold))
        self.min_interval_sec = max(0.0, float(min_interval_sec))
        self._monotonic_fn = monotonic_fn or time.monotonic
        self._recovery_fn = recovery_fn or attempt_adb_usb_recovery
        self.consecutive_offline: int = 0
        self.last_recovery_monotonic: Optional[float] = None
        self.recovery_attempts: int = 0

    def record_online(self) -> None:
        self.consecutive_offline = 0

    def record_offline_and_maybe_recover(
        self,
        serial: str,
        *,
        runner_fn: Optional[RunnerFn] = None,
    ) -> Optional[dict[str, Any]]:
        self.consecutive_offline += 1
        if self.consecutive_offline < self.offline_threshold:
            return None

        now_mono = float(self._monotonic_fn())
        if (
            self.last_recovery_monotonic is not None
            and (now_mono - self.last_recovery_monotonic) < self.min_interval_sec
        ):
            retry_after = round(self.min_interval_sec - (now_mono - self.last_recovery_monotonic), 1)
            return {
                "ok": False,
                "attempted": False,
                "recovered": False,
                "rate_limited": True,
                "consecutive_offline": self.consecutive_offline,
                "retry_after_sec": retry_after,
                "serial_redacted": "[REDACTED_SERIAL]",
            }

        self.last_recovery_monotonic = now_mono
        self.recovery_attempts += 1
        raw_res = self._recovery_fn(serial, runner_fn=runner_fn)
        outcome = dict(raw_res) if isinstance(raw_res, Mapping) else {"ok": False, "recovered": False}
        outcome["attempted"] = True
        outcome["rate_limited"] = False
        outcome["consecutive_offline"] = self.consecutive_offline
        outcome["recovery_attempt_no"] = self.recovery_attempts
        if outcome.get("recovered"):
            self.consecutive_offline = 0
        return outcome


class DaemonConfigError(ValueError):
    """Raised when daemon configuration is missing or fails environment safety guards."""


class SingleInstanceLockError(RuntimeError):
    """Raised when another daemon instance already holds the OS-level serial lockfile."""


_LOCK_SERIAL_SANITIZE_RE = re.compile(r"[^A-Za-z0-9._-]+")


def _sanitize_serial_for_lockfile(adb_serial: str) -> str:
    cleaned = _LOCK_SERIAL_SANITIZE_RE.sub("_", (adb_serial or "").strip()).strip("_")
    return cleaned[:64] or "unknown"


class SingleInstanceSerialLock:
    """
    P0-13 — OS-level single-instance PID lockfile per USB ADB serial using `fcntl.flock(LOCK_EX | LOCK_NB)`.
    Prevents dual daemons from contesting the same physical handset simultaneously.
    """

    def __init__(
        self,
        state_dir: Path,
        adb_serial: str,
        *,
        device_id: str = "",
    ) -> None:
        self.state_dir = Path(state_dir)
        self.adb_serial = adb_serial
        self.device_id = device_id
        self.lock_path = self.state_dir / f"daemon_{_sanitize_serial_for_lockfile(adb_serial)}.lock"
        self._fd: Optional[int] = None

    def acquire(self) -> None:
        if self._fd is not None:
            return
        self.state_dir.mkdir(parents=True, exist_ok=True)
        fd = os.open(str(self.lock_path), os.O_CREAT | os.O_RDWR, 0o600)
        try:
            if fcntl is not None:
                try:
                    fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
                except (BlockingIOError, OSError) as exc:
                    holder_raw = ""
                    try:
                        os.lseek(fd, 0, os.SEEK_SET)
                        holder_raw = os.read(fd, 512).decode("utf-8", errors="replace").strip()
                    except OSError:
                        holder_raw = ""
                    safe_holder = redact_log_text(holder_raw, serials=[self.adb_serial])[:200]
                    detail = f" (holder: {safe_holder})" if safe_holder else ""
                    raise SingleInstanceLockError(
                        f"Another daemon instance already holds lock '{self.lock_path.name}'{detail}."
                    ) from exc

            os.ftruncate(fd, 0)
            os.lseek(fd, 0, os.SEEK_SET)
            meta = (
                json.dumps(
                    {
                        "pid": os.getpid(),
                        "device_id": self.device_id,
                        "acquired_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
                    },
                    sort_keys=True,
                )
                + "\n"
            )
            os.write(fd, meta.encode("utf-8"))
            os.fsync(fd)
            self._fd = fd
        except Exception:
            try:
                os.close(fd)
            except OSError:
                pass
            raise

    def release(self) -> None:
        fd = self._fd
        if fd is None:
            return
        self._fd = None
        try:
            if fcntl is not None:
                try:
                    fcntl.flock(fd, fcntl.LOCK_UN)
                except OSError:
                    pass
        finally:
            try:
                os.close(fd)
            except OSError:
                pass

    def __enter__(self) -> "SingleInstanceSerialLock":
        self.acquire()
        return self

    def __exit__(self, _exc_type: Any, _exc: Any, _tb: Any) -> None:
        self.release()


class DaemonHttpError(RuntimeError):
    """Raised when an HTTP request returns a non-2xx status code."""

    def __init__(self, status_code: int, body_text: str):
        super().__init__(f"HTTP {status_code}: {redact_log_text(body_text)[:200]}")
        self.status_code = status_code
        self.body_text = body_text


VALID_DEVICE_CLASSES = frozenset(
    {
        "physical_handset",
        "usb_sbc_handset",
        "cloud_android_container",
    }
)


@dataclass(frozen=True)
class DaemonConfig:
    cloud_url: str
    device_id: str
    device_secret: str
    adb_serial: str
    state_dir: Path
    authorized_packages: Optional[frozenset[str]] = None
    allow_live_env: bool = False
    device_class: str = "physical_handset"


def rfc3986_encode(value: str) -> str:
    """RFC 3986 percent-encoding matching JS `rfc3986Encode` byte-for-byte."""
    return urllib.parse.quote(str(value), safe="-_.~")


def canonicalize_query(query_string: str) -> str:
    """
    Canonicalize query string by sorting decoded (key, value) pairs by UTF-8 bytes
    and RFC 3986 percent-encoding keys and values. Matches `src/lib/hardware_queue.js`.
    """
    qs = query_string[1:] if query_string.startswith("?") else query_string
    if not qs:
        return ""
    pairs = urllib.parse.parse_qsl(qs, keep_blank_values=True)
    pairs.sort(key=lambda kv: (kv[0].encode("utf-8"), kv[1].encode("utf-8")))
    return "&".join(f"{rfc3986_encode(k)}={rfc3986_encode(v)}" for k, v in pairs)


def build_canonical_string_v2(
    *,
    device_id: str,
    timestamp_sec: int,
    nonce: str,
    method: str,
    pathname: str,
    query_string: str,
    body_sha256_hex: str,
) -> str:
    """
    Shared Protocol v2 canonical string (byte-for-byte identical to JS `buildCanonicalStringV2`):
    v2\n{device_id}\n{timestamp_sec}\n{nonce}\n{METHOD}\n{pathname}\n{canonical_query}\n{body_sha256_hex}
    """
    canonical_query = canonicalize_query(query_string)
    return "\n".join(
        [
            WORKER_PROTOCOL_VERSION,
            str(device_id),
            str(int(timestamp_sec)),
            str(nonce),
            method.upper(),
            pathname,
            canonical_query,
            body_sha256_hex.lower(),
        ]
    )


def compute_worker_v2_signature(secret: str, canonical_string: str) -> str:
    """Compute lowercase hex HMAC-SHA256 signature over UTF-8 canonical string."""
    return hmac.new(
        secret.encode("utf-8"),
        canonical_string.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def sign_worker_v2_request(
    *,
    device_id: str,
    secret: str,
    method: str,
    path_with_query: str,
    raw_body: str = "",
    timestamp_sec: Optional[int] = None,
    nonce: Optional[str] = None,
) -> dict[str, Any]:
    """Build signed Protocol v2 headers, canonical string, and UTF-8 body bytes."""
    ts = int(time.time()) if timestamp_sec is None else int(timestamp_sec)
    nc = nonce if nonce is not None else f"nc_{secrets.token_hex(12)}"
    split = urllib.parse.urlsplit(path_with_query)
    body_bytes = (raw_body or "").encode("utf-8")
    body_sha256 = hashlib.sha256(body_bytes).hexdigest()

    canonical = build_canonical_string_v2(
        device_id=device_id,
        timestamp_sec=ts,
        nonce=nc,
        method=method,
        pathname=split.path,
        query_string=split.query,
        body_sha256_hex=body_sha256,
    )
    signature = compute_worker_v2_signature(secret, canonical)

    headers = {
        "Content-Type": "application/json",
        "User-Agent": "GOOtester-Hardware-Agent/12.0",
        "X-Worker-Protocol": WORKER_PROTOCOL_VERSION,
        "X-Worker-Device-Id": device_id,
        "X-Worker-Timestamp": str(ts),
        "X-Worker-Nonce": nc,
        "X-Worker-Signature": signature,
    }
    return {
        "canonical": canonical,
        "body_sha256_hex": body_sha256,
        "signature": signature,
        "headers": headers,
        "body_bytes": body_bytes,
    }


def _is_localhost(hostname: str) -> bool:
    host = (hostname or "").lower()
    return host in ("localhost", "127.0.0.1", "::1")


def _is_live_protected_host(hostname: str) -> bool:
    host = (hostname or "").lower()
    return any(host == protected or host.endswith(f".{protected}") for protected in LIVE_PROTECTED_HOSTS)


def resolve_daemon_config(env_map: Optional[Mapping[str, str]] = None) -> DaemonConfig:
    """
    C03 — Enforce explicit configuration and refuse accidental live production targets.
    Zero defaults to production URLs, shared secrets, or hardcoded device serials.
    """
    env = env_map if env_map is not None else os.environ
    cloud_url = (env.get("GOOTESTER_CLOUD_URL") or "").strip().rstrip("/")
    device_id = (env.get("GOOTESTER_DEVICE_ID") or "").strip()
    device_secret = (env.get("GOOTESTER_DEVICE_SECRET") or "").strip()
    adb_serial = (env.get("GOOTESTER_ADB_SERIAL") or "").strip()
    allow_live = (env.get("GOOTESTER_ALLOW_LIVE_ENV") or "").strip() == "1"
    state_dir_raw = (env.get("GOOTESTER_STATE_DIR") or "").strip()
    allowlist_raw = (env.get("GOOTESTER_AUTHORIZED_PACKAGES") or "").strip()

    if not cloud_url:
        raise DaemonConfigError("GOOTESTER_CLOUD_URL is required (no implicit production default in V12).")
    parsed = urllib.parse.urlsplit(cloud_url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise DaemonConfigError("GOOTESTER_CLOUD_URL must be a valid http(s) URL.")
    if parsed.scheme != "https" and not _is_localhost(parsed.hostname):
        raise DaemonConfigError("HTTPS is required for non-localhost GOOTESTER_CLOUD_URL.")
    if _is_live_protected_host(parsed.hostname) and not allow_live:
        raise DaemonConfigError(
            f"Refusing to connect to live host '{parsed.hostname}' without explicit GOOTESTER_ALLOW_LIVE_ENV=1."
        )

    if not device_id:
        raise DaemonConfigError("GOOTESTER_DEVICE_ID is required.")
    if not device_secret or len(device_secret) < 16:
        raise DaemonConfigError(
            "GOOTESTER_DEVICE_SECRET is required (min 16 chars; shared WORKER_HMAC_SECRET is unsupported in V12)."
        )
    if not adb_serial:
        raise DaemonConfigError("GOOTESTER_ADB_SERIAL is required (no hardcoded serial default in V12).")

    state_dir = Path(state_dir_raw) if state_dir_raw else Path.home() / ".gootester_agent"
    authorized_pkgs = (
        frozenset(p.strip() for p in allowlist_raw.split(",") if p.strip()) if allowlist_raw else None
    )

    raw_device_class = (env.get("GOOTESTER_DEVICE_CLASS") or "physical_handset").strip().lower()
    device_class = raw_device_class if raw_device_class in VALID_DEVICE_CLASSES else "physical_handset"

    return DaemonConfig(
        cloud_url=cloud_url,
        device_id=device_id,
        device_secret=device_secret,
        adb_serial=adb_serial,
        state_dir=state_dir,
        authorized_packages=authorized_pkgs,
        allow_live_env=allow_live,
        device_class=device_class,
    )


def _derive_stream(secret: str, salt: bytes, length: int) -> bytes:
    out = bytearray()
    counter = 0
    while len(out) < length:
        block = hmac.new(
            secret.encode("utf-8"),
            salt + counter.to_bytes(4, "big"),
            hashlib.sha256,
        ).digest()
        out.extend(block)
        counter += 1
    return bytes(out[:length])


def _seal_token(token: str, secret: str) -> str:
    salt = secrets.token_bytes(16)
    plain = token.encode("utf-8")
    stream = _derive_stream(secret, salt, len(plain))
    cipher = bytes(a ^ b for a, b in zip(plain, stream))
    mac = hmac.new(secret.encode("utf-8"), salt + cipher, hashlib.sha256).digest()[:16]
    return base64.urlsafe_b64encode(salt + mac + cipher).decode("ascii")


def _unseal_token(sealed: str, secret: str) -> Optional[str]:
    try:
        raw = base64.urlsafe_b64decode(sealed.encode("ascii"))
        if len(raw) < 33:
            return None
        salt, mac, cipher = raw[:16], raw[16:32], raw[32:]
        expected_mac = hmac.new(secret.encode("utf-8"), salt + cipher, hashlib.sha256).digest()[:16]
        if not hmac.compare_digest(mac, expected_mac):
            return None
        stream = _derive_stream(secret, salt, len(cipher))
        plain = bytes(a ^ b for a, b in zip(cipher, stream))
        return plain.decode("utf-8")
    except Exception:
        return None


PRESERVED_INTEGRITY_HASH_KEYS = frozenset({"manifest_sha256", "sha256", "expected_sha256", "apk_sha256"})


def _redact_structure(obj: Any, *, key_name: Optional[str] = None) -> Any:
    if isinstance(obj, str):
        if key_name in PRESERVED_INTEGRITY_HASH_KEYS:
            return obj
        return redact_log_text(obj)
    if isinstance(obj, list):
        return [_redact_structure(item) for item in obj]
    if isinstance(obj, dict):
        return {
            str(k): _redact_structure(v, key_name=str(k))
            for k, v in obj.items()
            if str(k) != "lease_token"
        }
    return obj


TERMINAL_COMPLETION_HTTP_STATUSES = frozenset({400, 401, 403, 404, 409, 413, 422, 426})
PENDING_COMPLETION_MAX_RETRIES = 20
PENDING_COMPLETION_MAX_AGE_SEC = 24 * 3600


def _is_terminal_completion_rejection(status_code: Optional[int]) -> bool:
    """Return True for terminal non-429/non-408 HTTP 4xx completion rejections that must not wedge retries."""
    if status_code is None:
        return False
    return status_code in TERMINAL_COMPLETION_HTTP_STATUSES or (
        400 <= status_code < 500 and status_code not in (408, 429)
    )


class PendingCompletionStore:
    """
    H06 — Durable local pending-completion store.
    - Stores redacted completion payloads atomically on disk with sealed lease token (zero plaintext
      device secrets, lease tokens, or PII on disk).
    - Allows an interrupted daemon to retry completion idempotently without re-running the app.
    - Archives permanently rejected or expired entries to `dead_letter_completions.jsonl` (P1-2).
    """

    def __init__(self, state_dir: Path, device_secret: str):
        self.state_dir = Path(state_dir)
        self.file_path = self.state_dir / "pending_completions.json"
        self.dead_letter_path = self.state_dir / "dead_letter_completions.jsonl"
        self._secret = device_secret

    def _read_entries(self) -> list[dict[str, Any]]:
        if not self.file_path.exists():
            return []
        try:
            data = json.loads(self.file_path.read_text(encoding="utf-8"))
            if isinstance(data, list):
                return [entry for entry in data if isinstance(entry, dict)]
        except Exception:
            return []
        return []

    def _write_entries(self, entries: list[dict[str, Any]]) -> None:
        self.state_dir.mkdir(parents=True, exist_ok=True)
        tmp_path = self.state_dir / f".pending_{os.getpid()}_{secrets.token_hex(4)}.tmp"
        payload = json.dumps(entries, indent=2, sort_keys=True)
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

    def save(
        self,
        completion_payload: dict[str, Any],
        lease_token: str,
        *,
        now_sec: Optional[int] = None,
    ) -> None:
        entries = self._read_entries()
        key = (completion_payload.get("job_id"), completion_payload.get("attempt_no"))
        existing = next(
            (e for e in entries if (e.get("job_id"), e.get("attempt_no")) == key),
            None,
        )
        saved_at = int(time.time()) if now_sec is None else int(now_sec)
        first_saved_at = (
            int(existing["first_saved_at_sec"])
            if isinstance(existing, dict) and isinstance(existing.get("first_saved_at_sec"), (int, float))
            else saved_at
        )
        retry_count = (
            int(existing["retry_count"])
            if isinstance(existing, dict) and isinstance(existing.get("retry_count"), int)
            else 0
        )
        redacted_payload = _redact_structure(completion_payload)
        record = {
            "job_id": completion_payload.get("job_id"),
            "attempt_no": completion_payload.get("attempt_no"),
            "manifest_sha256": completion_payload.get("manifest_sha256"),
            "sealed_lease_token": _seal_token(lease_token, self._secret),
            "first_saved_at_sec": first_saved_at,
            "retry_count": retry_count,
            "payload": redacted_payload,
        }
        entries = [e for e in entries if (e.get("job_id"), e.get("attempt_no")) != key]
        entries.append(record)
        self._write_entries(entries)

    def load_all(self) -> list[tuple[dict[str, Any], str]]:
        out: list[tuple[dict[str, Any], str]] = []
        for rec in self.load_all_records():
            out.append((rec["payload"], rec["lease_token"]))
        return out

    def load_all_records(self) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = []
        for entry in self._read_entries():
            sealed = entry.get("sealed_lease_token")
            payload = entry.get("payload")
            if isinstance(sealed, str) and isinstance(payload, dict):
                lease_token = _unseal_token(sealed, self._secret)
                if lease_token:
                    first_saved_raw = entry.get("first_saved_at_sec")
                    out.append(
                        {
                            "job_id": str(payload.get("job_id") or entry.get("job_id") or ""),
                            "attempt_no": int(payload.get("attempt_no") or entry.get("attempt_no") or 0),
                            "payload": payload,
                            "lease_token": lease_token,
                            "first_saved_at_sec": (
                                int(first_saved_raw) if isinstance(first_saved_raw, (int, float)) else None
                            ),
                            "retry_count": int(entry.get("retry_count") or 0),
                        }
                    )
        return out

    def increment_retry(
        self,
        job_id: str,
        attempt_no: int,
        *,
        now_sec: Optional[int] = None,
    ) -> int:
        entries = self._read_entries()
        updated_retries = 1
        cur_sec = int(time.time()) if now_sec is None else int(now_sec)
        for entry in entries:
            if (entry.get("job_id"), entry.get("attempt_no")) == (job_id, attempt_no):
                updated_retries = int(entry.get("retry_count") or 0) + 1
                entry["retry_count"] = updated_retries
                if not isinstance(entry.get("first_saved_at_sec"), (int, float)):
                    entry["first_saved_at_sec"] = cur_sec
                break
        self._write_entries(entries)
        return updated_retries

    def archive_dead_letter(
        self,
        completion_payload: Mapping[str, Any],
        *,
        reason: str,
        http_status: Optional[int] = None,
        error_detail: Any = None,
        retry_count: int = 0,
        now_sec: Optional[int] = None,
    ) -> None:
        self.state_dir.mkdir(parents=True, exist_ok=True)
        archived_at = int(time.time()) if now_sec is None else int(now_sec)
        redacted_payload = _redact_structure(dict(completion_payload))
        redacted_err = _redact_structure(error_detail) if error_detail is not None else None
        record = {
            "archived_at_sec": archived_at,
            "job_id": completion_payload.get("job_id"),
            "attempt_no": completion_payload.get("attempt_no"),
            "manifest_sha256": completion_payload.get("manifest_sha256"),
            "reason": str(reason),
            "http_status": int(http_status) if http_status is not None else None,
            "retry_count": int(retry_count),
            "error_detail": redacted_err,
            "payload": redacted_payload,
        }
        line = json.dumps(record, sort_keys=True) + "\n"
        fd = os.open(str(self.dead_letter_path), os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600)
        try:
            with os.fdopen(fd, "a", encoding="utf-8") as fh:
                fh.write(line)
                fh.flush()
                os.fsync(fh.fileno())
        except Exception:
            try:
                os.close(fd)
            except OSError:
                pass
            raise

    def remove(self, job_id: str, attempt_no: int) -> None:
        entries = self._read_entries()
        filtered = [e for e in entries if (e.get("job_id"), e.get("attempt_no")) != (job_id, attempt_no)]
        self._write_entries(filtered)


def _default_http_fn(
    method: str,
    url: str,
    headers: dict[str, str],
    body_bytes: bytes,
    timeout_sec: int,
) -> tuple[int, str]:
    req = urllib.request.Request(
        url,
        data=body_bytes if method.upper() not in ("GET", "HEAD") else None,
        headers=headers,
        method=method.upper(),
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
            return int(resp.status), resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as err:
        return int(err.code), err.read().decode("utf-8", errors="replace")


def signed_worker_v2_call(
    config: DaemonConfig,
    method: str,
    path_with_query: str,
    payload: Optional[dict[str, Any]] = None,
    *,
    http_fn: Optional[HttpFn] = None,
    clock_sec_fn: Optional[Callable[[], int]] = None,
    nonce_fn: Optional[Callable[[], str]] = None,
    timeout_sec: int = 25,
) -> tuple[int, dict[str, Any]]:
    """Sign and execute a Worker Protocol v2 HTTP call."""
    raw_body = "" if method.upper() in ("GET", "HEAD") else json.dumps(payload or {}, separators=(",", ":"), sort_keys=True)
    ts_sec = clock_sec_fn() if clock_sec_fn else int(time.time())
    nc = nonce_fn() if nonce_fn else f"nc_{secrets.token_hex(12)}"

    signed = sign_worker_v2_request(
        device_id=config.device_id,
        secret=config.device_secret,
        method=method,
        path_with_query=path_with_query,
        raw_body=raw_body,
        timestamp_sec=ts_sec,
        nonce=nc,
    )
    url = config.cloud_url.rstrip("/") + path_with_query
    exec_http = http_fn or _default_http_fn
    status_code, resp_text = exec_http(method.upper(), url, signed["headers"], signed["body_bytes"], timeout_sec)

    try:
        data = json.loads(resp_text) if resp_text else {}
    except json.JSONDecodeError:
        data = {"ok": False, "raw": redact_log_text(resp_text)[:200]}
    return status_code, data


def flush_pending_completions(
    config: DaemonConfig,
    store: PendingCompletionStore,
    *,
    http_fn: Optional[HttpFn] = None,
    clock_sec_fn: Optional[Callable[[], int]] = None,
    nonce_fn: Optional[Callable[[], str]] = None,
    max_retries: int = PENDING_COMPLETION_MAX_RETRIES,
    max_age_sec: int = PENDING_COMPLETION_MAX_AGE_SEC,
) -> dict[str, Any]:
    """
    H06 / P1-2 — Replay any locally saved pending completions idempotently before polling for new jobs.
    - HTTP 2xx -> confirmed/idempotent; remove from local pending store.
    - Terminal non-429/non-408 HTTP 4xx (400/401/403/404/409/413/422/426) -> archive to
      `dead_letter_completions.jsonl` and remove so the daemon NEVER wedges permanently.
    - Retry cap (`max_retries`, default 20) & age cap (`max_age_sec`, default 24h) -> archive & remove.
    - Transient HTTP 408/429/5xx or network exception -> retain in store for retry on next cycle.
    """
    flushed = 0
    rejected = 0
    retained = 0
    dead_lettered = 0
    now_sec = int(clock_sec_fn()) if clock_sec_fn else int(time.time())

    for rec in store.load_all_records():
        payload = rec["payload"]
        lease_token = rec["lease_token"]
        job_id = str(rec["job_id"] or "")
        attempt_no = int(rec["attempt_no"] or 0)
        retry_count = int(rec.get("retry_count") or 0)
        first_saved_at = rec.get("first_saved_at_sec")

        if retry_count >= max_retries:
            store.archive_dead_letter(
                payload,
                reason="max_retries_exceeded",
                retry_count=retry_count,
                now_sec=now_sec,
            )
            store.remove(job_id, attempt_no)
            rejected += 1
            dead_lettered += 1
            continue

        if first_saved_at is not None and (now_sec - int(first_saved_at)) >= max_age_sec:
            store.archive_dead_letter(
                payload,
                reason="max_age_exceeded",
                retry_count=retry_count,
                now_sec=now_sec,
            )
            store.remove(job_id, attempt_no)
            rejected += 1
            dead_lettered += 1
            continue

        outgoing = dict(payload)
        outgoing["lease_token"] = lease_token
        try:
            status_code, resp_data = signed_worker_v2_call(
                config,
                "POST",
                "/api/worker/v2/complete",
                outgoing,
                http_fn=http_fn,
                clock_sec_fn=clock_sec_fn,
                nonce_fn=nonce_fn,
            )
            if 200 <= status_code < 300:
                store.remove(job_id, attempt_no)
                flushed += 1
            elif _is_terminal_completion_rejection(status_code):
                store.archive_dead_letter(
                    payload,
                    reason=f"terminal_http_{status_code}",
                    http_status=status_code,
                    error_detail=resp_data,
                    retry_count=retry_count + 1,
                    now_sec=now_sec,
                )
                store.remove(job_id, attempt_no)
                rejected += 1
                dead_lettered += 1
            else:
                new_retries = store.increment_retry(job_id, attempt_no, now_sec=now_sec)
                if new_retries >= max_retries:
                    store.archive_dead_letter(
                        payload,
                        reason="max_retries_exceeded",
                        http_status=status_code,
                        error_detail=resp_data,
                        retry_count=new_retries,
                        now_sec=now_sec,
                    )
                    store.remove(job_id, attempt_no)
                    rejected += 1
                    dead_lettered += 1
                else:
                    retained += 1
        except Exception as exc:
            new_retries = store.increment_retry(job_id, attempt_no, now_sec=now_sec)
            if new_retries >= max_retries:
                store.archive_dead_letter(
                    payload,
                    reason="max_retries_exceeded",
                    error_detail=redact_log_text(str(exc), serials=[config.adb_serial]),
                    retry_count=new_retries,
                    now_sec=now_sec,
                )
                store.remove(job_id, attempt_no)
                rejected += 1
                dead_lettered += 1
            else:
                retained += 1

    return {
        "flushed": flushed,
        "rejected": rejected,
        "retained": retained,
        "dead_lettered": dead_lettered,
    }


def validate_leased_job_contract(job: Any) -> tuple[bool, str]:
    if not isinstance(job, dict):
        return False, "job payload is not an object"
    required_str = ("job_id", "campaign_id", "release_id", "app_package", "lease_token", "operation_type")
    for field in required_str:
        val = job.get(field)
        if not isinstance(val, str) or not val.strip():
            return False, f"missing or invalid '{field}'"
    attempt_no = job.get("attempt_no")
    if not isinstance(attempt_no, int) or attempt_no < 1:
        return False, "invalid 'attempt_no'"
    if job["operation_type"] not in ALLOWED_OPERATION_TYPES:
        return False, f"unauthorized operation_type '{job['operation_type']}'"
    return True, "ok"


def run_single_cycle(
    config: DaemonConfig,
    *,
    runner_fn: Optional[RunnerFn] = None,
    http_fn: Optional[HttpFn] = None,
    sleep_fn: Optional[SleepFn] = None,
    clock_sec_fn: Optional[Callable[[], int]] = None,
    nonce_fn: Optional[Callable[[], str]] = None,
) -> dict[str, Any]:
    """
    Execute one V12 daemon cycle:
    1. Flush pending completions from durable local store (H06).
    2. Probe local ADB device telemetry (NO Google account email lists!).
    3. Send signed POST /api/worker/v2/heartbeat.
    4. If device is offline, stop before polling.
    5. Poll via signed POST /api/worker/v2/poll.
    6. Validate job contract, renew lease (`running`), run `run_app_qa_session`,
       persist durable pending completion, and submit signed POST /api/worker/v2/complete.
    """
    store = PendingCompletionStore(config.state_dir, config.device_secret)
    flush_summary = flush_pending_completions(
        config,
        store,
        http_fn=http_fn,
        clock_sec_fn=clock_sec_fn,
        nonce_fn=nonce_fn,
    )

    # If a pending completion could not be delivered due to transient outage, avoid claiming new work
    if flush_summary["retained"] > 0:
        return {
            "ok": False,
            "stage": "flush_pending",
            "flush": flush_summary,
            "job_executed": None,
            "pending_retry": True,
        }

    telemetry = get_device_telemetry(config.adb_serial, runner_fn=runner_fn)
    hb_payload = {
        "device_id": config.device_id,
        "model": telemetry["model"],
        "android_ver": telemetry["android_ver"],
        "capabilities": telemetry["capabilities"],
    }
    hb_status, hb_data = signed_worker_v2_call(
        config,
        "POST",
        "/api/worker/v2/heartbeat",
        hb_payload,
        http_fn=http_fn,
        clock_sec_fn=clock_sec_fn,
        nonce_fn=nonce_fn,
    )
    if hb_status >= 400:
        return {
            "ok": False,
            "stage": "heartbeat",
            "http_status": hb_status,
            "error": hb_data,
            "flush": flush_summary,
        }

    if not telemetry.get("online"):
        return {
            "ok": False,
            "stage": "device_offline",
            "adb_state": telemetry.get("adb_state"),
            "heartbeat": hb_data,
            "flush": flush_summary,
            "job_executed": None,
        }

    poll_status, poll_data = signed_worker_v2_call(
        config,
        "POST",
        "/api/worker/v2/poll",
        {"device_id": config.device_id},
        http_fn=http_fn,
        clock_sec_fn=clock_sec_fn,
        nonce_fn=nonce_fn,
    )
    if poll_status >= 400:
        return {
            "ok": False,
            "stage": "poll",
            "http_status": poll_status,
            "error": poll_data,
            "flush": flush_summary,
        }

    job = poll_data.get("job")
    if not job:
        return {
            "ok": True,
            "stage": "idle",
            "heartbeat": hb_data,
            "flush": flush_summary,
            "job_executed": None,
        }

    valid_job, contract_err = validate_leased_job_contract(job)
    if not valid_job:
        return {
            "ok": False,
            "stage": "job_contract_invalid",
            "error": contract_err,
            "flush": flush_summary,
            "job_executed": None,
        }

    job_id = job["job_id"]
    campaign_id = job["campaign_id"]
    release_id = job["release_id"]
    app_package = job["app_package"]
    attempt_no = job["attempt_no"]
    lease_token = job["lease_token"]
    operation_type = job["operation_type"]
    expected_vcode = job.get("expected_version_code")
    expected_vname = job.get("expected_version_name")

    # Renew lease and transition job to 'running'
    renew_status, renew_data = signed_worker_v2_call(
        config,
        "POST",
        "/api/worker/v2/renew",
        {
            "job_id": job_id,
            "attempt_no": attempt_no,
            "lease_token": lease_token,
            "status": "running",
            "extend_sec": 300,
        },
        http_fn=http_fn,
        clock_sec_fn=clock_sec_fn,
        nonce_fn=nonce_fn,
    )
    if renew_status >= 400:
        return {
            "ok": False,
            "stage": "renew",
            "job_id": job_id,
            "http_status": renew_status,
            "error": renew_data,
            "flush": flush_summary,
        }

    # Execute actual honest QA session
    run_res = run_app_qa_session(
        serial=config.adb_serial,
        package_name=app_package,
        expected_version_code=expected_vcode,
        expected_version_name=expected_vname,
        operation_type=operation_type,
        authorized_packages=config.authorized_packages,
        runner_fn=runner_fn,
        sleep_fn=sleep_fn,
    )

    completion_without_token = {
        "job_id": job_id,
        "device_id": config.device_id,
        "campaign_id": campaign_id,
        "release_id": release_id,
        "attempt_no": attempt_no,
        "outcome": run_res["outcome"],
        "reason_code": run_res["reason_code"],
        "error_message": run_res.get("error_message"),
        "observed_package": run_res.get("observed_package"),
        "observed_version_code": run_res.get("observed_version_code"),
        "observed_version_name": run_res.get("observed_version_name"),
        "metrics": run_res["metrics"],
        "steps": run_res["steps"],
        "manifest_sha256": run_res["manifest_sha256"],
        "started_at": run_res["started_at"],
        "completed_at": run_res["completed_at"],
    }

    now_sec = int(clock_sec_fn()) if clock_sec_fn else int(time.time())
    # H06: Persist durable redacted pending completion BEFORE attempting network submission
    store.save(completion_without_token, lease_token, now_sec=now_sec)

    outgoing = dict(completion_without_token)
    outgoing["lease_token"] = lease_token

    try:
        comp_status, comp_data = signed_worker_v2_call(
            config,
            "POST",
            "/api/worker/v2/complete",
            outgoing,
            http_fn=http_fn,
            clock_sec_fn=clock_sec_fn,
            nonce_fn=nonce_fn,
        )
    except Exception as exc:
        return {
            "ok": False,
            "stage": "complete_deferred",
            "job_id": job_id,
            "attempt_no": attempt_no,
            "outcome": run_res["outcome"],
            "manifest_sha256": run_res["manifest_sha256"],
            "pending_retry": True,
            "error": redact_log_text(str(exc)),
            "flush": flush_summary,
        }

    if 200 <= comp_status < 300:
        store.remove(job_id, attempt_no)
        return {
            "ok": True,
            "stage": "completed",
            "job_executed": job_id,
            "attempt_no": attempt_no,
            "outcome": run_res["outcome"],
            "manifest_sha256": run_res["manifest_sha256"],
            "complete": comp_data,
            "flush": flush_summary,
        }

    if _is_terminal_completion_rejection(comp_status):
        store.archive_dead_letter(
            completion_without_token,
            reason=f"terminal_http_{comp_status}",
            http_status=comp_status,
            error_detail=comp_data,
            retry_count=1,
            now_sec=now_sec,
        )
        store.remove(job_id, attempt_no)
        return {
            "ok": False,
            "stage": "complete_rejected",
            "job_executed": job_id,
            "attempt_no": attempt_no,
            "http_status": comp_status,
            "dead_lettered": True,
            "error": comp_data,
            "flush": flush_summary,
        }

    # 5xx transient server failure -> keep pending completion for next cycle
    return {
        "ok": False,
        "stage": "complete_deferred",
        "job_id": job_id,
        "attempt_no": attempt_no,
        "http_status": comp_status,
        "pending_retry": True,
        "flush": flush_summary,
    }


# ---------------------------------------------------------------------------
# V12-C Bounded Transient Retry vs Immediate Permanent Auth Halt (C-020, C-021)
# ---------------------------------------------------------------------------

TRANSIENT_HTTP_STATUSES = frozenset({408, 429, 500, 502, 503, 504})
PERMANENT_AUTH_HTTP_STATUSES = frozenset({401, 403, 426})


def signed_worker_v2_call_with_retry(
    config: DaemonConfig,
    method: str,
    path_with_query: str,
    payload: Optional[dict[str, Any]] = None,
    *,
    max_retries: int = 3,
    base_backoff_sec: float = 0.5,
    max_backoff_sec: float = 15.0,
    http_fn: Optional[HttpFn] = None,
    sleep_fn: Optional[SleepFn] = None,
    clock_sec_fn: Optional[Callable[[], int]] = None,
    nonce_fn: Optional[Callable[[], str]] = None,
    timeout_sec: int = 25,
) -> dict[str, Any]:
    """
    C-020 & C-021 — Bounded retry on transient network/HTTP errors vs immediate halt on 401/403/426.
    - Transient network exceptions (`ConnectionError`, `TimeoutError`, `URLError`, `OSError`) and
      HTTP 408/429/5xx retry up to `max_retries` times with bounded exponential backoff.
    - Permanent auth errors (HTTP 401/403/426) NEVER retry (`attempts == 1`, `permanent_auth_error=True`).
    - Non-retryable 4xx (400, 404, 409, 422) NEVER retry (`attempts == 1`).
    """
    _sleep = sleep_fn or time.sleep
    bounded_retries = max(0, min(5, int(max_retries)))
    attempts = 0
    backoff_delays: list[float] = []
    last_status: Optional[int] = None
    last_data: dict[str, Any] = {}
    last_error: Optional[str] = None

    for attempt_idx in range(bounded_retries + 1):
        attempts += 1
        try:
            status_code, data = signed_worker_v2_call(
                config,
                method,
                path_with_query,
                payload,
                http_fn=http_fn,
                clock_sec_fn=clock_sec_fn,
                nonce_fn=nonce_fn,
                timeout_sec=timeout_sec,
            )
            last_status = status_code
            last_data = data
            last_error = None
        except (ConnectionError, TimeoutError, urllib.error.URLError, OSError) as exc:
            last_status = None
            last_data = {}
            last_error = redact_log_text(str(exc), serials=[config.adb_serial])
            if attempt_idx < bounded_retries:
                delay = min(base_backoff_sec * (2 ** attempt_idx), max_backoff_sec)
                backoff_delays.append(round(delay, 3))
                _sleep(delay)
                continue
            return {
                "ok": False,
                "status_code": None,
                "data": {},
                "attempts": attempts,
                "retried": attempts > 1,
                "backoff_delays": backoff_delays,
                "permanent_auth_error": False,
                "transient_exhausted": True,
                "error": last_error,
            }

        if 200 <= status_code < 300:
            return {
                "ok": True,
                "status_code": status_code,
                "data": data,
                "attempts": attempts,
                "retried": attempts > 1,
                "backoff_delays": backoff_delays,
                "permanent_auth_error": False,
                "transient_exhausted": False,
                "error": None,
            }

        # C-021: Permanent authentication / authorization failure -> HALT IMMEDIATELY, ZERO RETRY!
        if status_code in PERMANENT_AUTH_HTTP_STATUSES:
            return {
                "ok": False,
                "status_code": status_code,
                "data": data,
                "attempts": attempts,
                "retried": False,
                "backoff_delays": backoff_delays,
                "permanent_auth_error": True,
                "transient_exhausted": False,
                "error": f"Permanent auth error HTTP {status_code}",
            }

        # C-020: Transient HTTP error -> bounded exponential retry
        if status_code in TRANSIENT_HTTP_STATUSES and attempt_idx < bounded_retries:
            delay = min(base_backoff_sec * (2 ** attempt_idx), max_backoff_sec)
            backoff_delays.append(round(delay, 3))
            _sleep(delay)
            continue

        return {
            "ok": False,
            "status_code": status_code,
            "data": data,
            "attempts": attempts,
            "retried": attempts > 1,
            "backoff_delays": backoff_delays,
            "permanent_auth_error": False,
            "transient_exhausted": status_code in TRANSIENT_HTTP_STATUSES,
            "error": f"HTTP {status_code}",
        }

    return {
        "ok": False,
        "status_code": last_status,
        "data": last_data,
        "attempts": attempts,
        "retried": attempts > 1,
        "backoff_delays": backoff_delays,
        "permanent_auth_error": False,
        "transient_exhausted": True,
        "error": last_error or f"HTTP {last_status}",
    }


def upload_redacted_artifact_v2(
    config: DaemonConfig,
    *,
    job_id: str,
    attempt_no: int,
    fencing_token: int,
    lease_token: str,
    kind: str,
    content_bytes: bytes,
    content_type: str = "application/octet-stream",
    artifact_id: Optional[str] = None,
    case_id: Optional[str] = None,
    opaque_id: Optional[str] = None,
    redacted: bool = True,
    max_retries: int = 2,
    http_fn: Optional[HttpFn] = None,
    sleep_fn: Optional[SleepFn] = None,
    clock_sec_fn: Optional[Callable[[], int]] = None,
    nonce_fn: Optional[Callable[[], str]] = None,
) -> dict[str, Any]:
    """V12-D: Signed upload of redacted evidence artifact bytes to Cloudflare R2 via `/api/worker/v2/artifacts/upload`."""
    if not redacted:
        return {"ok": False, "reason_code": "UNREDACTED_ARTIFACT_FORBIDDEN"}
    sha_hex = hashlib.sha256(content_bytes).hexdigest()
    payload: dict[str, Any] = {
        "job_id": job_id,
        "attempt_no": int(attempt_no),
        "fencing_token": int(fencing_token),
        "lease_token": lease_token,
        "kind": kind,
        "sha256": sha_hex,
        "redacted": True,
        "content_type": content_type,
        "content_base64": base64.b64encode(content_bytes).decode("ascii"),
    }
    if artifact_id:
        payload["artifact_id"] = artifact_id
    if case_id:
        payload["case_id"] = case_id
    if opaque_id:
        payload["opaque_id"] = opaque_id

    return signed_worker_v2_call_with_retry(
        config,
        "POST",
        "/api/worker/v2/artifacts/upload",
        payload,
        max_retries=max_retries,
        http_fn=http_fn,
        sleep_fn=sleep_fn,
        clock_sec_fn=clock_sec_fn,
        nonce_fn=nonce_fn,
    )


def fetch_verified_apk_v2(
    config: DaemonConfig,
    apk_cache: HostApkCache,
    *,
    package_name: str,
    job_id: Optional[str] = None,
    release_id: Optional[str] = None,
    expected_apk_sha256: Optional[str] = None,
    version_code: Optional[int] = None,
    max_bytes: Optional[int] = None,
    http_fn: Optional[HttpFn] = None,
    sleep_fn: Optional[SleepFn] = None,
    clock_sec_fn: Optional[Callable[[], int]] = None,
    nonce_fn: Optional[Callable[[], str]] = None,
) -> dict[str, Any]:
    """
    V12-D: Fetch APK metadata via signed `/api/worker/v2/apk/fetch-meta` and populate/verify
    local `HostApkCache` using signed `GET /api/worker/v2/apk/download` with 1 MiB chunked
    streaming into a `.part` file, incremental SHA-256 verification, size cap enforcement,
    atomic `os.replace`, and automatic `.part` cleanup on error or hash mismatch.
    """
    meta_payload: dict[str, Any] = {}
    if job_id:
        meta_payload["job_id"] = job_id
    if release_id:
        meta_payload["release_id"] = release_id

    meta_res = signed_worker_v2_call_with_retry(
        config,
        "POST",
        "/api/worker/v2/apk/fetch-meta",
        meta_payload,
        max_retries=2,
        http_fn=http_fn,
        sleep_fn=sleep_fn,
        clock_sec_fn=clock_sec_fn,
        nonce_fn=nonce_fn,
    )
    if not meta_res["ok"]:
        return {
            "ok": False,
            "reason_code": "APK_META_FETCH_FAILED",
            "http_status": meta_res["status_code"],
            "error": meta_res["data"] or meta_res["error"],
        }

    meta = meta_res["data"]
    sha = (expected_apk_sha256 or meta.get("apk_sha256") or "").strip().lower()
    download_path = str(meta.get("download_path") or "")
    if not sha or not download_path:
        return {"ok": False, "reason_code": "APK_META_INCOMPLETE", "meta": meta}

    def _open_download_stream() -> Any:
        ts_sec = clock_sec_fn() if clock_sec_fn else int(time.time())
        nc = nonce_fn() if nonce_fn else f"nc_{secrets.token_hex(12)}"
        signed = sign_worker_v2_request(
            device_id=config.device_id,
            secret=config.device_secret,
            method="GET",
            path_with_query=download_path,
            raw_body="",
            timestamp_sec=ts_sec,
            nonce=nc,
        )
        url = config.cloud_url.rstrip("/") + download_path
        if http_fn is not None:
            status_code, resp_text = http_fn("GET", url, signed["headers"], b"", 60)
            if status_code != 200:
                raise DaemonHttpError(status_code, resp_text)
            raw_bytes = resp_text.encode("latin1") if isinstance(resp_text, str) else bytes(resp_text)
            return io.BytesIO(raw_bytes)
        req = urllib.request.Request(url, headers=signed["headers"], method="GET")
        resp = urllib.request.urlopen(req, timeout=60)
        if int(resp.status) != 200:
            try:
                resp.close()
            except Exception:
                pass
            raise DaemonHttpError(int(resp.status), "apk download failed")
        return resp

    return apk_cache.acquire_apk_stream(
        sha,
        package_name=package_name,
        version_code=version_code or meta.get("version_code"),
        open_stream_fn=_open_download_stream,
        chunk_size=STREAM_CHUNK_BYTES,
        max_bytes=max_bytes,
    )


def build_default_v12d_controllers(
    config: DaemonConfig,
) -> tuple[P780RamGovernor, DeviceHotCacheManager, HostApkCache]:
    """Instantiate default V12-D P780 hardware controllers (RAM governor, 15-app hot cache, host APK cache)."""
    return (
        P780RamGovernor(),
        DeviceHotCacheManager(state_dir=config.state_dir),
        HostApkCache(config.state_dir / "apk_cache"),
    )


def _build_account_rotation_manager_from_job(job: Mapping[str, Any]) -> Optional[AccountRotationManager]:
    """
    Construct an in-memory `AccountRotationManager` from server-leased `leased_account_recipes`
    returned by signed `POST /api/worker/v2/poll`. Never persists plaintext credentials to disk.
    """
    raw_recipes = job.get("leased_account_recipes")
    if not raw_recipes:
        return None

    default_mode = str(job.get("login_recipe_mode") or "intent_qa_fixture")
    primary_raw: list[Mapping[str, Any]] = []
    standby_raw: list[Mapping[str, Any]] = []

    if isinstance(raw_recipes, Mapping):
        if isinstance(raw_recipes.get("primary"), list):
            primary_raw.extend(r for r in raw_recipes["primary"] if isinstance(r, Mapping))
        if isinstance(raw_recipes.get("standby"), list):
            standby_raw.extend(r for r in raw_recipes["standby"] if isinstance(r, Mapping))
    elif isinstance(raw_recipes, list):
        for entry in raw_recipes:
            if not isinstance(entry, Mapping):
                continue
            if str(entry.get("lease_role") or "primary") == "standby":
                standby_raw.append(entry)
            else:
                primary_raw.append(entry)

    def _to_cred(entry: Mapping[str, Any], role: str) -> Optional[AccountLeaseCredential]:
        oid = str(entry.get("opaque_id") or "").strip()
        if not oid:
            return None
        creds = entry.get("credentials") if isinstance(entry.get("credentials"), Mapping) else {}
        mode = str(entry.get("login_recipe_mode") or default_mode).strip() or "intent_qa_fixture"
        try:
            return AccountLeaseCredential(
                opaque_id=oid,
                login_recipe_mode=mode,
                lease_role=role,
                username=creds.get("username") if creds.get("username") is not None else entry.get("username"),
                password=creds.get("password") if creds.get("password") is not None else entry.get("password"),
                auth_token=creds.get("auth_token") if creds.get("auth_token") is not None else entry.get("auth_token"),
                deeplink_uri=(
                    creds.get("deeplink_uri")
                    or creds.get("deeplink_url")
                    or entry.get("deeplink_uri")
                    or entry.get("deeplink_url")
                ),
                username_res_id=creds.get("username_res_id") or entry.get("username_res_id"),
                password_res_id=creds.get("password_res_id") or entry.get("password_res_id"),
                submit_res_id=creds.get("submit_res_id") or entry.get("submit_res_id"),
                submit_text=creds.get("submit_text") or entry.get("submit_text"),
                guest_button_text=creds.get("guest_button_text") or entry.get("guest_button_text"),
            )
        except ValueError:
            return None

    primary_creds = [c for c in (_to_cred(r, "primary") for r in primary_raw) if c is not None]
    standby_creds = [c for c in (_to_cred(r, "standby") for r in standby_raw) if c is not None]
    if not primary_creds and not standby_creds:
        return None
    return AccountRotationManager(primary_creds, standby_creds)


class _LeaseKeepalive:
    """
    P1-6 — Lightweight background lease-keepalive thread + explicit phase-boundary renew helper.
    Keeps active job leases alive across long APK downloads, installs, and multi-artifact R2 uploads,
    and stops cleanly in a `finally` block before `/complete`.
    """

    def __init__(
        self,
        *,
        renew_fn: Callable[[int], bool],
        interval_sec: float = 60.0,
    ) -> None:
        self._renew_fn = renew_fn
        self._interval_sec = max(0.02, float(interval_sec))
        self._stop_event = threading.Event()
        self._thread: Optional[threading.Thread] = None

    def start(self) -> None:
        if self._thread is not None:
            return
        self._thread = threading.Thread(
            target=self._run_loop,
            name="gootester-lease-keepalive",
            daemon=True,
        )
        self._thread.start()

    def _run_loop(self) -> None:
        while not self._stop_event.wait(self._interval_sec):
            try:
                keep_going = self._renew_fn(300)
                if not keep_going:
                    return
            except Exception:
                # Non-fatal; retry on next interval unless stopped
                continue

    def stop(self) -> None:
        self._stop_event.set()
        thread = self._thread
        if thread is not None and thread.is_alive():
            thread.join(timeout=2.0)
        self._thread = None


def run_v12c_daemon_cycle(
    config: DaemonConfig,
    *,
    inventory: Optional[Sequence[ApprovedIdentity]] = None,
    test_cases: Optional[Sequence[TestCaseSpec]] = None,
    runner_fn: Optional[RunnerFn] = None,
    http_fn: Optional[HttpFn] = None,
    sleep_fn: Optional[SleepFn] = None,
    clock_sec_fn: Optional[Callable[[], int]] = None,
    nonce_fn: Optional[Callable[[], str]] = None,
    session_verifier_fn: Optional[SessionVerifierFn] = None,
    identity_switch_fn: Optional[Callable[[str, str, ApprovedIdentity], tuple[bool, str]]] = None,
    qa_intent_switch: bool = False,
    cancel_check_fn: Optional[Callable[[], bool]] = None,
    lease_lock: Optional[LocalDeviceLeaseLock] = None,
    max_retries: int = 3,
    extra_secrets_to_redact: Optional[Iterable[str]] = None,
    ram_governor: Optional[P780RamGovernor] = None,
    apk_lifecycle_manager: Optional[DeviceHotCacheManager] = None,
    apk_cache: Optional[HostApkCache] = None,
    account_rotation_manager: Optional[AccountRotationManager] = None,
    enable_v12d_defaults: bool = False,
    allow_app_data_isolation: Optional[bool] = None,
    allow_screenshots: Optional[bool] = None,
    capture_bytes_fn: Optional[Callable[[str], Optional[bytes]]] = None,
    use_compound_vitals: bool = True,
    lease_keepalive_interval_sec: float = 60.0,
    adb_recovery_tracker: Optional[AdbRecoveryTracker] = None,
) -> dict[str, Any]:
    """
    Execute one V12-C hardware daemon cycle aligned with `/api/worker/v2/*`:
    - Flushes durable pending completions first.
    - Runs hardware preflight (`collect_device_preflight`) and reports `health` in `/api/worker/v2/heartbeat`.
    - Halts immediately without retry loops on HTTP 401/403/426 (`C-021`).
    - Retries transient HTTP/network failures with bounded backoff (`C-020`).
    - Handles `v12c_engine_disabled` cleanly from `/api/worker/v2/poll` (`C-030`).
    - Propagates `fencing_token` across `/renew`, `/checkpoint`, and `/complete`, persisting local
      durable per-identity checkpoints (`IdentityCheckpointStore`, `C-019`) so interrupted runs resume
      only uncompleted identities without duplicating completed work.
    """
    if enable_v12d_defaults:
        default_ram, default_hot_cache, default_apk_cache = build_default_v12d_controllers(config)
        if ram_governor is None:
            ram_governor = default_ram
        if apk_lifecycle_manager is None:
            apk_lifecycle_manager = default_hot_cache
        if apk_cache is None:
            apk_cache = default_apk_cache

    pending_store = PendingCompletionStore(config.state_dir, config.device_secret)
    ckpt_store = IdentityCheckpointStore(config.state_dir)

    flush_summary = flush_pending_completions(
        config,
        pending_store,
        http_fn=http_fn,
        clock_sec_fn=clock_sec_fn,
        nonce_fn=nonce_fn,
    )
    if flush_summary["retained"] > 0:
        return {
            "ok": False,
            "stage": "flush_pending",
            "flush": flush_summary,
            "job_executed": None,
            "pending_retry": True,
        }

    preflight = collect_device_preflight(config.adb_serial, runner_fn=runner_fn)
    adb_recovery_res: Optional[dict[str, Any]] = None
    if adb_recovery_tracker is not None:
        if preflight["ready"]:
            adb_recovery_tracker.record_online()
        elif preflight["connection_state"] in ("offline", "disconnected"):
            adb_recovery_res = adb_recovery_tracker.record_offline_and_maybe_recover(
                config.adb_serial,
                runner_fn=runner_fn,
            )
            if adb_recovery_res is not None and adb_recovery_res.get("attempted"):
                _daemon_log(
                    "warning",
                    f"[agent-v12c] ADB USB recovery attempted consecutive_offline={adb_recovery_res.get('consecutive_offline')} "
                    f"recovered={adb_recovery_res.get('recovered')} method={adb_recovery_res.get('method')} "
                    f"adb_state={adb_recovery_res.get('adb_state')}",
                    serials=[config.adb_serial],
                    extra_secrets=extra_secrets_to_redact,
                    emit_console=True,
                    to_stderr=True,
                )
    keyguard_locked: Optional[bool] = None
    if preflight["ready"] and config.device_class != "cloud_android_container":
        keyguard_locked = is_keyguard_locked(config.adb_serial, runner_fn=runner_fn)
    effective_adb_state = (
        "ready_locked"
        if (preflight["ready"] and keyguard_locked is True)
        else preflight["connection_state"]
    )
    hb_payload: dict[str, Any] = {
        "device_id": config.device_id,
        "model": preflight["model"],
        "android_ver": preflight["os_version"],
        "capabilities": {
            "adb_state": effective_adb_state,
            "device_class": config.device_class,
            "keyguard_locked": keyguard_locked,
            "sdk_int": preflight["sdk_int"],
            "battery_pct": preflight["battery_pct"],
            "thermal_c": preflight["thermal_c"],
            "free_storage_mb": preflight["free_storage_mb"],
            "connectivity": preflight["connectivity"],
            "doze_disabled": preflight.get("doze_disabled"),
            "v12c_capable": True,
        },
        "health": preflight["health"],
    }
    if apk_lifecycle_manager is not None:
        hc_summary = apk_lifecycle_manager.get_hot_cache_summary()
        hb_payload["capabilities"]["hot_cache_active_count"] = hc_summary["active_count"]
        hb_payload["capabilities"]["hot_cache_max_apps"] = hc_summary["max_hot_cache_apps"]
        hb_payload["hot_cache_packages"] = hc_summary["entries"]
    hb_res = signed_worker_v2_call_with_retry(
        config,
        "POST",
        "/api/worker/v2/heartbeat",
        hb_payload,
        max_retries=max_retries,
        http_fn=http_fn,
        sleep_fn=sleep_fn,
        clock_sec_fn=clock_sec_fn,
        nonce_fn=nonce_fn,
    )
    if not hb_res["ok"]:
        hb_err_out: dict[str, Any] = {
            "ok": False,
            "stage": "heartbeat",
            "http_status": hb_res["status_code"],
            "attempts": hb_res["attempts"],
            "permanent_auth_error": hb_res["permanent_auth_error"],
            "transient_exhausted": hb_res["transient_exhausted"],
            "error": hb_res["data"] or hb_res["error"],
            "flush": flush_summary,
        }
        if adb_recovery_res is not None:
            hb_err_out["adb_recovery"] = adb_recovery_res
        return hb_err_out

    if not preflight["ready"] or not preflight["safe_to_run"]:
        offline_out: dict[str, Any] = {
            "ok": False,
            "stage": "device_not_safe_or_offline",
            "connection_state": preflight["connection_state"],
            "unsafe_halt_reason": preflight["unsafe_halt_reason"],
            "heartbeat": hb_res["data"],
            "flush": flush_summary,
            "job_executed": None,
        }
        if adb_recovery_res is not None:
            offline_out["adb_recovery"] = adb_recovery_res
        return offline_out

    # V18.2 Smart Pre-Poll Keyguard Gate: when a physical device has its secure lockscreen engaged
    # (`keyguard_locked is True`), report `adb_state='ready_locked'` in heartbeat and skip `/poll`
    # cleanly so parallel 24/7 Cloud Android workers claim queued jobs without lockscreen failures.
    if preflight["ready"] and keyguard_locked is True:
        return {
            "ok": True,
            "stage": "idle_keyguard_locked",
            "keyguard_locked": True,
            "connection_state": "ready_locked",
            "device_class": config.device_class,
            "heartbeat": hb_res["data"],
            "flush": flush_summary,
            "job_executed": None,
        }

    poll_payload: dict[str, Any] = {
        "device_id": config.device_id,
        "device_class": config.device_class,
        "supported_operations": sorted(ALLOWED_OPERATION_TYPES),
    }
    duty_cycle = classify_thermal_battery_duty_cycle(
        preflight.get("thermal_c"),
        preflight.get("battery_pct"),
    )
    if duty_cycle.throttle_l2 and duty_cycle.safe_to_run:
        poll_payload["allowed_lanes"] = list(duty_cycle.allowed_lanes)

    poll_res = signed_worker_v2_call_with_retry(
        config,
        "POST",
        "/api/worker/v2/poll",
        poll_payload,
        max_retries=max_retries,
        http_fn=http_fn,
        sleep_fn=sleep_fn,
        clock_sec_fn=clock_sec_fn,
        nonce_fn=nonce_fn,
    )
    if not poll_res["ok"]:
        return {
            "ok": False,
            "stage": "poll",
            "http_status": poll_res["status_code"],
            "attempts": poll_res["attempts"],
            "permanent_auth_error": poll_res["permanent_auth_error"],
            "transient_exhausted": poll_res["transient_exhausted"],
            "error": poll_res["data"] or poll_res["error"],
            "flush": flush_summary,
        }

    poll_data = poll_res["data"]
    job = poll_data.get("job")
    if not job:
        return {
            "ok": True,
            "stage": "idle",
            "reason": poll_data.get("reason"),
            "heartbeat": hb_res["data"],
            "flush": flush_summary,
            "job_executed": None,
        }

    valid_job, contract_err = validate_leased_job_contract(job)
    if not valid_job:
        return {
            "ok": False,
            "stage": "job_contract_invalid",
            "error": contract_err,
            "flush": flush_summary,
            "job_executed": None,
        }

    job_id = job["job_id"]
    campaign_id = job["campaign_id"]
    release_id = job["release_id"]
    app_package = job["app_package"]
    attempt_no = job["attempt_no"]
    lease_token = job["lease_token"]
    fencing_token = int(job.get("fencing_token") or 1)

    renew_res = signed_worker_v2_call_with_retry(
        config,
        "POST",
        "/api/worker/v2/renew",
        {
            "job_id": job_id,
            "attempt_no": attempt_no,
            "lease_token": lease_token,
            "fencing_token": fencing_token,
            "status": "running",
            "extend_sec": 300,
        },
        max_retries=max_retries,
        http_fn=http_fn,
        sleep_fn=sleep_fn,
        clock_sec_fn=clock_sec_fn,
        nonce_fn=nonce_fn,
    )
    if not renew_res["ok"]:
        return {
            "ok": False,
            "stage": "renew",
            "job_id": job_id,
            "http_status": renew_res["status_code"],
            "permanent_auth_error": renew_res["permanent_auth_error"],
            "error": renew_res["data"] or renew_res["error"],
            "flush": flush_summary,
        }

    yield_requested: list[bool] = [bool((renew_res.get("data") or {}).get("yield_for_express"))]
    if yield_requested[0]:
        # P1-10: Yield immediately before APK download or test execution if express preemption is already requested!
        yield_res = signed_worker_v2_call_with_retry(
            config,
            "POST",
            "/api/worker/v2/yield",
            {
                "job_id": job_id,
                "attempt_no": attempt_no,
                "fencing_token": fencing_token,
                "lease_token": lease_token,
                "reason": "yield_for_express",
            },
            max_retries=max_retries,
            http_fn=http_fn,
            sleep_fn=sleep_fn,
            clock_sec_fn=clock_sec_fn,
            nonce_fn=nonce_fn,
        )
        ckpt_store.clear_attempt(job_id, attempt_no)
        return {
            "ok": bool(yield_res["ok"]),
            "stage": "yielded_for_express",
            "yield_for_express": True,
            "yielded_before_execution": True,
            "job_executed": job_id,
            "attempt_no": attempt_no,
            "fencing_token": fencing_token,
            "counts": build_default_counts(),
            "yield": yield_res["data"],
            "flush": flush_summary,
        }

    effective_rotation_mgr = account_rotation_manager or _build_account_rotation_manager_from_job(job)
    effective_extra_secrets: list[str] = list(extra_secrets_to_redact or [])
    if effective_rotation_mgr is not None:
        for sec in effective_rotation_mgr.all_secrets_to_redact():
            if sec not in effective_extra_secrets:
                effective_extra_secrets.append(sec)

    # Build effective identity inventory from caller inventory, leased recipes, or job requested_identities
    req_identities = job.get("requested_identities")
    if inventory is not None:
        effective_inventory = list(inventory)
    elif isinstance(req_identities, list) and len(req_identities) > 0:
        effective_inventory = [ApprovedIdentity(id=str(oid), enabled=True) for oid in req_identities]
    elif effective_rotation_mgr is not None and effective_rotation_mgr.primary_order:
        effective_inventory = [ApprovedIdentity(id=str(oid), enabled=True) for oid in effective_rotation_mgr.primary_order]
    else:
        effective_inventory = []

    if effective_rotation_mgr is not None:
        existing_ids = {i.id for i in effective_inventory}
        for oid in effective_rotation_mgr.primary_order:
            if oid not in existing_ids:
                effective_inventory.append(ApprovedIdentity(id=oid, enabled=True))
                existing_ids.add(oid)

    selection_mode = str(job.get("selection_mode") or ("explicit_list" if isinstance(req_identities, list) and len(req_identities) > 0 else "all_approved"))
    max_limit = int(job.get("max_identities_limit") or DEFAULT_MAX_IDENTITIES)
    already_done = job.get("already_completed_identities") or []
    allow_anon = bool(job.get("allow_anonymous_smoke", False))

    synthesized_anonymous_smoke = False
    if allow_anon and not effective_inventory:
        effective_inventory = [ApprovedIdentity(id="qa_smoke_01", enabled=True)]
        synthesized_anonymous_smoke = True
        if selection_mode in ("explicit_list", "single_identity"):
            selection_mode = "all_approved"

    # Merge server-signed `job["app_package"]` into effective authorized_packages so newly uploaded
    # customer packages are permitted while PROTECTED_RESIDENT_PACKAGES remains strictly inviolable
    # against destructive pm clear / uninstall inside adb_core, ram_governor, apk_lifecycle, account_rotation.
    if config.authorized_packages is not None:
        merged_auth = set(config.authorized_packages)
        if is_valid_android_package(app_package):
            merged_auth.add(app_package)
        effective_authorized_packages: Optional[frozenset[str]] = frozenset(merged_auth)
    elif is_valid_android_package(app_package):
        effective_authorized_packages = frozenset({app_package})
    else:
        effective_authorized_packages = None

    effective_data_isolation = (
        bool(allow_app_data_isolation)
        if allow_app_data_isolation is not None
        else bool(effective_rotation_mgr is not None and not is_protected_resident_package(app_package))
    )
    effective_allow_screenshots = (
        bool(allow_screenshots)
        if allow_screenshots is not None
        else (job.get("allow_screenshots") is not False)
    )

    checkpoint_halted_status: list[int] = []
    now_sec_fn = clock_sec_fn or (lambda: int(time.time()))
    last_renew_sec = [int(now_sec_fn())]
    renew_lock = threading.Lock()

    def _renew_lease(extend_sec: int, *, force: bool = False) -> bool:
        with renew_lock:
            cur_sec = int(now_sec_fn())
            if not force and (cur_sec - last_renew_sec[0]) < 60:
                return True
            keepalive_res = signed_worker_v2_call_with_retry(
                config,
                "POST",
                "/api/worker/v2/renew",
                {
                    "job_id": job_id,
                    "attempt_no": attempt_no,
                    "lease_token": lease_token,
                    "fencing_token": fencing_token,
                    "status": "running",
                    "extend_sec": int(extend_sec),
                },
                max_retries=max_retries,
                http_fn=http_fn,
                sleep_fn=sleep_fn,
                clock_sec_fn=clock_sec_fn,
                nonce_fn=nonce_fn,
            )
            if keepalive_res["ok"]:
                last_renew_sec[0] = cur_sec
                if bool((keepalive_res.get("data") or {}).get("yield_for_express")):
                    yield_requested[0] = True
                    return False
                return True
            if keepalive_res["status_code"] in (401, 403, 409, 426):
                checkpoint_halted_status.append(int(keepalive_res["status_code"]))
                return False
            return True

    def _send_remote_checkpoint(ckpt_payload: dict[str, Any]) -> bool:
        outgoing_ckpt = dict(ckpt_payload)
        outgoing_ckpt["lease_token"] = lease_token
        res = signed_worker_v2_call_with_retry(
            config,
            "POST",
            "/api/worker/v2/checkpoint",
            outgoing_ckpt,
            max_retries=max_retries,
            http_fn=http_fn,
            sleep_fn=sleep_fn,
            clock_sec_fn=clock_sec_fn,
            nonce_fn=nonce_fn,
        )
        if not res["ok"]:
            if res["status_code"] in (401, 403, 409, 426):
                checkpoint_halted_status.append(int(res["status_code"]))
                return False
            return True

        # Plan account quota hard stop: halt identity switches immediately once server confirms quota reached.
        if bool((res.get("data") or {}).get("stop_quota_reached")):
            _daemon_log(
                "info",
                f"[agent-v12c] Plan account quota reached on server; stopping rotation cleanly job={job_id} attempt={attempt_no}",
                serials=(config.adb_serial,),
                extra_secrets=effective_extra_secrets,
            )
            return False

        # V12-D Express Preemption Yield: if an L0_express job is waiting while running L2_deep,
        # stop cleanly after this identity checkpoint and yield the lease without penalty!
        if bool((res.get("data") or {}).get("yield_for_express")):
            yield_requested[0] = True
            return False

        # Keep long multi-identity leases alive well before the 180s lease TTL expires.
        return _renew_lease(180, force=False)

    effective_identity_switch_fn = identity_switch_fn
    if (
        effective_identity_switch_fn is None
        and not synthesized_anonymous_smoke
        and (
            qa_intent_switch
            or str(job.get("login_recipe_mode") or "").strip() == "intent_qa_fixture"
        )
    ):
        effective_identity_switch_fn = default_qa_intent_identity_switcher

    keepalive = _LeaseKeepalive(
        renew_fn=lambda ext: _renew_lease(ext, force=True),
        interval_sec=lease_keepalive_interval_sec,
    )
    keepalive.start()
    try:
        # V12-D verified APK acquisition into HostApkCache when apk_r2_key is provided (P1-9 fail-closed!)
        resolved_apk_path: Optional[Path] = None
        run_res: Optional[dict[str, Any]] = None
        if job.get("apk_r2_key"):
            if apk_cache is None:
                apk_fail_reason = "APK_FETCH_FAILED"
                apk_fail_error = "Job specifies apk_r2_key but HostApkCache is unavailable; aborting to avoid testing stale APK."
                now_dt_fn = lambda: datetime.fromtimestamp(int(now_sec_fn()), tz=timezone.utc)
                run_res = _build_early_terminal_result(
                    job_id=job_id,
                    attempt_no=attempt_no,
                    fencing_token=fencing_token,
                    package_name=app_package,
                    aggregate_outcome="failed",
                    reason_code=apk_fail_reason,
                    error_message=apk_fail_error,
                    counts=build_default_counts(),
                    started_dt=now_dt_fn(),
                    now_fn=now_dt_fn,
                    serial=config.adb_serial,
                    extra_secrets=effective_extra_secrets,
                )
            else:
                apk_acq = fetch_verified_apk_v2(
                    config,
                    apk_cache,
                    package_name=app_package,
                    job_id=job_id,
                    release_id=release_id,
                    expected_apk_sha256=job.get("apk_sha256"),
                    version_code=job.get("expected_version_code"),
                    http_fn=http_fn,
                    sleep_fn=sleep_fn,
                    clock_sec_fn=clock_sec_fn,
                    nonce_fn=nonce_fn,
                )
                _renew_lease(300, force=False)
                if apk_acq.get("ok") and apk_acq.get("apk_path"):
                    resolved_apk_path = Path(apk_acq["apk_path"])
                else:
                    raw_reason = apk_acq.get("reason_code")
                    raw_err = apk_acq.get("error")
                    if isinstance(raw_reason, str) and raw_reason.strip():
                        apk_fail_reason = raw_reason.strip()
                    elif isinstance(raw_err, str) and raw_err.strip():
                        apk_fail_reason = raw_err.strip()
                    else:
                        apk_fail_reason = "APK_FETCH_FAILED"
                    err_msg_raw = (
                        apk_acq.get("error_message")
                        or (
                            raw_err
                            if isinstance(raw_err, str)
                            else (json.dumps(raw_err, sort_keys=True) if raw_err else None)
                        )
                        or f"Verified APK fetch failed ({apk_fail_reason}); aborting to avoid testing stale APK."
                    )
                    now_dt_fn = lambda: datetime.fromtimestamp(int(now_sec_fn()), tz=timezone.utc)
                    run_res = _build_early_terminal_result(
                        job_id=job_id,
                        attempt_no=attempt_no,
                        fencing_token=fencing_token,
                        package_name=app_package,
                        aggregate_outcome="failed",
                        reason_code=apk_fail_reason,
                        error_message=str(err_msg_raw),
                        counts=build_default_counts(),
                        started_dt=now_dt_fn(),
                        now_fn=now_dt_fn,
                        serial=config.adb_serial,
                        extra_secrets=effective_extra_secrets,
                    )

        if run_res is None:
            qa_cfg = job.get("qa_config") if isinstance(job.get("qa_config"), Mapping) else {}
            raw_android_uid = qa_cfg.get("android_user_id")
            parsed_android_uid = int(raw_android_uid) if isinstance(raw_android_uid, int) and raw_android_uid >= 0 else None
            allow_protected_clear = bool(qa_cfg.get("allow_session_clear")) and parsed_android_uid is not None and parsed_android_uid > 0
            run_res = run_v12c_qa_job(
                job_id=job_id,
                serial=config.adb_serial,
                package_name=app_package,
                inventory=effective_inventory,
                selection_mode=selection_mode,
                requested_ids=req_identities if selection_mode in ("explicit_list", "single_identity", "legacy_compat") else None,
                allow_legacy_all_8_adapter=(selection_mode == "legacy_compat"),
                max_identities=min(max_limit, 8) if selection_mode == "legacy_compat" else max_limit,
                attempt_no=attempt_no,
                fencing_token=fencing_token,
                expected_version_code=job.get("expected_version_code"),
                expected_version_name=job.get("expected_version_name"),
                authorized_packages=effective_authorized_packages,
                test_cases=test_cases,
                allow_anonymous_smoke=allow_anon,
                allow_app_data_isolation=effective_data_isolation,
                allow_screenshots=effective_allow_screenshots,
                runner_fn=runner_fn,
                sleep_fn=sleep_fn,
                session_verifier_fn=session_verifier_fn,
                identity_switch_fn=effective_identity_switch_fn,
                cancel_check_fn=cancel_check_fn,
                checkpoint_store=ckpt_store,
                already_completed_identities=already_done,
                on_checkpoint_fn=_send_remote_checkpoint,
                lease_lock=lease_lock,
                capture_bytes_fn=capture_bytes_fn,
                extra_secrets_to_redact=effective_extra_secrets,
                ram_governor=ram_governor,
                use_compound_vitals=use_compound_vitals,
                apk_lifecycle_manager=apk_lifecycle_manager,
                apk_path=resolved_apk_path,
                expected_apk_sha256=job.get("apk_sha256"),
                lifecycle_policy=str(job.get("lifecycle_policy") or "patrol_hot_cache"),
                account_rotation_manager=effective_rotation_mgr,
                android_user_id=parsed_android_uid,
                allow_protected_session_clear=allow_protected_clear,
            )

        # V12-D Express Preemption Yield: cleanly yield incomplete L2_deep back to queue so next poll serves L0_express!
        # P1-10: NEVER discard a completely finished run (`aggregate_outcome == "complete"`).
        if yield_requested[0] and run_res.get("aggregate_outcome") != "complete":
            yield_res = signed_worker_v2_call_with_retry(
                config,
                "POST",
                "/api/worker/v2/yield",
                {
                    "job_id": job_id,
                    "attempt_no": attempt_no,
                    "fencing_token": fencing_token,
                    "lease_token": lease_token,
                    "reason": "yield_for_express",
                },
                max_retries=max_retries,
                http_fn=http_fn,
                sleep_fn=sleep_fn,
                clock_sec_fn=clock_sec_fn,
                nonce_fn=nonce_fn,
            )
            ckpt_store.clear_attempt(job_id, attempt_no)
            return {
                "ok": bool(yield_res["ok"]),
                "stage": "yielded_for_express",
                "yield_for_express": True,
                "job_executed": job_id,
                "attempt_no": attempt_no,
                "fencing_token": fencing_token,
                "counts": run_res["counts"],
                "yield": yield_res["data"],
                "flush": flush_summary,
            }

        # Derive top-level honest V12-A metrics & steps summary for `evaluateRunEvidence` compatibility
        first_vitals = None
        flat_steps: list[dict[str, Any]] = []
        for ir in run_res.get("identity_results") or []:
            for cr in ir.get("case_results") or []:
                if first_vitals is None and isinstance(cr.get("metrics"), dict):
                    first_vitals = cr["metrics"]
                flat_steps.append(
                    {
                        "case_id": f"{ir.get('opaque_id')}:{cr.get('case_id')}",
                        "action": "v12c_case",
                        "expected": cr.get("expected_summary") or "",
                        "actual": cr.get("actual_summary") or cr.get("outcome") or "",
                        "passed": cr.get("outcome") == "passed",
                    }
                )
            if not (ir.get("case_results") or []):
                flat_steps.append(
                    {
                        "case_id": f"{ir.get('opaque_id')}:identity_lifecycle",
                        "action": "verify_identity_session",
                        "expected": "verified_and_completed",
                        "actual": f"{ir.get('lifecycle_state')}:{ir.get('reason_code') or 'none'}",
                        "passed": ir.get("lifecycle_state") == "completed" and bool(ir.get("session_verified")),
                    }
                )

        summary_metrics = first_vitals or {
            "ram_pss_mb": None,
            "ram_status": "not_measured",
            "jank_pct": None,
            "jank_status": "not_measured",
            "crash_count": None,
            "crash_status": "not_measured",
            "anr_count": None,
            "anr_status": "not_measured",
        }

        # V12-F (F-01): Auto-upload captured PNG screenshots (and redacted logcat text) to R2 BEFORE saving
        # pending_store or calling /complete; always strip raw `png_bytes` / `content_text` from JSON payload!
        sanitized_artifacts: list[dict[str, Any]] = []
        uploaded_r2_artifacts: list[str] = []
        for raw_art in run_res.get("artifacts") or []:
            if not isinstance(raw_art, Mapping):
                continue
            clean_art = dict(raw_art)
            raw_png = clean_art.pop("png_bytes", None)
            raw_text = clean_art.pop("content_text", None)

            upload_bytes: Optional[bytes] = None
            upload_ct = str(clean_art.get("content_type") or "application/octet-stream")
            if isinstance(raw_png, (bytes, bytearray)) and len(raw_png) > 0:
                upload_bytes = bytes(raw_png)
                upload_ct = str(clean_art.get("content_type") or "image/png")
            elif (
                isinstance(raw_text, str)
                and len(raw_text) > 0
                and clean_art.get("kind") in ("scoped_logcat", "manifest")
                and clean_art.get("redacted") is True
                and not clean_art.get("r2_object_key")
            ):
                upload_bytes = raw_text.encode("utf-8")
                upload_ct = (
                    "application/json; charset=utf-8"
                    if clean_art.get("kind") == "manifest"
                    else "text/plain; charset=utf-8"
                )

            if upload_bytes is not None and clean_art.get("status") == "present":
                _renew_lease(300, force=False)
                up_res = upload_redacted_artifact_v2(
                    config,
                    job_id=job_id,
                    attempt_no=attempt_no,
                    fencing_token=fencing_token,
                    lease_token=lease_token,
                    kind=str(clean_art.get("kind") or "screenshot"),
                    content_bytes=upload_bytes,
                    content_type=upload_ct,
                    artifact_id=str(clean_art.get("artifact_id") or "") or None,
                    case_id=str(clean_art.get("case_id") or "") or None,
                    opaque_id=str(clean_art.get("opaque_id") or "") or None,
                    redacted=True,
                    max_retries=1,
                    http_fn=http_fn,
                    sleep_fn=sleep_fn,
                    clock_sec_fn=clock_sec_fn,
                    nonce_fn=nonce_fn,
                )
                if up_res.get("ok") and isinstance(up_res.get("data"), Mapping):
                    up_data = up_res["data"]
                    if up_data.get("r2_object_key"):
                        clean_art["r2_object_key"] = up_data["r2_object_key"]
                    if up_data.get("storage_ref"):
                        clean_art["storage_ref"] = up_data["storage_ref"]
                    clean_art["storage_backend"] = "r2_object"
                    clean_art["content_type"] = up_data.get("content_type") or upload_ct
                    if up_data.get("artifact_id"):
                        clean_art["artifact_id"] = up_data["artifact_id"]
                    uploaded_r2_artifacts.append(str(clean_art.get("artifact_id") or ""))
                else:
                    # P0-1: Explicitly log R2 upload failures & record `upload_error` on artifact metadata
                    up_status = up_res.get("status_code")
                    up_err_raw = up_res.get("data") or up_res.get("error") or up_res.get("reason_code") or "upload_failed"
                    up_err_str = (
                        json.dumps(up_err_raw, sort_keys=True)
                        if isinstance(up_err_raw, Mapping)
                        else str(up_err_raw)
                    )
                    safe_up_err = redact_log_text(
                        up_err_str,
                        extra_secrets=effective_extra_secrets,
                        serials=[config.adb_serial],
                    )[:240]
                    clean_art["upload_error"] = {
                        "http_status": up_status,
                        "error": safe_up_err,
                    }
                    _daemon_log(
                        "error",
                        f"[agent-v12c] R2 artifact upload failed job={job_id} attempt={attempt_no} "
                        f"artifact_id={clean_art.get('artifact_id')} kind={clean_art.get('kind')} "
                        f"http_status={up_status} error={safe_up_err}",
                        serials=[config.adb_serial],
                        extra_secrets=effective_extra_secrets,
                        emit_console=True,
                        to_stderr=True,
                    )
            sanitized_artifacts.append(clean_art)
    finally:
        keepalive.stop()

    is_anonymous_smoke_run = bool(
        synthesized_anonymous_smoke
        or (
            int((run_res.get("counts") or {}).get("anonymous_smoke_count") or 0) > 0
            and int((run_res.get("counts") or {}).get("completed_count") or 0) == 0
        )
    )
    completion_without_token = {
        "job_id": job_id,
        "device_id": config.device_id,
        "campaign_id": campaign_id,
        "release_id": release_id,
        "attempt_no": attempt_no,
        "fencing_token": fencing_token,
        "outcome": run_res["outcome"],
        "aggregate_outcome": run_res["aggregate_outcome"],
        "reason_code": run_res["reason_code"],
        "error_message": run_res.get("error_message"),
        "observed_package": run_res.get("observed_package"),
        "observed_version_code": run_res.get("observed_version_code"),
        "observed_version_name": run_res.get("observed_version_name"),
        "metrics": summary_metrics,
        "steps": flat_steps,
        "counts": run_res["counts"],
        "identity_results": run_res["identity_results"],
        "artifacts": sanitized_artifacts,
        "device_health": (run_res.get("device_preflight") or {}).get("health"),
        "updates_human_tester_count": False,
        "anonymous_smoke": is_anonymous_smoke_run,
        "manifest_sha256": run_res["manifest_sha256"],
        "started_at": run_res["started_at"],
        "completed_at": run_res["completed_at"],
    }
    if apk_lifecycle_manager is not None:
        completion_without_token["hot_cache_packages"] = apk_lifecycle_manager.get_hot_cache_summary()["entries"]
    if effective_rotation_mgr is not None:
        completion_without_token["account_rotation_summary"] = effective_rotation_mgr.to_public_summary()

    pending_store.save(completion_without_token, lease_token, now_sec=int(now_sec_fn()))
    outgoing_complete = dict(completion_without_token)
    outgoing_complete["lease_token"] = lease_token

    comp_res = signed_worker_v2_call_with_retry(
        config,
        "POST",
        "/api/worker/v2/complete",
        outgoing_complete,
        max_retries=max_retries,
        http_fn=http_fn,
        sleep_fn=sleep_fn,
        clock_sec_fn=clock_sec_fn,
        nonce_fn=nonce_fn,
    )

    if comp_res["ok"]:
        pending_store.remove(job_id, attempt_no)
        ckpt_store.clear_attempt(job_id, attempt_no)
        return {
            "ok": True,
            "stage": "completed",
            "job_executed": job_id,
            "attempt_no": attempt_no,
            "fencing_token": fencing_token,
            "aggregate_outcome": run_res["aggregate_outcome"],
            "outcome": run_res["outcome"],
            "reason_code": run_res["reason_code"],
            "updates_human_tester_count": False,
            "anonymous_smoke": is_anonymous_smoke_run,
            "counts": run_res["counts"],
            "manifest_sha256": run_res["manifest_sha256"],
            "complete": comp_res["data"],
            "flush": flush_summary,
        }

    if comp_res["permanent_auth_error"] or _is_terminal_completion_rejection(comp_res["status_code"]):
        pending_store.archive_dead_letter(
            completion_without_token,
            reason=f"terminal_http_{comp_res['status_code']}",
            http_status=comp_res["status_code"],
            error_detail=comp_res["data"] or comp_res["error"],
            retry_count=int(comp_res.get("attempts") or 1),
            now_sec=int(now_sec_fn()),
        )
        pending_store.remove(job_id, attempt_no)
        return {
            "ok": False,
            "stage": "complete_rejected",
            "job_executed": job_id,
            "attempt_no": attempt_no,
            "http_status": comp_res["status_code"],
            "permanent_auth_error": comp_res["permanent_auth_error"],
            "dead_lettered": True,
            "checkpoint_halted_status": checkpoint_halted_status or None,
            "error": comp_res["data"] or comp_res["error"],
            "flush": flush_summary,
        }

    return {
        "ok": False,
        "stage": "complete_deferred",
        "job_id": job_id,
        "attempt_no": attempt_no,
        "http_status": comp_res["status_code"],
        "transient_exhausted": comp_res["transient_exhausted"],
        "pending_retry": True,
        "flush": flush_summary,
    }


def _startup_reconcile_hot_cache(
    config: DaemonConfig,
    apk_lifecycle_manager: DeviceHotCacheManager,
    *,
    runner_fn: Optional[RunnerFn] = None,
    emit_console: bool = False,
) -> Optional[dict[str, Any]]:
    """Best-effort startup reconciliation of third-party on-device packages into hot-cache index."""
    try:
        res = apk_lifecycle_manager.reconcile_on_device_packages(
            config.adb_serial,
            runner_fn=runner_fn,
        )
        if res.get("ok"):
            _daemon_log(
                "info",
                f"[agent-v12c] Startup hot-cache reconciliation added={len(res.get('added_packages') or [])} "
                f"skipped_protected={len(res.get('skipped_protected') or [])} "
                f"total_tracked={res.get('total_tracked', 0)}",
                serials=[config.adb_serial],
                emit_console=emit_console,
            )
        else:
            _daemon_log(
                "warning",
                f"[agent-v12c] Startup hot-cache reconciliation skipped reason={res.get('reason')}",
                serials=[config.adb_serial],
                emit_console=emit_console,
                to_stderr=True,
            )
        return res
    except Exception as exc:
        _daemon_log(
            "warning",
            f"[agent-v12c] Startup hot-cache reconciliation error (non-fatal): {exc}",
            serials=[config.adb_serial],
            emit_console=emit_console,
            to_stderr=True,
        )
        return None


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="GOOtester V12 Hardware Cloud Daemon (Protocol v2)")
    parser.add_argument("--once", action="store_true", help="Run one heartbeat + poll cycle and exit")
    parser.add_argument("--interval", type=int, default=25, help="Poll interval in seconds (min 10)")
    parser.add_argument(
        "--v12c",
        action="store_true",
        default=True,
        help="Run V12-C sequential multi-identity QA engine cycle (enabled by default; pass --legacy-v12 for V12-A)",
    )
    parser.add_argument(
        "--legacy-v12",
        action="store_true",
        help="Opt into legacy V12-A single-identity cycle (`run_single_cycle`)",
    )
    parser.add_argument(
        "--qa-intent-switch",
        action="store_true",
        help="Enable non-destructive QA fixture intent identity switcher (also enabled via GOOTESTER_QA_INTENT_SWITCH=1)",
    )
    parser.add_argument(
        "--log-file",
        type=str,
        default=None,
        help="Optional rotating log file path (10 MiB max, 5 backups; also configurable via GOOTESTER_LOG_FILE)",
    )
    parser.add_argument(
        "--device-class",
        type=str,
        default=None,
        choices=sorted(VALID_DEVICE_CLASSES),
        help="Worker device class (`physical_handset`, `usb_sbc_handset`, or `cloud_android_container`)",
    )
    args = parser.parse_args(argv)

    log_file_path = args.log_file or (os.environ.get("GOOTESTER_LOG_FILE") or "").strip() or None
    daemon_logger = configure_daemon_logger(log_file_path)

    try:
        try:
            env_map = dict(os.environ)
            if args.device_class:
                env_map["GOOTESTER_DEVICE_CLASS"] = args.device_class
            config = resolve_daemon_config(env_map)
        except DaemonConfigError as exc:
            _daemon_log("error", f"CONFIG ERROR: {exc}", emit_console=True, to_stderr=True)
            return 2

        env_v12c = (os.environ.get("GOOTESTER_V12C_ENGINE") or "").strip()
        if args.legacy_v12 or env_v12c == "0":
            use_v12c = False
        else:
            use_v12c = bool(args.v12c) or env_v12c == "1"
        use_qa_intent_switch = (
            bool(args.qa_intent_switch) or (os.environ.get("GOOTESTER_QA_INTENT_SWITCH") or "").strip() == "1"
        )
        adb_recovery_tracker = AdbRecoveryTracker()
        apk_lifecycle_manager: Optional[DeviceHotCacheManager] = None
        if use_v12c:
            ram_governor, apk_lifecycle_manager, apk_cache = build_default_v12d_controllers(config)
            cycle_fn = lambda cfg: run_v12c_daemon_cycle(
                cfg,
                qa_intent_switch=use_qa_intent_switch,
                ram_governor=ram_governor,
                apk_lifecycle_manager=apk_lifecycle_manager,
                apk_cache=apk_cache,
                enable_v12d_defaults=True,
                adb_recovery_tracker=adb_recovery_tracker,
            )
        else:
            cycle_fn = run_single_cycle

        try:
            serial_lock = SingleInstanceSerialLock(
                config.state_dir,
                config.adb_serial,
                device_id=config.device_id,
            )
            serial_lock.acquire()
        except SingleInstanceLockError as exc:
            _daemon_log(
                "error",
                f"LOCK ERROR: {exc}",
                serials=[config.adb_serial],
                emit_console=True,
                to_stderr=True,
            )
            return 2

        try:
            if use_v12c and apk_lifecycle_manager is not None:
                _startup_reconcile_hot_cache(
                    config,
                    apk_lifecycle_manager,
                    emit_console=not args.once,
                )

            if args.once:
                res = cycle_fn(config)
                _daemon_log(
                    "info",
                    f"[agent-{'v12c' if use_v12c else 'v12'}] --once finished ok={res.get('ok')} stage={res.get('stage')}",
                    serials=[config.adb_serial],
                    emit_console=False,
                )
                print(json.dumps(res, indent=2))
                return 0 if res.get("ok") else 1

            stop_requested = False

            def _handle_stop(_signum: int, _frame: Any) -> None:
                nonlocal stop_requested
                stop_requested = True

            signal.signal(signal.SIGTERM, _handle_stop)
            signal.signal(signal.SIGINT, _handle_stop)

            engine_tag = "v12c" if use_v12c else "v12"
            _daemon_log(
                "info",
                f"[agent-{engine_tag}] Started device={config.device_id} class={config.device_class} target={config.cloud_url} protocol=v2",
                serials=[config.adb_serial],
                emit_console=True,
            )
            interval = max(10, int(args.interval))
            was_keyguard_locked = False
            while not stop_requested:
                executed_job = False
                recovered_now = False
                try:
                    res = cycle_fn(config)
                    is_now_locked = res.get("stage") == "idle_keyguard_locked"
                    if is_now_locked and not was_keyguard_locked:
                        _daemon_log(
                            "info",
                            f"[agent-{engine_tag}] Device screen is locked (ready_locked); deferring jobs to parallel workers until unlocked.",
                            serials=[config.adb_serial],
                            emit_console=True,
                        )
                        was_keyguard_locked = True
                    elif not is_now_locked and was_keyguard_locked and res.get("ok"):
                        _daemon_log(
                            "info",
                            f"[agent-{engine_tag}] Device unlocked; resuming normal job polling.",
                            serials=[config.adb_serial],
                            emit_console=True,
                        )
                        was_keyguard_locked = False
                    if not use_v12c:
                        if res.get("stage") == "device_offline" and res.get("adb_state") in (
                            "device_offline",
                            "device_not_found",
                            "adb_timeout",
                        ):
                            rec_res = adb_recovery_tracker.record_offline_and_maybe_recover(config.adb_serial)
                            if rec_res and rec_res.get("attempted"):
                                _daemon_log(
                                    "warning",
                                    f"[agent-{engine_tag}] ADB USB recovery attempted recovered={rec_res.get('recovered')} "
                                    f"method={rec_res.get('method')} adb_state={rec_res.get('adb_state')}",
                                    serials=[config.adb_serial],
                                    emit_console=True,
                                    to_stderr=True,
                                )
                                recovered_now = bool(rec_res.get("recovered"))
                        elif res.get("ok"):
                            adb_recovery_tracker.record_online()
                    elif isinstance(res.get("adb_recovery"), Mapping) and res["adb_recovery"].get("recovered"):
                        recovered_now = True

                    if res.get("job_executed"):
                        executed_job = True
                        _daemon_log(
                            "info",
                            f"[agent-{engine_tag}] Job {res['job_executed']} attempt={res.get('attempt_no')} outcome={res.get('outcome')}",
                            serials=[config.adb_serial],
                            emit_console=True,
                        )
                except Exception as exc:
                    _daemon_log(
                        "error",
                        f"[agent-{engine_tag}] Cycle error: {exc}",
                        serials=[config.adb_serial],
                        emit_console=True,
                        to_stderr=True,
                    )
                sleep_sec = 2 if (executed_job or recovered_now) else interval
                for _ in range(sleep_sec):
                    if stop_requested:
                        break
                    time.sleep(1)

            _daemon_log(
                "info",
                f"[agent-{engine_tag}] Graceful shutdown complete.",
                serials=[config.adb_serial],
                emit_console=True,
            )
            return 0
        finally:
            serial_lock.release()
    finally:
        close_daemon_logger_handlers(daemon_logger)


if __name__ == "__main__":
    raise SystemExit(main())
