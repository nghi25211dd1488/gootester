/**
 * Reusable Cloudflare D1-compatible local wrapper around Node's built-in `node:sqlite` DatabaseSync.
 *
 * Designed for deterministic, offline unit & integration tests across all GOOtester V12 work packages:
 * - Enforces `PRAGMA foreign_keys = ON` by default
 * - Implements `.prepare(sql).bind(...).first(col?) / .all() / .run() / .raw()`
 * - Implements atomic transactional `.batch(statements)` (all-or-nothing rollback on any constraint error)
 * - Implements `.exec(sql)` and optional fault injection (`setFailureMode`) for DB-outage fail-closed tests (B02)
 */

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  MIGRATIONS_DIR,
  applyMigrationsAndBackfill,
  scanSqlForDestructiveDdl,
} from '../../scripts/migrate_reconcile.mjs';

function normalizeParam(val, index) {
  if (val === undefined) {
    throw new TypeError(`D1_TYPE_ERROR: Type 'undefined' not supported for bind parameter at position ${index + 1}`);
  }
  if (val === null) return null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (val instanceof Date) return val.toISOString();
  if (val instanceof ArrayBuffer) return new Uint8Array(val);
  return val;
}

function toPlainObject(row) {
  if (row === null || row === undefined) return null;
  return { ...row };
}

function isRowReturningSql(sql) {
  const trimmed = String(sql).trim();
  return /^(SELECT|PRAGMA|WITH|EXPLAIN)\b/i.test(trimmed) || /\bRETURNING\b/i.test(trimmed);
}

class LocalD1PreparedStatement {
  constructor(d1, sql, params = []) {
    this._d1 = d1;
    this._sql = String(sql);
    this._params = params;
  }

  bind(...values) {
    const normalized = values.map((v, idx) => normalizeParam(v, idx));
    return new LocalD1PreparedStatement(this._d1, this._sql, normalized);
  }

  _executeSync(mode, colName = undefined) {
    this._d1._checkFailure(this._sql, mode);
    const start = performance.now();
    const stmt = this._d1.rawDb.prepare(this._sql);

    if (mode === 'first') {
      const row = stmt.get(...this._params);
      if (row === undefined || row === null) return null;
      const plain = toPlainObject(row);
      if (colName !== undefined) {
        if (!Object.prototype.hasOwnProperty.call(plain, colName)) {
          throw new Error(`D1_COLUMN_NOTFOUND: Column "${colName}" not found in result row.`);
        }
        return plain[colName];
      }
      return plain;
    }

    if (mode === 'raw') {
      const rows = stmt.all(...this._params);
      if (rows.length === 0) return [];
      const columns = Object.keys(rows[0]);
      const matrix = rows.map((r) => columns.map((c) => r[c]));
      if (colName === true) {
        return [columns, ...matrix];
      }
      return matrix;
    }

    if (mode === 'all' || isRowReturningSql(this._sql)) {
      const rows = stmt.all(...this._params).map(toPlainObject);
      const duration = performance.now() - start;
      return {
        results: rows,
        success: true,
        meta: {
          duration,
          changes: mode === 'run' ? rows.length : 0,
          last_row_id: 0,
          changed_db: mode === 'run' && rows.length > 0,
          rows_read: rows.length,
          rows_written: mode === 'run' ? rows.length : 0,
        },
      };
    }

    // Mutating statement without RETURNING
    const info = stmt.run(...this._params);
    const changes = Number(info.changes ?? 0);
    const lastRowId = Number(info.lastInsertRowid ?? 0);
    const duration = performance.now() - start;
    return {
      results: [],
      success: true,
      meta: {
        duration,
        changes,
        last_row_id: lastRowId,
        changed_db: changes > 0,
        rows_read: 0,
        rows_written: changes,
      },
    };
  }

  async first(colName = undefined) {
    return this._executeSync('first', colName);
  }

  async all() {
    return this._executeSync('all');
  }

  async run() {
    return this._executeSync('run');
  }

  async raw({ columnNames = false } = {}) {
    return this._executeSync('raw', columnNames);
  }
}

export class LocalD1Database {
  constructor(rawDb, { foreignKeys = true } = {}) {
    this._rawDb = rawDb;
    this._failureMode = null;
    if (foreignKeys) {
      this._rawDb.exec('PRAGMA foreign_keys = ON;');
    }
  }

