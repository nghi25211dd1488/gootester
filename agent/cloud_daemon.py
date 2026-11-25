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
import json
import os
import secrets
import signal
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Iterable, Mapping, Optional, Sequence

from agent.account_contract import ApprovedIdentity, DEFAULT_MAX_IDENTITIES
from agent.account_rotation import AccountLeaseCredential, AccountRotationManager
from agent.adb_core import (
    RunnerFn,
    SleepFn,
    collect_device_preflight,
    get_device_telemetry,
    is_protected_resident_package,
    is_valid_android_package,
    redact_log_text,
)
from agent.apk_lifecycle import DeviceHotCacheManager, HostApkCache
from agent.app_runner import ALLOWED_OPERATION_TYPES, run_app_qa_session
from agent.ram_governor import P780RamGovernor, classify_thermal_battery_duty_cycle
from agent.runner_v12c import (
    IdentityCheckpointStore,
    LocalDeviceLeaseLock,
    SessionVerifierFn,
    TestCaseSpec,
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


class DaemonConfigError(ValueError):
    """Raised when daemon configuration is missing or fails environment safety guards."""


class DaemonHttpError(RuntimeError):
    """Raised when an HTTP request returns a non-2xx status code."""

    def __init__(self, status_code: int, body_text: str):
        super().__init__(f"HTTP {status_code}: {redact_log_text(body_text)[:200]}")
        self.status_code = status_code
        self.body_text = body_text


@dataclass(frozen=True)
class DaemonConfig:
    cloud_url: str
    device_id: str
    device_secret: str
    adb_serial: str
    state_dir: Path
    authorized_packages: Optional[frozenset[str]] = None
    allow_live_env: bool = False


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

    state_dir = Path(state_dir_raw) if state_dir_raw else Path(tempfile.gettempdir()) / "gootester_v12_state"
    authorized_pkgs = (
        frozenset(p.strip() for p in allowlist_raw.split(",") if p.strip()) if allowlist_raw else None
    )

    return DaemonConfig(
        cloud_url=cloud_url,
        device_id=device_id,
        device_secret=device_secret,
        adb_serial=adb_serial,
        state_dir=state_dir,
        authorized_packages=authorized_pkgs,
        allow_live_env=allow_live,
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


class PendingCompletionStore:
    """
    H06 — Durable local pending-completion store.
    - Stores redacted completion payloads atomically on disk with sealed lease token (zero plaintext
      device secrets, lease tokens, or PII on disk).
    - Allows an interrupted daemon to retry completion idempotently without re-running the app.
    """

    def __init__(self, state_dir: Path, device_secret: str):
        self.state_dir = Path(state_dir)
        self.file_path = self.state_dir / "pending_completions.json"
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

    def save(self, completion_payload: dict[str, Any], lease_token: str) -> None:
        entries = self._read_entries()
        key = (completion_payload.get("job_id"), completion_payload.get("attempt_no"))
        redacted_payload = _redact_structure(completion_payload)
        record = {
            "job_id": completion_payload.get("job_id"),
            "attempt_no": completion_payload.get("attempt_no"),
            "manifest_sha256": completion_payload.get("manifest_sha256"),
            "sealed_lease_token": _seal_token(lease_token, self._secret),
            "payload": redacted_payload,
        }
        entries = [e for e in entries if (e.get("job_id"), e.get("attempt_no")) != key]
        entries.append(record)
        self._write_entries(entries)

    def load_all(self) -> list[tuple[dict[str, Any], str]]:
        out: list[tuple[dict[str, Any], str]] = []
        for entry in self._read_entries():
            sealed = entry.get("sealed_lease_token")
            payload = entry.get("payload")
            if isinstance(sealed, str) and isinstance(payload, dict):
                lease_token = _unseal_token(sealed, self._secret)
                if lease_token:
                    out.append((payload, lease_token))
        return out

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
) -> dict[str, Any]:
    """
    H06 — Replay any locally saved pending completions idempotently before polling for new jobs.
    - HTTP 200 -> confirmed/idempotent; remove from local pending store.
    - HTTP 400/403/404/409 -> terminal rejection (e.g., stale lease); remove and record rejection.
    - HTTP 5xx / network exception -> retain in store for retry on next cycle without re-running app.
    """
    flushed = 0
    rejected = 0
    retained = 0

    for payload, lease_token in store.load_all():
        job_id = str(payload.get("job_id") or "")
        attempt_no = int(payload.get("attempt_no") or 0)
        outgoing = dict(payload)
        outgoing["lease_token"] = lease_token
        try:
            status_code, _ = signed_worker_v2_call(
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
            elif status_code in (400, 403, 404, 409):
                store.remove(job_id, attempt_no)
                rejected += 1
            else:
                retained += 1
        except Exception:
            retained += 1

    return {"flushed": flushed, "rejected": rejected, "retained": retained}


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
        "error_message": run_res["error_message"],
        "observed_package": run_res["observed_package"],
        "observed_version_code": run_res["observed_version_code"],
        "observed_version_name": run_res["observed_version_name"],
        "metrics": run_res["metrics"],
        "steps": run_res["steps"],
        "manifest_sha256": run_res["manifest_sha256"],
        "started_at": run_res["started_at"],
        "completed_at": run_res["completed_at"],
    }

    # H06: Persist durable redacted pending completion BEFORE attempting network submission
    store.save(completion_without_token, lease_token)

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

    if comp_status in (400, 403, 404, 409):
        store.remove(job_id, attempt_no)
        return {
            "ok": False,
            "stage": "complete_rejected",
            "job_executed": job_id,
            "attempt_no": attempt_no,
            "http_status": comp_status,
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
    http_fn: Optional[HttpFn] = None,
    sleep_fn: Optional[SleepFn] = None,
    clock_sec_fn: Optional[Callable[[], int]] = None,
    nonce_fn: Optional[Callable[[], str]] = None,
) -> dict[str, Any]:
    """
    V12-D: Fetch APK metadata via signed `/api/worker/v2/apk/fetch-meta` and populate/verify
    local `HostApkCache` using signed `GET /api/worker/v2/apk/download` (fail-closed SHA-256).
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

    def _download_bytes() -> bytes:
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
            return resp_text.encode("latin1") if isinstance(resp_text, str) else bytes(resp_text)
        req = urllib.request.Request(url, headers=signed["headers"], method="GET")
        with urllib.request.urlopen(req, timeout=60) as resp:
            if int(resp.status) != 200:
                raise DaemonHttpError(int(resp.status), "apk download failed")
            return resp.read()

    return apk_cache.acquire_apk(
        sha,
        package_name=package_name,
        version_code=version_code or meta.get("version_code"),
        fetch_fn=_download_bytes,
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
                deeplink_uri=creds.get("deeplink_uri") if creds.get("deeplink_uri") is not None else entry.get("deeplink_uri"),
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
    hb_payload: dict[str, Any] = {
        "device_id": config.device_id,
        "model": preflight["model"],
        "android_ver": preflight["os_version"],
        "capabilities": {
            "adb_state": preflight["connection_state"],
            "sdk_int": preflight["sdk_int"],
            "battery_pct": preflight["battery_pct"],
            "thermal_c": preflight["thermal_c"],
            "free_storage_mb": preflight["free_storage_mb"],
            "connectivity": preflight["connectivity"],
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
        return {
            "ok": False,
            "stage": "heartbeat",
            "http_status": hb_res["status_code"],
            "attempts": hb_res["attempts"],
            "permanent_auth_error": hb_res["permanent_auth_error"],
            "transient_exhausted": hb_res["transient_exhausted"],
            "error": hb_res["data"] or hb_res["error"],
            "flush": flush_summary,
        }

    if not preflight["ready"] or not preflight["safe_to_run"]:
        return {
            "ok": False,
            "stage": "device_not_safe_or_offline",
            "connection_state": preflight["connection_state"],
            "unsafe_halt_reason": preflight["unsafe_halt_reason"],
            "heartbeat": hb_res["data"],
            "flush": flush_summary,
            "job_executed": None,
        }

    poll_payload: dict[str, Any] = {
        "device_id": config.device_id,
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
    yield_requested: list[bool] = [bool((renew_res.get("data") or {}).get("yield_for_express"))]
    now_sec_fn = clock_sec_fn or (lambda: int(time.time()))
    last_renew_sec = [int(now_sec_fn())]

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

        # V12-D Express Preemption Yield: if an L0_express job is waiting while running L2_deep,
        # stop cleanly after this identity checkpoint and yield the lease without penalty!
        if bool((res.get("data") or {}).get("yield_for_express")):
            yield_requested[0] = True
            return False

        # Keep long multi-identity leases alive well before the 180s lease TTL expires.
        cur_sec = int(now_sec_fn())
        if cur_sec - last_renew_sec[0] >= 60:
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
                    "extend_sec": 180,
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
            elif keepalive_res["status_code"] in (401, 403, 409, 426):
                checkpoint_halted_status.append(int(keepalive_res["status_code"]))
                return False
        return True

    effective_identity_switch_fn = identity_switch_fn
    if effective_identity_switch_fn is None and qa_intent_switch:
        effective_identity_switch_fn = default_qa_intent_identity_switcher

    # Optional V12-D verified APK acquisition into HostApkCache when apk_r2_key is provided
    resolved_apk_path: Optional[Path] = None
    if apk_cache is not None and job.get("apk_r2_key"):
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
        if apk_acq.get("ok") and apk_acq.get("apk_path"):
            resolved_apk_path = Path(apk_acq["apk_path"])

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
        apk_lifecycle_manager=apk_lifecycle_manager,
        apk_path=resolved_apk_path,
        expected_apk_sha256=job.get("apk_sha256"),
        lifecycle_policy=str(job.get("lifecycle_policy") or "patrol_hot_cache"),
        account_rotation_manager=effective_rotation_mgr,
    )

    # V12-D Express Preemption Yield: cleanly yield L2_deep back to queue so next poll serves L0_express!
    if yield_requested[0]:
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
            and clean_art.get("kind") == "scoped_logcat"
            and clean_art.get("redacted") is True
            and not clean_art.get("r2_object_key")
        ):
            upload_bytes = raw_text.encode("utf-8")
            upload_ct = "text/plain; charset=utf-8"

        if upload_bytes is not None and clean_art.get("status") == "present":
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
        sanitized_artifacts.append(clean_art)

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
        "error_message": run_res["error_message"],
        "observed_package": run_res["observed_package"],
        "observed_version_code": run_res["observed_version_code"],
        "observed_version_name": run_res["observed_version_name"],
        "metrics": summary_metrics,
        "steps": flat_steps,
        "counts": run_res["counts"],
        "identity_results": run_res["identity_results"],
        "artifacts": sanitized_artifacts,
        "device_health": (run_res.get("device_preflight") or {}).get("health"),
        "updates_human_tester_count": False,
        "manifest_sha256": run_res["manifest_sha256"],
        "started_at": run_res["started_at"],
        "completed_at": run_res["completed_at"],
    }
    if apk_lifecycle_manager is not None:
        completion_without_token["hot_cache_packages"] = apk_lifecycle_manager.get_hot_cache_summary()["entries"]
    if effective_rotation_mgr is not None:
        completion_without_token["account_rotation_summary"] = effective_rotation_mgr.to_public_summary()

    pending_store.save(completion_without_token, lease_token)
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
            "counts": run_res["counts"],
            "manifest_sha256": run_res["manifest_sha256"],
            "complete": comp_res["data"],
            "flush": flush_summary,
        }

    if comp_res["permanent_auth_error"] or comp_res["status_code"] in (400, 404, 409, 422):
        pending_store.remove(job_id, attempt_no)
        return {
            "ok": False,
            "stage": "complete_rejected",
            "job_executed": job_id,
            "attempt_no": attempt_no,
            "http_status": comp_res["status_code"],
            "permanent_auth_error": comp_res["permanent_auth_error"],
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


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="GOOtester V12 Hardware Cloud Daemon (Protocol v2)")
    parser.add_argument("--once", action="store_true", help="Run one heartbeat + poll cycle and exit")
    parser.add_argument("--interval", type=int, default=25, help="Poll interval in seconds (min 10)")
    parser.add_argument(
        "--v12c",
        action="store_true",
        help="Run V12-C sequential multi-identity QA engine cycle (also enabled via GOOTESTER_V12C_ENGINE=1)",
    )
    parser.add_argument(
        "--qa-intent-switch",
        action="store_true",
        help="Enable non-destructive QA fixture intent identity switcher (also enabled via GOOTESTER_QA_INTENT_SWITCH=1)",
    )
    args = parser.parse_args(argv)

    try:
        config = resolve_daemon_config(os.environ)
    except DaemonConfigError as exc:
        print(f"CONFIG ERROR: {exc}", file=sys.stderr)
        return 2

    use_v12c = bool(args.v12c) or (os.environ.get("GOOTESTER_V12C_ENGINE") or "").strip() == "1"
    use_qa_intent_switch = (
        bool(args.qa_intent_switch) or (os.environ.get("GOOTESTER_QA_INTENT_SWITCH") or "").strip() == "1"
    )
    if use_v12c:
        ram_governor, apk_lifecycle_manager, apk_cache = build_default_v12d_controllers(config)
        cycle_fn = lambda cfg: run_v12c_daemon_cycle(
            cfg,
            qa_intent_switch=use_qa_intent_switch,
            ram_governor=ram_governor,
            apk_lifecycle_manager=apk_lifecycle_manager,
            apk_cache=apk_cache,
            enable_v12d_defaults=True,
        )
    else:
        cycle_fn = run_single_cycle

    if args.once:
        res = cycle_fn(config)
        print(json.dumps(res, indent=2))
        return 0 if res.get("ok") else 1

    stop_requested = False

    def _handle_stop(_signum: int, _frame: Any) -> None:
        nonlocal stop_requested
        stop_requested = True

    signal.signal(signal.SIGTERM, _handle_stop)
    signal.signal(signal.SIGINT, _handle_stop)

    engine_tag = "v12c" if use_v12c else "v12"
    print(
        f"[agent-{engine_tag}] Started device={config.device_id} target={config.cloud_url} protocol=v2",
        flush=True,
    )
    interval = max(10, int(args.interval))
    while not stop_requested:
        try:
            res = cycle_fn(config)
            if res.get("job_executed"):
                print(
                    f"[agent-{engine_tag}] Job {res['job_executed']} attempt={res.get('attempt_no')} outcome={res.get('outcome')}",
                    flush=True,
                )
        except Exception as exc:
            print(f"[agent-{engine_tag}] Cycle error: {redact_log_text(str(exc))}", file=sys.stderr, flush=True)
        for _ in range(interval):
            if stop_requested:
                break
            time.sleep(1)

    print(f"[agent-{engine_tag}] Graceful shutdown complete.", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
