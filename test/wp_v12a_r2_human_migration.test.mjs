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
  applyMigrationsAndBackfill,
  runPreflightLegacyChecks,
  scanSqlForDestructiveDdl,
} from '../scripts/migrate_reconcile.mjs';
import { createMigratedD1 } from './helpers/local_d1.mjs';
import {
  PLAN_TERMS_V12A,
  MS_PER_DAY,
  normalizeCountryList,
  isTesterRegionCompatible,
  upsertApplication,
  createPlanSnapshot,
  registerConsentedTester,
  updateTesterStatus,
  canFulfillCampaignDemands,
  getPlanAvailability,
  reserveCapacityForOrder,
  commitOrBlockCapacityOnPayment,
  releaseCapacityReservation,
  saveSetupAttestation,
  reviewCampaignSetup,
  startServiceWindow,
  extendServiceWindow,
  assignConsentedTesters,
  withdrawTesterAssignment,
  recordTesterObservation,
  acknowledgeOrResolveFeedback,
  computeTesterContinuityIntervals,
  computeHumanSummaryDTO,
  computeServiceClockDTO,
  evaluateServiceWindowExpiry,
  recordGoogleOutcome,
  openSupportCase,
  replySupportCase,
  requestRetestOrRefund,
  reviewRetestOrRefund,
  generateReportVersionSnapshot,
} from '../src/lib/human_testers_v12a.js';

const ADMIN_ACTOR = { id: 'usr_admin_1', role: 'admin', step_up_verified: true };
const ADMIN_NO_STEPUP = { id: 'usr_admin_1', role: 'admin', step_up_verified: false };
const DEV1_ACTOR = { id: 'usr_dev_1', role: 'customer', email_verified: 1 };
const DEV2_ACTOR = { id: 'usr_dev_2', role: 'customer', email_verified: 1 };

