# GOOtester V12-B Staging, Migration & Rollback Rehearsal Report (`B47`–`B49`)

- **Branch**: `feat/v12b-closed-testing-ux`
- **Verified Code Commit SHA**: `c4d0b0e957e6e704817a25b4c29f9f72a51256aa`
- **Linked Core V12-A Migration & Staging Evidence**:
  - [docs/v12a/MIGRATION_REPORT.md](../v12a/MIGRATION_REPORT.md)
  - [docs/v12a/DEPLOY_RUNBOOK.md](../v12a/DEPLOY_RUNBOOK.md)
  - [docs/v12a/ROLLBACK_RUNBOOK.md](../v12a/ROLLBACK_RUNBOOK.md)
  - [docs/v12b/DEPLOY_RUNBOOK.md](./DEPLOY_RUNBOOK.md)
  - [docs/v12b/ROLLBACK_RUNBOOK.md](./ROLLBACK_RUNBOOK.md)

## 1. Local Isolated Staging Rehearsal (Executed & Verified — `PASS`)

Using `scripts/v12b_local_server.mjs`, we ran the real Cloudflare Worker (`src/worker.js`) mounting the real compiled Vite `dist/` assets (`run_worker_first = true`) against an isolated SQLite `LocalD1` database migrated sequentially through all 4 non-destructive migrations (`0001_v11_baseline.sql` -> `0002_v12_security_integrity.sql` -> `0003_v12a_rev2_domain_contracts.sql` -> `0004_v12b_ops_support_feedback.sql`):

| Verification Area | Evidence | Result |
|---|---|---|
| **Worker-First Asset & Route Delivery** | `wrangler.toml` configured with `directory = "./dist"`, `binding = "ASSETS"`, `run_worker_first = true`. Verified `/`, `/pricing`, `/how-it-works`, `/faq`, `/terms`, `/privacy`, `/refund-policy`, `/login`, `/register`, `/app/*`, `/admin/*`, legacy aliases (`/dashboard`, `/console`, `/console.html`, `/admin.html`), and unknown paths (`/nonexistent-v12b-page` -> `404` HTML, `/api/nonexistent` -> `404` JSON). | **PASS** |
| **Security & Caching Headers** | Verified strict CSP (`script-src 'self'; style-src 'self'; frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-Robots-Tag: noindex, nofollow` on auth/app/admin/404 routes (and absent on indexable public routes), and `Cache-Control: no-store` on authenticated/soft-auth responses. | **PASS** |
| **Migration 0001–0004 Backup, Crash Recovery & Restore (`B48`)** | `npm run test:migrations` (`5/5 PASS`) and `npm run test:r2` (`Rev2-T01` PASS) verified non-destructive DDL (`0` `DROP`/`TRUNCATE`), mid-migration crash recovery, idempotent rerun across all 4 migrations, zero foreign-key violations, zero phantom tester inflation, and SHA-256 verified backup + tamper rejection + restore rehearsal. | **PASS** |
| **Asset Rollback Compatibility (`B49` local check)** | `src/worker.js` serves `dist/v12b-app.html` when present and cleanly falls back to V12-A legacy static files (`public/index.html`, `public/app.html`, `public/admin.html`, `public/login.html`) if rolled back to a compatible V12-A asset release (`test/wp7_full_integration_e2e.test.mjs` mounts `public/` and passes `4/4`). Migration `0004` is strictly additive (`CREATE TABLE IF NOT EXISTS`), requiring zero destructive schema rollback. | **PASS (Local Compatibility)** |

## 2. Remote Cloudflare Staging & External Environment Checks (**`BLOCKED`**)

Per hard governance rules (zero `wrangler deploy`, zero `wrangler d1 --remote`, zero live secrets/payments/devices without explicit owner authorization):

| Check | Status | Exact Reason & Safe Next Step |
|---|---|---|
| **Remote Cloudflare Workers Staging Deploy & Live Smoke (`B47`, `OPS-05`)** | **BLOCKED** | No Cloudflare API token or staging deployment authorization in this session. Owner/operator executes `docs/v12b/DEPLOY_RUNBOOK.md` against `[env.staging]` first, verifying `/api/public/summary`, `/login`, `/app`, `/admin` `403`, and CSP headers before any production rollout. |
| **Live Remote Staging Rollback Rehearsal (`B49` remote portion)** | **BLOCKED** | Requires active Cloudflare Workers staging environment (`wrangler rollback --env staging`). Runbook documented in `docs/v12b/ROLLBACK_RUNBOOK.md`. |
| **Live Dodo Payments Sandbox Checkout & Webhook Delivery (`OPS-06`)** | **BLOCKED** | Requires owner staging Dodo sandbox API key, product IDs, and webhook signing secret. All local contract, signature, mismatch, and 20-way race tests pass (`test:unit` + `test:r2`). |
| **GitHub Actions Hosted CI Execution (`C02`)** | **BLOCKED** | GitHub account billing/spending limit prevents hosted runner startup (verified on V12-A PR #1 run `45391118005`). Clean isolated checkout verification performed locally in `/tmp` as compensating control. |
