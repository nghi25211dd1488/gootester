# GOOtester V12-B Staging & Production Deployment Runbook (`DEPLOY_RUNBOOK.md`)

> **GOVERNANCE**: Agents NEVER run `wrangler deploy` on production, NEVER run `wrangler d1 migrations apply --remote`, and NEVER merge into `main`. Every live/staging deployment step below requires explicit owner approval and execution.

## Pre-Deployment Gates
1. Core V12-A Rev 1 + Rev 2 tests (`npm run test:all`) PASS with 0 P0 open.
2. V12-B API contract (`npm run test:v12b:api`), component/route (`npm run test:v12b:ui`), production build (`npm run build`), and Playwright 46-screen E2E (`npm --prefix frontend run test:e2e`) PASS.
3. Owner approves legal copy (`Terms`, `Privacy`, `Refund/Retest`) and sets `system_settings.policy_refund_version` to the approved version ID.
4. Owner verifies real consented human tester supply and support operations capacity before enabling live purchases.

## Step 1: Isolated Staging Build & Database Rehearsal
```bash
# Clean checkout build
npm ci --prefix frontend
npm run build

# Backup staging D1 before applying additive migrations (NEVER run destructive schema.sql!)
node scripts/migrate_reconcile.mjs --help
# Owner executes on isolated staging D1:
wrangler d1 migrations apply gootester-db-staging --env staging --remote
```

## Step 2: Deploy to Isolated Staging Worker
- Confirm `wrangler.toml` `[env.staging]` uses `directory = "./dist"`, `run_worker_first = true`, `APP_ENV = "staging"`, `DODO_ENV = "test"`, and isolated staging secrets (`DODO_PAYMENTS_TEST_API_KEY`, `DODO_PAYMENTS_TEST_WEBHOOK_KEY`, `WORKER_DEVICE_KEYS_JSON`).
- Deploy staging: `wrangler deploy --env staging`.

## Step 3: Post-Deploy Staging Smoke Checklist
- [ ] `GET /` returns `200` with strict `Content-Security-Policy` (no `unsafe-inline` / `unsafe-eval`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`.
- [ ] `GET /admin`, `/ADMIN`, `/admin/devices`, `/app`, `/dashboard`, `/console` unauthenticated return `302` to `/login` with `Cache-Control: no-store`.
- [ ] Non-admin signed-in user visiting `/admin` receives escaped `403` HTML with `Cache-Control: no-store`.
- [ ] `GET /api/nonexistent` returns JSON `404` (`API_ROUTE_NOT_FOUND`), never HTML.
- [ ] `GET /nonexistent-page` returns HTTP `404` with V12-B branded 404 screen.
- [ ] Dodo sandbox webhook (`test` environment) reconciles a synthetic order atomically without unlocking live service.

## Rollout Stop Criteria
Immediately halt rollout and invoke `ROLLBACK_RUNBOOK.md` if any of the following occur:
- Security/CSP/authz bypass or cross-tenant exposure
- Payment reconciliation mismatch or duplicate fulfillment
- Unknown API returning HTML or protected routes cached publicly
- Severe layout/navigation regression blocking checkout or setup
