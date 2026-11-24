# GOOtester V12-A Revision 2 — Safe Rollback & Recovery Runbook (`docs/v12a/ROLLBACK_RUNBOOK.md`)

> **CRITICAL SAFETY RULE (`10_OPERATIONS_AND_RELEASE.md`):** NEVER redeploy vulnerable V11 (`1ad9e91`) with unsafe write endpoints enabled, and NEVER execute destructive `DROP TABLE` down-migrations on production!

---

## 1. Compatibility Matrix

| Scenario | Behavior | Safe Action |
|---|---|---|
| **V12-A Rev 2 Worker + `0001`–`0003` Schema** | Full Rev 2 functionality | Normal target state |
| **V12-A Rev 2 Worker + Feature Kill-Switches** | Disables risky mutations (`SALES_ENABLED=false`, `CAMPAIGN_LAUNCH_ENABLED=false`, `PAYMENT_FULFILLMENT_PAUSED=true`, `HARDWARE_DISPATCH_ENABLED=false`) while preserving customer read-only access, support intake, and durable webhook inbox | **Preferred immediate containment (zero data loss)** |
| **Additive `0003` Schema Retained After Code Hotfix** | All `0002`/`0003` tables & columns are strictly additive and nullable/defaulted | Retain schema; ship forward fix rather than dropping tables |
| **Vulnerable V11 (`1ad9e91`) Redeploy** | Re-exposes P0-01..P0-07 (pre-hijack, stored XSS, payment race, fake Day 1) | **FORBIDDEN** |

---

## 2. Immediate Containment Sequence (Zero-Loss First Response)
1. **Pause Affected Writes via Runtime Flags:**
   - Payment anomaly -> set `PAYMENT_FULFILLMENT_PAUSED=true` (signed webhooks still record durably to `payment_events` and return retry-safe `503`).
   - Capacity shortfall -> set `SALES_ENABLED=false` (existing paid orders & support remain accessible).
   - Queue/device fault -> set `HARDWARE_DISPATCH_ENABLED=false` (human testing stream stays unaffected).
2. **Preserve Forensic State:** Do not delete `payment_events`, `audit_logs`, `qa_runs`, `tester_optin_events`, or `legacy_quarantine`.
3. **Reconcile External Effects Before Any Restore:** If any external Dodo payment/refund occurred after deployment, restoring D1 to a pre-deploy bookmark would erase settled order records; ALWAYS reconcile against Dodo authoritative payment records before and after any recovery action.

---

## 3. Isolated Backup & Restore Rehearsal Evidence (`D06`, `DATA-09`)
- Local SQLite backup/restore parity is automated and verified in `test/wp1_migrations.test.mjs` and `test/wp_v12a_r2_human_migration.test.mjs` (exact table row counts, `PRAGMA foreign_key_check = []`, canonical sorted digests before/after backup & restore).
- Remote Cloudflare D1 Time Travel restore rehearsal in isolated staging remains `BLOCKED` (`OPS-05` / `C04`) until owner provisions `[env.staging]`. No unmeasured RTO/RPO SLA is claimed.
