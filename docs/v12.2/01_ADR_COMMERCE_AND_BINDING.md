# GOOtester V12.2 — Gate G1 Commerce-First Domain, Binding, Migration & Rollback ADRs

- **Status:** Accepted for Local & Staging Implementation (Live Production Sales remain gated on Owner Decisions `O01..O09`)
- **Base Anchor:** `043e1eea947cfc24de3c851f2c5f5ab789660722`
- **Invariants Enforced:** `I01..I14`

---

## ADR-01: Canonical Order Identity & Explicit Versioned Order Flow

### Decision
Reuse `payment_orders` as the single canonical commercial order table across legacy campaign-first and V12.2 purchase-first purchases. Add explicit flow/concurrency columns via `migrations/0010_v122_purchase_first.sql`:
- `order_flow TEXT NOT NULL DEFAULT 'legacy_campaign' CHECK(order_flow IN ('legacy_campaign', 'purchase_first_v1'))`
- `purchase_intent_id TEXT` (unique when non-null)
- `refund_hold_state TEXT NOT NULL DEFAULT 'none' CHECK(refund_hold_state IN ('none', 'refund_pending', 'disputed', 'review_required', 'refunded', 'partially_refunded'))`
- `order_revision INTEGER NOT NULL DEFAULT 1`

### Rationale & Guarantees
- Every pre-existing row defaults to `order_flow = 'legacy_campaign'`; flow is NEVER inferred solely from `campaign_id IS NULL`.
- Purchase-first orders (`order_flow = 'purchase_first_v1'`) are created with `campaign_id = NULL` (`I01`). No placeholder campaign or dummy package ID is ever written.
- Webhook and return verification (`API15`, `API05`) determine the settlement flow strictly from the stored `payment_orders.order_flow`, rejecting incoming webhook metadata that attempts to downgrade or spoof flow routing (`PAY-015`).

---

## ADR-02: Global Settlement Uniqueness & Single Spendable Service Entitlement

### Decision
Introduce three additive canonical commerce tables:
1. **`order_settlement_receipts`**:
   - Global unique `order_id` (`UNIQUE(order_id)`) AND partial unique `(provider, environment, provider_payment_id)` where `provider_payment_id IS NOT NULL`.
   - `source_type IN ('dodo_paid', 'promo_100', 'legacy_backfill')`.
   - Acts as the shared global issuance registry consulted by BOTH `purchase_first_v1` and `legacy_campaign` settlement paths (`PAY-018`).
   - `$0` promo redemptions insert `source_type = 'promo_100'`, `provider = 'promo_100'`, `provider_payment_id = NULL`, `amount_cents = 0` — NEVER inserting into `payment_fulfillments` and NEVER inflating cash revenue metrics (`I03`, `PROMO-002`).
2. **`service_entitlements`**:
   - Global unique `order_id` (`UNIQUE(order_id)`).
   - Independent lifecycle axes:
     - `state IN ('available', 'bound', 'in_service', 'completed', 'revoked', 'expired')`
     - `hold_state IN ('none', 'refund_pending', 'disputed', 'review_required')`
     - `revision INTEGER NOT NULL DEFAULT 1` (optimistic concurrency fencing token)
   - Immutable `plan_snapshot_id`, `plan_tier`, `amount_cents`, `currency`, `target_testers`, `service_days`, `buffer_days`, `terms_version`.
   - Zero transferable wallet or cash balance semantics (`I04`).
3. **`entitlement_bindings`**:
   - Immutable 1-to-1 binding claim with `UNIQUE(entitlement_id)`, `UNIQUE(order_id)`, and `UNIQUE(campaign_id)`.
   - References `user_id`, `application_id`, `campaign_id`, `plan_snapshot_id`, and `idempotency_key`.

### Legacy Compatibility Projection at Bind Time
When a `service_entitlement` binds to a real campaign (`POST /api/app/entitlements/:id/bind`):
- Existing setup, QA launch, report, and admin APIs read `campaign_entitlements`.
- Bind inserts a **non-spendable projection** into `campaign_entitlements` referencing the same `order_id` and `plan_snapshot_id` (`source_type = 'dodo_paid'` for monetary orders, `'admin_waiver'` for `$0` promo matching V12-A/B CHECK constraint), with `reason` explicitly marking it as a projection of `service_entitlements:<id>`.
- Bind NEVER inserts into `payment_fulfillments` (cash settlement already occurred once at settlement time in `order_settlement_receipts`).
- Bind NEVER starts `service_windows`, NEVER creates human `tester_assignments`, and NEVER enqueues `qa_jobs` (`BIND-012`, `I04`, `I07`).