async function seedBaseUsersAndCampaign(d1, {
  campaignId = 'camp_1',
  userId = 'usr_dev_1',
  orderId = 'ord_1',
  planTier = 'standard',
  paid = true,
  targetCountries = ['US', 'KR'],
} = {}) {
  await d1.prepare("INSERT OR IGNORE INTO users (id, email, name, email_verified, role) VALUES ('usr_admin_1', 'admin@example.test', 'Admin One', 1, 'admin')").run();
  await d1.prepare("INSERT OR IGNORE INTO users (id, email, name, email_verified, role) VALUES ('usr_dev_1', 'dev1@example.test', 'Dev One', 1, 'customer')").run();
  await d1.prepare("INSERT OR IGNORE INTO users (id, email, name, email_verified, role) VALUES ('usr_dev_2', 'dev2@example.test', 'Dev Two', 1, 'customer')").run();

  const plan = PLAN_TERMS_V12A[planTier];
  const appRes = await upsertApplication(
    { DB: d1 },
    { id: userId },
    { package_id: `com.example.${campaignId}`, display_name: `App ${campaignId}`, allowed_countries: targetCountries }
  );
  assert.equal(appRes.ok, true);

  const snapRes = await createPlanSnapshot({ DB: d1 }, planTier);
  assert.equal(snapRes.ok, true);

  await d1.prepare(
    `INSERT INTO campaigns (
       id, user_id, application_id, plan_snapshot_id, terms_version,
       app_package, app_name, version_name, version_code, plan_tier, price_usd,
       payment_status, paid_order_id, play_optin_url, target_days, buffer_days,
       target_countries_json, provenance, status, setup_state, delivery_state
     ) VALUES (?, ?, ?, ?, ?, ?, ?, '1.0.0', 1, ?, ?, ?, ?, ?, ?, ?, ?, 'v12_verified', ?, 'missing', 'draft')`
  ).bind(
    campaignId,
    userId,
    appRes.application.id,
    snapRes.snapshot.id,
    plan.terms_version,
    `com.example.${campaignId}`,
    `App ${campaignId}`,
    plan.tier,
    plan.price_usd,
    paid ? 'paid' : 'unpaid',
    paid ? orderId : null,
    `https://play.google.com/apps/testing/com.example.${campaignId}`,
    plan.service_days,
    plan.buffer_days,
    JSON.stringify(targetCountries),
    paid ? 'pending_qa' : 'awaiting_payment'
  ).run();

  await d1.prepare(
    `INSERT INTO payment_orders (
       id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, currency,
       environment, status, lifecycle_state, plan_snapshot_id, terms_version,
       target_testers_snapshot, service_days_snapshot, buffer_days_snapshot, dodo_payment_id, paid_at
     ) VALUES (?, ?, 'dev1@example.test', ?, ?, ?, ?, 'USD', 'test', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    orderId,
    userId,
    campaignId,
    plan.tier,
    plan.price_usd,
    plan.amount_minor,
    paid ? 'paid' : 'pending',
    paid ? 'paid' : 'awaiting_payment',
    snapRes.snapshot.id,
    plan.terms_version,
    plan.target_testers,
    plan.service_days,
    plan.buffer_days,
    paid ? `pay_${orderId}` : null,
    paid ? '2026-11-01T00:00:00.000Z' : null
  ).run();

  if (paid) {
    await d1.prepare(
      `INSERT INTO campaign_entitlements (
         id, campaign_id, user_id, source_type, order_id, plan_tier,
         testers_target, duration_days, buffer_days, plan_snapshot_id, terms_version, status
       ) VALUES (?, ?, ?, 'dodo_paid', ?, ?, ?, ?, ?, ?, ?, 'active')`
    ).bind(
      `ent_${campaignId}`,
      campaignId,
      userId,
      orderId,
      plan.tier,
      plan.target_testers,
      plan.service_days,
      plan.buffer_days,
      snapRes.snapshot.id,
      plan.terms_version
    ).run();
  }

  return { app: appRes.application, snapshot: snapRes.snapshot };
}

async function seedConsentedTesters(env, count, {
  prefix = 't',
  regions = ['US', 'KR'],
  capacityLimit = 3,
  provenance = 'operator_verified',
  deviceClass = 'android_14_midrange',
} = {}) {
  const created = [];
  for (let i = 1; i <= count; i++) {
    const res = await registerConsentedTester(env, ADMIN_ACTOR, {
      id: `tes_${prefix}_${String(i).padStart(3, '0')}`,
      pseudonym_alias: `Tester-${prefix}-${String(i).padStart(2, '0')}`,
      status: 'active',
      consent_state: 'consented',
      consent_version: 'v12a-consent-1',
      consented_at: '2026-10-01T00:00:00.000Z',
      identity_verified: 1,
      identity_dedup_key: `person:${prefix}:${i}`,
      regions,
      device_class: deviceClass,
      capacity_limit: capacityLimit,
      provenance,
    });
    assert.equal(res.ok, true, JSON.stringify(res));
    created.push(res.tester);
  }
  return created;
}

// ============================================================================
// TEST 1: Migration 0003, Preflight Legacy SQL, Interruption Recovery & Constraints
// ============================================================================
test('Rev2-T01: 0003 migration, preflight_legacy.sql anomalies, multi-tenant apps, non-inflation & DB constraints', async () => {
  const m3Path = path.join(MIGRATIONS_DIR, '0003_v12a_rev2_domain_contracts.sql');
  const m3Sql = fs.readFileSync(m3Path, 'utf8');
  assert.equal(scanSqlForDestructiveDdl(m3Sql, '0003_v12a_rev2_domain_contracts.sql'), true);
  assert.ok(MIGRATION_FILES.length >= 3);
  assert.equal(MIGRATION_FILES[2].version, '0003_v12a_rev2_domain_contracts');

  // Build synthetic V11 DB covering EVERY diagnostic check from contracts/preflight_legacy.sql
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(fs.readFileSync(MIGRATION_FILES[0].filePath, 'utf8'));
    db.exec(`
      INSERT INTO users (id, email, name, auth_provider, email_verified, role) VALUES
        ('u1', 'dev1@example.test', 'Dev 1', 'email', 1, 'customer'),
        ('u2', 'dev2@example.test', 'Dev 2', 'email', 1, 'customer');

      -- Same package owned independently by TWO tenants (must NOT fail global uniqueness!)
      INSERT INTO campaigns (id, user_id, app_package, app_name, plan_tier, price_usd, payment_status, status) VALUES
        ('c1', 'u1', 'com.example.shared', 'Tenant 1 Shared', 'standard', 24, 'paid', 'active'),
        ('c2', 'u2', 'com.example.shared', 'Tenant 2 Shared', 'basic', 14, 'unpaid', 'draft'),
        ('c_orphan', 'u_missing', 'com.example.orphan', 'Orphan App', 'basic', 14, 'unpaid', 'draft');

      -- Orders covering: duplicate payment_id, missing_paid_payment_id, mismatched_order_owner, orphan_order_user
      INSERT INTO payment_orders (id, user_id, user_email, campaign_id, plan_tier, amount_usd, dodo_payment_id, status) VALUES
        ('o1', 'u1', 'dev1@example.test', 'c1', 'standard', 24, 'pay_dup_1', 'paid'),
        ('o2', 'u1', 'dev1@example.test', 'c1', 'standard', 24, 'pay_dup_1', 'paid'),
        ('o3_missing_pid', 'u1', 'dev1@example.test', 'c1', 'basic', 14, '', 'paid'),
        ('o4_mismatch', 'u2', 'dev2@example.test', 'c1', 'standard', 24, 'pay_mismatch_1', 'paid'),
        ('o5_orphan', 'u_missing', 'missing@example.test', 'c_missing', 'basic', 14, 'pay_orphan_1', 'paid');

      INSERT INTO daily_checkins (campaign_id, day_number, date_str, testers_active, status) VALUES
        ('c1', 1, '2026-01-01', 15, 'verified'),
        ('c_missing', 1, '2026-01-02', 12, 'verified');

      -- Legacy phantom tester_nodes including duplicate slot group and orphan
      INSERT INTO tester_nodes (campaign_id, slot_index, public_alias, flagship_model, region, android_version, status) VALUES
        ('c1', 1, 'alias1', 'Pixel 8', 'US', '14', 'active'),
        ('c1', 1, 'alias2', 'Galaxy S24', 'EU', '14', 'active'),
        ('c_missing', 1, 'alias3', 'Pixel 7', 'KR', '14', 'active');

      -- Expired running legacy job + orphan job
      INSERT INTO job_queue (campaign_id, app_package, status, leased_until) VALUES
        ('c1', 'com.example.shared', 'running', '2020-01-01 00:00:00'),
        ('c_missing', 'com.example.missing', 'pending', NULL);

      INSERT INTO sessions (token, user_id, expires_at) VALUES
        ('raw_secret_tok_99', 'u_missing', '2027-01-01 00:00:00');
      INSERT INTO api_keys (id, user_id, key_prefix, key_hash) VALUES
        ('k_orp', 'u_missing', 'gt_live_x', 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc');
      INSERT INTO credit_ledger (user_id, order_id, delta, balance_after, reason) VALUES
        ('u1', 'o_missing', 1, 1, 'legacy');
    `);

    // 1. Read-only preflight check catches ALL preflight_legacy.sql anomalies with ZERO PII leakage
    const preflight = runPreflightLegacyChecks(db);
    assert.equal(preflight.read_only, true);
    assert.equal(preflight.has_all_legacy_tables, true);
    assert.equal(preflight.anomalies.duplicate_payment_groups, 1);
    assert.equal(preflight.anomalies.missing_paid_payment_id, 1);
    assert.equal(preflight.anomalies.mismatched_order_owner, 1);
    assert.equal(preflight.anomalies.orphan_order_user, 1);
    assert.equal(preflight.anomalies.orphan_order_campaign, 1);
    assert.equal(preflight.anomalies.orphan_campaign_user, 1);
    assert.equal(preflight.anomalies.orphan_checkin, 1);
    assert.equal(preflight.anomalies.orphan_tester, 1);
    assert.equal(preflight.anomalies.orphan_job, 1);
    assert.equal(preflight.anomalies.orphan_session, 1);
    assert.equal(preflight.anomalies.orphan_key, 1);
    assert.equal(preflight.anomalies.orphan_ledger_order, 1);
    assert.equal(preflight.anomalies.duplicate_campaign_slot_groups, 1);
    assert.equal(preflight.anomalies.expired_running_jobs, 1);
    assert.equal(JSON.stringify(preflight).includes('dev1@example.test'), false);
    assert.equal(JSON.stringify(preflight).includes('raw_secret_tok_99'), false);

    // 2. Simulate crash midway through 0003 migration, then recover cleanly!
    assert.throws(
      () => applyMigrationsAndBackfill(db, { stopAfterMigration3Statement: 18 }),
      /SIMULATED_MIGRATION_INTERRUPTION/
    );

    const report = applyMigrationsAndBackfill(db);
    assert.equal(report.reconciliation_ok, true, JSON.stringify(report, null, 2));
    assert.equal(report.phantom_roster_inflated, false);
    assert.deepEqual(report.foreign_key_violations, []);
    assert.equal(report.schema_migrations.length, MIGRATION_FILES.length);

    // 3. Verify owner-scoped applications created independently for u1 & u2 with same package_id (no forced all-countries)
    const apps = db.prepare('SELECT id, user_id, package_id, all_countries_required FROM applications ORDER BY user_id ASC').all();
    assert.equal(apps.length, 2);
    assert.equal(apps[0].user_id, 'u1');
    assert.equal(apps[0].package_id, 'com.example.shared');
    assert.equal(apps[0].all_countries_required, 0);
    assert.equal(apps[1].user_id, 'u2');
    assert.equal(apps[1].package_id, 'com.example.shared');
    assert.equal(apps[1].all_countries_required, 0);

    // 4. Verify ZERO legacy tester_nodes became real human testers (DATA-04 / INV-05)
    assert.equal(db.prepare('SELECT COUNT(*) AS cnt FROM testers').get().cnt, 0);
    assert.equal(report.legacy_reconciliation_summary.tester_nodes.intentionally_nonmigrated_phantom_node, 3);
    assert.equal(report.legacy_reconciliation_summary.job_queue.quarantined_expired_legacy_lease, 1);

    // 5. Verify mismatched_order_owner quarantined & routed to review_required without deletion
    const mismatchOrd = db.prepare("SELECT lifecycle_state, review_reason FROM payment_orders WHERE id = 'o4_mismatch'").get();
    assert.equal(mismatchOrd.lifecycle_state, 'review_required');
    assert.equal(mismatchOrd.review_reason, 'MISMATCHED_ORDER_OWNER');
    assert.equal(report.quarantined_anomalies.by_code.MISMATCHED_ORDER_OWNER, 1);

    // 6. Rerun idempotency: all 3 migrations report already_applied & zero duplicate rows
    const rerun = applyMigrationsAndBackfill(db);
    assert.equal(rerun.reconciliation_ok, true);
    assert.equal(rerun.migration_steps[0].status, 'already_applied');
    assert.equal(rerun.migration_steps[1].status, 'already_applied');
    assert.equal(rerun.migration_steps[2].status, 'already_applied');
    assert.equal(rerun.backfill_stats.applications_backfilled, 0);
    assert.equal(rerun.backfill_stats.plan_snapshots_backfilled, 0);
    assert.equal(rerun.backfill_stats.legacy_reconciliation_rows_added, 0);
  } finally {
    db.close();
  }

  // 7. Verify DB-level CHECK constraints on 0003 tables via migrated LocalD1
  const d1 = createMigratedD1();
  try {
    await seedBaseUsersAndCampaign(d1);
    // service_windows CHECK: cannot set started_at without setup_ready_at AND recruitment_started_at!
    await assert.rejects(
      d1.prepare(
        `INSERT INTO service_windows (id, campaign_id, attempt_no, plan_tier, service_days, buffer_days, status, started_at)
         VALUES ('sw_bad', 'camp_1', 1, 'standard', 14, 2, 'active', '2026-11-01T00:00:00Z')`
      ).run(),
      /CHECK constraint failed/
    );
    // refund_retest_cases CHECK: cannot set evidence_preserved = 0!
    await assert.rejects(
      d1.prepare(
        `INSERT INTO refund_retest_cases (id, order_id, campaign_id, user_id, case_type, terms_version, reason, evidence_preserved)
         VALUES ('rr_bad', 'ord_1', 'camp_1', 'usr_dev_1', 'refund', 'v12a', 'test', 0)`
      ).run(),
      /CHECK constraint failed/
    );
  } finally {
    d1.close();
  }

  // 8. CLI --preflight-only works cleanly on isolated local file
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gootester-r2-preflight-'));
  try {
    const fileDbPath = path.join(workDir, 'preflight.sqlite');
    const fdb = new DatabaseSync(fileDbPath);
    try {
      fdb.exec(fs.readFileSync(MIGRATION_FILES[0].filePath, 'utf8'));
    } finally {
      fdb.close();
    }
    const cliPath = path.join(REPO_ROOT, 'scripts', 'migrate_reconcile.mjs');
    const out = execFileSync(process.execPath, [cliPath, '--local-sqlite', fileDbPath, '--preflight-only'], {
      encoding: 'utf8',
    });
    const parsed = JSON.parse(out);
    assert.equal(parsed.read_only, true);
    assert.equal(parsed.total_anomaly_signals, 0);
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
});

// ============================================================================
// TEST 2: Capacity Sales Gate, Distinct-Person Limit, Env Guard & Concurrency
// ============================================================================
test('Rev2-T02: Capacity gate blocks sales when roster < target, enforces 1-human=max-1, excludes synthetic in prod & atomic concurrent holds', async () => {
  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: 'test' };
  try {
    await seedBaseUsersAndCampaign(d1, { campaignId: 'camp_a', orderId: 'ord_a', planTier: 'basic', paid: false });

    // Even with 15 legacy tester_nodes rows, verified human supply is STILL 0! (CAM-07)
    for (let i = 1; i <= 15; i++) {
      await d1.prepare(
        `INSERT INTO tester_nodes (campaign_id, slot_index, public_alias, flagship_model, region, android_version, provenance)
         VALUES ('camp_a', ?, ?, 'Pixel 8', 'US', '14', 'legacy_unverified')`
      ).bind(i, `phantom_${i}`).run();
    }

    const emptyAvail = await getPlanAvailability(env);
    assert.equal(emptyAvail.roster_summary.available_humans, 0);
    assert.equal(emptyAvail.plans.basic.purchasable, false);
    assert.equal(emptyAvail.plans.basic.block_reason, 'INSUFFICIENT_VERIFIED_TESTER_CAPACITY');
    assert.equal(emptyAvail.plans.standard.purchasable, false);
    assert.equal(emptyAvail.plans.standard.block_reason, 'INSUFFICIENT_VERIFIED_TESTER_CAPACITY');
    assert.equal(emptyAvail.plans.premium.purchasable, false);
    assert.equal(emptyAvail.plans.premium.block_reason, 'INSUFFICIENT_VERIFIED_TESTER_CAPACITY');
    assert.equal(emptyAvail.plans.basic.price_usd, 6);
    assert.equal(emptyAvail.plans.standard.price_usd, 12);
    assert.equal(emptyAvail.plans.premium.price_usd, 20);

    const blockedHold = await reserveCapacityForOrder(env, {
      order_id: 'ord_a',
      campaign_id: 'camp_a',
      plan_tier: 'basic',
    });
    assert.equal(blockedHold.ok, false);
    assert.equal(blockedHold.status, 409);
    assert.equal(blockedHold.code, 'INSUFFICIENT_VERIFIED_TESTER_CAPACITY');

    // Register 10 distinct real humans each with capacity_limit = 3 (30 slots, ONLY 10 distinct people!)
    await seedConsentedTesters(env, 10, { prefix: 'p', capacityLimit: 3, provenance: 'operator_verified' });

    // Duplicate real identity fingerprint rejected (INV-05, CAM-10)
    const dupIdent = await registerConsentedTester(env, ADMIN_ACTOR, {
      pseudonym_alias: 'SecondAccountSamePerson',
      consent_version: 'v12a-consent-1',
      identity_dedup_key: 'person:p:1',
      regions: ['US'],
    });
    assert.equal(dupIdent.ok, false);
    assert.equal(dupIdent.status, 409);
    assert.equal(dupIdent.code, 'DUPLICATE_TESTER_IDENTITY');

    // INV-11: Reject password/email in tester registration
    const badPii = await registerConsentedTester(env, ADMIN_ACTOR, {
      pseudonym_alias: 'realperson@example.test',
      consent_version: 'v12a-consent-1',
      regions: ['US'],
    });
    assert.equal(badPii.ok, false);
    assert.equal(badPii.code, 'INVALID_PSEUDONYM_ALIAS');

    // 10 distinct humans CANNOT fulfill basic (12), even though total_remaining_slots = 30!
    const tenAvail = await getPlanAvailability(env);
    assert.equal(tenAvail.roster_summary.distinct_available_humans, 10);
    assert.equal(tenAvail.roster_summary.total_remaining_slots, 30);
    assert.equal(tenAvail.roster_summary.available_humans, 10);
    assert.equal(tenAvail.plans.basic.purchasable, false);
    assert.equal(tenAvail.plans.basic.block_reason, 'INSUFFICIENT_VERIFIED_TESTER_CAPACITY');

    // Add 2 synthetic_local_test testers: visible in APP_ENV='test' (12 total), EXCLUDED in APP_ENV='production' (10 total)!
    await seedConsentedTesters(env, 2, { prefix: 'syn', capacityLimit: 1, provenance: 'synthetic_local_test' });
    const testEnvAvail = await getPlanAvailability({ DB: d1, APP_ENV: 'test' });
    const prodEnvAvail = await getPlanAvailability({ DB: d1, APP_ENV: 'production' });
    assert.equal(testEnvAvail.plans.basic.purchasable, true);
    assert.equal(testEnvAvail.plans.standard.purchasable, false);
    assert.equal(prodEnvAvail.roster_summary.available_humans, 10);
    assert.equal(prodEnvAvail.plans.basic.purchasable, false);
    assert.equal(prodEnvAvail.plans.basic.block_reason, 'INSUFFICIENT_VERIFIED_TESTER_CAPACITY');

    // OPS-02: Explicit sales_capacity_enabled=false kill-switch blocks ALL sales
    await d1.prepare("INSERT OR REPLACE INTO system_settings (key, value) VALUES ('sales_capacity_enabled', 'false')").run();
    const pausedAvail = await getPlanAvailability(env);
    assert.equal(pausedAvail.sales_enabled, false);
    assert.equal(pausedAvail.plans.basic.purchasable, false);
    assert.equal(pausedAvail.plans.basic.block_reason, 'SALES_CAPACITY_PAUSED');
    const pausedHold = await reserveCapacityForOrder(env, { order_id: 'ord_a', campaign_id: 'camp_a', plan_tier: 'basic' });
    assert.equal(pausedHold.ok, false);
    assert.equal(pausedHold.code, 'SALES_CAPACITY_PAUSED');
    await d1.prepare("DELETE FROM system_settings WHERE key = 'sales_capacity_enabled'").run();

    // Concurrency test (CAM-09): Reduce capacity_limit to 1 on all 12 testers -> 12 total slots
    await d1.prepare('UPDATE testers SET capacity_limit = 1').run();
    for (let i = 1; i <= 5; i++) {
      await seedBaseUsersAndCampaign(d1, {
        campaignId: `camp_race_${i}`,
        orderId: `ord_race_${i}`,
        planTier: 'basic',
        paid: false,
      });
    }
    const baseMs = Date.parse('2026-11-10T00:00:00.000Z');
    const raceResults = await Promise.all(
      [1, 2, 3, 4, 5].map((i) =>
        reserveCapacityForOrder(env, {
          order_id: `ord_race_${i}`,
          campaign_id: `camp_race_${i}`,
          plan_tier: 'basic',
          ttl_ms: 60_000,
          nowMs: baseMs,
        })
      )
    );
    const winners = raceResults.filter((r) => r.ok);
    const losers = raceResults.filter((r) => !r.ok);
    assert.equal(winners.length, 1, 'Exactly ONE concurrent reservation may win limited capacity');
    assert.equal(losers.length, 4);
    for (const l of losers) {
      assert.equal(l.code, 'INSUFFICIENT_VERIFIED_TESTER_CAPACITY');
    }

    // After hold expires (+61s), capacity is freed automatically for a new order!
    const afterExpiry = await reserveCapacityForOrder(env, {
      order_id: 'ord_a',
      campaign_id: 'camp_a',
      plan_tier: 'basic',
      ttl_ms: 60_000,
      nowMs: baseMs + 61_000,
    });
    assert.equal(afterExpiry.ok, true);
    assert.equal(afterExpiry.reservation.status, 'held');

    // Releasing an unpaid hold frees capacity cleanly
    const relRes = await releaseCapacityReservation(env, 'ord_a', 'CHECKOUT_CANCELED', { nowMs: baseMs + 62_000 });
    assert.equal(relRes.ok, true);
    assert.equal(relRes.reservation.status, 'released');
  } finally {
    d1.close();
  }
});

// ============================================================================
// TEST 3: Post-Payment Capacity Shortfall Keeps Paid Order Intact (INV-03/05)
// ============================================================================
test('Rev2-T03: Capacity shortfall after payment marks blocked_shortfall while preserving paid order & entitlement', async () => {
  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: 'test' };
  const t0 = Date.parse('2026-11-10T10:00:00.000Z');
  try {
    await seedBaseUsersAndCampaign(d1, { campaignId: 'camp_sf', orderId: 'ord_sf', planTier: 'basic', paid: true });
    await seedConsentedTesters(env, 12, { prefix: 'sf', regions: ['US'], capacityLimit: 1 });

    // Hold capacity at checkout
    const hold = await reserveCapacityForOrder(env, {
      order_id: 'ord_sf',
      campaign_id: 'camp_sf',
      plan_tier: 'basic',
      target_countries: ['US'],
      nowMs: t0,
    });
    assert.equal(hold.ok, true);
    assert.equal(hold.reservation.status, 'held');

    // 3 testers withdraw before payment settlement completes -> supply drops from 12 to 9!
    for (let i = 1; i <= 3; i++) {
      const upd = await updateTesterStatus(env, ADMIN_ACTOR, `tes_sf_00${i}`, {
        status: 'withdrawn',
        reason: 'Tester withdrew availability',
      });
      assert.equal(upd.ok, true);
    }

    // Payment clears -> commitOrBlockCapacityOnPayment detects shortfall!
    const commitRes = await commitOrBlockCapacityOnPayment(env, {
      order_id: 'ord_sf',
      campaign_id: 'camp_sf',
      plan_tier: 'basic',
      target_countries: ['US'],
      nowMs: t0 + 5_000,
    });
    assert.equal(commitRes.ok, true);
    assert.equal(commitRes.reservation_status, 'blocked_shortfall');
    assert.equal(commitRes.fulfillment_state, 'blocked_shortfall');
    assert.equal(commitRes.delivery_state, 'blocked_capacity');
    assert.equal(commitRes.paid_order_intact, true);
    assert.equal(commitRes.shortfall_count, 3);
    assert.ok(commitRes.support_case_id);

    // Paid order & entitlement MUST remain intact (INV-03)!
    const orderRow = await d1.prepare("SELECT status, lifecycle_state, fulfillment_state FROM payment_orders WHERE id = 'ord_sf'").first();
    assert.equal(orderRow.status, 'paid');
    assert.equal(orderRow.lifecycle_state, 'paid');
    assert.equal(orderRow.fulfillment_state, 'blocked_shortfall');
    const entRow = await d1.prepare("SELECT status FROM campaign_entitlements WHERE campaign_id = 'camp_sf'").first();
    assert.equal(entRow.status, 'active');

    // ZERO phantom assignments created!
    const asgCount = await d1.prepare("SELECT COUNT(*) AS cnt FROM tester_assignments WHERE campaign_id = 'camp_sf'").first('cnt');
    assert.equal(asgCount, 0);

    // High-priority capacity_shortfall support case created
    const supCase = await d1.prepare('SELECT category, priority, status FROM support_cases WHERE id = ?').bind(commitRes.support_case_id).first();
    assert.equal(supCase.category, 'capacity_shortfall');
    assert.equal(supCase.priority, 'high');
    assert.equal(supCase.status, 'open');

    // Operator recruits 3 new real consented testers -> re-evaluating commits capacity cleanly!
    await seedConsentedTesters(env, 3, { prefix: 'sf_new', regions: ['US'], capacityLimit: 1 });
    const resolved = await commitOrBlockCapacityOnPayment(env, {
      order_id: 'ord_sf',
      campaign_id: 'camp_sf',
      plan_tier: 'basic',
      target_countries: ['US'],
      nowMs: t0 + 60_000,
    });
    assert.equal(resolved.ok, true);
    assert.equal(resolved.reservation_status, 'committed');
    assert.equal(resolved.fulfillment_state, 'fulfilled');
    assert.equal(resolved.shortfall_count, 0);
  } finally {
    d1.close();
  }
});

// ============================================================================
// TEST 4: Region Compatibility Without Forced "All Countries"
// ============================================================================
test('Rev2-T04: Developer-selected target countries enforced on availability & tester assignment (no forced all-countries)', async () => {
  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: 'test' };
  try {
    await seedBaseUsersAndCampaign(d1, {
      campaignId: 'camp_kr',
      orderId: 'ord_kr',
      planTier: 'basic',
      paid: true,
      targetCountries: ['KR', 'JP'],
    });

    // Save setup attestation with ONLY KR and JP (NOT all countries!)
    const attRes = await saveSetupAttestation(env, DEV1_ACTOR, 'camp_kr', {
      group_confirmed: true,
      target_countries: ['KR', 'JP'],
      play_optin_url: 'https://play.google.com/apps/testing/com.example.camp_kr',
    });
    assert.equal(attRes.ok, true);
    assert.deepEqual(attRes.target_countries, ['JP', 'KR']);
    assert.equal(attRes.all_countries_required, false);
    assert.equal(attRes.service_window_started, false);

    // Seed 2 US-only testers and 2 KR-compatible testers
    await seedConsentedTesters(env, 2, { prefix: 'usonly', regions: ['US', 'CA'] });
    await seedConsentedTesters(env, 2, { prefix: 'krcompat', regions: ['KR', 'US'] });

    // Region compatibility pure helper checks
    assert.equal(isTesterRegionCompatible(['US', 'CA'], ['KR', 'JP']).compatible, false);
    assert.equal(isTesterRegionCompatible(['KR', 'US'], ['KR', 'JP']).compatible, true);
    assert.equal(isTesterRegionCompatible(['KR', 'US'], ['KR', 'JP']).matched_region, 'KR');
    assert.equal(normalizeCountryList(['INVALID_999']).ok, false);

    // Explicitly assigning a US-only tester to KR/JP app MUST fail with 422 TESTER_REGION_INCOMPATIBLE!
    const badAssign = await assignConsentedTesters(env, ADMIN_ACTOR, 'camp_kr', {
      tester_ids: ['tes_usonly_001'],
    });
    assert.equal(badAssign.ok, false);
    assert.equal(badAssign.status, 422);
    assert.equal(badAssign.code, 'TESTER_REGION_INCOMPATIBLE');

    // Auto-assigning 2 testers selects ONLY the 2 KR-compatible testers!
    const goodAssign = await assignConsentedTesters(env, ADMIN_ACTOR, 'camp_kr', { count: 2 });
    assert.equal(goodAssign.ok, true);
    assert.equal(goodAssign.assignments.length, 2);
    for (const a of goodAssign.assignments) {
      assert.ok(a.tester_id.startsWith('tes_krcompat_'));
      assert.equal(a.matched_region, 'KR');
    }

    // Filtered availability reflects only KR-compatible supply (2 total, 2 assigned with cap 3 -> 2 available)
    const krAvail = await getPlanAvailability(env, { target_countries: ['KR'] });
    assert.equal(krAvail.roster_summary.verified_active_testers, 2);
  } finally {
    d1.close();
  }
});

// ============================================================================
// TEST 5: Continuity Reset on Opt-Out, Replacement Non-Inheritance, Gaps & Clock Separation
// ============================================================================
test('Rev2-T05: Service clock starts only after setup+recruitment; opt-out breaks continuity; replacement starts day 0; gaps stay unknown (INV-06)', async () => {
  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: 'test' };
  const day0 = Date.parse('2026-11-01T00:00:00.000Z');
  const day = (n) => new Date(day0 + n * MS_PER_DAY).toISOString();

  try {
    await seedBaseUsersAndCampaign(d1, {
      campaignId: 'camp_cont',
      orderId: 'ord_cont',
      planTier: 'standard',
      paid: true,
      targetCountries: ['US'],
    });
    await seedConsentedTesters(env, 5, { prefix: 'c', regions: ['US'] });

    // Before setup ready & recruitment start: service clock is NOT started (never starts at checkout!)
    const preClock = await computeServiceClockDTO(env, 'camp_cont', { nowMs: day0 });
    assert.equal(preClock.service_clock.started_at, null);
    assert.equal(preClock.service_clock.elapsed_days, null);
    assert.equal(preClock.google_clock.state, 'not_reported');
    assert.equal(preClock.google_clock.derived_from_service_clock, false);

    // Cannot start service window before setup is ready_for_recruitment
    const earlyStart = await startServiceWindow(env, ADMIN_ACTOR, 'camp_cont', {
      recruitment_started_at: day(0),
      nowMs: day0,
    });
    assert.equal(earlyStart.ok, false);
    assert.equal(earlyStart.code, 'SETUP_NOT_READY');

    // Attest setup & operator approve setup
    assert.equal((await saveSetupAttestation(env, DEV1_ACTOR, 'camp_cont', { group_confirmed: true, target_countries: ['US'] })).ok, true);
    assert.equal((await reviewCampaignSetup(env, ADMIN_ACTOR, 'camp_cont', { decision: 'ready_for_recruitment', reason: 'Prerequisites verified', auto_orchestrate: false })).ok, true);

    // Assign Testers 1, 2, 4 (leaving Tester 3 for replacement)
    const assigned = await assignConsentedTesters(env, ADMIN_ACTOR, 'camp_cont', {
      tester_ids: ['tes_c_001', 'tes_c_002', 'tes_c_004'],
      nowMs: day0,
    });
    assert.equal(assigned.ok, true);
    const [asg1, asg2, asg4] = assigned.assignments;

    // Duplicate assignment of same real person rejected (CAM-08 / INV-05)
    const dupAsg = await assignConsentedTesters(env, ADMIN_ACTOR, 'camp_cont', {
      tester_ids: ['tes_c_001'],
      nowMs: day0,
    });
    assert.equal(dupAsg.ok, false);
    assert.equal(dupAsg.status, 409);
    assert.equal(dupAsg.code, 'DUPLICATE_TESTER_ASSIGNMENT');

    // Start service window after setup ready + recruitment start
    const winRes = await startServiceWindow(env, ADMIN_ACTOR, 'camp_cont', {
      recruitment_started_at: day(0),
      nowMs: day0,
    });
    assert.equal(winRes.ok, true);
    assert.equal(winRes.service_window.started_at, day(0));
    assert.equal(winRes.service_window.service_end_at, day(14));
    assert.equal(winRes.service_window.buffer_end_at, day(16)); // standard = 14d + 2d buffer

    // --- Scenario A (CAM-11): Tester 1 opts in Day 0..5, opts out Day 5, rejoins Day 6..8 ---
    for (const d of [0, 1, 2, 3, 4, 5]) {
      assert.equal((await recordTesterObservation(env, ADMIN_ACTOR, {
        assignment_id: asg1.id,
        event_type: 'opt_in',
        observed_at: day(d),
        source: 'play_console_export',
        verification_state: 'verified_source',
        evidence_ref: `export_day_${d}`,
        nowMs: day0 + d * MS_PER_DAY,
      })).ok, true);
    }
    assert.equal((await recordTesterObservation(env, ADMIN_ACTOR, {
      assignment_id: asg1.id,
      event_type: 'opt_out',
      observed_at: new Date(day0 + 5 * MS_PER_DAY + 3600_000).toISOString(),
      source: 'play_console_export',
      verification_state: 'verified_source',
      evidence_ref: 'export_optout_5',
      nowMs: day0 + 5 * MS_PER_DAY + 3600_000,
    })).ok, true);
    for (const d of [6, 7, 8]) {
      assert.equal((await recordTesterObservation(env, ADMIN_ACTOR, {
        assignment_id: asg1.id,
        event_type: 'opt_in',
        observed_at: day(d),
        source: 'play_console_export',
        verification_state: 'verified_source',
        evidence_ref: `export_rejoin_${d}`,
        nowMs: day0 + d * MS_PER_DAY,
      })).ok, true);
    }

    // --- Scenario B (CAM-12): Tester 2 opts in Day 0..5, withdraws Day 5; Replacement Tester 3 starts Day 6 ---
    for (const d of [0, 2, 4, 5]) {
      assert.equal((await recordTesterObservation(env, ADMIN_ACTOR, {
        assignment_id: asg2.id,
        event_type: 'opt_in',
        observed_at: day(d),
        source: 'operator_observed',
        verification_state: 'reviewed',
        nowMs: day0 + d * MS_PER_DAY,
      })).ok, true);
    }
    const wdRes = await withdrawTesterAssignment(env, ADMIN_ACTOR, asg2.id, {
      reason: 'Tester 2 unavailable',
      nowMs: day0 + 5 * MS_PER_DAY + 1000,
    });
    assert.equal(wdRes.ok, true);

    const replRes = await assignConsentedTesters(env, ADMIN_ACTOR, 'camp_cont', {
      tester_ids: ['tes_c_003'],
      replaced_assignment_id: asg2.id,
      nowMs: day0 + 6 * MS_PER_DAY,
    });
    assert.equal(replRes.ok, true);
    assert.equal(replRes.inherited_continuity_days, 0);
    const asg3 = replRes.assignments[0];
    assert.equal(asg3.replaced_assignment_id, asg2.id);

    assert.equal((await recordTesterObservation(env, ADMIN_ACTOR, {
      assignment_id: asg3.id,
      event_type: 'opt_in',
      observed_at: day(8),
      source: 'operator_observed',
      verification_state: 'reviewed',
      nowMs: day0 + 8 * MS_PER_DAY,
    })).ok, true);

    // --- Scenario C (CAM-13): Tester 4 opts in Day 0 ONLY, zero observations for 8 days (> 48h gap!) ---
    assert.equal((await recordTesterObservation(env, ADMIN_ACTOR, {
      assignment_id: asg4.id,
      event_type: 'opt_in',
      observed_at: day(0),
      source: 'play_console_export',
      verification_state: 'verified_source',
      evidence_ref: 'export_t4_d0',
      nowMs: day0,
    })).ok, true);

    // Evaluate HumanSummaryDTO at Day 8!
    const summaryDay8 = await computeHumanSummaryDTO(env, 'camp_cont', { nowMs: day0 + 8 * MS_PER_DAY });
    assert.equal(summaryDay8.ok, true);
    assert.equal(summaryDay8.target_count, 15);
    assert.equal(summaryDay8.assigned_count, 3); // asg1, asg3, asg4 (asg2 withdrawn!)
    assert.equal(summaryDay8.reported_opt_in_count, 3);
    assert.equal(summaryDay8.verified_source_count, 1); // ONLY asg1 has gap-free verified_source; asg4 has 8-day gap!
    assert.equal(summaryDay8.opted_out_or_withdrawn_count, 1); // asg2
    assert.equal(summaryDay8.continuity_gaps_count, 1); // asg4
    assert.equal(summaryDay8.missing_evidence_reason, 'OBSERVATION_GAP_DETECTED');
    assert.equal(summaryDay8.google_eligibility_inferred, false);

    // Check Tester 1: prior 5-day interval broken, current unbroken interval is strictly 2 days (NOT 5+2=7!)
    const t1 = summaryDay8.tester_intervals.find((x) => x.assignment_id === asg1.id);
    assert.equal(t1.prior_interval_broken, true);
    assert.equal(t1.opt_out_count, 1);
    assert.equal(t1.closed_intervals_count, 1);
    assert.ok(t1.closed_intervals[0].duration_days >= 5 && t1.closed_intervals[0].duration_days < 5.1);
    assert.equal(t1.current_interval_observed_days, 2);
    assert.equal(t1.continuous_verified_days, 2);

    // Check Replacement Tester 3: starts at day 0 (ZERO inherited days from Tester 2!)
    const t3 = summaryDay8.tester_intervals.find((x) => x.assignment_id === asg3.id);
    assert.equal(t3.replaced_assignment_id, asg2.id);
    assert.equal(t3.prior_interval_broken, false);
    assert.equal(t3.current_interval_observed_days, 0);
    assert.equal(t3.current_interval_elapsed_days, 0);

    // Check Tester 4: 8-day unobserved gap detected, continuous_verified_days is NULL (NOT 8!)
    const t4 = summaryDay8.tester_intervals.find((x) => x.assignment_id === asg4.id);
    assert.equal(t4.evidence_gap_detected, true);
    assert.equal(t4.continuity_state, 'gap_unknown');
    assert.equal(t4.continuous_verified_days, null);
    assert.equal(t4.current_interval_observed_days, 0);

    // Direct pure unit check for computeTesterContinuityIntervals with internal gap (Day 0 -> Day 6)
    const internalGap = computeTesterContinuityIntervals(
      [
        { id: 'e1', event_type: 'opt_in', observed_at: day(0), verification_state: 'verified_source', provenance: 'play_console_export' },
        { id: 'e2', event_type: 'opt_in', observed_at: day(6), verification_state: 'verified_source', provenance: 'play_console_export' },
      ],
      day0 + 6 * MS_PER_DAY
    );
    assert.equal(internalGap.evidence_gap_detected, true);
    assert.equal(internalGap.continuity_state, 'gap_unknown');
    assert.equal(internalGap.continuous_verified_days, null);

    // --- Scenario D (CAM-14): Advance to Day 15 -> service window elapsed, review required, Google clock still independent! ---
    const clockDay15 = await computeServiceClockDTO(env, 'camp_cont', { nowMs: day0 + 15 * MS_PER_DAY });
    assert.equal(clockDay15.service_clock.elapsed_days, 15);
    assert.equal(clockDay15.service_clock.window_elapsed, true);
    assert.equal(clockDay15.service_clock.delivery_review_required, true);
    assert.equal(clockDay15.google_clock.state, 'not_reported');
    assert.equal(clockDay15.google_clock.derived_from_service_clock, false);

    // Audited extension adds +3 days cleanly
    const extRes = await extendServiceWindow(env, ADMIN_ACTOR, winRes.service_window.id, {
      added_days: 3,
      reason: 'Buffer extension due to tester replacement',
      nowMs: day0 + 15 * MS_PER_DAY,
    });
    assert.equal(extRes.ok, true);
    assert.equal(extRes.service_window.service_end_at, day(17));
    assert.equal(extRes.service_window.buffer_end_at, day(19));

    // At Day 18 (past extended window), evaluateServiceWindowExpiry moves to review_required (NEVER Google approved!)
    const expRes = await evaluateServiceWindowExpiry(env, 'camp_cont', { nowMs: day0 + 18 * MS_PER_DAY });
    assert.equal(expRes.ok, true);
    assert.equal(expRes.transitioned, true);
    assert.equal(expRes.delivery_state, 'review_required');
    assert.equal(expRes.google_clock.state, 'not_reported');
  } finally {
    d1.close();
  }
});

// ============================================================================
// TEST 6: Feedback, Immutable Report Versions, Google Outcomes, Support & Refund/Retest
// ============================================================================
test('Rev2-T06: Feedback & report versioning, independent Google rejection -> support -> retest & idempotent refund preserving evidence', async () => {
  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: 'test' };
  const t0 = Date.parse('2026-11-01T00:00:00.000Z');
  try {
    await seedBaseUsersAndCampaign(d1, {
      campaignId: 'camp_sup',
      orderId: 'ord_sup',
      planTier: 'basic',
      paid: true,
      targetCountries: ['US'],
    });
    await seedConsentedTesters(env, 12, { prefix: 'sr', regions: ['US'] });

    // Create two immutable releases (v1.0.0 & v1.0.1)
    await d1.prepare(
      `INSERT INTO app_releases (id, campaign_id, app_package, version_name, version_code)
       VALUES ('rel_100', 'camp_sup', 'com.example.camp_sup', '1.0.0', 100),
              ('rel_101', 'camp_sup', 'com.example.camp_sup', '1.0.1', 101)`
    ).run();

    assert.equal((await saveSetupAttestation(env, DEV1_ACTOR, 'camp_sup', { group_confirmed: true, target_countries: ['US'] })).ok, true);
    assert.equal((await reviewCampaignSetup(env, ADMIN_ACTOR, 'camp_sup', { decision: 'ready_for_recruitment', auto_orchestrate: false })).ok, true);
    const asgRes = await assignConsentedTesters(env, ADMIN_ACTOR, 'camp_sup', { count: 1, nowMs: t0 });
    const asg = asgRes.assignments[0];

    // Record real structured feedback bound to rel_100
    const fbObs = await recordTesterObservation(env, ADMIN_ACTOR, {
      assignment_id: asg.id,
      event_type: 'feedback',
      release_id: 'rel_100',
      observed_at: new Date(t0 + MS_PER_DAY).toISOString(),
      source: 'operator_observed',
      verification_state: 'reviewed',
      feedback: {
        task_attempted: 'Open settings screen',
        severity: 'medium',
        content: 'Settings toggle clips on narrow portrait display.',
      },
      nowMs: t0 + MS_PER_DAY,
    });
    assert.equal(fbObs.ok, true);
    assert.ok(fbObs.feedback.id);

    // Report version 1 snapshot
    const rep1 = await generateReportVersionSnapshot(env, DEV1_ACTOR, 'camp_sup', { nowMs: t0 + MS_PER_DAY });
    assert.equal(rep1.ok, true);
    assert.equal(rep1.report.version, 1);

    // Developer acknowledges & records fix on rel_101 without altering tester's original content (CAM-16)
    const ackRes = await acknowledgeOrResolveFeedback(env, DEV1_ACTOR, fbObs.feedback.id, {
      issue_status: 'fixed',
      fix_release_id: 'rel_101',
      developer_note: 'Adjusted flex wrap in v1.0.1',
    });
    assert.equal(ackRes.ok, true);
    assert.equal(ackRes.feedback.content, 'Settings toggle clips on narrow portrait display.');
    assert.equal(ackRes.feedback.fix_release_id, 'rel_101');

    // Report version 2 snapshot keeps version 1 intact (CAM-17)
    const rep2 = await generateReportVersionSnapshot(env, DEV1_ACTOR, 'camp_sup', { nowMs: t0 + 2 * MS_PER_DAY });
    assert.equal(rep2.ok, true);
    assert.equal(rep2.report.version, 2);
    assert.equal(rep2.report.sections.issues_and_developer_changes[0].fixed_version, '1.0.1 (101)');
    const repCount = await d1.prepare("SELECT COUNT(*) AS cnt FROM report_versions WHERE campaign_id = 'camp_sup'").first('cnt');
    assert.equal(repCount, 2);

    // Customer cannot self-verify Google outcome (403), CAN record reported_rejected -> opens support case (CAM-19)
    const badGout = await recordGoogleOutcome(env, DEV1_ACTOR, 'camp_sup', {
      state: 'verified_approved',
      observed_at: new Date(t0 + 15 * MS_PER_DAY).toISOString(),
    });
    assert.equal(badGout.ok, false);
    assert.equal(badGout.status, 403);

    const rejOut = await recordGoogleOutcome(env, DEV1_ACTOR, 'camp_sup', {
      state: 'reported_rejected',
      source: 'customer_reported',
      reported_consecutive_days: 14,
      observed_at: new Date(t0 + 15 * MS_PER_DAY).toISOString(),
      notes: 'Google Play requested additional testing engagement.',
      nowMs: t0 + 15 * MS_PER_DAY,
    });
    assert.equal(rejOut.ok, true);
    assert.ok(rejOut.support_case.id);
    assert.equal(rejOut.support_case.category, 'google_rejection');

    // Tenant isolation on support cases (INV-01)
    const foreignReply = await replySupportCase(env, DEV2_ACTOR, rejOut.support_case.id, { body: 'Intrusion' });
    assert.equal(foreignReply.ok, false);
    assert.equal(foreignReply.status, 403);

    const ownerReply = await replySupportCase(env, DEV1_ACTOR, rejOut.support_case.id, { body: 'Please schedule a retest.' });
    assert.equal(ownerReply.ok, true);
    const opReply = await replySupportCase(env, ADMIN_ACTOR, rejOut.support_case.id, {
      body: 'Internal review note',
      internal_only: true,
    });
    assert.equal(opReply.ok, true);
    assert.equal(opReply.message.internal_only, 1);

    // --- Retest workflow (CAM-20): requested -> approve -> schedule (attempt 2, NO second order) -> start -> complete ---
    const retestReq = await requestRetestOrRefund(env, DEV1_ACTOR, {
      order_id: 'ord_sup',
      campaign_id: 'camp_sup',
      case_type: 'retest',
      reason: 'Google requested more testing after v1.0.1 fix',
      idempotency_key: 'idem_retest_1',
    });
    assert.equal(retestReq.ok, true);
    assert.equal(retestReq.case.status, 'requested');

    // Start attempt 1 first so scheduled retest becomes attempt 2
    assert.equal((await startServiceWindow(env, ADMIN_ACTOR, 'camp_sup', {
      attempt_no: 1,
      recruitment_started_at: new Date(t0).toISOString(),
      nowMs: t0,
    })).ok, true);

    assert.equal((await reviewRetestOrRefund(env, ADMIN_ACTOR, retestReq.case.id, { action: 'approve', decision_note: 'Approved under terms' })).case.status, 'approved');
    const sched = await reviewRetestOrRefund(env, ADMIN_ACTOR, retestReq.case.id, { action: 'schedule', decision_note: 'Scheduled attempt 2' });
    assert.equal(sched.ok, true);
    assert.equal(sched.case.status, 'scheduled');
    assert.ok(sched.case.linked_service_window_id);

    // Cannot transition retest to ongoing before linked attempt 2 service window actually starts!
    const prematureStart = await reviewRetestOrRefund(env, ADMIN_ACTOR, retestReq.case.id, { action: 'start' });
    assert.equal(prematureStart.ok, false);
    assert.equal(prematureStart.code, 'SERVICE_WINDOW_NOT_STARTED');

    // Assign tester to attempt 2 & start attempt 2 window -> now retest start & complete succeed!
    assert.equal((await assignConsentedTesters(env, ADMIN_ACTOR, 'camp_sup', { count: 1, attempt_no: 2 })).ok, true);
    assert.equal((await startServiceWindow(env, ADMIN_ACTOR, 'camp_sup', {
      attempt_no: 2,
      recruitment_started_at: new Date(t0 + 16 * MS_PER_DAY).toISOString(),
      nowMs: t0 + 16 * MS_PER_DAY,
    })).ok, true);
    assert.equal((await reviewRetestOrRefund(env, ADMIN_ACTOR, retestReq.case.id, { action: 'start' })).case.status, 'ongoing');
    assert.equal((await reviewRetestOrRefund(env, ADMIN_ACTOR, retestReq.case.id, { action: 'complete' })).case.status, 'completed');

    // Still ONLY 1 payment order (no fake second charge for retest!)
    assert.equal(await d1.prepare("SELECT COUNT(*) AS cnt FROM payment_orders WHERE campaign_id = 'camp_sup'").first('cnt'), 1);

    // --- Refund workflow (PAY-24, PAY-25, PAY-26): idempotency, step-up guard, legal state transitions & evidence preservation ---
    const refReq1 = await requestRetestOrRefund(env, DEV1_ACTOR, {
      order_id: 'ord_sup',
      campaign_id: 'camp_sup',
      case_type: 'refund',
      requested_amount_minor: 300,
      reason: 'Partial refund request under approved policy',
      idempotency_key: 'idem_refund_1',
    });
    assert.equal(refReq1.ok, true);
    // Same idempotency_key + same payload -> idempotent replay
    const refReplay = await requestRetestOrRefund(env, DEV1_ACTOR, {
      order_id: 'ord_sup',
      campaign_id: 'camp_sup',
      case_type: 'refund',
      requested_amount_minor: 300,
      reason: 'Partial refund request under approved policy',
      idempotency_key: 'idem_refund_1',
    });
    assert.equal(refReplay.ok, true);
    assert.equal(refReplay.idempotent_replay, true);
    assert.equal(refReplay.case.id, refReq1.case.id);
    // Same idempotency_key + changed amount -> 409 IDEMPOTENCY_CONFLICT
    const refConflict = await requestRetestOrRefund(env, DEV1_ACTOR, {
      order_id: 'ord_sup',
      campaign_id: 'camp_sup',
      case_type: 'refund',
      requested_amount_minor: 600,
      reason: 'Changed amount',
      idempotency_key: 'idem_refund_1',
    });
    assert.equal(refConflict.ok, false);
    assert.equal(refConflict.status, 409);
    assert.equal(refConflict.code, 'IDEMPOTENCY_CONFLICT');

    // Illegal transition requested -> confirm_partial (skipping approve + execute) blocked!
    const illegalRefund = await reviewRetestOrRefund(env, ADMIN_ACTOR, refReq1.case.id, {
      action: 'confirm_partial',
      provider_refund_id: 'dodo_ref_illegal',
    });
    assert.equal(illegalRefund.ok, false);
    assert.equal(illegalRefund.status, 409);
    assert.equal(illegalRefund.code, 'INVALID_STATE_TRANSITION');

    // Step-up check blocks approval without step_up_verified
    const noStepUp = await reviewRetestOrRefund(
      env,
      ADMIN_NO_STEPUP,
      refReq1.case.id,
      { action: 'approve', approved_amount_minor: 300 },
      { requireStepUp: true }
    );
    assert.equal(noStepUp.ok, false);
    assert.equal(noStepUp.status, 403);
    assert.equal(noStepUp.code, 'ADMIN_STEP_UP_REQUIRED');

    // Legal refund progression: approve -> execute (refund_pending) -> confirm_partial (partially_refunded)
    assert.equal((await reviewRetestOrRefund(env, ADMIN_ACTOR, refReq1.case.id, { action: 'approve', approved_amount_minor: 300 }, { requireStepUp: true })).case.status, 'approved');
    const execRes = await reviewRetestOrRefund(env, ADMIN_ACTOR, refReq1.case.id, { action: 'execute' }, { requireStepUp: true });
    assert.equal(execRes.case.status, 'refund_pending'); // PAY-24: pending until provider confirms!
    const confRes = await reviewRetestOrRefund(env, ADMIN_ACTOR, refReq1.case.id, {
      action: 'confirm_partial',
      provider_refund_id: 'dodo_ref_unique_001',
    });
    assert.equal(confRes.ok, true);
    assert.equal(confRes.case.status, 'partially_refunded');
    assert.equal(confRes.evidence_preserved, true);

    // Order & entitlement updated to partially_refunded, while ALL historical evidence remains intact!
    const ordAfter = await d1.prepare("SELECT lifecycle_state, fulfillment_state FROM payment_orders WHERE id = 'ord_sup'").first();
    assert.equal(ordAfter.lifecycle_state, 'partially_refunded');
    assert.equal(ordAfter.fulfillment_state, 'partially_refunded');
    assert.equal(await d1.prepare("SELECT COUNT(*) AS cnt FROM tester_feedback WHERE campaign_id = 'camp_sup'").first('cnt'), 1);
    assert.equal(await d1.prepare("SELECT COUNT(*) AS cnt FROM google_outcomes WHERE campaign_id = 'camp_sup'").first('cnt'), 1);
    assert.equal(await d1.prepare("SELECT COUNT(*) AS cnt FROM report_versions WHERE campaign_id = 'camp_sup'").first('cnt'), 2);
  } finally {
    d1.close();
  }
});

// ============================================================================
// TEST 7: Gale-Ryser Skewed Capacity Bound (INV-05 / CAM-09, Reviewer Defect #1)
// ============================================================================
test('Rev2-T07: Skewed tester capacity (1@cap=20 + 11@cap=1) cannot sell two basic campaigns (Gale-Ryser bound)', async () => {
  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: 'test' };
  const t0 = Date.parse('2026-11-15T00:00:00.000Z');
  try {
    // Pure Gale-Ryser check
    const skewedSlots = [20, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
    assert.equal(canFulfillCampaignDemands(skewedSlots, [12]), true);
    assert.equal(canFulfillCampaignDemands(skewedSlots, [12, 1]), true);
    assert.equal(canFulfillCampaignDemands(skewedSlots, [12, 2]), false);
    assert.equal(canFulfillCampaignDemands(skewedSlots, [12, 12]), false);

    // Seed 1 high-capacity tester (cap=20) + 11 single-capacity testers (cap=1) => distinct=12, total_slots=31
    await seedConsentedTesters(env, 1, { prefix: 'hi', regions: ['US'], capacityLimit: 20 });
    await seedConsentedTesters(env, 11, { prefix: 'lo', regions: ['US'], capacityLimit: 1 });

    await seedBaseUsersAndCampaign(d1, { campaignId: 'camp_sk1', orderId: 'ord_sk1', planTier: 'basic', paid: false });
    await seedBaseUsersAndCampaign(d1, { campaignId: 'camp_sk2', orderId: 'ord_sk2', planTier: 'basic', paid: false });
    await seedBaseUsersAndCampaign(d1, { campaignId: 'camp_sk3', orderId: 'ord_sk3', planTier: 'basic', paid: false });

    // Before any reservation: 1 basic campaign (12) IS purchasable
    const avail0 = await getPlanAvailability(env, { nowMs: t0 });
    assert.equal(avail0.roster_summary.distinct_available_humans, 12);
    assert.equal(avail0.roster_summary.total_remaining_slots, 31);
    assert.equal(avail0.roster_summary.available_humans, 12);
    assert.equal(avail0.plans.basic.purchasable, true);

    // Order 1 reserves basic (12) -> succeeds
    const r1 = await reserveCapacityForOrder(env, {
      order_id: 'ord_sk1',
      campaign_id: 'camp_sk1',
      plan_tier: 'basic',
      nowMs: t0,
    });
    assert.equal(r1.ok, true);

    // Now ONLY 1 distinct tester has remaining capacity beyond the 12 needed for Order 1 -> available_humans MUST be 1!
    const avail1 = await getPlanAvailability(env, { nowMs: t0 + 1000 });
    assert.equal(avail1.roster_summary.available_humans, 1);
    assert.equal(avail1.plans.basic.purchasable, false);
    assert.equal(avail1.plans.basic.block_reason, 'INSUFFICIENT_VERIFIED_TESTER_CAPACITY');

    // Order 2 attempting basic (12) MUST be blocked with 409 INSUFFICIENT_VERIFIED_TESTER_CAPACITY!
    const r2 = await reserveCapacityForOrder(env, {
      order_id: 'ord_sk2',
      campaign_id: 'camp_sk2',
      plan_tier: 'basic',
      nowMs: t0 + 1000,
    });
    assert.equal(r2.ok, false);
    assert.equal(r2.status, 409);
    assert.equal(r2.code, 'INSUFFICIENT_VERIFIED_TESTER_CAPACITY');

    // Release Order 1 and race 3 concurrent Promise.all reservations on the same skewed 1@20 + 11@1 roster -> EXACTLY 1 winner!
    assert.equal((await releaseCapacityReservation(env, 'ord_sk1', 'TEST_RESET', { nowMs: t0 + 2000 })).ok, true);
    await seedBaseUsersAndCampaign(d1, { campaignId: 'camp_sk4', orderId: 'ord_sk4', planTier: 'basic', paid: false });
    const race = await Promise.all([
      reserveCapacityForOrder(env, { order_id: 'ord_sk2', campaign_id: 'camp_sk2', plan_tier: 'basic', nowMs: t0 + 3000 }),
      reserveCapacityForOrder(env, { order_id: 'ord_sk3', campaign_id: 'camp_sk3', plan_tier: 'basic', nowMs: t0 + 3000 }),
      reserveCapacityForOrder(env, { order_id: 'ord_sk4', campaign_id: 'camp_sk4', plan_tier: 'basic', nowMs: t0 + 3000 }),
    ]);
    assert.equal(race.filter((x) => x.ok).length, 1);
    assert.equal(race.filter((x) => !x.ok && x.code === 'INSUFFICIENT_VERIFIED_TESTER_CAPACITY').length, 2);
  } finally {
    d1.close();
  }
});

// ============================================================================
// TEST 8: Cross-Campaign Atomic Assignment Race (INV-05 / CAM-08 / CAM-09, Defect #2)
// ============================================================================
test('Rev2-T08: Concurrent cross-campaign assignConsentedTesters cannot double-book capacity_limit=1 tester', async () => {
  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: 'test' };
  try {
    await seedConsentedTesters(env, 1, { prefix: 'solo', regions: ['US'], capacityLimit: 1 });
    await seedBaseUsersAndCampaign(d1, { campaignId: 'camp_x1', orderId: 'ord_x1', planTier: 'basic', paid: true, targetCountries: ['US'] });
    await seedBaseUsersAndCampaign(d1, { campaignId: 'camp_x2', orderId: 'ord_x2', planTier: 'basic', paid: true, targetCountries: ['US'] });
    await seedBaseUsersAndCampaign(d1, { campaignId: 'camp_x3', orderId: 'ord_x3', planTier: 'basic', paid: true, targetCountries: ['US'] });

    const results = await Promise.all([
      assignConsentedTesters(env, ADMIN_ACTOR, 'camp_x1', { tester_ids: ['tes_solo_001'] }),
      assignConsentedTesters(env, ADMIN_ACTOR, 'camp_x2', { tester_ids: ['tes_solo_001'] }),
      assignConsentedTesters(env, ADMIN_ACTOR, 'camp_x3', { tester_ids: ['tes_solo_001'] }),
    ]);
    const winners = results.filter((r) => r.ok);
    const losers = results.filter((r) => !r.ok);
    assert.equal(winners.length, 1, 'Exactly one campaign may claim a capacity_limit=1 tester');
    assert.equal(losers.length, 2);
    for (const l of losers) {
      assert.equal(l.status, 409);
      assert.equal(l.code, 'TESTER_CAPACITY_EXHAUSTED');
    }

    const totalAssigned = await d1
      .prepare("SELECT COUNT(*) AS cnt FROM tester_assignments WHERE tester_id = 'tes_solo_001' AND ended_at IS NULL")
      .first('cnt');
    assert.equal(totalAssigned, 1);
  } finally {
    d1.close();
  }
});

// ============================================================================
// TEST 9: Service Window Expiry Rejects Last-Minute Unverified/Short Opt-Ins (Defect #3)
// ============================================================================
test('Rev2-T09: Day-13 self-reported or short verified opt-ins expiring at Day 14 require review (CAM-14 / INV-06)', async () => {
  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: 'test' };
  const day0 = Date.parse('2026-11-01T00:00:00.000Z');
  const day = (n, extraMs = 0) => new Date(day0 + n * MS_PER_DAY + extraMs).toISOString();

  try {
    await seedConsentedTesters(env, 12, { prefix: 'lm', regions: ['US'], capacityLimit: 3 });

    // Campaign A: 12 testers self-report opt_in 10 minutes before Day 14 ends -> MUST be review_required!
    await seedBaseUsersAndCampaign(d1, { campaignId: 'camp_lm', orderId: 'ord_lm', planTier: 'basic', paid: true, targetCountries: ['US'] });
    assert.equal((await saveSetupAttestation(env, DEV1_ACTOR, 'camp_lm', { group_confirmed: true, target_countries: ['US'] })).ok, true);
    assert.equal((await reviewCampaignSetup(env, ADMIN_ACTOR, 'camp_lm', { decision: 'ready_for_recruitment', auto_orchestrate: false })).ok, true);
    const asgA = await assignConsentedTesters(env, ADMIN_ACTOR, 'camp_lm', { count: 12, nowMs: day0 });
    assert.equal(asgA.ok, true);
    assert.equal((await startServiceWindow(env, ADMIN_ACTOR, 'camp_lm', { recruitment_started_at: day(0), nowMs: day0 })).ok, true);

    const tenMinsBeforeEnd = day0 + 14 * MS_PER_DAY - 10 * 60 * 1000;
    for (const a of asgA.assignments) {
      assert.equal((await recordTesterObservation(env, ADMIN_ACTOR, {
        assignment_id: a.id,
        event_type: 'opt_in',
        observed_at: new Date(tenMinsBeforeEnd).toISOString(),
        source: 'tester_self_report',
        verification_state: 'reported',
        nowMs: tenMinsBeforeEnd,
      })).ok, true);
    }

    const expA = await evaluateServiceWindowExpiry(env, 'camp_lm', { nowMs: day0 + 14 * MS_PER_DAY + 60_000 });
    assert.equal(expA.ok, true);
    assert.equal(expA.service_clock.window_elapsed, true);
    assert.equal(expA.service_clock.delivery_review_required, true);
    assert.equal(expA.delivery_state, 'review_required');
    assert.equal(expA.google_clock.state, 'not_reported');

    // Campaign B: 12 testers verified_source starting ONLY on Day 13 (1 day < 14 service_days) -> STILL review_required!
    await seedBaseUsersAndCampaign(d1, { campaignId: 'camp_short', orderId: 'ord_short', planTier: 'basic', paid: true, targetCountries: ['US'] });
    assert.equal((await saveSetupAttestation(env, DEV1_ACTOR, 'camp_short', { group_confirmed: true, target_countries: ['US'] })).ok, true);
    assert.equal((await reviewCampaignSetup(env, ADMIN_ACTOR, 'camp_short', { decision: 'ready_for_recruitment', auto_orchestrate: false })).ok, true);
    const asgB = await assignConsentedTesters(env, ADMIN_ACTOR, 'camp_short', { count: 12, nowMs: day0 });
    assert.equal((await startServiceWindow(env, ADMIN_ACTOR, 'camp_short', { recruitment_started_at: day(0), nowMs: day0 })).ok, true);

    for (const a of asgB.assignments) {
      for (const d of [13, 14]) {
        assert.equal((await recordTesterObservation(env, ADMIN_ACTOR, {
          assignment_id: a.id,
          event_type: 'opt_in',
          observed_at: day(d),
          source: 'play_console_export',
          verification_state: 'verified_source',
          evidence_ref: `short_d${d}`,
          nowMs: day0 + d * MS_PER_DAY,
        })).ok, true);
      }
    }
    const expB = await evaluateServiceWindowExpiry(env, 'camp_short', { nowMs: day0 + 14 * MS_PER_DAY + 60_000 });
    assert.equal(expB.service_clock.delivery_review_required, true);
    assert.equal(expB.delivery_state, 'review_required');

    // Campaign C: 12 testers with daily verified_source observations Day 0..14 (full 14 continuous verified days) -> service_window_ended (still not Google approved!)
    await seedBaseUsersAndCampaign(d1, { campaignId: 'camp_full', orderId: 'ord_full', planTier: 'basic', paid: true, targetCountries: ['US'] });
    assert.equal((await saveSetupAttestation(env, DEV1_ACTOR, 'camp_full', { group_confirmed: true, target_countries: ['US'] })).ok, true);
    assert.equal((await reviewCampaignSetup(env, ADMIN_ACTOR, 'camp_full', { decision: 'ready_for_recruitment', auto_orchestrate: false })).ok, true);
    const asgC = await assignConsentedTesters(env, ADMIN_ACTOR, 'camp_full', { count: 12, nowMs: day0 });
    assert.equal((await startServiceWindow(env, ADMIN_ACTOR, 'camp_full', { recruitment_started_at: day(0), nowMs: day0 })).ok, true);

    for (const a of asgC.assignments) {
      for (let d = 0; d <= 14; d++) {
        assert.equal((await recordTesterObservation(env, ADMIN_ACTOR, {
          assignment_id: a.id,
          event_type: 'opt_in',
          observed_at: day(d),
          source: 'play_console_export',
          verification_state: 'verified_source',
          evidence_ref: `full_d${d}`,
          nowMs: day0 + d * MS_PER_DAY,
        })).ok, true);
      }
    }
    const expC = await evaluateServiceWindowExpiry(env, 'camp_full', { nowMs: day0 + 14 * MS_PER_DAY + 60_000 });
    assert.equal(expC.service_clock.delivery_review_required, false);
    assert.equal(expC.delivery_state, 'service_window_ended');
    assert.equal(expC.google_clock.state, 'not_reported');
  } finally {
    d1.close();
  }
});

// ============================================================================
// TEST 10: Out-of-Order Backfill & supersedes_event_id (INV-06 / INV-08, Defect #4)
// ============================================================================
test('Rev2-T10: Backfilling older opt_in after opt_out preserves opted_out_reported; supersedes_event_id excludes corrected event', async () => {
  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: 'test' };
  const day0 = Date.parse('2026-11-01T00:00:00.000Z');
  const day = (n) => new Date(day0 + n * MS_PER_DAY).toISOString();

  try {
    await seedConsentedTesters(env, 1, { prefix: 'oo', regions: ['US'] });
    await seedBaseUsersAndCampaign(d1, { campaignId: 'camp_oo', orderId: 'ord_oo', planTier: 'basic', paid: true, targetCountries: ['US'] });
    const asg = (await assignConsentedTesters(env, ADMIN_ACTOR, 'camp_oo', { count: 1, nowMs: day0 })).assignments[0];

    // Day 0 opt_in, Day 2 opt_in, Day 5 opt_out
    assert.equal((await recordTesterObservation(env, ADMIN_ACTOR, {
      assignment_id: asg.id, event_type: 'opt_in', observed_at: day(0),
      source: 'play_console_export', verification_state: 'verified_source', evidence_ref: 'ev0', nowMs: day0,
    })).ok, true);
    assert.equal((await recordTesterObservation(env, ADMIN_ACTOR, {
      assignment_id: asg.id, event_type: 'opt_in', observed_at: day(2),
      source: 'play_console_export', verification_state: 'verified_source', evidence_ref: 'ev2', nowMs: day0 + 2 * MS_PER_DAY,
    })).ok, true);
    const optOutRes = await recordTesterObservation(env, ADMIN_ACTOR, {
      assignment_id: asg.id, event_type: 'opt_out', observed_at: day(5),
      source: 'play_console_export', verification_state: 'verified_source', evidence_ref: 'ev5_out', nowMs: day0 + 5 * MS_PER_DAY,
    });
    assert.equal(optOutRes.ok, true);
    assert.equal(optOutRes.assignment_state, 'opted_out_reported');

    // Backfill an OLDER Day 3 opt_in at Day 6 -> assignment state MUST remain opted_out_reported!
    const backfillRes = await recordTesterObservation(env, ADMIN_ACTOR, {
      assignment_id: asg.id, event_type: 'opt_in', observed_at: day(3),
      source: 'play_console_export', verification_state: 'verified_source', evidence_ref: 'ev3_late', nowMs: day0 + 6 * MS_PER_DAY,
    });
    assert.equal(backfillRes.ok, true);
    assert.equal(backfillRes.assignment_state, 'opted_out_reported');

    const rowAfterBackfill = await d1.prepare('SELECT state FROM tester_assignments WHERE id = ?').bind(asg.id).first();
    assert.equal(rowAfterBackfill.state, 'opted_out_reported');
    const sumAfterBackfill = await computeHumanSummaryDTO(env, 'camp_oo', { nowMs: day0 + 6 * MS_PER_DAY });
    assert.equal(sumAfterBackfill.reported_opt_in_count, 0);

    // Now operator records a superseding Day 5 opt_in that supersedes the erroneous Day 5 opt_out!
    const supersedeRes = await recordTesterObservation(env, ADMIN_ACTOR, {
      assignment_id: asg.id, event_type: 'opt_in', observed_at: day(5),
      source: 'play_console_export', verification_state: 'verified_source', evidence_ref: 'ev5_fix',
      supersedes_event_id: optOutRes.event.id,
      nowMs: day0 + 6 * MS_PER_DAY,
    });
    assert.equal(supersedeRes.ok, true);
    assert.equal(supersedeRes.assignment_state, 'opt_in_reported');

    const sumAfterSupersede = await computeHumanSummaryDTO(env, 'camp_oo', { nowMs: day0 + 6 * MS_PER_DAY });
    assert.equal(sumAfterSupersede.reported_opt_in_count, 1);
    assert.equal(sumAfterSupersede.verified_source_count, 1);
    const ti = sumAfterSupersede.tester_intervals[0];
    assert.equal(ti.prior_interval_broken, false);
    assert.equal(ti.opt_out_count, 0);
    assert.equal(ti.current_interval_observed_days, 5);
    assert.equal(ti.continuous_verified_days, 5);
  } finally {
    d1.close();
  }
});

// ============================================================================
// TEST 11: Refund Confirmation Updates Campaign, Releases Unfulfilled Hold & Appends Idempotent Ledger (Defect #5)
// ============================================================================
test('Rev2-T11: Full refund updates campaigns.payment_status, releases unfulfilled capacity & appends idempotent credit_ledger row', async () => {
  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: 'test' };
  const t0 = Date.parse('2026-11-15T00:00:00.000Z');
  try {
    await seedConsentedTesters(env, 12, { prefix: 'rf', regions: ['US'], capacityLimit: 1 });
    await seedBaseUsersAndCampaign(d1, { campaignId: 'camp_rf', orderId: 'ord_rf', planTier: 'basic', paid: true, targetCountries: ['US'] });

    // Record initial +1 paid credit_ledger entry and a blocked_shortfall capacity reservation
    await d1.prepare(
      `INSERT INTO credit_ledger (user_id, campaign_id, order_id, plan_tier, delta, balance_after, reason)
       VALUES ('usr_dev_1', 'camp_rf', 'ord_rf', 'basic', 1, 1, 'Dodo payment settled')`
    ).run();
    assert.equal((await reserveCapacityForOrder(env, { order_id: 'ord_rf', campaign_id: 'camp_rf', plan_tier: 'basic', nowMs: t0 })).ok, true);

    // Before refund, 0 humans left because ord_rf holds all 12
    assert.equal((await getPlanAvailability(env, { nowMs: t0 + 1000 })).roster_summary.available_humans, 0);

    // Full refund lifecycle: request -> approve -> execute -> confirm_refunded
    const req = await requestRetestOrRefund(env, DEV1_ACTOR, {
      order_id: 'ord_rf',
      campaign_id: 'camp_rf',
      case_type: 'refund',
      reason: 'Customer requested full refund before delivery started',
      idempotency_key: 'idem_full_rf_1',
    });
    assert.equal(req.ok, true);
    assert.equal((await reviewRetestOrRefund(env, ADMIN_ACTOR, req.case.id, { action: 'approve' })).ok, true);
    assert.equal((await reviewRetestOrRefund(env, ADMIN_ACTOR, req.case.id, { action: 'execute' })).ok, true);
    const conf = await reviewRetestOrRefund(env, ADMIN_ACTOR, req.case.id, {
      action: 'confirm_refunded',
      provider_refund_id: 'dodo_full_ref_001',
    });
    assert.equal(conf.ok, true);
    assert.equal(conf.case.status, 'refunded');

    // Verify campaigns.payment_status === 'refunded'
    const campAfter = await d1.prepare("SELECT payment_status FROM campaigns WHERE id = 'camp_rf'").first();
    assert.equal(campAfter.payment_status, 'refunded');

    // Verify unfulfilled capacity reservation was released and all 12 humans are immediately available again!
    const capAfter = await d1.prepare("SELECT status, reason FROM capacity_reservations WHERE order_id = 'ord_rf'").first();
    assert.equal(capAfter.status, 'released');
    assert.equal(capAfter.reason, 'ORDER_REFUNDED');
    assert.equal((await getPlanAvailability(env, { nowMs: t0 + 2000 })).roster_summary.available_humans, 12);

    // Verify credit_ledger received exactly one -1 refund entry (balance_after = 0)
    const ledgerRows = (await d1.prepare("SELECT delta, balance_after, reason FROM credit_ledger WHERE order_id = 'ord_rf' ORDER BY id ASC").all()).results;
    assert.equal(ledgerRows.length, 2);
    assert.equal(ledgerRows[1].delta, -1);
    assert.equal(ledgerRows[1].balance_after, 0);

    // Verify guard against duplicate refund ledger row if reconcileDodoPayment already inserted one on another order
    await seedBaseUsersAndCampaign(d1, { campaignId: 'camp_rf2', orderId: 'ord_rf2', planTier: 'basic', paid: true, targetCountries: ['US'] });
    await d1.prepare(
      `INSERT INTO credit_ledger (user_id, campaign_id, order_id, plan_tier, delta, balance_after, reason) VALUES
       ('usr_dev_1', 'camp_rf2', 'ord_rf2', 'basic', 1, 1, 'Dodo payment settled'),
       ('usr_dev_1', 'camp_rf2', 'ord_rf2', 'basic', -1, 0, 'Dodo full refund on order ord_rf2; entitlement revoked and historical QA evidence preserved')`
    ).run();
    const req2 = await requestRetestOrRefund(env, DEV1_ACTOR, {
      order_id: 'ord_rf2', campaign_id: 'camp_rf2', case_type: 'refund', reason: 'Sync finance case', idempotency_key: 'idem_full_rf_2',
    });
    assert.equal((await reviewRetestOrRefund(env, ADMIN_ACTOR, req2.case.id, { action: 'approve' })).ok, true);
    assert.equal((await reviewRetestOrRefund(env, ADMIN_ACTOR, req2.case.id, { action: 'execute' })).ok, true);
    assert.equal((await reviewRetestOrRefund(env, ADMIN_ACTOR, req2.case.id, { action: 'confirm_refunded', provider_refund_id: 'dodo_full_ref_002' })).ok, true);

    const ledgerRows2 = (await d1.prepare("SELECT delta FROM credit_ledger WHERE order_id = 'ord_rf2'").all()).results;
    assert.equal(ledgerRows2.length, 2, 'Must not insert duplicate -1 refund row if Dodo webhook already recorded full refund');
  } finally {
    d1.close();
  }
});

// ============================================================================
// TEST 12: campaigns.testers_assigned Sync on Assignment / Withdrawal / Decline / Opt-Out (R2-API-02)
// ============================================================================
test('Rev2-T12: campaigns.testers_assigned stays synced to active tester_assignments across assign, withdraw, decline & rejoin', async () => {
  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: 'test' };
  const t0 = Date.parse('2026-11-18T00:00:00.000Z');
  try {
    await seedConsentedTesters(env, 4, { prefix: 'sync', regions: ['US'] });
    await seedBaseUsersAndCampaign(d1, { campaignId: 'camp_sync', orderId: 'ord_sync', planTier: 'basic', paid: true, targetCountries: ['US'] });

    const getCount = () => d1.prepare("SELECT testers_assigned FROM campaigns WHERE id = 'camp_sync'").first('testers_assigned');
    assert.equal(await getCount(), 0);

    // Assign 3 testers -> testers_assigned === 3
    const asgRes = await assignConsentedTesters(env, ADMIN_ACTOR, 'camp_sync', {
      tester_ids: ['tes_sync_001', 'tes_sync_002', 'tes_sync_003'],
      nowMs: t0,
    });
    assert.equal(asgRes.ok, true);
    const [a1, a2, a3] = asgRes.assignments;
    assert.equal(await getCount(), 3);

    // Withdraw a1 -> testers_assigned === 2
    assert.equal((await withdrawTesterAssignment(env, ADMIN_ACTOR, a1.id, { reason: 'withdrew', nowMs: t0 + 1000 })).ok, true);
    assert.equal(await getCount(), 2);

    // a2 declines invitation -> testers_assigned === 1
    assert.equal((await recordTesterObservation(env, ADMIN_ACTOR, {
      assignment_id: a2.id,
      event_type: 'declined',
      observed_at: new Date(t0 + 2000).toISOString(),
      source: 'operator_observed',
      nowMs: t0 + 2000,
    })).ok, true);
    assert.equal(await getCount(), 1);

    // a3 opts in then opts out -> testers_assigned === 0; rejoins -> testers_assigned === 1
    assert.equal((await recordTesterObservation(env, ADMIN_ACTOR, {
      assignment_id: a3.id,
      event_type: 'opt_in',
      observed_at: new Date(t0 + 3000).toISOString(),
      source: 'operator_observed',
      nowMs: t0 + 3000,
    })).ok, true);
    assert.equal(await getCount(), 1);
    assert.equal((await recordTesterObservation(env, ADMIN_ACTOR, {
      assignment_id: a3.id,
      event_type: 'opt_out',
      observed_at: new Date(t0 + 4000).toISOString(),
      source: 'operator_observed',
      nowMs: t0 + 4000,
    })).ok, true);
    assert.equal(await getCount(), 0);
    assert.equal((await recordTesterObservation(env, ADMIN_ACTOR, {
      assignment_id: a3.id,
      event_type: 'opt_in',
      observed_at: new Date(t0 + 5000).toISOString(),
      source: 'operator_observed',
      nowMs: t0 + 5000,
    })).ok, true);
    assert.equal(await getCount(), 1);

    // Replace withdrawn a1 with tes_sync_004 -> testers_assigned === 2
    assert.equal((await assignConsentedTesters(env, ADMIN_ACTOR, 'camp_sync', {
      tester_ids: ['tes_sync_004'],
      replaced_assignment_id: a1.id,
      nowMs: t0 + 6000,
    })).ok, true);
    assert.equal(await getCount(), 2);

    const dto = await computeHumanSummaryDTO(env, 'camp_sync', { nowMs: t0 + 7000 });
    assert.equal(dto.assigned_count, 2);
  } finally {
    d1.close();
  }
});

// ============================================================================
// TEST 13: Wave 5 Truthful managed_on_demand Open-Sales Mode (ZERO Fake Testers)
// ============================================================================
test('Wave5-T13: managed_on_demand opens $6/$12/$20 sales with 0 fake testers, holds/commits honestly & honors OPS-02 kill-switch', async () => {
  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: 'production' };
  try {
    await seedBaseUsersAndCampaign(d1, { campaignId: 'camp_mod_1', orderId: 'ord_mod_1', planTier: 'standard', paid: false });

    // Default (strict_pre_enrolled) blocks when testers = 0
    const strictAvail = await getPlanAvailability(env);
    assert.equal(strictAvail.sales_recruitment_mode, 'strict_pre_enrolled');
    assert.equal(strictAvail.roster_summary.available_humans, 0);
    assert.equal(strictAvail.plans.standard.purchasable, false);

    // Enable truthful managed_on_demand mode — ZERO fake testers rows inserted!
    await d1.prepare("INSERT OR REPLACE INTO system_settings (key, value) VALUES ('sales_recruitment_mode', 'managed_on_demand')").run();
    const modAvail = await getPlanAvailability(env);
    assert.equal(modAvail.sales_recruitment_mode, 'managed_on_demand');
    assert.equal(modAvail.roster_summary.available_humans, 0, 'Must report truthful 0 real DB testers');
    assert.equal(modAvail.plans.basic.amount_minor, 600);
    assert.equal(modAvail.plans.standard.amount_minor, 1200);
    assert.equal(modAvail.plans.premium.amount_minor, 2000);
    for (const tier of ['basic', 'standard', 'premium']) {
      assert.equal(modAvail.plans[tier].purchasable, true);
      assert.equal(modAvail.plans[tier].fulfillment_mode, 'managed_on_demand');
      assert.equal(modAvail.plans[tier].capacity_status, 'managed_recruitment_open');
      assert.equal(modAvail.plans[tier].block_reason, null);
    }

    // Reserve capacity inserts 'held' with MANAGED_ON_DEMAND_RECRUITMENT reason
    const holdRes = await reserveCapacityForOrder(env, {
      order_id: 'ord_mod_1',
      campaign_id: 'camp_mod_1',
      plan_tier: 'standard',
    });
    assert.equal(holdRes.ok, true);
    assert.equal(holdRes.reservation.status, 'held');
    assert.equal(holdRes.reservation.reason, 'MANAGED_ON_DEMAND_RECRUITMENT');

    // Commit on payment commits with COMMITTED_MANAGED_RECRUITMENT_QUEUE & advances draft -> recruiting
    const commitRes = await commitOrBlockCapacityOnPayment(env, {
      order_id: 'ord_mod_1',
      campaign_id: 'camp_mod_1',
      plan_tier: 'standard',
    });
    assert.equal(commitRes.ok, true);
    assert.equal(commitRes.reservation_status, 'committed');
    assert.equal(commitRes.fulfillment_state, 'fulfilled');
    assert.equal(commitRes.shortfall_count, 0);
    assert.equal(commitRes.reservation.reason, 'COMMITTED_MANAGED_RECRUITMENT_QUEUE');

    const campAfter = await d1.prepare("SELECT delivery_state FROM campaigns WHERE id = 'camp_mod_1'").first();
    assert.equal(campAfter.delivery_state, 'recruiting');
    assert.equal(await d1.prepare("SELECT COUNT(*) AS cnt FROM testers").first('cnt'), 0, 'ZERO fake testers rows permitted');
    assert.equal(await d1.prepare("SELECT COUNT(*) AS cnt FROM service_windows WHERE campaign_id = 'camp_mod_1'").first('cnt'), 0, 'Service window stays pending until setup & real recruitment start');

    // OPS-02 kill-switch STILL blocks sales even when sales_recruitment_mode = managed_on_demand
    await d1.prepare("INSERT OR REPLACE INTO system_settings (key, value) VALUES ('sales_capacity_enabled', 'false')").run();
    const pausedAvail = await getPlanAvailability(env);
    assert.equal(pausedAvail.sales_enabled, false);
    assert.equal(pausedAvail.plans.basic.purchasable, false);
    assert.equal(pausedAvail.plans.basic.block_reason, 'SALES_CAPACITY_PAUSED');
  } finally {
    d1.close();
  }
});
