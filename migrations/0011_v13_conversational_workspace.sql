-- GOOtester V13 — Migration 0011: Conversational Operating Workspace & Durable Event Journal
-- Strictly additive, non-destructive DDL (I13): zero DROP/TRUNCATE, zero mutation of historical
-- payment_orders, service_entitlements, campaigns, qa_runs, or system_settings rows.

PRAGMA defer_foreign_keys = ON;

-- 1. Durable Tenant-Scoped Conversation Threads (account_guide, campaign, support)
CREATE TABLE IF NOT EXISTS workspace_threads (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  kind TEXT NOT NULL CHECK(kind IN ('account_guide', 'campaign', 'support')),
  scope_id TEXT NOT NULL CHECK(LENGTH(scope_id) >= 1 AND LENGTH(scope_id) <= 160),
  title TEXT NOT NULL CHECK(LENGTH(title) >= 1 AND LENGTH(title) <= 200),
  subtitle TEXT NOT NULL DEFAULT '' CHECK(LENGTH(subtitle) <= 300),
  status_label TEXT NOT NULL DEFAULT '' CHECK(LENGTH(status_label) <= 120),
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1),
  last_seq INTEGER NOT NULL DEFAULT 0 CHECK(last_seq >= 0),
  last_activity_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, kind, scope_id)
);

-- 2. Append-Only Typed Message Envelopes (conforms to contracts/message.schema.json)
CREATE TABLE IF NOT EXISTS workspace_messages (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  thread_id TEXT NOT NULL REFERENCES workspace_threads(id) ON DELETE RESTRICT,
  seq INTEGER NOT NULL CHECK(seq >= 1),
  kind TEXT NOT NULL CHECK(LENGTH(kind) >= 1 AND LENGTH(kind) <= 64),
  author_kind TEXT NOT NULL CHECK(author_kind IN ('system', 'assistant', 'customer', 'support_agent', 'client')),
  schema_version INTEGER NOT NULL DEFAULT 1 CHECK(schema_version >= 1),
  template_key TEXT CHECK(template_key IS NULL OR LENGTH(template_key) <= 100),
  safe_text TEXT NOT NULL DEFAULT '' CHECK(LENGTH(safe_text) <= 8192),
  payload_json TEXT NOT NULL DEFAULT '{}' CHECK(LENGTH(payload_json) <= 16384),
  actions_json TEXT NOT NULL DEFAULT '[]' CHECK(LENGTH(actions_json) <= 16384),
  source_event_id TEXT,
  supersedes_id TEXT REFERENCES workspace_messages(id) ON DELETE RESTRICT,
  client_message_id TEXT CHECK(client_message_id IS NULL OR LENGTH(client_message_id) <= 128),
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(thread_id, seq)
);

-- 3. Durable Monotonic Event Outbox / Journal (replaces capped LIMIT 30/20 snapshot window)
CREATE TABLE IF NOT EXISTS workspace_events (
  cursor INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT UNIQUE NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  thread_id TEXT REFERENCES workspace_threads(id) ON DELETE RESTRICT,
  source_kind TEXT NOT NULL CHECK(LENGTH(source_kind) >= 1 AND LENGTH(source_kind) <= 64),
  source_id TEXT NOT NULL CHECK(LENGTH(source_id) >= 1 AND LENGTH(source_id) <= 160),
  source_revision INTEGER NOT NULL DEFAULT 1 CHECK(source_revision >= 1),
  event_type TEXT NOT NULL CHECK(LENGTH(event_type) >= 1 AND LENGTH(event_type) <= 80),
  payload_json TEXT NOT NULL DEFAULT '{}' CHECK(LENGTH(payload_json) <= 16384),
  dedup_key TEXT NOT NULL CHECK(LENGTH(dedup_key) >= 1 AND LENGTH(dedup_key) <= 240),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, dedup_key)
);

