"""
tests_py/test_v12d_wp4_daemon_yield_r2.py — V12-D WP-D4 Python Daemon Verification Suite
-----------------------------------------------------------------------------------------
Covers:
- Express Preemption Yield in `agent/cloud_daemon.py`: `L2_deep` honors `yield_for_express: true`
  by stopping after the current identity checkpoint, calling `/api/worker/v2/yield` cleanly,
  polling & completing `L0_express` immediately on the next cycle, and resuming `L2_deep` from `k+1`.
- Signed R2 Artifact Upload (`upload_redacted_artifact_v2`) & Verified R2 APK Fetch (`fetch_verified_apk_v2`).
Strictly offline & deterministic.
"""

from __future__ import annotations

import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from typing import Any

from agent.account_contract import ApprovedIdentity
from agent.apk_lifecycle import HostApkCache
from agent.cloud_daemon import (
    DaemonConfig,
    fetch_verified_apk_v2,
    run_v12c_daemon_cycle,
    upload_redacted_artifact_v2,
)
from agent.runner_v12c import LocalDeviceLeaseLock

SIM_SERIAL = "sim_p780_wp4_01"
SIM_PKG = "com.customer.wfqapp"


class TestWP4DaemonYieldAndR2Helpers(unittest.TestCase):
    def test_daemon_honors_yield_for_express_then_runs_express_then_resumes_l2(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            cfg = DaemonConfig(
                cloud_url="http://127.0.0.1:8787",
                device_id="dev_p780_wp4",
                device_secret="synthetic_v12d_wp4_device_secret_012345",
                adb_serial=SIM_SERIAL,
                state_dir=Path(td),
                authorized_packages=frozenset({SIM_PKG}),
            )

            # Simulated 3-cycle control plane:
            # Cycle 1: L2_deep leased (3 identities); after identity #1 checkpoint, server signals yield_for_express=True
            # Cycle 2: L0_express leased & completed
            # Cycle 3: L2_deep resumed with already_completed_identities=['qa_acct_01'], finishes 02 & 03
            cycle_state: dict[str, Any] = {
                "poll_idx": 0,
                "yield_calls": [],
                "complete_calls": [],
                "checkpoint_ids": [],
                "active_id": "qa_acct_01",
            }

            def fake_http(_m: str, url: str, _h: dict[str, str], body: bytes, _t: int) -> tuple[int, str]:
                payload = json.loads(body.decode("utf-8")) if body else {}
                if url.endswith("/heartbeat"):
                    return 200, json.dumps({"ok": True, "engine_enabled": True})
                if url.endswith("/poll"):
                    cycle_state["poll_idx"] += 1
                    idx = cycle_state["poll_idx"]
                    if idx == 1:
                        return 200, json.dumps({
                            "ok": True,
                            "job": {
                                "job_id": "job_l2_deep",
                                "campaign_id": "camp_1",
                                "release_id": "rel_1",
                                "app_package": SIM_PKG,
                                "operation_type": "sequential_identity_qa",
                                "queue_lane": "L2_deep",
                                "attempt_no": 1,
                                "fencing_token": 1,
                                "lease_token": "lease_l2_slice1",
                                "selection_mode": "explicit_list",
                                "requested_identities": ["qa_acct_01", "qa_acct_02", "qa_acct_03"],
                                "already_completed_identities": [],
                                "expected_version_code": 10,
                            },
                        })
                    if idx == 2:
                        return 200, json.dumps({
                            "ok": True,
                            "job": {
                                "job_id": "job_l0_express",
                                "campaign_id": "camp_1",
                                "release_id": "rel_1",
                                "app_package": SIM_PKG,
                                "operation_type": "sequential_identity_qa",
                                "queue_lane": "L0_express",
                                "attempt_no": 1,
                                "fencing_token": 1,
                                "lease_token": "lease_l0_fast",
                                "selection_mode": "single_identity",
                                "requested_identities": ["qa_acct_01"],
                                "already_completed_identities": [],
                                "expected_version_code": 10,
                            },
                        })
                    return 200, json.dumps({
                        "ok": True,
                        "job": {
                            "job_id": "job_l2_deep",
                            "campaign_id": "camp_1",
                            "release_id": "rel_1",
                            "app_package": SIM_PKG,
                            "operation_type": "sequential_identity_qa",
                            "queue_lane": "L2_deep",
                            "attempt_no": 2,
                            "fencing_token": 3,
                            "lease_token": "lease_l2_slice2",
                            "selection_mode": "explicit_list",
                            "requested_identities": ["qa_acct_01", "qa_acct_02", "qa_acct_03"],
                            "already_completed_identities": ["qa_acct_01"],
                            "expected_version_code": 10,
                        },
                    })
                if url.endswith("/renew"):
                    return 200, json.dumps({"ok": True, "job_status": "running", "yield_for_express": False})
                if url.endswith("/checkpoint"):
                    oid = payload["opaque_id"]
                    cycle_state["checkpoint_ids"].append((payload["job_id"], oid))
                    # Preempt L2_deep right after identity 1!
                    should_yield = payload["job_id"] == "job_l2_deep" and payload["attempt_no"] == 1 and oid == "qa_acct_01"
                    return 200, json.dumps({"ok": True, "yield_for_express": should_yield})
                if url.endswith("/yield"):
                    cycle_state["yield_calls"].append(payload)
                    return 200, json.dumps({"ok": True, "yielded": True, "job_status": "queued"})
                if url.endswith("/complete"):
                    cycle_state["complete_calls"].append(payload)
                    return 200, json.dumps({"ok": True, "status": "succeeded"})
                return 404, "{}"

            def fake_adb(cmd: list[str], _t: int) -> tuple[int, str, str]:
                if cmd[:3] == ["adb", "devices", "-l"]:
                    return 0, f"List of devices attached\n{SIM_SERIAL} device model:P780\n", ""
                sub = " ".join(cmd[3:])
                if sub == "get-state":
                    return 0, "device", ""
                if "ro.product.model" in sub:
                    return 0, "TINNO P780", ""
                if "ro.build.version.release" in sub:
                    return 0, "11", ""
                if "ro.build.version.sdk" in sub:
                    return 0, "30", ""
                if "dumpsys battery" in sub:
                    return 0, "  level: 85\n  temperature: 340", ""
                if "df -k /data" in sub:
                    return 0, "Filesystem 1K-blocks Used Available Use% Mounted on\n/dev/dm-0 90000000 10000000 80000000 11% /data", ""
                if "dumpsys connectivity" in sub:
                    return 0, "WIFI state: CONNECTED/CONNECTED VALIDATED", ""
                if "pm path" in sub:
                    return 0, f"package:/data/app/{SIM_PKG}/base.apk", ""
                if "dumpsys package" in sub:
                    return 0, "versionCode=10\nversionName=1.0.10", ""
                if "dumpsys window" in sub:
                    return 0, f"mCurrentFocus=Window{{1 u0 {SIM_PKG}/.MainActivity}}", ""
                if "pidof" in sub:
                    return 0, "8123", ""
                if "uiautomator dump" in sub:
                    return 0, "dumped", ""
                if "cat /sdcard/gootester_ui.xml" in sub:
                    return 0, f'<hierarchy><node package="{SIM_PKG}" content-desc="qa_identity:{cycle_state["active_id"]}" bounds="[0,0][200,100]" /></hierarchy>', ""
                if "dumpsys meminfo" in sub:
                    return 0, "TOTAL PSS: 90112", ""
                if "dumpsys gfxinfo" in sub:
                    return 0, "Total frames rendered: 60\nJanky frames: 1 (1.67%)", ""
                if "logcat -d -b crash" in sub:
                    return 0, "", ""
                if "logcat -d -t" in sub:
                    return 0, f"I ActivityManager: Displayed {SIM_PKG}", ""
                return 0, "Success", ""

            def sw(_s: str, _p: str, ident: ApprovedIdentity) -> tuple[bool, str]:
                cycle_state["active_id"] = ident.id
                return True, "ok"

            lock = LocalDeviceLeaseLock()
            # Cycle 1: L2_deep completes qa_acct_01 and yields cleanly for express!
            c1 = run_v12c_daemon_cycle(
                cfg,
                runner_fn=fake_adb,
                http_fn=fake_http,
                sleep_fn=lambda _s: None,
                identity_switch_fn=sw,
                lease_lock=lock,
            )
            self.assertTrue(c1["ok"])
            self.assertEqual(c1["stage"], "yielded_for_express")
            self.assertTrue(c1["yield_for_express"])
            self.assertEqual(len(cycle_state["yield_calls"]), 1)
            self.assertEqual(len(cycle_state["complete_calls"]), 0)

            # Cycle 2: L0_express runs and completes immediately!
            c2 = run_v12c_daemon_cycle(
                cfg,
                runner_fn=fake_adb,
                http_fn=fake_http,
                sleep_fn=lambda _s: None,
                identity_switch_fn=sw,
                lease_lock=lock,
            )
            self.assertTrue(c2["ok"])
            self.assertEqual(c2["stage"], "completed")
            self.assertEqual(c2["job_executed"], "job_l0_express")

            # Cycle 3: L2_deep resumes from qa_acct_02 & qa_acct_03 without duplicating qa_acct_01!
            c3 = run_v12c_daemon_cycle(
                cfg,
                runner_fn=fake_adb,
                http_fn=fake_http,
                sleep_fn=lambda _s: None,
                identity_switch_fn=sw,
                lease_lock=lock,
            )
            self.assertTrue(c3["ok"])
            self.assertEqual(c3["stage"], "completed")
            self.assertEqual(c3["job_executed"], "job_l2_deep")
            self.assertEqual(
                cycle_state["checkpoint_ids"],
                [
                    ("job_l2_deep", "qa_acct_01"),
                    ("job_l0_express", "qa_acct_01"),
                    ("job_l2_deep", "qa_acct_02"),
                    ("job_l2_deep", "qa_acct_03"),
                ],
            )

    def test_signed_r2_artifact_upload_and_verified_apk_fetch_helpers(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            cfg = DaemonConfig(
                cloud_url="http://127.0.0.1:8787",
                device_id="dev_p780_wp4",
                device_secret="synthetic_v12d_wp4_device_secret_012345",
                adb_serial=SIM_SERIAL,
                state_dir=Path(td),
            )
            apk_bytes = b"PK\x03\x04SYNTHETIC_VERIFIED_APK_FROM_R2"
            apk_sha = hashlib.sha256(apk_bytes).hexdigest()
            uploaded_payloads: list[dict[str, Any]] = []

            def fake_http(method: str, url: str, _h: dict[str, str], body: bytes, _t: int) -> tuple[int, str]:
                if url.endswith("/artifacts/upload"):
                    uploaded_payloads.append(json.loads(body.decode("utf-8")))
                    return 201, json.dumps({
                        "ok": True,
                        "storage_backend": "r2_object",
                        "r2_object_key": "job_1/1/art_1",
                    })
                if url.endswith("/apk/fetch-meta"):
                    return 200, json.dumps({
                        "ok": True,
                        "apk_sha256": apk_sha,
                        "version_code": 15,
                        "download_path": "/api/worker/v2/apk/download?release_id=rel_15",
                    })
                if "/apk/download" in url and method == "GET":
                    return 200, apk_bytes.decode("latin1")
                return 404, "{}"

            # 1. Refuses unredacted upload fail-closed
            bad = upload_redacted_artifact_v2(
                cfg,
                job_id="job_1",
                attempt_no=1,
                fencing_token=1,
                lease_token="lease_1",
                kind="screenshot",
                content_bytes=b"PNGDATA",
                redacted=False,
                http_fn=fake_http,
            )
            self.assertFalse(bad["ok"])
            self.assertEqual(bad["reason_code"], "UNREDACTED_ARTIFACT_FORBIDDEN")

            # 2. Uploads redacted artifact with exact SHA-256
            up = upload_redacted_artifact_v2(
                cfg,
                job_id="job_1",
                attempt_no=1,
                fencing_token=1,
                lease_token="lease_1",
                kind="screenshot",
                content_bytes=b"PNGDATA_REDACTED",
                content_type="image/png",
                redacted=True,
                http_fn=fake_http,
            )
            self.assertTrue(up["ok"])
            self.assertEqual(uploaded_payloads[0]["sha256"], hashlib.sha256(b"PNGDATA_REDACTED").hexdigest())

            # 3. Fetches & verifies APK into HostApkCache via signed fetch-meta + download
            cache = HostApkCache(Path(td) / "apk_cache")
            acq = fetch_verified_apk_v2(
                cfg,
                cache,
                package_name=SIM_PKG,
                release_id="rel_15",
                expected_apk_sha256=apk_sha,
                http_fn=fake_http,
            )
            self.assertTrue(acq["ok"])
            self.assertEqual(acq["sha256"], apk_sha)
            self.assertTrue(Path(acq["apk_path"]).exists())


if __name__ == "__main__":
    unittest.main()
