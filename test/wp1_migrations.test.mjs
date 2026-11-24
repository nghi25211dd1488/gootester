import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';

import {
  REPO_ROOT,
  MIGRATIONS_DIR,
  MIGRATION_FILES,
  LEGACY_TABLES,
  V12_TABLES,
  assertSafeMigrationTarget,
  scanSqlForDestructiveDdl,
  applyMigrationFile,
  applyMigrationsAndBackfill,
  backupDatabaseToFile,
  restoreBackupToIsolatedFile,
  rehearseBackupAndRestore,
  sha256Hex,
} from '../scripts/migrate_reconcile.mjs';
import { createLocalD1, createMigratedD1 } from './helpers/local_d1.mjs';

/**
 * Builds an isolated synthetic V11 baseline database (13 legacy tables ONLY, pre-V12 columns)
 * with realistic anomalies (legacy verified check-ins, raw sessions, duplicate payment IDs,
 * orphan rows, legacy OAuth user without immutable subject, case-colliding email user).
 * Uses 100% synthetic identities and synthetic device IDs.
 */
function buildSyntheticV11BaselineDb(db) {
  db.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      avatar_url TEXT,
      auth_provider TEXT DEFAULT 'email',
      email_verified INTEGER DEFAULT 0,
      password_hash TEXT,
      password_salt TEXT,
      credits INTEGER DEFAULT 0,
      role TEXT DEFAULT 'customer',
      created_at TEXT DEFAULT (datetime('now')),
      last_login_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE api_keys (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      key_prefix TEXT NOT NULL,
      key_hash TEXT UNIQUE NOT NULL,
      label TEXT DEFAULT 'Legacy Key',
      last_used_at TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE rate_limits (
      bucket_key TEXT PRIMARY KEY,
      hit_count INTEGER DEFAULT 1,
      window_start TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE payment_orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_email TEXT NOT NULL,
      campaign_id TEXT,
      plan_tier TEXT NOT NULL,
      amount_usd INTEGER NOT NULL,
      credits_granted INTEGER DEFAULT 1,
      provider TEXT DEFAULT 'dodopayments',
      dodo_session_id TEXT,
      dodo_payment_id TEXT,
      dodo_product_id TEXT,
      webhook_id TEXT UNIQUE,
      checkout_url TEXT,
      status TEXT DEFAULT 'pending',
      created_at TEXT DEFAULT (datetime('now')),
      paid_at TEXT
    );
    CREATE TABLE system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE credit_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      campaign_id TEXT,
      order_id TEXT,
      plan_tier TEXT,
      delta INTEGER NOT NULL,
      balance_after INTEGER NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT,
      actor_type TEXT NOT NULL,
      event_type TEXT NOT NULL,
      target_id TEXT,
      ip_address TEXT,
      metadata_json TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE campaigns (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      app_package TEXT NOT NULL,
      app_name TEXT NOT NULL,
      version_name TEXT DEFAULT '1.0.0',
      version_code INTEGER DEFAULT 1,
      source_origin TEXT DEFAULT 'web_console',
      plan_tier TEXT DEFAULT 'standard',
      price_usd INTEGER DEFAULT 24,
      payment_status TEXT DEFAULT 'unpaid',
      paid_order_id TEXT,
      google_group TEXT DEFAULT 'testers-sim@example.test',
      play_optin_url TEXT,
      preflight_status TEXT DEFAULT 'unverified',
      preflight_http_code INTEGER DEFAULT 0,
      preflight_checked_at TEXT,
      onboarding_step INTEGER DEFAULT 1,
      group_confirmed INTEGER DEFAULT 0,
      countries_confirmed INTEGER DEFAULT 0,
      status TEXT DEFAULT 'draft',
      current_day INTEGER DEFAULT 0,
      target_days INTEGER DEFAULT 14,
      buffer_days INTEGER DEFAULT 2,
      testers_assigned INTEGER DEFAULT 15,
      testers_opted_in INTEGER DEFAULT 0,
      avg_ram_mb REAL DEFAULT 0,
      avg_jank_pct REAL DEFAULT 0,
      crash_count INTEGER DEFAULT 0,
      anr_count INTEGER DEFAULT 0,
      last_patrol_date TEXT,
      production_answers_md TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE daily_checkins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_id TEXT NOT NULL,
      day_number INTEGER NOT NULL,
      date_str TEXT NOT NULL,
      version_code INTEGER DEFAULT 1,
      testers_active INTEGER DEFAULT 15,
      avg_ram_mb REAL DEFAULT 83.03,
      avg_jank_pct REAL DEFAULT 4.6,
      crash_count INTEGER DEFAULT 0,
      anr_count INTEGER DEFAULT 0,
      proof_sha256 TEXT,
      status TEXT DEFAULT 'verified',
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE(campaign_id, day_number)
    );
    CREATE TABLE tester_nodes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_id TEXT NOT NULL,
      slot_index INTEGER NOT NULL,
      public_alias TEXT NOT NULL,
      flagship_model TEXT NOT NULL,
      region TEXT NOT NULL,
      android_version TEXT NOT NULL,
      opted_in INTEGER DEFAULT 0,
      last_run_day INTEGER DEFAULT 0,
      ram_pss_mb REAL DEFAULT 0,
      jank_pct REAL DEFAULT 0,
      proof_sha256 TEXT,
      status TEXT DEFAULT 'pending',
      internal_email TEXT,
      internal_serial TEXT,
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE job_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_id TEXT NOT NULL,
      app_package TEXT NOT NULL,
      day_number INTEGER DEFAULT 1,
      version_code INTEGER DEFAULT 1,
      target_email TEXT NOT NULL,
      device_serial TEXT DEFAULT 'dev_sim_legacy_001',
      action_type TEXT DEFAULT 'closed_loop_tour',
      status TEXT DEFAULT 'completed',
      attempts INTEGER DEFAULT 0,
      max_attempts INTEGER DEFAULT 3,
      leased_until TEXT,
      error_message TEXT,
      proof_sha256 TEXT,
      result_json TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      completed_at TEXT
    );
    CREATE TABLE device_heartbeats (
      serial TEXT PRIMARY KEY,
      model TEXT NOT NULL,
      android_ver TEXT NOT NULL,
      battery TEXT DEFAULT '100%',
      transport TEXT DEFAULT 'USB Direct',
      accounts_json TEXT,
      total_runs INTEGER DEFAULT 1,
      status TEXT DEFAULT 'online',
      last_seen_at TEXT DEFAULT (datetime('now'))
    );
  `);

  // Synthetic V11 rows including realistic anomalies
  db.exec(`
    INSERT INTO system_settings (key, value) VALUES
      ('dodo_mode', 'test'),
      ('dodo_product_standard', 'pdt_sim_standard_001');

    INSERT INTO users (id, email, name, auth_provider, email_verified, password_hash, password_salt, credits, role, created_at) VALUES
      ('usr_sim_01', 'dev1@example.test', 'Synthetic Dev One', 'email', 1, 'pbkdf2:100000:aabb:ccdd', 'aabb', 1, 'customer', '2026-01-01 00:00:00'),
      ('usr_sim_02', 'DEV1@EXAMPLE.TEST', 'Case Collision Dev', 'email', 0, 'pbkdf2:100000:eeff:1122', 'eeff', 0, 'customer', '2026-01-02 00:00:00'),
      ('usr_sim_03', 'oauth1@example.test', 'Legacy Google User', 'google', 1, NULL, NULL, 0, 'customer', '2026-01-03 00:00:00');

    INSERT INTO sessions (token, user_id, ip_address, user_agent, expires_at, created_at) VALUES
      ('raw_legacy_bearer_secret_001', 'usr_sim_01', '198.51.100.1', 'TestAgent/1.0', '2027-01-01 00:00:00', '2026-01-10 00:00:00'),
      ('raw_legacy_orphan_secret_002', 'usr_missing_999', '198.51.100.2', 'TestAgent/1.0', '2027-01-01 00:00:00', '2026-01-11 00:00:00');

    INSERT INTO api_keys (id, user_id, key_prefix, key_hash, label, created_at) VALUES
      ('key_sim_01', 'usr_sim_01', 'gt_live_sim1', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'CI Key 1', '2026-01-10 00:00:00'),
      ('key_sim_orphan', 'usr_missing_999', 'gt_live_orp1', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', 'Orphan Key', '2026-01-10 00:00:00');

    INSERT INTO rate_limits (bucket_key, hit_count, window_start) VALUES
      ('auth:198.51.100.1', 2, '2026-01-10 00:00:00');

    INSERT INTO campaigns (
      id, user_id, app_package, app_name, version_name, version_code, plan_tier, price_usd,
      payment_status, paid_order_id, status, current_day, testers_assigned, testers_opted_in,
      avg_ram_mb, avg_jank_pct, created_at
    ) VALUES
      ('camp_sim_01', 'usr_sim_01', 'com.example.sim1', 'Sim App 1', '1.0.0', 10, 'standard', 24, 'paid', 'ord_sim_01', 'active', 3, 15, 15, 83.03, 4.6, '2026-01-10 00:00:00'),
      ('camp_sim_orphan', 'usr_missing_888', 'com.example.orphan', 'Orphan App', '1.0.0', 1, 'basic', 14, 'unpaid', NULL, 'draft', 0, 0, 0, 0, 0, '2026-01-11 00:00:00');

    INSERT INTO payment_orders (
      id, user_id, user_email, campaign_id, plan_tier, amount_usd, credits_granted,
      provider, dodo_session_id, dodo_payment_id, dodo_product_id, webhook_id, status, created_at, paid_at
    ) VALUES
      ('ord_sim_01', 'usr_sim_01', 'dev1@example.test', 'camp_sim_01', 'standard', 24, 1, 'dodopayments', 'cks_1', 'pay_sim_dup_001', 'pdt_sim_standard_001', 'wh_1', 'paid', '2026-01-10 01:00:00', '2026-01-10 01:01:00'),
      ('ord_sim_02_dup', 'usr_sim_01', 'dev1@example.test', 'camp_sim_01', 'standard', 24, 1, 'dodopayments', 'cks_2', 'pay_sim_dup_001', 'pdt_sim_standard_001', 'wh_2', 'paid', '2026-01-10 01:02:00', '2026-01-10 01:03:00'),
      ('ord_sim_03_pending', 'usr_sim_03', 'oauth1@example.test', NULL, 'premium', 49, 1, 'dodopayments', 'cks_3', NULL, 'pdt_sim_premium_001', NULL, 'pending', '2026-01-12 00:00:00', NULL),
      ('ord_sim_04_orphan', 'usr_missing_777', 'orphan@example.test', 'camp_missing_777', 'basic', 14, 1, 'dodopayments', 'cks_4', 'pay_sim_orphan_001', 'pdt_sim_basic_001', 'wh_4', 'paid', '2026-01-13 00:00:00', '2026-01-13 00:01:00');

    INSERT INTO credit_ledger (user_id, campaign_id, order_id, plan_tier, delta, balance_after, reason, created_at) VALUES
      ('usr_sim_01', 'camp_sim_01', 'ord_sim_01', 'standard', 1, 1, 'legacy_paid_order', '2026-01-10 01:01:00'),
      ('usr_missing_777', 'camp_missing_777', 'ord_sim_04_orphan', 'basic', 1, 1, 'legacy_orphan_order', '2026-01-13 00:01:00');

    INSERT INTO audit_logs (user_id, actor_type, event_type, target_id, ip_address, metadata_json, created_at) VALUES
      ('usr_sim_01', 'customer', 'legacy_login', 'usr_sim_01', '198.51.100.1', '{}', '2026-01-10 00:00:00');

    INSERT INTO daily_checkins (campaign_id, day_number, date_str, version_code, testers_active, avg_ram_mb, avg_jank_pct, crash_count, anr_count, proof_sha256, status, created_at) VALUES
      ('camp_sim_01', 1, '2026-01-10', 10, 15, 83.03, 4.6, 0, 0, '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08', 'verified', '2026-01-10 02:00:00'),
      ('camp_missing_666', 1, '2026-01-11', 1, 12, 80.1, 3.2, 0, 0, 'abcd1234', 'verified', '2026-01-11 02:00:00');

    INSERT INTO tester_nodes (campaign_id, slot_index, public_alias, flagship_model, region, android_version, opted_in, last_run_day, ram_pss_mb, jank_pct, proof_sha256, status, internal_email, internal_serial) VALUES
      ('camp_sim_01', 1, 't***01@example.test', 'Pixel 8 Pro', 'US-East', 'Android 14', 1, 1, 83.03, 4.6, '9f86d081', 'active', 'slot1@example.test', 'dev_sim_legacy_001'),
      ('camp_missing_666', 1, 't***02@example.test', 'Galaxy S24', 'EU-West', 'Android 14', 1, 1, 82.0, 4.0, 'deadbeef', 'active', 'slot2@example.test', 'dev_sim_legacy_002');

    INSERT INTO job_queue (campaign_id, app_package, day_number, version_code, target_email, device_serial, action_type, status, attempts, proof_sha256, created_at, completed_at) VALUES
      ('camp_sim_01', 'com.example.sim1', 1, 10, 'slot1@example.test', 'dev_sim_legacy_001', 'closed_loop_tour', 'completed', 1, '9f86d081', '2026-01-10 01:30:00', '2026-01-10 01:35:00'),
      ('camp_missing_666', 'com.example.missing', 1, 1, 'slot2@example.test', 'dev_sim_legacy_002', 'closed_loop_tour', 'completed', 1, 'deadbeef', '2026-01-11 01:30:00', '2026-01-11 01:35:00');

    INSERT INTO device_heartbeats (serial, model, android_ver, total_runs, status, last_seen_at) VALUES
      ('dev_sim_legacy_001', 'Pixel 8 Pro', 'Android 14', 2, 'online', '2026-01-10 01:35:00');
  `);
}

test('D01: Zero destructive DDL, zero real PII/serials, clean schema.sql & environment guards', () => {
  const ddlPaths = [
    path.join(MIGRATIONS_DIR, '0001_v11_baseline_safe.sql'),
    path.join(MIGRATIONS_DIR, '0002_v12_security_evidence_expand.sql'),
    path.join(REPO_ROOT, 'schema.sql'),
  ];
  const seedPath = path.join(MIGRATIONS_DIR, 'seed_local_synthetic.sql');

  const prohibitedDdlPatterns = [
    /\bDROP\s+TABLE\b/i,
    /\bDROP\s+DATABASE\b/i,
    /\bTRUNCATE\s+TABLE\b/i,
    /device_serial\s+TEXT\s+DEFAULT/i,
    /DEFAULT\s+83\.03/i,
    /DEFAULT\s+4\.6/i,
    /DEFAULT\s+'verified'/i,
    /DEFAULT\s+'completed'/i,
    /testers_assigned\s+INTEGER[^,\n]*DEFAULT\s+15/i,
  ];

  const emailRegex = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;

  for (const filePath of ddlPaths) {
    assert.ok(fs.existsSync(filePath), `Expected SQL file to exist: ${filePath}`);
    const content = fs.readFileSync(filePath, 'utf8');
    assert.equal(scanSqlForDestructiveDdl(content, path.basename(filePath)), true);
    for (const pat of prohibitedDdlPatterns) {
      assert.equal(pat.test(content), false, `Prohibited pattern ${pat} found in ${path.basename(filePath)}`);
    }
    const foundEmails = content.match(emailRegex) || [];
    assert.deepEqual(foundEmails, [], `DDL file ${path.basename(filePath)} must contain zero emails`);
  }

  // Verify local synthetic seed contains zero destructive DDL and ONLY @example.test synthetic emails
  assert.ok(fs.existsSync(seedPath));
  const seedContent = fs.readFileSync(seedPath, 'utf8');
  assert.equal(scanSqlForDestructiveDdl(seedContent, 'seed_local_synthetic.sql'), true);
  const seedEmails = seedContent.match(emailRegex) || [];
  assert.ok(seedEmails.length > 0, 'Expected synthetic @example.test emails in local seed');
  for (const email of seedEmails) {
    assert.ok(
      email.toLowerCase().endsWith('@example.test'),
      `Non-synthetic email domain found in seed_local_synthetic.sql: ${email}`
    );
  }

  // Verify destructive DDL detector actually catches DROP TABLE
  assert.throws(
    () => scanSqlForDestructiveDdl('CREATE TABLE x(id INT); DROP TABLE users;', 'bad.sql'),
    /DESTRUCTIVE_DDL_BLOCKED/
  );

  // Verify schema.sql boots cleanly into all 28 tables with integrity_check = ok
  const freshDb = new DatabaseSync(':memory:');
  try {
    freshDb.exec(fs.readFileSync(path.join(REPO_ROOT, 'schema.sql'), 'utf8'));
    const tables = freshDb
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
      .all()
      .map((r) => r.name);
    for (const t of [...LEGACY_TABLES, ...V12_TABLES]) {
      assert.ok(tables.includes(t), `schema.sql missing table ${t}`);
    }
    const integrity = freshDb.prepare('PRAGMA integrity_check').get();
    assert.equal(integrity.integrity_check, 'ok');
    assert.deepEqual(freshDb.prepare('PRAGMA foreign_key_check').all(), []);
  } finally {
    freshDb.close();
  }

  // Verify seed_local_synthetic.sql applies idempotently on migrated DB
  const seededD1 = createMigratedD1({ seedSynthetic: true });
  try {
    seededD1.rawDb.exec(seedContent); // second execution must be idempotent
    const checkins = seededD1.rawDb.prepare('SELECT COUNT(*) AS cnt FROM daily_checkins').get();
    assert.equal(checkins.cnt, 0, 'Synthetic local seed must not fabricate daily_checkins');
    const dev = seededD1.rawDb.prepare("SELECT device_id, owner_approved FROM registered_devices WHERE device_id = 'dev_sim_001'").get();
    assert.equal(dev.owner_approved, 1);
  } finally {
    seededD1.close();
  }

  // Environment guard blocks remote/production flags & configured production D1 IDs
  assert.throws(() => assertSafeMigrationTarget({ argv: ['--remote'] }), /ENVIRONMENT_GUARD_BLOCKED/);
  assert.throws(() => assertSafeMigrationTarget({ argv: ['--production'] }), /ENVIRONMENT_GUARD_BLOCKED/);
  assert.throws(() => assertSafeMigrationTarget({ argv: ['--env', 'prod'] }), /ENVIRONMENT_GUARD_BLOCKED/);
  assert.throws(
    () =>
      assertSafeMigrationTarget({
        argv: ['--local-sqlite', '00000000-0000-0000-0000-000000000001'],
        env: { GOOTESTER_PROD_DB_ID: '00000000-0000-0000-0000-000000000001' },
      }),
    /ENVIRONMENT_GUARD_BLOCKED/
  );
  assert.throws(
    () => assertSafeMigrationTarget({ localSqlitePath: 'gootester-db' }),
    /ENVIRONMENT_GUARD_BLOCKED/
  );

  // Also verify dynamic wrangler.toml production DB ID guard blocks without hardcoding IDs in tests
  const wranglerPath = path.join(REPO_ROOT, 'wrangler.toml');
  if (fs.existsSync(wranglerPath)) {
    const match = fs.readFileSync(wranglerPath, 'utf8').match(/^database_id\s*=\s*"([^"]+)"/m);
    if (match && match[1] && !match[1].startsWith('REPLACE_')) {
      assert.throws(
        () => assertSafeMigrationTarget({ localSqlitePath: match[1] }),
        /ENVIRONMENT_GUARD_BLOCKED/
      );
    }
  }

  // CLI guard rejects --remote with non-zero exit code
  const cliPath = path.join(REPO_ROOT, 'scripts', 'migrate_reconcile.mjs');
  let cliRejected = false;
  try {
    execFileSync(process.execPath, [cliPath, '--remote'], { encoding: 'utf8', stdio: 'pipe' });
  } catch (err) {
    cliRejected = true;
    assert.equal(err.status, 2);
    assert.match(err.stderr, /ENVIRONMENT_GUARD_BLOCKED/);
  }
  assert.equal(cliRejected, true, 'CLI must refuse --remote');
});

test('D02 & D03: V11 baseline migration preserves counts/checksums/paid totals, tags legacy_unverified, revokes raw sessions & quarantines duplicates/orphans without deleting facts', () => {
  const db = new DatabaseSync(':memory:');
  try {
    buildSyntheticV11BaselineDb(db);
    const report = applyMigrationsAndBackfill(db);

    // Full reconciliation must succeed
    assert.equal(report.reconciliation_ok, true, JSON.stringify(report, null, 2));
    assert.deepEqual(report.foreign_key_violations, []);

    // All 13 legacy tables have zero row loss
    for (const tbl of LEGACY_TABLES) {
      assert.equal(report.count_reconciliation[tbl].preserved, true, `Row count changed for ${tbl}`);
      assert.equal(report.count_reconciliation[tbl].delta, 0, `Non-zero delta for ${tbl}`);
      assert.equal(report.checksum_reconciliation[tbl].matched, true, `Immutable checksum mismatch for ${tbl}`);
    }

    // Paid totals by currency reconciled identically (24 + 24 + 14 = 62 USD = 6200 cents paid; 111 USD total)
    assert.equal(report.currency_totals.matched, true);
    assert.equal(report.currency_totals.after.USD.paid_orders, 3);
    assert.equal(report.currency_totals.after.USD.paid_amount_usd, 62);
    assert.equal(report.currency_totals.after.USD.paid_amount_cents, 6200);
    assert.equal(report.currency_totals.after.USD.all_amount_cents, 11100);
    assert.equal(report.currency_totals.credit_ledger_after.net_delta, 2);

    // Legacy verified daily_checkins MUST become legacy_unverified while preserving original_status='verified'
    const checkin = db.prepare("SELECT status, original_status, provenance FROM daily_checkins WHERE campaign_id = 'camp_sim_01'").get();
    assert.equal(checkin.provenance, 'legacy_unverified');
    assert.equal(checkin.original_status, 'verified');
    assert.equal(checkin.status, 'legacy_unverified');

    const camp = db.prepare("SELECT provenance, original_status FROM campaigns WHERE id = 'camp_sim_01'").get();
    assert.equal(camp.provenance, 'legacy_unverified');
    assert.equal(camp.original_status, 'active');

    const node = db.prepare("SELECT provenance, original_status FROM tester_nodes WHERE campaign_id = 'camp_sim_01'").get();
    assert.equal(node.provenance, 'legacy_unverified');
    assert.equal(node.original_status, 'active');

    // Raw legacy sessions are revoked and scrubbed (no plaintext token retained!)
    const sessions = db.prepare('SELECT token, session_hash, revoked_at FROM sessions').all();
    assert.equal(sessions.length, 2);
    for (const s of sessions) {
      assert.ok(s.token.startsWith('legacy_revoked_'), 'Plaintext session token was not scrubbed');
      assert.equal(s.session_hash, null);
      assert.ok(s.revoked_at, 'Legacy raw session must have revoked_at');
    }

    // Zero raw session secrets or synthetic emails leaked into JSON reconciliation report
    const serializedReport = JSON.stringify(report);
    assert.equal(serializedReport.includes('raw_legacy_bearer_secret_001'), false);
    assert.equal(serializedReport.includes('raw_legacy_orphan_secret_002'), false);
    assert.equal(serializedReport.includes('dev1@example.test'), false);
    assert.equal(serializedReport.includes('slot1@example.test'), false);

    // Legacy API keys migrated to least privilege; orphan key revoked without deletion
    const key1 = db.prepare("SELECT scopes_json, expires_at, revoked_at FROM api_keys WHERE id = 'key_sim_01'").get();
    assert.equal(key1.scopes_json, '["ci:read"]');
    assert.ok(key1.expires_at);
    assert.equal(key1.revoked_at, null);
    const keyOrphan = db.prepare("SELECT revoked_at FROM api_keys WHERE id = 'key_sim_orphan'").get();
    assert.ok(keyOrphan.revoked_at, 'Orphan API key must be revoked');

    // Legacy OAuth user without immutable sub is NOT fabricated in user_identities, flagged in quarantine
    const oauthIdent = db.prepare("SELECT * FROM user_identities WHERE user_id = 'usr_sim_03'").all();
    assert.equal(oauthIdent.length, 0);
    const emailIdent = db.prepare("SELECT provider, provider_subject, email_verified FROM user_identities WHERE user_id = 'usr_sim_01'").get();
    assert.equal(emailIdent.provider, 'email');
    assert.equal(emailIdent.provider_subject, 'dev1@example.test');
    assert.equal(emailIdent.email_verified, 1);

    // D03: Duplicate dodo_payment_id orders preserved, second routed to review_required, both logged in quarantine
    const dup1 = db.prepare("SELECT dodo_payment_id, amount_cents, currency, lifecycle_state FROM payment_orders WHERE id = 'ord_sim_01'").get();
    const dup2 = db.prepare("SELECT dodo_payment_id, amount_cents, currency, lifecycle_state, review_reason FROM payment_orders WHERE id = 'ord_sim_02_dup'").get();
    assert.equal(dup1.dodo_payment_id, 'pay_sim_dup_001');
    assert.equal(dup1.amount_cents, 2400);
    assert.equal(dup1.currency, 'USD');
    assert.equal(dup1.lifecycle_state, 'paid');
    assert.equal(dup2.dodo_payment_id, 'pay_sim_dup_001');
    assert.equal(dup2.lifecycle_state, 'review_required');
    assert.equal(dup2.review_reason, 'LEGACY_DUPLICATE_DODO_PAYMENT_ID');

    // Verify quarantine anomaly codes cover duplicates, orphans, raw sessions, case collision & legacy oauth
    const byCode = report.quarantined_anomalies.by_code;
    assert.equal(byCode.DUPLICATE_DODO_PAYMENT_ID, 2);
    assert.ok(byCode.ORPHAN_USER_REF >= 5);
    assert.ok(byCode.ORPHAN_CAMPAIGN_REF >= 4);
    assert.equal(byCode.LEGACY_RAW_SESSION_REVOKED, 2);
    assert.equal(byCode.LEGACY_OAUTH_MISSING_SUBJECT, 1);
    assert.equal(byCode.DUPLICATE_CASE_INSENSITIVE_EMAIL, 1);

    // Post-quarantine partial unique index blocks inserting a NEW active order reusing pay_sim_dup_001
    assert.throws(
      () =>
        db
          .prepare(
            `INSERT INTO payment_orders (id, user_id, user_email, plan_tier, amount_usd, amount_cents, provider, environment, dodo_payment_id, status, lifecycle_state)
             VALUES ('ord_new_dup', 'usr_sim_01', 'dev1@example.test', 'standard', 24, 2400, 'dodopayments', 'live', 'pay_sim_dup_001', 'paid', 'paid')`
          )
          .run(),
      /UNIQUE constraint failed/
    );
  } finally {
    db.close();
  }
});

test('D04: Mid-migration DDL interruption, mid-backfill rollback recovery, full rerun idempotency & altered checksum rejection', () => {
  // Part A: Simulate crash midway through 0002 (after some tables & ALTER TABLE columns already ran)
  const db = new DatabaseSync(':memory:');
  try {
    buildSyntheticV11BaselineDb(db);

    assert.throws(
      () => applyMigrationsAndBackfill(db, { stopAfterMigration2Statement: 24 }),
      /SIMULATED_MIGRATION_INTERRUPTION/
    );

    // Retry must recover cleanly, skip already-added columns, and reconcile 100%
    const recoveryReport = applyMigrationsAndBackfill(db);
    assert.equal(recoveryReport.reconciliation_ok, true);
    const step2 = recoveryReport.migration_steps.find((s) => s.version === '0002_v12_security_evidence_expand');
    assert.equal(step2.status, 'applied');
    assert.ok(step2.skipped_existing_columns.length > 0, 'Expected retry to skip already-added columns cleanly');

    // Part B: Full rerun idempotency (2nd & 3rd run produce zero duplicate quarantine rows & zero mutations)
    const rerun1 = applyMigrationsAndBackfill(db);
    assert.equal(rerun1.reconciliation_ok, true);
    assert.equal(rerun1.migration_steps[0].status, 'already_applied');
    assert.equal(rerun1.migration_steps[1].status, 'already_applied');
    assert.equal(rerun1.backfill_stats.campaigns_tagged_legacy, 0);
    assert.equal(rerun1.backfill_stats.daily_checkins_tagged_legacy, 0);
    assert.equal(rerun1.backfill_stats.legacy_sessions_revoked, 0);
    assert.equal(rerun1.backfill_stats.duplicate_payment_orders_quarantined, 0);
    assert.equal(rerun1.backfill_stats.orphan_rows_quarantined, 0);
    assert.equal(rerun1.quarantined_anomalies.total, recoveryReport.quarantined_anomalies.total);

    // Part C: Altered migration SQL for an already-applied version MUST fail checksum check
    assert.throws(
      () => applyMigrationFile(db, '0002_v12_security_evidence_expand', '-- tampered migration\nSELECT 1;'),
      /MIGRATION_CHECKSUM_MISMATCH/
    );
  } finally {
    db.close();
  }

  // Part D: Mid-backfill failure triggers atomic ROLLBACK and subsequent retry succeeds cleanly
  const db2 = new DatabaseSync(':memory:');
  try {
    buildSyntheticV11BaselineDb(db2);
    assert.throws(
      () => applyMigrationsAndBackfill(db2, { failBackfillAt: 'after_duplicates' }),
      /SIMULATED_BACKFILL_INTERRUPTION/
    );
    // Backfill transaction rolled back: provenance should still be NULL and quarantine empty
    const qCnt = db2.prepare('SELECT COUNT(*) AS cnt FROM legacy_quarantine').get().cnt;
    assert.equal(qCnt, 0, 'Mid-backfill failure must roll back quarantine writes atomically');
    const cProv = db2.prepare("SELECT provenance FROM campaigns WHERE id = 'camp_sim_01'").get().provenance;
    assert.equal(cProv, null, 'Mid-backfill failure must roll back provenance updates atomically');

    // Retry succeeds cleanly
    const retryReport = applyMigrationsAndBackfill(db2);
    assert.equal(retryReport.reconciliation_ok, true);
    assert.ok(retryReport.quarantined_anomalies.total >= 10);
  } finally {
    db2.close();
  }

  // Part E: Pre-applied raw SQL 0001 + 0002 (as if executed by wrangler d1 migrations apply) followed by applyMigrationsAndBackfill
  const db3 = new DatabaseSync(':memory:');
  try {
    buildSyntheticV11BaselineDb(db3);
    db3.exec(fs.readFileSync(MIGRATION_FILES[0].filePath, 'utf8'));
    db3.exec(fs.readFileSync(MIGRATION_FILES[1].filePath, 'utf8'));
    const postWranglerReport = applyMigrationsAndBackfill(db3);
    assert.equal(postWranglerReport.reconciliation_ok, true);
    const step2 = postWranglerReport.migration_steps.find((s) => s.version === '0002_v12_security_evidence_expand');
    assert.ok(step2.skipped_existing_columns.length >= 20, 'Must tolerate all pre-existing V12 columns');
  } finally {
    db3.close();
  }
});

test('D05: Foreign keys, CHECK/UNIQUE constraints, nullable metrics, query plan indexes & LocalD1 transactional batch', async () => {
  const d1 = createMigratedD1();
  try {
    // Seed valid parent records via D1 API (testing boolean normalization too)
    await d1
      .prepare('INSERT INTO users (id, email, name, email_verified, role) VALUES (?, ?, ?, ?, ?)')
      .bind('u_1', 'dev1@example.test', 'Dev 1', true, 'customer')
      .run();
    const uRow = await d1.prepare('SELECT email_verified FROM users WHERE id = ?').bind('u_1').first();
    assert.equal(uRow.email_verified, 1);

    // D1 undefined parameter rejection
    assert.throws(
      () => d1.prepare('SELECT * FROM users WHERE id = ?').bind(undefined),
      /D1_TYPE_ERROR/
    );

    await d1
      .prepare('INSERT INTO campaigns (id, user_id, app_package, app_name, provenance) VALUES (?, ?, ?, ?, ?)')
      .bind('c_1', 'u_1', 'com.example.app1', 'App One', 'v12_observed')
      .run();

    await d1
      .prepare(
        `INSERT INTO payment_orders (id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, currency, environment, lifecycle_state)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind('o_1', 'u_1', 'dev1@example.test', 'c_1', 'standard', 24, 2400, 'USD', 'test', 'awaiting_payment')
      .run();

    await d1
      .prepare(
        `INSERT INTO registered_devices (device_id, label, secret_hash, status, owner_approved)
         VALUES (?, ?, ?, ?, ?)`
      )
      .bind('dev_sim_001', 'Sim Device 1', sha256Hex('sim-secret-1'), 'active', 1)
      .run();

    await d1
      .prepare(
        `INSERT INTO app_releases (id, campaign_id, app_package, version_name, version_code, idempotency_key)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind('rel_1', 'c_1', 'com.example.app1', '1.0.0', 1, 'idem_rel_1')
      .run();

    await d1
      .prepare(
        `INSERT INTO qa_jobs (id, campaign_id, release_id, app_package, idempotency_key, status, assigned_device_id)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind('job_1', 'c_1', 'rel_1', 'com.example.app1', 'idem_job_1', 'queued', 'dev_sim_001')
      .run();

    // 1. Foreign Key Enforcement
    await assert.rejects(
      d1
        .prepare("INSERT INTO user_identities (id, user_id, provider, provider_subject) VALUES ('ui_bad', 'no_such_user', 'email', 'x@example.test')")
        .run(),
      /FOREIGN KEY constraint failed/
    );
    await assert.rejects(
      d1
        .prepare("INSERT INTO auth_tokens (id, user_id, purpose, token_hash, expires_at) VALUES ('at_bad', 'no_such_user', 'verify_email', 'h1', '2027-01-01')")
        .run(),
      /FOREIGN KEY constraint failed/
    );
    await assert.rejects(
      d1
        .prepare("INSERT INTO payment_fulfillments (id, order_id, environment, dodo_payment_id, campaign_id, user_id, plan_tier, amount_cents) VALUES ('f_bad', 'no_order', 'test', 'p1', 'c_1', 'u_1', 'standard', 2400)")
        .run(),
      /FOREIGN KEY constraint failed/
    );
    await assert.rejects(
      d1
        .prepare("INSERT INTO qa_runs (id, job_id, attempt_no, campaign_id, device_id, outcome) VALUES ('r_bad', 'no_job', 1, 'c_1', 'dev_sim_001', 'passed')")
        .run(),
      /FOREIGN KEY constraint failed/
    );
    await assert.rejects(
      d1
        .prepare("INSERT INTO qa_artifacts (id, run_id, kind, storage_ref, sha256, byte_size) VALUES ('a_bad', 'no_run', 'log', 'ref', 'h', 10)")
        .run(),
      /FOREIGN KEY constraint failed/
    );

    // 2. CHECK Constraints Enforcement
    await assert.rejects(
      d1
        .prepare("INSERT INTO user_identities (id, user_id, provider, provider_subject) VALUES ('ui_chk', 'u_1', 'facebook', 'fb1')")
        .run(),
      /CHECK constraint failed/
    );
    await assert.rejects(
      d1
        .prepare("INSERT INTO auth_tokens (id, user_id, purpose, token_hash, expires_at) VALUES ('at_chk', 'u_1', 'sudo_bypass', 'h2', '2027-01-01')")
        .run(),
      /CHECK constraint failed/
    );
    await assert.rejects(
      d1
        .prepare("INSERT INTO payment_events (id, environment, event_id, event_type, payload_sha256) VALUES ('pe_chk', 'invalid_env', 'e1', 'payment.succeeded', 'h')")
        .run(),
      /CHECK constraint failed/
    );
    await assert.rejects(
      d1
        .prepare("INSERT INTO payment_fulfillments (id, order_id, environment, dodo_payment_id, campaign_id, user_id, plan_tier, amount_cents) VALUES ('f_chk', 'o_1', 'test', 'p_zero', 'c_1', 'u_1', 'standard', 0)")
        .run(),
      /CHECK constraint failed/
    );
    await assert.rejects(
      d1
        .prepare("INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, plan_tier) VALUES ('e_chk', 'c_1', 'u_1', 'free_bypass', 'standard')")
        .run(),
      /CHECK constraint failed/
    );
    await assert.rejects(
      d1
        .prepare("INSERT INTO registered_devices (device_id, secret_hash, status) VALUES ('dev_bad', 'h', 'rogue')")
        .run(),
      /CHECK constraint failed/
    );
    await assert.rejects(
      d1
        .prepare("INSERT INTO app_releases (id, campaign_id, app_package, version_name, version_code) VALUES ('rel_bad', 'c_1', 'com.example.app1', '0.0.0', 0)")
        .run(),
      /CHECK constraint failed/
    );
    await assert.rejects(
      d1
        .prepare("INSERT INTO qa_jobs (id, campaign_id, app_package, status) VALUES ('j_bad', 'c_1', 'com.example.app1', 'auto_verified')")
        .run(),
      /CHECK constraint failed/
    );
    await assert.rejects(
      d1
        .prepare("INSERT INTO qa_runs (id, job_id, attempt_no, campaign_id, device_id, outcome, evidence_status) VALUES ('r_chk', 'job_1', 1, 'c_1', 'dev_sim_001', 'passed', 'fake_verified')")
        .run(),
      /CHECK constraint failed/
    );
    await assert.rejects(
      d1
        .prepare("INSERT INTO human_tester_enrollments (id, campaign_id, participant_ref, provenance) VALUES ('h_chk', 'c_1', 'p1', 'bot_script')")
        .run(),
      /CHECK constraint failed/
    );

    // 3. Nullable metrics invariant on qa_runs (defaults must be NULL + 'not_measured', NEVER 0)
    await d1
      .prepare(
        `INSERT INTO qa_runs (id, job_id, attempt_no, campaign_id, release_id, device_id, outcome)
         VALUES ('run_1', 'job_1', 1, 'c_1', 'rel_1', 'dev_sim_001', 'inconclusive')`
      )
      .run();
    const runRow = await d1.prepare('SELECT * FROM qa_runs WHERE id = ?').bind('run_1').first();
    assert.equal(runRow.ram_pss_mb, null);
    assert.equal(runRow.ram_status, 'not_measured');
    assert.equal(runRow.jank_pct, null);
    assert.equal(runRow.jank_status, 'not_measured');
    assert.equal(runRow.crash_count, null);
    assert.equal(runRow.crash_status, 'not_measured');
    assert.equal(runRow.anr_count, null);
    assert.equal(runRow.anr_status, 'not_measured');

    // 4. UNIQUE constraints enforcement
    await d1
      .prepare(
        `INSERT INTO payment_fulfillments (id, order_id, environment, dodo_payment_id, campaign_id, user_id, plan_tier, amount_cents)
         VALUES ('ful_1', 'o_1', 'test', 'pay_unique_1', 'c_1', 'u_1', 'standard', 2400)`
      )
      .run();
    await assert.rejects(
      d1
        .prepare(
          `INSERT INTO payment_fulfillments (id, order_id, environment, dodo_payment_id, campaign_id, user_id, plan_tier, amount_cents)
           VALUES ('ful_2', 'o_1', 'test', 'pay_unique_2', 'c_1', 'u_1', 'standard', 2400)`
        )
        .run(),
      /UNIQUE constraint failed/
    );
    await d1
      .prepare("INSERT INTO worker_nonces (device_id, nonce, expires_at) VALUES ('dev_sim_001', 'nonce_1', '2027-01-01')")
      .run();
    await assert.rejects(
      d1
        .prepare("INSERT INTO worker_nonces (device_id, nonce, expires_at) VALUES ('dev_sim_001', 'nonce_1', '2027-01-01')")
        .run(),
      /UNIQUE constraint failed|PRIMARY KEY constraint failed/
    );

    // 5. Transactional D1 .batch() atomicity: failure in stmt 2 rolls back stmt 1 completely!
    await assert.rejects(
      d1.batch([
        d1
          .prepare("INSERT INTO qa_artifacts (id, run_id, kind, storage_ref, sha256, byte_size) VALUES ('art_tx_1', 'run_1', 'log', 'r2://art1', 'abc', 42)"),
        d1
          .prepare("INSERT INTO qa_artifacts (id, run_id, kind, storage_ref, sha256, byte_size) VALUES ('art_tx_bad', 'run_1', 'log', 'r2://art2', 'def', -1)"),
      ]),
      /CHECK constraint failed/
    );
    const rolledBackArt = await d1.prepare("SELECT * FROM qa_artifacts WHERE id = 'art_tx_1'").first();
    assert.equal(rolledBackArt, null, 'Transactional batch must roll back earlier statements on failure');

    // 6. Query plan verification (indexes actually used for key operational queries)
    const plans = [
      {
        label: 'tenant_campaigns',
        sql: "EXPLAIN QUERY PLAN SELECT * FROM campaigns WHERE user_id = 'u_1' AND status = 'active'",
        expectedIndex: 'idx_campaigns_user',
      },
      {
        label: 'queue_status_lease',
        sql: "EXPLAIN QUERY PLAN SELECT * FROM qa_jobs WHERE status = 'queued' AND leased_until < '2026-01-01'",
        expectedIndex: 'idx_qa_jobs_status_lease',
      },
      {
        label: 'payment_event_provider',
        sql: "EXPLAIN QUERY PLAN SELECT * FROM payment_events WHERE provider = 'dodopayments' AND environment = 'test' AND dodo_payment_id = 'p1'",
        expectedIndex: 'idx_payment_events_payment',
      },
      {
        label: 'qa_runs_release_date',
        sql: "EXPLAIN QUERY PLAN SELECT * FROM qa_runs WHERE campaign_id = 'c_1' AND release_id = 'rel_1' ORDER BY started_at DESC",
        expectedIndex: 'idx_qa_runs_campaign_release_date',
      },
      {
        label: 'session_hash_lookup',
        sql: "EXPLAIN QUERY PLAN SELECT * FROM sessions WHERE session_hash = 'abc'",
        expectedIndex: 'idx_sessions_hash',
      },
    ];
    for (const p of plans) {
      const { results } = await d1.prepare(p.sql).all();
      const details = results.map((r) => r.detail).join(' | ');
      assert.ok(
        details.includes('USING INDEX') || details.includes('USING COVERING INDEX'),
        `Query plan for ${p.label} failed to use an index: ${details}`
      );
      assert.ok(
        details.includes(p.expectedIndex),
        `Query plan for ${p.label} expected ${p.expectedIndex}, got: ${details}`
      );
    }

    // 7. LocalD1 ON CONFLICT DO NOTHING meta.changes === 0 & concurrent Promise.all atomic lease claim
    const firstNonce = await d1
      .prepare("INSERT INTO worker_nonces (device_id, nonce, expires_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING")
      .bind('dev_sim_001', 'nonce_conflict_test', '2027-01-01')
      .run();
    const replayNonce = await d1
      .prepare("INSERT INTO worker_nonces (device_id, nonce, expires_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING")
      .bind('dev_sim_001', 'nonce_conflict_test', '2027-01-01')
      .run();
    assert.equal(firstNonce.meta.changes, 1);
    assert.equal(replayNonce.meta.changes, 0);

    const claimAttempts = await Promise.all(
      [1, 2, 3].map((i) =>
        d1
          .prepare(
            `UPDATE qa_jobs SET status = 'leased', attempt_no = attempt_no + 1, active_lease_hash = ?
             WHERE id = 'job_1' AND status = 'queued' AND attempt_no = 0`
          )
          .bind(`lease_hash_${i}`)
          .run()
      )
    );
    const winners = claimAttempts.filter((r) => r.meta.changes === 1);
    assert.equal(winners.length, 1, 'Exactly one concurrent lease claim must succeed');

    // 8. LocalD1 fault injection helper works for fail-closed tests (B02)
    d1.setFailureMode(true);
    await assert.rejects(d1.prepare('SELECT 1').first(), /Simulated database outage/);
    d1.setFailureMode(null);
    const okVal = await d1.prepare('SELECT 1 AS ok').first('ok');
    assert.equal(okVal, 1);
  } finally {
    d1.close();
  }
});