---

## ADR-03: D1-Safe Atomic Concurrency & Compensation Design

### Problem (`I10`)
In Cloudflare D1 (and SQLite `BEGIN IMMEDIATE` batches), a conditional `UPDATE ... WHERE revision = ?` that matches `0` rows succeeds without raising an error; subsequent statements in the same `batch()` would still execute unless fenced.

### Solution
1. **Intent Consumption (`API04` Checkout & `API12` Promo Redeem)**:
   - Execute a standalone atomic conditional claim BEFORE calling Dodo or inserting orders:
     ```sql
     UPDATE purchase_intents
     SET status = 'consuming', revision = revision + 1, updated_at = datetime('now')
     WHERE id = ? AND user_id = ? AND status = 'open' AND revision = ? AND expires_at > datetime('now')
     ```
   - Require `changes === 1`. If `changes !== 1`, inspect persisted intent/order state to return either idempotent replay (same key & same payload), `409 IDEMPOTENCY_CONFLICT` (same key, different payload), `409 QUOTE_EXPIRED`, or `409 INTENT_ALREADY_CONSUMED`.
   - This serializes 20-way checkout races (`PAY-003`, `PAY-004`) AND concurrent pay-vs-promo races on the same intent (`PROMO-006`).
2. **Atomic Entitlement Bind (`API10`) vs Refund Hold (`API14`)**:
   - Both operations serialize on the SAME row & `revision` in `service_entitlements`:
     - **Bind claim**:
       ```sql
       UPDATE service_entitlements
       SET state = 'bound', revision = revision + 1, updated_at = datetime('now')
       WHERE id = ? AND user_id = ? AND state = 'available' AND hold_state = 'none' AND revision = ?
         AND (valid_until IS NULL OR valid_until > datetime('now'))
       ```
       Require `changes === 1`. Only after winning the claim do we execute the transactional `DB.batch([...])` creating/reusing `applications`, creating/updating `campaigns`, inserting `entitlement_bindings` (with `UNIQUE(entitlement_id)`, `UNIQUE(order_id)`, `UNIQUE(campaign_id)`), inserting the `campaign_entitlements` projection, updating `payment_orders.campaign_id` & `capacity_reservations.campaign_id`, and recording `idempotency_receipts` + `audit_logs`.
       If `DB.batch()` fails mid-way (fault injection `BIND-010`), an explicit compensation statement reverts `service_entitlements` back to `state = 'available'` (incrementing `revision`), guaranteeing all-or-nothing integrity with zero orphan apps/campaigns/projections.
     - **Refund hold claim**:
       ```sql
       UPDATE service_entitlements
       SET hold_state = 'refund_pending', revision = revision + 1, updated_at = datetime('now')
       WHERE order_id = ? AND user_id = ? AND state IN ('available', 'bound') AND hold_state = 'none' AND revision = ?
       ```
       Require `changes === 1` before persisting `order_refund_requests`.
   - Under a 20-way bind-vs-bind (`BIND-005`) or refund-vs-bind (`BIND-013`) race, SQLite `BEGIN IMMEDIATE`/single-statement write serialization guarantees at most one winner.

---

## ADR-04: Shared Global Quota for Unbound 100% Promo Codes

### Decision
- Reuse `promo_codes` directly (`code_hash`, `code_hint`, `max_redemptions`, `redeemed_count`, `status`, `expires_at`, `allowed_tiers_json`).
- Add `order_promo_claims` (`UNIQUE(order_id)`, `UNIQUE(purchase_intent_id)`, `UNIQUE(idempotency_key)`) for purchase-first unbound promo redemptions (`API11`, `API12`).
- Both legacy `redeemPromoCode` and purchase-first `redeemUnboundPromoCode` execute the IDENTICAL atomic conditional claim on `promo_codes`:
  ```sql
  UPDATE promo_codes
  SET redeemed_count = redeemed_count + 1,
      status = CASE WHEN redeemed_count + 1 >= max_redemptions THEN 'exhausted' ELSE status END,
      updated_at = datetime('now')
  WHERE id = ? AND status = 'active' AND redeemed_count < max_redemptions
    AND (expires_at IS NULL OR expires_at > datetime('now'))
  ```
