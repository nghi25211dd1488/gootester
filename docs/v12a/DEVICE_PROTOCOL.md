# GOOtester V12-A Revision 2 — Signed Hardware Worker Protocol v2 (`docs/v12a/DEVICE_PROTOCOL.md`)

## 1. Scope & Boundary (`INV-05`, `INV-07`, `INV-08`, `INV-09`)
- Hardware automation (`agent/adb_core.py`, `agent/app_runner.py`, `agent/cloud_daemon.py` <-> `src/lib/hardware_queue.js`) is strictly an **optional operational Android QA tool**.
- Automated QA runs NEVER enroll Google accounts, NEVER simulate human closed testers, NEVER increment human tester counts, and NEVER advance Google Play 14-day eligibility.
- Legacy v1 endpoints (`/api/worker/poll`, `/api/worker/complete`, `/api/worker/heartbeat`) are permanently retired with HTTP `426 LEGACY_PROTOCOL_DISABLED` (`Q09`).

---

## 2. Canonical Request Signing (`JS <-> Python Byte-for-Byte Contract`, `JOB-06`, `Q04`)
All endpoints under `/api/worker/v2/*` (`heartbeat`, `poll`, `renew`, `complete`) require `POST` (TLS enforced on `staging` and `production`), body cap `262144` bytes (`256 KiB`), and headers:
- `X-Worker-Protocol: v2`
- `X-Worker-Device-Id: <device_id>` (regex `^[a-zA-Z0-9_-]{3,64}$`)
- `X-Worker-Timestamp: <unix_epoch_seconds>` (max clock skew `±60s`)
- `X-Worker-Nonce: <opaque_nonce>` (regex `^[a-zA-Z0-9_-]{8,128}$`, atomic single-use `UNIQUE(device_id, nonce)` in `worker_nonces`, TTL `300s`)
- `X-Worker-Signature: <hex_lowercase_hmac_sha256>`

### Canonical Preimage (UTF-8, `\n`-delimited)
```text
v2
<device_id>
<timestamp_sec>
<nonce>
<UPPERCASE_HTTP_METHOD>
<exact_pathname>
<rfc3986_utf8_sorted_query_string>
<lowercase_hex_sha256_of_raw_body_bytes>
```
- Per-device secret is retrieved from `WORKER_DEVICE_KEYS_JSON[device_id]` and verified against the salted hash in `registered_devices.secret_hash` + `status = 'active'` + `owner_approved = 1`. Zero shared fallback secret exists.
- Verified cross-language in `test/wp4_wp5_evidence_queue.test.mjs` and `tests_py/test_hardware_agent.py`.

---

## 3. Atomic Queue Lease, Renewal & Bound Completion (`JOB-01`..`JOB-14`)
1. **Heartbeat (`POST /api/worker/v2/heartbeat`):** Rejects PII keys (`accounts`, `google_accounts`, `emails`). Updates `observed_model`, `observed_android_ver`, `capabilities_json`, `last_heartbeat_at`.
2. **Atomic Poll (`POST /api/worker/v2/poll`):** Enforces max `1` active lease per device; claims one eligible queued job via conditional `UPDATE qa_jobs ... WHERE id = ? AND status = 'queued'` (`changes === 1`), mints one-time `lease_token` (stored only as `SHA-256` hash), increments `attempt_no`, sets `leased_until` (`300s` default). Under 20 parallel polls, exactly 1 device wins (`JOB-01`).
3. **Bounded Renew (`POST /api/worker/v2/renew`):** Verifies matching `device_id`, `attempt_no`, `lease_token` hash, unexpired lease, and hard `max_runtime` ceiling (`900s` from `lease_started_at`).
4. **Bound Idempotent Completion (`POST /api/worker/v2/complete`):**
   - Verifies active non-expired lease + exact `(job_id, device_id, campaign_id, release_id, attempt_no, lease_token)`.
   - Validates observed package & version against expected immutable `app_releases` record (`INV-07`).
   - Enforces nullable metrics (`value: null` for `not_measured`/`parse_error`/`timeout`/`unsupported`; true `0` preserved only when `status === 'measured'`, `INV-08`).
   - Same attempt + identical normalized payload digest returns idempotent receipt (`JOB-11`); conflicting digest returns `409 STALE_OR_CONFLICTING_COMPLETION` without overwriting (`JOB-12`).
5. **Watchdog & Dead-Letter (`JOB-13`):** Reclaims expired leases with bounded exponential backoff (`30s..900s`) up to `max_attempts` (`3`), then transitions honestly to `dead_letter` with `MAX_ATTEMPTS_EXHAUSTED` (zero synthetic hot-spare completion).

---

## 4. Physical Smoke Boundary (`H07`, `QA-11`)
All local/CI hardware tests run deterministic fake-ADB subprocess fixtures (`tests_py/test_hardware_agent.py`, `17/17 PASS`). Physical Android device smoke testing remains explicitly `BLOCKED` pending owner authorization of dedicated test hardware and app scope (`O06`).