  get rawDb() {
    return this._rawDb;
  }

  /**
   * Optional fault injection for testing DB outage fail-closed behavior (e.g. B02).
   * Pass `null`/`false` to clear, `true` or an Error to fail all queries,
   * or a function `(sql, mode) => Error | boolean | void` for selective faults.
   */
  setFailureMode(mode) {
    this._failureMode = mode || null;
  }

  _checkFailure(sql, mode) {
    if (!this._failureMode) return;
    if (typeof this._failureMode === 'function') {
      const res = this._failureMode(sql, mode);
      if (res instanceof Error) throw res;
      if (res === true) throw new Error('D1_ERROR: Simulated database outage');
      return;
    }
    if (this._failureMode instanceof Error) {
      throw this._failureMode;
    }
    throw new Error('D1_ERROR: Simulated database outage');
  }

  prepare(sql) {
    return new LocalD1PreparedStatement(this, sql);
  }

  /**
   * Executes an array of prepared statements inside a single atomic SQLite transaction.
   * No async yields occur between BEGIN IMMEDIATE and COMMIT, guaranteeing deterministic
   * transactional isolation even under concurrent `Promise.all(...)` callers.
   */
  async batch(statements) {
    if (!Array.isArray(statements)) {
      throw new TypeError('D1_ERROR: batch() expects an array of prepared statements.');
    }
    this._checkFailure('BATCH', 'batch');
    if (statements.length === 0) return [];

    const results = [];
    this._rawDb.exec('BEGIN IMMEDIATE;');
    try {
      for (const stmt of statements) {
        if (!(stmt instanceof LocalD1PreparedStatement)) {
          throw new TypeError('D1_ERROR: All items in batch() must be prepared statements.');
        }
        const mode = isRowReturningSql(stmt._sql) ? 'all' : 'run';
        results.push(stmt._executeSync(mode));
      }
      this._rawDb.exec('COMMIT;');
      return results;
    } catch (err) {
      try {
        this._rawDb.exec('ROLLBACK;');
      } catch {
        // ignore if already rolled back
      }
      throw err;
    }
  }

  async exec(sql) {
    this._checkFailure(sql, 'exec');
    const start = performance.now();
    this._rawDb.exec(sql);
    return {
      count: 1,
      duration: performance.now() - start,
    };
  }

  close() {
    this._rawDb.close();
  }
}

export function wrapDatabaseSync(rawDb, options = {}) {
  return new LocalD1Database(rawDb, options);
}

/**
 * Creates a Cloudflare D1-compatible database backed by Node's built-in `node:sqlite`.
 *
 * @param {string | { filename?: string, foreignKeys?: boolean, applyMigrations?: boolean, seedSynthetic?: boolean }} [options]
 * @returns {LocalD1Database}
 */
export function createLocalD1(options = {}) {
  const opts = typeof options === 'string' ? { filename: options } : options;
  const filename = opts.filename ?? ':memory:';
  const foreignKeys = opts.foreignKeys ?? true;

  const rawDb = new DatabaseSync(filename);
  const d1 = new LocalD1Database(rawDb, { foreignKeys });

  if (opts.applyMigrations) {
    applyMigrationsAndBackfill(rawDb);
    if (foreignKeys) {
      rawDb.exec('PRAGMA foreign_keys = ON;');
    }
  }

  if (opts.seedSynthetic) {
    const seedPath = path.join(MIGRATIONS_DIR, 'seed_local_synthetic.sql');
    const seedSql = fs.readFileSync(seedPath, 'utf8');
    scanSqlForDestructiveDdl(seedSql, 'seed_local_synthetic.sql');
    rawDb.exec(seedSql);
  }

  return d1;
}

/**
 * Convenience helper: creates a fresh migrated V12 LocalD1Database with `PRAGMA foreign_keys = ON`.
 */
export function createMigratedD1(options = {}) {
  const opts = typeof options === 'string' ? { filename: options } : options;
  return createLocalD1({
    ...opts,
    foreignKeys: true,
    applyMigrations: true,
    seedSynthetic: Boolean(opts.seedSynthetic || opts.seed),
  });
}
