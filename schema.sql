-- GOOtester V12-A Revision 2 Canonical Non-Destructive Reference Schema
-- Safe additive DDL only: zero destructive resets, zero production PII seeds,
-- zero hardcoded device serials, zero fabricated verified metric defaults.
-- Operational environments MUST apply incremental versioned migrations in migrations/
-- via approved release procedures rather than executing destructive scripts.

PRAGMA foreign_keys = ON;

-- ============================================================================
-- LEGACY CORE TABLES (Preserved with V12 / Rev 2 Additive Columns)
-- ============================================================================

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
  last_login_at TEXT DEFAULT (datetime('now')),
  auth_version INTEGER NOT NULL DEFAULT 1,
  account_state TEXT DEFAULT 'active' CHECK(account_state IN ('pending', 'active', 'suspended', 'disabled'))
);

-- In V12, raw bearer tokens are NEVER stored; token holds opaque session ID or hash,
-- and session_hash holds SHA-256(rawToken).
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  session_hash TEXT,
  revoked_at TEXT,
  idle_expires_at TEXT,
  auth_version INTEGER DEFAULT 1,
  step_up_at TEXT
);

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT UNIQUE NOT NULL,
  label TEXT NOT NULL DEFAULT 'CI / Integration Key',
  last_used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  scopes_json TEXT,
  campaign_id TEXT,
  expires_at TEXT,
  revoked_at TEXT,
  application_id TEXT
);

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
  paid_at TEXT,
  environment TEXT DEFAULT 'live' CHECK(environment IN ('test', 'live')),
  amount_cents INTEGER CHECK(amount_cents IS NULL OR amount_cents >= 0),
  currency TEXT DEFAULT 'USD',
  quantity INTEGER DEFAULT 1 CHECK(quantity IS NULL OR quantity >= 1),
  lifecycle_state TEXT DEFAULT 'created' CHECK(lifecycle_state IN (
    'created', 'checkout_pending', 'awaiting_payment', 'paid',
    'canceled', 'expired', 'failed', 'refunded', 'partially_refunded',
    'disputed', 'review_required'
  )),
  review_reason TEXT,
  plan_snapshot_id TEXT,
  terms_version TEXT,
  target_testers_snapshot INTEGER,
  service_days_snapshot INTEGER,
  buffer_days_snapshot INTEGER,
  request_key TEXT,
  request_hash TEXT,
  fulfillment_state TEXT DEFAULT 'pending' CHECK(fulfillment_state IN (
    'pending', 'fulfilled', 'blocked_shortfall', 'review_required', 'refunded', 'partially_refunded'
  )),
  promo_code_id TEXT,
  discount_cents INTEGER DEFAULT 0,
  order_flow TEXT NOT NULL DEFAULT 'legacy_campaign' CHECK(order_flow IN ('legacy_campaign', 'purchase_first_v1')),
  purchase_intent_id TEXT,
  refund_hold_state TEXT NOT NULL DEFAULT 'none' CHECK(refund_hold_state IN ('none', 'refund_pending', 'disputed', 'review_required', 'refunded', 'partially_refunded')),
  order_revision INTEGER NOT NULL DEFAULT 1 CHECK(order_revision >= 1)
);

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

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT,
  actor_type TEXT NOT NULL,
  event_type TEXT NOT NULL,
  target_id TEXT,
  ip_address TEXT,
  metadata_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  request_id TEXT,
  outcome TEXT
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
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  provenance TEXT,
  original_status TEXT,
  application_id TEXT,
  plan_snapshot_id TEXT,
  terms_version TEXT,
  setup_state TEXT DEFAULT 'missing' CHECK(setup_state IN (
    'missing', 'attested', 'ready_for_recruitment', 'review_required'
  )),
  delivery_state TEXT DEFAULT 'draft' CHECK(delivery_state IN (
    'draft', 'blocked_capacity', 'recruiting', 'ongoing', 'review_required', 'service_window_ended', 'completed'
  )),
  target_countries_json TEXT DEFAULT '[]',
  setup_attested_at TEXT,
  setup_attested_by TEXT,
  setup_checklist_version TEXT,
  revision INTEGER NOT NULL DEFAULT 1
);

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
  provenance TEXT,
  original_status TEXT,
  UNIQUE(campaign_id, day_number)
);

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
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  provenance TEXT,
  original_status TEXT
);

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
  completed_at TEXT,
  provenance TEXT,
  original_status TEXT
);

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

-- ============================================================================
-- V12 SECURITY, PAYMENT INTEGRITY, EVIDENCE & DEVICE TRUST TABLES (0002)
-- ============================================================================

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  checksum_sha256 TEXT NOT NULL,
  applied_at TEXT NOT NULL DEFAULT (datetime('now'))
);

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
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  plan_snapshot_id TEXT,
  buffer_days INTEGER DEFAULT 0,
  terms_version TEXT
);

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

CREATE TABLE IF NOT EXISTS worker_nonces (
  device_id TEXT NOT NULL,
  nonce TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (device_id, nonce)
);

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
  application_id TEXT,
  apk_r2_key TEXT,
  apk_sha256 TEXT,
  apk_size_bytes INTEGER CHECK(apk_size_bytes IS NULL OR apk_size_bytes >= 0),
  UNIQUE(campaign_id, version_code, version_name)
);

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
  completed_at TEXT,
  selection_mode TEXT CHECK(selection_mode IS NULL OR selection_mode IN (
    'explicit_list', 'all_approved', 'single_identity', 'legacy_compat'
  )),
  requested_identities_json TEXT,
  max_identities_limit INTEGER DEFAULT 20 CHECK(
    max_identities_limit IS NULL OR (max_identities_limit >= 1 AND max_identities_limit <= 20)
  ),
  test_suite_version TEXT DEFAULT 'v12c.1',
  deadline_at TEXT,
  fencing_token INTEGER NOT NULL DEFAULT 0 CHECK(fencing_token >= 0),
  aggregate_outcome TEXT CHECK(aggregate_outcome IS NULL OR aggregate_outcome IN (
    'complete', 'partial', 'failed', 'blocked', 'cancelled'
  )),
  paused_at TEXT,
  paused_reason TEXT,
  allow_anonymous_smoke INTEGER NOT NULL DEFAULT 0 CHECK(allow_anonymous_smoke IN (0, 1)),
  identity_counts_json TEXT,
  excluded_identities_count INTEGER NOT NULL DEFAULT 0 CHECK(excluded_identities_count >= 0),
  queue_lane TEXT NOT NULL DEFAULT 'L1_standard' CHECK(queue_lane IN (
    'L0_express', 'L1_standard', 'L2_deep'
  )),
  priority_score REAL NOT NULL DEFAULT 100.0,
  rotation_count INTEGER DEFAULT 3 CHECK(
    rotation_count IS NULL OR rotation_count IN (1, 3, 5, 20)
  ),
  lifecycle_policy TEXT NOT NULL DEFAULT 'patrol_hot_cache' CHECK(lifecycle_policy IN (
    'patrol_hot_cache', 'one_off_uninstall', 'resident_no_install'
  )),
  apk_r2_key TEXT,
  apk_sha256 TEXT,
  login_recipe_mode TEXT NOT NULL DEFAULT 'intent_qa_fixture' CHECK(login_recipe_mode IN (
    'intent_qa_fixture', 'deeplink_token_auth', 'ui_credential_form', 'anonymous_guest_flow'
  )),
  ram_budget_json TEXT
);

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

