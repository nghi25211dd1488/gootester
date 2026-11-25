-- GOOtester V12.2 — Migration 0010: Commerce-First Purchase, Entitlement & Atomic Binding Domain
-- Strictly additive, non-destructive DDL preserving all V11 / V12-A / V12-B / V12-C tables and rows.
-- Numbered 0010 to reserve 0007..0009 for parallel hardware/MCP branches while applying cleanly
-- standalone after 0001..0006 and merging without collision.

PRAGMA defer_foreign_keys = ON;

-- 1. Additive versioned commerce columns on canonical payment_orders
ALTER TABLE payment_orders ADD COLUMN order_flow TEXT NOT NULL DEFAULT 'legacy_campaign'
  CHECK(order_flow IN ('legacy_campaign', 'purchase_first_v1'));
ALTER TABLE payment_orders ADD COLUMN purchase_intent_id TEXT;
ALTER TABLE payment_orders ADD COLUMN refund_hold_state TEXT NOT NULL DEFAULT 'none'
  CHECK(refund_hold_state IN ('none', 'refund_pending', 'disputed', 'review_required', 'refunded', 'partially_refunded'));
ALTER TABLE payment_orders ADD COLUMN order_revision INTEGER NOT NULL DEFAULT 1
  CHECK(order_revision >= 1);

-- 2. Additive order linkage on v12b_support_tickets so unbound orders can open support without campaign_id
ALTER TABLE v12b_support_tickets ADD COLUMN order_id TEXT REFERENCES payment_orders(id) ON DELETE RESTRICT;

