-- GOOtester V12 — Migration 0001: Non-Destructive V11 Baseline DDL
-- Additive schema bootstrap for the 13 legacy tables.
-- Zero destructive resets, zero production PII seeds, zero synthetic metric defaults,
-- zero hardcoded device serials.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  avatar_url TEXT,
  auth_provider TEXT NOT NULL DEFAULT 'email',
  email_verified INTEGER NOT NULL DEFAULT 0 CHECK(email_verified IN (0, 1)),
  password_hash TEXT,
  password_salt TEXT,
  credits INTEGER NOT NULL DEFAULT 0,
  role TEXT NOT NULL DEFAULT 'customer' CHECK(role IN ('customer', 'admin')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT UNIQUE NOT NULL,
  label TEXT NOT NULL DEFAULT 'CI / Integration Key',
  last_used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_apikeys_user ON api_keys(user_id);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY,
  hit_count INTEGER NOT NULL DEFAULT 1,
  window_start TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payment_orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  user_email TEXT NOT NULL DEFAULT '',
  campaign_id TEXT,
  plan_tier TEXT NOT NULL DEFAULT 'standard',
  amount_usd INTEGER NOT NULL DEFAULT 0,
  credits_granted INTEGER NOT NULL DEFAULT 1,
  provider TEXT NOT NULL DEFAULT 'dodopayments',
  dodo_session_id TEXT,
  dodo_payment_id TEXT,
  dodo_product_id TEXT,
  webhook_id TEXT UNIQUE,
  checkout_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_orders_user ON payment_orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_campaign ON payment_orders(campaign_id);

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS credit_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  campaign_id TEXT,
  order_id TEXT,
  plan_tier TEXT,
  delta INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ledger_user ON credit_ledger(user_id);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT,
  actor_type TEXT NOT NULL,
  event_type TEXT NOT NULL,
  target_id TEXT,
  ip_address TEXT,
  metadata_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS campaigns (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  app_package TEXT NOT NULL,
  app_name TEXT NOT NULL,
  version_name TEXT NOT NULL DEFAULT '1.0.0',
  version_code INTEGER NOT NULL DEFAULT 1,
  source_origin TEXT NOT NULL DEFAULT 'web_console',
  plan_tier TEXT NOT NULL DEFAULT 'standard',
  price_usd INTEGER NOT NULL DEFAULT 24,
  payment_status TEXT NOT NULL DEFAULT 'unpaid',
  paid_order_id TEXT,
  google_group TEXT,
  play_optin_url TEXT,
  preflight_status TEXT NOT NULL DEFAULT 'unverified',
  preflight_http_code INTEGER DEFAULT 0,
  preflight_checked_at TEXT,
  onboarding_step INTEGER NOT NULL DEFAULT 1,
  group_confirmed INTEGER NOT NULL DEFAULT 0,
  countries_confirmed INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft',
  current_day INTEGER NOT NULL DEFAULT 0,
  target_days INTEGER NOT NULL DEFAULT 14,
  buffer_days INTEGER NOT NULL DEFAULT 2,
  testers_assigned INTEGER NOT NULL DEFAULT 0,
  testers_opted_in INTEGER NOT NULL DEFAULT 0,
  avg_ram_mb REAL,
  avg_jank_pct REAL,
  crash_count INTEGER,
  anr_count INTEGER,
  last_patrol_date TEXT,
  production_answers_md TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_campaigns_user ON campaigns(user_id);
CREATE INDEX IF NOT EXISTS idx_campaigns_status ON campaigns(status);

CREATE TABLE IF NOT EXISTS daily_checkins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  campaign_id TEXT NOT NULL,
  day_number INTEGER NOT NULL,
  date_str TEXT NOT NULL,
  version_code INTEGER NOT NULL DEFAULT 1,
  testers_active INTEGER NOT NULL DEFAULT 0,
  avg_ram_mb REAL,
  avg_jank_pct REAL,
  crash_count INTEGER,
  anr_count INTEGER,
  proof_sha256 TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(campaign_id, day_number)
);
CREATE INDEX IF NOT EXISTS idx_checkins_campaign ON daily_checkins(campaign_id);

CREATE TABLE IF NOT EXISTS tester_nodes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  campaign_id TEXT NOT NULL,
  slot_index INTEGER NOT NULL,
  public_alias TEXT NOT NULL,
  flagship_model TEXT NOT NULL,
  region TEXT NOT NULL,
  android_version TEXT NOT NULL,
  opted_in INTEGER NOT NULL DEFAULT 0,
  last_run_day INTEGER NOT NULL DEFAULT 0,
  ram_pss_mb REAL,
  jank_pct REAL,
  proof_sha256 TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  internal_email TEXT,
  internal_serial TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_testers_campaign ON tester_nodes(campaign_id);

CREATE TABLE IF NOT EXISTS job_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  campaign_id TEXT NOT NULL,
  app_package TEXT NOT NULL,
  day_number INTEGER NOT NULL DEFAULT 1,
  version_code INTEGER NOT NULL DEFAULT 1,
  target_email TEXT NOT NULL DEFAULT '',
  device_serial TEXT,
  action_type TEXT NOT NULL DEFAULT 'closed_loop_tour',
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  leased_until TEXT,
  error_message TEXT,
  proof_sha256 TEXT,
  result_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_jobs_status_lease ON job_queue(status, device_serial, leased_until);

CREATE TABLE IF NOT EXISTS device_heartbeats (
  serial TEXT PRIMARY KEY,
  model TEXT NOT NULL,
  android_ver TEXT NOT NULL,
  battery TEXT,
  transport TEXT,
  accounts_json TEXT,
  total_runs INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'offline',
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
);
