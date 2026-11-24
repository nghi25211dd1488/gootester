# GOOtester V12 — Deployment & Staging Cutover Runbook

> **GOVERNANCE NOTICE:** This runbook is a **proposed operational procedure for owner review**. Autonomous execution did **NOT** execute `wrangler deploy`, `wrangler d1 migrations apply --remote`, or any production mutation. Production deployment (`Gate G5`) requires independent reviewer sign-off, completed staging rehearsal (`C04`), and explicit owner authorization.

---

## 1. Pre-Deployment Prerequisites & Release Gates

Before deploying V12 to **staging** (first) or **production** (only after staging + owner approval):

1. **Git & CI Gate:**
   - Candidate PR against `main` has **green GitHub Actions CI** (`GOOtester V12 CI`), zero lint/secret errors, and all 66 local/CI acceptance tests `PASS`.
   - Independent reviewer has signed off on `docs/v12/V12-RELEASE-REPORT.md` and verified SHA-256 hashes in `docs/v12/V12-EVIDENCE-MANIFEST.json`.
   - `main` branch protection enabled by owner (require PR review, require `Lint, Security Scan, Migrations, JS & Python Suites` status check, disallow force pushes).
2. **Environment Separation (`wrangler.toml`):**
   - **Staging (`--env staging`):** Owner must provision a dedicated staging Worker (`gootester-staging`), dedicated staging D1 (`gootester-db-staging`), dedicated staging hostname, and **test-mode** Dodo Payments credentials (`DODO_ENV = "test"`). Replace `REPLACE_WITH_OWNER_PROVISIONED_STAGING_D1_ID` and staging OAuth client IDs in `wrangler.toml`.
   - **Production (default env):** Existing `gootester` Worker and `gootester-db` D1. Confirm `workers_dev = false` and `run_worker_first = true`.
3. **Cloudflare Worker Secrets Checklist (Verify Presence Only — NEVER Print Values):**
   - `DODO_PAYMENTS_API_KEY` (prod live) / `DODO_PAYMENTS_TEST_API_KEY` (staging test)
   - `DODO_PAYMENTS_WEBHOOK_KEY` (prod live `whsec_...`) / `DODO_PAYMENTS_TEST_WEBHOOK_KEY` (staging test `whsec_...`)
   - `GOOGLE_CLIENT_SECRET` (exact callback registered: `https://<host>/api/auth/google/callback`)
   - `GITHUB_CLIENT_SECRET` (exact callback registered: `https://<host>/api/auth/github/callback`)
   - `WORKER_DEVICE_KEYS_JSON` (JSON object mapping each approved `device_id` -> per-device high-entropy secret; **replaces** legacy shared `WORKER_HMAC_SECRET`)
   - Optional Cloudflare Access admin enforcement: `CF_ACCESS_AUD`, `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_REQUIRED="true"`
4. **Outbound Mailer Integration:**
   - Confirm outbound transactional email delivery for `verify_email` and `reset_password` tokens before opening public self-signup on production.

---

## 2. Database Backup, Additive Migration & Post-`0002` Backfill Sequence

> **CRITICAL:** NEVER execute raw `schema.sql` against staging or production D1. Use ONLY the additive numbered migrations in `migrations/`.

### Step 2.1 — Pre-Migration Export & Checksum Baseline (Staging first, then Prod upon approval)
```bash
# 1. Export full point-in-time D1 backup BEFORE any DDL changes
npx wrangler d1 export gootester-db-staging --env staging --remote --output ./backups/staging-pre-v12.sql
shasum -a 256 ./backups/staging-pre-v12.sql > ./backups/staging-pre-v12.sql.sha256

# 2. Validate backup restore into a strictly isolated local SQLite file (NEVER overwrite live DB)
node scripts/migrate_reconcile.mjs \
  --local-sqlite ./tmp-isolated-restore.sqlite \
  --rehearse-backup-dir ./tmp-restore-check
```

### Step 2.2 — Apply Additive Numbered Migrations (`0001` & `0002`)
```bash
# Apply additive migrations in order against isolated staging D1
npx wrangler d1 migrations apply gootester-db-staging --env staging --remote
```
Applied files:
1. `migrations/0001_v11_baseline_safe.sql` (non-destructive `CREATE TABLE IF NOT EXISTS` for the 13 legacy tables)
2. `migrations/0002_v12_security_evidence_expand.sql` (`PRAGMA defer_foreign_keys = ON`; adds 15 V12 tables, additive legacy columns, and indexes)

### Step 2.3 — Post-`0002` Deterministic Backfill, Quarantine & Unique Payment Index Cutover
> **Important Cutover Note:** `0002_v12_security_evidence_expand.sql` intentionally defers creating the unique active payment partial index (`idx_payment_orders_unique_active_payment`) until legacy duplicate `dodo_payment_id` rows have been quarantined, preventing migration failure on dirty legacy datasets.

