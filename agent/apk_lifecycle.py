"""
agent/apk_lifecycle.py — V12-D Closed-Loop 7-Phase APK Lifecycle Manager & 15-App Hybrid Hot-Cache
---------------------------------------------------------------------------------------------------
Implements Owner Decision #1:
- Strict `PROTECTED_RESIDENT_PACKAGES` guard: NEVER uninstalls or clears `com.takolingo.app`,
  `com.takolingo.app.staging`, `app.takolio.mobile`, `android`, `com.android.*`, `com.google.*`,
  `com.qualcomm.*`, `jp.co.rakuten.*`, `com.tinno.*`, `com.ape.*`, `org.codeaurora.*`, `vendor.*`.
- `HostApkCache`: Host-side LRU disk cache (`max_bytes = 10 GiB`), fail-closed SHA-256 verification
  (`APK_HASH_MISMATCH`), and background prefetching of the next queued job's APK.
- `DeviceHotCacheManager`: On-device 15-app hybrid hot cache (`MAX_HOT_CACHE_APPS = 15`,
  `MIN_FREE_DATA_STORAGE_MB = 2048`):
  * Hot-Cache Hit: skips `adb install`, runs `am force-stop` + `pm clear`, re-grants standard runtime
    permissions, and revokes dangerous system permissions (`SYSTEM_ALERT_WINDOW`,
    `REQUEST_INSTALL_PACKAGES`, `WRITE_SETTINGS`, `BIND_ACCESSIBILITY_SERVICE`).
  * Hot-Cache Miss: evicts & uninstalls LRU daemon-installed customer AUTs when cached >= 15 or
    free storage < 2048 MB, installs via `adb install -r -g --fastdeploy`, auto-recovers
    `INSTALL_FAILED_UPDATE_INCOMPATIBLE` on non-protected customer AUTs, and revokes dangerous perms.
  * Phase 7 Teardown: always `am force-stop` + `pm clear` on non-protected AUTs; immediately runs
    `cmd package uninstall` + `pm path` empty verification when `lifecycle_policy == 'one_off_uninstall'`,
    or retains cleared binary in the 15-app hot cache when `lifecycle_policy == 'patrol_hot_cache'`.
"""

from __future__ import annotations

import hashlib
import json
import os
import secrets
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Iterable, Mapping, Optional, Sequence, Union

from agent.adb_core import (
    PROTECTED_RESIDENT_EXACT_PACKAGES,
    PROTECTED_RESIDENT_PACKAGES,
    PROTECTED_RESIDENT_PREFIXES,
    RunnerFn,
    _parse_df_avail_mb,
    get_installed_package_info,
    is_package_installed,
    is_protected_resident_package,
    is_valid_android_package,
    redact_log_text,
    safe_adb_exec,
)
from agent.ram_governor import (
    DEFAULT_SAFE_RUNTIME_PERMISSIONS,
    _filter_safe_runtime_permissions,
)

DEFAULT_HOST_CACHE_MAX_BYTES = 10 * 1024 * 1024 * 1024  # 10 GiB
STREAM_CHUNK_BYTES = 1024 * 1024  # 1 MiB chunked streaming download buffer
MAX_HOT_CACHE_APPS = 15
MIN_FREE_DATA_STORAGE_MB = 2048

RECONCILE_EXCLUDED_TOOLING_PREFIXES: tuple[str, ...] = (
    "com.android.",
    "com.google.",
    "androidx.test.",
    "io.appium.",
    "com.github.uiautomator",
)

VALID_LIFECYCLE_POLICIES = frozenset(
    {
        "patrol_hot_cache",
        "one_off_uninstall",
        "resident_no_install",
    }
)

DANGEROUS_SYSTEM_PERMISSIONS: tuple[tuple[str, str], ...] = (
    ("android.permission.SYSTEM_ALERT_WINDOW", "SYSTEM_ALERT_WINDOW"),
    ("android.permission.REQUEST_INSTALL_PACKAGES", "REQUEST_INSTALL_PACKAGES"),
    ("android.permission.WRITE_SETTINGS", "WRITE_SETTINGS"),
    ("android.permission.BIND_ACCESSIBILITY_SERVICE", "BIND_ACCESSIBILITY_SERVICE"),
)


class ApkHashMismatchError(ValueError):
    """Raised fail-closed when an APK's computed SHA-256 does not match `expected_sha256`."""

    reason_code = "APK_HASH_MISMATCH"

    def __init__(self, expected_sha256: str, observed_sha256: str, message: Optional[str] = None):
        super().__init__(
            message
            or f"APK_HASH_MISMATCH: expected={expected_sha256}, observed={observed_sha256}"
        )
        self.expected_sha256 = expected_sha256
        self.observed_sha256 = observed_sha256


class ApkSizeExceededError(ValueError):
    """Raised fail-closed when a streamed APK download exceeds the permitted `max_bytes` cap."""

    reason_code = "APK_SIZE_EXCEEDED"

    def __init__(self, observed_bytes: int, max_bytes: int):
        super().__init__(f"APK_SIZE_EXCEEDED: observed={observed_bytes} bytes > max_bytes={max_bytes}")
        self.observed_bytes = observed_bytes
        self.max_bytes = max_bytes


def _now_iso(clock_fn: Optional[Callable[[], datetime]] = None) -> str:
    dt = clock_fn() if clock_fn else datetime.now(timezone.utc)
    return dt.isoformat().replace("+00:00", "Z")


def compute_file_sha256(path: Union[str, Path]) -> str:
    """Stream-compute lowercase SHA-256 hex digest of a local file."""
    hasher = hashlib.sha256()
    with open(Path(path), "rb") as fh:
        while True:
            chunk = fh.read(65536)
            if not chunk:
                break
            hasher.update(chunk)
    return hasher.hexdigest().lower()


def verify_apk_sha256(apk_path: Union[str, Path], expected_sha256: str) -> tuple[bool, Optional[str], str]:
    """
    Fail-closed APK SHA-256 verification.
    Returns `(ok, observed_sha256, reason_code)`.
    """
    exp = (expected_sha256 or "").strip().lower()
    if len(exp) != 64 or any(c not in "0123456789abcdef" for c in exp):
        return False, None, "INVALID_EXPECTED_SHA256"
    p = Path(apk_path)
    if not p.exists() or not p.is_file():
        return False, None, "APK_FILE_MISSING"
    observed = compute_file_sha256(p)
    if observed != exp:
        return False, observed, "APK_HASH_MISMATCH"
    return True, observed, "OK"


