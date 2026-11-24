-- GOOtester V12-A Revision 2 — Migration 0003: Domain Contracts for Applications,
-- Plan Snapshots, Real Consented Human Testers, Capacity Reservations, Continuity Observations,
-- Service Windows, Independent Google Outcomes, Support, Refund/Retest & Legacy Reconciliation.
-- Strictly additive, non-destructive DDL preserving all existing tables and rows.

PRAGMA defer_foreign_keys = ON;

-- 1. Owner-Scoped Applications (user_id + package_id identity; NO forced all-countries requirement)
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

-- 2. Immutable Contractual Plan Snapshots (INV-03: $14/12, $24/15, $49/25 retained at order time)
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

-- 3. Consented Real Human Tester Roster (INV-05, INV-11: 1 person = max 1 count per campaign)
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

-- 4. Atomic Human Tester Capacity Reservations (INV-03, INV-05: temporary hold + shortfall handling)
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

-- 5. Contractual Service Windows (Starts ONLY when setup ready + actual recruitment start recorded)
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

-- 6. Real Human Tester Assignments (UNIQUE per campaign attempt + person; replacement starts fresh)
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

-- 7. Append-Only Tester Opt-In / Opt-Out / Participation / Feedback Events (INV-06 continuity source)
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

-- 8. Structured Real Human Tester Feedback (Immutable tester content; developer tracks fixes separately)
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

-- 9. Independent Google Play Outcomes (Append-only, provenance mandatory; NEVER derived from service clock)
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

-- 10. Support Cases & Threaded Messages (INV-12)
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

-- 11. Refund & Retest Cases (Linked to original order/campaign, idempotent refund tracking, preserves evidence)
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

-- 12. Append-Only Campaign State Transition Events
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

-- 13. Setup Attestation & Preflight Reachability Observations (404 != verified)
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

-- 14. Immutable Report Version Snapshots (CAM-17: corrections create version N+1, never mutate old)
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

-- 15. Legacy Reconciliation Ledger (Non-PII explicit source -> classification mapping, INV-10)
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

-- 16. Command Idempotency Receipts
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

-- Additive Columns on Existing Tables (Safe Nullable / Constant Defaults)
ALTER TABLE users ADD COLUMN auth_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN account_state TEXT DEFAULT 'active' CHECK(account_state IN ('pending', 'active', 'suspended', 'disabled'));

ALTER TABLE sessions ADD COLUMN auth_version INTEGER DEFAULT 1;
ALTER TABLE sessions ADD COLUMN step_up_at TEXT;

ALTER TABLE api_keys ADD COLUMN application_id TEXT;

ALTER TABLE app_releases ADD COLUMN application_id TEXT;

ALTER TABLE campaigns ADD COLUMN application_id TEXT;
ALTER TABLE campaigns ADD COLUMN plan_snapshot_id TEXT;
ALTER TABLE campaigns ADD COLUMN terms_version TEXT;
ALTER TABLE campaigns ADD COLUMN setup_state TEXT DEFAULT 'missing' CHECK(setup_state IN (
  'missing', 'attested', 'ready_for_recruitment', 'review_required'
));
ALTER TABLE campaigns ADD COLUMN delivery_state TEXT DEFAULT 'draft' CHECK(delivery_state IN (
  'draft', 'blocked_capacity', 'recruiting', 'ongoing', 'review_required', 'service_window_ended', 'completed'
));
ALTER TABLE campaigns ADD COLUMN target_countries_json TEXT DEFAULT '[]';
ALTER TABLE campaigns ADD COLUMN setup_attested_at TEXT;
ALTER TABLE campaigns ADD COLUMN setup_attested_by TEXT;
ALTER TABLE campaigns ADD COLUMN setup_checklist_version TEXT;
ALTER TABLE campaigns ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;

ALTER TABLE payment_orders ADD COLUMN plan_snapshot_id TEXT;
ALTER TABLE payment_orders ADD COLUMN terms_version TEXT;
ALTER TABLE payment_orders ADD COLUMN target_testers_snapshot INTEGER;
ALTER TABLE payment_orders ADD COLUMN service_days_snapshot INTEGER;
ALTER TABLE payment_orders ADD COLUMN buffer_days_snapshot INTEGER;
ALTER TABLE payment_orders ADD COLUMN request_key TEXT;
ALTER TABLE payment_orders ADD COLUMN request_hash TEXT;
ALTER TABLE payment_orders ADD COLUMN fulfillment_state TEXT DEFAULT 'pending' CHECK(fulfillment_state IN (
  'pending', 'fulfilled', 'blocked_shortfall', 'review_required', 'refunded', 'partially_refunded'
));

ALTER TABLE campaign_entitlements ADD COLUMN plan_snapshot_id TEXT;
ALTER TABLE campaign_entitlements ADD COLUMN buffer_days INTEGER DEFAULT 0;
ALTER TABLE campaign_entitlements ADD COLUMN terms_version TEXT;

-- Indexes for Tenant Isolation, Capacity Queries, Continuity Traversal, Support & Idempotency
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

CREATE INDEX IF NOT EXISTS idx_campaigns_application ON campaigns(application_id);
CREATE INDEX IF NOT EXISTS idx_campaigns_delivery_state ON campaigns(delivery_state, setup_state);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_user_request_key
  ON payment_orders(user_id, request_key) WHERE request_key IS NOT NULL;