Execute the deterministic post-`0002` backfill & reconciliation steps (mirrored from `scripts/migrate_reconcile.mjs`):
1. Tag pre-V12 rows in `campaigns`, `daily_checkins`, `tester_nodes`, and `job_queue` with `provenance = 'legacy_unverified'` and preserve `original_status` (never promoting legacy rows to V12 verified status).
2. Backfill `payment_orders`: set `environment = 'live'` (or `'test'` in staging), `amount_cents = amount_usd * 100`, `currency = 'USD'`, `quantity = 1`, `lifecycle_state = status`.
3. Quarantine duplicate non-null `dodo_payment_id` orders and orphan user/campaign references into `legacy_quarantine` (redacted JSON snapshots, **zero silent deletion**); mark conflicting duplicate rows `lifecycle_state = 'review_required'` and `review_reason = 'LEGACY_DUPLICATE_DODO_PAYMENT_ID'`.
4. Revoke legacy plaintext sessions (`sessions.session_hash IS NULL` -> `revoked_at = datetime('now')`) and record redacted audit notice in `legacy_quarantine` (users re-login cleanly under hashed V12 sessions).
5. Backfill `user_identities` for existing `email` accounts and flag legacy OAuth users missing `provider_subject` for safe re-authentication binding.
6. Backfill `api_keys` least-privilege scopes (`["ci:read"]`) and bounded expiry (or revoke per owner notice).
7. **After duplicate quarantine completes cleanly**, create the unique active payment index:
   ```sql
   CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_unique_active_payment
     ON payment_orders(provider, environment, dodo_payment_id)
     WHERE dodo_payment_id IS NOT NULL
       AND dodo_payment_id != ''
       AND lifecycle_state NOT IN ('review_required', 'failed', 'canceled', 'expired');
   ```
8. Verify reconciliation parity:
   - Legacy row counts unchanged (`delta = 0` on all 13 tables).
   - Paid totals by currency and `credit_ledger` sums unchanged.
   - `PRAGMA foreign_key_check;` returns zero violations on V12 tables.

---

## 3. Initial Admin Bootstrap (Offline Controlled Procedure)

V12 permanently removes hardcoded `VERIFIED_ADMIN_EMAILS` and `VERIFIED_ADMIN_GITHUB_LOGINS`.
- Existing verified admins in `users` retain `role = 'admin'` across migration.
- On a brand-new environment with zero admins, run `bootstrapInitialAdmin(env, { userId, approvalRef })` via a controlled offline script with an owner approval ticket reference (fails closed once >= 1 admin exists).
- Subsequent admin role changes require authenticated admin + fresh step-up verification (`POST /api/admin/stepup` or verified Cloudflare Access JWT).

---

## 4. Worker Deployment & Hardware Daemon Protocol `v2` Cutover

### Step 4.1 — Deploy Worker (Staging First)
```bash
# Staging deployment (ONLY after owner provisions staging Worker/D1/secrets)
npx wrangler deploy --env staging

# Production deployment (ONLY after Gate G4 staging pass + independent signoff + Gate G5 owner approval)
# npx wrangler deploy
```

### Step 4.2 — Synchronous Hardware Daemon Upgrade (Protocol `v2`)
Legacy `/api/worker/poll`, `/complete`, and `/heartbeat` unconditionally return `HTTP 426 LEGACY_PROTOCOL_DISABLED`.
1. Provision per-device credential in `registered_devices` (`owner_approved = 1`, `status = 'active'`) and add `<device_id>` secret to Cloudflare secret `WORKER_DEVICE_KEYS_JSON`.
2. Update host daemon environment (never commit `.env.agent` or `config.json`):
   ```bash
   export GOOTESTER_CLOUD_URL="https://staging.gootester.totentung.tech"
   export GOOTESTER_DEVICE_ID="<provisioned_device_id>"
   export GOOTESTER_DEVICE_SECRET="<per_device_secret>"
   python3 -m agent.cloud_daemon --once
   ```
3. Verify heartbeat appears in `/admin` -> `Registered Devices & Queue` with observed model/Android version and zero account email lists.

---

## 5. Post-Deploy Read-Only Audit & Health Verification (Before Opening Paid Access)

Run read-only checks BEFORE opening live paid checkouts:
1. **Security Headers & Strict CSP (`X03`):**
   - `curl -sI https://<host>/` and `https://<host>/api/public/summary` -> verify `Content-Security-Policy` (no `unsafe-inline`/`unsafe-eval`), `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`.
2. **Route Protection (`S01`):**
   - Unauthenticated `GET /admin`, `/ADMIN`, `/admin.html`, `/app`, `/app.html` -> all return `302 /login...` with `Cache-Control: no-store`.
   - Unknown `GET /api/nonexistent` -> returns JSON `404` error envelope with `request_id` (never HTML).
3. **Legacy Worker Protocol Rejection (`Q09`):**
   - `GET /api/worker/poll` -> returns JSON `426 LEGACY_PROTOCOL_DISABLED`.
4. **Admin Portal Read-Only Check:**
   - Sign in as admin, verify `/api/admin/overview` `secret_status` booleans are `true`, `discrepancy_report` shows expected totals, and `legacy_quarantine` matches migration reconciliation report.
5. **Latency & Alerting Targets (Proposed Non-Binding SLOs):**
   - p95 API latency < 500 ms (excluding upstream Dodo/OAuth/Play HTTP calls).
   - Zero unhandled 5xx responses during smoke checks.
   - Alert on: `payment_orders.lifecycle_state = 'review_required'` > 0, `qa_jobs.status = 'dead_letter'` > 0, `RATE_LIMITER_UNAVAILABLE` (503), stale approved device heartbeats (> 15 min), and auth/step-up failure spikes.

---

## 6. Owner Approval Sign-Off Record (Required for Gate G5)
- **Candidate Commit SHA:** _(filled from final PR commit in `V12-RELEASE-REPORT.md`)_
- **Staging Rehearsal (`C04`) Status:** `BLOCKED` (awaiting owner staging provisioning)
- **Physical Hardware Smoke (`H07`) Status:** `BLOCKED` (awaiting owner live device/app approval)
- **Expected Downtime:** < 2 minutes maintenance gate during post-`0002` backfill & unique payment index creation (existing sessions require clean re-login).
- **Owner Approval Signature / Ticket:** `PENDING OWNER APPROVAL`
