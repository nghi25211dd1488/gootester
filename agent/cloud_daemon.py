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
from typing import Any, Callable, Mapping, Optional

from agent.adb_core import RunnerFn, SleepFn, get_device_telemetry, redact_log_text
from agent.app_runner import ALLOWED_OPERATION_TYPES, run_app_qa_session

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


PRESERVED_INTEGRITY_HASH_KEYS = frozenset({"manifest_sha256", "sha256"})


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


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="GOOtester V12 Hardware Cloud Daemon (Protocol v2)")
    parser.add_argument("--once", action="store_true", help="Run one heartbeat + poll cycle and exit")
    parser.add_argument("--interval", type=int, default=25, help="Poll interval in seconds (min 10)")
    args = parser.parse_args(argv)

    try:
        config = resolve_daemon_config(os.environ)
    except DaemonConfigError as exc:
        print(f"CONFIG ERROR: {exc}", file=sys.stderr)
        return 2

    if args.once:
        res = run_single_cycle(config)
        print(json.dumps(res, indent=2))
        return 0 if res.get("ok") else 1

    stop_requested = False

    def _handle_stop(_signum: int, _frame: Any) -> None:
        nonlocal stop_requested
        stop_requested = True

    signal.signal(signal.SIGTERM, _handle_stop)
    signal.signal(signal.SIGINT, _handle_stop)

    print(
        f"[agent-v12] Started device={config.device_id} target={config.cloud_url} protocol=v2",
        flush=True,
    )
    interval = max(10, int(args.interval))
    while not stop_requested:
        try:
            res = run_single_cycle(config)
            if res.get("job_executed"):
                print(
                    f"[agent-v12] Job {res['job_executed']} attempt={res.get('attempt_no')} outcome={res.get('outcome')}",
                    flush=True,
                )
        except Exception as exc:
            print(f"[agent-v12] Cycle error: {redact_log_text(str(exc))}", file=sys.stderr, flush=True)
        for _ in range(interval):
            if stop_requested:
                break
            time.sleep(1)

    print("[agent-v12] Graceful shutdown complete.", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
