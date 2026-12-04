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
    version: '0003_v12a_rev2_domain_contracts',
    filename: '0003_v12a_rev2_domain_contracts.sql',
    filePath: path.join(MIGRATIONS_DIR, '0003_v12a_rev2_domain_contracts.sql'),
  },
  {
    version: '0004_v12b_ops_support_feedback',
    filename: '0004_v12b_ops_support_feedback.sql',
    filePath: path.join(MIGRATIONS_DIR, '0004_v12b_ops_support_feedback.sql'),
  },
  {
    version: '0005_v12c_hardware_qa_engine',
    filename: '0005_v12c_hardware_qa_engine.sql',
    filePath: path.join(MIGRATIONS_DIR, '0005_v12c_hardware_qa_engine.sql'),
  },
  {
    version: '0006_v12_promo_codes',
    filename: '0006_v12_promo_codes.sql',
    filePath: path.join(MIGRATIONS_DIR, '0006_v12_promo_codes.sql'),
  },
  {
    version: '0007_v12d_high_throughput_qa',
    filename: '0007_v12d_high_throughput_qa.sql',
    filePath: path.join(MIGRATIONS_DIR, '0007_v12d_high_throughput_qa.sql'),
  },
  {
    version: '0008_v12e_agent_mcp_pairing',
    filename: '0008_v12e_agent_mcp_pairing.sql',
    filePath: path.join(MIGRATIONS_DIR, '0008_v12e_agent_mcp_pairing.sql'),
  },
  {
    version: '0009_v12f_webhooks_and_play_sync',
    filename: '0009_v12f_webhooks_and_play_sync.sql',
    filePath: path.join(MIGRATIONS_DIR, '0009_v12f_webhooks_and_play_sync.sql'),
  },
  {
    version: '0010_v122_purchase_first',
    filename: '0010_v122_purchase_first.sql',
    filePath: path.join(MIGRATIONS_DIR, '0010_v122_purchase_first.sql'),
  },
  {
    version: '0011_v13_conversational_workspace',
    filename: '0011_v13_conversational_workspace.sql',
    filePath: path.join(MIGRATIONS_DIR, '0011_v13_conversational_workspace.sql'),
  },
  {
    version: '0012_v12_wave2_hardening',
    filename: '0012_v12_wave2_hardening.sql',
    filePath: path.join(MIGRATIONS_DIR, '0012_v12_wave2_hardening.sql'),
    afterBackfill: true,
  },
  {
    version: '0013_v16_growth_and_proof',
    filename: '0013_v16_growth_and_proof.sql',
    filePath: path.join(MIGRATIONS_DIR, '0013_v16_growth_and_proof.sql'),
    afterBackfill: true,
  },
  {
    version: '0014_v18_autonomous_lifecycle',
    filename: '0014_v18_autonomous_lifecycle.sql',
    filePath: path.join(MIGRATIONS_DIR, '0014_v18_autonomous_lifecycle.sql'),
    afterBackfill: true,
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
  'applications',
  'plan_snapshots',
  'testers',
  'capacity_reservations',
  'service_windows',
  'tester_assignments',
  'tester_optin_events',
  'tester_feedback',
  'google_outcomes',
  'support_cases',
  'support_messages',
  'refund_retest_cases',
  'campaign_events',
  'setup_observations',
  'report_versions',
  'legacy_reconciliation',
  'idempotency_receipts',
  'v12b_support_tickets',
  'v12b_support_messages',
  'tester_registry',
  'v12b_tester_feedback',
  'google_play_decisions',
  'retest_refund_requests',
  'campaign_setup_reviews',
  'ops_alerts',
  'operating_costs',
  'qa_approved_identities',
  'qa_attempt_identities',
  'qa_case_results',
  'device_health_events',
  'promo_codes',
  'promo_redemptions',
  'qa_account_pool',
  'qa_account_leases',
  'qa_hot_cache_packages',
  'agent_device_pairings',
  'agent_trigger_quotas',
  'customer_webhooks',
  'webhook_deliveries',
  'play_track_sync_events',
  'purchase_intents',
  'order_settlement_receipts',
  'service_entitlements',
  'entitlement_bindings',
  'order_promo_claims',
  'order_refund_requests',
  'workspace_threads',
  'workspace_messages',
  'workspace_events',
  'workspace_action_receipts',
  'workspace_read_states',
  'workspace_drafts',
  'workspace_preferences',
  'campaign_tester_briefs',
  'campaign_share_links',
  'referral_profiles',
  'referral_redemptions',
  'credit_wallet_ledger',
  'app_credit_bundles',
  'dodo_subscriptions',
  'campaign_qa_daily_rollups',
  'campaign_qa_config',
];

