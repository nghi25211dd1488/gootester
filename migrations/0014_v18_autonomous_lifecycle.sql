-- GOOtester Wave V18 — Migration 0014: Autonomous Lifecycle (Dodo Subscriptions, Daily QA Rollups & Campaign QA Config)
-- Strictly additive, non-destructive, 100% idempotent DDL: zero DROP/TRUNCATE statements, zero mutation of historical rows.

PRAGMA defer_foreign_keys = ON;

-- 1. Authoritative Dodo Payments Subscription Lifecycle Ledger (BP-01)
CREATE TABLE IF NOT EXISTS dodo_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  user_email TEXT,
  order_id TEXT REFERENCES payment_orders(id) ON DELETE SET NULL,
  entitlement_id TEXT,
  campaign_id TEXT REFERENCES campaigns(id) ON DELETE SET NULL,
  plan_tier TEXT NOT NULL CHECK (plan_tier IN ('basic', 'standard', 'premium')),
  dodo_product_id TEXT,
  dodo_customer_id TEXT,
  environment TEXT NOT NULL DEFAULT 'live' CHECK (environment IN ('test', 'live')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN (
    'pending',
    'active',
    'on_hold',
    'paused',
    'cancelled',
    'expired',
    'failed'
  )),
  billing_interval TEXT NOT NULL DEFAULT 'monthly',
  amount_cents INTEGER NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  current_period_start TEXT,
  current_period_end TEXT,
  renewal_count INTEGER NOT NULL DEFAULT 0 CHECK (renewal_count >= 0),
  last_payment_id TEXT,
  last_event_id TEXT,
  last_event_type TEXT,
  metadata_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. Verified Automated Daily QA Rollups per Campaign & UTC Date (BP-07 / BP-08)
CREATE TABLE IF NOT EXISTS campaign_qa_daily_rollups (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  patrol_date TEXT NOT NULL,
  day_number INTEGER NOT NULL DEFAULT 1 CHECK (day_number >= 1),
  latest_job_id TEXT,
  latest_run_id TEXT,
  device_id TEXT,
  session_mode TEXT NOT NULL DEFAULT 'anonymous_smoke' CHECK (session_mode IN (
    'multi_account_verified',
    'anonymous_smoke',
    'android_multi_user',
    'mixed'
  )),
  outcome TEXT NOT NULL DEFAULT 'passed' CHECK (outcome IN (
    'passed',
    'smoke_passed',
    'partial',
    'failed',
    'inconclusive',
    'missed_offline'
  )),
  accounts_planned INTEGER NOT NULL DEFAULT 0 CHECK (accounts_planned >= 0),
  accounts_passed INTEGER NOT NULL DEFAULT 0 CHECK (accounts_passed >= 0),
  accounts_failed INTEGER NOT NULL DEFAULT 0 CHECK (accounts_failed >= 0),
  accounts_blocked INTEGER NOT NULL DEFAULT 0 CHECK (accounts_blocked >= 0),
  screenshots_count INTEGER NOT NULL DEFAULT 0 CHECK (screenshots_count >= 0),
  logcats_count INTEGER NOT NULL DEFAULT 0 CHECK (logcats_count >= 0),
  ram_pss_mb REAL,
  jank_pct REAL,
  crash_count INTEGER,
  anr_count INTEGER,
  summary_note TEXT,
  digest_email_sent_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (campaign_id, patrol_date)
);

-- 3. Per-Campaign Autonomous QA Execution Configuration (BP-04 / BP-06 / BP-11)
CREATE TABLE IF NOT EXISTS campaign_qa_config (
  campaign_id TEXT PRIMARY KEY REFERENCES campaigns(id) ON DELETE CASCADE,
  login_recipe_mode TEXT NOT NULL DEFAULT 'auto' CHECK (login_recipe_mode IN (
    'auto',
    'ui_credential_form',
    'deeplink_token_auth',
    'intent_qa_fixture',
    'android_multi_user',
    'anonymous_guest_flow'
  )),
  target_accounts_per_day INTEGER NOT NULL DEFAULT 12 CHECK (target_accounts_per_day BETWEEN 1 AND 25),
  android_user_id INTEGER CHECK (android_user_id IS NULL OR android_user_id >= 0),
  allow_session_clear INTEGER NOT NULL DEFAULT 1 CHECK (allow_session_clear IN (0, 1)),
  daily_digest_enabled INTEGER NOT NULL DEFAULT 1 CHECK (daily_digest_enabled IN (0, 1)),
  auto_report_enabled INTEGER NOT NULL DEFAULT 1 CHECK (auto_report_enabled IN (0, 1)),
  ui_selectors_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 4. Operational Indexes
CREATE INDEX IF NOT EXISTS idx_dodo_subscriptions_user_status
  ON dodo_subscriptions(user_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_dodo_subscriptions_campaign
  ON dodo_subscriptions(campaign_id, status);

CREATE INDEX IF NOT EXISTS idx_campaign_qa_daily_rollups_camp_date
  ON campaign_qa_daily_rollups(campaign_id, patrol_date DESC);

CREATE INDEX IF NOT EXISTS idx_campaign_qa_daily_rollups_outcome
  ON campaign_qa_daily_rollups(outcome, patrol_date DESC);