-- 4. Idempotent Action Execution & Confirmation Receipts (A01..A32)
CREATE TABLE IF NOT EXISTS workspace_action_receipts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  thread_id TEXT REFERENCES workspace_threads(id) ON DELETE RESTRICT,
  action_id TEXT NOT NULL CHECK(LENGTH(action_id) >= 1 AND LENGTH(action_id) <= 64),
  action_type TEXT NOT NULL CHECK(LENGTH(action_type) >= 1 AND LENGTH(action_type) <= 64),
  entity_kind TEXT NOT NULL CHECK(LENGTH(entity_kind) >= 1 AND LENGTH(entity_kind) <= 64),
  entity_id TEXT,
  request_key TEXT NOT NULL CHECK(LENGTH(request_key) >= 1 AND LENGTH(request_key) <= 160),
  payload_digest TEXT NOT NULL CHECK(LENGTH(payload_digest) >= 16 AND LENGTH(payload_digest) <= 128),
  state TEXT NOT NULL CHECK(state IN (
    'offered', 'editing', 'review', 'submitted', 'pending_external',
    'reconciling', 'succeeded', 'rejected', 'failed', 'needs_review',
    'expired', 'cancelled'
  )),
  expected_revision INTEGER NOT NULL DEFAULT 1 CHECK(expected_revision >= 0),
  confirmation_mode TEXT NOT NULL DEFAULT 'none' CHECK(confirmation_mode IN ('none', 'explicit', 'step_up')),
  confirmation_nonce TEXT UNIQUE,
  result_json TEXT CHECK(result_json IS NULL OR LENGTH(result_json) <= 16384),
  error_code TEXT,
  error_message TEXT CHECK(error_message IS NULL OR LENGTH(error_message) <= 1024),
  expires_at TEXT,
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, request_key)
);

-- 5. Monotonic Per-Thread Read Markers
CREATE TABLE IF NOT EXISTS workspace_read_states (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  thread_id TEXT NOT NULL REFERENCES workspace_threads(id) ON DELETE RESTRICT,
  last_read_seq INTEGER NOT NULL DEFAULT 0 CHECK(last_read_seq >= 0),
  muted INTEGER NOT NULL DEFAULT 0 CHECK(muted IN (0, 1)),
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY(user_id, thread_id)
);

-- 6. Short-Lived Safe Workflow Drafts (strictly whitelisted fields; zero secrets)
CREATE TABLE IF NOT EXISTS workspace_drafts (
  id TEXT NOT NULL CHECK(LENGTH(id) >= 1 AND LENGTH(id) <= 128),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  thread_id TEXT REFERENCES workspace_threads(id) ON DELETE RESTRICT,
  draft_type TEXT NOT NULL CHECK(draft_type IN (
    'connect_app', 'setup_manual', 'support_ticket', 'support_reply',
    'checkout_review', 'composer_note', 'retest_request', 'refund_request',
    'webhook_config'
  )),
  safe_fields_json TEXT NOT NULL DEFAULT '{}' CHECK(LENGTH(safe_fields_json) <= 32768),
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1),
  expires_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY(user_id, id)
);

-- 7. Server-Persisted Safe Workspace Preferences (dark/light, reduced motion, panel, AI opt-in OFF default)
CREATE TABLE IF NOT EXISTS workspace_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT,
  theme TEXT NOT NULL DEFAULT 'dark' CHECK(theme IN ('dark', 'light', 'system')),
  reduced_motion INTEGER NOT NULL DEFAULT 0 CHECK(reduced_motion IN (0, 1)),
  inspector_open INTEGER NOT NULL DEFAULT 0 CHECK(inspector_open IN (0, 1)),
  sidebar_pins_json TEXT NOT NULL DEFAULT '[]' CHECK(LENGTH(sidebar_pins_json) <= 4096),
  ai_opt_in INTEGER NOT NULL DEFAULT 0 CHECK(ai_opt_in IN (0, 1)),
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Tenant-Scoped Indexes & Partial Uniqueness Guards
CREATE INDEX IF NOT EXISTS idx_workspace_threads_user_activity
  ON workspace_threads(user_id, last_activity_at DESC, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_workspace_messages_tenant_thread_seq
  ON workspace_messages(user_id, thread_id, seq);

CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_messages_source_dedup
  ON workspace_messages(thread_id, source_event_id, template_key)
  WHERE source_event_id IS NOT NULL AND template_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_messages_client_dedup
  ON workspace_messages(thread_id, client_message_id)
  WHERE client_message_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_workspace_events_user_cursor
  ON workspace_events(user_id, cursor);

CREATE INDEX IF NOT EXISTS idx_workspace_events_source
  ON workspace_events(user_id, source_kind, source_id, source_revision);

CREATE INDEX IF NOT EXISTS idx_workspace_events_thread_cursor
  ON workspace_events(user_id, thread_id, cursor);

CREATE INDEX IF NOT EXISTS idx_workspace_action_receipts_user_updated
  ON workspace_action_receipts(user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_workspace_action_receipts_nonce
  ON workspace_action_receipts(user_id, confirmation_nonce)
  WHERE confirmation_nonce IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_workspace_drafts_user_updated
  ON workspace_drafts(user_id, updated_at DESC);