const PLAN_TERMS_SNAPSHOT_DEFAULTS = Object.freeze({
  basic: Object.freeze({ target_testers: 12, service_days: 14, buffer_days: 0 }),
  standard: Object.freeze({ target_testers: 15, service_days: 14, buffer_days: 2 }),
  premium: Object.freeze({ target_testers: 25, service_days: 21, buffer_days: 3 }),
});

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
 * Strictly READ-ONLY legacy diagnostic check matching `contracts/preflight_legacy.sql`.
 * Exports aggregate counts and anomaly buckets ONLY — ZERO personal emails, tokens, or row dumps.
 */
export function runPreflightLegacyChecks(db) {
  const rawDb = unwrapDb(db);
  const tables = getExistingTables(rawDb);
  const hasAllLegacyTables = LEGACY_TABLES.every((t) => tables.has(t));

  const tableCounts = {};
  for (const tbl of LEGACY_TABLES) {
    if (tables.has(tbl)) {
      tableCounts[tbl] = Number(rawDb.prepare(`SELECT COUNT(*) AS cnt FROM ${quoteIdent(tbl)}`).get().cnt);
    } else {
      tableCounts[tbl] = 0;
    }
  }

  const safeAll = (sql, reqTables = []) => {
    if (!reqTables.every((t) => tables.has(t))) return [];
    return rawDb.prepare(sql).all().map((r) => ({ ...r }));
  };
  const safeCount = (sql, reqTables = []) => {
    if (!reqTables.every((t) => tables.has(t))) return 0;
    const row = rawDb.prepare(sql).get();
    if (!row) return 0;
    const firstKey = Object.keys(row)[0];
    return Number(row[firstKey] ?? 0);
  };

  const paymentOrdersByStatus = safeAll(
    'SELECT status, COUNT(*) AS n, COALESCE(SUM(amount_usd), 0) AS legacy_amount_usd FROM payment_orders GROUP BY status ORDER BY status ASC',
    ['payment_orders']
  ).map((r) => ({
    status: String(r.status ?? 'null'),
    n: Number(r.n),
    legacy_amount_usd: Number(r.legacy_amount_usd ?? 0),
  }));

  const campaignsByPaymentAndStatus = safeAll(
    'SELECT payment_status, status, COUNT(*) AS n FROM campaigns GROUP BY payment_status, status ORDER BY payment_status ASC, status ASC',
    ['campaigns']
  ).map((r) => ({
    payment_status: String(r.payment_status ?? 'null'),
    status: String(r.status ?? 'null'),
    n: Number(r.n),
  }));

  const usersByRoleAndVerified = safeAll(
    'SELECT role, email_verified, COUNT(*) AS n FROM users GROUP BY role, email_verified ORDER BY role ASC, email_verified ASC',
    ['users']
  ).map((r) => ({
    role: String(r.role ?? 'null'),
    email_verified: Number(r.email_verified ?? 0),
    n: Number(r.n),
  }));

  const dailyCheckinsByStatus = safeAll(
    'SELECT status, COUNT(*) AS n FROM daily_checkins GROUP BY status ORDER BY status ASC',
    ['daily_checkins']
  ).map((r) => ({ status: String(r.status ?? 'null'), n: Number(r.n) }));

  const jobQueueByStatus = safeAll(
    'SELECT status, COUNT(*) AS n FROM job_queue GROUP BY status ORDER BY status ASC',
    ['job_queue']
  ).map((r) => ({ status: String(r.status ?? 'null'), n: Number(r.n) }));

  const anomalies = {
    duplicate_payment_groups: safeCount(
      `SELECT COUNT(*) AS cnt FROM (
         SELECT dodo_payment_id FROM payment_orders
         WHERE dodo_payment_id IS NOT NULL AND trim(dodo_payment_id) <> ''
         GROUP BY dodo_payment_id HAVING COUNT(*) > 1
       )`,
      ['payment_orders']
    ),
    missing_paid_payment_id: safeCount(
      `SELECT COUNT(*) AS cnt FROM payment_orders
       WHERE status = 'paid' AND (dodo_payment_id IS NULL OR trim(dodo_payment_id) = '')`,
      ['payment_orders']
    ),
    orphan_order_user: safeCount(
      'SELECT COUNT(*) AS cnt FROM payment_orders o LEFT JOIN users u ON u.id = o.user_id WHERE u.id IS NULL',
      ['payment_orders', 'users']
    ),
    orphan_order_campaign: safeCount(
      'SELECT COUNT(*) AS cnt FROM payment_orders o LEFT JOIN campaigns c ON c.id = o.campaign_id WHERE o.campaign_id IS NOT NULL AND c.id IS NULL',
      ['payment_orders', 'campaigns']
    ),
    mismatched_order_owner: safeCount(
      'SELECT COUNT(*) AS cnt FROM payment_orders o JOIN campaigns c ON c.id = o.campaign_id WHERE c.user_id <> o.user_id',
      ['payment_orders', 'campaigns']
    ),
    orphan_campaign_user: safeCount(
      'SELECT COUNT(*) AS cnt FROM campaigns c LEFT JOIN users u ON u.id = c.user_id WHERE u.id IS NULL',
      ['campaigns', 'users']
    ),
    orphan_checkin: safeCount(
      'SELECT COUNT(*) AS cnt FROM daily_checkins d LEFT JOIN campaigns c ON c.id = d.campaign_id WHERE c.id IS NULL',
      ['daily_checkins', 'campaigns']
    ),
    orphan_tester: safeCount(
      'SELECT COUNT(*) AS cnt FROM tester_nodes t LEFT JOIN campaigns c ON c.id = t.campaign_id WHERE c.id IS NULL',
      ['tester_nodes', 'campaigns']
    ),
    orphan_job: safeCount(
      'SELECT COUNT(*) AS cnt FROM job_queue j LEFT JOIN campaigns c ON c.id = j.campaign_id WHERE c.id IS NULL',
      ['job_queue', 'campaigns']
    ),
    orphan_session: safeCount(
      'SELECT COUNT(*) AS cnt FROM sessions s LEFT JOIN users u ON u.id = s.user_id WHERE u.id IS NULL',
      ['sessions', 'users']
    ),
    orphan_key: safeCount(
      'SELECT COUNT(*) AS cnt FROM api_keys k LEFT JOIN users u ON u.id = k.user_id WHERE u.id IS NULL',
      ['api_keys', 'users']
    ),
    orphan_ledger_order: safeCount(
      'SELECT COUNT(*) AS cnt FROM credit_ledger l LEFT JOIN payment_orders o ON o.id = l.order_id WHERE l.order_id IS NOT NULL AND o.id IS NULL',
      ['credit_ledger', 'payment_orders']
    ),
    duplicate_campaign_slot_groups: safeCount(
      'SELECT COUNT(*) AS cnt FROM (SELECT campaign_id, slot_index FROM tester_nodes GROUP BY campaign_id, slot_index HAVING COUNT(*) > 1)',
      ['tester_nodes']
    ),
    expired_running_jobs: safeCount(
      "SELECT COUNT(*) AS cnt FROM job_queue WHERE status = 'running' AND leased_until IS NOT NULL AND leased_until < datetime('now')",
      ['job_queue']
    ),
  };

  const totalAnomalies = Object.values(anomalies).reduce((acc, v) => acc + v, 0);

  return {
    read_only: true,
    checked_at: new Date().toISOString(),
    has_all_legacy_tables: hasAllLegacyTables,
    table_counts: tableCounts,
    payment_orders_by_status: paymentOrdersByStatus,
    campaigns_by_payment_and_status: campaignsByPaymentAndStatus,
    users_by_role_and_verified: usersByRoleAndVerified,
    daily_checkins_by_status: dailyCheckinsByStatus,
    job_queue_by_status: jobQueueByStatus,
    anomalies,
    total_anomaly_signals: totalAnomalies,
  };
}

