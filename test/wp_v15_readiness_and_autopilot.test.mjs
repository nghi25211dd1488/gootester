/**
 * test/wp_v15_readiness_and_autopilot.test.mjs
 * ----------------------------------------------------------------------------
 * Comprehensive verification suite for GOOtester Wave V15:
 * - Play Readiness Score (0–100 across 6 weighted observed signals + band)
 * - 14-Day Streak Shield Auto-Replacement Sweep (quota, region, capacity, holds, idempotency)
 * - Proactive Milestone Email Autopilot (Day 1, Day 7, Day 14, Crash Alert, dedupe, retry on failure)
 * - Worker route (`GET /api/app/campaigns/:id/readiness`) & `scheduled()` cron integration
 * - Release-linked Production Access Co-Pilot answers & single-release iteration warning
 * - Strict tenant isolation, INV-01 / C-025 truthfulness, zero internal jargon leaks
 */

import test from "node:test";
import assert from "node:assert/strict";

import worker from "../src/worker.js";
import { createMigratedD1 } from "./helpers/local_d1.mjs";
import {
  computePlayReadinessScore,
  computePlayReadinessScoreInternal,
  dispatchProactiveMilestoneEmails,
  runDropoutAutoReplacementSweep,
} from "../src/lib/readiness_engine.js";
import { composeProductionAccessAnswers } from "../src/lib/production_composer_v12e.js";
import { registerDevice } from "../src/lib/hardware_queue.js";
import { sha256Hex } from "../src/lib/evidence_qa.js";
import { hashPasswordV12 } from "../src/lib/crypto_utils.js";

const ORIGIN = "https://staging.example.test";
const DASHBOARD_ORIGIN = "https://dashboard.gootester.com";
const DEV_ID = "dev_p780_v15_01";
const DEV_SECRET = "synthetic_v15_device_secret_2026_01";
const MS_PER_DAY = 24 * 60 * 60 * 1000;

async function createSessionCookie(db, userId, rawToken) {
  const sessionHash = await sha256Hex(rawToken);
  await db
    .prepare(
      `INSERT INTO sessions (token, session_hash, user_id, ip_address, user_agent, expires_at, idle_expires_at, auth_version)
       VALUES (?, ?, ?, '198.51.100.77', 'V15Test/1.0', datetime('now', '+2 days'), datetime('now', '+12 hours'), 1)`
    )
    .bind(`sess_${sessionHash.slice(0, 16)}`, sessionHash, userId)
    .run();
  return `gootester_session=${rawToken}`;
}

