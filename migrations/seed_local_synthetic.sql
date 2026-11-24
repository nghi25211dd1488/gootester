-- LOCAL DEVELOPMENT & TESTING ONLY — NEVER EXECUTE AGAINST STAGING OR PRODUCTION!
-- 100% synthetic identities, synthetic test product IDs, and synthetic device IDs.
-- Zero real emails, zero real tokens, zero real device serials, zero fabricated verified telemetry.
-- Note: Local seed intentionally does NOT fabricate 12/15/25 full human tester supply;
-- commercial capacity gating stays fail-closed until verified consented testers exist.

PRAGMA foreign_keys = ON;

INSERT OR IGNORE INTO system_settings (key, value) VALUES
  ('dodo_mode', 'test'),
  ('dodo_product_basic', 'pdt_local_test_basic_001'),
  ('dodo_product_standard', 'pdt_local_test_standard_001'),
  ('dodo_product_premium', 'pdt_local_test_premium_001'),
  ('default_google_group', 'testers-local@example.test');

INSERT OR IGNORE INTO users (id, email, name, auth_provider, email_verified, credits, role) VALUES
  ('usr_sim_admin_001', 'admin1@example.test', 'Synthetic Admin', 'email', 1, 0, 'admin'),
  ('usr_sim_dev_001', 'dev1@example.test', 'Synthetic Developer One', 'email', 1, 0, 'customer'),
  ('usr_sim_unverified_001', 'unverified1@example.test', 'Synthetic Unverified User', 'email', 0, 0, 'customer');

INSERT OR IGNORE INTO user_identities (id, user_id, provider, provider_subject, provider_email, email_verified) VALUES
  ('uid_sim_admin_001', 'usr_sim_admin_001', 'email', 'admin1@example.test', 'admin1@example.test', 1),
  ('uid_sim_dev_001', 'usr_sim_dev_001', 'email', 'dev1@example.test', 'dev1@example.test', 1),
  ('uid_sim_unverified_001', 'usr_sim_unverified_001', 'email', 'unverified1@example.test', 'unverified1@example.test', 0);

INSERT OR IGNORE INTO applications (
  id, user_id, package_id, display_name, allowed_countries_json, all_countries_required, state
) VALUES (
  'app_sim_001',
  'usr_sim_dev_001',
  'com.example.syntheticapp',
  'Synthetic Demo App',
  '["CA","GB","KR","US"]',
  0,
  'active'
);

INSERT OR IGNORE INTO plan_snapshots (
  id, tier, amount_minor, currency, target_testers, service_days, buffer_days, terms_version
) VALUES
  ('ps_sim_basic_001', 'basic', 1400, 'USD', 12, 14, 0, 'v12a-rev2-2026-11-24'),
  ('ps_sim_standard_001', 'standard', 2400, 'USD', 15, 14, 2, 'v12a-rev2-2026-11-24'),
  ('ps_sim_premium_001', 'premium', 4900, 'USD', 25, 21, 3, 'v12a-rev2-2026-11-24');

INSERT OR IGNORE INTO registered_devices (
  device_id, label, secret_hash, secret_salt, key_version, status,
  observed_model, observed_android_ver, capabilities_json, owner_approved, last_heartbeat_at
) VALUES (
  'dev_sim_001',
  'Synthetic Local Emulator 001',
  'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  'sim_salt_local_001',
  1,
  'active',
  'Android SDK Emulator (Synthetic)',
  '14',
  '{"abi":"arm64-v8a","synthetic":true,"adb_protocol":"v2"}',
  1,
  datetime('now')
);

INSERT OR IGNORE INTO campaigns (
  id, user_id, app_package, app_name, version_name, version_code, source_origin,
  plan_tier, price_usd, payment_status, paid_order_id, google_group, play_optin_url,
  preflight_status, onboarding_step, group_confirmed, countries_confirmed,
  status, current_day, target_days, buffer_days, testers_assigned, testers_opted_in,
  provenance, original_status, application_id, plan_snapshot_id, terms_version,
  setup_state, delivery_state, target_countries_json
) VALUES (
  'camp_sim_001',
  'usr_sim_dev_001',
  'com.example.syntheticapp',
  'Synthetic Demo App',
  '1.0.0',
  1,
  'web_console',
  'standard',
  24,
  'paid',
  'ord_sim_test_001',
  'testers-local@example.test',
  'https://play.google.com/apps/testing/com.example.syntheticapp',
  'unknown',
  3,
  1,
  1,
  'pending_qa',
  0,
  14,
  2,
  0,
  0,
  'synthetic_local',
  'draft',
  'app_sim_001',
  'ps_sim_standard_001',
  'v12a-rev2-2026-11-24',
  'attested',
  'draft',
  '["CA","GB","KR","US"]'
);

