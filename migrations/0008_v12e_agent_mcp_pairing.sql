-- GOOtester V12-E — Migration 0008: AI-Agent Scoped API v2, 1-Click Device Pairing & Plan Trigger Quotas
-- Adds:
-- 1. `agent_device_pairings` (OAuth RFC 8628-style 1-click pairing with SHA-256 hashed device_code and
--    AES-256-GCM encrypted one-time key delivery using device_code_hash as AAD; zero plaintext keys in D1)
-- 2. `agent_trigger_quotas` (per-campaign UTC-day trigger quotas by plan tier: basic=5, standard=15, premium=40)
-- Strictly additive, non-destructive DDL preserving all existing tables, rows, and C-025 human-tester isolation.

PRAGMA defer_foreign_keys = ON;

CREATE TABLE IF NOT EXISTS agent_device_pairings (
  id TEXT PRIMARY KEY,
  device_code_hash TEXT NOT NULL UNIQUE,
  user_code TEXT NOT NULL UNIQUE,
  client_name TEXT NOT NULL,
  requested_scopes_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','consumed','denied','expired')),
  user_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
  campaign_id TEXT REFERENCES campaigns(id) ON DELETE RESTRICT,
  issued_key_cipher_b64 TEXT,
  issued_key_iv_b64 TEXT,
  issued_key_tag_b64 TEXT,
  api_key_id TEXT REFERENCES api_keys(id) ON DELETE RESTRICT,
  poll_count INTEGER NOT NULL DEFAULT 0,
  last_polled_at TEXT,
  expires_at TEXT NOT NULL,
  approved_at TEXT,
  consumed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS agent_trigger_quotas (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  quota_date TEXT NOT NULL,
  plan_tier TEXT NOT NULL,
  daily_limit INTEGER NOT NULL,
  used_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(campaign_id, quota_date)
);

CREATE INDEX IF NOT EXISTS idx_agent_device_pairings_status_exp
  ON agent_device_pairings(status, expires_at);
CREATE INDEX IF NOT EXISTS idx_agent_device_pairings_user_created
  ON agent_device_pairings(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_trigger_quotas_campaign_date
  ON agent_trigger_quotas(campaign_id, quota_date);