test('D06: Isolated backup, SHA-256 verification, tamper rejection, restore rehearsal & CLI workflow', () => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gootester-v12-wp1-'));
  try {
    const sourcePath = path.join(workDir, 'source_v11.sqlite');
    const db = new DatabaseSync(sourcePath);
    try {
      buildSyntheticV11BaselineDb(db);
    } finally {
      db.close();
    }

    // Run full CLI migration + backup/restore rehearsal on isolated local SQLite file
    const rehearsalDir = path.join(workDir, 'rehearsal_cli');
    const cliPath = path.join(REPO_ROOT, 'scripts', 'migrate_reconcile.mjs');
    const stdout = execFileSync(
      process.execPath,
      [cliPath, '--local-sqlite', sourcePath, '--rehearse-backup-dir', rehearsalDir],
      { encoding: 'utf8' }
    );
    const cliReport = JSON.parse(stdout);
    assert.equal(cliReport.reconciliation_ok, true);
    assert.equal(cliReport.backup_restore_rehearsal.rehearsal_ok, true);
    assert.equal(cliReport.backup_restore_rehearsal.integrity_ok, true);
    assert.equal(cliReport.backup_restore_rehearsal.counts_matched, true);
    assert.equal(cliReport.backup_restore_rehearsal.checksums_matched, true);
    assert.equal(cliReport.backup_restore_rehearsal.currency_matched, true);
    assert.match(cliReport.backup_restore_rehearsal.backup.backup_sha256, /^[0-9a-f]{64}$/);
    assert.notEqual(cliReport.backup_restore_rehearsal.restore_path, sourcePath);

    // Programmatic isolated rehearsal + tamper detection + conflict guards
    const progDir = path.join(workDir, 'rehearsal_prog');
    const rehearsal = rehearseBackupAndRestore(sourcePath, progDir);
    assert.equal(rehearsal.rehearsal_ok, true);

    // Tampering with backup file MUST be rejected by SHA-256 check
    const tamperedPath = path.join(workDir, 'tampered.sqlite');
    const buf = fs.readFileSync(rehearsal.backup.backup_path);
    buf[buf.length - 1] ^= 0xff;
    fs.writeFileSync(tamperedPath, buf);
    assert.throws(
      () =>
        restoreBackupToIsolatedFile(
          tamperedPath,
          path.join(workDir, 'tampered_restore.sqlite'),
          rehearsal.backup.backup_sha256
        ),
      /BACKUP_CHECKSUM_MISMATCH/
    );

    // Guard refuses overwriting source in-place
    assert.throws(() => backupDatabaseToFile(sourcePath, sourcePath), /BACKUP_TARGET_CONFLICT/);
    assert.throws(
      () => restoreBackupToIsolatedFile(rehearsal.backup.backup_path, rehearsal.backup.backup_path),
      /RESTORE_TARGET_CONFLICT/
    );

    // Restored isolated DB preserves legacy_unverified status (no unsafe rollback to fake verified)
    const restoredDb = new DatabaseSync(rehearsal.restore_path);
    try {
      const checkin = restoredDb
        .prepare("SELECT status, original_status, provenance FROM daily_checkins WHERE campaign_id = 'camp_sim_01'")
        .get();
      assert.equal(checkin.provenance, 'legacy_unverified');
      assert.equal(checkin.status, 'legacy_unverified');
      assert.equal(checkin.original_status, 'verified');
    } finally {
      restoredDb.close();
    }
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
});
