# GOOtester V12-B Rollback Runbook (`ROLLBACK_RUNBOOK.md`)

## Core Rollback Principle
- **NEVER** revert security or data-integrity controls from V12-A (`auth_security.js`, `payments_dodo.js`, `evidence_qa.js`, `hardware_queue.js`) to restore a visual change.
- **NEVER** execute destructive down-migrations (`DROP TABLE` / `TRUNCATE`) against staging or production D1. All V12-B migrations (`0004_v12b_ops_support_feedback.sql`) are strictly additive and safe to leave in place during a frontend rollback.

## Frontend Asset Rollback Procedure (Zero Data Loss)
1. **Identify Last Known Good Release**: Locate the previous verified Cloudflare Worker version ID (`wrangler deployments list --env staging` or production).
2. **Rollback Worker + Static Assets Bundle**:
   - Option A (Instant Cloudflare rollback): `wrangler rollback --env staging` (restores prior Worker + `dist/` bundle atomically while keeping D1 schema & data intact).
   - Option B (Switch back to hardened V12-A `public/` UI while keeping V12-B APIs): remove `dist/v12b-app.html` or point `[assets] directory = "./public"` in a forward hotfix commit (`src/worker.js` automatically falls back to `/index.html`, `/login.html`, `/app.html`, `/admin.html` whenever `/v12b-app.html` is absent!).
3. **Feature-Gate Mitigation**: If a single gated operational module (e.g. `support`, `costs`, `retest-refund`) causes an issue, disable the route gate server-side rather than rolling back the entire platform.
4. **Post-Rollback Smoke Verification**:
   - Verify `/`, `/login`, `/app`, `/admin` route guards and strict CSP headers.
   - Verify `/api/public/summary`, `/api/auth/me`, `/api/app/dashboard`, `/api/webhooks/dodopayments`, and `/api/worker/v2/heartbeat`.
   - Confirm zero data loss in `campaigns`, `payment_orders`, `payment_fulfillments`, `campaign_entitlements`, `qa_runs`, and `audit_logs`.