class HostApkCache:
    """
    Host-side Local LRU APK Cache with fail-closed SHA-256 verification and background prefetching.
    Default budget: 10 GiB on local Mac / Mini-PC host disk.
    """

    def __init__(
        self,
        cache_dir: Union[str, Path],
        *,
        max_bytes: int = DEFAULT_HOST_CACHE_MAX_BYTES,
        clock_fn: Optional[Callable[[], datetime]] = None,
    ) -> None:
        self.cache_dir = Path(cache_dir)
        self.max_bytes = max(1024, int(max_bytes))
        self._clock_fn = clock_fn
        self._index_path = self.cache_dir / "apk_lru_index.json"
        self._lock = threading.Lock()
        self._prefetch_threads: dict[str, threading.Thread] = {}
        self._prefetch_results: dict[str, dict[str, Any]] = {}

    def _read_index(self) -> dict[str, dict[str, Any]]:
        if not self._index_path.exists():
            return {}
        try:
            raw = json.loads(self._index_path.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                return {str(k).lower(): v for k, v in raw.items() if isinstance(v, dict)}
        except Exception:
            return {}
        return {}

    def _write_index(self, index: dict[str, dict[str, Any]]) -> None:
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        tmp = self.cache_dir / f".apk_idx_{os.getpid()}_{secrets.token_hex(4)}.tmp"
        payload = json.dumps(index, indent=2, sort_keys=True)
        fd = os.open(str(tmp), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write(payload)
                fh.flush()
                os.fsync(fh.fileno())
        except Exception:
            try:
                tmp.unlink()
            except OSError:
                pass
            raise
        os.replace(str(tmp), str(self._index_path))

    def _total_bytes(self, index: Mapping[str, Mapping[str, Any]]) -> int:
        return sum(int(entry.get("byte_size") or 0) for entry in index.values())

    def get_verified(self, expected_sha256: str) -> Optional[Path]:
        """Return verified cached APK Path on hit, updating LRU timestamp; remove corrupt entries fail-closed."""
        exp = (expected_sha256 or "").strip().lower()
        if len(exp) != 64:
            return None
        with self._lock:
            index = self._read_index()
            entry = index.get(exp)
            if not entry:
                return None
            apk_path = self.cache_dir / str(entry.get("filename") or f"{exp}.apk")
            ok, _, _ = verify_apk_sha256(apk_path, exp)
            if not ok:
                try:
                    apk_path.unlink(missing_ok=True)
                except OSError:
                    pass
                del index[exp]
                self._write_index(index)
                return None
            entry["last_used_at"] = _now_iso(self._clock_fn)
            entry["hit_count"] = int(entry.get("hit_count") or 0) + 1
            index[exp] = entry
            self._write_index(index)
            return apk_path

    def put_bytes(
        self,
        apk_bytes: bytes,
        *,
        expected_sha256: str,
        package_name: str,
        version_code: Optional[int] = None,
    ) -> dict[str, Any]:
        """
        Verify `sha256(apk_bytes) == expected_sha256` fail-closed, evict oldest LRU entries
        to respect `max_bytes`, and store APK atomically on host disk.
        """
        exp = (expected_sha256 or "").strip().lower()
        observed = hashlib.sha256(apk_bytes).hexdigest().lower()
        if len(exp) != 64 or observed != exp:
            raise ApkHashMismatchError(exp, observed)

        byte_size = len(apk_bytes)
        if byte_size > self.max_bytes:
            raise ValueError(f"APK size ({byte_size} bytes) exceeds HostApkCache max_bytes ({self.max_bytes}).")

        with self._lock:
            self.cache_dir.mkdir(parents=True, exist_ok=True)
            index = self._read_index()
            evicted: list[str] = []

            # Evict LRU entries until new APK fits within `max_bytes`
            existing_size = int((index.get(exp) or {}).get("byte_size") or 0)
            while (self._total_bytes(index) - existing_size + byte_size) > self.max_bytes:
                candidates = [
                    (sha, meta) for sha, meta in index.items() if sha != exp
                ]
                if not candidates:
                    break
                candidates.sort(key=lambda item: str(item[1].get("last_used_at") or ""))
                evict_sha, evict_meta = candidates[0]
                evict_file = self.cache_dir / str(evict_meta.get("filename") or f"{evict_sha}.apk")
                try:
                    evict_file.unlink(missing_ok=True)
                except OSError:
                    pass
                del index[evict_sha]
                evicted.append(evict_sha)

            filename = f"{exp}.apk"
            target_path = self.cache_dir / filename
            tmp_path = self.cache_dir / f".apk_{exp[:12]}_{secrets.token_hex(4)}.tmp"
            fd = os.open(str(tmp_path), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            try:
                with os.fdopen(fd, "wb") as fh:
                    fh.write(apk_bytes)
                    fh.flush()
                    os.fsync(fh.fileno())
            except Exception:
                try:
                    tmp_path.unlink()
                except OSError:
                    pass
                raise
            os.replace(str(tmp_path), str(target_path))

            now_iso = _now_iso(self._clock_fn)
            prev = index.get(exp) or {}
            index[exp] = {
                "sha256": exp,
                "filename": filename,
                "package_name": package_name,
                "version_code": version_code,
                "byte_size": byte_size,
                "cached_at": prev.get("cached_at") or now_iso,
                "last_used_at": now_iso,
                "hit_count": int(prev.get("hit_count") or 0),
            }
            self._write_index(index)

            return {
                "ok": True,
                "apk_path": target_path,
                "sha256": exp,
                "byte_size": byte_size,
                "evicted": evicted,
                "total_cached_bytes": self._total_bytes(index),
            }

    def put_stream(
        self,
        stream_reader: Any,
        *,
        expected_sha256: str,
        package_name: str,
        version_code: Optional[int] = None,
        chunk_size: int = STREAM_CHUNK_BYTES,
        max_bytes: Optional[int] = None,
    ) -> dict[str, Any]:
        """
        Stream APK chunks (default 1 MiB) directly to a temporary `.part` file inside `self.cache_dir`
        while updating `hashlib.sha256()` incrementally, enforcing `total_bytes <= effective_max_bytes`,
        verifying `observed_sha256 == expected_sha256` fail-closed, and atomically moving (`os.replace`)
        into the final cached APK path. Always deletes `.part` on any error or hash mismatch.
        """
        exp = (expected_sha256 or "").strip().lower()
        effective_max = (
            self.max_bytes if max_bytes is None else min(self.max_bytes, max(1, int(max_bytes)))
        )
        read_size = max(1024, int(chunk_size))

        self.cache_dir.mkdir(parents=True, exist_ok=True)
        part_prefix = exp[:12] if len(exp) >= 12 else "invalid"
        part_path = self.cache_dir / f".apk_{part_prefix}_{os.getpid()}_{secrets.token_hex(4)}.part"

        hasher = hashlib.sha256()
        total_bytes = 0
        fd: Optional[int] = None
        try:
            fd = os.open(str(part_path), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            fh_obj = os.fdopen(fd, "wb")
            fd = None  # owned by fh_obj now
            with fh_obj as fh:
                while True:
                    chunk = stream_reader.read(read_size)
                    if not chunk:
                        break
                    if isinstance(chunk, str):
                        chunk = chunk.encode("latin1")
                    total_bytes += len(chunk)
                    if total_bytes > effective_max:
                        raise ApkSizeExceededError(total_bytes, effective_max)
                    fh.write(chunk)
                    hasher.update(chunk)
                fh.flush()
                os.fsync(fh.fileno())

            observed = hasher.hexdigest().lower()
            if len(exp) != 64 or observed != exp:
                raise ApkHashMismatchError(exp, observed)

            with self._lock:
                index = self._read_index()
                evicted: list[str] = []
                existing_size = int((index.get(exp) or {}).get("byte_size") or 0)
                while (self._total_bytes(index) - existing_size + total_bytes) > self.max_bytes:
                    candidates = [
                        (sha, meta) for sha, meta in index.items() if sha != exp
                    ]
                    if not candidates:
                        break
                    candidates.sort(key=lambda item: str(item[1].get("last_used_at") or ""))
                    evict_sha, evict_meta = candidates[0]
                    evict_file = self.cache_dir / str(evict_meta.get("filename") or f"{evict_sha}.apk")
                    try:
                        evict_file.unlink(missing_ok=True)
                    except OSError:
                        pass
                    del index[evict_sha]
                    evicted.append(evict_sha)

                filename = f"{exp}.apk"
                target_path = self.cache_dir / filename
                os.replace(str(part_path), str(target_path))

                now_iso = _now_iso(self._clock_fn)
                prev = index.get(exp) or {}
                index[exp] = {
                    "sha256": exp,
                    "filename": filename,
                    "package_name": package_name,
                    "version_code": version_code,
                    "byte_size": total_bytes,
                    "cached_at": prev.get("cached_at") or now_iso,
                    "last_used_at": now_iso,
                    "hit_count": int(prev.get("hit_count") or 0),
                }
                self._write_index(index)
                return {
                    "ok": True,
                    "apk_path": target_path,
                    "sha256": exp,
                    "byte_size": total_bytes,
                    "evicted": evicted,
                    "total_cached_bytes": self._total_bytes(index),
                }
        except Exception:
            if fd is not None:
                try:
                    os.close(fd)
                except OSError:
                    pass
            try:
                part_path.unlink(missing_ok=True)
            except OSError:
                pass
            raise

    def acquire_apk_stream(
        self,
        expected_sha256: str,
        *,
        package_name: str,
        version_code: Optional[int] = None,
        open_stream_fn: Optional[Callable[[], Any]] = None,
        chunk_size: int = STREAM_CHUNK_BYTES,
        max_bytes: Optional[int] = None,
    ) -> dict[str, Any]:
        """Acquire verified APK from local LRU cache or stream chunks via `open_stream_fn` with fail-closed SHA-256."""
        exp = (expected_sha256 or "").strip().lower()
        cached_path = self.get_verified(exp)
        if cached_path is not None:
            return {
                "ok": True,
                "reason_code": "OK",
                "cache_hit": True,
                "apk_path": cached_path,
                "sha256": exp,
                "byte_size": cached_path.stat().st_size,
                "evicted": [],
            }

        if open_stream_fn is None:
            return {
                "ok": False,
                "reason_code": "APK_CACHE_MISS_NO_FETCHER",
                "cache_hit": False,
                "apk_path": None,
                "sha256": None,
                "byte_size": 0,
                "evicted": [],
            }

        try:
            stream_ctx = open_stream_fn()
            if hasattr(stream_ctx, "__enter__") and hasattr(stream_ctx, "__exit__"):
                with stream_ctx as stream_obj:
                    put_res = self.put_stream(
                        stream_obj,
                        expected_sha256=exp,
                        package_name=package_name,
                        version_code=version_code,
                        chunk_size=chunk_size,
                        max_bytes=max_bytes,
                    )
            else:
                try:
                    put_res = self.put_stream(
                        stream_ctx,
                        expected_sha256=exp,
                        package_name=package_name,
                        version_code=version_code,
                        chunk_size=chunk_size,
                        max_bytes=max_bytes,
                    )
                finally:
                    if hasattr(stream_ctx, "close"):
                        stream_ctx.close()
            return {
                "ok": True,
                "reason_code": "OK",
                "cache_hit": False,
                "apk_path": put_res["apk_path"],
                "sha256": put_res["sha256"],
                "byte_size": put_res["byte_size"],
                "evicted": put_res["evicted"],
            }
        except ApkHashMismatchError as mismatch:
            return {
                "ok": False,
                "reason_code": "APK_HASH_MISMATCH",
                "error_message": str(mismatch),
                "expected_sha256": mismatch.expected_sha256,
                "observed_sha256": mismatch.observed_sha256,
                "cache_hit": False,
                "apk_path": None,
                "sha256": None,
                "byte_size": 0,
                "evicted": [],
            }
        except ApkSizeExceededError as oversized:
            return {
                "ok": False,
                "reason_code": "APK_SIZE_EXCEEDED",
                "error_message": str(oversized),
                "cache_hit": False,
                "apk_path": None,
                "sha256": None,
                "byte_size": 0,
                "evicted": [],
            }
        except Exception as exc:
            return {
                "ok": False,
                "reason_code": "APK_FETCH_FAILED",
                "error_message": redact_log_text(str(exc))[:180],
                "cache_hit": False,
                "apk_path": None,
                "sha256": None,
                "byte_size": 0,
                "evicted": [],
            }

    def acquire_apk(
        self,
        expected_sha256: str,
        *,
        package_name: str,
        version_code: Optional[int] = None,
        fetch_fn: Optional[Callable[[], bytes]] = None,
    ) -> dict[str, Any]:
        """Acquire verified APK from local LRU cache or stream via `fetch_fn` with fail-closed SHA-256 check."""
        exp = (expected_sha256 or "").strip().lower()
        cached_path = self.get_verified(exp)
        if cached_path is not None:
            return {
                "ok": True,
                "reason_code": "OK",
                "cache_hit": True,
                "apk_path": cached_path,
                "sha256": exp,
                "byte_size": cached_path.stat().st_size,
                "evicted": [],
            }

        if fetch_fn is None:
            return {
                "ok": False,
                "reason_code": "APK_CACHE_MISS_NO_FETCHER",
                "cache_hit": False,
                "apk_path": None,
                "sha256": None,
                "byte_size": 0,
                "evicted": [],
            }

        try:
            raw_bytes = fetch_fn()
            put_res = self.put_bytes(
                raw_bytes,
                expected_sha256=exp,
                package_name=package_name,
                version_code=version_code,
            )
            return {
                "ok": True,
                "reason_code": "OK",
                "cache_hit": False,
                "apk_path": put_res["apk_path"],
                "sha256": put_res["sha256"],
                "byte_size": put_res["byte_size"],
                "evicted": put_res["evicted"],
            }
        except ApkHashMismatchError as mismatch:
            return {
                "ok": False,
                "reason_code": "APK_HASH_MISMATCH",
                "error_message": str(mismatch),
                "expected_sha256": mismatch.expected_sha256,
                "observed_sha256": mismatch.observed_sha256,
                "cache_hit": False,
                "apk_path": None,
                "sha256": None,
                "byte_size": 0,
                "evicted": [],
            }
        except Exception as exc:
            return {
                "ok": False,
                "reason_code": "APK_FETCH_FAILED",
                "error_message": redact_log_text(str(exc))[:180],
                "cache_hit": False,
                "apk_path": None,
                "sha256": None,
                "byte_size": 0,
                "evicted": [],
            }

    def prefetch_next_apk(
        self,
        expected_sha256: str,
        *,
        package_name: str,
        version_code: Optional[int] = None,
        fetch_fn: Callable[[], bytes],
    ) -> threading.Thread:
        """Background-prefetch the next queued job's APK while the current job runs."""
        exp = (expected_sha256 or "").strip().lower()
        with self._lock:
            existing = self._prefetch_threads.get(exp)
            if existing is not None and existing.is_alive():
                return existing

            def _worker() -> None:
                res = self.acquire_apk(
                    exp,
                    package_name=package_name,
                    version_code=version_code,
                    fetch_fn=fetch_fn,
                )
                with self._lock:
                    self._prefetch_results[exp] = res

            t = threading.Thread(
                target=_worker,
                name=f"apk-prefetch-{exp[:8]}",
                daemon=True,
            )
            self._prefetch_threads[exp] = t
            t.start()
            return t

    def wait_prefetch(self, expected_sha256: str, timeout: float = 15.0) -> Optional[dict[str, Any]]:
        exp = (expected_sha256 or "").strip().lower()
        with self._lock:
            t = self._prefetch_threads.get(exp)
        if t is not None:
            t.join(timeout=timeout)
        with self._lock:
            return self._prefetch_results.get(exp)

    def stats(self) -> dict[str, Any]:
        with self._lock:
            index = self._read_index()
            return {
                "entry_count": len(index),
                "total_bytes": self._total_bytes(index),
                "max_bytes": self.max_bytes,
                "entries": list(index.values()),
            }


def _grant_safe_permissions_and_revoke_dangerous(
    serial: str,
    package_name: str,
    *,
    runtime_permissions: Optional[Sequence[str]] = None,
    runner_fn: Optional[RunnerFn] = None,
) -> tuple[list[str], list[str]]:
    """
    Auto-grant standard safe runtime permissions and strictly revoke dangerous system permissions
    (`SYSTEM_ALERT_WINDOW`, `REQUEST_INSTALL_PACKAGES`, `WRITE_SETTINGS`, `BIND_ACCESSIBILITY_SERVICE`).
    """
    granted: list[str] = []
    safe_perms = _filter_safe_runtime_permissions(
        DEFAULT_SAFE_RUNTIME_PERMISSIONS if runtime_permissions is None else runtime_permissions
    )
    for perm in safe_perms:
        rc, _, _ = safe_adb_exec(
            serial, "shell", "pm", "grant", package_name, perm, timeout=6, runner_fn=runner_fn
        )
        if rc == 0:
            granted.append(perm)

    revoked: list[str] = []
    for perm_name, appop_name in DANGEROUS_SYSTEM_PERMISSIONS:
        rc_op, _, _ = safe_adb_exec(
            serial,
            "shell",
            "appops",
            "set",
            package_name,
            appop_name,
            "deny",
            timeout=6,
            runner_fn=runner_fn,
        )
        rc_rev, _, _ = safe_adb_exec(
            serial,
            "shell",
            "pm",
            "revoke",
            package_name,
            perm_name,
            timeout=6,
            runner_fn=runner_fn,
        )
        if rc_op == 0 or rc_rev == 0:
            revoked.append(perm_name)

    return granted, revoked


class DeviceHotCacheManager:
    """
    On-Device 15-App Hybrid Hot-Cache & Closed-Loop 7-Phase APK Lifecycle Manager (Owner Decision #1).
    - Keeps up to `MAX_HOT_CACHE_APPS = 15` active patrol customer AUTs on `/data` to cut flash wear >75%.
    - Enforces `MIN_FREE_DATA_STORAGE_MB = 2048` by evicting LRU cached customer AUTs before install.
    - NEVER uninstalls or wipes (`pm clear`) any package in `PROTECTED_RESIDENT_PACKAGES`.
    """

    def __init__(
        self,
        *,
        state_dir: Optional[Union[str, Path]] = None,
        max_hot_cache_apps: int = MAX_HOT_CACHE_APPS,
        min_free_data_storage_mb: int = MIN_FREE_DATA_STORAGE_MB,
        allow_untracked_eviction: Optional[bool] = None,
        clock_fn: Optional[Callable[[], datetime]] = None,
    ) -> None:
        self.state_dir = Path(state_dir) if state_dir is not None else None
        self.max_hot_cache_apps = max(1, int(max_hot_cache_apps))
        self.min_free_data_storage_mb = max(256, int(min_free_data_storage_mb))
        if allow_untracked_eviction is None:
            env_flag = str(os.environ.get("GOOTESTER_ALLOW_UNTRACKED_EVICTION") or "").strip().lower()
            self.allow_untracked_eviction = env_flag in ("1", "true", "yes")
        else:
            self.allow_untracked_eviction = bool(allow_untracked_eviction)
        self._clock_fn = clock_fn
        self._lock = threading.Lock()
        self._memory_index: dict[str, dict[str, Any]] = {}

    def _index_path(self) -> Optional[Path]:
        if self.state_dir is None:
            return None
        return self.state_dir / "v12d_device_hot_cache.json"

    def _load_index(self) -> dict[str, dict[str, Any]]:
        path = self._index_path()
        if path is None:
            return {k: dict(v) for k, v in self._memory_index.items()}
        if not path.exists():
            return {}
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return {str(k): dict(v) for k, v in data.items() if isinstance(v, dict)}
        except Exception:
            return {}
        return {}

    def _save_index(self, index: dict[str, dict[str, Any]]) -> None:
        # Never persist protected resident packages in the evictable hot-cache table
        sanitized = {
            pkg: meta
            for pkg, meta in index.items()
            if not is_protected_resident_package(pkg) and is_valid_android_package(pkg)
        }
        path = self._index_path()
        if path is None:
            self._memory_index = sanitized
            return
        self.state_dir.mkdir(parents=True, exist_ok=True)  # type: ignore[union-attr]
        tmp = path.parent / f".hot_cache_{os.getpid()}_{secrets.token_hex(4)}.tmp"
        payload = json.dumps(sanitized, indent=2, sort_keys=True)
        fd = os.open(str(tmp), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write(payload)
                fh.flush()
                os.fsync(fh.fileno())
        except Exception:
            try:
                tmp.unlink()
            except OSError:
                pass
            raise
        os.replace(str(tmp), str(path))

    def _probe_free_data_mb(self, serial: str, *, runner_fn: Optional[RunnerFn] = None) -> Optional[int]:
        rc, out, _ = safe_adb_exec(serial, "shell", "df", "-k", "/data", timeout=8, runner_fn=runner_fn)
        if rc == 0 and out:
            return _parse_df_avail_mb(out)
        return None

    def _uninstall_customer_package(
        self,
        serial: str,
        package_name: str,
        *,
        runner_fn: Optional[RunnerFn] = None,
    ) -> tuple[bool, str]:
        """Uninstall a NON-PROTECTED customer AUT and verify `pm path` is empty."""
        if is_protected_resident_package(package_name):
            return False, "forbidden_protected_resident_package"
        if not is_valid_android_package(package_name):
            return False, "invalid_package"

        safe_adb_exec(
            serial, "shell", "am", "force-stop", package_name, timeout=8, runner_fn=runner_fn
        )
        rc_un, out_un, err_un = safe_adb_exec(
            serial,
            "shell",
            "cmd",
            "package",
            "uninstall",
            package_name,
            timeout=20,
            runner_fn=runner_fn,
            allow_ephemeral_apk_lifecycle=True,
            authorized_packages=[package_name],
        )
        if rc_un == 124:
            return False, "adb_timeout"
        combined = f"{out_un} {err_un}".lower()
        if rc_un != 0 and "not installed" not in combined and "unknown package" not in combined:
            return False, f"uninstall_failed:rc={rc_un}"

        still_installed, pm_status = is_package_installed(serial, package_name, runner_fn=runner_fn)
        if still_installed is False:
            return True, "uninstalled_verified"
        if still_installed is True:
            return False, "uninstall_verification_failed_still_present"
        return False, f"uninstall_verification_error:{pm_status}"

    def _install_customer_apk(
        self,
        serial: str,
        package_name: str,
        apk_path: Path,
        *,
        allow_incompatible_reinstall: bool = True,
        runner_fn: Optional[RunnerFn] = None,
    ) -> dict[str, Any]:
        """
        Install customer AUT via `adb install -r -g --fastdeploy <apk_path>` (falling back to `-r -g`
        if `--fastdeploy` is unsupported), auto-recovering `INSTALL_FAILED_UPDATE_INCOMPATIBLE`
        for non-protected customer AUTs by uninstalling old AUT and clean-installing.
        """
        if is_protected_resident_package(package_name):
            return {
                "ok": False,
                "reason_code": "PROTECTED_RESIDENT_INSTALL_FORBIDDEN",
                "error_message": f"Refusing install mutation on protected resident package '{package_name}'.",
                "fastdeploy_used": False,
                "incompatible_reinstall": False,
            }

        # Prevent Play Protect verifier modals during unattended ADB installs
        for setting_key in ("verifier_verify_adb_installs", "package_verifier_enable"):
            safe_adb_exec(
                serial,
                "shell",
                "settings",
                "put",
                "global",
                setting_key,
                "0",
                timeout=6,
                runner_fn=runner_fn,
            )

        fastdeploy_used = True
        rc, out, err = safe_adb_exec(
            serial,
            "install",
            "-r",
            "-g",
            "--fastdeploy",
            str(apk_path),
            timeout=90,
            runner_fn=runner_fn,
            allow_ephemeral_apk_lifecycle=True,
            authorized_packages=[package_name],
        )
        combined = f"{out} {err}"
        combined_lower = combined.lower()

        # Fallback if device/adb version doesn't support `--fastdeploy`
        if rc != 0 and (
            "unknown option" in combined_lower
            or "unrecognized option" in combined_lower
            or "fastdeploy" in combined_lower and "error" in combined_lower
        ):
            fastdeploy_used = False
            rc, out, err = safe_adb_exec(
                serial,
                "install",
                "-r",
                "-g",
                str(apk_path),
                timeout=90,
                runner_fn=runner_fn,
                allow_ephemeral_apk_lifecycle=True,
                authorized_packages=[package_name],
            )
            combined = f"{out} {err}"
            combined_lower = combined.lower()

        incompatible_reinstall = False
        if (
            (rc != 0 or "install_failed_update_incompatible" in combined_lower)
            and "install_failed_update_incompatible" in combined_lower
            and allow_incompatible_reinstall
            and not is_protected_resident_package(package_name)
        ):
            un_ok, un_reason = self._uninstall_customer_package(serial, package_name, runner_fn=runner_fn)
            if not un_ok:
                return {
                    "ok": False,
                    "reason_code": "INSTALL_FAILED_UPDATE_INCOMPATIBLE",
                    "error_message": f"Failed to clean uninstall incompatible AUT before reinstall: {un_reason}",
                    "fastdeploy_used": fastdeploy_used,
                    "incompatible_reinstall": False,
                }
            incompatible_reinstall = True
            install_args = (
                ("install", "-r", "-g", "--fastdeploy", str(apk_path))
                if fastdeploy_used
                else ("install", "-r", "-g", str(apk_path))
            )
            rc, out, err = safe_adb_exec(
                serial,
                *install_args,
                timeout=90,
                runner_fn=runner_fn,
                allow_ephemeral_apk_lifecycle=True,
                authorized_packages=[package_name],
            )
            combined = f"{out} {err}"
            combined_lower = combined.lower()

        if rc == 124:
            return {
                "ok": False,
                "reason_code": "APK_INSTALL_TIMEOUT",
                "error_message": "adb install timed out",
                "fastdeploy_used": fastdeploy_used,
                "incompatible_reinstall": incompatible_reinstall,
            }
        if rc != 0 or ("failure" in combined_lower and "success" not in combined_lower):
            reason_code = "APK_INSTALL_FAILED"
            if "install_failed_older_sdk" in combined_lower or "requires newer sdk" in combined_lower:
                reason_code = "DEVICE_INCOMPATIBLE_SDK"
            elif "install_failed_no_matching_abis" in combined_lower or "install_failed_cpu_abi_incompatible" in combined_lower:
                reason_code = "DEVICE_INCOMPATIBLE_ABI"
            elif "install_failed_missing_shared_library" in combined_lower or "install_failed_missing_feature" in combined_lower:
                reason_code = "DEVICE_INCOMPATIBLE_FEATURE"
            elif "install_failed_invalid_apk" in combined_lower or "install_parse_failed" in combined_lower:
                reason_code = "INVALID_APK_BINARY"
            return {
                "ok": False,
                "reason_code": reason_code,
                "error_message": redact_log_text(combined, serials=[serial])[:200],
                "fastdeploy_used": fastdeploy_used,
                "incompatible_reinstall": incompatible_reinstall,
            }

        return {
            "ok": True,
            "reason_code": "OK",
            "error_message": None,
            "fastdeploy_used": fastdeploy_used,
            "incompatible_reinstall": incompatible_reinstall,
        }

    def prepare_app_for_job(
        self,
        serial: str,
        package_name: str,
        *,
        apk_path: Optional[Union[str, Path]] = None,
        expected_apk_sha256: Optional[str] = None,
        expected_version_code: Optional[int] = None,
        lifecycle_policy: str = "patrol_hot_cache",
        authorized_packages: Optional[Iterable[str]] = None,
        runtime_permissions: Optional[Sequence[str]] = None,
        runner_fn: Optional[RunnerFn] = None,
    ) -> dict[str, Any]:
        """
        Phases 1-3: Acquire/Verify APK SHA-256, check 15-app hybrid hot-cache hit/miss,
        evict LRU customer AUTs if needed, install AUT, auto-grant safe runtime permissions,
        and revoke dangerous system permissions.
        """
        policy = lifecycle_policy if lifecycle_policy in VALID_LIFECYCLE_POLICIES else "patrol_hot_cache"
        if not is_valid_android_package(package_name):
            return {
                "ok": False,
                "reason_code": "INVALID_PACKAGE",
                "mode": "rejected",
                "cache_hit": False,
                "evicted_packages": [],
            }

        if authorized_packages is not None and package_name not in set(authorized_packages):
            return {
                "ok": False,
                "reason_code": "UNAUTHORIZED_PACKAGE",
                "mode": "rejected",
                "cache_hit": False,
                "evicted_packages": [],
            }

        # Non-negotiable guard: Protected resident packages are NEVER uninstalled, cleared, or overwritten!
        if is_protected_resident_package(package_name):
            pkg_info = get_installed_package_info(serial, package_name, runner_fn=runner_fn)
            if not pkg_info["installed"]:
                return {
                    "ok": False,
                    "reason_code": "APP_NOT_INSTALLED",
                    "error_message": f"Protected resident package '{package_name}' is not installed.",
                    "mode": "protected_resident_missing",
                    "cache_hit": False,
                    "evicted_packages": [],
                }
            if expected_version_code is not None and pkg_info["version_code"] != expected_version_code:
                return {
                    "ok": False,
                    "reason_code": "VERSION_MISMATCH",
                    "error_message": f"Protected resident package version mismatch: expected {expected_version_code}, got {pkg_info['version_code']}.",
                    "mode": "protected_resident_version_mismatch",
                    "cache_hit": False,
                    "evicted_packages": [],
                }
            return {
                "ok": True,
                "reason_code": "OK",
                "mode": "protected_resident_preserved",
                "protected_package": True,
                "cache_hit": True,
                "install_skipped": True,
                "data_cleared": False,
                "observed_version_code": pkg_info["version_code"],
                "observed_version_name": pkg_info["version_name"],
                "evicted_packages": [],
                "permissions_granted": [],
                "dangerous_permissions_revoked": [],
            }

        # Phase 1-2: Fail-closed SHA-256 verification when an APK file + expected digest are supplied
        verified_sha: Optional[str] = expected_apk_sha256.strip().lower() if expected_apk_sha256 else None
        if apk_path is not None and verified_sha:
            sha_ok, observed_sha, sha_reason = verify_apk_sha256(apk_path, verified_sha)
            if not sha_ok:
                return {
                    "ok": False,
                    "reason_code": sha_reason,
                    "error_message": f"APK SHA-256 verification failed ({sha_reason}): expected={verified_sha}, observed={observed_sha}",
                    "mode": "apk_verification_failed",
                    "cache_hit": False,
                    "evicted_packages": [],
                }
        elif apk_path is not None and Path(apk_path).is_file():
            verified_sha = compute_file_sha256(apk_path)

        with self._lock:
            index = self._load_index()
            existing_entry = index.get(package_name)

        pkg_info = get_installed_package_info(serial, package_name, runner_fn=runner_fn)
        is_installed = bool(pkg_info.get("installed"))
        observed_vcode = pkg_info.get("version_code")

        # Determine 15-App Hybrid Hot-Cache Hit
        version_matches = (
            expected_version_code is None
            or (observed_vcode is not None and observed_vcode == expected_version_code)
        )
        sha_matches = (
            verified_sha is None
            or (existing_entry is not None and existing_entry.get("apk_sha256") == verified_sha)
        )
        is_hot_cache_hit = bool(
            is_installed
            and existing_entry is not None
            and existing_entry.get("installed_by_daemon")
            and not existing_entry.get("recovered_on_startup")
            and version_matches
            and sha_matches
        )

        if is_hot_cache_hit:
            # Hot-Cache Hit! Skip `adb install`, force-stop + pm clear + re-grant safe perms + revoke dangerous perms
            safe_adb_exec(
                serial, "shell", "am", "force-stop", package_name, timeout=8, runner_fn=runner_fn
            )
            rc_clr, _, _ = safe_adb_exec(
                serial,
                "shell",
                "pm",
                "clear",
                package_name,
                timeout=10,
                runner_fn=runner_fn,
                allow_app_data_isolation=True,
                authorized_packages=[package_name],
            )
            granted, revoked = _grant_safe_permissions_and_revoke_dangerous(
                serial, package_name, runtime_permissions=runtime_permissions, runner_fn=runner_fn
            )
            now_iso = _now_iso(self._clock_fn)
            with self._lock:
                index = self._load_index()
                entry = index.get(package_name) or dict(existing_entry or {})
                entry["last_used_at"] = now_iso
                entry["hit_count"] = int(entry.get("hit_count") or 0) + 1
                entry["lifecycle_policy"] = policy
                index[package_name] = entry
                self._save_index(index)
                active_count = len(index)

            return {
                "ok": rc_clr == 0,
                "reason_code": "OK" if rc_clr == 0 else f"PM_CLEAR_FAILED:rc={rc_clr}",
                "mode": "hot_cache_hit",
                "protected_package": False,
                "cache_hit": True,
                "install_skipped": True,
                "data_cleared": rc_clr == 0,
                "observed_version_code": observed_vcode,
                "observed_version_name": pkg_info.get("version_name"),
                "apk_sha256": verified_sha or (existing_entry or {}).get("apk_sha256"),
                "evicted_packages": [],
                "permissions_granted": granted,
                "dangerous_permissions_revoked": revoked,
                "active_hot_cache_count": active_count,
                "max_hot_cache_apps": self.max_hot_cache_apps,
            }

        # Hot-Cache Miss -> If no APK path was given and policy is resident_no_install, check already installed
        if apk_path is None:
            if is_installed and version_matches:
                return {
                    "ok": True,
                    "reason_code": "OK",
                    "mode": "preinstalled_no_apk",
                    "protected_package": False,
                    "cache_hit": False,
                    "install_skipped": True,
                    "data_cleared": False,
                    "observed_version_code": observed_vcode,
                    "observed_version_name": pkg_info.get("version_name"),
                    "evicted_packages": [],
                    "permissions_granted": [],
                    "dangerous_permissions_revoked": [],
                }
            return {
                "ok": False,
                "reason_code": "APK_SOURCE_MISSING",
                "error_message": f"Hot-cache miss for '{package_name}' and no verified apk_path provided.",
                "mode": "hot_cache_miss_no_apk",
                "cache_hit": False,
                "evicted_packages": [],
            }

        # Phase 3a: Evict LRU cached customer AUTs if active >= 15 OR free /data < 2048 MB
        evicted_packages: list[str] = []
        free_mb = self._probe_free_data_mb(serial, runner_fn=runner_fn)

        with self._lock:
            index = self._load_index()

        while True:
            other_entries = [
                (pkg, meta)
                for pkg, meta in index.items()
                if pkg != package_name
                and not is_protected_resident_package(pkg)
                and bool(meta.get("installed_by_daemon", False))
                and meta.get("evictable", True) is not False
                and not bool(meta.get("preexisting_resident", False))
            ]
            over_cap = len(other_entries) >= self.max_hot_cache_apps
            low_storage = free_mb is not None and free_mb < self.min_free_data_storage_mb
            if not other_entries or (not over_cap and not low_storage):
                break

            other_entries.sort(key=lambda item: str(item[1].get("last_used_at") or ""))
            evict_pkg, _ = other_entries[0]
            ev_ok, _ = self._uninstall_customer_package(serial, evict_pkg, runner_fn=runner_fn)
            del index[evict_pkg]
            evicted_packages.append(evict_pkg)
            if ev_ok and low_storage:
                free_mb = self._probe_free_data_mb(serial, runner_fn=runner_fn)

        if evicted_packages:
            with self._lock:
                self._save_index(index)

        # Phase 3b: Install APK via `adb install -r -g --fastdeploy` (+ incompatible signature recovery)
        allow_incompat = not is_protected_resident_package(package_name)
        install_res = self._install_customer_apk(
            serial,
            package_name,
            Path(apk_path),
            allow_incompatible_reinstall=allow_incompat,
            runner_fn=runner_fn,
        )
        if not install_res["ok"]:
            return {
                "ok": False,
                "reason_code": install_res["reason_code"],
                "error_message": install_res.get("error_message"),
                "mode": "install_failed",
                "cache_hit": False,
                "install_skipped": False,
                "evicted_packages": evicted_packages,
            }

        # Phase 3c: Auto-grant safe runtime permissions & revoke dangerous system permissions
        granted, revoked = _grant_safe_permissions_and_revoke_dangerous(
            serial, package_name, runtime_permissions=runtime_permissions, runner_fn=runner_fn
        )

        # Verify installed package metadata
        post_info = get_installed_package_info(serial, package_name, runner_fn=runner_fn)
        now_iso = _now_iso(self._clock_fn)
        with self._lock:
            index = self._load_index()
            index[package_name] = {
                "package_name": package_name,
                "version_code": post_info.get("version_code") or expected_version_code,
                "version_name": post_info.get("version_name"),
                "apk_sha256": verified_sha,
                "installed_by_daemon": True,
                "evictable": True,
                "preexisting_resident": False,
                "installed_at": now_iso,
                "last_used_at": now_iso,
                "hit_count": 0,
                "lifecycle_policy": policy,
            }
            self._save_index(index)
            active_count = len(index)

        return {
            "ok": True,
            "reason_code": "OK",
            "mode": "fresh_install",
            "protected_package": False,
            "cache_hit": False,
            "install_skipped": False,
            "fastdeploy_used": install_res["fastdeploy_used"],
            "incompatible_reinstall": install_res["incompatible_reinstall"],
            "observed_version_code": post_info.get("version_code"),
            "observed_version_name": post_info.get("version_name"),
            "apk_sha256": verified_sha,
            "evicted_packages": evicted_packages,
            "permissions_granted": granted,
            "dangerous_permissions_revoked": revoked,
            "active_hot_cache_count": active_count,
            "max_hot_cache_apps": self.max_hot_cache_apps,
        }

    def teardown_app_after_job(
        self,
        serial: str,
        package_name: str,
        *,
        lifecycle_policy: str = "patrol_hot_cache",
        authorized_packages: Optional[Iterable[str]] = None,
        runner_fn: Optional[RunnerFn] = None,
    ) -> dict[str, Any]:
        """
        Phase 7 Closed-Loop Teardown:
        - Protected resident packages: ONLY press Home; NEVER `pm clear` or `uninstall`!
        - Non-protected customer AUTs:
          * Always `am force-stop <pkg>` + `pm clear <pkg>` + clean `/sdcard/gt_*`.
          * `one_off_uninstall`: immediately `cmd package uninstall <pkg>` and verify `pm path` empty.
          * `patrol_hot_cache`: retain cleared binary in the 15-app hot cache.
        """
        policy = lifecycle_policy if lifecycle_policy in VALID_LIFECYCLE_POLICIES else "patrol_hot_cache"

        if is_protected_resident_package(package_name):
            safe_adb_exec(serial, "shell", "input", "keyevent", "3", timeout=5, runner_fn=runner_fn)
            return {
                "ok": True,
                "reason_code": "OK",
                "mode": "protected_resident_preserved",
                "protected_package": True,
                "data_cleared": False,
                "uninstalled": False,
                "uninstall_verified": False,
                "binary_retained_in_hot_cache": False,
            }

        if not is_valid_android_package(package_name):
            return {
                "ok": False,
                "reason_code": "INVALID_PACKAGE",
                "mode": "rejected",
                "data_cleared": False,
                "uninstalled": False,
                "uninstall_verified": False,
            }

        if authorized_packages is not None and package_name not in set(authorized_packages):
            return {
                "ok": False,
                "reason_code": "UNAUTHORIZED_PACKAGE",
                "mode": "rejected",
                "data_cleared": False,
                "uninstalled": False,
                "uninstall_verified": False,
            }

        # Always force-stop & clear data for isolated customer AUT
        safe_adb_exec(serial, "shell", "am", "force-stop", package_name, timeout=8, runner_fn=runner_fn)
        rc_clr, _, _ = safe_adb_exec(
            serial,
            "shell",
            "pm",
            "clear",
            package_name,
            timeout=10,
            runner_fn=runner_fn,
            allow_app_data_isolation=True,
            authorized_packages=[package_name],
        )
        safe_adb_exec(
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

        if policy == "one_off_uninstall":
            un_ok, un_reason = self._uninstall_customer_package(serial, package_name, runner_fn=runner_fn)
            with self._lock:
                index = self._load_index()
                if package_name in index:
                    del index[package_name]
                    self._save_index(index)
                active_count = len(index)
            return {
                "ok": un_ok,
                "reason_code": "OK" if un_ok else un_reason,
                "mode": "one_off_uninstalled",
                "protected_package": False,
                "data_cleared": rc_clr == 0,
                "uninstalled": un_ok,
                "uninstall_verified": un_ok,
                "binary_retained_in_hot_cache": False,
                "active_hot_cache_count": active_count,
            }

        # `patrol_hot_cache`: keep binary installed with cleared data & refresh LRU timestamp
        now_iso = _now_iso(self._clock_fn)
        with self._lock:
            index = self._load_index()
            if package_name in index:
                index[package_name]["last_used_at"] = now_iso
                index[package_name]["lifecycle_policy"] = "patrol_hot_cache"
                self._save_index(index)
            active_count = len(index)

        return {
            "ok": rc_clr == 0,
            "reason_code": "OK" if rc_clr == 0 else f"PM_CLEAR_FAILED:rc={rc_clr}",
            "mode": "patrol_hot_cache_retained",
            "protected_package": False,
            "data_cleared": rc_clr == 0,
            "uninstalled": False,
            "uninstall_verified": False,
            "binary_retained_in_hot_cache": True,
            "active_hot_cache_count": active_count,
        }

    def reconcile_on_device_packages(
        self,
        serial: str,
        runner_fn: Optional[RunnerFn] = None,
        *,
        allow_untracked_eviction: Optional[bool] = None,
    ) -> dict[str, Any]:
        """
        Startup Hot-Cache Reconciliation (BP-09a Hardened):
        - Runs `adb -s <serial> shell pm list packages -3` to list third-party packages on device.
        - Filters out `PROTECTED_RESIDENT_PACKAGES` and system/test tooling packages
          (`com.android.*`, `com.google.*`, `androidx.test.*`, `io.appium.*`, `com.github.uiautomator*`).
        - FAIL-CLOSED SAFETY: By default (`allow_untracked_eviction=False`), pre-existing untracked
          third-party apps on the device (such as personal banking/wallet/messaging apps) are recorded
          strictly as `installed_by_daemon=False, evictable=False, preexisting_resident=True` so LRU
          eviction can NEVER uninstall them! Existing contaminated startup-recovered entries with
          `apk_sha256=None` are also healed in place to `evictable=False`.
        - Only when `allow_untracked_eviction=True` (explicit dedicated wipe-safe lab mode) are
          untracked orphans marked evictable for `/data` reclamation.
        - Best-effort and fail-safe: never raises if the device is temporarily offline.
        """
        can_evict_untracked = (
            self.allow_untracked_eviction
            if allow_untracked_eviction is None
            else bool(allow_untracked_eviction)
        )
        rc, out, _ = safe_adb_exec(
            serial, "shell", "pm", "list", "packages", "-3", timeout=15, runner_fn=runner_fn
        )
        if rc != 0:
            with self._lock:
                tracked = len(self._load_index())
            reason = "adb_timeout" if rc == 124 else ("adb_missing" if rc == 127 else f"adb_error:rc={rc}")
            return {
                "ok": False,
                "reason": reason,
                "discovered_count": 0,
                "added_packages": [],
                "healed_packages": [],
                "skipped_protected": [],
                "total_tracked": tracked,
            }

        discovered: list[str] = []
        skipped_protected: list[str] = []
        seen: set[str] = set()
        for raw_line in (out or "").splitlines():
            line = raw_line.strip()
            if not line:
                continue
            pkg = line[len("package:"):].strip() if line.startswith("package:") else line
            if not pkg or pkg in seen or not is_valid_android_package(pkg):
                continue
            seen.add(pkg)
            if is_protected_resident_package(pkg) or any(
                pkg.startswith(prefix) for prefix in RECONCILE_EXCLUDED_TOOLING_PREFIXES
            ):
                skipped_protected.append(pkg)
                continue
            discovered.append(pkg)

        now_iso = _now_iso(self._clock_fn)
        added_packages: list[str] = []
        healed_packages: list[str] = []
        with self._lock:
            index = self._load_index()
            already_tracked = 0
            # Auto-heal previously contaminated startup-recovered entries when fail-closed safety is active
            if not can_evict_untracked:
                for existing_pkg, existing_meta in list(index.items()):
                    if (
                        existing_meta.get("recovered_on_startup") is True
                        and not existing_meta.get("apk_sha256")
                        and (
                            existing_meta.get("installed_by_daemon") is True
                            or existing_meta.get("evictable", True) is not False
                            or not existing_meta.get("preexisting_resident")
                        )
                    ):
                        existing_meta["installed_by_daemon"] = False
                        existing_meta["evictable"] = False
                        existing_meta["preexisting_resident"] = True
                        healed_packages.append(existing_pkg)

            for pkg in discovered:
                if pkg in index:
                    already_tracked += 1
                    continue
                index[pkg] = {
                    "package_name": pkg,
                    "version_code": None,
                    "version_name": None,
                    "apk_sha256": None,
                    "installed_by_daemon": bool(can_evict_untracked),
                    "evictable": bool(can_evict_untracked),
                    "preexisting_resident": not bool(can_evict_untracked),
                    "recovered_on_startup": True,
                    "recovered_at": now_iso,
                    "installed_at": now_iso,
                    "last_used_at": "1970-01-01T00:00:00Z",
                    "hit_count": 0,
                    "lifecycle_policy": "patrol_hot_cache" if can_evict_untracked else "preexisting_protected",
                }
                added_packages.append(pkg)
            if added_packages or healed_packages:
                self._save_index(index)
            total_tracked = len(index)

        return {
            "ok": True,
            "reason": "ok",
            "discovered_count": len(discovered),
            "added_packages": added_packages,
            "healed_packages": healed_packages,
            "skipped_protected": skipped_protected,
            "already_tracked_count": already_tracked,
            "total_tracked": total_tracked,
            "allow_untracked_eviction": can_evict_untracked,
        }

    def get_hot_cache_summary(self) -> dict[str, Any]:
        with self._lock:
            index = self._load_index()
            all_entries = sorted(
                index.values(),
                key=lambda e: str(e.get("last_used_at") or ""),
                reverse=True,
            )
            daemon_entries = [
                e
                for e in all_entries
                if bool(e.get("installed_by_daemon", False))
                and e.get("evictable", True) is not False
                and not bool(e.get("preexisting_resident", False))
            ]
            preexisting_count = len(all_entries) - len(daemon_entries)
            return {
                "active_count": len(daemon_entries),
                "preexisting_protected_count": preexisting_count,
                "max_hot_cache_apps": self.max_hot_cache_apps,
                "min_free_data_storage_mb": self.min_free_data_storage_mb,
                "protected_resident_exact": sorted(PROTECTED_RESIDENT_EXACT_PACKAGES),
                "protected_resident_prefixes": list(PROTECTED_RESIDENT_PREFIXES),
                "entries": daemon_entries,
            }
