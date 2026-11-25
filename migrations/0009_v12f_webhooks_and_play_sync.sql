-- GOOtester V12-F — Migration 0009: Signed Outbound Customer Webhooks, Deliveries & Play Track Sync Events
-- Adds:
-- 1. `customer_webhooks` (tenant-scoped outbound webhook subscriptions with AES-256-GCM encrypted signing secrets;
--    zero plaintext signing secrets persisted in D1)
-- 2. `webhook_deliveries` (append-only delivery audit trail with payload SHA-256 & HTTP status)
-- 3. `play_track_sync_events` (non-secret Google Play Developer API v3 closed-track discovery & Google Group merge log;
--    zero Service Account keys or OAuth access tokens persisted)
-- Strictly additive, non-destructive DDL preserving all existing tables, rows, and C-025 human-tester isolation.

PRAGMA defer_foreign_keys = ON;

CREATE TABLE IF NOT EXISTS customer_webhooks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  campaign_id TEXT REFERENCES campaigns(id) ON DELETE RESTRICT,
  label TEXT NOT NULL,
  target_url TEXT NOT NULL,
  events_json TEXT NOT NULL,
  secret_ciphertext_b64 TEXT NOT NULL,
  secret_iv_b64 TEXT NOT NULL,
  secret_key_version INTEGER NOT NULL DEFAULT 1,
  secret_prefix TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','disabled')),
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  last_delivered_at TEXT,
  last_status_code INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  webhook_id TEXT NOT NULL REFERENCES customer_webhooks(id) ON DELETE RESTRICT,
  campaign_id TEXT REFERENCES campaigns(id) ON DELETE RESTRICT,
  event_type TEXT NOT NULL,
  event_id TEXT NOT NULL,
  target_url TEXT NOT NULL,
  payload_sha256 TEXT NOT NULL,
  http_status INTEGER,
  delivery_status TEXT NOT NULL CHECK(delivery_status IN ('delivered','failed','blocked_ssrf')),
  error_message TEXT,
  duration_ms INTEGER,
  delivered_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS play_track_sync_events (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  app_package TEXT NOT NULL,
  sync_mode TEXT NOT NULL,
  track_name TEXT NOT NULL,
  google_group TEXT NOT NULL,
  google_groups_count INTEGER NOT NULL DEFAULT 1,
  latest_version_code INTEGER,
  latest_version_name TEXT,
  release_status TEXT,
  edit_committed INTEGER NOT NULL DEFAULT 0 CHECK(edit_committed IN (0,1)),
  country_targeting_json TEXT,
  synced_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_customer_webhooks_user_status
  ON customer_webhooks(user_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_customer_webhooks_campaign_status
  ON customer_webhooks(campaign_id, status);
CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_webhook_time
  ON webhook_deliveries(webhook_id, delivered_at DESC);
CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_campaign_time
  ON webhook_deliveries(campaign_id, delivered_at DESC);
CREATE INDEX IF NOT EXISTS idx_play_track_sync_events_campaign_time
  ON play_track_sync_events(campaign_id, synced_at DESC);
