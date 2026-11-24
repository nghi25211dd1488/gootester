# GOOtester V12-A Revision 2 — Migration & Reconciliation Report (`MIGRATION_REPORT.md`)

- **Reconciler:** `scripts/migrate_reconcile.mjs` (versioned migration tracker `schema_migrations`, SHA-256 checksum enforcement, non-destructive additive DDL + idempotent backfill)
- **Preflight Inspector:** `contracts/preflight_legacy.sql` (read-only preflight anomaly detection for legacy V11 databases)
- **Local Rehearsal Result:** **PASS** (`wp1_migrations.test.mjs` `5/5`, `wp_v12a_r2_human_migration.test.mjs` `Rev2-T01` PASS)
- **Isolated Staging / Production Copy Rehearsal (`C04` / `OPS-05`):** **BLOCKED** — awaiting owner-provisioned isolated staging D1 binding and non-production snapshot copy (`O08`). No remote/production D1 commands were executed.

## 1. Local Rehearsal Coverage (Executed on Real `node:sqlite` with `PRAGMA foreign_keys = ON`)

| Check | Suite & Test | Result |
|---|---|---|
| Fresh empty DB applies `0001` -> `0002` -> `0003` cleanly (`DATA-01`, `D01`) | `wp1_migrations.test.mjs` (`D01`), `wp_v12a_r2_human_migration.test.mjs` (`Rev2-T01`) | **PASS** |
| Zero destructive `DROP TABLE` / `TRUNCATE TABLE` across `migrations/` and `schema.sql` (`D01`) | `scripts/lint_and_scan.mjs`, `wp1_migrations.test.mjs` (`D01`) | **PASS** |
| Populated V11 legacy DB preserves all users, campaigns, paid totals & row counts (`DATA-02`, `DATA-08`, `D02`) | `wp1_migrations.test.mjs` (`D02 & D03`) | **PASS** |
| Legacy duplicate payment IDs & orphan references quarantined without deletion (`DATA-03`, `D03`) | `wp1_migrations.test.mjs` (`D02 & D03`), `Rev2-T01` | **PASS** |
| Legacy `verified` flags & fake fleet profiles tagged `legacy_unverified`, never promoted (`DATA-04`) | `wp1_migrations.test.mjs` (`D02 & D03`), `Rev2-T01` | **PASS** |
| Interrupted mid-migration DDL & mid-backfill rollback recovery + full rerun idempotency (`DATA-05`, `DATA-06`, `D04`) | `wp1_migrations.test.mjs` (`D04`) | **PASS** |
| Altered migration checksum rejected (`D04`) | `wp1_migrations.test.mjs` (`D04`) | **PASS** |
| Foreign keys, `CHECK`, and `UNIQUE` constraints enforced (`DATA-07`, `D05`) | `wp1_migrations.test.mjs` (`D05`), `Rev2-T01` | **PASS** |
| Isolated backup SHA-256 verification, tamper rejection & restore rehearsal (`DATA-09`, `D06`) | `wp1_migrations.test.mjs` (`D06`) | **PASS** |
| `contracts/preflight_legacy.sql` executes cleanly against populated V11 fixture & surfaces anomalies | `wp_v12a_r2_human_migration.test.mjs` (`Rev2-T01`) | **PASS** |

## 2. Remaining Staging / Production Pre-Cutover Blockers (`BLOCKED`)

1. **`C04` / `OPS-05`:** Execute `contracts/preflight_legacy.sql` and `scripts/migrate_reconcile.mjs` against a verified isolated copy of staging/production D1 with before/after row-count & financial-sum checksums (`O08`).
2. **Rollback Safety:** Migration `0003` is strictly additive; application code rollback to Rev 1 does not require dropping `0003` tables (`docs/v12a/ROLLBACK_RUNBOOK.md`).
