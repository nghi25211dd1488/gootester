-- GOOtester Wave V16 — Migration 0013: Shareable Proof Links, Developer Referrals, Credit Wallet & Multi-App Bundles
-- Strictly additive, non-destructive, 100% idempotent DDL: zero DROP/TRUNCATE statements, zero mutation of historical rows.

PRAGMA defer_foreign_keys = ON;

-- 1. Shareable Read-Only Campaign Proof Links (PII-redacted public reports)
CREATE TABLE IF NOT EXISTS campaign_share_links (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  public_slug TEXT NOT NULL UNIQUE,
  label TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  include_screenshots INTEGER NOT NULL DEFAULT 1 CHECK (include_screenshots IN (0, 1)),
  expires_at TEXT,
  view_count INTEGER NOT NULL DEFAULT 0 CHECK (view_count >= 0),
  last_viewed_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. Developer Referral Profiles ($2 Give / $2 Get)
CREATE TABLE IF NOT EXISTS referral_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  referral_code TEXT NOT NULL UNIQUE,
  referred_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  referred_by_code TEXT,
  total_referrals INTEGER NOT NULL DEFAULT 0 CHECK (total_referrals >= 0),
  rewarded_referrals INTEGER NOT NULL DEFAULT 0 CHECK (rewarded_referrals >= 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 3. Referral Redemptions (enforces no self-referral and single claim per referee)
CREATE TABLE IF NOT EXISTS referral_redemptions (
  id TEXT PRIMARY KEY,
  referrer_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  referee_user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
  referral_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'claimed' CHECK (status IN ('claimed', 'rewarded', 'reversed')),
  referee_reward_cents INTEGER NOT NULL DEFAULT 200 CHECK (referee_reward_cents >= 0),
  referrer_reward_cents INTEGER NOT NULL DEFAULT 200 CHECK (referrer_reward_cents >= 0),
  qualifying_order_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  rewarded_at TEXT,
  CHECK (referrer_user_id != referee_user_id)
);

-- 4. Double-Entry Immutable Credit Wallet Ledger
CREATE TABLE IF NOT EXISTS credit_wallet_ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  delta_cents INTEGER NOT NULL CHECK (delta_cents != 0),
  entry_type TEXT NOT NULL CHECK (entry_type IN (
    'referral_welcome',
    'referral_reward',
    'bundle_bonus',
    'plan_redemption',
    'admin_grant',
    'reversal'
  )),
  reference_id TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, entry_type, reference_id)
);

-- 5. Multi-App Indie Credit Bundles (3-Pack +15% / 5-Pack +20% Wallet Cashback)
CREATE TABLE IF NOT EXISTS app_credit_bundles (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  bundle_code TEXT NOT NULL,
  plan_tier TEXT NOT NULL CHECK (plan_tier IN ('basic', 'standard', 'premium')),
  total_slots INTEGER NOT NULL CHECK (total_slots IN (3, 5)),
  remaining_slots INTEGER NOT NULL CHECK (remaining_slots >= 0),
  discount_pct INTEGER NOT NULL CHECK (discount_pct IN (15, 20)),
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents > 0),
  total_amount_cents INTEGER NOT NULL CHECK (total_amount_cents > 0),
  wallet_bonus_cents INTEGER NOT NULL CHECK (wallet_bonus_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'pending_payment' CHECK (status IN (
    'pending_payment',
    'active',
    'exhausted',
    'canceled',
    'refunded'
  )),
  dodo_checkout_session_id TEXT,
  dodo_payment_id TEXT,
  checkout_url TEXT,
  environment TEXT NOT NULL DEFAULT 'live' CHECK (environment IN ('test', 'live')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  activated_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 6. Hot-path Operational Indexes
CREATE INDEX IF NOT EXISTS idx_campaign_share_links_campaign_status
  ON campaign_share_links(campaign_id, status);

CREATE INDEX IF NOT EXISTS idx_credit_wallet_ledger_user_created
  ON credit_wallet_ledger(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_app_credit_bundles_user_created
  ON app_credit_bundles(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_referral_redemptions_referrer
  ON referral_redemptions(referrer_user_id);