/**
 * Main idempotent V11 -> V12-A Rev 2 migration, backfill, anomaly quarantine, and reconciliation engine.
 */
export function applyMigrationsAndBackfill(db, options = {}) {
  const rawDb = unwrapDb(db);
  const startedAt = new Date().toISOString();

  // Capture read-only preflight legacy diagnostics & canonical pre-migration snapshot
  const preflightLegacy = runPreflightLegacyChecks(rawDb);
  const before = computeCanonicalSnapshot(rawDb);

  // Load and validate all migration scripts before mutating anything
  const m1Meta = MIGRATION_FILES[0];
  const m2Meta = MIGRATION_FILES[1];
  const m3Meta = MIGRATION_FILES[2];
  const m4Meta = MIGRATION_FILES[3];
  const m5Meta = MIGRATION_FILES[4];
  const m1Sql = fs.readFileSync(m1Meta.filePath, 'utf8');
  const m2Sql = fs.readFileSync(m2Meta.filePath, 'utf8');
  const m3Sql = fs.readFileSync(m3Meta.filePath, 'utf8');
  const m4Sql = fs.readFileSync(m4Meta.filePath, 'utf8');
  const m5Sql = fs.readFileSync(m5Meta.filePath, 'utf8');
  scanSqlForDestructiveDdl(m1Sql, m1Meta.filename);
  scanSqlForDestructiveDdl(m2Sql, m2Meta.filename);
  scanSqlForDestructiveDdl(m3Sql, m3Meta.filename);
  scanSqlForDestructiveDdl(m4Sql, m4Meta.filename);
  scanSqlForDestructiveDdl(m5Sql, m5Meta.filename);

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

  // 3. Apply 0003 additive V12-A Rev 2 domain contracts migration (supports simulated interruption)
  const r3 = applyMigrationFile(rawDb, m3Meta.version, m3Sql, {
    recordInLedger: true,
    stopAfterStatement: options.stopAfterMigration3Statement ?? null,
  });
  migrationResults.push(r3);

  // 4. Apply 0004 additive V12-B ops, support & human feedback migration
  const r4 = applyMigrationFile(rawDb, m4Meta.version, m4Sql, {
    recordInLedger: true,
    stopAfterStatement: options.stopAfterMigration4Statement ?? null,
  });
  migrationResults.push(r4);

  // 5. Apply 0005 additive V12-C sequential hardware QA engine migration (supports simulated interruption)
  const r5 = applyMigrationFile(rawDb, m5Meta.version, m5Sql, {
    recordInLedger: true,
    stopAfterStatement: options.stopAfterMigration5Statement ?? null,
  });
  migrationResults.push(r5);

  // 6. Apply pre-backfill additive migrations beyond 0005 (scan all extra migrations upfront)
  const extraMigrations = MIGRATION_FILES.slice(5);
  for (const extraMeta of extraMigrations) {
    const extraSql = fs.readFileSync(extraMeta.filePath, 'utf8');
    scanSqlForDestructiveDdl(extraSql, extraMeta.filename);
  }
  for (const extraMeta of extraMigrations.filter((m) => !m.afterBackfill)) {
    const extraSql = fs.readFileSync(extraMeta.filePath, 'utf8');
    const rExtra = applyMigrationFile(rawDb, extraMeta.version, extraSql, { recordInLedger: true });
    migrationResults.push(rExtra);
  }

  const testersCountBeforeBackfill = Number(
    rawDb.prepare('SELECT COUNT(*) AS cnt FROM testers').get().cnt
  );

  // 5. Deterministic, idempotent backfill & anomaly quarantine inside atomic transaction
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
    applications_backfilled: 0,
    campaigns_linked_to_applications: 0,
    plan_snapshots_backfilled: 0,
    mismatched_order_owners_quarantined: 0,
    legacy_reconciliation_rows_added: 0,
    v12c_qa_jobs_reconciled: 0,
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

    // 3i. V12-A Rev 2 Backfill: owner-scoped applications (UNIQUE user_id + package_id; never global package ownership)
    const insertReconciliation = rawDb.prepare(
      `INSERT OR IGNORE INTO legacy_reconciliation (source_table, source_id, classification, target_id, reason)
       VALUES (?, ?, ?, ?, ?)`
    );

    const mismatchedOrderRows = rawDb
      .prepare(
        `SELECT o.id AS order_id, o.user_id AS order_user_id, o.campaign_id, c.user_id AS campaign_user_id, o.status, o.amount_cents
         FROM payment_orders o
         JOIN campaigns c ON c.id = o.campaign_id
         WHERE c.user_id <> o.user_id`
      )
      .all();
    for (const row of mismatchedOrderRows) {
      const qInfo = insertQuarantine.run(
        'payment_orders',
        String(row.order_id),
        'MISMATCHED_ORDER_OWNER',
        JSON.stringify({
          order_id: row.order_id,
          order_user_id: row.order_user_id,
          campaign_id: row.campaign_id,
          campaign_user_id: row.campaign_user_id,
          status: row.status,
          amount_cents: row.amount_cents,
        })
      );
      backfillStats.mismatched_order_owners_quarantined += Number(qInfo.changes);
      markOrderReview.run('MISMATCHED_ORDER_OWNER', row.order_id);
      const rInfo = insertReconciliation.run(
        'payment_orders',
        String(row.order_id),
        'quarantined_mismatched_owner',
        null,
        'Order user_id does not match linked campaign user_id; routed to review_required without deletion'
      );
      backfillStats.legacy_reconciliation_rows_added += Number(rInfo.changes);
    }

    const insertAppStmt = rawDb.prepare(
      `INSERT OR IGNORE INTO applications (
         id, user_id, package_id, display_name, allowed_countries_json, all_countries_required, state, created_at
       ) VALUES (?, ?, ?, ?, '[]', 0, 'active', ?)`
    );
    const linkCampAppStmt = rawDb.prepare(
      'UPDATE campaigns SET application_id = ? WHERE id = ? AND application_id IS NULL'
    );

    const legacyCampaigns = rawDb
      .prepare(
        `SELECT c.id, c.user_id, c.app_package, c.app_name, c.application_id, c.provenance, c.created_at,
                CASE WHEN u.id IS NOT NULL THEN 1 ELSE 0 END AS has_user
         FROM campaigns c
         LEFT JOIN users u ON u.id = c.user_id
         ORDER BY c.created_at ASC, c.id ASC`
      )
      .all();
    for (const c of legacyCampaigns) {
      if (Number(c.has_user) !== 1) {
        const rInfo = insertReconciliation.run(
          'campaigns',
          String(c.id),
          'quarantined_orphan_user',
          null,
          'Campaign references missing user_id; preserved read-only without automatic application mapping'
        );
        backfillStats.legacy_reconciliation_rows_added += Number(rInfo.changes);
        continue;
      }
      const appId = `app_legacy_${sha256Hex(`${c.user_id}:${c.app_package}`).slice(0, 20)}`;
      const aInfo = insertAppStmt.run(appId, c.user_id, c.app_package, c.app_name || c.app_package, c.created_at);
      backfillStats.applications_backfilled += Number(aInfo.changes);
      const existingApp = rawDb
        .prepare('SELECT id FROM applications WHERE user_id = ? AND package_id = ? LIMIT 1')
        .get(c.user_id, c.app_package);
      const resolvedAppId = existingApp ? existingApp.id : appId;
      const lInfo = linkCampAppStmt.run(resolvedAppId, c.id);
      backfillStats.campaigns_linked_to_applications += Number(lInfo.changes);
      const rInfo = insertReconciliation.run(
        'campaigns',
        String(c.id),
        c.provenance === 'legacy_unverified' ? 'mapped_legacy_unverified' : 'mapped_v12',
        resolvedAppId,
        'Mapped to owner-scoped application without asserting global package ownership or verified progress'
      );
      backfillStats.legacy_reconciliation_rows_added += Number(rInfo.changes);
    }

    // Link existing app_releases to parent campaign application_id when missing
    rawDb
      .prepare(
        `UPDATE app_releases
         SET application_id = (SELECT c.application_id FROM campaigns c WHERE c.id = app_releases.campaign_id)
         WHERE application_id IS NULL
           AND EXISTS (SELECT 1 FROM campaigns c WHERE c.id = app_releases.campaign_id AND c.application_id IS NOT NULL)`
      )
      .run();

    // 3j. Backfill immutable plan_snapshots for existing payment_orders & record reconciliation status
    const insertSnapshotStmt = rawDb.prepare(
      `INSERT OR IGNORE INTO plan_snapshots (
         id, tier, amount_minor, currency, target_testers, service_days, buffer_days, terms_version, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const linkOrderSnapStmt = rawDb.prepare(
      `UPDATE payment_orders
       SET plan_snapshot_id = ?,
           terms_version = COALESCE(terms_version, ?),
           target_testers_snapshot = COALESCE(target_testers_snapshot, ?),
           service_days_snapshot = COALESCE(service_days_snapshot, ?),
           buffer_days_snapshot = COALESCE(buffer_days_snapshot, ?)
       WHERE id = ? AND plan_snapshot_id IS NULL`
    );

    const legacyOrders = rawDb
      .prepare(
        `SELECT id, plan_tier, amount_cents, currency, status, lifecycle_state, dodo_payment_id, plan_snapshot_id, created_at
         FROM payment_orders
         ORDER BY created_at ASC, id ASC`
      )
      .all();
    for (const o of legacyOrders) {
      const defaults = PLAN_TERMS_SNAPSHOT_DEFAULTS[o.plan_tier];
      const minor = Number(o.amount_cents ?? 0);
      const curr = String(o.currency || 'USD').trim().toUpperCase() || 'USD';
      let snapId = o.plan_snapshot_id || null;

      if (!snapId && defaults && Number.isInteger(minor) && minor > 0) {
        snapId = `ps_legacy_${sha256Hex(`${o.id}:${o.plan_tier}:${minor}:${curr}`).slice(0, 20)}`;
        const sInfo = insertSnapshotStmt.run(
          snapId,
          o.plan_tier,
          minor,
          curr,
          defaults.target_testers,
          defaults.service_days,
          defaults.buffer_days,
          'legacy_v11_preserved',
          o.created_at
        );
        backfillStats.plan_snapshots_backfilled += Number(sInfo.changes);
        linkOrderSnapStmt.run(
          snapId,
          'legacy_v11_preserved',
          defaults.target_testers,
          defaults.service_days,
          defaults.buffer_days,
          o.id
        );
      }

      const missingPaidId =
        o.status === 'paid' && (!o.dodo_payment_id || String(o.dodo_payment_id).trim() === '');
      const classification =
        o.lifecycle_state === 'review_required'
          ? 'quarantined_review_required'
          : missingPaidId
          ? 'quarantined_missing_paid_payment_id'
          : snapId
          ? 'mapped_snapshot_preserved'
          : 'legacy_currency_or_amount_unknown';
      const reason = missingPaidId
        ? 'Legacy paid order lacks provider payment_id; preserved without automatic cancellation or promotion'
        : o.lifecycle_state === 'review_required'
        ? 'Order flagged review_required during anomaly quarantine; original record preserved'
        : snapId
        ? 'Immutable plan snapshot preserved from legacy order terms'
        : 'Legacy amount/tier could not be mapped cleanly; preserved raw row for owner review';
      const rInfo = insertReconciliation.run('payment_orders', String(o.id), classification, snapId, reason);
      backfillStats.legacy_reconciliation_rows_added += Number(rInfo.changes);
    }

    // 3k. Record non-migrated legacy checkins, phantom tester_nodes & expired legacy jobs (ZERO promotion into real human testers!)
    const legacyCheckinIds = rawDb.prepare('SELECT id FROM daily_checkins ORDER BY id ASC').all();
    for (const row of legacyCheckinIds) {
      const rInfo = insertReconciliation.run(
        'daily_checkins',
        String(row.id),
        'intentionally_nonmigrated_legacy_unverified',
        null,
        'Legacy daily_checkins row preserved read-only as legacy_unverified; never promoted to verified continuity'
      );
      backfillStats.legacy_reconciliation_rows_added += Number(rInfo.changes);
    }

    const legacyTesterNodeIds = rawDb.prepare('SELECT id FROM tester_nodes ORDER BY id ASC').all();
    for (const row of legacyTesterNodeIds) {
      const rInfo = insertReconciliation.run(
        'tester_nodes',
        String(row.id),
        'intentionally_nonmigrated_phantom_node',
        null,
        'Legacy tester_nodes profile excluded from real human testers roster (INV-05)'
      );
      backfillStats.legacy_reconciliation_rows_added += Number(rInfo.changes);
    }

    const legacyJobs = rawDb
      .prepare(
        `SELECT id, status, leased_until,
                CASE WHEN status = 'running' AND leased_until IS NOT NULL AND leased_until < datetime('now') THEN 1 ELSE 0 END AS is_expired_running
         FROM job_queue ORDER BY id ASC`
      )
      .all();
    for (const row of legacyJobs) {
      const rInfo = insertReconciliation.run(
        'job_queue',
        String(row.id),
        Number(row.is_expired_running) === 1
          ? 'quarantined_expired_legacy_lease'
          : 'intentionally_nonmigrated_legacy_v1_job',
        null,
        Number(row.is_expired_running) === 1
          ? 'Expired v1 running job lease quarantined read-only; not auto-retried'
          : 'Legacy v1 job_queue record preserved read-only; new runs use qa_jobs v2'
      );
      backfillStats.legacy_reconciliation_rows_added += Number(rInfo.changes);
    }

    // 3l. V12-C (C-029): Reconcile pre-existing terminal qa_jobs non-destructively without altering status/qa_runs/job_queue
    backfillStats.v12c_qa_jobs_reconciled = Number(
      rawDb
        .prepare(
          `UPDATE qa_jobs
           SET aggregate_outcome = CASE
                 WHEN status = 'succeeded' THEN 'complete'
                 WHEN status IN ('failed', 'dead_letter') THEN 'failed'
                 WHEN status = 'canceled' THEN 'cancelled'
                 WHEN status = 'inconclusive' THEN 'partial'
                 ELSE aggregate_outcome
               END,
               test_suite_version = COALESCE(NULLIF(test_suite_version, ''), 'v12a.legacy')
           WHERE aggregate_outcome IS NULL
             AND status IN ('succeeded', 'failed', 'dead_letter', 'canceled', 'inconclusive')`
        )
        .run().changes
    );

    // 3m. V12.2 (DB-001..DB-004): Idempotently backfill settled legacy orders with valid campaign_entitlements
    //     into non-spendable order_settlement_receipts + bound/revoked service_entitlements + entitlement_bindings.
    //     ZERO newly spendable 'available' rights are ever created during migration!
    backfillStats.v122_settlement_receipts_backfilled = 0;
    backfillStats.v122_bound_entitlements_backfilled = 0;
    backfillStats.v122_bindings_backfilled = 0;
    backfillStats.v122_ambiguous_orders_quarantined = 0;

    const legacyEntitledOrders = rawDb
      .prepare(
        `SELECT po.id AS order_id, po.user_id, po.campaign_id, po.order_flow, po.provider,
                COALESCE(po.environment, 'live') AS environment,
                NULLIF(trim(COALESCE(po.dodo_payment_id, '')), '') AS dodo_payment_id,
                COALESCE(po.amount_cents, po.amount_usd * 100, 0) AS amount_cents,
                COALESCE(NULLIF(po.currency, ''), 'USD') AS currency,
                po.plan_tier, po.plan_snapshot_id, po.terms_version,
                po.target_testers_snapshot, po.service_days_snapshot, po.buffer_days_snapshot,
                po.status AS order_status, po.lifecycle_state, po.paid_at, po.created_at,
                ce.id AS ce_id, ce.source_type AS ce_source_type, ce.status AS ce_status,
                ce.plan_snapshot_id AS ce_plan_snapshot_id, ce.testers_target AS ce_testers_target,
                ce.duration_days AS ce_duration_days, ce.buffer_days AS ce_buffer_days,
                ce.terms_version AS ce_terms_version,
                c.application_id AS campaign_application_id
         FROM payment_orders po
         INNER JOIN campaign_entitlements ce ON ce.order_id = po.id AND ce.campaign_id = po.campaign_id
         INNER JOIN campaigns c ON c.id = po.campaign_id
         INNER JOIN users u ON u.id = po.user_id
         WHERE po.campaign_id IS NOT NULL
           AND c.user_id = po.user_id
         ORDER BY po.created_at ASC, po.id ASC`
      )
      .all();

    const insertSettlementReceipt = rawDb.prepare(
      `INSERT OR IGNORE INTO order_settlement_receipts (
         id, order_id, user_id, order_flow, source_type, provider, environment,
         provider_payment_id, amount_cents, currency, settled_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertServiceEntitlement = rawDb.prepare(
      `INSERT OR IGNORE INTO service_entitlements (
         id, order_id, settlement_receipt_id, user_id, source_type, plan_snapshot_id,
         plan_tier, amount_cents, currency, target_testers, service_days, buffer_days,
         terms_version, state, hold_state, hold_reason, granted_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
    );
    const insertEntitlementBinding = rawDb.prepare(
      `INSERT OR IGNORE INTO entitlement_bindings (
         id, entitlement_id, order_id, campaign_id, application_id, user_id, plan_snapshot_id, bound_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const row of legacyEntitledOrders) {
      const tier = ['basic', 'standard', 'premium'].includes(String(row.plan_tier || '').toLowerCase())
        ? String(row.plan_tier).toLowerCase()
        : 'standard';
      const tierDefaults = PLAN_TERMS_SNAPSHOT_DEFAULTS[tier] || PLAN_TERMS_SNAPSHOT_DEFAULTS.standard;
      const isPromo = String(row.provider || '').toLowerCase() === 'promo_100';
      const srcType = isPromo ? 'promo_100' : 'legacy_backfill';
      const providerPayId = isPromo ? null : row.dodo_payment_id;
      const receiptId = `osr_leg_${row.order_id}`;
      const entitlementId = `sent_leg_${row.order_id}`;
      const bindingId = `ebnd_leg_${row.order_id}`;
      const settledAt = row.paid_at || row.created_at || new Date().toISOString();

      const recRes = insertSettlementReceipt.run(
        receiptId,
        row.order_id,
        row.user_id,
        row.order_flow === 'purchase_first_v1' ? 'purchase_first_v1' : 'legacy_campaign',
        srcType,
        row.provider || 'dodopayments',
        row.environment === 'test' ? 'test' : 'live',
        providerPayId,
        Math.max(0, Number(row.amount_cents || 0)),
        row.currency || 'USD',
        settledAt
      );
      backfillStats.v122_settlement_receipts_backfilled += Number(recRes.changes);

      // Only issue non-spendable bound/revoked entitlement if this exact order owns its settlement receipt
      const ownedReceipt = rawDb
        .prepare('SELECT id FROM order_settlement_receipts WHERE order_id = ? LIMIT 1')
        .get(row.order_id);
      if (!ownedReceipt) {
        const qRes = insertReconciliation.run(
          'payment_orders',
          String(row.order_id),
          'v122_quarantined_duplicate_provider_payment',
          null,
          'Duplicate provider payment ID blocked from receiving a duplicate V12.2 settlement receipt'
        );
        backfillStats.v122_ambiguous_orders_quarantined += Number(qRes.changes);
        continue;
      }

      const ceStatus = String(row.ce_status || 'active');
      const ordLifecycle = String(row.lifecycle_state || row.order_status || 'paid');
      const entState =
        ceStatus === 'refunded' || ceStatus === 'revoked' || ordLifecycle === 'refunded'
          ? 'revoked'
          : 'bound';
      const holdState =
        ceStatus === 'disputed' || ordLifecycle === 'disputed'
          ? 'disputed'
          : ceStatus === 'partially_refunded' || ordLifecycle === 'partially_refunded'
            ? 'review_required'
            : 'none';
      const holdReason =
        holdState === 'disputed'
          ? 'Legacy order disputed'
          : holdState === 'review_required'
            ? 'Legacy order partially refunded'
            : null;

      const snapshotId = row.ce_plan_snapshot_id || row.plan_snapshot_id || null;
      const targetTesters = Math.max(1, Number(row.ce_testers_target || row.target_testers_snapshot || tierDefaults.target_testers));
      const serviceDays = Math.max(1, Number(row.ce_duration_days || row.service_days_snapshot || tierDefaults.service_days));
      const bufferDays = Math.max(0, Number(row.ce_buffer_days ?? row.buffer_days_snapshot ?? tierDefaults.buffer_days));
      const termsVer = row.ce_terms_version || row.terms_version || 'legacy-v11-pre-snapshot';

      const entRes = insertServiceEntitlement.run(
        entitlementId,
        row.order_id,
        ownedReceipt.id,
        row.user_id,
        srcType,
        snapshotId,
        tier,
        Math.max(0, Number(row.amount_cents || 0)),
        row.currency || 'USD',
        targetTesters,
        serviceDays,
        bufferDays,
        termsVer,
        entState,
        holdState,
        holdReason,
        settledAt
      );
      backfillStats.v122_bound_entitlements_backfilled += Number(entRes.changes);

      const ownedEntitlement = rawDb
        .prepare('SELECT id FROM service_entitlements WHERE order_id = ? LIMIT 1')
        .get(row.order_id);
      if (ownedEntitlement) {
        const bindRes = insertEntitlementBinding.run(
          bindingId,
          ownedEntitlement.id,
          row.order_id,
          row.campaign_id,
          row.campaign_application_id || null,
          row.user_id,
          snapshotId,
          settledAt
        );
        backfillStats.v122_bindings_backfilled += Number(bindRes.changes);
      }
    }

    // Quarantine ambiguous paid legacy orders that lack consistent campaign_entitlements (DB-004)
    const ambiguousPaidOrders = rawDb
      .prepare(
        `SELECT po.id
         FROM payment_orders po
         LEFT JOIN order_settlement_receipts osr ON osr.order_id = po.id
         WHERE (po.status = 'paid' OR po.lifecycle_state = 'paid')
           AND COALESCE(po.order_flow, 'legacy_campaign') = 'legacy_campaign'
           AND osr.id IS NULL
         ORDER BY po.id ASC`
      )
      .all();
    for (const row of ambiguousPaidOrders) {
      const qRes = insertReconciliation.run(
        'payment_orders',
        String(row.id),
        'v122_quarantined_ambiguous_paid_order',
        null,
        'Legacy paid order lacks consistent campaign entitlement or valid owner linkage; quarantined without issuing available right'
      );
      backfillStats.v122_ambiguous_orders_quarantined += Number(qRes.changes);
    }

    rawDb.exec('COMMIT;');
  } catch (err) {
    try {
      rawDb.exec('ROLLBACK;');
    } catch {
      // ignore rollback error if transaction already aborted
    }
    throw err;
  }

  // 7. Apply post-backfill hardening migrations (e.g., 0012 duplicate-payment unique index after legacy quarantine)
  for (const postMeta of extraMigrations.filter((m) => m.afterBackfill)) {
    const postSql = fs.readFileSync(postMeta.filePath, 'utf8');
    const rPost = applyMigrationFile(rawDb, postMeta.version, postSql, { recordInLedger: true });
    migrationResults.push(rPost);
  }

  // Enforce FK checks and verify V12 referential integrity & INV-05 non-inflation
  rawDb.exec('PRAGMA foreign_keys = ON;');
  const fkViolations = rawDb.prepare('PRAGMA foreign_key_check').all().map((r) => ({ ...r }));
  const testersCountAfterBackfill = Number(
    rawDb.prepare('SELECT COUNT(*) AS cnt FROM testers').get().cnt
  );
  const phantomRosterInflated = testersCountAfterBackfill > testersCountBeforeBackfill;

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

  const reconciliationSummaryRows = rawDb
    .prepare(
      `SELECT source_table, classification, COUNT(*) AS cnt
       FROM legacy_reconciliation
       GROUP BY source_table, classification
       ORDER BY source_table ASC, classification ASC`
    )
    .all();
  const legacyReconciliationSummary = {};
  for (const r of reconciliationSummaryRows) {
    if (!legacyReconciliationSummary[r.source_table]) {
      legacyReconciliationSummary[r.source_table] = {};
    }
    legacyReconciliationSummary[r.source_table][r.classification] = Number(r.cnt);
  }

  const appliedMigrations = rawDb
    .prepare('SELECT version, checksum_sha256, applied_at FROM schema_migrations ORDER BY version ASC')
    .all()
    .map((r) => ({ ...r }));

  return {
    started_at: startedAt,
    completed_at: new Date().toISOString(),
    preflight_legacy: preflightLegacy,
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
    legacy_reconciliation_summary: legacyReconciliationSummary,
    phantom_roster_inflated: phantomRosterInflated,
    quarantined_anomalies: {
      total: quarantineRows.length,
      by_code: quarantineByCode,
      records: quarantineRows,
    },
    foreign_key_violations: fkViolations,
    reconciliation_ok:
      allCountsPreserved &&
      allChecksumsMatched &&
      currencyMatched &&
      !phantomRosterInflated &&
      fkViolations.length === 0,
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
    preflightOnly: false,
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
    } else if (arg === '--preflight-only') {
      opts.preflightOnly = true;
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
      if (opts.preflightOnly) {
        const preflight = runPreflightLegacyChecks(db);
        process.stdout.write(`${JSON.stringify(preflight, null, 2)}\n`);
        process.exit(0);
      }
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
