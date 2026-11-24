#!/usr/bin/env node
/**
 * GOOtester V12 — Deterministic, Idempotent Migration, Backfill & Reconciliation Engine
 *
 * Pure Node.js (`node:sqlite` + `node:crypto`), zero external dependencies.
 * Safe by default: refuses remote/production targets and rejects destructive DDL.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const REPO_ROOT = path.resolve(__dirname, '..');
export const MIGRATIONS_DIR = path.join(REPO_ROOT, 'migrations');
export const MIGRATION_FILES = [
  {
    version: '0001_v11_baseline_safe',
    filename: '0001_v11_baseline_safe.sql',
    filePath: path.join(MIGRATIONS_DIR, '0001_v11_baseline_safe.sql'),
  },
  {
    version: '0002_v12_security_evidence_expand',
    filename: '0002_v12_security_evidence_expand.sql',
    filePath: path.join(MIGRATIONS_DIR, '0002_v12_security_evidence_expand.sql'),
  },
  {
    version: '0004_v12b_ops_support_feedback',
    filename: '0004_v12b_ops_support_feedback.sql',
    filePath: path.join(MIGRATIONS_DIR, '0004_v12b_ops_support_feedback.sql'),
  },
];

export const LEGACY_TABLES = [
  'users',
  'sessions',
  'api_keys',
  'rate_limits',
  'payment_orders',
  'system_settings',
  'credit_ledger',
  'audit_logs',
  'campaigns',
  'daily_checkins',
  'tester_nodes',
  'job_queue',
  'device_heartbeats',
];

export const V12_TABLES = [
  'schema_migrations',
  'user_identities',
  'auth_tokens',
  'oauth_states',
  'payment_events',
  'payment_fulfillments',
  'campaign_entitlements',
  'registered_devices',
  'worker_nonces',
  'app_releases',
  'qa_jobs',
  'qa_runs',
  'qa_artifacts',
  'human_tester_enrollments',
  'legacy_quarantine',
];

function readWranglerProductionDbIds() {
  const ids = new Set();
  const wranglerPath = path.join(REPO_ROOT, 'wrangler.toml');
  if (!fs.existsSync(wranglerPath)) return ids;
  try {
    const text = fs.readFileSync(wranglerPath, 'utf8');
    // Extract database_id values declared outside [env.staging] or [env.local] blocks
    let inNonProdSection = false;
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (/^\[env\.(staging|local|dev|test)\b/i.test(line)) {
        inNonProdSection = true;
        continue;
      }
      if (/^\[(?!env\.)/i.test(line) || /^\[env\.(prod|production)\b/i.test(line)) {
        inNonProdSection = false;
      }
      if (!inNonProdSection) {
        const m = line.match(/^database_id\s*=\s*"([^"]+)"/);
        if (m && m[1] && !m[1].startsWith('REPLACE_')) {
          ids.add(m[1]);
        }
      }
    }
  } catch {
    // Ignore read errors; explicit env vars & flag checks still enforce guard
  }
  return ids;
}

const DESTRUCTIVE_DDL_PATTERNS = [
  /\bDROP\s+TABLE\b/i,
  /\bDROP\s+DATABASE\b/i,
  /\bTRUNCATE\s+TABLE\b/i,
];

export function sha256Hex(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function sha256File(filePath) {
  const data = fs.readFileSync(filePath);
  return sha256Hex(data);
}

/**
 * Environment guard: refuses remote, production, or live Cloudflare D1 flags/targets.
 */
export function assertSafeMigrationTarget({ argv = [], localSqlitePath = null, env = process.env } = {}) {
  const blockedFlags = [
    '--remote',
    '--prod',
    '--production',
    '--live',
    '--env=production',
    '--env=prod',
    '--env=live',
  ];

  const envProdId = env?.GOOTESTER_PROD_DB_ID;
  const blockedIds = readWranglerProductionDbIds();
  if (envProdId) blockedIds.add(envProdId);

  for (let i = 0; i < argv.length; i++) {
    const arg = String(argv[i] || '').trim();
    const lower = arg.toLowerCase();
    if (blockedFlags.includes(lower)) {
      throw new Error(`ENVIRONMENT_GUARD_BLOCKED: Refusing remote/production flag "${arg}". Local SQLite path required.`);
    }
    if ((lower === '--env' || lower === '-e') && argv[i + 1]) {
      const next = String(argv[i + 1]).toLowerCase();
      if (['prod', 'production', 'live', 'remote'].includes(next)) {
        throw new Error(`ENVIRONMENT_GUARD_BLOCKED: Refusing production/remote environment "${argv[i + 1]}".`);
      }
    }
    for (const prodId of blockedIds) {
      if (arg.includes(prodId)) {
        throw new Error('ENVIRONMENT_GUARD_BLOCKED: Refusing target referencing production D1 database ID.');
      }
    }
    if (/^(https?|d1|cloudflare):\/\//i.test(arg)) {
      throw new Error(`ENVIRONMENT_GUARD_BLOCKED: Remote URL target "${arg}" is prohibited.`);
    }
  }

  if (localSqlitePath !== null && localSqlitePath !== undefined) {
    const target = String(localSqlitePath).trim();
    if (!target) {
      throw new Error('ENVIRONMENT_GUARD_BLOCKED: Explicit --local-sqlite <path> or :memory: is required.');
    }
    for (const prodId of blockedIds) {
      if (target.includes(prodId)) {
        throw new Error('ENVIRONMENT_GUARD_BLOCKED: Target path contains production D1 database ID.');
      }
    }
    if (/^(https?|d1|cloudflare):\/\//i.test(target)) {
      throw new Error('ENVIRONMENT_GUARD_BLOCKED: Remote URL target is prohibited.');
    }
    if (target === 'gootester-db') {
      throw new Error('ENVIRONMENT_GUARD_BLOCKED: Bare D1 database name "gootester-db" is prohibited; pass an explicit local SQLite file path or :memory:.');
    }
  }
}

/**
 * Strips SQL comments while preserving string literals, then scans both raw and stripped
 * text for destructive DDL statements.
 */
export function scanSqlForDestructiveDdl(sql, label = 'sql') {
  const stripped = stripSqlComments(sql);
  for (const pattern of DESTRUCTIVE_DDL_PATTERNS) {
    if (pattern.test(stripped) || pattern.test(sql)) {
      throw new Error(`DESTRUCTIVE_DDL_BLOCKED: Prohibited statement matching ${pattern} detected in ${label}.`);
    }
  }
  return true;
}

