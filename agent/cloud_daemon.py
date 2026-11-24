"""
agent/cloud_daemon.py — HMAC-SHA256 Signed Hardware Bridge Daemon (v11.0)
-------------------------------------------------------------------------
Reads WORKER_HMAC_SECRET strictly from `.env.agent` or OS environment variables
(zero hardcoded secrets in source code), syncs physical device heartbeats, and
executes leased closed-testing jobs from `https://totentung.tech`.
"""

from __future__ import annotations

import argparse
import hashlib
import hmac
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

from agent.adb_core import ensure_device_awake_and_portrait, get_device_telemetry
from agent.app_runner import run_closed_loop_patrol


ROOT_DIR = Path(__file__).resolve().parent.parent


def load_env_agent(env_path: Path) -> None:
    """Load key=value pairs from `.env.agent` if not already set in environment."""
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = val


def signed_worker_request(
    base_url: str,
    secret: str,
    method: str,
    path_with_query: str,
    payload: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Send an HMAC-SHA256 signed request matching `verifyWorkerRequest` in `src/worker.js`."""
    parsed_path = urllib.parse.urlsplit(path_with_query).path
    body_str = "" if method.upper() == "GET" else json.dumps(payload or {}, separators=(",", ":"))
    body_bytes = body_str.encode("utf-8")

    ts_sec = str(int(time.time()))
    body_hash = hashlib.sha256(body_bytes).hexdigest()
    canonical = f"{ts_sec}.{method.upper()}.{parsed_path}.{body_hash}"
    signature = hmac.new(secret.encode("utf-8"), canonical.encode("utf-8"), hashlib.sha256).hexdigest()

    url = base_url.rstrip("/") + path_with_query
    headers = {
        "Content-Type": "application/json",
        "User-Agent": "GOOtester-Hardware-Agent/11.0",
        "X-Worker-Timestamp": ts_sec,
        "X-Worker-Signature": signature,
    }

    req = urllib.request.Request(
        url,
        data=None if method.upper() == "GET" else body_bytes,
        headers=headers,
        method=method.upper(),
    )
    with urllib.request.urlopen(req, timeout=25) as resp:
        resp_body = resp.read().decode("utf-8")
        return json.loads(resp_body) if resp_body else {"ok": True}


def run_single_cycle(base_url: str, secret: str, serial: str) -> dict[str, Any]:
    """Send signed heartbeat and poll/execute one leased job if queued."""
    ensure_device_awake_and_portrait(serial)
    telemetry = get_device_telemetry(serial)
    if not telemetry.get("online"):
        return {"ok": False, "error": f"ADB device {serial} is offline or disconnected."}

    hb_resp = signed_worker_request(
        base_url,
        secret,
        "POST",
        "/api/worker/heartbeat",
        {
            "serial": serial,
            "model": telemetry["model"],
            "android_ver": telemetry["android_ver"],
            "battery": telemetry["battery"],
            "accounts": telemetry["accounts"],
        },
    )

    poll_resp = signed_worker_request(
        base_url,
        secret,
        "GET",
        f"/api/worker/poll?serial={urllib.parse.quote(serial)}",
    )
    job = poll_resp.get("job")
    if not job:
        return {"ok": True, "heartbeat": hb_resp, "job_executed": None, "accounts_count": len(telemetry["accounts"])}

    job_id = job["id"]
    camp_id = job["campaign_id"]
    pkg = job["app_package"]
    day_num = job.get("day_number", 1)
    target_email = job.get("target_email", "ALL_8_ACCOUNTS")
    action_type = job.get("action_type", "closed_loop_tour")

    print(f"[agent] Executing job #{job_id} -> {pkg} (Day {day_num}, {action_type})", flush=True)
    try:
        run_res = run_closed_loop_patrol(
            serial=serial,
            package_name=pkg,
            target_email=target_email,
            action_type=action_type,
        )
        comp_resp = signed_worker_request(
            base_url,
            secret,
            "POST",
            "/api/worker/complete",
            {
                "job_id": job_id,
                "campaign_id": camp_id,
                "day_number": day_num,
                "status": "completed",
                "ram_mb": run_res["ram_mb"],
                "jank_pct": run_res["jank_pct"],
                "crash_count": run_res["crash_count"],
                "anr_count": run_res["anr_count"],
                "proof_sha256": run_res["proof_sha256"],
                "result": run_res["result"],
            },
        )
        return {"ok": True, "heartbeat": hb_resp, "job_executed": job_id, "complete": comp_resp}
    except Exception as exc:
        signed_worker_request(
            base_url,
            secret,
            "POST",
            "/api/worker/complete",
            {
                "job_id": job_id,
                "campaign_id": camp_id,
                "day_number": day_num,
                "status": "failed",
                "error_message": str(exc)[:240],
                "result": {"error": str(exc)},
            },
        )
        return {"ok": False, "job_id": job_id, "error": str(exc)}


def main() -> int:
    load_env_agent(ROOT_DIR / ".env.agent")

    parser = argparse.ArgumentParser(description="GOOtester v11.0 Hardware Cloud Daemon")
    parser.add_argument("--once", action="store_true", help="Run one heartbeat + poll cycle and exit")
    parser.add_argument("--interval", type=int, default=25, help="Poll interval in seconds")
    args = parser.parse_args()

    secret = os.environ.get("WORKER_HMAC_SECRET", "").strip()
    base_url = os.environ.get("GOOTESTER_CLOUD_URL", "https://totentung.tech").strip()
    serial = os.environ.get("GOOTESTER_ADB_SERIAL", "cdaa0854").strip()

    if not secret:
        print("ERROR: WORKER_HMAC_SECRET is missing. Set it in .env.agent or environment.", file=sys.stderr)
        return 2

    if args.once:
        res = run_single_cycle(base_url, secret, serial)
        print(json.dumps(res, indent=2))
        return 0 if res.get("ok") else 1

    print(f"[agent] GOOtester v11.0 Hardware Daemon started -> {base_url} (ADB serial: {serial})", flush=True)
    while True:
        try:
            res = run_single_cycle(base_url, secret, serial)
            if res.get("job_executed"):
                print(f"[agent] Completed job #{res['job_executed']} -> proof synced.", flush=True)
        except urllib.error.HTTPError as http_err:
            err_body = http_err.read().decode("utf-8", errors="ignore")
            print(f"[agent] HTTP {http_err.code}: {err_body[:180]}", file=sys.stderr, flush=True)
        except Exception as exc:
            print(f"[agent] Cycle warning: {exc}", file=sys.stderr, flush=True)
        time.sleep(max(10, args.interval))


if __name__ == "__main__":
    raise SystemExit(main())
