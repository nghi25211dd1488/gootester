-- GOOtester V12 — Migration 0006: 100% Promo Code Engine & Atomic Redemptions
-- Strictly additive, non-destructive DDL preserving all existing tables, rows, and INV-03 snapshots.
-- Stores ONLY SHA-256 code_hash and masked code_hint at rest (NEVER plaintext promo codes).

PRAGMA defer_foreign_keys = ON;

CREATE TABLE IF NOT EXISTS promo_codes (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  code_hint TEXT NOT NULL,
  discount_pct INTEGER NOT NULL CHECK(discount_pct >= 1 AND discount_pct <= 100),
  allowed_tiers_json TEXT NOT NULL DEFAULT '["basic","standard","premium"]',
  max_redemptions INTEGER NOT NULL CHECK(max_redemptions >= 1),
  redeemed_count INTEGER NOT NULL DEFAULT 0 CHECK(redeemed_count >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'paused', 'revoked', 'exhausted')),
  expires_at TEXT,
  note TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS promo_redemptions (
  id TEXT PRIMARY KEY,
  promo_code_id TEXT NOT NULL REFERENCES promo_codes(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  campaign_id TEXT NOT NULL UNIQUE REFERENCES campaigns(id) ON DELETE RESTRICT,
  order_id TEXT NOT NULL UNIQUE REFERENCES payment_orders(id) ON DELETE RESTRICT,
  plan_tier TEXT NOT NULL CHECK(plan_tier IN ('basic', 'standard', 'premium')),
  original_amount_cents INTEGER NOT NULL CHECK(original_amount_cents > 0),
  discount_pct INTEGER NOT NULL CHECK(discount_pct >= 1 AND discount_pct <= 100),
  discount_cents INTEGER NOT NULL CHECK(discount_cents >= 0),
  final_amount_cents INTEGER NOT NULL CHECK(final_amount_cents >= 0),
  idempotency_key TEXT NOT NULL UNIQUE,
  redeemed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

ALTER TABLE payment_orders ADD COLUMN promo_code_id TEXT;
ALTER TABLE payment_orders ADD COLUMN discount_cents INTEGER DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_promo_codes_status_exp ON promo_codes(status, expires_at);
CREATE INDEX IF NOT EXISTS idx_promo_redemptions_promo ON promo_redemptions(promo_code_id, redeemed_at DESC);
CREATE INDEX IF NOT EXISTS idx_promo_redemptions_user ON promo_redemptions(user_id, redeemed_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_orders_promo ON payment_orders(promo_code_id);