function stripSqlComments(sql) {
  let out = '';
  let i = 0;
  let inSingle = false;
  let inDouble = false;
  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];
    if (inSingle) {
      out += ch;
      if (ch === "'" && next === "'") {
        out += next;
        i += 2;
        continue;
      }
      if (ch === "'") inSingle = false;
      i++;
      continue;
    }
    if (inDouble) {
      out += ch;
      if (ch === '"' && next === '"') {
        out += next;
        i += 2;
        continue;
      }
      if (ch === '"') inDouble = false;
      i++;
      continue;
    }
    if (ch === '-' && next === '-') {
      while (i < sql.length && sql[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < sql.length && !(sql[i] === '*' && sql[i + 1] === '/')) i++;
      i += 2;
      out += ' ';
      continue;
    }
    if (ch === "'") inSingle = true;
    else if (ch === '"') inDouble = true;
    out += ch;
    i++;
  }
  return out;
}

/**
 * Splits a SQL script into individual statements, respecting quoted strings and comments.
 */
export function splitSqlStatements(sql) {
  const statements = [];
  let current = '';
  let i = 0;
  let inSingle = false;
  let inDouble = false;

  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (inSingle) {
      current += ch;
      if (ch === "'" && next === "'") {
        current += next;
        i += 2;
        continue;
      }
      if (ch === "'") inSingle = false;
      i++;
      continue;
    }
    if (inDouble) {
      current += ch;
      if (ch === '"' && next === '"') {
        current += next;
        i += 2;
        continue;
      }
      if (ch === '"') inDouble = false;
      i++;
      continue;
    }
    if (ch === '-' && next === '-') {
      while (i < sql.length && sql[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < sql.length && !(sql[i] === '*' && sql[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      current += ch;
      i++;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      current += ch;
      i++;
      continue;
    }
    if (ch === ';') {
      const trimmed = current.trim();
      if (trimmed.length > 0) statements.push(trimmed);
      current = '';
      i++;
      continue;
    }
    current += ch;
    i++;
  }
  const tail = current.trim();
  if (tail.length > 0) statements.push(tail);
  return statements;
}

function unwrapDb(db) {
  if (!db) throw new Error('Database handle is required');
  return db.rawDb ?? db;
}

function getExistingTables(rawDb) {
  const rows = rawDb
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all();
  return new Set(rows.map((r) => String(r.name)));
}

function getTableColumns(rawDb, tableName) {
  const rows = rawDb.prepare(`PRAGMA table_info(${quoteIdent(tableName)})`).all();
  return new Set(rows.map((r) => String(r.name)));
}

function quoteIdent(ident) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(ident)) {
    throw new Error(`Invalid SQL identifier: ${ident}`);
  }
  return `"${ident}"`;
}

function canonicalSessionDigest(row) {
  if (row.session_hash) return String(row.session_hash);
  const tok = String(row.token ?? '');
  if (tok.startsWith('legacy_revoked_')) {
    return tok.slice('legacy_revoked_'.length);
  }
  return sha256Hex(tok);
}

/**
 * Computes a deterministic, PII-redacted snapshot of counts, canonical immutable checksums,
 * paid currency totals, duplicate/orphan anomalies, and provenance distribution.
 */
export function computeCanonicalSnapshot(db) {
  const rawDb = unwrapDb(db);
  const tables = getExistingTables(rawDb);

  const counts = {};
  for (const name of [...tables].sort()) {
    const row = rawDb.prepare(`SELECT COUNT(*) AS cnt FROM ${quoteIdent(name)}`).get();
    counts[name] = Number(row.cnt);
  }

  const checksums = {};

  if (tables.has('users')) {
    const rows = rawDb
      .prepare('SELECT id, email, name, auth_provider, email_verified, password_hash, password_salt, credits, role, created_at FROM users ORDER BY id ASC')
      .all()
      .map((r) => [
        r.id,
        sha256Hex(String(r.email ?? '').trim().toLowerCase()),
        r.name,
        r.auth_provider,
        r.email_verified,
        r.password_hash ? sha256Hex(String(r.password_hash)) : null,
        r.password_salt ? sha256Hex(String(r.password_salt)) : null,
        r.credits,
        r.role,
        r.created_at,
      ]);
    checksums.users = sha256Hex(JSON.stringify(rows));
  }

  if (tables.has('sessions')) {
    const cols = getTableColumns(rawDb, 'sessions');
    const hashSel = cols.has('session_hash') ? 'session_hash' : 'NULL AS session_hash';
    const rows = rawDb
      .prepare(`SELECT token, ${hashSel}, user_id, expires_at, created_at FROM sessions`)
      .all()
      .map((r) => [canonicalSessionDigest(r), r.user_id, r.expires_at, r.created_at])
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    checksums.sessions = sha256Hex(JSON.stringify(rows));
  }

  if (tables.has('api_keys')) {
    const rows = rawDb
      .prepare('SELECT id, user_id, key_prefix, key_hash, label, created_at FROM api_keys ORDER BY id ASC')
      .all()
      .map((r) => [r.id, r.user_id, r.key_prefix, r.key_hash, r.label, r.created_at]);
    checksums.api_keys = sha256Hex(JSON.stringify(rows));
  }

  if (tables.has('rate_limits')) {
    const rows = rawDb
      .prepare('SELECT bucket_key, hit_count, window_start FROM rate_limits ORDER BY bucket_key ASC')
      .all()
      .map((r) => [r.bucket_key, r.hit_count, r.window_start]);
    checksums.rate_limits = sha256Hex(JSON.stringify(rows));
  }

  if (tables.has('payment_orders')) {
    const rows = rawDb
      .prepare(
        'SELECT id, user_id, user_email, campaign_id, plan_tier, amount_usd, credits_granted, provider, dodo_session_id, dodo_payment_id, dodo_product_id, webhook_id, status, created_at, paid_at FROM payment_orders ORDER BY id ASC'
      )
      .all()
      .map((r) => [
        r.id,
        r.user_id,
        sha256Hex(String(r.user_email ?? '').trim().toLowerCase()),
        r.campaign_id,
        r.plan_tier,
        r.amount_usd,
        r.credits_granted,
        r.provider,
        r.dodo_session_id,
        r.dodo_payment_id,
        r.dodo_product_id,
        r.webhook_id,
        r.status,
        r.created_at,
        r.paid_at,
      ]);
    checksums.payment_orders = sha256Hex(JSON.stringify(rows));
  }

  if (tables.has('system_settings')) {
    const rows = rawDb
      .prepare('SELECT key, value FROM system_settings ORDER BY key ASC')
      .all()
      .map((r) => [r.key, r.value]);
    checksums.system_settings = sha256Hex(JSON.stringify(rows));
  }

  if (tables.has('credit_ledger')) {
    const rows = rawDb
      .prepare('SELECT id, user_id, campaign_id, order_id, plan_tier, delta, balance_after, reason, created_at FROM credit_ledger ORDER BY id ASC')
      .all()
      .map((r) => [r.id, r.user_id, r.campaign_id, r.order_id, r.plan_tier, r.delta, r.balance_after, r.reason, r.created_at]);
    checksums.credit_ledger = sha256Hex(JSON.stringify(rows));
  }

  if (tables.has('audit_logs')) {
    const rows = rawDb
      .prepare('SELECT id, user_id, actor_type, event_type, target_id, created_at FROM audit_logs ORDER BY id ASC')
      .all()
      .map((r) => [r.id, r.user_id, r.actor_type, r.event_type, r.target_id, r.created_at]);
    checksums.audit_logs = sha256Hex(JSON.stringify(rows));
  }

  if (tables.has('campaigns')) {
    const cols = getTableColumns(rawDb, 'campaigns');
    const origSel = cols.has('original_status') ? 'COALESCE(original_status, status)' : 'status';
    const rows = rawDb
      .prepare(
        `SELECT id, user_id, app_package, app_name, version_name, version_code, source_origin, plan_tier, price_usd, payment_status, paid_order_id, ${origSel} AS orig_status, created_at FROM campaigns ORDER BY id ASC`
      )
      .all()
      .map((r) => [
        r.id,
        r.user_id,
        r.app_package,
        r.app_name,
        r.version_name,
        r.version_code,
        r.source_origin,
        r.plan_tier,
        r.price_usd,
        r.payment_status,
        r.paid_order_id,
        r.orig_status,
        r.created_at,
      ]);
    checksums.campaigns = sha256Hex(JSON.stringify(rows));
  }

  if (tables.has('daily_checkins')) {
    const cols = getTableColumns(rawDb, 'daily_checkins');
    const origSel = cols.has('original_status') ? 'COALESCE(original_status, status)' : 'status';
    const rows = rawDb
      .prepare(
        `SELECT id, campaign_id, day_number, date_str, version_code, testers_active, avg_ram_mb, avg_jank_pct, crash_count, anr_count, proof_sha256, ${origSel} AS orig_status, created_at FROM daily_checkins ORDER BY id ASC`
      )
      .all()
      .map((r) => [
        r.id,
        r.campaign_id,
        r.day_number,
        r.date_str,
        r.version_code,
        r.testers_active,
        r.avg_ram_mb,
        r.avg_jank_pct,
        r.crash_count,
        r.anr_count,
        r.proof_sha256,
        r.orig_status,
        r.created_at,
      ]);
    checksums.daily_checkins = sha256Hex(JSON.stringify(rows));
  }

  if (tables.has('tester_nodes')) {
    const cols = getTableColumns(rawDb, 'tester_nodes');
    const origSel = cols.has('original_status') ? 'COALESCE(original_status, status)' : 'status';
    const rows = rawDb
      .prepare(
        `SELECT id, campaign_id, slot_index, public_alias, flagship_model, region, android_version, opted_in, last_run_day, ram_pss_mb, jank_pct, proof_sha256, ${origSel} AS orig_status FROM tester_nodes ORDER BY id ASC`
      )
      .all()
      .map((r) => [
        r.id,
        r.campaign_id,
        r.slot_index,
        r.public_alias,
        r.flagship_model,
        r.region,
        r.android_version,
        r.opted_in,
        r.last_run_day,
        r.ram_pss_mb,
        r.jank_pct,
        r.proof_sha256,
        r.orig_status,
      ]);
    checksums.tester_nodes = sha256Hex(JSON.stringify(rows));
  }

  if (tables.has('job_queue')) {
    const cols = getTableColumns(rawDb, 'job_queue');
    const origSel = cols.has('original_status') ? 'COALESCE(original_status, status)' : 'status';
    const rows = rawDb
      .prepare(
        `SELECT id, campaign_id, app_package, day_number, version_code, action_type, ${origSel} AS orig_status, attempts, max_attempts, proof_sha256, created_at, completed_at FROM job_queue ORDER BY id ASC`
      )
      .all()
      .map((r) => [
        r.id,
        r.campaign_id,
        r.app_package,
        r.day_number,
        r.version_code,
        r.action_type,
        r.orig_status,
        r.attempts,
        r.max_attempts,
        r.proof_sha256,
        r.created_at,
        r.completed_at,
      ]);
    checksums.job_queue = sha256Hex(JSON.stringify(rows));
  }

  if (tables.has('device_heartbeats')) {
    const rows = rawDb
      .prepare('SELECT serial, model, android_ver, total_runs, status, last_seen_at FROM device_heartbeats ORDER BY serial ASC')
      .all()
      .map((r) => [sha256Hex(String(r.serial ?? '')), r.model, r.android_ver, r.total_runs, r.status, r.last_seen_at]);
    checksums.device_heartbeats = sha256Hex(JSON.stringify(rows));
  }

  // Paid totals by currency
  const currencyTotals = {};
  if (tables.has('payment_orders')) {
    const cols = getTableColumns(rawDb, 'payment_orders');
    const currSel = cols.has('currency') ? "COALESCE(NULLIF(currency, ''), 'USD')" : "'USD'";
    const centsSel = cols.has('amount_cents') ? 'COALESCE(amount_cents, amount_usd * 100)' : 'amount_usd * 100';
    const grouped = rawDb
      .prepare(
        `SELECT ${currSel} AS currency,
                COUNT(*) AS total_orders,
                SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END) AS paid_orders,
                SUM(CASE WHEN status = 'paid' THEN amount_usd ELSE 0 END) AS paid_amount_usd,
                SUM(CASE WHEN status = 'paid' THEN ${centsSel} ELSE 0 END) AS paid_amount_cents,
                SUM(amount_usd) AS all_amount_usd,
                SUM(${centsSel}) AS all_amount_cents,
                SUM(CASE WHEN status = 'paid' THEN credits_granted ELSE 0 END) AS paid_credits_granted
         FROM payment_orders
         GROUP BY ${currSel}
         ORDER BY currency ASC`
      )
      .all();
    for (const g of grouped) {
      currencyTotals[g.currency] = {
        total_orders: Number(g.total_orders),
        paid_orders: Number(g.paid_orders),
        paid_amount_usd: Number(g.paid_amount_usd ?? 0),
        paid_amount_cents: Number(g.paid_amount_cents ?? 0),
        all_amount_usd: Number(g.all_amount_usd ?? 0),
        all_amount_cents: Number(g.all_amount_cents ?? 0),
        paid_credits_granted: Number(g.paid_credits_granted ?? 0),
      };
    }
  }

  let ledgerSummary = { row_count: 0, net_delta: 0 };
  if (tables.has('credit_ledger')) {
    const r = rawDb.prepare('SELECT COUNT(*) AS cnt, COALESCE(SUM(delta), 0) AS net_delta FROM credit_ledger').get();
    ledgerSummary = { row_count: Number(r.cnt), net_delta: Number(r.net_delta) };
  }

  // Provenance breakdown
  const provenanceSummary = {};
  for (const tbl of ['campaigns', 'daily_checkins', 'tester_nodes', 'job_queue']) {
    if (!tables.has(tbl)) continue;
    const cols = getTableColumns(rawDb, tbl);
    if (!cols.has('provenance')) continue;
    const rows = rawDb
      .prepare(`SELECT COALESCE(provenance, 'null') AS prov, COUNT(*) AS cnt FROM ${quoteIdent(tbl)} GROUP BY prov ORDER BY prov ASC`)
      .all();
    provenanceSummary[tbl] = Object.fromEntries(rows.map((r) => [r.prov, Number(r.cnt)]));
  }

  return {
    tables: [...tables].sort(),
    counts,
    checksums,
    currency_totals: currencyTotals,
    credit_ledger_summary: ledgerSummary,
    provenance_summary: provenanceSummary,
  };
}

/**
 * Applies a single SQL migration script statement-by-statement with destructive DDL checks
 * and idempotent ALTER TABLE ADD COLUMN recovery.
 */
export function applyMigrationFile(db, version, sqlText, options = {}) {
  const rawDb = unwrapDb(db);
  scanSqlForDestructiveDdl(sqlText, version);

  const checksum = sha256Hex(sqlText);
  const tables = getExistingTables(rawDb);
  if (tables.has('schema_migrations')) {
    const existing = rawDb
      .prepare('SELECT version, checksum_sha256, applied_at FROM schema_migrations WHERE version = ?')
      .get(version);
    if (existing) {
      if (existing.checksum_sha256 !== checksum) {
        throw new Error(
          `MIGRATION_CHECKSUM_MISMATCH: Version "${version}" was already applied with checksum ${existing.checksum_sha256}, refusing altered checksum ${checksum}.`
        );
      }
      return {
        version,
        checksum_sha256: checksum,
        status: 'already_applied',
        statements_executed: 0,
        skipped_existing_columns: [],
      };
    }
  }

  const statements = splitSqlStatements(sqlText);
  const skippedExistingColumns = [];
  let executed = 0;

  const stopAfter = Number.isInteger(options.stopAfterStatement) ? options.stopAfterStatement : null;

  for (let idx = 0; idx < statements.length; idx++) {
    if (stopAfter !== null && idx >= stopAfter) {
      throw new Error(`SIMULATED_MIGRATION_INTERRUPTION: Stopped ${version} before statement ${idx + 1}/${statements.length}.`);
    }
    const stmt = statements[idx];

    // Tolerate already-added columns on rerun or interruption recovery (D04)
    const alterMatch = stmt.match(/^ALTER\s+TABLE\s+["`]?([a-zA-Z_][a-zA-Z0-9_]*)["`]?\s+ADD\s+COLUMN\s+["`]?([a-zA-Z_][a-zA-Z0-9_]*)["`]?/i);
    if (alterMatch) {
      const tableName = alterMatch[1];
      const colName = alterMatch[2];
      const cols = getTableColumns(rawDb, tableName);
      if (cols.has(colName)) {
        skippedExistingColumns.push(`${tableName}.${colName}`);
        continue;
      }
    }

    rawDb.exec(stmt);
    executed++;
  }

  if (options.recordInLedger !== false && getExistingTables(rawDb).has('schema_migrations')) {
    rawDb
      .prepare('INSERT OR IGNORE INTO schema_migrations (version, checksum_sha256) VALUES (?, ?)')
      .run(version, checksum);
  }

  return {
    version,
    checksum_sha256: checksum,
    status: 'applied',
    statements_executed: executed,
    skipped_existing_columns: skippedExistingColumns,
  };
}

/**
 * Main idempotent V11 -> V12 migration, backfill, anomaly quarantine, and reconciliation engine.
 */
export function applyMigrationsAndBackfill(db, options = {}) {
  const rawDb = unwrapDb(db);
  const startedAt = new Date().toISOString();

  // Capture pre-migration canonical snapshot (works for both empty and V11 baseline DBs)
  const before = computeCanonicalSnapshot(rawDb);

  // Load and validate both migration scripts before mutating anything
  const m1Meta = MIGRATION_FILES[0];
  const m2Meta = MIGRATION_FILES[1];
  const m1Sql = fs.readFileSync(m1Meta.filePath, 'utf8');
  const m2Sql = fs.readFileSync(m2Meta.filePath, 'utf8');
  scanSqlForDestructiveDdl(m1Sql, m1Meta.filename);
  scanSqlForDestructiveDdl(m2Sql, m2Meta.filename);

  const migrationResults = [];

  // 1. Apply 0001 non-destructive V11 baseline (CREATE TABLE IF NOT EXISTS)
  const r1 = applyMigrationFile(rawDb, m1Meta.version, m1Sql, { recordInLedger: false });
  migrationResults.push(r1);

  // 2. Apply 0002 additive V12 expand migration (supports simulated interruption for D04 tests)
  const r2 = applyMigrationFile(rawDb, m2Meta.version, m2Sql, {
    recordInLedger: true,
    stopAfterStatement: options.stopAfterMigration2Statement ?? null,
  });
  migrationResults.push(r2);

  // Ensure 0001 is recorded in schema_migrations now that schema_migrations exists
  rawDb
    .prepare('INSERT OR IGNORE INTO schema_migrations (version, checksum_sha256) VALUES (?, ?)')
    .run(m1Meta.version, r1.checksum_sha256);

  // 2b. Apply any subsequent additive migrations (0003+, e.g. V12-A Rev 2 & V12-B ops tables)
  for (const extraMeta of MIGRATION_FILES.slice(2)) {
    const extraSql = fs.readFileSync(extraMeta.filePath, 'utf8');
    scanSqlForDestructiveDdl(extraSql, extraMeta.filename);
    const rExtra = applyMigrationFile(rawDb, extraMeta.version, extraSql, { recordInLedger: true });
    migrationResults.push(rExtra);
  }

  // 3. Deterministic, idempotent backfill & anomaly quarantine inside atomic transaction
  const backfillStats = {
    campaigns_tagged_legacy: 0,
    daily_checkins_tagged_legacy: 0,
    tester_nodes_tagged_legacy: 0,
    job_queue_tagged_legacy: 0,
    payment_orders_backfilled: 0,
    duplicate_payment_orders_quarantined: 0,
    orphan_rows_quarantined: 0,
    legacy_sessions_revoked: 0,
    legacy_api_keys_backfilled: 0,
    email_identities_backfilled: 0,
    legacy_oauth_users_flagged: 0,
  };

  const failAt = options.failBackfillAt ?? null;
  const insertQuarantine = rawDb.prepare(
    `INSERT OR IGNORE INTO legacy_quarantine (source_table, source_pk, anomaly_code, snapshot_redacted_json)
     VALUES (?, ?, ?, ?)`
  );

  rawDb.exec('BEGIN IMMEDIATE;');
  try {
    // 3a. Preserve original status & mark existing pre-V12 rows as legacy_unverified
    backfillStats.campaigns_tagged_legacy = Number(
      rawDb
        .prepare(
          `UPDATE campaigns
           SET original_status = COALESCE(original_status, status),
               provenance = 'legacy_unverified'
           WHERE provenance IS NULL`
        )
        .run().changes
    );

    backfillStats.daily_checkins_tagged_legacy = Number(
      rawDb
        .prepare(
          `UPDATE daily_checkins
           SET original_status = COALESCE(original_status, status),
               provenance = 'legacy_unverified',
               status = CASE WHEN status = 'verified' THEN 'legacy_unverified' ELSE status END
           WHERE provenance IS NULL`
        )
        .run().changes
    );

    backfillStats.tester_nodes_tagged_legacy = Number(
      rawDb
        .prepare(
          `UPDATE tester_nodes
           SET original_status = COALESCE(original_status, status),
               provenance = 'legacy_unverified'
           WHERE provenance IS NULL`
        )
        .run().changes
    );

    backfillStats.job_queue_tagged_legacy = Number(
      rawDb
        .prepare(
          `UPDATE job_queue
           SET original_status = COALESCE(original_status, status),
               provenance = 'legacy_unverified'
           WHERE provenance IS NULL`
        )
        .run().changes
    );

    if (failAt === 'after_provenance') {
      throw new Error('SIMULATED_BACKFILL_INTERRUPTION: Failed after provenance tagging.');
    }

    // 3b. Backfill payment_orders minor units (amount_cents = amount_usd * 100), currency='USD', lifecycle_state
    backfillStats.payment_orders_backfilled = Number(
      rawDb
        .prepare(
          `UPDATE payment_orders
           SET amount_cents = COALESCE(amount_cents, amount_usd * 100),
               currency = COALESCE(NULLIF(currency, ''), 'USD'),
               quantity = COALESCE(quantity, 1),
               environment = COALESCE(NULLIF(environment, ''), 'live'),
               lifecycle_state = CASE
                 WHEN lifecycle_state IS NOT NULL AND lifecycle_state != 'created' THEN lifecycle_state
                 WHEN status = 'paid' THEN 'paid'
                 WHEN status = 'failed' THEN 'failed'
                 WHEN status = 'refunded' THEN 'refunded'
                 WHEN status = 'partially_refunded' THEN 'partially_refunded'
                 WHEN status = 'disputed' THEN 'disputed'
                 WHEN status = 'canceled' THEN 'canceled'
                 WHEN status = 'expired' THEN 'expired'
                 WHEN status = 'review_required' THEN 'review_required'
                 WHEN status = 'pending' THEN 'awaiting_payment'
                 ELSE 'created'
               END
           WHERE amount_cents IS NULL
              OR currency IS NULL OR currency = ''
              OR quantity IS NULL
              OR environment IS NULL OR environment = ''
              OR lifecycle_state IS NULL
              OR (lifecycle_state = 'created' AND status != 'created')`
        )
        .run().changes
    );

    // 3c. Quarantine duplicate dodo_payment_id orders (preserve historical facts, ZERO silent deletion)
    const dupGroups = rawDb
      .prepare(
        `SELECT provider, COALESCE(environment, 'live') AS env, dodo_payment_id, COUNT(*) AS cnt
         FROM payment_orders
         WHERE dodo_payment_id IS NOT NULL AND dodo_payment_id != ''
         GROUP BY provider, COALESCE(environment, 'live'), dodo_payment_id
         HAVING COUNT(*) > 1`
      )
      .all();

    const markOrderReview = rawDb.prepare(
      `UPDATE payment_orders
       SET lifecycle_state = 'review_required',
           review_reason = COALESCE(review_reason, ?)
       WHERE id = ?`
    );

    for (const grp of dupGroups) {
      const orders = rawDb
        .prepare(
          `SELECT id, user_id, campaign_id, plan_tier, amount_usd, amount_cents, currency, status, lifecycle_state, created_at, paid_at
           FROM payment_orders
           WHERE provider = ? AND COALESCE(environment, 'live') = ? AND dodo_payment_id = ?
           ORDER BY created_at ASC, id ASC`
        )
        .all(grp.provider, grp.env, grp.dodo_payment_id);

      orders.forEach((ord, idx) => {
        const roleInConflict = idx === 0 ? 'earliest_retained' : 'duplicate_quarantined';
        if (idx > 0) {
          markOrderReview.run('LEGACY_DUPLICATE_DODO_PAYMENT_ID', ord.id);
        }
        const info = insertQuarantine.run(
          'payment_orders',
          String(ord.id),
          'DUPLICATE_DODO_PAYMENT_ID',
          JSON.stringify({
            order_id: ord.id,
            user_id: ord.user_id,
            campaign_id: ord.campaign_id,
            provider: grp.provider,
            environment: grp.env,
            dodo_payment_id: grp.dodo_payment_id,
            amount_cents: ord.amount_cents,
            currency: ord.currency,
            status: ord.status,
            role_in_conflict: roleInConflict,
            created_at: ord.created_at,
          })
        );
        backfillStats.duplicate_payment_orders_quarantined += Number(info.changes);
      });
    }

    if (failAt === 'after_duplicates') {
      throw new Error('SIMULATED_BACKFILL_INTERRUPTION: Failed after duplicate payment quarantine.');
    }

    // 3d. Quarantine orphan references across legacy tables (ZERO silent deletion)
    const orphanChecks = [
      {
        table: 'payment_orders',
        code: 'ORPHAN_USER_REF',
        sql: `SELECT id AS pk, user_id, campaign_id, status, amount_cents, currency, created_at
              FROM payment_orders
              WHERE user_id NOT IN (SELECT id FROM users)`,
        onRow: (row) => markOrderReview.run('ORPHAN_USER_REF', row.pk),
      },
      {
        table: 'payment_orders',
        code: 'ORPHAN_CAMPAIGN_REF',
        sql: `SELECT id AS pk, user_id, campaign_id, status, amount_cents, currency, created_at
              FROM payment_orders
              WHERE campaign_id IS NOT NULL AND campaign_id != '' AND campaign_id NOT IN (SELECT id FROM campaigns)`,
      },
      {
        table: 'campaigns',
        code: 'ORPHAN_USER_REF',
        sql: `SELECT id AS pk, user_id, app_package, status, payment_status, created_at
              FROM campaigns
              WHERE user_id NOT IN (SELECT id FROM users)`,
      },
      {
        table: 'daily_checkins',
        code: 'ORPHAN_CAMPAIGN_REF',
        sql: `SELECT id AS pk, campaign_id, day_number, date_str, original_status, created_at
              FROM daily_checkins
              WHERE campaign_id NOT IN (SELECT id FROM campaigns)`,
      },
      {
        table: 'tester_nodes',
        code: 'ORPHAN_CAMPAIGN_REF',
        sql: `SELECT id AS pk, campaign_id, slot_index, public_alias, original_status
              FROM tester_nodes
              WHERE campaign_id NOT IN (SELECT id FROM campaigns)`,
      },
      {
        table: 'job_queue',
        code: 'ORPHAN_CAMPAIGN_REF',
        sql: `SELECT id AS pk, campaign_id, app_package, day_number, original_status, created_at
              FROM job_queue
              WHERE campaign_id NOT IN (SELECT id FROM campaigns)`,
      },
      {
        table: 'api_keys',
        code: 'ORPHAN_USER_REF',
        sql: `SELECT id AS pk, user_id, key_prefix, created_at
              FROM api_keys
              WHERE user_id NOT IN (SELECT id FROM users)`,
        onRow: (row) =>
          rawDb
            .prepare("UPDATE api_keys SET revoked_at = COALESCE(revoked_at, datetime('now')) WHERE id = ?")
            .run(row.pk),
      },
      {
        table: 'sessions',
        code: 'ORPHAN_USER_REF',
        sql: `SELECT token AS raw_pk, user_id, expires_at, created_at
              FROM sessions
              WHERE user_id NOT IN (SELECT id FROM users)`,
        redactPk: (row) => `sess_sha256_${canonicalSessionDigest({ token: row.raw_pk }).slice(0, 16)}`,
      },
      {
        table: 'credit_ledger',
        code: 'ORPHAN_USER_REF',
        sql: `SELECT id AS pk, user_id, campaign_id, order_id, delta, balance_after, created_at
              FROM credit_ledger
              WHERE user_id NOT IN (SELECT id FROM users)`,
      },
    ];

    for (const check of orphanChecks) {
      const rows = rawDb.prepare(check.sql).all();
      for (const row of rows) {
        const pk = check.redactPk ? check.redactPk(row) : String(row.pk);
        const snapshot = { ...row };
        delete snapshot.raw_pk;
        const info = insertQuarantine.run(check.table, pk, check.code, JSON.stringify(snapshot));
        backfillStats.orphan_rows_quarantined += Number(info.changes);
        if (check.onRow) check.onRow(row);
      }
    }

    // 3e. Safely revoke & scrub plaintext legacy sessions (NEVER retain raw token, NEVER delete row)
    const rawSessions = rawDb
      .prepare(
        `SELECT token, user_id, expires_at, created_at
         FROM sessions
         WHERE session_hash IS NULL AND token NOT LIKE 'legacy_revoked_%'`
      )
      .all();

    const revokeSessionStmt = rawDb.prepare(
      `UPDATE sessions
       SET token = ?, revoked_at = COALESCE(revoked_at, datetime('now'))
       WHERE token = ?`
    );

    for (const sess of rawSessions) {
      const digest = sha256Hex(String(sess.token));
      insertQuarantine.run(
        'sessions',
        `sess_sha256_${digest.slice(0, 16)}`,
        'LEGACY_RAW_SESSION_REVOKED',
        JSON.stringify({
          user_id: sess.user_id,
          token_sha256_prefix: digest.slice(0, 12),
          expires_at: sess.expires_at,
          created_at: sess.created_at,
        })
      );
      revokeSessionStmt.run(`legacy_revoked_${digest}`, sess.token);
      backfillStats.legacy_sessions_revoked++;
    }

    // 3f. Backfill legacy api_keys with least-privilege scope & bounded expiry
    backfillStats.legacy_api_keys_backfilled = Number(
      rawDb
        .prepare(
          `UPDATE api_keys
           SET scopes_json = '["ci:read"]',
               expires_at = COALESCE(expires_at, datetime(COALESCE(created_at, datetime('now')), '+90 days'))
           WHERE scopes_json IS NULL`
        )
        .run().changes
    );

    // 3g. Backfill user_identities for email accounts; quarantine case-collisions; flag legacy OAuth users lacking immutable subject
    const emailUsers = rawDb
      .prepare(`SELECT id, email, email_verified, created_at FROM users WHERE auth_provider = 'email' ORDER BY created_at ASC, id ASC`)
      .all();
    const insertEmailIdentity = rawDb.prepare(
      `INSERT OR IGNORE INTO user_identities (id, user_id, provider, provider_subject, provider_email, email_verified, created_at)
       VALUES (?, ?, 'email', ?, ?, ?, ?)`
    );
    const seenNormEmails = new Map();
    for (const u of emailUsers) {
      const normEmail = String(u.email).trim().toLowerCase();
      if (seenNormEmails.has(normEmail)) {
        insertQuarantine.run(
          'users',
          String(u.id),
          'DUPLICATE_CASE_INSENSITIVE_EMAIL',
          JSON.stringify({
            user_id: u.id,
            email_sha256: sha256Hex(normEmail),
            conflicting_user_id: seenNormEmails.get(normEmail),
            email_verified: u.email_verified,
            created_at: u.created_at,
          })
        );
        continue;
      }
      seenNormEmails.set(normEmail, u.id);
      const id = `uid_legacy_${sha256Hex(`${u.id}:email`).slice(0, 20)}`;
      const info = insertEmailIdentity.run(
        id,
        u.id,
        normEmail,
        normEmail,
        u.email_verified ? 1 : 0,
        u.created_at
      );
      backfillStats.email_identities_backfilled += Number(info.changes);
    }

    const legacyOAuthUsers = rawDb
      .prepare(
        `SELECT u.id, u.auth_provider, u.email_verified, u.role, u.created_at
         FROM users u
         WHERE u.auth_provider IN ('google', 'github')
           AND NOT EXISTS (
             SELECT 1 FROM user_identities ui
             WHERE ui.user_id = u.id AND ui.provider = u.auth_provider AND ui.revoked_at IS NULL
           )`
      )
      .all();
    for (const u of legacyOAuthUsers) {
      const info = insertQuarantine.run(
        'users',
        String(u.id),
        'LEGACY_OAUTH_MISSING_SUBJECT',
        JSON.stringify({
          user_id: u.id,
          auth_provider: u.auth_provider,
          email_verified: u.email_verified,
          role: u.role,
          created_at: u.created_at,
          action_required: 'Re-authenticate via OAuth to bind immutable provider_subject',
        })
      );
      backfillStats.legacy_oauth_users_flagged += Number(info.changes);
    }

    // 3h. Enforce partial unique index on non-quarantined payment_orders after duplicate quarantine
    rawDb.exec(
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_unique_active_payment
       ON payment_orders(provider, environment, dodo_payment_id)
       WHERE dodo_payment_id IS NOT NULL AND lifecycle_state NOT IN ('review_required');`
    );

    rawDb.exec('COMMIT;');
  } catch (err) {
    try {
      rawDb.exec('ROLLBACK;');
    } catch {
      // ignore rollback error if transaction already aborted
    }
    throw err;
  }

  // Enforce FK checks and verify V12 referential integrity
  rawDb.exec('PRAGMA foreign_keys = ON;');
  const fkViolations = rawDb.prepare('PRAGMA foreign_key_check').all().map((r) => ({ ...r }));

  // Capture post-migration canonical snapshot
  const after = computeCanonicalSnapshot(rawDb);

  // Reconcile before vs after counts, checksums, and currency totals
  const countReconciliation = {};
  let allCountsPreserved = true;
  for (const tbl of LEGACY_TABLES) {
    const beforeCnt = before.counts[tbl] ?? 0;
    const afterCnt = after.counts[tbl] ?? 0;
    const preserved = beforeCnt === afterCnt;
    if (!preserved) allCountsPreserved = false;
    countReconciliation[tbl] = {
      before: beforeCnt,
      after: afterCnt,
      delta: afterCnt - beforeCnt,
      preserved,
    };
  }

  const checksumReconciliation = {};
  let allChecksumsMatched = true;
  for (const tbl of LEGACY_TABLES) {
    if (before.checksums[tbl] === undefined) {
      checksumReconciliation[tbl] = {
        before: null,
        after: after.checksums[tbl] ?? null,
        matched: true,
        note: 'table_created_by_baseline',
      };
      continue;
    }
    const matched = before.checksums[tbl] === after.checksums[tbl];
    if (!matched) allChecksumsMatched = false;
    checksumReconciliation[tbl] = {
      before: before.checksums[tbl],
      after: after.checksums[tbl],
      matched,
    };
  }

  const currencyMatched =
    JSON.stringify(before.currency_totals) === JSON.stringify(after.currency_totals) &&
    JSON.stringify(before.credit_ledger_summary) === JSON.stringify(after.credit_ledger_summary);

  const quarantineRows = rawDb
    .prepare(
      'SELECT id, source_table, source_pk, anomaly_code, snapshot_redacted_json, quarantined_at FROM legacy_quarantine ORDER BY id ASC'
    )
    .all()
    .map((r) => ({
      id: r.id,
      source_table: r.source_table,
      source_pk: r.source_pk,
      anomaly_code: r.anomaly_code,
      snapshot_redacted: JSON.parse(r.snapshot_redacted_json),
      quarantined_at: r.quarantined_at,
    }));

  const quarantineByCode = {};
  for (const q of quarantineRows) {
    quarantineByCode[q.anomaly_code] = (quarantineByCode[q.anomaly_code] || 0) + 1;
  }

  const appliedMigrations = rawDb
    .prepare('SELECT version, checksum_sha256, applied_at FROM schema_migrations ORDER BY version ASC')
    .all()
    .map((r) => ({ ...r }));

  return {
    started_at: startedAt,
    completed_at: new Date().toISOString(),
    schema_migrations: appliedMigrations,
    migration_steps: migrationResults,
    backfill_stats: backfillStats,
    before_counts: before.counts,
    after_counts: after.counts,
    count_reconciliation: countReconciliation,
    checksum_reconciliation: checksumReconciliation,
    currency_totals: {
      before: before.currency_totals,
      after: after.currency_totals,
      credit_ledger_before: before.credit_ledger_summary,
      credit_ledger_after: after.credit_ledger_summary,
      matched: currencyMatched,
    },
    provenance_summary: after.provenance_summary,
    quarantined_anomalies: {
      total: quarantineRows.length,
      by_code: quarantineByCode,
      records: quarantineRows,
    },
    foreign_key_violations: fkViolations,
    reconciliation_ok:
      allCountsPreserved && allChecksumsMatched && currencyMatched && fkViolations.length === 0,
  };
}

/**
 * Creates a standalone atomic SQLite backup via `VACUUM INTO` and computes its SHA-256 digest.
 */
export function backupDatabaseToFile(dbOrPath, backupPath) {
  assertSafeMigrationTarget({ localSqlitePath: backupPath });
  const resolvedBackup = path.resolve(backupPath);
  fs.mkdirSync(path.dirname(resolvedBackup), { recursive: true });

  let rawDb;
  let shouldClose = false;
  if (typeof dbOrPath === 'string') {
    const resolvedSource = path.resolve(dbOrPath);
    if (resolvedSource === resolvedBackup) {
      throw new Error('BACKUP_TARGET_CONFLICT: Backup path must differ from source database path.');
    }
    rawDb = new DatabaseSync(resolvedSource);
    shouldClose = true;
  } else {
    rawDb = unwrapDb(dbOrPath);
  }

  try {
    if (fs.existsSync(resolvedBackup)) {
      fs.unlinkSync(resolvedBackup);
    }
    rawDb.prepare('VACUUM INTO ?').run(resolvedBackup);
  } finally {
    if (shouldClose) rawDb.close();
  }

  const stat = fs.statSync(resolvedBackup);
  return {
    backup_path: resolvedBackup,
    backup_sha256: sha256File(resolvedBackup),
    byte_size: stat.size,
    created_at: new Date().toISOString(),
  };
}

/**
 * Restores a backup SQLite file into an isolated target path (never overwriting live DBs),
 * verifies SHA-256 integrity, PRAGMA integrity_check, and PRAGMA foreign_key_check.
 */
export function restoreBackupToIsolatedFile(backupPath, isolatedRestorePath, expectedSha256 = null) {
  assertSafeMigrationTarget({ localSqlitePath: backupPath });
  assertSafeMigrationTarget({ localSqlitePath: isolatedRestorePath });

  const resolvedBackup = path.resolve(backupPath);
  const resolvedRestore = path.resolve(isolatedRestorePath);

  if (resolvedBackup === resolvedRestore) {
    throw new Error('RESTORE_TARGET_CONFLICT: Restore target must be isolated from backup file.');
  }
  const actualSha256 = sha256File(resolvedBackup);
  if (expectedSha256 && actualSha256 !== expectedSha256) {
    throw new Error(`BACKUP_CHECKSUM_MISMATCH: Expected ${expectedSha256}, got ${actualSha256}.`);
  }

  fs.mkdirSync(path.dirname(resolvedRestore), { recursive: true });
  fs.copyFileSync(resolvedBackup, resolvedRestore);

  const restoredDb = new DatabaseSync(resolvedRestore);
  try {
    restoredDb.exec('PRAGMA foreign_keys = ON;');
    const integrityRows = restoredDb.prepare('PRAGMA integrity_check').all();
    const integrityOk =
      integrityRows.length === 1 && String(integrityRows[0].integrity_check).toLowerCase() === 'ok';
    const fkViolations = restoredDb.prepare('PRAGMA foreign_key_check').all().map((r) => ({ ...r }));
    const snapshot = computeCanonicalSnapshot(restoredDb);

    return {
      backup_path: resolvedBackup,
      backup_sha256: actualSha256,
      restore_path: resolvedRestore,
      integrity_ok: integrityOk,
      foreign_key_violations: fkViolations,
      snapshot,
      restored_at: new Date().toISOString(),
    };
  } finally {
    restoredDb.close();
  }
}

/**
 * End-to-end isolated backup & restore rehearsal proving lossless recovery (D06).
 */
export function rehearseBackupAndRestore(sourceDbOrPath, workDir) {
  fs.mkdirSync(workDir, { recursive: true });

  let sourceSnapshot;
  if (typeof sourceDbOrPath === 'string') {
    const tmp = new DatabaseSync(path.resolve(sourceDbOrPath));
    try {
      sourceSnapshot = computeCanonicalSnapshot(tmp);
    } finally {
      tmp.close();
    }
  } else {
    sourceSnapshot = computeCanonicalSnapshot(sourceDbOrPath);
  }

  const backupPath = path.join(workDir, 'backup_isolated.sqlite');
  const restorePath = path.join(workDir, 'restored_isolated.sqlite');

  const backup = backupDatabaseToFile(sourceDbOrPath, backupPath);
  const restored = restoreBackupToIsolatedFile(backup.backup_path, restorePath, backup.backup_sha256);

  const countsMatched =
    JSON.stringify(sourceSnapshot.counts) === JSON.stringify(restored.snapshot.counts);
  const checksumsMatched =
    JSON.stringify(sourceSnapshot.checksums) === JSON.stringify(restored.snapshot.checksums);
  const currencyMatched =
    JSON.stringify(sourceSnapshot.currency_totals) === JSON.stringify(restored.snapshot.currency_totals);

  return {
    backup,
    restore_path: restored.restore_path,
    integrity_ok: restored.integrity_ok,
    foreign_key_violations: restored.foreign_key_violations,
    counts_matched: countsMatched,
    checksums_matched: checksumsMatched,
    currency_matched: currencyMatched,
    rehearsal_ok:
      restored.integrity_ok &&
      restored.foreign_key_violations.length === 0 &&
      countsMatched &&
      checksumsMatched &&
      currencyMatched,
  };
}

// ============================================================================
// CLI ENTRYPOINT
// ============================================================================

function parseCliArgs(argv) {
  const opts = {
    localSqlite: null,
    rehearseBackupDir: null,
    seedLocalSynthetic: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--local-sqlite' && argv[i + 1]) {
      opts.localSqlite = argv[++i];
    } else if (arg.startsWith('--local-sqlite=')) {
      opts.localSqlite = arg.slice('--local-sqlite='.length);
    } else if (arg === '--rehearse-backup-dir' && argv[i + 1]) {
      opts.rehearseBackupDir = argv[++i];
    } else if (arg === '--seed-local-synthetic') {
      opts.seedLocalSynthetic = true;
    }
  }
  return opts;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const rawArgv = process.argv.slice(2);
  try {
    assertSafeMigrationTarget({ argv: rawArgv });
    const opts = parseCliArgs(rawArgv);
    if (!opts.localSqlite) {
      throw new Error(
        'ENVIRONMENT_GUARD_BLOCKED: Refusing default target. Pass explicit --local-sqlite <path> or --local-sqlite :memory:.'
      );
    }
    assertSafeMigrationTarget({ argv: rawArgv, localSqlitePath: opts.localSqlite });

    const db = new DatabaseSync(opts.localSqlite);
    try {
      const report = applyMigrationsAndBackfill(db);
      if (opts.seedLocalSynthetic) {
        const seedPath = path.join(MIGRATIONS_DIR, 'seed_local_synthetic.sql');
        const seedSql = fs.readFileSync(seedPath, 'utf8');
        scanSqlForDestructiveDdl(seedSql, 'seed_local_synthetic.sql');
        db.exec(seedSql);
        report.local_synthetic_seed_applied = true;
      }
      if (opts.rehearseBackupDir) {
        report.backup_restore_rehearsal = rehearseBackupAndRestore(db, opts.rehearseBackupDir);
      }
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
      process.exit(report.reconciliation_ok ? 0 : 1);
    } finally {
      db.close();
    }
  } catch (err) {
    process.stderr.write(
      `${JSON.stringify({ ok: false, error: err.message || String(err) }, null, 2)}\n`
    );
    process.exit(2);
  }
}
