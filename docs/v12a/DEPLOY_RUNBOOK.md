# GOOtester V12-A Revision 2 — Proposed Staging & Production Deploy Runbook (`docs/v12a/DEPLOY_RUNBOOK.md`)

> **GOVERNANCE NOTICE:** This document is a **PROPOSED RUNBOOK** only. Zero remote D1 commands, zero Worker deploys, zero DNS changes, and zero PR merges have been executed. Every remote operation requires explicit owner authorization (`O09`) and independent reviewer sign-off (`review/REVIEW_GATE.md`).

---

## Phase R0–R1: Pre-Deploy Local & PR Verification (Completed Locally)
1. Confirm exact audited candidate SHA on branch `fix/v12-security-data-integrity` (`PR #1`) and confirm `main` remains untouched at `1ad9e911dbf014e109465f1928dd8d62cb9b1467`.
2. Verify clean checkout reproducibility:
   ```bash
   npm run lint
   npm run test:all
   ```
3. Verify SHA-256 digests in `docs/v12/V12-EVIDENCE-MANIFEST.json` and `docs/v12a/EVIDENCE_MANIFEST.json`.
4. Confirm independent reviewer decision (`ACCEPT FOR STAGING` before R2; `RECOMMEND PRODUCTION` + all `O01`–`O09` resolved before R4–R6).

---

## Phase R2: Isolated Staging Rehearsal (Requires Owner Staging Provisioning — `O08`, `C04`, `OPS-05`)
1. Provision dedicated Cloudflare staging resources (`gootester-staging` Worker, `gootester-db-staging` D1, staging OAuth callback URLs, Dodo test API/webhook keys, staging `WORKER_DEVICE_KEYS_JSON`).
2. Confirm `[env.staging]` in `wrangler.toml` enforces `APP_ENV="staging"`, `DODO_ENV="test"`, `DODO_ENVIRONMENT="test"`, `run_worker_first=true`, `workers_dev=false`.
3. Apply additive migrations ONLY (NEVER run legacy `schema.sql`):
   ```bash
   wrangler d1 migrations apply gootester-db-staging --env staging --remote
   ```
4. Deploy exact reviewed candidate SHA to staging:
   ```bash
   wrangler deploy --env staging
   ```
5. Execute staging verification checklist:
   - Verify `/api/public/summary` returns `purchasable: false` when staging tester roster is empty (`INV-05`).
   - Verify strict CSP & `403` admin guards on `/admin`, `/ADMIN/`, `/admin.html`.
   - Execute Dodo **test/sandbox** checkout + signed webhook + browser return reconciliation (`OPS-06`).
   - Execute OAuth / email verification / step-up rehearsal (`OPS-07`).
   - Execute isolated D1 Time Travel backup/restore drill (`OPS-05`) and record actual duration and commands.

---

## Phase R3–R6: Production Cutover Proposal (Blocked Until `O01`–`O09` Approved)
1. **Owner Sign-Off (`R3`):** Resolve `O01`–`O09` (real consented tester supply, approved terms version, live Dodo product mapping, email/admin identity, canonical domain, hardware scope, retention policy, backup/rollback window).
2. **Read-Only Pre-Flight & Backup Bookmark (`R4`):**
   - Run read-only aggregate `contracts/preflight_legacy.sql` against production D1 (no personal row export!).
   - Capture Cloudflare D1 Time Travel bookmark & export backup verification metadata.
3. **Maintenance Window & Additive Migration (`R5`):**
   - Enable `PAYMENT_FULFILLMENT_PAUSED=true` during migration writer freeze (signed Dodo webhooks still persist durably in `payment_events` and return retry-safe `503`).
   - Apply additive migrations `0001`, `0002`, `0003` via `wrangler d1 migrations apply gootester-db --remote`.
   - Run reconciliation verification (pre/post counts, orphan/FK checks, legacy quarantine accounting; zero silent deletions).
   - Deploy exact reviewed candidate SHA via `wrangler deploy`.
4. **Monitored Enablement (`R6`):**
   - Keep `SALES_ENABLED=false` until verified real consented tester roster satisfies plan targets (`O01`).
   - Clear `PAYMENT_FULFILLMENT_PAUSED=false` and reconcile any queued webhook events.
   - Monitor structured logs (`X-Request-Id`), `payment_events` lag, duplicate fulfillment violations (must be `0`), auth 401/403/429 rates, and `dead_letter` job alerts.
