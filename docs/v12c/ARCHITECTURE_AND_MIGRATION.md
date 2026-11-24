# GOOtester V12-C — Architecture & Non-Destructive Migration Mapping

- **Branch**: `feat/v12c-hardware-qa-engine`
- **Base Ancestor (V12-A Rev 2)**: `e0c501e7903f1c5aeaac394b0b827732feb79336`
- **Production `main` (Untouched)**: `1ad9e911dbf014e109465f1928dd8d62cb9b1467`
- **Scope**: Sequential automated physical-device QA engine supporting 1–20 operator-approved opaque test identities (`TINNO P780` target class) with strict separation from human closed-testing counts and Google Play eligibility.

---

## 1. Domain Separation & Non-Inflation Guarantees

V12-C explicitly distinguishes five entities that legacy V11 (`1ad9e911`) conflated:

1. **Android Device** (`registered_devices.device_id` + `device_health_events`): Authenticated via per-device Protocol v2 HMAC-SHA256 (`WORKER_DEVICE_KEYS_JSON` + salted `secret_hash`). Raw USB serials are kept strictly local to the host agent (`.env.v12c.local`, gitignored) and never stored in D1 or reports.
2. **OS Profile / Google Play Identity**: Local device state only; never scraped into cloud heartbeats (`DISALLOWED_HEARTBEAT_PII_FIELDS`) and never assumed to equal the target app's authenticated user session.
3. **Approved Opaque QA Identity** (`qa_approved_identities.opaque_id`): Operator-approved opaque labels (`qa_acct_01`..`qa_acct_20`). DB-level `CHECK(instr(opaque_id, '@') = 0 AND instr(display_label, '@') = 0)` plus API validation reject Google emails, passwords, cookies, and tokens.
4. **Verified App Login Session** (`qa_attempt_identities.session_verified`): Independent session verification tied to the target application and current run. Unverified sessions cannot record identity-specific `completed` status (`422 UNVERIFIED_IDENTITY_COMPLETION`); if `allow_anonymous_smoke = 1`, unverified smoke runs are tracked separately under `anonymous_smoke` and excluded from verified identity counts.
5. **Real Consented Human Tester** (`testers`, `tester_assignments`, `tester_optin_events`, `human_tester_enrollments`, `google_outcomes`): Strictly isolated (`C-025`). V12-C modules (`src/lib/hardware_v12c.js`, `src/lib/hardware_queue.js`) contain **zero** writes to any human-tester table or `campaigns.testers_opted_in` / `campaigns.testers_assigned`.

---

## 2. Schema Mapping (`migrations/0005_v12c_hardware_qa_engine.sql`)

Numbered **`0005`** with non-colliding table names so it composes cleanly alongside both **V12-A (`0001`–`0003`)** and **V12-B (`0004`)**.

| Spec Logical Entity (`03_CLOUD_AND_OPERATIONS.md`) | D1 Physical Table / Columns | Key Constraints & Invariants |
|---|---|---|
| `qa_job` | Existing `qa_jobs` + additive V12-C columns (`selection_mode`, `requested_identities_json`, `max_identities_limit`, `test_suite_version`, `deadline_at`, `fencing_token`, `aggregate_outcome`, `paused_at`, `paused_reason`, `allow_anonymous_smoke`, `identity_counts_json`, `excluded_identities_count`) | Reuses V12-A `qa_jobs` without recreating or dropping rows (`C-029`). `max_identities_limit CHECK (1..20)`. `fencing_token >= 0` monotonic. |
| Approved Identity Inventory | `qa_approved_identities` | `UNIQUE(device_id, opaque_id)`, `CHECK(instr(opaque_id, '@') = 0)`, status `('enabled','disabled','revoked')`. |
| `qa_attempt` / `qa_identity_result` | `qa_attempt_identities` | `UNIQUE(job_id, attempt_no, opaque_id)`, lifecycle `('planned','awaiting_identity','verified','running','completed','failed','skipped','blocked','cancelled')`, preserves prior attempts for audit & `C-019` crash resume. |
| `qa_case_result` | `qa_case_results` | `UNIQUE(attempt_identity_id, case_id)`, distinct outcomes `('passed','assertion_failed','app_crash','anr','infra_failure','timeout','blocked','skipped')`, nullable `duration_ms` & redacted `metrics_json`. |
| `evidence_artifact` | Existing `qa_artifacts` + additive columns (`artifact_status`, `expected_sha256`, `case_id`, `opaque_id`, `retention_days`, `source`) | Explicit `artifact_status IN ('present','missing','hash_mismatch','redacted_excluded')` (`C-022`, `C-023`, `C-024`). |
| `device_health_event` | `device_health_events` | `connection_state IN ('ready','offline','unauthorized','disconnected')`; nullable `battery_pct`, `thermal_c`, `free_storage_mb`, `connectivity`, `unsafe_halt_reason` (never defaults missing values to `0`, `C-015`). |
| Operator Runtime Config | Existing `system_settings` keys `qa_max_identities_limit` (default `20`, range `1..20`) and `qa_v12c_engine_enabled` (default `'1'` / rollback `'0'`) | Read with safe runtime defaults when absent so migration DDL does not mutate existing `system_settings` snapshots (`D02` checksum invariance). |

---

## 3. Concurrency, Monotonic Fencing & Checkpoint Recovery