INSERT OR IGNORE INTO payment_orders (
  id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, currency, quantity,
  credits_granted, provider, environment, dodo_session_id, dodo_payment_id, dodo_product_id,
  webhook_id, status, lifecycle_state, paid_at, plan_snapshot_id, terms_version,
  target_testers_snapshot, service_days_snapshot, buffer_days_snapshot, fulfillment_state
) VALUES (
  'ord_sim_test_001',
  'usr_sim_dev_001',
  'dev1@example.test',
  'camp_sim_001',
  'standard',
  24,
  2400,
  'USD',
  1,
  1,
  'dodopayments',
  'test',
  'cks_sim_test_001',
  'pay_sim_test_001',
  'pdt_local_test_standard_001',
  'evt_sim_test_001',
  'paid',
  'paid',
  datetime('now'),
  'ps_sim_standard_001',
  'v12a-rev2-2026-11-24',
  15,
  14,
  2,
  'pending'
);

INSERT OR IGNORE INTO payment_fulfillments (
  id, order_id, provider, environment, dodo_payment_id, campaign_id, user_id,
  plan_tier, amount_cents, currency
) VALUES (
  'ful_sim_test_001',
  'ord_sim_test_001',
  'dodopayments',
  'test',
  'pay_sim_test_001',
  'camp_sim_001',
  'usr_sim_dev_001',
  'standard',
  2400,
  'USD'
);

INSERT OR IGNORE INTO campaign_entitlements (
  id, campaign_id, user_id, source_type, order_id, plan_tier, testers_target, duration_days,
  status, plan_snapshot_id, buffer_days, terms_version
) VALUES (
  'ent_sim_001',
  'camp_sim_001',
  'usr_sim_dev_001',
  'dodo_paid',
  'ord_sim_test_001',
  'standard',
  15,
  14,
  'active',
  'ps_sim_standard_001',
  2,
  'v12a-rev2-2026-11-24'
);

INSERT OR IGNORE INTO app_releases (
  id, campaign_id, application_id, app_package, version_name, version_code, source_origin, idempotency_key, created_by
) VALUES (
  'rel_sim_001',
  'camp_sim_001',
  'app_sim_001',
  'com.example.syntheticapp',
  '1.0.0',
  1,
  'web_console',
  'idem_sim_rel_001',
  'usr_sim_dev_001'
);

INSERT OR IGNORE INTO qa_jobs (
  id, campaign_id, release_id, app_package, operation_type, idempotency_key, status, max_attempts
) VALUES (
  'job_sim_001',
  'camp_sim_001',
  'rel_sim_001',
  'com.example.syntheticapp',
  'smoke_qa',
  'idem_sim_job_001',
  'queued',
  3
);

INSERT OR IGNORE INTO human_tester_enrollments (
  id, campaign_id, participant_ref, consent_recorded_at, enrollment_status, provenance
) VALUES (
  'hte_sim_001',
  'camp_sim_001',
  'participant_sim_001',
  datetime('now'),
  'assigned',
  'human_attested'
);

-- Local-only synthetic tester fixtures (only 2 rows: intentionally below 12-tester threshold so sales stay gated)
INSERT OR IGNORE INTO testers (
  id, pseudonym_alias, status, consent_state, consent_version, consented_at,
  identity_verified, identity_fingerprint_hash, regions_json, device_class, capacity_limit, provenance
) VALUES
  (
    'tes_sim_001', 'SimTester-Alpha', 'active', 'consented', 'v12a-synthetic-local-1', datetime('now'),
    1, '1111111111111111111111111111111111111111111111111111111111111111', '["US","CA"]', 'android_14_midrange', 3, 'synthetic_local_test'
  ),
  (
    'tes_sim_002', 'SimTester-Beta', 'active', 'consented', 'v12a-synthetic-local-1', datetime('now'),
    1, '2222222222222222222222222222222222222222222222222222222222222222', '["GB","KR"]', 'android_14_flagship', 3, 'synthetic_local_test'
  );
