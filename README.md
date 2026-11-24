# GOOtester V12 — Security, Payment Integrity & Evidence-Driven Android QA Platform

Cloudflare Worker + Cloudflare D1 + Dodo Payments + Google/GitHub OAuth 2.0 + Python/ADB Hardware QA Runner (`agent/`).

> **Scope & Honesty Notice:** GOOtester V12 strictly separates **Automated Physical Device QA Runs** (`qa_jobs` / `qa_runs`) from **Human Closed-Testing Coordination** (`human_tester_enrollments`). Automated device runs are never counted as human Google Play closed-testing participants, and no production approval guarantee is implied.

## Architecture Overview

- `src/worker.js` — Central Cloudflare Worker router enforcing `run_worker_first = true`, strict CSP (`script-src 'self'`, zero `unsafe-inline`/`unsafe-eval`), security headers, JSON error envelopes with `request_id`, and fail-closed middleware.
- `src/lib/crypto_utils.js` — Web Crypto (`crypto.subtle`) helpers, versioned PBKDF2-SHA256 (`100,000` iterations, Cloudflare Workers compliant), Standard Webhooks raw-byte HMAC-SHA256 verification, redacted structured logging, and standard error envelopes.
- `src/lib/auth_security.js` — Separated `user_identities` (immutable provider subjects), email verification & password recovery via single-use hashed `auth_tokens`, PKCE + browser-bound `oauth_states`, collision-safe linking, hashed-only `sessions` with revocation, admin step-up enforcement (zero hardcoded admin emails/logins), scoped `gt_live_` API keys, strict CORS/CSRF, and atomic fail-closed rate limiting.
- `src/lib/payments_dodo.js` — Immutable integer-cent `payment_orders`, append-only `payment_events`, single canonical `reconcileDodoPayment` service for webhooks & browser returns, atomic `payment_fulfillments` & `campaign_entitlements`, refund/dispute handling, separate audited `admin_waiver` flow, and read-only discrepancy reporting.
- `src/lib/evidence_qa.js` — Evidence-driven campaign lifecycle (`queued` on launch, never auto-`verified`), honest Google Play preflight reachability, immutable `app_releases`, CI release idempotency, strict `outcome` vs `evidence_status` separation, explicit `null` / `not_measured` metrics, `legacy_unverified` lineage isolation, and fact-based reporting.
- `src/lib/hardware_queue.js` — Signed Hardware Worker Protocol `v2` (per-device credentials in `registered_devices`, canonical method+path+sorted-query+body-hash+timestamp+nonce signing, atomic `worker_nonces` replay prevention, atomic conditional job leasing, bounded lease renewal, bound completion validation, and dead-letter watchdog).
- `src/lib/human_testers_v12a.js` — V12-A Revision 2 consented human tester roster, Gale-Ryser capacity sales gate (`INV-05`), immutable `plan_snapshots`, service clock vs independent Google Play outcome (`INV-04`/`INV-06`), continuity intervals, structured feedback, immutable versioned reports, support cases, and refund/retest workflows.
- `migrations/` — Additive, non-destructive versioned SQL migrations (`0001_v11_baseline_safe.sql`, `0002_v12_security_evidence_expand.sql`, `0003_v12a_rev2_domain_contracts.sql`) and local-only synthetic seed (`seed_local_synthetic.sql`).
- `public/` — CSP-compliant modular frontend (`index.html`, `login.html`, `app.html`, `admin.html`, `styles/editorial.css`, `js/*.js`) with zero `innerHTML` or inline scripts/styles.
- `agent/` — Python 3.9+ hardware daemon (`adb_core.py`, `app_runner.py`, `cloud_daemon.py`) implementing Protocol `v2`, truthful failure/measurement semantics, safe UI exploration boundaries, and durable local pending-completion recovery.

## Local Verification & Testing (Zero External Network Required)

Requires **Node.js >= 22.13** (recommended Node 24+) and **Python 3.9+** (CI runs Node 24 & Python 3.12).

