# GOOtester V12-C — Release Rollout & Safe Rollback Runbook

> **Governance Notice**: No production deploy, remote D1 migration, PR merge, or real payment execution is authorized without explicit owner sign-off. Never roll back by dropping tables or deleting QA/legacy data.

---

## 1. Staged Feature-Flag Rollout Sequence (`03_CLOUD_AND_OPERATIONS.md`)

1. **Stage 1 — Local Isolated Verification**:
   - Run `npm run lint`, `npm run test:all` (V12-A + V12-C JS + Python suites), and isolated local SQLite migration/backup rehearsal (`node scripts/migrate_reconcile.mjs --local-sqlite <tmp.sqlite> --rehearse-backup-dir <tmp_dir>`).
   - Verify `0` PII/serial leaks and `C-001`..`C-030` evidence matrix.
2. **Stage 2 — Isolated Staging (`[env.staging]` only, owner-approved)**:
   - Take a verified D1 snapshot backup prior to applying `migrations/0005_v12c_hardware_qa_engine.sql`.
   - Deploy worker to `[env.staging]` with `qa_v12c_engine_enabled = '0'` initially, verify existing V12-A routes and `GET /api/admin/hardware-v12c/overview`, then set `qa_max_identities_limit` to `1` -> `2` -> `5` -> `20` progressively.
3. **Stage 3 — Authorized Single-Device Physical Pilot (`TINNO P780`)**:
   - Keep raw USB serial and opaque-ID -> local-account mapping strictly inside gitignored `.env.v12c.local` on the local bridge host.
   - Start with `qa_max_identities_limit = 1`, verify preflight health (battery >= 15%, thermal < 43°C), verify real app session matching, then step through `2`, `5`, and up to `20` ONLY for authorized, verified identities.
   - Stop immediately on account security prompts (`C-007`), unauthorized packages (`C-011`), unsafe thermal/battery conditions (`C-012`), or unverified sessions (`C-006`).
4. **Stage 4 — Owner Review Gate**:
   - Present redacted handoff report (`docs/v12c/HANDOFF.md`), test matrix (`docs/v12c/04_TEST_MATRIX_RESULTS.csv`), and physical pilot report (`docs/v12c/PHYSICAL_P780_PILOT_REPORT.md`) before any merge or production cutover.

---

## 2. Immediate Runtime Rollback (Zero Data Loss — `C-030`)

Use this procedure immediately if device instability, runaway retries, unexpected security prompts, or queue anomalies occur.

### Step 1: Disable V12-C Dispatch & Safely Drain/Cancel Active Jobs
Via the Super-Admin Portal (`Registered Devices & Queue` -> **Disable Engine (Safe Drain)** button, requiring Admin Step-Up + audit reason) OR via authenticated API:

```http
POST /api/admin/hardware-v12c/engine-toggle
Cookie: gootester_session=<admin_session>
Origin: <trusted_origin>
X-Admin-StepUp-Token: <fresh_stepup_token>
Content-Type: application/json

{
  "enabled": false,
  "drain_mode": "cancel_active",
  "reason": "Incident rollback: halt V12-C dispatch and drain active leases safely"
}
```

**Expected Immediate Effects (Verified by `C-030`):**
- Persists `system_settings(key='qa_v12c_engine_enabled', value='0')`.
- New `POST /api/app/qa-jobs` and `POST /api/admin/hardware-v12c/jobs` requests fail closed with HTTP `503 V12C_ENGINE_DISABLED`.
- `POST /api/worker/v2/poll` returns HTTP `200 { job: null, reason: "v12c_engine_disabled" }` — no new leases are handed out.
- Active `queued` / `leased` / `running` jobs transition to `status = 'canceled'`, `aggregate_outcome = 'cancelled'`, `last_error_code = 'ENGINE_DISABLED_ROLLBACK'`, `active_lease_hash = NULL`, `leased_until = NULL`, and `fencing_token = fencing_token + 1`.
- Any in-flight daemon attempting `/api/worker/v2/checkpoint`, `/v2/renew`, or `/v2/complete` with the old `fencing_token` receives HTTP `409 STALE_FENCING_TOKEN`.
- Pending/in-progress `qa_attempt_identities` (`planned`, `awaiting_identity`, `verified`, `running`) are marked `cancelled`, while **100% of completed `qa_runs`, completed `qa_attempt_identities`, `qa_case_results`, `qa_artifacts`, and legacy `job_queue` records remain preserved intact**.

*(Alternative: pass `"drain_mode": "drain_only"` to cancel only `queued` jobs while letting currently running leases finish or expire naturally.)*

### Step 2: Stop Local Hardware Bridge Daemon Gracefully
Send `SIGTERM` (`Ctrl-C` / `kill -TERM <pid>`) to the local Python daemon process. Pending completion entries in `GOOTESTER_STATE_DIR` remain sealed and redacted on disk.

### Step 3: Optional Worker Binary Rollback
Because migration `0005_v12c_hardware_qa_engine.sql` is **strictly additive** (new tables + nullable/defaulted additive columns on `qa_jobs` and `qa_artifacts`), rolling back the Cloudflare Worker bundle (`wrangler rollback --env staging`) is **100% schema-compatible** without dropping tables or losing any recorded QA data.

### Step 4: Verify Post-Rollback Integrity
1. Confirm `GET /api/admin/hardware-v12c/overview` reports `config.qa_v12c_engine_enabled === false` and `queue_summary.active_leased_count === 0`.
2. Confirm `audit_logs` contains the `admin.v12c_engine_toggled` entry with actor, request ID, reason, and preserved row counts.
3. Confirm human closed-testing tables (`testers`, `tester_assignments`, `tester_optin_events`, `human_tester_enrollments`) and payment records (`payment_orders`, `payment_fulfillments`, `campaign_entitlements`) remain completely unaffected.

---

## 3. Prohibited Rollback Actions
- **NEVER** run `DROP TABLE`, `TRUNCATE TABLE`, or `DELETE FROM qa_jobs / qa_runs / qa_attempt_identities / qa_case_results / qa_artifacts / job_queue` to roll back.
- **NEVER** overwrite `qa_runs.outcome` or `qa_runs.evidence_status` on historical attempts.
- **NEVER** wipe device data or remove Google accounts from the physical test device during rollback.
