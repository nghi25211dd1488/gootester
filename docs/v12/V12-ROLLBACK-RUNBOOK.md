# GOOtester V12 — Rollback, Maintenance Containment & Recovery Runbook

> **CORE SAFETY RULE:** Rollback must **NEVER** restore unsafe V11 `verified` fabrication paths (`P0-04`, `P0-06`), unverified email sessions (`P0-01`), unescaped XSS sinks (`P0-02`), or permissive payment metadata bypasses (`P0-03`). If a V12 regression cannot be fixed cleanly via compatible revert without reviving a P0 vulnerability, enter **maintenance / read-only containment** and **forward-fix**.

---

## 1. Rollback Triggers
Initiate containment and evaluate rollback or forward-fix immediately if any of the following occur post-deploy:
- Unhandled `5xx` rate > 1% on core auth/dashboard/webhook routes or persistent `503 RATE_LIMITER_UNAVAILABLE`.
- Dodo webhook signature rejections on valid provider events (`400 INVALID_WEBHOOK_SIGNATURE`) or unexpected surge in `review_required` orders.
- Legitimate OAuth callbacks failing PKCE/state validation (`INVALID_OAUTH_STATE`) due to redirect URI or cookie misconfiguration.
- Hardware daemon Protocol `v2` signature/clock skew failures halting authorized QA queues.
- Any evidence integrity anomaly or cross-tenant authorization discrepancy.

---

## 2. Immediate Containment (Pause Writes Without Data Loss)
Before reverting application code or modifying schema:
1. **Pause new paid checkouts & automated job dispatch:**
   - Remove/rotate temporary checkout eligibility or enable a maintenance/read-only Worker route rule so no new paid orders or QA runs mutate state during diagnosis.
   - Stop active hardware daemon processes (`SIGTERM`) — V12 `PendingCompletionStore` preserves any completed local run safely on disk without fabricating data.
2. **Preserve all forensic & financial tables intact:**
   - NEVER drop or truncate `payment_orders`, `payment_events`, `payment_fulfillments`, `campaign_entitlements`, `credit_ledger`, `qa_runs`, `qa_artifacts`, `audit_logs`, or `legacy_quarantine`.

---

## 3. Application Rollback Strategy (Compatibility Matrix)

Because V12 migrations (`0001` & `0002`) are strictly **additive** (no legacy columns or tables dropped):
- **Preferred Path — Forward-Fix on V12:** Patch the regression on a fix branch, verify `npm run test:all` + CI green, and deploy the patched V12 build. This preserves all P0 security fixes (`P0-01`..`P0-07`).
- **Compatible V12-to-Previous-V12 Release Rollback:** If rolling back from `V12.x` to a prior verified `V12.y` Cloudflare Workers deployment:
  ```bash
  # Inspect recent Cloudflare Worker deployments (owner-executed)
  npx wrangler deployments list --env staging
  # Roll back Worker script only (keeps additive D1 schema & all payment/event/evidence rows intact)
  npx wrangler rollback <PREVIOUS_V12_DEPLOYMENT_ID> --env staging
  ```
- **Prohibited Path — Reverting to V11 (`1ad9e91`):**
  - **DO NOT** revert to V11 `1ad9e91` while public traffic is open! V11 contains 7 Critical P0 vulnerabilities (pre-hijack OAuth auto-link, admin XSS, permissive Dodo fulfillment, fake Day-1 verified telemetry, raw session tokens).
  - If V12 cannot stay online, keep the service in read-only maintenance mode until a patched V12 build passes CI.

---

## 4. Database Recovery & Isolated Backup Restoration

> **CRITICAL:** NEVER blindly overwrite a live D1 database with a pre-migration backup if post-migration payments, webhooks, or QA runs occurred — doing so would destroy real financial transactions!

### Rehearsed Isolated Restore & Reconciliation Procedure (`D06`)
1. Verify backup file integrity against its recorded SHA-256 checksum:
   ```bash
   shasum -a 256 -c ./backups/staging-pre-v12.sql.sha256
   ```
2. Restore the backup into a **strictly isolated** database (local SQLite or temporary staging D1 clone) — NEVER the live target:
   ```bash
   node scripts/migrate_reconcile.mjs \
     --local-sqlite ./tmp-isolated-recovery.sqlite \
     --rehearse-backup-dir ./tmp-recovery-verify
   ```
3. Export post-cutover `payment_orders`, `payment_events`, `payment_fulfillments`, `credit_ledger`, and `audit_logs` from the current database and reconcile against Dodo Payments API truth before applying any targeted forward-fix SQL.
4. Re-verify `PRAGMA integrity_check;`, `PRAGMA foreign_key_check;`, and `getPaymentDiscrepancyReport(env)` before reopening paid checkout.

---

## 5. Proposed RPO / RTO Targets & Escalation Ownership
*(Proposed targets pending owner validation against Cloudflare D1 Time Travel & operational staffing)*
- **Proposed RPO (Recovery Point Objective):** <= 5 minutes (Cloudflare D1 Time Travel point-in-time recovery + pre-deploy SQL snapshot).
- **Proposed RTO (Recovery Time Objective):** <= 15 minutes for containment/maintenance gate; <= 60 minutes for forward-fix deploy or isolated DB reconciliation.
- **Decision Maker & Escalation Owner:** Repository / Infrastructure Owner (`hello-tako`).

---

## 6. Local Rehearsal Evidence Reference
Isolated backup creation, SHA-256 verification, tamper rejection, restore verification, and count/checksum/currency parity were rehearsed deterministically in:
- `test/wp1_migrations.test.mjs` (`D06`)
- `docs/v12/evidence/migration-reconciliation-rehearsal.json` (`backup_restore_rehearsal.rehearsal_ok: true`)
