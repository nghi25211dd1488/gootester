-- GOOtester V12-C — Migration 0005: Sequential Hardware QA Engine, Opaque Identities,
-- Per-Identity Checkpoints, Case Results, Device Health Telemetry & Monotonic Lease Fencing.
-- Numbered 0005 with non-colliding table names so it composes cleanly with V12-A (0003) and V12-B (0004).
-- Strictly additive, non-destructive DDL preserving all existing tables, rows, and legacy records (C-029).
-- Zero raw device serials, zero Google emails, zero credentials.

PRAGMA defer_foreign_keys = ON;

-- 1. Operator-Approved Opaque QA Identities (NEVER stores Google emails, passwords, or cookies)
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

-- 2. Per-Attempt, Per-Identity Sequential Execution & Checkpoint State (C-006, C-007, C-008, C-019)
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

-- 3. Deterministic Per-Case Outcomes & Real Measured Metrics (C-013, C-014, C-015)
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

-- 4. Physical Device Preflight & Health Telemetry Events (Nullable measurements; never default 0)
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

-- 5. Additive V12-C Columns on qa_jobs (Scope, Limit, Fencing Token, Aggregate Outcome, Pause Control)
ALTER TABLE qa_jobs ADD COLUMN selection_mode TEXT CHECK(selection_mode IS NULL OR selection_mode IN (
  'explicit_list', 'all_approved', 'single_identity', 'legacy_compat'
));
ALTER TABLE qa_jobs ADD COLUMN requested_identities_json TEXT;
ALTER TABLE qa_jobs ADD COLUMN max_identities_limit INTEGER DEFAULT 20 CHECK(
  max_identities_limit IS NULL OR (max_identities_limit >= 1 AND max_identities_limit <= 20)
);
ALTER TABLE qa_jobs ADD COLUMN test_suite_version TEXT DEFAULT 'v12c.1';
ALTER TABLE qa_jobs ADD COLUMN deadline_at TEXT;
ALTER TABLE qa_jobs ADD COLUMN fencing_token INTEGER NOT NULL DEFAULT 0 CHECK(fencing_token >= 0);
ALTER TABLE qa_jobs ADD COLUMN aggregate_outcome TEXT CHECK(aggregate_outcome IS NULL OR aggregate_outcome IN (
  'complete', 'partial', 'failed', 'blocked', 'cancelled'
));
ALTER TABLE qa_jobs ADD COLUMN paused_at TEXT;
ALTER TABLE qa_jobs ADD COLUMN paused_reason TEXT;
ALTER TABLE qa_jobs ADD COLUMN allow_anonymous_smoke INTEGER NOT NULL DEFAULT 0 CHECK(allow_anonymous_smoke IN (0, 1));
ALTER TABLE qa_jobs ADD COLUMN identity_counts_json TEXT;
ALTER TABLE qa_jobs ADD COLUMN excluded_identities_count INTEGER NOT NULL DEFAULT 0 CHECK(excluded_identities_count >= 0);

-- 6. Additive V12-C Artifact Integrity & Evidence Manifest Columns on qa_artifacts (C-023, C-024)
ALTER TABLE qa_artifacts ADD COLUMN artifact_status TEXT NOT NULL DEFAULT 'present' CHECK(
  artifact_status IN ('present', 'missing', 'hash_mismatch', 'redacted_excluded')
);
ALTER TABLE qa_artifacts ADD COLUMN expected_sha256 TEXT;
ALTER TABLE qa_artifacts ADD COLUMN case_id TEXT;
ALTER TABLE qa_artifacts ADD COLUMN opaque_id TEXT;
ALTER TABLE qa_artifacts ADD COLUMN retention_days INTEGER DEFAULT 30 CHECK(retention_days IS NULL OR retention_days > 0);
ALTER TABLE qa_artifacts ADD COLUMN source TEXT DEFAULT 'device_runner';

-- 7. Indexes for V12-C Hardware QA Queries, Fencing, Health & Case Inspection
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