async function seedHarness({ withEmailHook = true } = {}) {
  const db = createMigratedD1();
  const sentEmails = [];
  const env = {
    DB: db,
    APP_ENV: "test",
    ALLOWED_ORIGINS: ORIGIN,
    DASHBOARD_ORIGIN,
    WORKER_DEVICE_KEYS_JSON: JSON.stringify({ [DEV_ID]: DEV_SECRET }),
    ...(withEmailHook
      ? {
          EMAIL_DELIVERY_HOOK: async (payload) => {
            sentEmails.push(payload);
          },
        }
      : {}),
  };

  const passHash = await hashPasswordV12("StrongPass!V15Test2026");
  await db
    .prepare(
      `INSERT INTO users (id, email, name, auth_provider, email_verified, account_state, password_hash, role, auth_version)
       VALUES ('usr_alice', 'alice@example.test', 'Alice Dev', 'email', 1, 'active', ?, 'customer', 1),
              ('usr_bob', 'bob@example.test', 'Bob Tenant', 'email', 1, 'active', ?, 'customer', 1),
              ('usr_unverified', 'unverified@example.test', 'Unverified Dev', 'email', 0, 'active', ?, 'customer', 1),
              ('usr_suspended', 'suspended@example.test', 'Suspended Dev', 'email', 1, 'suspended', ?, 'customer', 1),
              ('usr_admin', 'admin@example.test', 'Ops Admin', 'email', 1, 'active', ?, 'admin', 1)`
    )
    .bind(passHash, passHash, passHash, passHash, passHash)
    .run();

  const alice = await db.prepare("SELECT * FROM users WHERE id = 'usr_alice'").first();
  const bob = await db.prepare("SELECT * FROM users WHERE id = 'usr_bob'").first();
  const admin = await db.prepare("SELECT * FROM users WHERE id = 'usr_admin'").first();

  const aliceCookie = await createSessionCookie(db, "usr_alice", "tok_alice_v15_0001");
  const bobCookie = await createSessionCookie(db, "usr_bob", "tok_bob_v15_000002");
  const adminCookie = await createSessionCookie(db, "usr_admin", "tok_admin_v15_0003");

  await registerDevice(env, {
    device_id: DEV_ID,
    label: "TINNO P780 V15 Lab",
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

  async function seedCampaign({
    id,
    userId = "usr_alice",
    pkg = `com.example.${id}`,
    name = `App ${id}`,
    tier = "standard",
    entitled = true,
    holdState = "none",
    status = "active",
    setupState = "ready_for_recruitment",
    groupConfirmed = 1,
    playOptinUrl = `https://play.google.com/apps/testing/com.example.${id}`,
    targetCountries = ["US"],
    seedSetupReview = true,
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
         ) VALUES (?, ?, ?, ?, '1.0.0', 1, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, 'v12_verified')`
      )
      .bind(
        id,
        userId,
        pkg,
        name,
        tier,
        planDefaults.cents / 100,
        entitled ? "paid" : "unpaid",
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
      await db
        .prepare(
          `INSERT INTO campaign_entitlements (
             id, campaign_id, user_id, source_type, order_id, plan_tier,
             testers_target, duration_days, buffer_days, status
           ) VALUES (?, ?, ?, 'dodo_paid', ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          `ent_${id}`,
          id,
          userId,
          `ord_${id}`,
          tier,
          planDefaults.testers,
          planDefaults.days,
          planDefaults.buffer,
          holdState !== "none" ? "disputed" : "active"
        )
        .run();
    }

    if (seedSetupReview && setupState === "ready_for_recruitment") {
      await db
        .prepare(
          `INSERT INTO campaign_setup_reviews (
             id, campaign_id, group_saved_attested, countries_saved_attested, admin_review_state
           ) VALUES (?, ?, ?, 1, 'accepted')`
        )
        .bind(`srw_${id}`, id, groupConfirmed)
        .run();
    }
  }

  async function seedServiceWindow({
    id,
    campaignId,
    attemptNo = 1,
    tier = "standard",
    serviceDays = 14,
    bufferDays = 2,
    status = "active",
    startedAt,
    endedAt = null,
  }) {
    const startIso = startedAt || new Date().toISOString();
    const startMs = Date.parse(startIso);
    const serviceEndIso = new Date(startMs + serviceDays * MS_PER_DAY).toISOString();
    const bufferEndIso = new Date(startMs + (serviceDays + bufferDays) * MS_PER_DAY).toISOString();
    await db
      .prepare(
        `INSERT INTO service_windows (
           id, campaign_id, attempt_no, plan_tier, service_days, buffer_days,
           status, setup_ready_at, recruitment_started_at, started_at, service_end_at, buffer_end_at, ended_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        campaignId,
        attemptNo,
        tier,
        serviceDays,
        bufferDays,
        status,
        startIso,
        startIso,
        startIso,
        serviceEndIso,
        bufferEndIso,
        endedAt
      )
      .run();
  }

  async function seedTester({
    id,
    alias = `Tester ${id}`,
    regions = ["US"],
    capacityLimit = 3,
    status = "active",
    consentState = "consented",
    consentedAt = new Date().toISOString(),
    identityVerified = 1,
    provenance = "operator_verified",
  }) {
    await db
      .prepare(
        `INSERT INTO testers (
           id, pseudonym_alias, status, consent_state, consent_version, consented_at,
           identity_verified, regions_json, capacity_limit, provenance
         ) VALUES (?, ?, ?, ?, 'v12a-2026', ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        alias,
        status,
        consentState,
        consentedAt,
        identityVerified,
        JSON.stringify(regions),
        capacityLimit,
        provenance
      )
      .run();
  }

  async function seedAssignment({
    id,
    campaignId,
    serviceWindowId = null,
    attemptNo = 1,
    testerId,
    alias = `Tester ${testerId}`,
    region = "US",
    state = "active_observed",
    replacedAssignmentId = null,
    assignedBy = "usr_admin",
    endedAt = null,
    withOptInEvent = true,
  }) {
    await db
      .prepare(
        `INSERT INTO tester_assignments (
           id, campaign_id, service_window_id, attempt_no, tester_id, pseudonym_alias,
           matched_region, state, replaced_assignment_id, assigned_by, ended_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        campaignId,
        serviceWindowId,
        attemptNo,
        testerId,
        alias,
        region,
        state,
        replacedAssignmentId,
        assignedBy,
        endedAt
      )
      .run();

    if (withOptInEvent && (state === "active_observed" || state === "opt_in_reported")) {
      await db
        .prepare(
          `INSERT INTO tester_optin_events (
             id, campaign_id, assignment_id, tester_id, event_type, observed_at,
             source, verification_state, provenance
           ) VALUES (?, ?, ?, ?, 'opt_in', datetime('now'), 'operator_observed', 'verified_source', 'operator_verified')`
        )
        .bind(`tev_${id}`, campaignId, id, testerId)
        .run();
    }
  }

  async function seedRelease({ id, campaignId, pkg = `com.example.${campaignId}`, versionName, versionCode }) {
    await db
      .prepare(
        `INSERT INTO app_releases (id, campaign_id, app_package, version_name, version_code, source_origin, created_by)
         VALUES (?, ?, ?, ?, ?, 'web_console', 'usr_alice')`
      )
      .bind(id, campaignId, pkg, versionName, versionCode)
      .run();
  }

  async function seedVerifiedRun({
    runId,
    jobId,
    campaignId,
    releaseId = null,
    pkg = `com.example.${campaignId}`,
    outcome = "passed",
    crashCount = 0,
    anrCount = 0,
    completedAt = new Date().toISOString(),
  }) {
    await db
      .prepare(
        `INSERT INTO qa_jobs (id, campaign_id, release_id, app_package, status, aggregate_outcome)
         VALUES (?, ?, ?, ?, 'succeeded', 'complete')`
      )
      .bind(jobId, campaignId, releaseId, pkg)
      .run();
    await db
      .prepare(
        `INSERT INTO qa_runs (
           id, job_id, attempt_no, campaign_id, release_id, device_id,
           outcome, evidence_status, ram_pss_mb, ram_status, jank_pct, jank_status,
           crash_count, crash_status, anr_count, anr_status, started_at, completed_at
         ) VALUES (?, ?, 1, ?, ?, ?, ?, 'verified', 95.4, 'measured', 1.2, 'measured', ?, 'measured', ?, 'measured', ?, ?)`
      )
      .bind(runId, jobId, campaignId, releaseId, DEV_ID, outcome, crashCount, anrCount, completedAt, completedAt)
      .run();
  }

  async function apiCall(pathname, { method = "GET", cookie = aliceCookie, origin = ORIGIN } = {}) {
    const headers = {};
    if (origin !== null) headers.Origin = origin;
    if (cookie) headers.Cookie = cookie;
    const req = new Request(`${ORIGIN}${pathname}`, { method, headers });
    const resp = await worker.fetch(req, env);
    const data = await resp.json();
    return { status: resp.status, headers: resp.headers, data };
  }

  return {
    db,
    env,
    sentEmails,
    alice,
    bob,
    admin,
    aliceCookie,
    bobCookie,
    adminCookie,
    seedCampaign,
    seedServiceWindow,
    seedTester,
    seedAssignment,
    seedRelease,
    seedVerifiedRun,
    apiCall,
  };
}

// ============================================================================
// 1. Play Readiness Score Signals, Bands, Truthfulness & Jargon Scan
// ============================================================================

test("V15-1: Play Readiness Score evaluates all 6 signals accurately across fresh, mid-test, ready, and crash-blocked states", async () => {
  const h = await seedHarness();
  try {
    const baseNowMs = Date.parse("2026-11-27T12:00:00.000Z");

    // Case A: Fresh incomplete campaign -> needs_attention, device_stability = not_measured
    await h.seedCampaign({
      id: "camp_fresh",
      tier: "standard",
      setupState: "missing",
      groupConfirmed: 0,
      playOptinUrl: "",
      seedSetupReview: false,
    });
    const fresh = await computePlayReadinessScoreInternal(h.env, "camp_fresh", { nowMs: baseNowMs });
    assert.equal(fresh.ok, true);
    assert.equal(fresh.band, "needs_attention");
    assert.equal(fresh.score, 3); // only 3 pts baseline from feedback_loop
    assert.equal(fresh.signals.length, 6);
    assert.equal(fresh.signals.find((s) => s.key === "device_stability").status, "not_measured");
    assert.equal(fresh.signals.find((s) => s.key === "device_stability").points, 0);
    assert.equal(fresh.provenance.source, "observed_records_only");
    assert.equal(fresh.provenance.automated_runs_count_as_human_testers, false);
    assert.equal(fresh.provenance.production_approval_guaranteed, false);
    assert.equal(fresh.provenance.truthfulness_invariant, "INV-01");
    assert.ok(fresh.next_actions.length > 0 && fresh.next_actions.length <= 4);

    // Case B: Mid-test Standard campaign (Day 6, 15 active testers, 1 release, 1/2 resolved feedback, 0 crashes) -> on_track
    await h.seedCampaign({ id: "camp_mid", tier: "standard" });
    await h.seedServiceWindow({
      id: "sw_mid",
      campaignId: "camp_mid",
      tier: "standard",
      serviceDays: 14,
      bufferDays: 2,
      status: "active",
      startedAt: new Date(baseNowMs - 6 * MS_PER_DAY).toISOString(),
    });
    for (let i = 1; i <= 15; i++) {
      const tid = `tst_mid_${i}`;
      await h.seedTester({ id: tid, alias: `MidTester ${i}` });
      await h.seedAssignment({
        id: `asg_mid_${i}`,
        campaignId: "camp_mid",
        serviceWindowId: "sw_mid",
        testerId: tid,
        alias: `MidTester ${i}`,
      });
    }
    await h.seedRelease({ id: "rel_mid_1", campaignId: "camp_mid", versionName: "1.0.0", versionCode: 1 });
    await h.db
      .prepare(
        `INSERT INTO v12b_tester_feedback (id, campaign_id, release_id, participant_alias, severity, category, body, status)
         VALUES ('fb_mid_1', 'camp_mid', 'rel_mid_1', 'MidTester 1', 'minor', 'usability', 'Font slightly small on login', 'resolved'),
                ('fb_mid_2', 'camp_mid', 'rel_mid_1', 'MidTester 2', 'major', 'bug', 'Back button double-taps', 'open'),
                ('fb_mid_redacted', 'camp_mid', 'rel_mid_1', 'MidTester 3', 'info', 'general', 'Redacted item', 'redacted')`
      )
      .run();
    await h.seedVerifiedRun({
      runId: "run_mid_1",
      jobId: "job_mid_1",
      campaignId: "camp_mid",
      releaseId: "rel_mid_1",
      crashCount: 0,
      anrCount: 0,
      completedAt: new Date(baseNowMs - 1 * MS_PER_DAY).toISOString(),
    });

    const mid = await computePlayReadinessScoreInternal(h.env, "camp_mid", { nowMs: baseNowMs });
    assert.equal(mid.ok, true);
    assert.equal(mid.band, "on_track");
    assert.equal(mid.signals.find((s) => s.key === "human_buffer").points, 25);
    assert.equal(mid.signals.find((s) => s.key === "streak_continuity").points, 11); // round(6/14*16)=7 + 4 shield
    assert.equal(mid.signals.find((s) => s.key === "build_iterations").points, 7);
    assert.equal(mid.signals.find((s) => s.key === "build_iterations").status, "warning");
    assert.equal(mid.iteration_coach.needs_iteration_update, true);
    assert.equal(mid.iteration_coach.releases_count, 1);
    assert.equal(mid.signals.find((s) => s.key === "feedback_loop").points, 12); // 8 + round(1/2*7)=4
    assert.equal(mid.signals.find((s) => s.key === "device_stability").points, 15);
    assert.equal(mid.signals.find((s) => s.key === "setup_and_kit").points, 10);
    assert.equal(mid.score, 80);
    assert.equal(mid.streak_shield.status, "protected");
    assert.equal(mid.streak_shield.buffer_above_floor, 3);
    assert.ok(mid.next_actions.some((a) => a.key === "ship_iteration_build" && a.priority === "high"));

    // Case C: Fully ready Basic campaign (Day 14, exact 12 testers -> full 25 pts, 2 releases, resolved feedback, 0 crashes) -> ready (100)
    await h.seedCampaign({ id: "camp_ready", tier: "basic" });
    await h.seedServiceWindow({
      id: "sw_ready",
      campaignId: "camp_ready",
      tier: "basic",
      serviceDays: 14,
      bufferDays: 0,
      status: "completed",
      startedAt: new Date(baseNowMs - 14 * MS_PER_DAY).toISOString(),
      endedAt: new Date(baseNowMs).toISOString(),
    });
    for (let i = 1; i <= 12; i++) {
      const tid = `tst_rdy_${i}`;
      await h.seedTester({ id: tid, alias: `ReadyTester ${i}` });
      await h.seedAssignment({
        id: `asg_rdy_${i}`,
        campaignId: "camp_ready",
        serviceWindowId: "sw_ready",
        testerId: tid,
        alias: `ReadyTester ${i}`,
      });
    }
    await h.seedRelease({ id: "rel_rdy_1", campaignId: "camp_ready", versionName: "1.0.0", versionCode: 1 });
    await h.seedRelease({ id: "rel_rdy_2", campaignId: "camp_ready", versionName: "1.0.1", versionCode: 2 });
    await h.db
      .prepare(
        `INSERT INTO tester_feedback (id, campaign_id, assignment_id, tester_id, pseudonym_alias, release_id, fix_release_id, content, issue_status, provenance)
         VALUES ('tf_rdy_1', 'camp_ready', 'asg_rdy_1', 'tst_rdy_1', 'ReadyTester 1', 'rel_rdy_1', 'rel_rdy_2', 'Fixed onboarding crash', 'fixed', 'operator_verified'),
                ('tf_rdy_legacy', 'camp_ready', 'asg_rdy_2', 'tst_rdy_2', 'ReadyTester 2', 'rel_rdy_1', NULL, 'Legacy ignored', 'open', 'legacy_unverified')`
      )
      .run();
    await h.seedVerifiedRun({
      runId: "run_rdy_1",
      jobId: "job_rdy_1",
      campaignId: "camp_ready",
      releaseId: "rel_rdy_2",
      crashCount: 0,
      anrCount: 0,
      completedAt: new Date(baseNowMs - 2 * 60 * 60 * 1000).toISOString(),
    });

    const ready = await computePlayReadinessScoreInternal(h.env, "camp_ready", { nowMs: baseNowMs });
    assert.equal(ready.ok, true);
    assert.equal(ready.score, 100);
    assert.equal(ready.band, "ready");
    assert.equal(ready.signals.find((s) => s.key === "human_buffer").points, 25);
    assert.equal(ready.signals.find((s) => s.key === "build_iterations").points, 15);
    assert.equal(ready.signals.find((s) => s.key === "feedback_loop").points, 15);
    assert.equal(ready.iteration_coach.needs_iteration_update, false);
    assert.equal(ready.iteration_coach.latest_version_label, "v1.0.1 (versionCode 2)");

    // Case D: Crash on Day 14 forces needs_attention even when score >= 85
    await h.seedVerifiedRun({
      runId: "run_rdy_crash",
      jobId: "job_rdy_crash",
      campaignId: "camp_ready",
      releaseId: "rel_rdy_2",
      outcome: "failed",
      crashCount: 1,
      anrCount: 0,
      completedAt: new Date(baseNowMs - 30 * 60 * 1000).toISOString(),
    });
    const crashed = await computePlayReadinessScoreInternal(h.env, "camp_ready", { nowMs: baseNowMs });
    assert.equal(crashed.ok, true);
    assert.equal(crashed.score, 89); // 100 - 15 + 4
    assert.equal(crashed.band, "needs_attention");
    assert.equal(crashed.signals.find((s) => s.key === "device_stability").status, "blocker");
    assert.equal(crashed.signals.find((s) => s.key === "device_stability").points, 4);
    assert.equal(crashed.next_actions[0].key, "fix_stability_blockers");
    assert.equal(crashed.next_actions[0].target_tab, "qa");

    // Verify zero internal jargon across all generated prose
    for (const report of [fresh, mid, ready, crashed]) {
      const prose = [
        ...report.signals.map((s) => s.summary),
        report.iteration_coach.advice,
        ...report.next_actions.map((a) => `${a.title} ${a.detail}`),
      ].join("\n");
      assert.equal(prose.includes("in D1"), false, `Leaked 'in D1': ${prose}`);
      assert.equal(
        prose.includes("counts_toward_human_testers = false"),
        false,
        `Leaked internal flag: ${prose}`
      );
    }
  } finally {
    h.db.close();
  }
});

// ============================================================================
// 2. HTTP Route GET /api/app/campaigns/:id/readiness + Tenant Isolation
// ============================================================================

test("V15-2: GET /api/app/campaigns/:id/readiness enforces tenant isolation, GET-only method, Cache-Control: no-store, and admin access", async () => {
  const h = await seedHarness();
  try {
    await h.seedCampaign({ id: "camp_http_1", userId: "usr_alice", tier: "basic" });

    // Unauthenticated -> 401
    const unauth = await h.apiCall("/api/app/campaigns/camp_http_1/readiness", { cookie: null });
    assert.equal(unauth.status, 401);

    // Other tenant (Bob) -> 403 FORBIDDEN
    const bobRes = await h.apiCall("/api/app/campaigns/camp_http_1/readiness", { cookie: h.bobCookie });
    assert.equal(bobRes.status, 403);
    assert.equal(bobRes.data.error?.code || bobRes.data.code, "FORBIDDEN");

    // Wrong HTTP method -> 405
    const postRes = await h.apiCall("/api/app/campaigns/camp_http_1/readiness", {
      method: "POST",
      cookie: h.aliceCookie,
    });
    assert.equal(postRes.status, 405);

    // Owner (Alice) -> 200 with Cache-Control: no-store
    const aliceRes = await h.apiCall("/api/app/campaigns/camp_http_1/readiness", { cookie: h.aliceCookie });
    assert.equal(aliceRes.status, 200);
    assert.equal(aliceRes.headers.get("Cache-Control"), "no-store");
    assert.equal(aliceRes.data.campaign_id, "camp_http_1");
    assert.equal(typeof aliceRes.data.score, "number");
    assert.equal(Array.isArray(aliceRes.data.signals), true);
    assert.equal(aliceRes.data.signals.length, 6);
    for (const sig of aliceRes.data.signals) {
      assert.equal(typeof sig.score, "number");
      assert.equal(typeof sig.max_score, "number");
      assert.equal(typeof sig.detail, "string");
      assert.ok(sig.detail.length > 0);
    }
    assert.equal(aliceRes.data.provenance.truthfulness_invariant, "INV-01");

    // Admin -> 200 on Alice's campaign
    const adminRes = await h.apiCall("/api/app/campaigns/camp_http_1/readiness", { cookie: h.adminCookie });
    assert.equal(adminRes.status, 200);
    assert.equal(adminRes.data.campaign_id, "camp_http_1");

    // Direct function check rejects unverified non-admin user
    const unverifiedUser = await h.db.prepare("SELECT * FROM users WHERE id = 'usr_unverified'").first();
    const unverRes = await computePlayReadinessScore(h.env, unverifiedUser, "camp_http_1");
    assert.equal(unverRes.ok, false);
    assert.equal(unverRes.status, 403);
    assert.equal(unverRes.code, "EMAIL_VERIFICATION_REQUIRED");
  } finally {
    h.db.close();
  }
});

// ============================================================================
// 3. 14-Day Streak Shield Auto-Replacement Sweep
// ============================================================================

test("V15-3: runDropoutAutoReplacementSweep replaces dropouts with compatible standby testers, enforces quota/capacity/holds, logs events & sends deduped emails", async () => {
  const h = await seedHarness();
  try {
    const baseNowMs = Date.parse("2026-11-27T12:00:00.000Z");

    // Campaign 1: Basic (target 12), US-only, 10 active + 2 dropped (withdrawn & opted_out_reported)
    await h.seedCampaign({
      id: "camp_shield_1",
      userId: "usr_alice",
      tier: "basic",
      targetCountries: ["US"],
    });
    await h.seedServiceWindow({
      id: "sw_shield_1",
      campaignId: "camp_shield_1",
      tier: "basic",
      serviceDays: 14,
      bufferDays: 0,
      status: "active",
      startedAt: new Date(baseNowMs - 4 * MS_PER_DAY).toISOString(),
    });
    for (let i = 1; i <= 10; i++) {
      await h.seedTester({ id: `tst_s1_act_${i}`, alias: `Active ${i}`, regions: ["US"] });
      await h.seedAssignment({
        id: `asg_s1_act_${i}`,
        campaignId: "camp_shield_1",
        serviceWindowId: "sw_shield_1",
        testerId: `tst_s1_act_${i}`,
        alias: `Active ${i}`,
      });
    }
    await h.seedTester({ id: "tst_s1_drop_1", alias: "Dropped 1", regions: ["US"] });
    await h.seedAssignment({
      id: "asg_s1_drop_1",
      campaignId: "camp_shield_1",
      serviceWindowId: "sw_shield_1",
      testerId: "tst_s1_drop_1",
      alias: "Dropped 1",
      state: "withdrawn",
      endedAt: new Date(baseNowMs - 3600_000).toISOString(),
      withOptInEvent: false,
    });
    await h.seedTester({ id: "tst_s1_drop_2", alias: "Dropped 2", regions: ["US"] });
    await h.seedAssignment({
      id: "asg_s1_drop_2",
      campaignId: "camp_shield_1",
      serviceWindowId: "sw_shield_1",
      testerId: "tst_s1_drop_2",
      alias: "Dropped 2",
      state: "opted_out_reported",
      endedAt: new Date(baseNowMs - 1800_000).toISOString(),
      withOptInEvent: false,
    });

    // Standby pool:
    // - ineligible: wrong region (JP)
    await h.seedTester({ id: "tst_sb_jp", alias: "Standby JP", regions: ["JP"] });
    // - ineligible: unverified identity
    await h.seedTester({ id: "tst_sb_unver", alias: "Standby Unver", regions: ["US"], identityVerified: 0 });
    // - ineligible: at full capacity (capacity_limit = 1, already assigned to another campaign)
    await h.seedCampaign({ id: "camp_other_cap", userId: "usr_bob", tier: "basic", targetCountries: ["US"] });
    await h.seedTester({ id: "tst_sb_full", alias: "Standby FullCap", regions: ["US"], capacityLimit: 1 });
    await h.seedAssignment({
      id: "asg_cap_fill",
      campaignId: "camp_other_cap",
      testerId: "tst_sb_full",
      alias: "Standby FullCap",
    });
    // - eligible #1 & #2 (US verified consented with capacity)
    await h.seedTester({ id: "tst_sb_ok_1", alias: "Standby US 1", regions: ["US"] });
    await h.seedTester({ id: "tst_sb_ok_2", alias: "Standby US 2", regions: ["US", "CA"] });

    // Campaign 2: On refund/dispute hold -> MUST BE SKIPPED!
    await h.seedCampaign({
      id: "camp_shield_hold",
      userId: "usr_bob",
      tier: "basic",
      holdState: "disputed",
      targetCountries: ["GB"],
    });
    await h.seedServiceWindow({
      id: "sw_shield_hold",
      campaignId: "camp_shield_hold",
      tier: "basic",
      serviceDays: 14,
      bufferDays: 0,
      status: "active",
      startedAt: new Date(baseNowMs - 3 * MS_PER_DAY).toISOString(),
    });
    await h.seedTester({ id: "tst_hold_drop", alias: "Hold Drop", regions: ["GB"] });
    await h.seedAssignment({
      id: "asg_hold_drop",
      campaignId: "camp_shield_hold",
      serviceWindowId: "sw_shield_hold",
      testerId: "tst_hold_drop",
      alias: "Hold Drop",
      region: "GB",
      state: "withdrawn",
      endedAt: new Date(baseNowMs - 3600_000).toISOString(),
      withOptInEvent: false,
    });

    // Campaign 3: Active with 1 dropout and NO remaining US standby after camp_shield_1 takes both -> shortfall!
    await h.seedCampaign({
      id: "camp_shield_short",
      userId: "usr_bob",
      tier: "basic",
      targetCountries: ["DE"], // zero DE standby testers
    });
    await h.seedServiceWindow({
      id: "sw_shield_short",
      campaignId: "camp_shield_short",
      tier: "basic",
      serviceDays: 14,
      bufferDays: 0,
      status: "active",
      startedAt: new Date(baseNowMs - 3 * MS_PER_DAY).toISOString(),
    });
    await h.seedTester({ id: "tst_de_drop", alias: "DE Drop", regions: ["DE"] });
    await h.seedAssignment({
      id: "asg_de_drop",
      campaignId: "camp_shield_short",
      serviceWindowId: "sw_shield_short",
      testerId: "tst_de_drop",
      alias: "DE Drop",
      state: "declined",
      endedAt: new Date(baseNowMs - 3600_000).toISOString(),
      withOptInEvent: false,
    });

    // First sweep
    const sweep1 = await runDropoutAutoReplacementSweep(h.env, { nowMs: baseNowMs });
    assert.equal(sweep1.ok, true);
    assert.equal(sweep1.checked_campaigns, 2); // camp_shield_1 & camp_shield_short (hold skipped)
    assert.equal(sweep1.replacements_made, 2);
    assert.equal(sweep1.shortfalls_detected, 1);

    // Verify replacement rows in tester_assignments
    const replRows = (
      await h.db
        .prepare(
          `SELECT * FROM tester_assignments
           WHERE campaign_id = 'camp_shield_1' AND replaced_assignment_id IS NOT NULL
           ORDER BY assigned_at ASC`
        )
        .all()
    ).results;
    assert.equal(replRows.length, 2);
    assert.deepEqual(
      replRows.map((r) => r.replaced_assignment_id).sort(),
      ["asg_s1_drop_1", "asg_s1_drop_2"]
    );
    assert.deepEqual(
      replRows.map((r) => r.tester_id).sort(),
      ["tst_sb_ok_1", "tst_sb_ok_2"]
    );
    for (const r of replRows) {
      assert.equal(r.assigned_by, "streak_shield_autopilot");
      assert.equal(r.state, "invited");
    }

    // Verify campaigns.testers_assigned updated to 12
    const camp1 = await h.db.prepare("SELECT testers_assigned FROM campaigns WHERE id = 'camp_shield_1'").first();
    assert.equal(camp1.testers_assigned, 12);

    // Verify campaign_events & audit_logs written
    const campEvents = (
      await h.db
        .prepare(
          `SELECT * FROM campaign_events
           WHERE campaign_id = 'camp_shield_1' AND to_state = 'streak_shield_replaced'`
        )
        .all()
    ).results;
    assert.equal(campEvents.length, 2);
    assert.equal(campEvents[0].dimension, "assignment");

    const auditRows = (
      await h.db
        .prepare("SELECT * FROM audit_logs WHERE event_type = 'streak_shield.tester_auto_replaced'")
        .all()
    ).results;
    assert.equal(auditRows.length, 2);

    // Verify 2 deduped customer emails sent to Alice
    assert.equal(h.sentEmails.length, 2);
    assert.ok(h.sentEmails.every((m) => m.to === "alice@example.test"));
    assert.ok(h.sentEmails.every((m) => m.cta_url.includes("?tab=overview")));

    // Verify readiness score now reflects auto_replaced_count = 2, unreplaced_dropouts = 0, status = protected
    const postReadiness = await computePlayReadinessScoreInternal(h.env, "camp_shield_1", { nowMs: baseNowMs });
    assert.equal(postReadiness.streak_shield.auto_replaced_count, 2);
    assert.equal(postReadiness.streak_shield.unreplaced_dropouts, 0);
    assert.equal(postReadiness.streak_shield.dropped_count, 2);
    assert.equal(postReadiness.streak_shield.active_testers, 12);
    assert.equal(postReadiness.streak_shield.status, "protected");
    assert.ok(postReadiness.streak_shield.last_replacement_at);

    // Verify shortfall campaign reports streak_shield.status === "attention"
    const shortReadiness = await computePlayReadinessScoreInternal(h.env, "camp_shield_short", { nowMs: baseNowMs });
    assert.equal(shortReadiness.streak_shield.status, "attention");
    assert.equal(shortReadiness.streak_shield.standby_pool_available, 0);
    assert.equal(shortReadiness.band, "needs_attention");

    // Second sweep -> 100% idempotent (0 new replacements, 0 new emails)
    const sweep2 = await runDropoutAutoReplacementSweep(h.env, { nowMs: baseNowMs + 60_000 });
    assert.equal(sweep2.ok, true);
    assert.equal(sweep2.replacements_made, 0);
    assert.equal(h.sentEmails.length, 2);

    // Hold campaign had ZERO replacements
    const holdRepls = (
      await h.db
        .prepare("SELECT COUNT(*) AS cnt FROM tester_assignments WHERE campaign_id = 'camp_shield_hold' AND replaced_assignment_id IS NOT NULL")
        .first()
    ).cnt;
    assert.equal(holdRepls, 0);

    // Campaign 4: Already at exact plan quota (12 active on Basic) + 1 unreplaced dropped row + available standby -> MUST NOT over-assign!
    await h.seedCampaign({
      id: "camp_shield_quota",
      userId: "usr_alice",
      tier: "basic",
      targetCountries: ["US"],
    });
    await h.seedServiceWindow({
      id: "sw_shield_quota",
      campaignId: "camp_shield_quota",
      tier: "basic",
      serviceDays: 14,
      bufferDays: 0,
      status: "active",
      startedAt: new Date(baseNowMs - 2 * MS_PER_DAY).toISOString(),
    });
    for (let i = 1; i <= 12; i++) {
      await h.seedTester({ id: `tst_q_act_${i}`, alias: `QuotaAct ${i}`, regions: ["US"] });
      await h.seedAssignment({
        id: `asg_q_act_${i}`,
        campaignId: "camp_shield_quota",
        serviceWindowId: "sw_shield_quota",
        testerId: `tst_q_act_${i}`,
        alias: `QuotaAct ${i}`,
      });
    }
    await h.seedTester({ id: "tst_q_drop", alias: "QuotaDrop", regions: ["US"] });
    await h.seedAssignment({
      id: "asg_q_drop",
      campaignId: "camp_shield_quota",
      serviceWindowId: "sw_shield_quota",
      testerId: "tst_q_drop",
      alias: "QuotaDrop",
      state: "withdrawn",
      endedAt: new Date(baseNowMs - 1000).toISOString(),
      withOptInEvent: false,
    });
    await h.seedTester({ id: "tst_q_standby", alias: "QuotaStandby", regions: ["US"] });

    const sweepQuota = await runDropoutAutoReplacementSweep(h.env, { nowMs: baseNowMs + 120_000 });
    assert.equal(sweepQuota.ok, true);
    assert.equal(sweepQuota.replacements_made, 0, "Must never exceed plan target_testers quota");
  } finally {
    h.db.close();
  }
});

// ============================================================================
// 4. Proactive Milestone Email Autopilot (Deduped + Retry on Transient Failure)
// ============================================================================

test("V15-4: dispatchProactiveMilestoneEmails sends Day-1, Day-7, Day-14 & 24h crash alerts once, skips unverified/suspended users, and retries after transient failure", async () => {
  const h = await seedHarness();
  try {
    const day0Ms = Date.parse("2026-11-10T10:00:00.000Z");

    // Verified active owner campaign
    await h.seedCampaign({ id: "camp_mile_1", userId: "usr_alice", tier: "basic" });
    await h.seedServiceWindow({
      id: "sw_mile_1",
      campaignId: "camp_mile_1",
      tier: "basic",
      serviceDays: 14,
      bufferDays: 0,
      status: "active",
      startedAt: new Date(day0Ms).toISOString(),
    });
    await h.seedRelease({ id: "rel_mile_1", campaignId: "camp_mile_1", versionName: "1.0.0", versionCode: 1 });

    // Unverified user & suspended user campaigns -> MUST receive zero emails
    await h.seedCampaign({ id: "camp_unver", userId: "usr_unverified", tier: "basic" });
    await h.seedServiceWindow({
      id: "sw_unver",
      campaignId: "camp_unver",
      tier: "basic",
      serviceDays: 14,
      bufferDays: 0,
      status: "active",
      startedAt: new Date(day0Ms).toISOString(),
    });
    await h.seedCampaign({ id: "camp_susp", userId: "usr_suspended", tier: "basic" });
    await h.seedServiceWindow({
      id: "sw_susp",
      campaignId: "camp_susp",
      tier: "basic",
      serviceDays: 14,
      bufferDays: 0,
      status: "active",
      startedAt: new Date(day0Ms).toISOString(),
    });

    // Day 1: fires day1_started once
    const day1Ms = day0Ms + 1 * MS_PER_DAY;
    const rDay1 = await dispatchProactiveMilestoneEmails(h.env, { nowMs: day1Ms });
    assert.equal(rDay1.ok, true);
    assert.equal(rDay1.checked_campaigns, 1);
    assert.equal(rDay1.emails_sent, 1);
    assert.equal(rDay1.skipped_duplicates, 0);
    assert.equal(rDay1.events[0].milestone_key, "day1_started");
    assert.equal(h.sentEmails.length, 1);
    assert.equal(h.sentEmails[0].to, "alice@example.test");

    // Re-running on Day 1 deduplicates cleanly
    const rDay1Dup = await dispatchProactiveMilestoneEmails(h.env, { nowMs: day1Ms + 60_000 });
    assert.equal(rDay1Dup.emails_sent, 0);
    assert.equal(rDay1Dup.skipped_duplicates, 1);
    assert.equal(h.sentEmails.length, 1);

    // Day 7: fires day7_iteration_coach (skips day1_started duplicate)
    const day7Ms = day0Ms + 7 * MS_PER_DAY;
    const rDay7 = await dispatchProactiveMilestoneEmails(h.env, { nowMs: day7Ms });
    assert.equal(rDay7.emails_sent, 1);
    assert.equal(rDay7.skipped_duplicates, 1);
    assert.ok(rDay7.events.some((e) => e.milestone_key === "day7_iteration_coach" && e.status === "sent"));
    assert.equal(h.sentEmails.length, 2);
    assert.ok(h.sentEmails[1].text.includes("Only 1 closed-testing build"));

    // Day 8: seed 1 recent crashing run (2h ago) AND 1 stale crashing run (48h ago)
    const day8Ms = day0Ms + 8 * MS_PER_DAY;
    await h.seedVerifiedRun({
      runId: "run_crash_recent",
      jobId: "job_crash_recent",
      campaignId: "camp_mile_1",
      releaseId: "rel_mile_1",
      outcome: "failed",
      crashCount: 2,
      anrCount: 1,
      completedAt: new Date(day8Ms - 2 * 60 * 60 * 1000).toISOString(),
    });
    await h.seedVerifiedRun({
      runId: "run_crash_stale",
      jobId: "job_crash_stale",
      campaignId: "camp_mile_1",
      releaseId: "rel_mile_1",
      outcome: "failed",
      crashCount: 1,
      anrCount: 0,
      completedAt: new Date(day8Ms - 48 * 60 * 60 * 1000).toISOString(),
    });

    const rCrash = await dispatchProactiveMilestoneEmails(h.env, { nowMs: day8Ms });
    assert.equal(rCrash.emails_sent, 1);
    assert.ok(rCrash.events.some((e) => e.milestone_key === "crash_alert_run_crash_recent" && e.status === "sent"));
    assert.equal(
      rCrash.events.some((e) => e.milestone_key === "crash_alert_run_crash_stale"),
      false,
      "Crashes older than 24h must not trigger immediate crash alert"
    );
    const crashMail = h.sentEmails[h.sentEmails.length - 1];
    assert.equal(crashMail.cta_url, `${DASHBOARD_ORIGIN}/app/campaigns/camp_mile_1?tab=qa`);

    // Day 14: simulate transient email failure first (no hook + failing EMAIL binding), verify NO audit dedupe written, then recover!
    const day14Ms = day0Ms + 14 * MS_PER_DAY;
    const failingEnv = {
      ...h.env,
      EMAIL_DELIVERY_HOOK: undefined,
      EMAIL: {
        send: async () => {
          throw new Error("Transient SMTP timeout");
        },
      },
    };
    const rDay14Fail = await dispatchProactiveMilestoneEmails(failingEnv, { nowMs: day14Ms });
    assert.equal(rDay14Fail.emails_sent, 0);
    assert.equal(rDay14Fail.failed, 1);
    assert.ok(rDay14Fail.events.some((e) => e.milestone_key === "day14_production_ready" && e.status === "failed"));

    // Verify audit_logs did NOT record day14_production_ready on failure
    const failedMarker = await h.db
      .prepare(
        `SELECT id FROM audit_logs
         WHERE event_type = 'autopilot.milestone_email_sent'
           AND target_id = 'camp_mile_1:day14_production_ready'`
      )
      .first();
    assert.equal(failedMarker, null);

    // Retry with working email delivery -> succeeds and records dedupe marker!
    const rDay14Ok = await dispatchProactiveMilestoneEmails(h.env, { nowMs: day14Ms + 300_000 });
    assert.equal(rDay14Ok.emails_sent, 1);
    assert.equal(rDay14Ok.failed, 0);
    assert.ok(rDay14Ok.events.some((e) => e.milestone_key === "day14_production_ready" && e.status === "sent"));
    const prodMail = h.sentEmails[h.sentEmails.length - 1];
    assert.equal(prodMail.cta_url, `${DASHBOARD_ORIGIN}/app/campaigns/camp_mile_1?tab=production`);
    assert.ok(prodMail.text.includes("Play Readiness Score"));

    // Second retry on Day 14 -> skipped as duplicate
    const rDay14Dup = await dispatchProactiveMilestoneEmails(h.env, { nowMs: day14Ms + 600_000 });
    assert.equal(rDay14Dup.emails_sent, 0);
    assert.equal(rDay14Dup.skipped_duplicates, 1);
  } finally {
    h.db.close();
  }
});

// ============================================================================
// 5. Worker scheduled() Cron Integration
// ============================================================================

test("V15-5: worker.scheduled() skips V15 sweeps on */5 watchdog cron and runs them on hourly/daily cron", async () => {
  const h = await seedHarness();
  try {
    const nowIso = new Date().toISOString();
    await h.seedCampaign({ id: "camp_cron_1", userId: "usr_alice", tier: "basic", targetCountries: ["US"] });
    await h.seedServiceWindow({
      id: "sw_cron_1",
      campaignId: "camp_cron_1",
      tier: "basic",
      serviceDays: 14,
      bufferDays: 0,
      status: "active",
      startedAt: nowIso,
    });
    await h.seedTester({ id: "tst_cron_drop", alias: "Cron Drop", regions: ["US"] });
    await h.seedAssignment({
      id: "asg_cron_drop",
      campaignId: "camp_cron_1",
      serviceWindowId: "sw_cron_1",
      testerId: "tst_cron_drop",
      alias: "Cron Drop",
      state: "withdrawn",
      endedAt: nowIso,
      withOptInEvent: false,
    });
    await h.seedTester({ id: "tst_cron_sb", alias: "Cron Standby", regions: ["US"] });

    // Frequent 5-min watchdog cron MUST NOT run Streak Shield or Milestone Emails
    await worker.scheduled({ cron: "*/5 * * * *" }, h.env, null);
    assert.equal(h.sentEmails.length, 0);
    const replBefore = await h.db
      .prepare("SELECT COUNT(*) AS cnt FROM tester_assignments WHERE replaced_assignment_id = 'asg_cron_drop'")
      .first();
    assert.equal(replBefore.cnt, 0);

    // Hourly cron runs both Streak Shield auto-replacement and Day-1 milestone email
    await worker.scheduled({ cron: "0 * * * *" }, h.env, null);
    const replAfter = await h.db
      .prepare("SELECT * FROM tester_assignments WHERE replaced_assignment_id = 'asg_cron_drop'")
      .first();
    assert.ok(replAfter);
    assert.equal(replAfter.tester_id, "tst_cron_sb");
    assert.equal(replAfter.assigned_by, "streak_shield_autopilot");
    // Expect both streak_replaced email and day1_started email
    assert.ok(h.sentEmails.some((m) => m.event_type === "autopilot.streak_replaced_asg_cron_drop"));
    assert.ok(h.sentEmails.some((m) => m.event_type === "autopilot.day1_started"));
  } finally {
    h.db.close();
  }
});

// ============================================================================
// 6. Production Composer V15 Release-Linked Feedback & Single-Release Warning
// ============================================================================

test("V15-6: production_composer_v12e cites release versions in answer3 and warns when < 2 releases on Day >= 5", async () => {
  const h = await seedHarness();
  try {
    const nowMs = Date.now();

    // Campaign A: 2 releases with linked feedback (release_id + fix_release_id)
    await h.seedCampaign({ id: "camp_comp_linked", userId: "usr_alice", tier: "basic" });
    await h.seedServiceWindow({
      id: "sw_comp_linked",
      campaignId: "camp_comp_linked",
      tier: "basic",
      serviceDays: 14,
      bufferDays: 0,
      status: "active",
      startedAt: new Date(nowMs - 8 * MS_PER_DAY).toISOString(),
    });
    await h.seedTester({ id: "tst_cl_1", alias: "LinkedTester 1" });
    await h.seedAssignment({
      id: "asg_cl_1",
      campaignId: "camp_comp_linked",
      serviceWindowId: "sw_comp_linked",
      testerId: "tst_cl_1",
      alias: "LinkedTester 1",
    });
    await h.seedRelease({ id: "rel_cl_1", campaignId: "camp_comp_linked", versionName: "1.0.0", versionCode: 1 });
    await h.seedRelease({ id: "rel_cl_2", campaignId: "camp_comp_linked", versionName: "1.0.2", versionCode: 2 });

    await h.db
      .prepare(
        `INSERT INTO v12b_tester_feedback (id, campaign_id, release_id, participant_alias, severity, category, body, status, customer_note)
         VALUES ('fb_cl_b1', 'camp_comp_linked', 'rel_cl_1', 'LinkedTester 1', 'minor', 'usability', 'Onboarding hint cut off on compact screen', 'resolved', 'Adjusted scroll padding')`
      )
      .run();
    await h.db
      .prepare(
        `INSERT INTO tester_feedback (id, campaign_id, assignment_id, tester_id, pseudonym_alias, release_id, fix_release_id, task_attempted, observed_behavior, severity, content, issue_status, developer_note, provenance)
         VALUES ('fb_cl_a1', 'camp_comp_linked', 'asg_cl_1', 'tst_cl_1', 'LinkedTester 1', 'rel_cl_1', 'rel_cl_2', 'checkout', 'Payment sheet stalled on rotation', 'high', 'Payment sheet stalled', 'fixed', 'Preserved dialog state on config change', 'operator_verified')`
      )
      .run();

    const compLinked = await composeProductionAccessAnswers(h.env, "camp_comp_linked");
    assert.equal(compLinked.ok, true);
    const ans3 = compLinked.answers.feedback_collected_and_iterations_shipped;
    assert.ok(ans3.includes("Reported on v1.0.0"), `Expected 'Reported on v1.0.0' in: ${ans3}`);
    assert.ok(
      ans3.includes("Fixed in v1.0.2 (versionCode 2)"),
      `Expected 'Fixed in v1.0.2 (versionCode 2)' in: ${ans3}`
    );
    assert.equal(
      compLinked.missing_evidence_warnings.some((w) => w.includes("Only 1 release build has been recorded")),
      false,
      "2 releases should NOT trigger single-release warning"
    );

    // Campaign B: 1 release on Day 6 -> MUST include single-release warning
    await h.seedCampaign({ id: "camp_comp_single", userId: "usr_alice", tier: "basic" });
    await h.seedServiceWindow({
      id: "sw_comp_single",
      campaignId: "camp_comp_single",
      tier: "basic",
      serviceDays: 14,
      bufferDays: 0,
      status: "active",
      startedAt: new Date(nowMs - 6 * MS_PER_DAY).toISOString(),
    });
    await h.seedRelease({ id: "rel_cs_1", campaignId: "camp_comp_single", versionName: "1.0.0", versionCode: 1 });

    const compSingle = await composeProductionAccessAnswers(h.env, "camp_comp_single");
    assert.equal(compSingle.ok, true);
    assert.ok(
      compSingle.missing_evidence_warnings.includes(
        "Only 1 release build has been recorded during closed testing; shipping at least one updated build addressing tester feedback strengthens your Google Play production access application."
      )
    );

    // Campaign C: 1 release on Day 2 (< 5) -> MUST NOT trigger single-release warning yet
    await h.seedCampaign({ id: "camp_comp_early", userId: "usr_alice", tier: "basic" });
    await h.seedServiceWindow({
      id: "sw_comp_early",
      campaignId: "camp_comp_early",
      tier: "basic",
      serviceDays: 14,
      bufferDays: 0,
      status: "active",
      startedAt: new Date(nowMs - 2 * MS_PER_DAY).toISOString(),
    });
    await h.seedRelease({ id: "rel_ce_1", campaignId: "camp_comp_early", versionName: "1.0.0", versionCode: 1 });

    const compEarly = await composeProductionAccessAnswers(h.env, "camp_comp_early");
    assert.equal(compEarly.ok, true);
    assert.equal(
      compEarly.missing_evidence_warnings.some((w) => w.includes("Only 1 release build has been recorded")),
      false
    );

    // Zero internal jargon leak check
    for (const comp of [compLinked, compSingle, compEarly]) {
      const prose = [
        comp.answers.recruitment_and_tester_profile,
        comp.answers.engagement_and_testing_methodology,
        comp.answers.feedback_collected_and_iterations_shipped,
        comp.answers.production_readiness_and_hardware_stability,
        ...comp.missing_evidence_warnings,
      ].join("\n");
      assert.equal(prose.includes("in D1"), false);
      assert.equal(prose.includes("counts_toward_human_testers = false"), false);
    }
  } finally {
    h.db.close();
  }
});
