-- GOOtester V12 — Migration 0012: Wave 2 Hardening (Duplicate-Payment Guard, Hot-Path Indexes & Tester Briefs)
-- Strictly additive, non-destructive, idempotent DDL: zero destructive statements, zero mutation of historical rows.

PRAGMA defer_foreign_keys = ON;

-- 1. Production duplicate-payment uniqueness guard (mirrors post-quarantine reconcile invariant)
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_unique_active_payment
  ON payment_orders(provider, environment, dodo_payment_id)
  WHERE dodo_payment_id IS NOT NULL AND lifecycle_state NOT IN ('review_required');

-- 2. Nine hot-path operational indexes eliminating D1 full table scans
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

-- 3. Customer-to-tester access instructions, paid-app promo codes & hotfix release notes
--    Cleanly isolated from public reports; encrypted access notes & promo codes at rest.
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