1. **Single Active Lease per Physical Device (`C-010`)**:
   - `POST /api/worker/v2/poll` executes a single atomic conditional `UPDATE qa_jobs ... WHERE status = 'queued' AND paused_at IS NULL AND attempt_no = ? AND (SELECT COUNT(*) FROM qa_jobs active_j WHERE active_j.assigned_device_id = ? AND active_j.id <> qa_jobs.id AND active_j.status IN ('leased','running','evidence_validation') AND julianday(active_j.leased_until) > julianday(?)) < 1`.
   - Every lease claim atomically increments `fencing_token = COALESCE(fencing_token, 0) + 1` and stores only `SHA-256(lease_token)` in `active_lease_hash`.
2. **Stale Write Rejection (`C-018`)**:
   - Lease expiry reclamation (`runQueueWatchdog`), operator `pause`/`cancel`, and engine disable (`C-030`) all increment `fencing_token` and clear `active_lease_hash`/`leased_until`.
   - Any late worker calling `/api/worker/v2/checkpoint`, `/api/worker/v2/renew`, or `/api/worker/v2/complete` with an outdated `fencing_token` receives HTTP `409 STALE_FENCING_TOKEN` without mutating newer attempts.
3. **Durable Per-Identity Checkpointing (`C-019`)**:
   - `POST /api/worker/v2/checkpoint` persists each completed/blocked/failed identity and its case results immediately after execution.
   - If the daemon crashes and a new attempt claims the job, `/api/worker/v2/poll` returns `already_completed_identities` and `remaining_identities` plus `require_fresh_verification: true`.
   - Prior attempts stay immutable for audit, and final job aggregation deduplicates verified completions across attempts so completed work is never double-counted or re-executed.
4. **Idempotent Completion & Artifact Integrity (`C-017`, `C-023`, `C-024`)**:
   - Duplicate `/api/worker/v2/complete` calls with matching `(job_id, attempt_no, manifest_sha256, outcome, metrics)` return `200 { idempotent_replay: true }` with one logical `qa_runs` record.
   - Missing artifacts (`status: 'missing'`) are stored with `artifact_status = 'missing'` and mark `qa_runs.evidence_status = 'rejected'` (`ARTIFACT_MISSING`).
   - Artifact digest mismatches (`expected_sha256 !== sha256`, `digest_verified === false`, or server-recomputed SHA-256 mismatch) are stored with `artifact_status = 'hash_mismatch'` and mark `qa_runs.evidence_status = 'rejected'` (`ARTIFACT_DIGEST_MISMATCH`).

---

## 4. API Surface Summary

### Customer Endpoints (Session Cookie + CSRF + Email Verified + Strict Tenant Authz)
- `GET /api/app/qa-jobs` — List caller-owned QA jobs (`qa_category: "automated_device_qa"`, `counts_toward_human_testers: false`).
- `POST /api/app/qa-jobs` — Enqueue V12-C QA job with account scope validation (`C-001`–`C-005`), package allowlist (`C-011`), and forbidden operation guard (`C-016`).
- `GET /api/app/qa-jobs/:id` — Owner-only job detail (cross-tenant access denied `403 FORBIDDEN`, `C-027`).

### Worker Protocol v2 Endpoints (Per-Device HMAC-SHA256 + 60s Timestamp + Atomic Nonce)
- `POST /api/worker/v2/heartbeat` — Records observed model/OS/capabilities + optional `device_health_events`; rejects account/email/secret fields.
- `POST /api/worker/v2/poll` — Atomic single-lease claim with `fencing_token`, identity scope, `already_completed_identities`, and `remaining_identities`.
- `POST /api/worker/v2/renew` — Bounded lease renewal validating `fencing_token` within `WORKER_MAX_RUNTIME_SEC` (900s).
- `POST /api/worker/v2/checkpoint` — Durable per-identity & per-case checkpoint with strict `fencing_token` & session-verification enforcement.
- `POST /api/worker/v2/complete` — Bound atomic completion with artifact integrity checks, aggregate outcome derivation (`complete`/`partial`/`failed`/`blocked`/`cancelled`), and idempotent replay.

### Admin Monitoring & Control Endpoints (Admin RBAC + CSRF + Step-Up + Audit Log)
- `GET /api/admin/hardware-v12c/overview` — Live device health telemetry, queue depth, approved opaque identities, jobs with identity counters, per-case outcomes, artifacts, and runtime config.
- `POST /api/admin/hardware-v12c/identities` — Upsert/enable/disable/revoke opaque QA identities (rejects `@`/PII).
- `POST /api/admin/hardware-v12c/config` — Update `qa_max_identities_limit` (`1..20`).
- `POST /api/admin/hardware-v12c/engine-toggle` — Safe rollback toggle (`qa_v12c_engine_enabled`).
- `POST /api/admin/hardware-v12c/jobs` — Operator-initiated V12-C QA job creation.
- `POST /api/admin/hardware-v12c/jobs/:id/action` — `pause`, `resume`, `cancel`, or `retry_eligible` (blocks auto-retry of `security_challenge_blocked` / policy/assertion failures).

---

## 5. Non-Destructive Migration Reconciliation (`C-029`)

`scripts/migrate_reconcile.mjs` applies `0001` -> `0002` -> `0003` -> `0005` sequentially with:
- Pre-execution destructive DDL scanning (blocks `DROP TABLE`, `DROP DATABASE`, `TRUNCATE TABLE`).
- Mid-migration interruption recovery (idempotently skips already-added columns on retry).
- Reconciliation of pre-existing terminal `qa_jobs` rows (`succeeded` -> `complete`, `failed`/`dead_letter` -> `failed`, `canceled` -> `cancelled`, `inconclusive` -> `partial`) without deleting or mutating `qa_runs`, `qa_artifacts`, `job_queue`, or any legacy table counts/checksums.
