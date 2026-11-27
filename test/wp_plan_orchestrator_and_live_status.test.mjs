/**
 * test/wp_plan_orchestrator_and_live_status.test.mjs
 * ----------------------------------------------------------------------------
 * Comprehensive verification suite for the Battle-Ready Plan-Aware Testing
 * Engine, Hard Auto-Stop Enforcement, Real-Time Live Status V14, Customer
 * Self-Serve QA Trigger, Setup-Accepted Auto-Orchestration, Python Daemon
 * Quota Stop, and Clean Production Composer Copy.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

import worker from "../src/worker.js";
import { createMigratedD1 } from "./helpers/local_d1.mjs";
import {
  autoOrchestrateOnSetupAccepted,
  enforcePlanAutoStopSweep,
  getCampaignLiveStatusV14,
  resolveCampaignPlanRules,
  schedulePlanCompliantQaJob,
} from "../src/lib/testing_orchestrator.js";
import { createV12cQaJob } from "../src/lib/hardware_v12c.js";
import {
  handleWorkerRequest,
  registerDevice,
  runQueueWatchdog,
  signWorkerV2Request,
} from "../src/lib/hardware_queue.js";
import {
  registerConsentedTester,
  reviewCampaignSetup,
  saveSetupAttestation,
} from "../src/lib/human_testers_v12a.js";
import { composeProductionAccessAnswers } from "../src/lib/production_composer_v12e.js";
import { sha256Hex } from "../src/lib/evidence_qa.js";
import { hashPasswordV12 } from "../src/lib/crypto_utils.js";

const ORIGIN = "https://staging.example.test";
const DEV_ID = "dev_p780_orch_01";
const DEV_SECRET = "synthetic_orch_device_secret_2026_01";
const MS_PER_DAY = 24 * 60 * 60 * 1000;

async function createSessionCookie(db, userId, rawToken) {
  const sessionHash = await sha256Hex(rawToken);
  await db
    .prepare(
      `INSERT INTO sessions (token, session_hash, user_id, ip_address, user_agent, expires_at, idle_expires_at, auth_version)
       VALUES (?, ?, ?, '198.51.100.42', 'OrchTest/1.0', datetime('now', '+2 days'), datetime('now', '+12 hours'), 1)`
    )
    .bind(`sess_${sessionHash.slice(0, 16)}`, sessionHash, userId)
    .run();
  return `gootester_session=${rawToken}`;
}

async function seedHarness({ identitiesCount = 20, seedDevice = true } = {}) {
  const db = createMigratedD1();
  const deviceKeys = { [DEV_ID]: DEV_SECRET };
  const env = {
    DB: db,
    APP_ENV: "test",
    ALLOWED_ORIGINS: ORIGIN,
    WORKER_DEVICE_KEYS_JSON: JSON.stringify(deviceKeys),
  };

  const passHash = await hashPasswordV12("StrongPass!Orch2026");
  await db
    .prepare(
      `INSERT INTO users (id, email, name, auth_provider, email_verified, password_hash, role, auth_version)
       VALUES ('usr_alice', 'alice@example.test', 'Alice Dev', 'email', 1, ?, 'customer', 1),
              ('usr_bob', 'bob@example.test', 'Bob Other', 'email', 1, ?, 'customer', 1),
              ('usr_admin', 'admin@example.test', 'Ops Admin', 'email', 1, ?, 'admin', 1)`
    )
    .bind(passHash, passHash, passHash)
    .run();

  const alice = await db.prepare("SELECT * FROM users WHERE id = 'usr_alice'").first();
  const bob = await db.prepare("SELECT * FROM users WHERE id = 'usr_bob'").first();
  const admin = await db.prepare("SELECT * FROM users WHERE id = 'usr_admin'").first();

  const aliceCookie = await createSessionCookie(db, "usr_alice", "tok_alice_orch_001");
  const bobCookie = await createSessionCookie(db, "usr_bob", "tok_bob_orch_002");
  const adminCookie = await createSessionCookie(db, "usr_admin", "tok_admin_orch_003");

  if (seedDevice) {
    await registerDevice(env, {
      device_id: DEV_ID,
      label: "TINNO P780 Lab",
      secret: DEV_SECRET,
      owner_approved: 1,
      status: "active",
    });
    await db
      .prepare(
        `UPDATE registered_devices
         SET observed_model = 'TINNO P780', observed_android_ver = '13', last_heartbeat_at = datetime('now')
         WHERE device_id = ?`
      )
      .bind(DEV_ID)
      .run();

    for (let i = 1; i <= identitiesCount; i++) {
      const oid = `qa_acct_${String(i).padStart(2, "0")}`;
      await db
        .prepare(
          `INSERT INTO qa_approved_identities (id, device_id, opaque_id, display_label, status)
           VALUES (?, ?, ?, ?, 'enabled')`
        )
        .bind(`qaid_${i}`, DEV_ID, oid, `QA Slot ${i}`)
        .run();
    }
  }

  async function seedCampaign({
    id,
    userId = "usr_alice",
    pkg = `com.example.${id}`,
    name = `App ${id}`,
    tier = "standard",
    entitled = true,
    entitlementMode = "campaign_entitlement", // 'campaign_entitlement' | 'service_entitlement' | 'promo_100'
    status = "active",
    paymentStatus = entitled ? "paid" : "unpaid",
    setupState = "ready_for_recruitment",
    groupConfirmed = 1,
    playOptinUrl = `https://play.google.com/apps/testing/com.example.${id}`,
    seedRelease = true,
    targetCountries = ["US"],
  }) {
    const planDefaults = {
      basic: { testers: 12, days: 14, buffer: 0, cents: 600 },
      standard: { testers: 15, days: 14, buffer: 2, cents: 1200 },
      premium: { testers: 25, days: 21, buffer: 3, cents: 2000 },
    }[tier];

    await db
      .prepare(
        `INSERT INTO campaigns (
           id, user_id, app_package, app_name, version_name, version_code, plan_tier,
           price_usd, payment_status, status, setup_state, group_confirmed, countries_confirmed,
           play_optin_url, target_countries_json, target_days, buffer_days, provenance
         ) VALUES (?, ?, ?, ?, '1.0.0', 10, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, 'v12_verified')`
      )
      .bind(
        id,
        userId,
        pkg,
        name,
        tier,
        planDefaults.cents / 100,
        paymentStatus,
        status,
        setupState,
        groupConfirmed,
        playOptinUrl,
        JSON.stringify(targetCountries),
        planDefaults.days,
        planDefaults.buffer
      )
      .run();

    if (entitled) {
      if (entitlementMode === "service_entitlement" || entitlementMode === "promo_100") {
        const orderId = `ord_${id}`;
        const seId = `se_${id}`;
        const ebId = `eb_${id}`;
        const src = entitlementMode === "promo_100" ? "promo_100" : "dodo_paid";
        await db
          .prepare(
            `INSERT INTO payment_orders (id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, provider, status, lifecycle_state, order_flow)
             VALUES (?, ?, 'alice@example.test', ?, ?, ?, ?, ?, 'paid', 'paid', 'purchase_first_v1')`
          )
          .bind(orderId, userId, id, tier, src === "promo_100" ? 0 : planDefaults.cents / 100, src === "promo_100" ? 0 : planDefaults.cents, src === "promo_100" ? "promo_100" : "dodopayments")
          .run();
        await db
          .prepare(
            `INSERT INTO service_entitlements (
               id, order_id, user_id, source_type, plan_tier, amount_cents, currency,
               target_testers, service_days, buffer_days, terms_version, state, hold_state
             ) VALUES (?, ?, ?, ?, ?, ?, 'USD', ?, ?, ?, 'v12-2026-11-25', 'bound', 'none')`
          )
          .bind(
            seId,
            orderId,
            userId,
            src,
            tier,
            src === "promo_100" ? 0 : planDefaults.cents,
            planDefaults.testers,
            planDefaults.days,
            planDefaults.buffer
          )
          .run();
        await db
          .prepare(
            `INSERT INTO entitlement_bindings (id, entitlement_id, order_id, campaign_id, user_id)
             VALUES (?, ?, ?, ?, ?)`
          )
          .bind(ebId, seId, orderId, id, userId)
          .run();
      } else {
        await db
          .prepare(
            `INSERT INTO campaign_entitlements (
               id, campaign_id, user_id, source_type, order_id, plan_tier,
               testers_target, duration_days, buffer_days, status
             ) VALUES (?, ?, ?, 'dodo_paid', ?, ?, ?, ?, ?, 'active')`
          )
          .bind(
            `ent_${id}`,
            id,
            userId,
            `ord_${id}`,
            tier,
            planDefaults.testers,
            planDefaults.days,
            planDefaults.buffer
          )
          .run();
      }
    }

    if (seedRelease) {
      await db
        .prepare(
          `INSERT INTO app_releases (id, campaign_id, app_package, version_name, version_code, source_origin, created_by)
           VALUES (?, ?, ?, '1.0.0', 10, 'web_console', ?)`
        )
        .bind(`rel_${id}`, id, pkg, userId)
        .run();
    }
  }

  async function apiCall(pathname, { method = "GET", cookie = aliceCookie, origin = ORIGIN, body = undefined } = {}) {
    const headers = {};
    if (origin !== null) headers.Origin = origin;
    if (cookie) headers.Cookie = cookie;
    if (body !== undefined && method !== "GET") {
      headers["Content-Type"] = "application/json";
    }
    const req = new Request(`${ORIGIN}${pathname}`, {
      method,
      headers,
      body: body !== undefined && method !== "GET" ? JSON.stringify(body) : undefined,
    });
    const resp = await worker.fetch(req, env);
    const data = await resp.json();
    return { status: resp.status, headers: resp.headers, data };
  }

  async function workerCall(pathname, body, { nowMs = Date.now() } = {}) {
    const rawBody = JSON.stringify(body);
    const signed = await signWorkerV2Request({
      deviceId: DEV_ID,
      secret: DEV_SECRET,
      method: "POST",
      urlOrPath: `${ORIGIN}${pathname}`,
      rawBody,
      timestampSec: Math.floor(nowMs / 1000),
    });
    const req = new Request(`${ORIGIN}${pathname}`, {
      method: "POST",
      headers: signed.headers,
      body: rawBody,
    });
    return handleWorkerRequest(req, env, { nowMs });
  }

  return { db, env, alice, bob, admin, aliceCookie, bobCookie, adminCookie, seedCampaign, apiCall, workerCall };
}

// ============================================================================
// TEST 1: Plan Rule Enforcement (Basic 12 vs Standard 15 vs Premium 25)
// ============================================================================
test("ORCH-01: Plan rule resolution & strict account quota selection (Basic 12, Standard 15, Premium 25 capped at 20, promo_100 & createV12cQaJob cap)", async () => {
  const { db, env, alice, admin, seedCampaign } = await seedHarness({ identitiesCount: 20 });
  try {
    await seedCampaign({ id: "camp_basic", tier: "basic", seedRelease: false });
    await seedCampaign({ id: "camp_std", tier: "standard" });
    await seedCampaign({ id: "camp_prem", tier: "premium", entitlementMode: "service_entitlement" });
    await seedCampaign({ id: "camp_promo", tier: "basic", entitlementMode: "promo_100" });

    // 1. Basic plan -> strictly 12 accounts (qa_acct_01..qa_acct_12), max_identities_limit = 12, 14d+0d = 14d
    const basicRules = await resolveCampaignPlanRules(env, "camp_basic");
    assert.equal(basicRules.ok, true);
    assert.equal(basicRules.tier, "basic");
    assert.equal(basicRules.plan_name, "Basic");
    assert.equal(basicRules.target_testers, 12);
    assert.equal(basicRules.service_days, 14);
    assert.equal(basicRules.buffer_days, 0);
    assert.equal(basicRules.total_window_days, 14);
    assert.equal(basicRules.available_device_identities, 20);
    assert.equal(basicRules.effective_account_cap, 12);
    assert.equal(basicRules.can_dispatch_qa, true);
    assert.equal(basicRules.stop_reason, null);
    assert.equal(basicRules.auto_stop_enabled, true);

    // Also verifies auto-creation of app_releases when none exists!
    const basicJob = await schedulePlanCompliantQaJob(env, alice, "camp_basic", {
      source: "customer_manual",
      login_recipe_mode: "intent_qa_fixture",
    });
    assert.equal(basicJob.ok, true, JSON.stringify(basicJob));
    assert.equal(basicJob.status, 201);
    assert.equal(basicJob.selected_accounts_count, 12);
    assert.equal(basicJob.job.max_identities_limit, 12);
    assert.equal(basicJob.job.selection_mode, "explicit_list");
    assert.equal(basicJob.job.requested_identities.length, 12);
    assert.equal(basicJob.job.requested_identities[0], "qa_acct_01");
    assert.equal(basicJob.job.requested_identities[11], "qa_acct_12");
    assert.equal(basicJob.job.allow_anonymous_smoke, false);
    assert.equal(basicJob.job.queue_lane, "L0_express");
    assert.equal(basicJob.job.priority_score, 140);
    assert.ok(basicJob.job.release_id.startsWith("rel_auto_"), "Missing release should be auto-created cleanly");

    // 2. Standard plan -> strictly 15 accounts (qa_acct_01..qa_acct_15), max_identities_limit = 15, 14d+2d = 16d
    const stdRules = await resolveCampaignPlanRules(env, "camp_std");
    assert.equal(stdRules.target_testers, 15);
    assert.equal(stdRules.service_days, 14);
    assert.equal(stdRules.buffer_days, 2);
    assert.equal(stdRules.total_window_days, 16);
    assert.equal(stdRules.effective_account_cap, 15);

    const stdJob = await schedulePlanCompliantQaJob(env, alice, "camp_std", {
      use_approved_identities: true,
    });
    assert.equal(stdJob.ok, true, JSON.stringify(stdJob));
    assert.equal(stdJob.selected_accounts_count, 15);
    assert.equal(stdJob.job.max_identities_limit, 15);
    assert.equal(stdJob.job.requested_identities.length, 15);
    assert.equal(stdJob.job.requested_identities[0], "qa_acct_01");
    assert.equal(stdJob.job.requested_identities[14], "qa_acct_15");

    // 3. Premium plan (target_testers = 25) on 20-account device -> honestly selects all 20 without fabricating!
    const premRules = await resolveCampaignPlanRules(env, "camp_prem");
    assert.equal(premRules.tier, "premium");
    assert.equal(premRules.plan_name, "Premium");
    assert.equal(premRules.target_testers, 25);
    assert.equal(premRules.service_days, 21);
    assert.equal(premRules.buffer_days, 3);
    assert.equal(premRules.total_window_days, 24);
    assert.equal(premRules.available_device_identities, 20);
    assert.equal(premRules.effective_account_cap, 20);

    const premJob = await schedulePlanCompliantQaJob(env, alice, "camp_prem", {
      login_recipe_mode: "intent_qa_fixture",
    });
    assert.equal(premJob.ok, true, JSON.stringify(premJob));
    assert.equal(premJob.selected_accounts_count, 20);
    assert.equal(premJob.job.requested_identities.length, 20);
    assert.equal(premJob.job.max_identities_limit, 20);
    assert.equal(premJob.job.requested_identities[19], "qa_acct_20");

    // 4. promo_100 bound entitlement works cleanly on createV12cQaJob & enforces Basic 12 hard cap!
    const tooManyRes = await createV12cQaJob(env, alice, {
      campaign_id: "camp_promo",
      device_id: DEV_ID,
      selection_mode: "all_approved",
    });
    assert.equal(tooManyRes.ok, false);
    assert.equal(tooManyRes.status, 422);
    assert.equal(tooManyRes.code, "IDENTITY_LIMIT_EXCEEDED");
    assert.equal(tooManyRes.max_identities_limit, 12, "Basic 12 plan must never dispatch 20 identities");

    const ok12Res = await createV12cQaJob(env, alice, {
      campaign_id: "camp_promo",
      device_id: DEV_ID,
      selection_mode: "explicit_list",
      requested_identities: Array.from({ length: 12 }, (_, i) => `qa_acct_${String(i + 1).padStart(2, "0")}`),
    });
    assert.equal(ok12Res.ok, true, JSON.stringify(ok12Res));
    assert.equal(ok12Res.job.max_identities_limit, 12);

    // Explicit admin override `bypass_plan_cap: true` works for operators only
    const adminBypassRes = await createV12cQaJob(env, admin, {
      campaign_id: "camp_promo",
      device_id: DEV_ID,
      selection_mode: "all_approved",
      bypass_plan_cap: true,
    });
    assert.equal(adminBypassRes.ok, true, JSON.stringify(adminBypassRes));
    assert.equal(adminBypassRes.selected_identities.length, 20);
  } finally {
    db.close();
  }
});

// ============================================================================
// TEST 2: Hard Auto-Stop Enforcement (Checkpoint 12/12 + Window Completed + Paused + Hold + Daemon)
// ============================================================================
test("ORCH-02: Hard auto-stop at checkpoint 12/12, completed window, paused campaign, refund hold, watchdog sweep & Python daemon", async () => {
  const { db, env, alice, seedCampaign, workerCall } = await seedHarness({ identitiesCount: 20 });
  const t0 = Date.parse("2026-11-01T00:00:00.000Z");

  try {
    await seedCampaign({ id: "camp_stop_basic", tier: "basic" });
    await seedCampaign({ id: "camp_expired", tier: "basic" });
    await seedCampaign({ id: "camp_paused", tier: "standard", status: "paused" });
    await seedCampaign({ id: "camp_held", tier: "standard", entitlementMode: "service_entitlement" });

    // A. Checkpoint stop_quota_reached at exact 12/12!
    const jobRes = await schedulePlanCompliantQaJob(env, alice, "camp_stop_basic", {
      login_recipe_mode: "intent_qa_fixture",
      nowMs: t0,
    });
    assert.equal(jobRes.ok, true);
    assert.equal(jobRes.job.max_identities_limit, 12);

    const poll = await workerCall("/api/worker/v2/poll", { device_id: DEV_ID }, { nowMs: t0 + 1000 });
    assert.equal(poll.ok, true);
    assert.equal(poll.job.job_id, jobRes.job.id);

    // Checkpoints 1..11 -> stop_quota_reached === false
    for (let i = 1; i <= 11; i++) {
      const ck = await workerCall(
        "/api/worker/v2/checkpoint",
        {
          job_id: poll.job.job_id,
          attempt_no: poll.job.attempt_no,
          fencing_token: poll.job.fencing_token,
          lease_token: poll.job.lease_token,
          opaque_id: `qa_acct_${String(i).padStart(2, "0")}`,
          sequence_no: i,
          lifecycle_state: "completed",
          session_verified: true,
        },
        { nowMs: t0 + 2000 + i * 1000 }
      );
      assert.equal(ck.ok, true, JSON.stringify(ck));
      assert.equal(ck.stop_quota_reached, false, `Identity ${i}/12 must not trigger stop_quota_reached`);
    }

    // Checkpoint 12/12 -> stop_quota_reached === true!
    const ck12 = await workerCall(
      "/api/worker/v2/checkpoint",
      {
        job_id: poll.job.job_id,
        attempt_no: poll.job.attempt_no,
        fencing_token: poll.job.fencing_token,
        lease_token: poll.job.lease_token,
        opaque_id: "qa_acct_12",
        sequence_no: 12,
        lifecycle_state: "completed",
        session_verified: true,
      },
      { nowMs: t0 + 20000 }
    );
    assert.equal(ck12.ok, true);
    assert.equal(ck12.stop_quota_reached, true, "12/12 checkpoint must return stop_quota_reached=true");

    // B. Window completed (14 days elapsed on Basic 14+0) -> 409 WINDOW_COMPLETED!
    const day0Iso = new Date(t0).toISOString();
    const day14Iso = new Date(t0 + 14 * MS_PER_DAY).toISOString();
    await db
      .prepare(
        `INSERT INTO service_windows (
           id, campaign_id, attempt_no, plan_tier, service_days, buffer_days,
           status, setup_ready_at, recruitment_started_at, started_at, service_end_at, buffer_end_at
         ) VALUES ('sw_exp_1', 'camp_expired', 1, 'basic', 14, 0, 'active', ?, ?, ?, ?, ?)`
      )
      .bind(day0Iso, day0Iso, day0Iso, day14Iso, day14Iso)
      .run();

    const day15Ms = t0 + 15 * MS_PER_DAY;
    const expSched = await schedulePlanCompliantQaJob(env, alice, "camp_expired", { nowMs: day15Ms });
    assert.equal(expSched.ok, false);
    assert.equal(expSched.status, 409);
    assert.equal(expSched.code, "WINDOW_COMPLETED");

    // C. Paused campaign -> 409 CAMPAIGN_PAUSED!
    const pausedSched = await schedulePlanCompliantQaJob(env, alice, "camp_paused", { nowMs: t0 });
    assert.equal(pausedSched.ok, false);
    assert.equal(pausedSched.status, 409);
    assert.equal(pausedSched.code, "CAMPAIGN_PAUSED");

    // D. Refund hold -> 409 REFUND_OR_DISPUTE_HOLD!
    await db
      .prepare(`UPDATE service_entitlements SET hold_state = 'refund_pending' WHERE id = 'se_camp_held'`)
      .run();
    const heldSched = await schedulePlanCompliantQaJob(env, alice, "camp_held", { nowMs: t0 });
    assert.equal(heldSched.ok, false);
    assert.equal(heldSched.status, 409);
    assert.equal(heldSched.code, "REFUND_OR_DISPUTE_HOLD");

    // E. Queued jobs on expired / paused / held campaigns are auto-canceled by enforcePlanAutoStopSweep & runQueueWatchdog!
    await db
      .prepare(
        `INSERT INTO qa_jobs (id, campaign_id, release_id, app_package, status)
         VALUES ('job_q_exp', 'camp_expired', 'rel_camp_expired', 'com.example.camp_expired', 'queued'),
                ('job_q_paused', 'camp_paused', 'rel_camp_paused', 'com.example.camp_paused', 'queued'),
                ('job_q_held', 'camp_held', 'rel_camp_held', 'com.example.camp_held', 'queued')`
      )
      .run();

    const sweep = await enforcePlanAutoStopSweep(env, { nowMs: day15Ms });
    assert.equal(sweep.ok, true);
    assert.equal(sweep.auto_stopped_jobs, 3);

    for (const jid of ["job_q_exp", "job_q_paused", "job_q_held"]) {
      const row = await db.prepare("SELECT status, aggregate_outcome, last_error_code, completed_at FROM qa_jobs WHERE id = ?").bind(jid).first();
      assert.equal(row.status, "canceled");
      assert.equal(row.aggregate_outcome, "cancelled");
      assert.equal(row.last_error_code, "PLAN_QUOTA_AUTO_STOPPED");
      assert.ok(row.completed_at);
    }

    // Watchdog daily scheduler must SKIP expired/paused/held campaigns!
    const wdDaily = await runQueueWatchdog(env, { nowMs: day15Ms, scheduleDaily: true });
    assert.equal(wdDaily.ok, true);
    const expDailyCount = await db
      .prepare("SELECT COUNT(*) AS cnt FROM qa_jobs WHERE campaign_id = 'camp_expired' AND operation_type = 'daily_patrol'")
      .first("cnt");
    assert.equal(expDailyCount, 0, "Watchdog must never schedule daily patrols for completed-window campaigns");

    // F. Python daemon honors `stop_quota_reached: true` and stops switching further identities immediately!
    const pyScript = `
import json, tempfile
from pathlib import Path
from agent.cloud_daemon import DaemonConfig, run_v12c_daemon_cycle
from agent.account_contract import ApprovedIdentity
from agent.runner_v12c import LocalDeviceLeaseLock

SIM_PKG = "com.example.pyquota"
checkpoint_calls = []
active_id = ["qa_acct_01"]

def fake_http(_m, url, _h, body, _t):
    payload = json.loads(body.decode("utf-8")) if body else {}
    if url.endswith("/heartbeat"):
        return 200, json.dumps({"ok": True, "engine_enabled": True})
    if url.endswith("/poll"):
        return 200, json.dumps({
            "ok": True,
            "job": {
                "job_id": "job_py_quota",
                "campaign_id": "camp_py",
                "release_id": "rel_py",
                "app_package": SIM_PKG,
                "operation_type": "sequential_identity_qa",
                "attempt_no": 1,
                "fencing_token": 1,
                "lease_token": "lease_py_01",
                "selection_mode": "explicit_list",
                "requested_identities": ["qa_acct_01", "qa_acct_02", "qa_acct_03", "qa_acct_04"],
                "already_completed_identities": [],
                "max_identities_limit": 4,
                "expected_version_code": 10,
            },
        })
    if url.endswith("/renew"):
        return 200, json.dumps({"ok": True, "job_status": "running", "yield_for_express": False})
    if url.endswith("/checkpoint"):
        checkpoint_calls.append(payload.get("opaque_id"))
        reached = len(checkpoint_calls) >= 2
        return 200, json.dumps({"ok": True, "stop_quota_reached": reached})
    if url.endswith("/complete"):
        return 200, json.dumps({"ok": True, "status": "succeeded"})
    return 404, "{}"

def fake_adb(args, timeout=15):
    sub = " ".join(args)
    if "get-state" in sub: return 0, "device", ""
    if "ro.product.model" in sub: return 0, "TINNO P780", ""
    if "ro.build.version.release" in sub: return 0, "11", ""
    if "ro.build.version.sdk" in sub: return 0, "30", ""
    if "dumpsys battery" in sub: return 0, "  level: 85\\n  temperature: 340", ""
    if "df -k /data" in sub: return 0, "Filesystem 1K-blocks Used Available Use% Mounted on\\n/dev/dm-0 90000000 10000000 80000000 11% /data", ""
    if "dumpsys connectivity" in sub: return 0, "WIFI state: CONNECTED/CONNECTED VALIDATED", ""
    if "pm path" in sub: return 0, f"package:/data/app/{SIM_PKG}/base.apk", ""
    if "dumpsys package" in sub: return 0, "versionCode=10\\nversionName=1.0.10", ""
    if "dumpsys window" in sub: return 0, f"mCurrentFocus=Window{{1 u0 {SIM_PKG}/.MainActivity}}", ""
    if "pidof" in sub: return 0, "8123", ""
    if "uiautomator dump" in sub: return 0, "dumped", ""
    if "cat /sdcard/gootester_ui.xml" in sub:
        return 0, f'<hierarchy><node package="{SIM_PKG}" content-desc="qa_identity:{active_id[0]}" bounds="[0,0][200,100]" /></hierarchy>', ""
    if "dumpsys meminfo" in sub: return 0, "TOTAL PSS: 90112", ""
    if "dumpsys gfxinfo" in sub: return 0, "Total frames rendered: 60\\nJanky frames: 1 (1.67%)", ""
    if "logcat -d -b crash" in sub: return 0, "", ""
    if "logcat -d -t" in sub: return 0, f"I ActivityManager: Displayed {SIM_PKG}", ""
    return 0, "Success", ""

def sw(_s, _p, ident):
    active_id[0] = ident.id
    return True, "ok"

with tempfile.TemporaryDirectory() as td:
    cfg = DaemonConfig(
        cloud_url="http://127.0.0.1:8787",
        device_id="dev_p780_py_01",
        device_secret="synthetic_py_secret_1234567890",
        adb_serial="SIMSERIAL01",
        state_dir=Path(td),
        authorized_packages=frozenset({SIM_PKG}),
    )
    res = run_v12c_daemon_cycle(
        cfg,
        inventory=[ApprovedIdentity(id=f"qa_acct_{i:02d}", display_label=f"Acct {i}", status="enabled") for i in range(1, 5)],
        http_fn=fake_http,
        runner_fn=fake_adb,
        sleep_fn=lambda _: None,
        identity_switch_fn=sw,
        lease_lock=LocalDeviceLeaseLock(),
        allow_screenshots=False,
    )
    print(json.dumps({"ok": res.get("ok"), "checkpoints": checkpoint_calls}))
`;
    const pyOut = execFileSync("python3", ["-c", pyScript], { encoding: "utf8" }).trim();
    const pyResult = JSON.parse(pyOut);
    assert.deepEqual(
      pyResult.checkpoints,
      ["qa_acct_01", "qa_acct_02"],
      "Daemon must immediately stop identity switches after server signals stop_quota_reached=true"
    );
  } finally {
    db.close();
  }
});

// ============================================================================
// TEST 3: Real-Time Live Status (`GET /api/app/campaigns/:id/live-status`)
// ============================================================================
test("ORCH-03: GET /api/app/campaigns/:id/live-status returns exact contract, expanded #1..#12 slots, polling cadence, fallback without .batch & 403 tenant isolation", async () => {
  const { db, env, alice, bobCookie, seedCampaign, apiCall } = await seedHarness({ identitiesCount: 20 });
  const t0 = Date.parse("2026-11-10T10:00:00.000Z");

  try {
    await seedCampaign({
      id: "camp_live",
      tier: "basic",
      pkg: "com.takolingo.app",
      name: "TakoLingo",
      setupState: "ready_for_recruitment",
    });

    // Seed an active running job with 12 accounts (5 completed, 7 remaining)
    const jobRes = await schedulePlanCompliantQaJob(env, alice, "camp_live", {
      login_recipe_mode: "intent_qa_fixture",
      nowMs: t0,
    });
    assert.equal(jobRes.ok, true);
    const jobId = jobRes.job.id;

    await db
      .prepare(`UPDATE qa_jobs SET status = 'running', attempt_no = 1, lease_started_at = ?, updated_at = ? WHERE id = ?`)
      .bind(new Date(t0).toISOString(), new Date(t0 + 60000).toISOString(), jobId)
      .run();

    for (let i = 1; i <= 5; i++) {
      const startIso = new Date(t0 + (i - 1) * 16000).toISOString();
      const endIso = new Date(t0 + (i - 1) * 16000 + 15453).toISOString();
      const qaiId = `qai_live_${i}`;
      await db
        .prepare(
          `INSERT INTO qa_attempt_identities (
             id, job_id, attempt_no, opaque_id, sequence_no, lifecycle_state,
             session_verified, anonymous_smoke, started_at, completed_at, checkpoint_at
           ) VALUES (?, ?, 1, ?, ?, 'completed', 1, 0, ?, ?, ?)`
        )
        .bind(qaiId, jobId, `qa_acct_${String(i).padStart(2, "0")}`, i, startIso, endIso, endIso)
        .run();

      await db
        .prepare(
          `INSERT INTO qa_case_results (
             id, attempt_identity_id, job_id, attempt_no, case_id, severity, outcome, duration_ms, metrics_json
           ) VALUES (?, ?, ?, 1, 'tc_launch_nav', 'high', 'passed', 1200, ?)`
        )
        .bind(`qcr_live_${i}`, qaiId, jobId, JSON.stringify({ cold_start_ms: 820 + i, ram_pss_mb: 112.5 }))
        .run();
    }

    // Seed a verified run + real screenshot artifact
    await db
      .prepare(
        `INSERT INTO qa_runs (
           id, job_id, attempt_no, campaign_id, release_id, device_id,
           outcome, evidence_status, ram_pss_mb, ram_status, crash_count, crash_status, anr_count, anr_status
         ) VALUES ('run_live_1', ?, 1, 'camp_live', 'rel_camp_live', ?, 'passed', 'verified', 108.4, 'measured', 0, 'measured', 0, 'measured')`
      )
      .bind(jobId, DEV_ID)
      .run();

    const artSha = await sha256Hex("fake-png-bytes");
    await db
      .prepare(
        `INSERT INTO qa_artifacts (
           id, run_id, kind, storage_ref, sha256, byte_size, redacted, artifact_status, case_id, opaque_id
         ) VALUES ('art_shot_01', 'run_live_1', 'screenshot', 'r2://shot01.png', ?, 151372, 1, 'present', 'tc_launch_nav', 'qa_acct_01'),
                  ('art_missing_02', 'run_live_1', 'screenshot', 'missing://none', 'missing', 0, 1, 'missing', 'tc_launch_nav', 'qa_acct_02')`
      )
      .bind(artSha)
      .run();

    // 1. Live running HTTP request
    const res = await apiCall("/api/app/campaigns/camp_live/live-status");
    assert.equal(res.status, 200, JSON.stringify(res.data));
    assert.equal(res.headers.get("Cache-Control"), "no-store");
    assert.equal(res.data.ok, true);
    assert.equal(res.data.campaign_id, "camp_live");
    assert.equal(res.data.app_name, "TakoLingo");
    assert.equal(res.data.app_package, "com.takolingo.app");
    assert.equal(res.data.pipeline_stage, "testing_live");
    assert.equal(res.data.recommended_poll_ms, 3000);

    // Plan rules
    assert.equal(res.data.plan_rules.tier, "basic");
    assert.equal(res.data.plan_rules.name, "Basic");
    assert.equal(res.data.plan_rules.target_testers, 12);
    assert.equal(res.data.plan_rules.service_days, 14);
    assert.equal(res.data.plan_rules.buffer_days, 0);
    assert.equal(res.data.plan_rules.total_window_days, 14);
    assert.equal(res.data.plan_rules.available_device_identities, 20);
    assert.equal(res.data.plan_rules.effective_account_cap, 12);
    assert.equal(res.data.plan_rules.entitlement_active, true);
    assert.equal(res.data.plan_rules.auto_stop_enabled, true);

    // 5-step setup checklist
    assert.equal(res.data.setup_checklist.total_count, 5);
    assert.equal(res.data.setup_checklist.completed_count, 5);
    assert.equal(res.data.setup_checklist.all_complete, true);
    assert.deepEqual(
      res.data.setup_checklist.steps.map((s) => s.key),
      ["plan", "app", "group", "optin", "review"]
    );

    // Expanded #1..#12 live slot grid
    assert.equal(res.data.live_job.id, jobId);
    assert.equal(res.data.live_job.status, "running");
    assert.equal(res.data.live_job.target_accounts, 12);
    assert.equal(res.data.live_job.plan_limit, 12);
    assert.equal(res.data.live_job.completed_accounts, 5);
    assert.equal(res.data.live_job.verified_accounts, 5);
    assert.equal(res.data.live_job.progress_pct, 42);
    assert.equal(res.data.live_job.stopped_by_plan_limit, false);
    assert.equal(res.data.live_job.accounts.length, 12);
    assert.equal(res.data.live_job.accounts[0].status, "completed");
    assert.equal(res.data.live_job.accounts[0].duration_ms, 15453);
    assert.equal(res.data.live_job.accounts[4].status, "completed");
    assert.equal(res.data.live_job.accounts[5].status, "running", "Next unstarted slot #6 must be running while job is live");
    assert.equal(res.data.live_job.accounts[5].label, "Account #6");
    assert.equal(res.data.live_job.accounts[6].status, "queued");
    assert.equal(res.data.live_job.accounts[11].status, "queued");

    // Health summary & screenshots (missing artifacts excluded!)
    assert.equal(res.data.health_summary.total_runs, 1);
    assert.equal(res.data.health_summary.total_screenshots, 1);
    assert.equal(res.data.health_summary.crashes_detected, 0);
    assert.equal(res.data.health_summary.anrs_detected, 0);
    assert.equal(res.data.health_summary.latest_memory_mb, 108.4);
    assert.ok(res.data.health_summary.latest_cold_start_ms >= 820);
    assert.equal(res.data.health_summary.device_online, true);
    assert.equal(res.data.latest_screenshots.length, 1);
    assert.equal(res.data.latest_screenshots[0].raw_url, "/api/app/artifacts/art_shot_01/raw");
    assert.equal(res.data.manual_run.allowed, false);
    assert.equal(res.data.manual_run.reason, "QA_JOB_ALREADY_ACTIVE");

    // 2. Complete slots 6..12 and mark job succeeded -> stopped_by_plan_limit = true & recommended_poll_ms = 30000
    for (let i = 6; i <= 12; i++) {
      const doneIso = new Date(t0 + i * 16000).toISOString();
      await db
        .prepare(
          `INSERT INTO qa_attempt_identities (
             id, job_id, attempt_no, opaque_id, sequence_no, lifecycle_state,
             session_verified, anonymous_smoke, started_at, completed_at, checkpoint_at
           ) VALUES (?, ?, 1, ?, ?, 'completed', 1, 0, ?, ?, ?)`
        )
        .bind(`qai_live_${i}`, jobId, `qa_acct_${String(i).padStart(2, "0")}`, i, doneIso, doneIso, doneIso)
        .run();
    }
    await db
      .prepare(`UPDATE qa_jobs SET status = 'succeeded', aggregate_outcome = 'complete', completed_at = datetime('now', '-20 minutes') WHERE id = ?`)
      .bind(jobId)
      .run();

    const idleRes = await apiCall("/api/app/campaigns/camp_live/live-status");
    assert.equal(idleRes.status, 200);
    assert.equal(idleRes.data.recommended_poll_ms, 30000);
    assert.equal(idleRes.data.pipeline_stage, "daily_monitoring");
    assert.equal(idleRes.data.live_job.completed_accounts, 12);
    assert.equal(idleRes.data.live_job.progress_pct, 100);
    assert.equal(idleRes.data.live_job.stopped_by_plan_limit, true);
    assert.equal(idleRes.data.manual_run.allowed, true);

    // 3. Cross-tenant isolation: Bob MUST get 403 FORBIDDEN!
    const bobRes = await apiCall("/api/app/campaigns/camp_live/live-status", { cookie: bobCookie });
    assert.equal(bobRes.status, 403);
    assert.equal(bobRes.data.error.code, "FORBIDDEN");

    // 4. Mock DB lacking `.batch()` works via Promise.all fallback!
    const noBatchEnv = {
      ...env,
      DB: { prepare: (sql) => db.prepare(sql) },
    };
    const fallbackStatus = await getCampaignLiveStatusV14(noBatchEnv, alice, "camp_live");
    assert.equal(fallbackStatus.ok, true);
    assert.equal(fallbackStatus.plan_rules.target_testers, 12);
  } finally {
    db.close();
  }
});

// ============================================================================
// TEST 4: Customer Self-Serve Trigger (`POST /api/app/campaigns/:id/qa-run`)
// ============================================================================
test("ORCH-04: POST /api/app/campaigns/:id/qa-run enforces CSRF, entitlement (402), active dedup (409), 15m cooldown (429) & tenant isolation (403)", async () => {
  const { db, aliceCookie, bobCookie, seedCampaign, apiCall } = await seedHarness({ identitiesCount: 20 });

  try {
    await seedCampaign({ id: "camp_trigger", tier: "basic" });
    await seedCampaign({ id: "camp_unpaid", tier: "basic", entitled: false });

    // 1. Missing CSRF Origin header -> 403
    const noCsrf = await apiCall("/api/app/campaigns/camp_trigger/qa-run", {
      method: "POST",
      origin: null,
      body: {},
    });
    assert.equal(noCsrf.status, 403);

    // 2. Unentitled campaign -> 402 NO_ACTIVE_ENTITLEMENT
    const unpaid = await apiCall("/api/app/campaigns/camp_unpaid/qa-run", {
      method: "POST",
      body: {},
    });
    assert.equal(unpaid.status, 402);
    assert.equal(unpaid.data.error.code, "NO_ACTIVE_ENTITLEMENT");

    // 3. Cross-tenant Bob -> 403 FORBIDDEN
    const crossTenant = await apiCall("/api/app/campaigns/camp_trigger/qa-run", {
      method: "POST",
      cookie: bobCookie,
      body: {},
    });
    assert.equal(crossTenant.status, 403);
    assert.equal(crossTenant.data.error.code, "FORBIDDEN");

    // 4. Valid customer manual trigger -> 201 queued (defaults to anonymous_guest_flow for standard customer app)
    const okRun = await apiCall("/api/app/campaigns/camp_trigger/qa-run", {
      method: "POST",
      cookie: aliceCookie,
      body: {},
    });
    assert.equal(okRun.status, 201, JSON.stringify(okRun.data));
    assert.equal(okRun.data.ok, true);
    assert.equal(okRun.data.job.status, "queued");
    assert.equal(okRun.data.job.login_recipe_mode, "anonymous_guest_flow");
    assert.equal(okRun.data.job.allow_anonymous_smoke, true);
    assert.equal(okRun.data.job.queue_lane, "L0_express");
    assert.equal(okRun.data.plan_rules.target_testers, 12);

    // 5. Duplicate active job -> 409 QA_JOB_ALREADY_ACTIVE with active_job_id
    const dupRun = await apiCall("/api/app/campaigns/camp_trigger/qa-run", {
      method: "POST",
      body: {},
    });
    assert.equal(dupRun.status, 409);
    assert.equal(dupRun.data.error.code, "QA_JOB_ALREADY_ACTIVE");
    assert.equal(dupRun.data.error.details?.active_job_id || dupRun.data.active_job_id, okRun.data.job.id);

    // 6. Complete job just now -> immediate re-trigger hits 15-minute cooldown (429 QA_RUN_COOLDOWN)
    await db
      .prepare(`UPDATE qa_jobs SET status = 'succeeded', aggregate_outcome = 'complete', completed_at = datetime('now', '-2 minutes'), updated_at = datetime('now', '-2 minutes') WHERE id = ?`)
      .bind(okRun.data.job.id)
      .run();

    const cooldownRun = await apiCall("/api/app/campaigns/camp_trigger/qa-run", {
      method: "POST",
      body: {},
    });
    assert.equal(cooldownRun.status, 429);
    assert.equal(cooldownRun.data.error.code, "QA_RUN_COOLDOWN");
    assert.ok(cooldownRun.data.cooldown_remaining_sec > 600 && cooldownRun.data.cooldown_remaining_sec <= 900);
    const retryAfter = Number(cooldownRun.headers.get("Retry-After") || 0);
    assert.ok(retryAfter > 600 && retryAfter <= 900, `Expected ~13m Retry-After, got ${retryAfter}`);
  } finally {
    db.close();
  }
});

// ============================================================================
// TEST 5: Auto-Orchestration on Setup Accepted (`reviewCampaignSetup`)
// ============================================================================
test("ORCH-05: reviewCampaignSetup auto-assigns strictly <= 12 testers on Basic (even with 20 available), starts Day-1 window & schedules Day-1 QA", async () => {
  const { db, env, alice, admin, seedCampaign } = await seedHarness({ identitiesCount: 20 });

  try {
    // Seed 20 real consented testers (10 US + 10 GB)
    for (let i = 1; i <= 20; i++) {
      const region = i <= 10 ? ["US"] : ["GB"];
      const reg = await registerConsentedTester(env, admin, {
        pseudonym_alias: `OrchTester_${String(i).padStart(2, "0")}`,
        consent_version: "v12-2026-11-25",
        regions: region,
        capacity_limit: 5,
        identity_dedup_key: `orch-tester-fp-${i}`,
      });
      assert.equal(reg.ok, true, JSON.stringify(reg));
    }

    // Basic campaign (target_testers = 12, service_days = 14, buffer_days = 0) targeting US & GB
    await seedCampaign({
      id: "camp_auto_basic",
      tier: "basic",
      setupState: "missing",
      targetCountries: ["US", "GB"],
    });

    const att = await saveSetupAttestation(env, alice, "camp_auto_basic", {
      group_confirmed: true,
      target_countries: ["US", "GB"],
      play_optin_url: "https://play.google.com/apps/testing/com.example.camp_auto_basic",
    });
    assert.equal(att.ok, true);

    // Operator accepts setup (default auto_orchestrate = true!)
    const rev = await reviewCampaignSetup(env, admin, "camp_auto_basic", {
      decision: "ready_for_recruitment",
      reason: "Play Console group and closed testing opt-in link verified",
    });
    assert.equal(rev.ok, true, JSON.stringify(rev));
    assert.equal(rev.setup_state, "ready_for_recruitment");
    assert.equal(rev.service_window_started, true);
    assert.ok(rev.orchestration);
    assert.equal(rev.orchestration.ok, true);
    assert.equal(rev.orchestration.assigned_testers_count, 12, "Must strictly cap auto-assignment at 12 (Basic), never 20!");
    assert.equal(rev.orchestration.service_window_status, "active");
    assert.ok(rev.orchestration.service_window_id);
    assert.ok(rev.orchestration.qa_job_id, "Day-1 QA job should be auto-scheduled when device + release exist");

    // Verify exact DB counts
    const assignedCnt = await db
      .prepare("SELECT COUNT(*) AS cnt FROM tester_assignments WHERE campaign_id = 'camp_auto_basic'")
      .first("cnt");
    assert.equal(assignedCnt, 12);

    const winRow = await db
      .prepare("SELECT * FROM service_windows WHERE campaign_id = 'camp_auto_basic' AND attempt_no = 1")
      .first();
    assert.ok(winRow);
    assert.equal(winRow.status, "active");
    assert.equal(winRow.service_days, 14);
    assert.equal(winRow.buffer_days, 0);
    assert.ok(winRow.started_at);

    // Re-running autoOrchestrateOnSetupAccepted is idempotent (never over-assigns or duplicates window/job)
    const replay = await autoOrchestrateOnSetupAccepted(env, "camp_auto_basic", admin);
    assert.equal(replay.ok, true);
    assert.equal(replay.assigned_testers_count, 0);
    const assignedAfterReplay = await db
      .prepare("SELECT COUNT(*) AS cnt FROM tester_assignments WHERE campaign_id = 'camp_auto_basic'")
      .first("cnt");
    assert.equal(assignedAfterReplay, 12);
  } finally {
    db.close();
  }
});

// ============================================================================
// TEST 6: Production Composer Clean Copy
// ============================================================================
test("ORCH-06: Production composer prose contains ZERO 'in D1' or 'counts_toward_human_testers = false' leaks while JSON metadata stays false", async () => {
  const { db, env, seedCampaign } = await seedHarness({ identitiesCount: 12 });

  try {
    // Case A: Campaign with verified hardware run and NO feedback (hits L315, L375, L395)
    await seedCampaign({ id: "camp_prose_1", tier: "standard", pkg: "com.example.prose1", name: "Prose One" });
    await db
      .prepare(`INSERT INTO qa_jobs (id, campaign_id, release_id, app_package, status, aggregate_outcome) VALUES ('job_prose_1', 'camp_prose_1', 'rel_camp_prose_1', 'com.example.prose1', 'succeeded', 'complete')`)
      .run();
    await db
      .prepare(
        `INSERT INTO qa_runs (
           id, job_id, attempt_no, campaign_id, release_id, device_id,
           outcome, evidence_status, ram_pss_mb, ram_status, jank_pct, jank_status,
           crash_count, crash_status, anr_count, anr_status
         ) VALUES ('run_prose_1', 'job_prose_1', 1, 'camp_prose_1', 'rel_camp_prose_1', ?, 'passed', 'verified', 102.3, 'measured', 0.9, 'measured', 0, 'measured', 0, 'measured')`
      )
      .bind(DEV_ID)
      .run();

    // Case B: Campaign with 2 releases and NO feedback (hits L315, L372)
    await seedCampaign({ id: "camp_prose_2", tier: "basic", pkg: "com.example.prose2", name: "Prose Two" });
    await db
      .prepare(
        `INSERT INTO app_releases (id, campaign_id, app_package, version_name, version_code, source_origin, created_by)
         VALUES ('rel_prose_2b', 'camp_prose_2', 'com.example.prose2', '1.0.1', 11, 'web_console', 'usr_alice')`
      )
      .run();

    for (const cid of ["camp_prose_1", "camp_prose_2"]) {
      const comp = await composeProductionAccessAnswers(env, cid);
      assert.equal(comp.ok, true, JSON.stringify(comp));

      // JSON metadata strictly intact!
      assert.equal(comp.provenance.counts_toward_human_testers, false);
      assert.equal(comp.p780_hardware_summary.counts_toward_human_testers, false);
      assert.equal(comp.sections[3].facts_used.counts_toward_human_testers, false);

      // Zero internal jargon leaked into Answer 1–4 prose or warnings!
      const allProse = [
        comp.answers.recruitment_and_tester_profile,
        comp.answers.engagement_and_testing_methodology,
        comp.answers.feedback_collected_and_iterations_shipped,
        comp.answers.production_readiness_and_hardware_stability,
        ...comp.missing_evidence_warnings,
      ].join("\n");

      assert.equal(allProse.includes("in D1"), false, `Leaked 'in D1' in ${cid}: ${allProse}`);
      assert.equal(
        allProse.includes("counts_toward_human_testers = false"),
        false,
        `Leaked 'counts_toward_human_testers = false' in ${cid}: ${allProse}`
      );
    }

    const comp1 = await composeProductionAccessAnswers(env, "camp_prose_1");
    assert.ok(
      comp1.answers.production_readiness_and_hardware_stability.includes(
        "automated device checks — counted separately from real human testers"
      )
    );
  } finally {
    db.close();
  }
});