- Under 20 concurrent mixed legacy + purchase-first requests when 1 use remains (`PROMO-004`), at most 1 succeeds globally; any downstream failure runs `compensatePromoClaim()`.
- Zero Dodo API calls, zero `payment_fulfillments` rows, zero cash revenue inflation (`PROMO-002`, `PROMO-007`).

---

## ADR-05: Migration Numbering (`0010`) & Lossless Legacy Backfill

### Decision
- Migration file: `migrations/0010_v122_purchase_first.sql` (`0007..0009` reserved by parallel V12-D/V12-E/V12-F branches).
- Strictly additive DDL: zero `DROP TABLE`, zero `TRUNCATE TABLE`, zero mutation of legacy rows' historical `amount_usd` / `amount_cents` (`$14/$24/$49`).
- Idempotent backfill step in `scripts/migrate_reconcile.mjs`:
  - Existing settled legacy `payment_orders` (having valid `campaign_entitlements` and non-anomalous provenance) receive:
    - One `order_settlement_receipts` row (`source_type = 'legacy_backfill'` or `'promo_100'`, `UNIQUE(order_id)`).
    - One `service_entitlements` row with **`state = 'bound'`** (or `'revoked'` if refunded; `hold_state = 'disputed'` if disputed) — **ZERO newly spendable `'available'` rights are ever created during migration (`DB-003`)**.
    - One `entitlement_bindings` row linking `(entitlement_id, order_id, campaign_id, application_id)`.
  - Legacy ambiguous / orphaned / duplicate-payment orders (already in `legacy_quarantine` or lacking consistent linkage) are NOT promoted to verified or available; they are classified into `legacy_reconciliation` for manual review (`DB-004`).

---

## ADR-06: Capacity Policy, Unbound Liabilities & Feature Flag Rollback (`I06`, `I11`)

### Decision
- **Capacity Modes**:
  - `strict_pre_enrolled` (default fail-closed): checks real verified consented human supply via Gale-Ryser exact bipartite check (`getPlanAvailability`), counting active unbound holds and committed unbound entitlements as real liabilities (`CAP-001`, `CAP-002`). On bind, if an unbound hold expired and supply dropped, bind revalidates capacity and sets campaign to `blocked_capacity` / waiting state without starting service (`CAP-003`).
  - `managed_on_demand` (only when explicitly enabled in `system_settings` with `sales_recruitment_mode = 'managed_on_demand'`): enforces finite backlog cap via `system_settings.managed_backlog_max` (blocking new purchases with `409 MANAGED_BACKLOG_FULL` and clear lead-time notice when active unbound + pending bound liabilities reach the configured limit, `CAP-004`).
  - Hardware QA identities (`qa_approved_identities` / `registered_devices`) are NEVER counted toward human tester supply (`CAP-006`).
- **Feature Flag Kill Switch (`v122_purchase_first_enabled`)**:
  - Controlled via `env.V122_PURCHASE_FIRST_ENABLED` or `system_settings.v122_purchase_first_enabled` (and `SALES_ENABLED` / `sales_capacity_enabled`).
  - When purchase-first sales are disabled (`false`), ONLY new purchase-first intent/checkout creation (`POST /api/app/purchase-intents`, `POST /api/app/purchases/checkout`, `POST /api/app/purchases/promo/redeem`) returns `503 PURCHASE_FIRST_SALES_DISABLED`.
  - All existing paid obligations — reading `/api/app/overview`, `/api/app/purchases`, `/api/app/entitlements`, verifying pending orders (`API05`), processing in-flight Dodo webhooks (`API15`, `PAY-026`), binding already-paid available entitlements (`API10`), requesting refunds (`API14`, `REF-007`), and opening support tickets (`API18`) — remain 100% operational (`I11`, `DB-009`).