```bash
# 1. Install locked dependencies (zero external runtime dependencies)
npm ci

# 2. Run static lint, syntax, destructive-DDL, CSP/XSS & redacted secret/PII scan
npm run lint

# 3. Run the complete V12 JS + Python verification suite
npm run test:all

# Or run targeted suites individually:
npm run test:baseline      # WP0 baseline audit flaw reproductions (isolated)
npm run test:migrations    # WP1 additive migration, backfill & backup/restore (D01-D06)
npm run test:unit          # WP2/WP3/WP4/WP5 unit & D1 integration suites
npm run test:ui            # WP6 XSS/CSP/DOM & responsive accessibility suite
npm run test:integration   # WP7 full Worker E2E acceptance suite
npm run test:r2            # V12-A Rev 2 human/migration + deep matrix + full §61-62 scenario
npm run test:py            # WP5 Python ADB/runner/daemon unit suite (H01-H06, Q04)
```

## Safe Versioned Database Migrations

> **WARNING:** NEVER execute raw `schema.sql` against a remote database. All schema evolution uses additive, non-destructive numbered migrations in `migrations/`.

```bash
# Local SQLite migration, deterministic backfill & reconciliation dry-run
node scripts/migrate_reconcile.mjs --local-sqlite ./local-rehearsal.sqlite

# Staging migrations (ONLY against owner-provisioned isolated staging D1):
# npx wrangler d1 migrations apply gootester-db-staging --env staging --remote
```

Production migration and deployment require independent reviewer sign-off and explicit owner approval. See [docs/v12a/DEPLOY_RUNBOOK.md](docs/v12a/DEPLOY_RUNBOOK.md), [docs/v12a/ROLLBACK_RUNBOOK.md](docs/v12a/ROLLBACK_RUNBOOK.md), [docs/v12/V12-DEPLOY-RUNBOOK.md](docs/v12/V12-DEPLOY-RUNBOOK.md), and [docs/v12/V12-ROLLBACK-RUNBOOK.md](docs/v12/V12-ROLLBACK-RUNBOOK.md).

## Hardware Daemon Configuration (Protocol v2)

Copy `config.example.json` to an untracked `config.json` (git-ignored) and configure explicit environment variables (the daemon refuses to default to any live production URL):

```bash
export GOOTESTER_CLOUD_URL="https://staging.example.test"
export GOOTESTER_DEVICE_ID="dev_staging_001"
export GOOTESTER_DEVICE_SECRET="<per-device-provisioned-secret>"
python3 -m agent.cloud_daemon --once
```

## V12 & V12-A Revision 2 Documentation & Contracts

- OpenAPI 3.1 Contract: [docs/openapi.v12.json](docs/openapi.v12.json) & [docs/v12a/API_CONTRACT.openapi.json](docs/v12a/API_CONTRACT.openapi.json)
- V12-A Revision 2 Engineering Package: [docs/v12a/RELEASE_REPORT.md](docs/v12a/RELEASE_REPORT.md), [docs/v12a/OWNER_DECISIONS.md](docs/v12a/OWNER_DECISIONS.md), [docs/v12a/SCHEMA_MAP.md](docs/v12a/SCHEMA_MAP.md), [docs/v12a/MIGRATION_REPORT.md](docs/v12a/MIGRATION_REPORT.md), [docs/v12a/TEST_RESULTS.csv](docs/v12a/TEST_RESULTS.csv), [docs/v12a/TRACEABILITY.csv](docs/v12a/TRACEABILITY.csv), [docs/v12a/EVIDENCE_MANIFEST.json](docs/v12a/EVIDENCE_MANIFEST.json)
- V12 Baseline & Traceability: [docs/v12/BASELINE.md](docs/v12/BASELINE.md), [docs/v12/PLAN.md](docs/v12/PLAN.md), [docs/v12/FINDINGS.md](docs/v12/FINDINGS.md), [docs/v12/TRACEABILITY.md](docs/v12/TRACEABILITY.md)
- V12 Release & Audit Package: [docs/v12/V12-RELEASE-REPORT.md](docs/v12/V12-RELEASE-REPORT.md), [docs/v12/V12-EVIDENCE-MANIFEST.json](docs/v12/V12-EVIDENCE-MANIFEST.json)
