-- GOOtester V12 — Migration 0002: Security, Payment Integrity, Evidence & Device Trust Expand
-- Strictly additive, non-destructive migration preserving all legacy tables and rows.

PRAGMA defer_foreign_keys = ON;

-- 1. Schema Migration Ledger
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  checksum_sha256 TEXT NOT NULL,
  applied_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. Decoupled User Identities (OAuth immutable subject + verified email)
CREATE TABLE IF NOT EXISTS user_identities (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  provider TEXT NOT NULL CHECK(provider IN ('email', 'google', 'github')),
  provider_subject TEXT NOT NULL,
  provider_email TEXT,
  email_verified INTEGER NOT NULL DEFAULT 0 CHECK(email_verified IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  revoked_at TEXT,
  UNIQUE(provider, provider_subject)
);

-- 3. Purpose-Bound Single-Use Hashed Auth Tokens
CREATE TABLE IF NOT EXISTS auth_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  purpose TEXT NOT NULL CHECK(purpose IN ('verify_email', 'reset_password', 'link_identity', 'admin_stepup')),
  token_hash TEXT UNIQUE NOT NULL,
  metadata_json TEXT,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 4. One-Time PKCE & Browser-Bound OAuth States
CREATE TABLE IF NOT EXISTS oauth_states (
  state_hash TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK(provider IN ('google', 'github')),
  code_verifier TEXT NOT NULL,
  browser_binding_hash TEXT NOT NULL,
  next_path TEXT,
  plan_tier TEXT,
  link_user_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 5. Append-Only Payment Provider Events (Webhook & Authoritative Receipts)
CREATE TABLE IF NOT EXISTS payment_events (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT 'dodopayments',
  environment TEXT NOT NULL CHECK(environment IN ('test', 'live')),
  event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  order_id TEXT,
  dodo_payment_id TEXT,
  payload_sha256 TEXT NOT NULL,
  payload_redacted_json TEXT,
  process_status TEXT NOT NULL DEFAULT 'received',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(provider, environment, event_id)
);

-- 6. Atomic Single-Claim Payment Fulfillments
CREATE TABLE IF NOT EXISTS payment_fulfillments (
  id TEXT PRIMARY KEY,
  order_id TEXT UNIQUE NOT NULL REFERENCES payment_orders(id) ON DELETE RESTRICT,
  provider TEXT NOT NULL DEFAULT 'dodopayments',
  environment TEXT NOT NULL CHECK(environment IN ('test', 'live')),
  dodo_payment_id TEXT NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  plan_tier TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  fulfilled_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(provider, environment, dodo_payment_id)
);

-- 7. Campaign Entitlements (Strictly Separates Paid Orders vs Audited Admin Waivers)
CREATE TABLE IF NOT EXISTS campaign_entitlements (
  id TEXT PRIMARY KEY,
  campaign_id TEXT UNIQUE NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  source_type TEXT NOT NULL CHECK(source_type IN ('dodo_paid', 'admin_waiver')),
  order_id TEXT,
  plan_tier TEXT NOT NULL DEFAULT 'standard',
  testers_target INTEGER CHECK(testers_target IS NULL OR testers_target >= 0),
  duration_days INTEGER DEFAULT 14 CHECK(duration_days IS NULL OR duration_days > 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'refunded', 'partially_refunded', 'disputed', 'revoked')),
  reason TEXT,
  granted_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 8. Authenticated Registered Physical/Test Devices (Per-Device Credentials)
CREATE TABLE IF NOT EXISTS registered_devices (
  device_id TEXT PRIMARY KEY,
  label TEXT,
  secret_hash TEXT NOT NULL,
  secret_salt TEXT,
  key_version INTEGER NOT NULL DEFAULT 1 CHECK(key_version >= 1),
  status TEXT NOT NULL DEFAULT 'offline' CHECK(status IN ('active', 'revoked', 'offline', 'maintenance')),
  observed_model TEXT,
  observed_android_ver TEXT,
  capabilities_json TEXT,
  owner_approved INTEGER NOT NULL DEFAULT 0 CHECK(owner_approved IN (0, 1)),
  last_heartbeat_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 9. Worker v2 Anti-Replay Nonces
CREATE TABLE IF NOT EXISTS worker_nonces (
  device_id TEXT NOT NULL,
  nonce TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (device_id, nonce)
);

-- 10. Immutable App Releases (Preserves Prior Release Evidence)
CREATE TABLE IF NOT EXISTS app_releases (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  app_package TEXT NOT NULL,
  version_name TEXT NOT NULL,
  version_code INTEGER NOT NULL CHECK(version_code > 0),
  source_origin TEXT NOT NULL DEFAULT 'web_console',
  idempotency_key TEXT,
  payload_sha256 TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(campaign_id, version_code, version_name)
);

-- 11. Lease-Backed QA Jobs Queue (v2)
CREATE TABLE IF NOT EXISTS qa_jobs (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  release_id TEXT REFERENCES app_releases(id) ON DELETE RESTRICT,
  app_package TEXT NOT NULL,
  operation_type TEXT NOT NULL DEFAULT 'smoke_qa',
  idempotency_key TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN (
    'queued', 'leased', 'running', 'evidence_validation',
    'succeeded', 'failed', 'inconclusive', 'canceled', 'dead_letter'
  )),
  assigned_device_id TEXT REFERENCES registered_devices(device_id) ON DELETE RESTRICT,
  attempt_no INTEGER NOT NULL DEFAULT 0 CHECK(attempt_no >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 3 CHECK(max_attempts >= 1),
  active_lease_hash TEXT,
  leased_until TEXT,
  lease_started_at TEXT,
  next_retry_at TEXT,
  last_error_code TEXT,
  last_error_message TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

-- 12. Observed QA Runs & Per-Metric Measurement Evidence (Nullable Metrics, Zero Synthetic Defaults)
CREATE TABLE IF NOT EXISTS qa_runs (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES qa_jobs(id) ON DELETE RESTRICT,
  attempt_no INTEGER NOT NULL CHECK(attempt_no >= 1),
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  release_id TEXT REFERENCES app_releases(id) ON DELETE RESTRICT,
  device_id TEXT NOT NULL REFERENCES registered_devices(device_id) ON DELETE RESTRICT,
  observed_package TEXT,
  observed_version_code INTEGER,
  observed_version_name TEXT,
  outcome TEXT NOT NULL CHECK(outcome IN ('running', 'passed', 'failed', 'inconclusive')),
  evidence_status TEXT NOT NULL DEFAULT 'pending' CHECK(evidence_status IN (
    'pending', 'verified', 'rejected', 'not_measured', 'legacy_unverified'
  )),
  rejection_reason TEXT,
  ram_pss_mb REAL,
  ram_status TEXT NOT NULL DEFAULT 'not_measured' CHECK(ram_status IN (
    'measured', 'not_measured', 'parse_error', 'timeout', 'unsupported'
  )),
  jank_pct REAL,
  jank_status TEXT NOT NULL DEFAULT 'not_measured' CHECK(jank_status IN (
    'measured', 'not_measured', 'parse_error', 'timeout', 'unsupported'
  )),
  crash_count INTEGER CHECK(crash_count IS NULL OR crash_count >= 0),
  crash_status TEXT NOT NULL DEFAULT 'not_measured' CHECK(crash_status IN (
    'measured', 'not_measured', 'parse_error', 'timeout', 'unsupported'
  )),
  anr_count INTEGER CHECK(anr_count IS NULL OR anr_count >= 0),
  anr_status TEXT NOT NULL DEFAULT 'not_measured' CHECK(anr_status IN (
    'measured', 'not_measured', 'parse_error', 'timeout', 'unsupported'
  )),
  steps_json TEXT,
  manifest_sha256 TEXT,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT,
  UNIQUE(job_id, attempt_no)
);

-- 13. Redacted QA Evidence Artifacts
CREATE TABLE IF NOT EXISTS qa_artifacts (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES qa_runs(id) ON DELETE RESTRICT,
  kind TEXT NOT NULL,
  storage_ref TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK(byte_size >= 0),
  redacted INTEGER NOT NULL DEFAULT 1 CHECK(redacted IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 14. Human Closed-Testing Enrollments (Strictly Separate from Automated Device Runs)
CREATE TABLE IF NOT EXISTS human_tester_enrollments (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  participant_ref TEXT NOT NULL,
  consent_recorded_at TEXT,
  enrollment_status TEXT NOT NULL DEFAULT 'unknown' CHECK(enrollment_status IN (
    'assigned', 'opted_in_reported', 'opted_in_verified', 'dropped', 'unknown'
  )),
  evidence_ref TEXT,
  provenance TEXT NOT NULL DEFAULT 'human_attested' CHECK(provenance IN (
    'human_attested', 'play_console_export', 'legacy_unverified'
  )),
  feedback_summary TEXT,
  recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(campaign_id, participant_ref)
);

-- 15. Non-Destructive Legacy Anomaly Quarantine
CREATE TABLE IF NOT EXISTS legacy_quarantine (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_table TEXT NOT NULL,
  source_pk TEXT NOT NULL,
  anomaly_code TEXT NOT NULL,
  snapshot_redacted_json TEXT NOT NULL,
  quarantined_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Additive Columns on Legacy Tables (Preserving Existing Rows & Provenance)
ALTER TABLE campaigns ADD COLUMN provenance TEXT;
ALTER TABLE campaigns ADD COLUMN original_status TEXT;

ALTER TABLE daily_checkins ADD COLUMN provenance TEXT;
ALTER TABLE daily_checkins ADD COLUMN original_status TEXT;

ALTER TABLE tester_nodes ADD COLUMN provenance TEXT;
ALTER TABLE tester_nodes ADD COLUMN original_status TEXT;

ALTER TABLE job_queue ADD COLUMN provenance TEXT;
ALTER TABLE job_queue ADD COLUMN original_status TEXT;

ALTER TABLE sessions ADD COLUMN session_hash TEXT;
ALTER TABLE sessions ADD COLUMN revoked_at TEXT;
ALTER TABLE sessions ADD COLUMN idle_expires_at TEXT;

ALTER TABLE api_keys ADD COLUMN scopes_json TEXT;
ALTER TABLE api_keys ADD COLUMN campaign_id TEXT;
ALTER TABLE api_keys ADD COLUMN expires_at TEXT;
ALTER TABLE api_keys ADD COLUMN revoked_at TEXT;

ALTER TABLE payment_orders ADD COLUMN environment TEXT DEFAULT 'live' CHECK(environment IN ('test', 'live'));
ALTER TABLE payment_orders ADD COLUMN amount_cents INTEGER CHECK(amount_cents IS NULL OR amount_cents >= 0);
ALTER TABLE payment_orders ADD COLUMN currency TEXT DEFAULT 'USD';
ALTER TABLE payment_orders ADD COLUMN quantity INTEGER DEFAULT 1 CHECK(quantity IS NULL OR quantity >= 1);
ALTER TABLE payment_orders ADD COLUMN lifecycle_state TEXT DEFAULT 'created' CHECK(lifecycle_state IN (
  'created', 'checkout_pending', 'awaiting_payment', 'paid',
  'canceled', 'expired', 'failed', 'refunded', 'partially_refunded',
  'disputed', 'review_required'
));
ALTER TABLE payment_orders ADD COLUMN review_reason TEXT;

ALTER TABLE audit_logs ADD COLUMN request_id TEXT;
ALTER TABLE audit_logs ADD COLUMN outcome TEXT;

-- Tenant, Lookup, Status/Lease, Event/Provider ID, Release/Date & Quarantine Indexes
CREATE INDEX IF NOT EXISTS idx_user_identities_user ON user_identities(user_id);
CREATE INDEX IF NOT EXISTS idx_user_identities_email ON user_identities(provider_email);
CREATE INDEX IF NOT EXISTS idx_auth_tokens_user_purpose ON auth_tokens(user_id, purpose, expires_at);
CREATE INDEX IF NOT EXISTS idx_auth_tokens_expires ON auth_tokens(expires_at);
CREATE INDEX IF NOT EXISTS idx_oauth_states_expires ON oauth_states(expires_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sessions_hash ON sessions(session_hash) WHERE session_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_sessions_user_revoked ON sessions(user_id, revoked_at);
CREATE INDEX IF NOT EXISTS idx_api_keys_campaign ON api_keys(campaign_id);

CREATE INDEX IF NOT EXISTS idx_payment_events_order ON payment_events(order_id);
CREATE INDEX IF NOT EXISTS idx_payment_events_payment ON payment_events(provider, environment, dodo_payment_id);
CREATE INDEX IF NOT EXISTS idx_payment_events_status ON payment_events(process_status, created_at);

CREATE INDEX IF NOT EXISTS idx_payment_fulfillments_campaign ON payment_fulfillments(campaign_id);
CREATE INDEX IF NOT EXISTS idx_payment_fulfillments_user ON payment_fulfillments(user_id);

CREATE INDEX IF NOT EXISTS idx_campaign_entitlements_user ON campaign_entitlements(user_id, status);
CREATE INDEX IF NOT EXISTS idx_campaign_entitlements_order ON campaign_entitlements(order_id);

CREATE INDEX IF NOT EXISTS idx_payment_orders_provider_payment ON payment_orders(provider, environment, dodo_payment_id);
CREATE INDEX IF NOT EXISTS idx_payment_orders_lifecycle ON payment_orders(lifecycle_state, created_at);
CREATE INDEX IF NOT EXISTS idx_credit_ledger_order ON credit_ledger(order_id);
CREATE INDEX IF NOT EXISTS idx_credit_ledger_campaign ON credit_ledger(campaign_id);

CREATE INDEX IF NOT EXISTS idx_registered_devices_status ON registered_devices(status, owner_approved, last_heartbeat_at);
CREATE INDEX IF NOT EXISTS idx_worker_nonces_expires ON worker_nonces(expires_at);

CREATE INDEX IF NOT EXISTS idx_app_releases_campaign_created ON app_releases(campaign_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_app_releases_campaign_idem
  ON app_releases(campaign_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_qa_jobs_status_lease ON qa_jobs(status, leased_until, next_retry_at);
CREATE INDEX IF NOT EXISTS idx_qa_jobs_campaign_release ON qa_jobs(campaign_id, release_id, created_at);
CREATE INDEX IF NOT EXISTS idx_qa_jobs_device_status ON qa_jobs(assigned_device_id, status);

CREATE INDEX IF NOT EXISTS idx_qa_runs_campaign_release_date ON qa_runs(campaign_id, release_id, started_at);
CREATE INDEX IF NOT EXISTS idx_qa_runs_evidence_outcome ON qa_runs(campaign_id, evidence_status, outcome);
CREATE INDEX IF NOT EXISTS idx_qa_runs_device ON qa_runs(device_id, started_at);

CREATE INDEX IF NOT EXISTS idx_qa_artifacts_run ON qa_artifacts(run_id, kind);
CREATE INDEX IF NOT EXISTS idx_human_testers_campaign_status ON human_tester_enrollments(campaign_id, enrollment_status, provenance);

CREATE UNIQUE INDEX IF NOT EXISTS idx_legacy_quarantine_dedup
  ON legacy_quarantine(source_table, source_pk, anomaly_code);
CREATE INDEX IF NOT EXISTS idx_legacy_quarantine_table ON legacy_quarantine(source_table, quarantined_at);

CREATE INDEX IF NOT EXISTS idx_campaigns_user_status ON campaigns(user_id, status);
CREATE INDEX IF NOT EXISTS idx_daily_checkins_provenance ON daily_checkins(campaign_id, provenance);
CREATE INDEX IF NOT EXISTS idx_tester_nodes_provenance ON tester_nodes(campaign_id, provenance);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_request ON audit_logs(request_id);
