-- GOOtester V12-B — Migration 0004: Operations, Support Desk, Human Feedback,
-- Google Play Decision Provenance, Setup Reviews, Retest/Refund & Cost Ledger.
-- Strictly additive, non-destructive migration preserving all V11, V12-A Rev 1 & Rev 2 tables.
-- Uses distinct `v12b_*` table names where Rev 2 (`0003`) defines domain tables to guarantee
-- zero schema collision on merge.

PRAGMA defer_foreign_keys = ON;

-- 1. Support Tickets (Customer & Admin Support Desk)
CREATE TABLE IF NOT EXISTS v12b_support_tickets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  campaign_id TEXT REFERENCES campaigns(id) ON DELETE RESTRICT,
  category TEXT NOT NULL DEFAULT 'other' CHECK(category IN ('setup', 'testing', 'billing', 'retest', 'technical', 'other')),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('low', 'normal', 'high', 'urgent')),
  subject TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open', 'waiting_customer', 'waiting_ops', 'resolved', 'closed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. Support Ticket Messages (Strictly Separates customer_visible vs internal_only)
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

-- 3. Consented Human Tester Registry (Strictly Separate from Automated Hardware Devices)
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

-- 4. Attributable Human Tester Feedback (Zero Invented Star Ratings)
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

-- 5. Append-Only Google Play Production Decision Provenance Log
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

-- 6. Policy-Gated Retest & Refund Review Requests (No Client Auto-Refund)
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

-- 7. Play Console Closed-Track Setup Attestation & Ops Verification Queue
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

-- 8. Operational Alerts & Watchdog Acknowledgements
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

-- 9. Authorized Operating Costs Ledger (Zero Fabricated Margin Estimates)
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

-- Indexes for tenant lookup, pagination & operational queues
CREATE INDEX IF NOT EXISTS idx_v12b_support_tickets_user ON v12b_support_tickets(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_v12b_support_tickets_state ON v12b_support_tickets(state, updated_at);
CREATE INDEX IF NOT EXISTS idx_v12b_support_messages_ticket_vis ON v12b_support_messages(ticket_id, visibility, created_at);
CREATE INDEX IF NOT EXISTS idx_tester_registry_status ON tester_registry(consent_status, availability_status);
CREATE INDEX IF NOT EXISTS idx_v12b_tester_feedback_campaign ON v12b_tester_feedback(campaign_id, observed_at);
CREATE INDEX IF NOT EXISTS idx_google_decisions_campaign ON google_play_decisions(campaign_id, recorded_at);
CREATE INDEX IF NOT EXISTS idx_retest_refund_campaign ON retest_refund_requests(campaign_id, created_at);
CREATE INDEX IF NOT EXISTS idx_retest_refund_state ON retest_refund_requests(state, updated_at);
CREATE INDEX IF NOT EXISTS idx_setup_reviews_state ON campaign_setup_reviews(admin_review_state, updated_at);
CREATE INDEX IF NOT EXISTS idx_ops_alerts_state ON ops_alerts(state, severity, updated_at);
CREATE INDEX IF NOT EXISTS idx_operating_costs_date ON operating_costs(incurred_date, category);
