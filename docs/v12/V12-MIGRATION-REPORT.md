# GOOtester V12 — Database Migration & Financial Reconciliation Report (`WP1` / `D01`–`D06`)

> **Execution Environment:** Isolated local SQLite (`node:sqlite` / `DatabaseSync`, `PRAGMA foreign_keys = ON`) rehearsed against a realistic synthetic V11 baseline fixture (`docs/v12/evidence/migration-reconciliation-rehearsal.json`). **ZERO** remote or production D1 commands were executed.

---

## 1. Migration Sequence & Checksums

| Order | Migration ID | File | SHA-256 Checksum | Statements | Destructive DDL (`DROP`/`TRUNCATE`) |
|---|---|---|---|---|---|
| 1 | `0001_v11_baseline_safe` | `migrations/0001_v11_baseline_safe.sql` | `ca9d1c40335ad6bdc53e4bac5b820a7c05caaf68c57017e298c64c59416df26a` | 23 | **0** (verified by `lint_and_scan.mjs` & `wp1_migrations.test.mjs`) |
| 2 | `0002_v12_security_evidence_expand` | `migrations/0002_v12_security_evidence_expand.sql` | `bf279e579b63f6161cbef5ee54df890a78be68b80724dd4f2f6c8d9d51bc4777` | 77 | **0** (`PRAGMA defer_foreign_keys = ON`, strictly additive) |
| Post-`0002` | Deterministic Backfill & Index Cutover | `scripts/migrate_reconcile.mjs` (`applyMigrationsAndBackfill`) | _(idempotent JS engine)_ | Atomic backfill + quarantine + `idx_payment_orders_unique_active_payment` | **0** (preserves all historical facts) |

- Canonical non-destructive reference schema: `schema.sql` (28 tables + indexes; all 13 legacy `DROP TABLE` statements and PII seeds permanently removed).
- Local-only synthetic fixture seed: `migrations/seed_local_synthetic.sql` (synthetic `@example.test` / `dev_sim_001` records only; zero fake `daily_checkins`; excluded from operational deploy path).
- Environment guard (`assertSafeMigrationTarget`): refuses `--remote` or production database flags unless explicitly running against a local SQLite file or `:memory:`.

### Important Remote Staging / Production Cutover Note (`Post-0002` Step)
When applying migrations to remote staging or production D1 via `wrangler d1 migrations apply <db> --env <env> --remote`, operators **MUST** execute the post-`0002` deterministic backfill & duplicate quarantine step before creating the partial unique index `idx_payment_orders_unique_active_payment` on `payment_orders(provider, environment, dodo_payment_id) WHERE dodo_payment_id IS NOT NULL AND dodo_payment_id != '' AND lifecycle_state NOT IN ('review_required', 'failed', 'canceled', 'expired')`. This guarantees dirty historical duplicates are quarantined into `legacy_quarantine` without aborting the migration or silently deleting payment history. See [V12-DEPLOY-RUNBOOK.md](V12-DEPLOY-RUNBOOK.md).

---

## 2. Synthetic V11 -> V12 Reconciliation Proof (`D02` & `D03`)

Rehearsed via `scripts/migrate_reconcile.mjs` on a synthetic V11 database seeded with legacy verified check-ins, legacy simulated tester nodes, raw plaintext sessions, duplicate `dodo_payment_id` orders, an orphan `payment_orders` row, and a legacy OAuth user without `provider_subject`.

### 2.1 Row Counts & Canonical Immutable Checksums (Before vs After)

| Legacy Table | Before Count | After Count | Delta | Immutable SHA-256 Checksum (Before == After) | Preserved |
|---|---|---|---|---|---|
| `users` | 2 | 2 | 0 | `26de8c32eb9e75d5e226e99686830d37db758e3ce0e2115fec7a7825c22bf32d` | YES |
| `sessions` | 1 | 1 | 0 | `b326da1948d8179cdff2895ca56ac81270a9ff00d50c942eee5b720f6acb1b6f` | YES |
| `api_keys` | 1 | 1 | 0 | `74072c1efbbc78dfbedd1b89970e729f49320a4ad79e3decf8c3252d7e05847d` | YES |
| `rate_limits` | 0 | 0 | 0 | `4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945` | YES |
| `payment_orders` | 3 | 3 | 0 | `3a92be8206b578fff9aa7cc51a3201c5e0175512cfc8e1f85df7b1da535ec3e6` | YES |
| `system_settings` | 0 | 0 | 0 | `4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945` | YES |
| `credit_ledger` | 1 | 1 | 0 | `14e123f309a882f5564fc6b574d71708dd94bfd98d0995d7d428c0fe68b18b39` | YES |
| `audit_logs` | 0 | 0 | 0 | `4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945` | YES |
| `campaigns` | 1 | 1 | 0 | `2e4185aab371a8e525f419d0bc1e619de931098382b8d97ab9eb584a68fbb4cc` | YES |
| `daily_checkins` | 1 | 1 | 0 | `5d7f0b6fcc561bb585c2a5c44388270daa03b6bb93fce1b8fee378792fe56f0d` | YES |
| `tester_nodes` | 1 | 1 | 0 | `aebba67a5ef052bd3bca7d8208a2ad624e51a33cb46b8bd1237b74dd07433f4a` | YES |
| `job_queue` | 0 | 0 | 0 | `4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945` | YES |
| `device_heartbeats` | 0 | 0 | 0 | `4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945` | YES |

