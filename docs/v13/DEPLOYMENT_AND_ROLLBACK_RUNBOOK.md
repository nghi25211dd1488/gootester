# GOOtester V13 — Deployment, Canary Rollout & Zero-Destructive Rollback Runbook

- **Branch:** `feat/v13-conversational-workspace`
- **Database Migration:** `migrations/0011_v13_conversational_workspace.sql` (strictly additive; SHA-256 `0a402ea3f4a02bb087ba084b763fa2b00edf3f049a37af3f2a455e59f75136c7`)
- **Feature Flag:** `v13_workspace_enabled` (`system_settings` / `env.V13_WORKSPACE_ENABLED`; default **OFF** in staging/production until explicitly enabled)
- **Authorization Prerequisite:** **NO automatic deployment.** Staging & production execution require explicit owner approvals `O05` and `O07` (`docs/v13/handoff/DECISIONS.csv`).

---

## 1. Pre-Deployment Checklist (Staging First — Gate G6)

1. **Verify Target Environment & Resource IDs:**
   - Confirm `wrangler.toml` `[env.staging]` binds ONLY to staging D1 & staging R2 (`run_worker_first = true`).
   - Confirm `APP_ENV="staging"` and `DODO_ENV="test"` with approved Dodo sandbox credentials (`O07`); verify `V13_WORKSPACE_ENABLED="false"` initially and `AI_ADAPTER_ENABLED="false"`.
2. **Database Backup & Checksum Snapshot Before `0011`:**
   - Export full staging D1 backup and record canonical pre-migration table counts & checksum (`scripts/migrate_reconcile.mjs`).
3. **Apply Additive Migration `0011`:**
   - Apply `migrations/0011_v13_conversational_workspace.sql` (adds 7 standalone `workspace_*` tables with `ON DELETE RESTRICT` FKs; `0` destructive DDL; `0` alterations to existing `users`, `campaigns`, `payment_orders`, `service_entitlements`, or `qa_runs`).
   - Verify `PRAGMA foreign_key_check` = `0` violations and post-migration canonical legacy checksum = exact match (`legacy_checksum_equal=true`).
4. **Deploy Worker + Compiled `dist/` Assets (with Flag Default OFF):**
   - Confirm `npm run build` passes `scripts/postbuild_v12b.mjs` (`csp_checked: true`).
   - Confirm all classic V12.2 routes (`/app`, `/app/plans`, `/app/billing`, `/admin/*`, public SEO `gootester.com`) operate unchanged while `v13_workspace_enabled = 'false'`.
5. **Execute Gate G6 Staging & Sandbox Verification (Requires `O05` + `O07`):**
   - Enable `v13_workspace_enabled = 'true'` for internal staging test cohort only.
   - Verify `V13-212` (staging migration + instant flag-off rollback rehearsal), `V13-213` (live Dodo sandbox checkout + webhook settlement + entitlement grant), `V13-214` (authorized dedicated physical P780 QA smoke without touching production daemon), `V13-215`/`V13-216` (24h & 72h real elapsed browser soaks), and `V13-218` (physical iOS Safari & Android Chrome touch/keyboard verification).

---

## 2. Progressive Production Canary Plan (Post-G6 & Post-Owner Approval `O05`)

| Stage | Exposure | Minimum Bake | Required Telemetry & Checks |
|---|---|---|---|
| **Stage 0 (Dark Deploy)** | `0%` (`v13_workspace_enabled='false'`) | `24h` | Classic V12.2 routes, Dodo webhooks, SEO hosts, admin routes unchanged (`0` error spike). |
| **Stage 1 (Internal Cohort)** | Internal owner/ops accounts only | `24h` | Full walkthrough: login, plan quote, promo/sandbox check, bind, setup, results, gallery, billing, support, `?view=classic`. |
| **Stage 2 (10% Canary)** | `10%` of verified customer accounts | `48h` | Monitor checkout conversion vs V12.2 baseline, 5xx rate, `W05` D1 row reads/min, P95 latency, CLS/LCP/INP, support tickets. |
| **Stage 3 (50% -> 100%)** | Progressive cohort expansion | `72h` per step | Classic escape hatch `?view=classic` stays active throughout rollout. |

---

## 3. Immediate Stop-Rollout Conditions (Auto-Trigger Flag Rollback)

Immediately flip `v13_workspace_enabled = 'false'` if **ANY** of the following occur:
1. **Any financial anomaly:** duplicate order, duplicate entitlement grant, missed webhook settlement, amount/currency mismatch spike, or stuck `paid_ungranted` orders.
2. **Any security/privacy incident:** cross-tenant data visibility, CSP violation burst, leaked `internal_only` support note, or unredacted/revoked artifact download.
3. **Checkout conversion drop > 5% relative** vs V12.2 baseline over a comparable cohort window, OR Worker 5xx error rate > `0.5%` on `/api/app/workspace/*`.
4. **D1 read amplification / cost spike:** measured `W05` polling D1 reads exceeding `COST_MODEL.md` ceiling (`> 2x` projected rows/min) or sustained `429` surge.
5. **P0 client regression:** widespread browser crash, horizontal overflow blocking primary CTA, or broken Play Console setup submission.

---

## 4. Instant Zero-Destructive Rollback Procedure (< 60 Seconds)

**Recovery Owners:** Platform On-Call / Product Owner (`O05`).

1. **Flip Feature Flag OFF (No Redeploy Required):**
   - Via Admin Step-Up API (`POST /api/admin/settings` with `X-Admin-StepUp-Token`): set `v13_workspace_enabled = 'false'` (or set Cloudflare Worker env var `V13_WORKSPACE_ENABLED="false"`).
   - **Fail-Closed Behavior Verified (`V13-207..209`):**
     - `GET /api/app/workspace/bootstrap` immediately returns `403 WORKSPACE_DISABLED` with `fallback_route: "/app?view=classic"`.
     - If D1 config lookup errors, Worker fails closed with `503 WORKSPACE_CONFIG_UNAVAILABLE` (zero unauthenticated access).
     - `WorkspaceRouteGate` / `WorkspaceApp` transparently renders the authorized classic V12.2 route while preserving all query parameters (`?checkout=return&order_id=...`, `?plan=...`).
2. **Verify Zero Disruption to In-Flight Commerce (`V13-208`):**
   - Pending Dodo checkout webhooks (`POST /api/webhooks/dodopayments`) continue settling directly into canonical V12.2 `payment_orders` / `service_entitlements` tables.
   - Customers returning from hosted checkout land cleanly on classic `/app/checkout/return` and `/app/entitlements/:id/connect` with all purchased plans intact.
3. **NEVER Run Destructive DB Rollback:**
   - **DO NOT** `DROP TABLE` or `TRUNCATE` any `0011` `workspace_*` table. Leave additive tables intact so action receipts, event cursors, and audit evidence remain preserved for post-mortem and future re-enablement reconciliation.
4. **Re-Enablement Reconciliation:**
   - When re-enabled later, `reconcileWorkspaceForUser()` idempotently projects any domain events that occurred while V13 was OFF (orders settled, apps bound, QA runs completed, support replies posted) with `UNIQUE` deduplication and zero duplicate cards.