-- 3. Non-financial Purchase Intents (persists plan choice & quote snapshot through auth/refresh/back)
CREATE TABLE IF NOT EXISTS purchase_intents (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  plan_tier TEXT NOT NULL CHECK(plan_tier IN ('basic', 'standard', 'premium')),
  plan_snapshot_id TEXT NOT NULL REFERENCES plan_snapshots(id) ON DELETE RESTRICT,
  quote_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  target_testers INTEGER NOT NULL CHECK(target_testers > 0),
  service_days INTEGER NOT NULL CHECK(service_days > 0),
  buffer_days INTEGER NOT NULL DEFAULT 0 CHECK(buffer_days >= 0),
  terms_version TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'consuming', 'consumed', 'expired', 'cancelled')),
  order_id TEXT REFERENCES payment_orders(id) ON DELETE RESTRICT,
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 4. Global Order-Level Settlement & Issuance Registry (cross-flow uniqueness for legacy + purchase_first_v1)
CREATE TABLE IF NOT EXISTS order_settlement_receipts (
  id TEXT PRIMARY KEY,
  order_id TEXT UNIQUE NOT NULL REFERENCES payment_orders(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  order_flow TEXT NOT NULL CHECK(order_flow IN ('legacy_campaign', 'purchase_first_v1')),
  source_type TEXT NOT NULL CHECK(source_type IN ('dodo_paid', 'promo_100', 'legacy_backfill')),
  provider TEXT NOT NULL DEFAULT 'dodopayments',
  environment TEXT NOT NULL CHECK(environment IN ('test', 'live')),
  provider_payment_id TEXT,
  amount_cents INTEGER NOT NULL CHECK(amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  verified_event_id TEXT,
  settled_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 5. Order-Level Service Entitlements (one unit per verified order; independent state + hold_state + revision)
CREATE TABLE IF NOT EXISTS service_entitlements (
  id TEXT PRIMARY KEY,
  order_id TEXT UNIQUE NOT NULL REFERENCES payment_orders(id) ON DELETE RESTRICT,
  settlement_receipt_id TEXT UNIQUE REFERENCES order_settlement_receipts(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  source_type TEXT NOT NULL CHECK(source_type IN ('dodo_paid', 'promo_100', 'legacy_backfill')),
  plan_snapshot_id TEXT REFERENCES plan_snapshots(id) ON DELETE RESTRICT,
  plan_tier TEXT NOT NULL CHECK(plan_tier IN ('basic', 'standard', 'premium')),
  amount_cents INTEGER NOT NULL CHECK(amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  target_testers INTEGER NOT NULL CHECK(target_testers > 0),
  service_days INTEGER NOT NULL CHECK(service_days > 0),
  buffer_days INTEGER NOT NULL DEFAULT 0 CHECK(buffer_days >= 0),
  terms_version TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'available' CHECK(state IN (
    'available', 'bound', 'in_service', 'completed', 'revoked', 'expired'
  )),
  hold_state TEXT NOT NULL DEFAULT 'none' CHECK(hold_state IN (
    'none', 'refund_pending', 'disputed', 'review_required'
  )),
  hold_reason TEXT,
  valid_until TEXT,
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1),
  granted_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 6. Immutable One-to-One Entitlement Bindings (1 entitlement <-> 1 order <-> 1 real campaign)
CREATE TABLE IF NOT EXISTS entitlement_bindings (
  id TEXT PRIMARY KEY,
  entitlement_id TEXT UNIQUE NOT NULL REFERENCES service_entitlements(id) ON DELETE RESTRICT,
  order_id TEXT UNIQUE NOT NULL REFERENCES payment_orders(id) ON DELETE RESTRICT,
  campaign_id TEXT UNIQUE NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  application_id TEXT REFERENCES applications(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  plan_snapshot_id TEXT REFERENCES plan_snapshots(id) ON DELETE RESTRICT,
  idempotency_key TEXT UNIQUE,
  bound_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 7. Order-Level 100% Promo Claims (shares atomic promo_codes.redeemed_count quota with legacy promo_redemptions)
CREATE TABLE IF NOT EXISTS order_promo_claims (
  id TEXT PRIMARY KEY,
  promo_code_id TEXT NOT NULL REFERENCES promo_codes(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  purchase_intent_id TEXT UNIQUE NOT NULL REFERENCES purchase_intents(id) ON DELETE RESTRICT,
  order_id TEXT UNIQUE NOT NULL REFERENCES payment_orders(id) ON DELETE RESTRICT,
  plan_tier TEXT NOT NULL CHECK(plan_tier IN ('basic', 'standard', 'premium')),
  original_amount_cents INTEGER NOT NULL CHECK(original_amount_cents > 0),
  discount_pct INTEGER NOT NULL CHECK(discount_pct >= 1 AND discount_pct <= 100),
  discount_cents INTEGER NOT NULL CHECK(discount_cents >= 0),
  final_amount_cents INTEGER NOT NULL CHECK(final_amount_cents >= 0),
  idempotency_key TEXT UNIQUE NOT NULL,
  redeemed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 8. Order-Level Refund Requests (supports unbound paid orders without campaign_id as well as bound orders)
CREATE TABLE IF NOT EXISTS order_refund_requests (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES payment_orders(id) ON DELETE RESTRICT,
  entitlement_id TEXT REFERENCES service_entitlements(id) ON DELETE RESTRICT,
  campaign_id TEXT REFERENCES campaigns(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'requested' CHECK(status IN (
    'requested', 'reviewing', 'approved', 'denied',
    'refund_pending', 'refunded', 'partially_refunded', 'canceled'
  )),
  requested_amount_cents INTEGER CHECK(requested_amount_cents IS NULL OR requested_amount_cents >= 0),
  approved_amount_cents INTEGER CHECK(approved_amount_cents IS NULL OR approved_amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  policy_version TEXT NOT NULL,
  reason TEXT NOT NULL,
  decision_reason TEXT,
  decided_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  decided_at TEXT,
  provider_refund_id TEXT,
  idempotency_key TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Indexes & Partial Uniqueness Guards
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_purchase_intent
  ON payment_orders(purchase_intent_id) WHERE purchase_intent_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payment_orders_flow_state
  ON payment_orders(order_flow, lifecycle_state, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_v12b_support_tickets_order
  ON v12b_support_tickets(order_id) WHERE order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_purchase_intents_user_status
  ON purchase_intents(user_id, status, expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_purchase_intents_order
  ON purchase_intents(order_id) WHERE order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_order_settlement_receipts_provider_payment
  ON order_settlement_receipts(provider, environment, provider_payment_id)
  WHERE provider_payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_order_settlement_receipts_user
  ON order_settlement_receipts(user_id, settled_at DESC);

CREATE INDEX IF NOT EXISTS idx_service_entitlements_user_state
  ON service_entitlements(user_id, state, hold_state, granted_at DESC);
CREATE INDEX IF NOT EXISTS idx_service_entitlements_state_age
  ON service_entitlements(state, hold_state, granted_at ASC);

CREATE INDEX IF NOT EXISTS idx_entitlement_bindings_user
  ON entitlement_bindings(user_id, bound_at DESC);
CREATE INDEX IF NOT EXISTS idx_entitlement_bindings_app
  ON entitlement_bindings(application_id);

CREATE INDEX IF NOT EXISTS idx_order_promo_claims_promo
  ON order_promo_claims(promo_code_id, redeemed_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_promo_claims_user
  ON order_promo_claims(user_id, redeemed_at DESC);

CREATE INDEX IF NOT EXISTS idx_order_refund_requests_order
  ON order_refund_requests(order_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_refund_requests_user
  ON order_refund_requests(user_id, status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_order_refund_requests_provider_refund
  ON order_refund_requests(provider_refund_id) WHERE provider_refund_id IS NOT NULL;
