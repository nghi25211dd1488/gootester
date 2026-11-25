# GOOtester V12.2 — Feature Flag, Compatibility & Rollback Runbook

## 1. Safety Principles (Invariants I09, I11, I12)

- **Zero Destructive Rollback:** Migration `migrations/0010_v122_purchase_first.sql` is **strictly additive** (0 `DROP TABLE`, 0 `TRUNCATE`, 0 destructive `ALTER`). Never drop `0010` tables or columns during an incident rollback; leave the additive schema in place so zero financial receipts, audit logs, refund requests, or unbound customer entitlements are lost.
- **Pause New Sales Without Breaking Existing Obligations:** Disabling V12.2 purchase-first sales MUST ONLY block *new* purchase intent creation / new purchase-first checkouts (`POST /api/app/purchase-intents`, `POST /api/app/purchases/checkout`, `POST /api/app/purchases/promo/redeem`). Every existing customer obligation MUST stay 100% live:
  - Dodo webhook settlement (`POST /api/webhooks/dodopayments`) for both `purchase_first_v1` and `legacy_campaign` orders
  - Server checkout verification (`POST /api/app/purchases/:id/verify`)
  - Binding existing paid `available` entitlements (`POST /api/app/entitlements/:id/bind`)
  - Order-level refund intake (`POST /api/app/purchases/:id/refund-request`) & admin decisions (`POST /api/admin/refunds/decision`)
  - Order-linked customer support (`POST /api/app/support`)
  - Existing active campaigns, setup, results, and V12-C hardware QA operations.

---

## 2. Instant Kill-Switch Controls (Runtime D1 Settings & Env Overrides)

| Control Key | Storage / Env Override | Effect When Set to `'false'` (or Limit `0`) | Preserved Operations |
|---|---|---|---|
| `v122_purchase_first_enabled` | `system_settings` / `V122_PURCHASE_FIRST_ENABLED` | Immediately rejects new purchase-first intents/checkouts/promos with `503 PURCHASE_FIRST_SALES_DISABLED` | Pending webhooks, order verify, entitlement bind, refunds, support, legacy campaigns |
| `sales_capacity_enabled` | `system_settings` / `SALES_ENABLED` | Pauses all new checkout admission globally across legacy + V12.2 | All post-payment obligations & webhooks |
| `capacity_policy_approved` | `system_settings` / `CAPACITY_POLICY_APPROVED` | Fails closed on `live` environment new sales (`403 CAPACITY_POLICY_NOT_APPROVED`) | Existing paid orders & test environments |
| `managed_backlog_max` | `system_settings` / `MANAGED_BACKLOG_MAX` | Caps total active unbound/pending operational liabilities (`409 MANAGED_BACKLOG_LIMIT_REACHED`) | Binding existing entitlements drains backlog |

### Step-by-Step Emergency Pause Procedure (Admin Portal / API)

1. **Authenticate as verified Admin + Mint Single-Use Step-Up Token** (`POST /api/admin/stepup`).
2. **Flip Kill Switch via Audited Admin Settings Endpoint:**
   ```http
   POST /api/admin/settings
   X-Admin-StepUp-Token: <fresh_single_use_token>
   Content-Type: application/json

   {
     "v122_purchase_first_enabled": "false",
     "reason": "Incident mitigation: pausing new V12.2 purchase-first sales while investigating provider discrepancy"
   }
   ```
3. **Verify Kill Switch Active:**
   - `GET /api/app/plans` returns `"purchase_first_enabled": false`.
   - `POST /api/app/purchase-intents` returns `503 PURCHASE_FIRST_SALES_DISABLED`.
   - Existing customer can still open `/app/billing`, `/app/entitlements/:id/connect`, `/app/support?order_id=...`, and submit refund requests.
   - Pending Dodo webhooks (`POST /api/webhooks/dodopayments`) continue settling and granting entitlements cleanly (verified in `test/wp_v122_commerce_matrix.test.mjs` — `PAY-026`, `REF-007`).

---

## 3. Worker Code Rollback Compatibility

If a Cloudflare Worker deployment must be rolled back to the prior V12-B build (`043e1ee`) on staging/production:

1. **Before Rolling Back Worker Code:** Pause `v122_purchase_first_enabled = 'false'` so no new `purchase_first_v1` orders are created during the rollback window.
2. **Drain Pending Purchase-First Callbacks First (Recommended):** Check `/api/admin/orders?flow=purchase_first_v1&status=pending` — ensure any in-flight Dodo `purchase_first_v1` payments settle via V12.2 webhook routing before reverting worker code (because pre-V12.2 worker code expects `campaign_id IS NOT NULL`).
3. **Database Safety:** Because `0010_v122_purchase_first.sql` only adds nullable/defaulted columns (`order_flow DEFAULT 'legacy_campaign'`, `purchase_intent_id`, `refund_hold_state DEFAULT 'none'`, `order_revision DEFAULT 1`) and new standalone tables, legacy V12-B queries continue operating without schema failure on all legacy rows.
4. **Post-Rollback Recovery:** Any `paid_ungranted` purchase-first order captured in `order_settlement_receipts` remains durably preserved and can be idempotently repaired via Step-Up `POST /api/admin/orders/reconcile` once V12.2 is re-enabled (proven by `PAY-022`).

---

## 4. Backup & Restore Rehearsal Verification

- Local isolated SQLite backup/restore rehearsal (`DB-007`) passed with **identical cryptographic row hash** before migration, after migration `0010`, and after file-level backup & restore, with **0** `PRAGMA foreign_key_check` violations (`test/wp_v122_commerce_matrix.test.mjs` + `test/wp1_migrations.test.mjs`).
- **Staging / Production Status (`DB-008`, `DB-009`):** `BLOCKED` pending owner-provisioned remote staging D1 environment and explicit deployment authorization. Zero `--remote` D1 commands were executed in this worktree.