CREATE TABLE IF NOT EXISTS qa_artifacts (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES qa_runs(id) ON DELETE RESTRICT,
  kind TEXT NOT NULL,
  storage_ref TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK(byte_size >= 0),
  redacted INTEGER NOT NULL DEFAULT 1 CHECK(redacted IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  artifact_status TEXT NOT NULL DEFAULT 'present' CHECK(
    artifact_status IN ('present', 'missing', 'hash_mismatch', 'redacted_excluded')
  ),
  expected_sha256 TEXT,
  case_id TEXT,
  opaque_id TEXT,
  retention_days INTEGER DEFAULT 30 CHECK(retention_days IS NULL OR retention_days > 0),
  source TEXT DEFAULT 'device_runner',
  r2_object_key TEXT,
  content_type TEXT,
  storage_backend TEXT NOT NULL DEFAULT 'local_ref' CHECK(storage_backend IN (
    'local_ref', 'r2_object', 'inline_redacted'
  ))
);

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

CREATE TABLE IF NOT EXISTS legacy_quarantine (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_table TEXT NOT NULL,
  source_pk TEXT NOT NULL,
  anomaly_code TEXT NOT NULL,
  snapshot_redacted_json TEXT NOT NULL,
  quarantined_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================================
-- V12-A REVISION 2 DOMAIN CONTRACT TABLES (0003)
-- ============================================================================

CREATE TABLE IF NOT EXISTS applications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  package_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  allowed_countries_json TEXT NOT NULL DEFAULT '[]',
  all_countries_required INTEGER NOT NULL DEFAULT 0 CHECK(all_countries_required IN (0, 1)),
  state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active', 'archived', 'suspended')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, package_id)
);

CREATE TABLE IF NOT EXISTS plan_snapshots (
  id TEXT PRIMARY KEY,
  tier TEXT NOT NULL CHECK(tier IN ('basic', 'standard', 'premium')),
  amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  target_testers INTEGER NOT NULL CHECK(target_testers > 0),
  service_days INTEGER NOT NULL CHECK(service_days > 0),
  buffer_days INTEGER NOT NULL DEFAULT 0 CHECK(buffer_days >= 0),
  terms_version TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS testers (
  id TEXT PRIMARY KEY,
  pseudonym_alias TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'paused', 'withdrawn')),
  consent_state TEXT NOT NULL DEFAULT 'consented' CHECK(consent_state IN ('pending', 'consented', 'revoked')),
  consent_version TEXT NOT NULL,
  consented_at TEXT,
  identity_verified INTEGER NOT NULL DEFAULT 0 CHECK(identity_verified IN (0, 1)),
  identity_fingerprint_hash TEXT,
  regions_json TEXT NOT NULL DEFAULT '[]',
  device_class TEXT,
  capacity_limit INTEGER NOT NULL DEFAULT 3 CHECK(capacity_limit >= 1 AND capacity_limit <= 20),
  provenance TEXT NOT NULL DEFAULT 'operator_verified' CHECK(provenance IN (
    'operator_verified', 'tester_self_enrolled', 'synthetic_local_test', 'legacy_unverified'
  )),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS capacity_reservations (
  id TEXT PRIMARY KEY,
  order_id TEXT UNIQUE NOT NULL REFERENCES payment_orders(id) ON DELETE RESTRICT,
  campaign_id TEXT REFERENCES campaigns(id) ON DELETE RESTRICT,
  plan_tier TEXT NOT NULL CHECK(plan_tier IN ('basic', 'standard', 'premium')),
  reserved_humans INTEGER NOT NULL CHECK(reserved_humans > 0),
  target_regions_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'held' CHECK(status IN (
    'held', 'committed', 'expired', 'released', 'blocked_shortfall'
  )),
  shortfall_count INTEGER NOT NULL DEFAULT 0 CHECK(shortfall_count >= 0),
  reason TEXT,
  expires_at TEXT NOT NULL,
  committed_at TEXT,
  released_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS service_windows (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  attempt_no INTEGER NOT NULL DEFAULT 1 CHECK(attempt_no >= 1),
  retest_case_id TEXT,
  plan_tier TEXT NOT NULL CHECK(plan_tier IN ('basic', 'standard', 'premium')),
  service_days INTEGER NOT NULL CHECK(service_days > 0),
  buffer_days INTEGER NOT NULL DEFAULT 0 CHECK(buffer_days >= 0),
  terms_version TEXT NOT NULL DEFAULT 'v12a-rev2-2026-11-24',
  status TEXT NOT NULL DEFAULT 'pending_start' CHECK(status IN (
    'pending_start', 'active', 'review_required', 'ended', 'completed', 'canceled'
  )),
  setup_ready_at TEXT,
  recruitment_started_at TEXT,
  started_at TEXT,
  service_end_at TEXT,
  buffer_end_at TEXT,
  extensions_json TEXT NOT NULL DEFAULT '[]',
  started_by TEXT,
  ended_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(campaign_id, attempt_no),
  CHECK(started_at IS NULL OR (setup_ready_at IS NOT NULL AND recruitment_started_at IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS tester_assignments (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  service_window_id TEXT REFERENCES service_windows(id) ON DELETE RESTRICT,
  attempt_no INTEGER NOT NULL DEFAULT 1 CHECK(attempt_no >= 1),
  tester_id TEXT NOT NULL REFERENCES testers(id) ON DELETE RESTRICT,
  pseudonym_alias TEXT NOT NULL,
  matched_region TEXT,
  state TEXT NOT NULL DEFAULT 'invited' CHECK(state IN (
    'invited', 'accepted', 'declined', 'opt_in_reported',
    'active_observed', 'opted_out_reported', 'withdrawn', 'ended', 'review_required'
  )),
  replaced_assignment_id TEXT REFERENCES tester_assignments(id) ON DELETE RESTRICT,
  assigned_by TEXT,
  assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
  ended_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(campaign_id, attempt_no, tester_id)
);

CREATE TABLE IF NOT EXISTS tester_optin_events (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  assignment_id TEXT NOT NULL REFERENCES tester_assignments(id) ON DELETE RESTRICT,
  tester_id TEXT NOT NULL REFERENCES testers(id) ON DELETE RESTRICT,
  release_id TEXT REFERENCES app_releases(id) ON DELETE RESTRICT,
  event_type TEXT NOT NULL CHECK(event_type IN (
    'opt_in', 'opt_out', 'participation', 'feedback', 'accepted', 'declined'
  )),
  observed_at TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (datetime('now')),
  source TEXT NOT NULL CHECK(source IN (
    'tester_self_report', 'operator_observed', 'play_console_export',
    'customer_console_report', 'authorized_provider', 'legacy_unverified'
  )),
  verification_state TEXT NOT NULL DEFAULT 'reported' CHECK(verification_state IN (
    'reported', 'reviewed', 'verified_source', 'legacy_unverified', 'invalidated', 'unknown'
  )),
  provenance TEXT NOT NULL CHECK(provenance IN (
    'tester_attested', 'operator_verified', 'play_console_export',
    'customer_reported', 'synthetic_local_test', 'legacy_unverified'
  )),
  actor_id TEXT,
  evidence_ref TEXT,
  evidence_digest TEXT,
  notes TEXT,
  feedback_json TEXT,
  supersedes_event_id TEXT REFERENCES tester_optin_events(id) ON DELETE RESTRICT,
  idempotency_key TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tester_feedback (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  assignment_id TEXT NOT NULL REFERENCES tester_assignments(id) ON DELETE RESTRICT,
  tester_id TEXT NOT NULL REFERENCES testers(id) ON DELETE RESTRICT,
  pseudonym_alias TEXT NOT NULL,
  release_id TEXT REFERENCES app_releases(id) ON DELETE RESTRICT,
  optin_event_id TEXT REFERENCES tester_optin_events(id) ON DELETE RESTRICT,
  task_attempted TEXT,
  observed_behavior TEXT,
  severity TEXT CHECK(severity IS NULL OR severity IN ('info', 'low', 'medium', 'high', 'critical')),
  expected_vs_actual TEXT,
  reproduction_notes TEXT,
  suggestion TEXT,
  content TEXT NOT NULL,
  issue_status TEXT NOT NULL DEFAULT 'open' CHECK(issue_status IN ('open', 'acknowledged', 'fixed', 'wont_fix')),
  fix_release_id TEXT REFERENCES app_releases(id) ON DELETE RESTRICT,
  developer_note TEXT,
  moderated_by TEXT,
  moderation_reason TEXT,
  provenance TEXT NOT NULL DEFAULT 'tester_attested' CHECK(provenance IN (
    'tester_attested', 'operator_verified', 'synthetic_local_test', 'legacy_unverified'
  )),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS google_outcomes (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  service_window_id TEXT REFERENCES service_windows(id) ON DELETE RESTRICT,
  state TEXT NOT NULL CHECK(state IN (
    'not_reported', 'reported_submitted', 'reported_approved', 'reported_rejected',
    'verified_approved', 'verified_rejected', 'more_testing_required'
  )),
  reported_consecutive_days INTEGER CHECK(reported_consecutive_days IS NULL OR reported_consecutive_days >= 0),
  source TEXT NOT NULL CHECK(source IN (
    'customer_reported', 'operator_reviewed', 'play_console_export', 'google_email_attachment'
  )),
  provenance TEXT NOT NULL DEFAULT 'customer_reported' CHECK(provenance IN (
    'customer_reported', 'operator_verified', 'play_console_export', 'synthetic_local_test'
  )),
  observed_at TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (datetime('now')),
  recorded_by TEXT,
  evidence_ref TEXT,
  evidence_digest TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS support_cases (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  campaign_id TEXT REFERENCES campaigns(id) ON DELETE RESTRICT,
  order_id TEXT REFERENCES payment_orders(id) ON DELETE RESTRICT,
  category TEXT NOT NULL CHECK(category IN (
    'setup_help', 'capacity_shortfall', 'evidence_gap', 'google_rejection',
    'retest_request', 'refund_request', 'billing_discrepancy', 'general'
  )),
  subject TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN (
    'open', 'in_review', 'awaiting_customer', 'awaiting_owner_review', 'resolved', 'closed'
  )),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('low', 'normal', 'high', 'urgent')),
  assigned_operator_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
  resolution_summary TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS support_messages (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES support_cases(id) ON DELETE RESTRICT,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  author_role TEXT NOT NULL CHECK(author_role IN ('customer', 'operator', 'admin', 'system')),
  body TEXT NOT NULL,
  internal_only INTEGER NOT NULL DEFAULT 0 CHECK(internal_only IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS refund_retest_cases (
  id TEXT PRIMARY KEY,
  support_case_id TEXT REFERENCES support_cases(id) ON DELETE RESTRICT,
  order_id TEXT NOT NULL REFERENCES payment_orders(id) ON DELETE RESTRICT,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  case_type TEXT NOT NULL CHECK(case_type IN ('refund', 'retest')),
  status TEXT NOT NULL DEFAULT 'requested' CHECK(status IN (
    'requested', 'awaiting_owner_review', 'approved', 'denied',
    'refund_pending', 'refunded', 'partially_refunded',
    'scheduled', 'ongoing', 'completed', 'canceled'
  )),
  terms_version TEXT NOT NULL,
  requested_amount_minor INTEGER CHECK(requested_amount_minor IS NULL OR requested_amount_minor >= 0),
  approved_amount_minor INTEGER CHECK(approved_amount_minor IS NULL OR approved_amount_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  reason TEXT NOT NULL,
  idempotency_key TEXT UNIQUE,
  provider_refund_id TEXT,
  reviewed_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  review_decision_note TEXT,
  reviewed_at TEXT,
  linked_service_window_id TEXT REFERENCES service_windows(id) ON DELETE RESTRICT,
  evidence_preserved INTEGER NOT NULL DEFAULT 1 CHECK(evidence_preserved = 1),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS campaign_events (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  service_window_id TEXT REFERENCES service_windows(id) ON DELETE RESTRICT,
  dimension TEXT NOT NULL CHECK(dimension IN (
    'order', 'entitlement', 'setup', 'campaign', 'assignment', 'google', 'refund', 'retest', 'capacity'
  )),
  from_state TEXT,
  to_state TEXT NOT NULL,
  actor_id TEXT,
  reason TEXT,
  request_id TEXT,
  idempotency_key TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS setup_observations (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  source TEXT NOT NULL CHECK(source IN ('customer_attestation', 'http_preflight', 'operator_review')),
  kind TEXT NOT NULL,
  http_status INTEGER,
  reachability_status TEXT NOT NULL DEFAULT 'unknown',
  eligibility_status TEXT NOT NULL DEFAULT 'unknown',
  observed_at TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (datetime('now')),
  review_state TEXT NOT NULL DEFAULT 'pending' CHECK(review_state IN ('pending', 'reviewed', 'approved', 'rejected')),
  actor_id TEXT,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS report_versions (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  version INTEGER NOT NULL CHECK(version >= 1),
  as_of TEXT NOT NULL,
  source_refs_json TEXT NOT NULL,
  structured_sections_json TEXT NOT NULL,
  markdown TEXT NOT NULL,
  generated_by TEXT,
  generated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(campaign_id, version)
);

CREATE TABLE IF NOT EXISTS legacy_reconciliation (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_table TEXT NOT NULL,
  source_id TEXT NOT NULL,
  classification TEXT NOT NULL,
  target_id TEXT,
  reason TEXT NOT NULL,
  reviewed_by TEXT,
  reviewed_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(source_table, source_id)
);

CREATE TABLE IF NOT EXISTS idempotency_receipts (
  id TEXT PRIMARY KEY,
  actor_scope TEXT NOT NULL,
  operation TEXT NOT NULL,
  key TEXT NOT NULL,
  request_digest TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  result_ref TEXT,
  response_json TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(actor_scope, operation, key)
);

-- ============================================================================
-- V12-B OPERATIONS, SUPPORT DESK, HUMAN FEEDBACK & COST LEDGER TABLES (0004)
-- ============================================================================

CREATE TABLE IF NOT EXISTS v12b_support_tickets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  campaign_id TEXT REFERENCES campaigns(id) ON DELETE RESTRICT,
  order_id TEXT REFERENCES payment_orders(id) ON DELETE RESTRICT,
  category TEXT NOT NULL DEFAULT 'other' CHECK(category IN ('setup', 'testing', 'billing', 'retest', 'technical', 'other')),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('low', 'normal', 'high', 'urgent')),
  subject TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open', 'waiting_customer', 'waiting_ops', 'resolved', 'closed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS v12b_support_messages (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL REFERENCES v12b_support_tickets(id) ON DELETE RESTRICT,
  author_user_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
  author_role TEXT NOT NULL CHECK(author_role IN ('customer', 'admin', 'system')),
  author_alias TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'customer_visible' CHECK(visibility IN ('customer_visible', 'internal_only')),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tester_registry (
  id TEXT PRIMARY KEY,
  participant_ref TEXT UNIQUE NOT NULL,
  display_alias TEXT NOT NULL,
  consent_status TEXT NOT NULL DEFAULT 'pending' CHECK(consent_status IN ('consented', 'pending', 'withdrawn')),
  consent_recorded_at TEXT,
  availability_status TEXT NOT NULL DEFAULT 'available' CHECK(availability_status IN ('available', 'at_capacity', 'paused', 'inactive')),
  max_concurrent_assignments INTEGER NOT NULL DEFAULT 3 CHECK(max_concurrent_assignments >= 1),
  android_version_observed TEXT,
  device_class_label TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS v12b_tester_feedback (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  release_id TEXT REFERENCES app_releases(id) ON DELETE RESTRICT,
  participant_alias TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info' CHECK(severity IN ('info', 'minor', 'major', 'blocker')),
  category TEXT NOT NULL DEFAULT 'general' CHECK(category IN ('usability', 'bug', 'performance', 'crash', 'general')),
  body TEXT NOT NULL,
  provenance TEXT NOT NULL DEFAULT 'human_attested' CHECK(provenance IN ('human_attested', 'play_console_export', 'ops_verified')),
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'acknowledged', 'resolved', 'redacted')),
  customer_note TEXT,
  attachment_ref TEXT,
  observed_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS google_play_decisions (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  decision_state TEXT NOT NULL CHECK(decision_state IN (
    'not_reported', 'reported_submitted', 'reported_approved', 'reported_rejected', 'verified_outcome'
  )),
  google_reported_consecutive_days INTEGER CHECK(google_reported_consecutive_days IS NULL OR google_reported_consecutive_days >= 0),
  source TEXT NOT NULL DEFAULT 'customer_reported' CHECK(source IN (
    'customer_reported', 'admin_reviewed', 'play_console_screenshot_attested'
  )),
  notes TEXT,
  evidence_ref TEXT,
  reported_by_user_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
  reported_by_role TEXT NOT NULL CHECK(reported_by_role IN ('customer', 'admin')),
  recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS retest_refund_requests (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  order_id TEXT REFERENCES payment_orders(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  request_type TEXT NOT NULL CHECK(request_type IN ('retest', 'refund')),
  state TEXT NOT NULL DEFAULT 'requested' CHECK(state IN (
    'requested', 'reviewing', 'accepted', 'denied', 'scheduled', 'processing', 'resolved'
  )),
  reason TEXT NOT NULL,
  google_rejection_reason TEXT,
  policy_version TEXT NOT NULL DEFAULT 'v12-draft-pending-owner-approval',
  eligibility_note TEXT,
  decision_reason TEXT,
  decided_by_user_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
  provider_refund_status TEXT,
  idempotency_key TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS campaign_setup_reviews (
  id TEXT PRIMARY KEY,
  campaign_id TEXT UNIQUE NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  group_saved_attested INTEGER NOT NULL DEFAULT 0 CHECK(group_saved_attested IN (0, 1)),
  countries_saved_attested INTEGER NOT NULL DEFAULT 0 CHECK(countries_saved_attested IN (0, 1)),
  preflight_http_status INTEGER,
  preflight_checked_at TEXT,
  preflight_note TEXT,
  admin_review_state TEXT NOT NULL DEFAULT 'pending' CHECK(admin_review_state IN ('pending', 'accepted', 'changes_requested')),
  admin_review_note TEXT,
  reviewed_by_user_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
  reviewed_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ops_alerts (
  id TEXT PRIMARY KEY,
  dedup_key TEXT UNIQUE,
  severity TEXT NOT NULL DEFAULT 'warning' CHECK(severity IN ('info', 'warning', 'critical')),
  category TEXT NOT NULL CHECK(category IN (
    'stale_lease', 'device_offline', 'payment_discrepancy', 'setup_blocker', 'dead_letter_job', 'evidence_gap', 'manual'
  )),
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  related_entity_type TEXT NOT NULL DEFAULT 'system',
  related_entity_id TEXT,
  href TEXT NOT NULL DEFAULT '/admin',
  state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open', 'acknowledged', 'resolved')),
  acknowledged_by TEXT,
  resolution_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS operating_costs (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK(category IN (
    'tester_incentives', 'device_hardware', 'cloud_infra', 'payment_fees', 'tooling', 'other'
  )),
  description TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK(amount_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  incurred_date TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual_authorized' CHECK(source IN ('manual_authorized', 'accounting_import')),
  recorded_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================================
-- V12-C SEQUENTIAL HARDWARE QA ENGINE TABLES (0005)
-- ============================================================================

CREATE TABLE IF NOT EXISTS qa_approved_identities (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL REFERENCES registered_devices(device_id) ON DELETE RESTRICT,
  opaque_id TEXT NOT NULL CHECK(length(trim(opaque_id)) >= 2 AND instr(opaque_id, '@') = 0),
  display_label TEXT NOT NULL CHECK(length(trim(display_label)) >= 1 AND instr(display_label, '@') = 0),
  status TEXT NOT NULL DEFAULT 'enabled' CHECK(status IN ('enabled', 'disabled', 'revoked')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(device_id, opaque_id)
);

CREATE TABLE IF NOT EXISTS qa_attempt_identities (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES qa_jobs(id) ON DELETE RESTRICT,
  attempt_no INTEGER NOT NULL CHECK(attempt_no >= 1),
  opaque_id TEXT NOT NULL CHECK(length(trim(opaque_id)) >= 2 AND instr(opaque_id, '@') = 0),
  sequence_no INTEGER NOT NULL CHECK(sequence_no >= 1),
  lifecycle_state TEXT NOT NULL DEFAULT 'planned' CHECK(lifecycle_state IN (
    'planned', 'awaiting_identity', 'verified', 'running',
    'completed', 'failed', 'skipped', 'blocked', 'cancelled'
  )),
  session_verified INTEGER NOT NULL DEFAULT 0 CHECK(session_verified IN (0, 1)),
  anonymous_smoke INTEGER NOT NULL DEFAULT 0 CHECK(anonymous_smoke IN (0, 1)),
  block_or_fail_reason TEXT,
  started_at TEXT,
  completed_at TEXT,
  checkpoint_at TEXT,
  UNIQUE(job_id, attempt_no, opaque_id)
);

CREATE TABLE IF NOT EXISTS qa_case_results (
  id TEXT PRIMARY KEY,
  attempt_identity_id TEXT NOT NULL REFERENCES qa_attempt_identities(id) ON DELETE RESTRICT,
  job_id TEXT NOT NULL REFERENCES qa_jobs(id) ON DELETE RESTRICT,
  attempt_no INTEGER NOT NULL CHECK(attempt_no >= 1),
  case_id TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'medium',
  outcome TEXT NOT NULL CHECK(outcome IN (
    'passed', 'assertion_failed', 'app_crash', 'anr',
    'infra_failure', 'timeout', 'blocked', 'skipped'
  )),
  expected_summary TEXT,
  actual_summary TEXT,
  duration_ms INTEGER CHECK(duration_ms IS NULL OR duration_ms >= 0),
  metrics_json TEXT,
  evidence_artifact_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(attempt_identity_id, case_id)
);

CREATE TABLE IF NOT EXISTS device_health_events (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL REFERENCES registered_devices(device_id) ON DELETE RESTRICT,
  connection_state TEXT NOT NULL CHECK(connection_state IN ('ready', 'offline', 'unauthorized', 'disconnected')),
  os_version TEXT,
  model TEXT,
  battery_pct INTEGER CHECK(battery_pct IS NULL OR (battery_pct >= 0 AND battery_pct <= 100)),
  thermal_c REAL,
  free_storage_mb INTEGER CHECK(free_storage_mb IS NULL OR free_storage_mb >= 0),
  connectivity TEXT,
  unsafe_halt_reason TEXT,
  observed_at TEXT NOT NULL
);

-- ============================================================================
-- INDEXES
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sessions_hash ON sessions(session_hash) WHERE session_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_sessions_user_revoked ON sessions(user_id, revoked_at);

CREATE INDEX IF NOT EXISTS idx_apikeys_user ON api_keys(user_id);
CREATE INDEX IF NOT EXISTS idx_api_keys_campaign ON api_keys(campaign_id);

CREATE INDEX IF NOT EXISTS idx_orders_user ON payment_orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_campaign ON payment_orders(campaign_id);
CREATE INDEX IF NOT EXISTS idx_payment_orders_provider_payment ON payment_orders(provider, environment, dodo_payment_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_unique_active_payment
  ON payment_orders(provider, environment, dodo_payment_id)
  WHERE dodo_payment_id IS NOT NULL AND lifecycle_state NOT IN ('review_required');
CREATE INDEX IF NOT EXISTS idx_payment_orders_lifecycle ON payment_orders(lifecycle_state, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_user_request_key
  ON payment_orders(user_id, request_key) WHERE request_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ledger_user ON credit_ledger(user_id);
CREATE INDEX IF NOT EXISTS idx_credit_ledger_order ON credit_ledger(order_id);
CREATE INDEX IF NOT EXISTS idx_credit_ledger_campaign ON credit_ledger(campaign_id);

CREATE INDEX IF NOT EXISTS idx_campaigns_user ON campaigns(user_id);
CREATE INDEX IF NOT EXISTS idx_campaigns_status ON campaigns(status);
CREATE INDEX IF NOT EXISTS idx_campaigns_user_status ON campaigns(user_id, status);
CREATE INDEX IF NOT EXISTS idx_campaigns_application ON campaigns(application_id);
CREATE INDEX IF NOT EXISTS idx_campaigns_delivery_state ON campaigns(delivery_state, setup_state);

CREATE INDEX IF NOT EXISTS idx_checkins_campaign ON daily_checkins(campaign_id);
CREATE INDEX IF NOT EXISTS idx_daily_checkins_provenance ON daily_checkins(campaign_id, provenance);

CREATE INDEX IF NOT EXISTS idx_testers_campaign ON tester_nodes(campaign_id);
CREATE INDEX IF NOT EXISTS idx_tester_nodes_provenance ON tester_nodes(campaign_id, provenance);

CREATE INDEX IF NOT EXISTS idx_jobs_status_lease ON job_queue(status, device_serial, leased_until);

CREATE INDEX IF NOT EXISTS idx_user_identities_user ON user_identities(user_id);
CREATE INDEX IF NOT EXISTS idx_user_identities_email ON user_identities(provider_email);
CREATE INDEX IF NOT EXISTS idx_auth_tokens_user_purpose ON auth_tokens(user_id, purpose, expires_at);
CREATE INDEX IF NOT EXISTS idx_auth_tokens_expires ON auth_tokens(expires_at);
CREATE INDEX IF NOT EXISTS idx_oauth_states_expires ON oauth_states(expires_at);

CREATE INDEX IF NOT EXISTS idx_payment_events_order ON payment_events(order_id);
CREATE INDEX IF NOT EXISTS idx_payment_events_payment ON payment_events(provider, environment, dodo_payment_id);
CREATE INDEX IF NOT EXISTS idx_payment_events_status ON payment_events(process_status, created_at);

CREATE INDEX IF NOT EXISTS idx_payment_fulfillments_campaign ON payment_fulfillments(campaign_id);
CREATE INDEX IF NOT EXISTS idx_payment_fulfillments_user ON payment_fulfillments(user_id);

CREATE INDEX IF NOT EXISTS idx_campaign_entitlements_user ON campaign_entitlements(user_id, status);
CREATE INDEX IF NOT EXISTS idx_campaign_entitlements_order ON campaign_entitlements(order_id);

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

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_request ON audit_logs(request_id);

CREATE INDEX IF NOT EXISTS idx_applications_user ON applications(user_id, state);
CREATE INDEX IF NOT EXISTS idx_applications_package ON applications(package_id);
CREATE INDEX IF NOT EXISTS idx_plan_snapshots_tier ON plan_snapshots(tier, terms_version);
CREATE UNIQUE INDEX IF NOT EXISTS idx_testers_identity_fingerprint
  ON testers(identity_fingerprint_hash) WHERE identity_fingerprint_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_testers_supply
  ON testers(status, consent_state, identity_verified, provenance);
CREATE INDEX IF NOT EXISTS idx_capacity_reservations_status_exp
  ON capacity_reservations(status, expires_at);
CREATE INDEX IF NOT EXISTS idx_capacity_reservations_campaign
  ON capacity_reservations(campaign_id, status);
CREATE INDEX IF NOT EXISTS idx_service_windows_campaign_status
  ON service_windows(campaign_id, status, attempt_no);
CREATE INDEX IF NOT EXISTS idx_tester_assignments_campaign_state
  ON tester_assignments(campaign_id, state, attempt_no);
CREATE INDEX IF NOT EXISTS idx_tester_assignments_tester_state
  ON tester_assignments(tester_id, state, ended_at);
CREATE INDEX IF NOT EXISTS idx_tester_optin_events_continuity
  ON tester_optin_events(campaign_id, tester_id, observed_at ASC, id ASC);
CREATE INDEX IF NOT EXISTS idx_tester_optin_events_assignment
  ON tester_optin_events(assignment_id, observed_at ASC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_tester_optin_events_idem
  ON tester_optin_events(assignment_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tester_feedback_campaign_release
  ON tester_feedback(campaign_id, release_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_google_outcomes_campaign_obs
  ON google_outcomes(campaign_id, observed_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_support_cases_user_status
  ON support_cases(user_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_cases_campaign
  ON support_cases(campaign_id, status);
CREATE INDEX IF NOT EXISTS idx_support_messages_case
  ON support_messages(case_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_refund_retest_order
  ON refund_retest_cases(order_id, case_type, status);
CREATE INDEX IF NOT EXISTS idx_refund_retest_campaign
  ON refund_retest_cases(campaign_id, case_type, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_refund_retest_provider_refund
  ON refund_retest_cases(provider_refund_id) WHERE provider_refund_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_campaign_events_campaign_time
  ON campaign_events(campaign_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_setup_observations_campaign
  ON setup_observations(campaign_id, observed_at DESC);
CREATE INDEX IF NOT EXISTS idx_report_versions_campaign
  ON report_versions(campaign_id, version DESC);
CREATE INDEX IF NOT EXISTS idx_legacy_reconciliation_class
  ON legacy_reconciliation(source_table, classification);
CREATE INDEX IF NOT EXISTS idx_idempotency_receipts_exp
  ON idempotency_receipts(expires_at);
CREATE INDEX IF NOT EXISTS idx_v12b_support_tickets_user
  ON v12b_support_tickets(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_v12b_support_tickets_state
  ON v12b_support_tickets(state, updated_at);
CREATE INDEX IF NOT EXISTS idx_v12b_support_messages_ticket_vis
  ON v12b_support_messages(ticket_id, visibility, created_at);
CREATE INDEX IF NOT EXISTS idx_tester_registry_status
  ON tester_registry(consent_status, availability_status);
CREATE INDEX IF NOT EXISTS idx_v12b_tester_feedback_campaign
  ON v12b_tester_feedback(campaign_id, observed_at);
CREATE INDEX IF NOT EXISTS idx_google_decisions_campaign
  ON google_play_decisions(campaign_id, recorded_at);
CREATE INDEX IF NOT EXISTS idx_retest_refund_campaign
  ON retest_refund_requests(campaign_id, created_at);
CREATE INDEX IF NOT EXISTS idx_retest_refund_state
  ON retest_refund_requests(state, updated_at);
CREATE INDEX IF NOT EXISTS idx_setup_reviews_state
  ON campaign_setup_reviews(admin_review_state, updated_at);
CREATE INDEX IF NOT EXISTS idx_ops_alerts_state
  ON ops_alerts(state, severity, updated_at);
CREATE INDEX IF NOT EXISTS idx_operating_costs_date
  ON operating_costs(incurred_date, category);
CREATE INDEX IF NOT EXISTS idx_qa_approved_identities_device_status
  ON qa_approved_identities(device_id, status, opaque_id);
CREATE INDEX IF NOT EXISTS idx_qa_attempt_identities_job_attempt
  ON qa_attempt_identities(job_id, attempt_no, sequence_no);
CREATE INDEX IF NOT EXISTS idx_qa_attempt_identities_job_opaque_state
  ON qa_attempt_identities(job_id, opaque_id, lifecycle_state, session_verified);
CREATE INDEX IF NOT EXISTS idx_qa_case_results_attempt_identity
  ON qa_case_results(attempt_identity_id, outcome);
CREATE INDEX IF NOT EXISTS idx_qa_case_results_job_attempt
  ON qa_case_results(job_id, attempt_no, case_id);
CREATE INDEX IF NOT EXISTS idx_device_health_events_device_time
  ON device_health_events(device_id, observed_at DESC);
CREATE INDEX IF NOT EXISTS idx_qa_jobs_v12c_dispatch
  ON qa_jobs(status, paused_at, fencing_token);
CREATE INDEX IF NOT EXISTS idx_qa_artifacts_status_case
  ON qa_artifacts(run_id, artifact_status, case_id);

-- ============================================================================
-- V12 WAVE 5 PROMO CODES & ATOMIC REDEMPTIONS (0006)
-- ============================================================================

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

CREATE INDEX IF NOT EXISTS idx_promo_codes_status_exp ON promo_codes(status, expires_at);
CREATE INDEX IF NOT EXISTS idx_promo_redemptions_promo ON promo_redemptions(promo_code_id, redeemed_at DESC);
CREATE INDEX IF NOT EXISTS idx_promo_redemptions_user ON promo_redemptions(user_id, redeemed_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_orders_promo ON payment_orders(promo_code_id);

-- ============================================================================
-- V12-D HIGH-THROUGHPUT SINGLE-DEVICE QA ENGINE TABLES (0007)
-- ============================================================================

CREATE TABLE IF NOT EXISTS qa_account_pool (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  opaque_id TEXT NOT NULL CHECK(length(trim(opaque_id)) >= 2 AND instr(opaque_id, '@') = 0),
  display_label TEXT NOT NULL CHECK(length(trim(display_label)) >= 1 AND instr(display_label, '@') = 0),
  account_tier TEXT NOT NULL DEFAULT 'app_scoped_credential' CHECK(account_tier IN (
    'app_scoped_credential', 'device_qa_fixture'
  )),
  login_recipe_mode TEXT NOT NULL DEFAULT 'ui_credential_form' CHECK(login_recipe_mode IN (
    'intent_qa_fixture', 'deeplink_token_auth', 'ui_credential_form', 'anonymous_guest_flow'
  )),
  ciphertext_b64 TEXT,
  iv_b64 TEXT,
  key_version INTEGER NOT NULL DEFAULT 1 CHECK(key_version >= 1),
  status TEXT NOT NULL DEFAULT 'available' CHECK(status IN (
    'available', 'leased', 'cooldown', 'quarantined', 'revoked'
  )),
  quarantine_reason TEXT,
  cooldown_until TEXT,
  last_used_at TEXT,
  consecutive_failures INTEGER NOT NULL DEFAULT 0 CHECK(consecutive_failures >= 0),
  successful_runs INTEGER NOT NULL DEFAULT 0 CHECK(successful_runs >= 0),
  failed_runs INTEGER NOT NULL DEFAULT 0 CHECK(failed_runs >= 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(campaign_id, opaque_id)
);

CREATE TABLE IF NOT EXISTS qa_account_leases (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES qa_account_pool(id) ON DELETE RESTRICT,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  job_id TEXT NOT NULL REFERENCES qa_jobs(id) ON DELETE RESTRICT,
  device_id TEXT NOT NULL REFERENCES registered_devices(device_id) ON DELETE RESTRICT,
  fencing_token INTEGER NOT NULL DEFAULT 0 CHECK(fencing_token >= 0),
  lease_role TEXT NOT NULL DEFAULT 'primary' CHECK(lease_role IN ('primary', 'standby')),
  status TEXT NOT NULL DEFAULT 'leased' CHECK(status IN (
    'leased', 'active_verified', 'released', 'quarantined', 'expired'
  )),
  leased_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  released_at TEXT,
  release_reason TEXT,
  UNIQUE(job_id, account_id, fencing_token)
);

CREATE TABLE IF NOT EXISTS qa_hot_cache_packages (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL REFERENCES registered_devices(device_id) ON DELETE RESTRICT,
  app_package TEXT NOT NULL,
  version_code INTEGER CHECK(version_code IS NULL OR version_code > 0),
  apk_sha256 TEXT,
  installed_by_daemon INTEGER NOT NULL DEFAULT 1 CHECK(installed_by_daemon IN (0, 1)),
  lifecycle_policy TEXT NOT NULL DEFAULT 'patrol_hot_cache' CHECK(lifecycle_policy IN (
    'patrol_hot_cache', 'one_off_uninstall', 'resident_no_install'
  )),
  status TEXT NOT NULL DEFAULT 'cached' CHECK(status IN ('cached', 'evicted', 'uninstalled')),
  hit_count INTEGER NOT NULL DEFAULT 0 CHECK(hit_count >= 0),
  installed_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_used_at TEXT NOT NULL DEFAULT (datetime('now')),
  evicted_at TEXT,
  UNIQUE(device_id, app_package)
);

CREATE INDEX IF NOT EXISTS idx_qa_account_pool_campaign_alloc
  ON qa_account_pool(campaign_id, status, cooldown_until, last_used_at, successful_runs);
CREATE INDEX IF NOT EXISTS idx_qa_account_leases_job_status
  ON qa_account_leases(job_id, status, lease_role);
CREATE INDEX IF NOT EXISTS idx_qa_account_leases_device_exp
  ON qa_account_leases(device_id, status, expires_at);
CREATE INDEX IF NOT EXISTS idx_qa_hot_cache_device_lru
  ON qa_hot_cache_packages(device_id, status, last_used_at);
CREATE INDEX IF NOT EXISTS idx_qa_jobs_v12d_lane_priority
  ON qa_jobs(queue_lane, status, priority_score DESC, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_qa_artifacts_r2_backend
  ON qa_artifacts(storage_backend, r2_object_key);

-- ============================================================================
-- V12-E AI-AGENT SCOPED API V2, DEVICE CODE PAIRING & TRIGGER QUOTAS (0008)
-- ============================================================================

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

-- ============================================================================
-- V12-F SIGNED CUSTOMER WEBHOOKS, DELIVERIES & PLAY TRACK SYNC EVENTS (0009)
-- ============================================================================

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

-- ============================================================================
-- V12.2 COMMERCE-FIRST PURCHASE, ENTITLEMENT & ATOMIC BINDING (0010)
-- ============================================================================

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

-- =============================================================================
-- V13 CONVERSATIONAL OPERATING WORKSPACE & DURABLE EVENT JOURNAL (Migration 0011)
-- =============================================================================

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

CREATE TABLE IF NOT EXISTS workspace_read_states (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  thread_id TEXT NOT NULL REFERENCES workspace_threads(id) ON DELETE RESTRICT,
  last_read_seq INTEGER NOT NULL DEFAULT 0 CHECK(last_read_seq >= 0),
  muted INTEGER NOT NULL DEFAULT 0 CHECK(muted IN (0, 1)),
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY(user_id, thread_id)
);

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

-- =============================================================================
-- V12 WAVE 2 HARDENING: TESTER BRIEFS & HOT-PATH INDEXES (Migration 0012)
-- =============================================================================

CREATE TABLE IF NOT EXISTS campaign_tester_briefs (
  campaign_id TEXT PRIMARY KEY REFERENCES campaigns(id) ON DELETE CASCADE,
  app_pricing_type TEXT NOT NULL DEFAULT 'free' CHECK (app_pricing_type IN ('free', 'paid', 'freemium_paywall')),
  login_type TEXT NOT NULL DEFAULT 'none' CHECK (login_type IN ('none', 'email_password', 'google_signin', 'phone_otp', 'magic_link', 'invite_code', 'other')),
  access_notes_cipher_b64 TEXT,
  access_notes_iv_b64 TEXT,
  access_notes_preview TEXT,
  promo_codes_cipher_b64 TEXT,
  promo_codes_iv_b64 TEXT,
  promo_codes_count INTEGER NOT NULL DEFAULT 0,
  release_notes_for_testers TEXT,
  updated_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_qa_jobs_lease_started
  ON qa_jobs(lease_started_at DESC) WHERE lease_started_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_refund_retest_cases_user_created
  ON refund_retest_cases(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_qa_account_leases_status_exp
  ON qa_account_leases(status, expires_at);
CREATE INDEX IF NOT EXISTS idx_qa_account_pool_status_cd
  ON qa_account_pool(status, cooldown_until);
CREATE INDEX IF NOT EXISTS idx_service_windows_status_end
  ON service_windows(status, service_end_at);
CREATE INDEX IF NOT EXISTS idx_support_cases_order_id
  ON support_cases(order_id);
CREATE INDEX IF NOT EXISTS idx_rate_limits_window_start
  ON rate_limits(window_start);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at
  ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_qa_artifacts_r2_prune
  ON qa_artifacts(storage_backend, artifact_status, created_at);

-- =============================================================================
-- WAVE V16: SHAREABLE PROOF LINKS, REFERRALS, CREDIT WALLET & BUNDLES (0013)
-- =============================================================================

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

CREATE INDEX IF NOT EXISTS idx_campaign_share_links_campaign_status
  ON campaign_share_links(campaign_id, status);
CREATE INDEX IF NOT EXISTS idx_credit_wallet_ledger_user_created
  ON credit_wallet_ledger(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_app_credit_bundles_user_created
  ON app_credit_bundles(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_referral_redemptions_referrer
  ON referral_redemptions(referrer_user_id);

-- Wave V18 (0014): Autonomous Lifecycle (Dodo Subscriptions, Daily QA Rollups & Campaign QA Config)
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
    'pending', 'active', 'on_hold', 'paused', 'cancelled', 'expired', 'failed'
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

CREATE TABLE IF NOT EXISTS campaign_qa_daily_rollups (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  patrol_date TEXT NOT NULL,
  day_number INTEGER NOT NULL DEFAULT 1 CHECK (day_number >= 1),
  latest_job_id TEXT,
  latest_run_id TEXT,
  device_id TEXT,
  session_mode TEXT NOT NULL DEFAULT 'anonymous_smoke' CHECK (session_mode IN (
    'multi_account_verified', 'anonymous_smoke', 'android_multi_user', 'mixed'
  )),
  outcome TEXT NOT NULL DEFAULT 'passed' CHECK (outcome IN (
    'passed', 'smoke_passed', 'partial', 'failed', 'inconclusive', 'missed_offline'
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

CREATE TABLE IF NOT EXISTS campaign_qa_config (
  campaign_id TEXT PRIMARY KEY REFERENCES campaigns(id) ON DELETE CASCADE,
  login_recipe_mode TEXT NOT NULL DEFAULT 'auto' CHECK (login_recipe_mode IN (
    'auto', 'ui_credential_form', 'deeplink_token_auth', 'intent_qa_fixture', 'android_multi_user', 'anonymous_guest_flow'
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

CREATE INDEX IF NOT EXISTS idx_dodo_subscriptions_user_status
  ON dodo_subscriptions(user_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_dodo_subscriptions_campaign
  ON dodo_subscriptions(campaign_id, status);
CREATE INDEX IF NOT EXISTS idx_campaign_qa_daily_rollups_camp_date
  ON campaign_qa_daily_rollups(campaign_id, patrol_date DESC);
CREATE INDEX IF NOT EXISTS idx_campaign_qa_daily_rollups_outcome
  ON campaign_qa_daily_rollups(outcome, patrol_date DESC);