### 2.2 Financial Reconciliation Totals (Aggregate Only — Zero PII)
- **Currency `USD` Before Migration:** 3 total orders (`$62` / `6,200` cents), 2 paid orders (`$48` / `4,800` cents), `credit_ledger` rows = 1 (`net_delta = 1`).
- **Currency `USD` After Migration:** 3 total orders (`$62` / `6,200` cents), 2 paid orders (`$48` / `4,800` cents), `credit_ledger` rows = 1 (`net_delta = 1`).
- **Financial Parity Status:** `matched: true` (`reconciliation_ok: true`).

### 2.3 Legacy Provenance, Session/Key Impact & Quarantined Anomalies
- **Provenance Tagging:** Pre-V12 rows in `campaigns` (1), `daily_checkins` (1), and `tester_nodes` (1) were tagged `provenance = 'legacy_unverified'` while preserving `original_status` (e.g. `'verified'`). None were promoted into V12 `qa_runs`.
- **Session Migration Impact:** 1 legacy raw-token session (`session_hash IS NULL`) was revoked (`revoked_at = datetime('now')`) and logged under redacted SHA-256 prefix in `legacy_quarantine`. Existing users retain all accounts/orders/campaigns and simply re-authenticate under hashed V12 sessions.
- **API Key Migration Impact:** 1 legacy key backfilled with least-privilege scope (`["ci:read"]`) and bounded expiry without changing `key_hash`.
- **Quarantined Anomalies (6 total, zero silent deletion):**
  - `DUPLICATE_DODO_PAYMENT_ID`: 2 (`ord_leg_1` earliest retained; `ord_leg_2` marked `review_required`)
  - `ORPHAN_USER_REF`: 1 (`ord_leg_orphan`)
  - `ORPHAN_CAMPAIGN_REF`: 1 (`ord_leg_orphan`)
  - `LEGACY_RAW_SESSION_REVOKED`: 1 (redacted hash prefix)
  - `LEGACY_OAUTH_MISSING_SUBJECT`: 1 (`usr_leg_2` flagged for OAuth re-binding)

---

## 3. Idempotency, Constraints & Backup/Restore Rehearsal (`D04`, `D05`, `D06`)

- **Rerun Idempotency (`D04`):** Second execution of `applyMigrationsAndBackfill(db)` reported `already_applied` for `0001` & `0002` (`statements_executed: 0`), `0` additional backfills/quarantines, and identical counts/checksums. Mid-DDL interruption recovery and altered migration checksum rejection verified in `test/wp1_migrations.test.mjs`.
- **Relational Integrity & Indexes (`D05`):** `PRAGMA foreign_keys = ON` enforces FK, `CHECK`, and `UNIQUE` constraints on all 15 new V12 tables (`user_identities`, `auth_tokens`, `oauth_states`, `payment_events`, `payment_fulfillments`, `campaign_entitlements`, `registered_devices`, `worker_nonces`, `app_releases`, `qa_jobs`, `qa_runs`, `qa_artifacts`, `human_tester_enrollments`, `legacy_quarantine`, `schema_migrations`). `EXPLAIN QUERY PLAN` verified index utilization for tenant, lease, payment provider, and release lookups.
- **Isolated Backup & Restore Rehearsal (`D06`):**
  - Backup size: `499,712` bytes, SHA-256: `5068f49e96baf8d7b3d268d305a1f479e6eb97c65c2ce6369b5016efda00c8d5`.
  - Restored into isolated file: `integrity_ok: true`, `foreign_key_violations: []`, `counts_matched: true`, `checksums_matched: true`, `currency_matched: true`, `rehearsal_ok: true`.
  - Tampered backup SHA-256 mismatch rejection verified in `test/wp1_migrations.test.mjs`.

Full machine-readable rehearsal artifact: [migration-reconciliation-rehearsal.json](evidence/migration-reconciliation-rehearsal.json).
