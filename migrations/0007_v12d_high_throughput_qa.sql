-- GOOtester V12-D — Migration 0007: High-Throughput Single-Device QA Engine (TINNO P780)
-- Adds:
-- 1. `qa_account_pool` (AES-256-GCM encrypted app-scoped test credential vault, zero plaintext secrets)
-- 2. `qa_account_leases` (atomic LRU + cooldown account leases & standby failover tracking)
-- 3. `qa_hot_cache_packages` (15-app hybrid on-device hot-cache state per registered device)
-- 4. Additive V12-D columns on `qa_jobs`, `qa_artifacts`, and `app_releases` for 3-lane WFQ scheduling,
--    flexible 1/3/5/20 rotation profiles, APK lifecycle policies, login recipes, RAM budgets, and R2 offload.
-- Strictly additive, non-destructive DDL preserving all existing tables, rows, and C-025 human-tester isolation.

PRAGMA defer_foreign_keys = ON;

-- 1. Encrypted App-Scoped Test Account Pool (ZERO plaintext passwords, tokens, or raw emails in opaque_id)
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

-- 2. Atomic Account Rotation Leases & Standby Failover Ledger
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

-- 3. On-Device 15-App Hybrid Hot-Cache Registry (never tracks protected resident packages)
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

-- 4. Additive V12-D Columns on qa_jobs (3-Lane WFQ, 1/3/5/20 Rotation, Lifecycle, APK R2 & RAM Budget)
ALTER TABLE qa_jobs ADD COLUMN queue_lane TEXT NOT NULL DEFAULT 'L1_standard' CHECK(queue_lane IN (
  'L0_express', 'L1_standard', 'L2_deep'
));
ALTER TABLE qa_jobs ADD COLUMN priority_score REAL NOT NULL DEFAULT 100.0;
ALTER TABLE qa_jobs ADD COLUMN rotation_count INTEGER DEFAULT 3 CHECK(
  rotation_count IS NULL OR rotation_count IN (1, 3, 5, 20)
);
ALTER TABLE qa_jobs ADD COLUMN lifecycle_policy TEXT NOT NULL DEFAULT 'patrol_hot_cache' CHECK(lifecycle_policy IN (
  'patrol_hot_cache', 'one_off_uninstall', 'resident_no_install'
));
ALTER TABLE qa_jobs ADD COLUMN apk_r2_key TEXT;
ALTER TABLE qa_jobs ADD COLUMN apk_sha256 TEXT;
ALTER TABLE qa_jobs ADD COLUMN login_recipe_mode TEXT NOT NULL DEFAULT 'intent_qa_fixture' CHECK(login_recipe_mode IN (
  'intent_qa_fixture', 'deeplink_token_auth', 'ui_credential_form', 'anonymous_guest_flow'
));
ALTER TABLE qa_jobs ADD COLUMN ram_budget_json TEXT;

-- 5. Additive V12-D Columns on qa_artifacts (Cloudflare R2 Evidence Offload; `byte_size` exists since 0002)
ALTER TABLE qa_artifacts ADD COLUMN r2_object_key TEXT;
ALTER TABLE qa_artifacts ADD COLUMN content_type TEXT;
ALTER TABLE qa_artifacts ADD COLUMN storage_backend TEXT NOT NULL DEFAULT 'local_ref' CHECK(storage_backend IN (
  'local_ref', 'r2_object', 'inline_redacted'
));

-- 6. Additive V12-D Columns on app_releases (Verified R2 APK Binary Metadata)
ALTER TABLE app_releases ADD COLUMN apk_r2_key TEXT;
ALTER TABLE app_releases ADD COLUMN apk_sha256 TEXT;
ALTER TABLE app_releases ADD COLUMN apk_size_bytes INTEGER CHECK(apk_size_bytes IS NULL OR apk_size_bytes >= 0);

-- 7. V12-D Operational Indexes (non-colliding with existing idx_qa_jobs_status_lease)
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
