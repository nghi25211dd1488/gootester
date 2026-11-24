/**
 * test/wp4_wp5_evidence_queue.test.mjs — WP4 Real QA Evidence & WP5 Hardware Queue v2 Test Suite
 * -----------------------------------------------------------------------------------------------
 * Covers acceptance IDs: E01–E10, Q01–Q09, B04–B05.
 * Uses isolated local D1 (`node:sqlite` + V12 migrations) with 100% synthetic identities & devices.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { createMigratedD1 } from "./helpers/local_d1.mjs";
import {
  MAX_CONCURRENT_CAMPAIGN_JOBS,
  buildHonestEvidenceReport,
  createOrSyncCiRelease,
  createOrUpdateCampaignDraft,
  getAdminOverviewV12,
  getCiStatusV12,
  getDashboardDataV12,
  getDeviceInventory,
  handleAdminCampaignActionV12,
  launchCampaignV12,
  runPreflightCheck,
  sha256Hex,
  validateAndRecordRunEvidence,
} from "../src/lib/evidence_qa.js";
import {
  WORKER_MAX_RUNTIME_SEC,
  cancelQaJob,
  handleWorkerRequest,
  registerDevice,
  revokeDevice,
  runQueueWatchdog,
  signWorkerV2Request,
} from "../src/lib/hardware_queue.js";

const DEV1_SECRET = "synthetic_device_secret_v12_dev001";
const DEV2_SECRET = "synthetic_device_secret_v12_dev002";

async function setupHarness({ withApprovedDevice = true, withSecondDevice = false } = {}) {
  const db = createMigratedD1();
  const env = {
    DB: db,
    APP_ENV: "test",
    WORKER_HMAC_SECRET: "legacy_shared_secret_must_never_be_used_1234",
    WORKER_DEVICE_KEYS_JSON: JSON.stringify({
      dev_sim_001: DEV1_SECRET,
      dev_sim_002: DEV2_SECRET,
    }),
  };

  // Insert synthetic users
  await db
    .prepare(
      `INSERT INTO users (id, email, name, auth_provider, email_verified, credits, role)
       VALUES ('usr_dev_1', 'dev1@example.test', 'Dev One', 'email', 1, 0, 'customer'),
              ('usr_dev_2', 'dev2@example.test', 'Dev Two', 'email', 1, 0, 'customer'),
              ('usr_admin_1', 'admin1@example.test', 'Admin One', 'email', 1, 0, 'admin')`
    )
    .run();

  if (withApprovedDevice) {
    await registerDevice(env, {
      device_id: "dev_sim_001",
      label: "Sim Device 1",
      secret: DEV1_SECRET,
      owner_approved: 1,
      status: "active",
    });
  }
  if (withSecondDevice) {
    await registerDevice(env, {
      device_id: "dev_sim_002",
      label: "Sim Device 2",
      secret: DEV2_SECRET,
      owner_approved: 1,
      status: "active",
    });
  }

  const dev1 = { id: "usr_dev_1", email: "dev1@example.test", name: "Dev One", auth_provider: "email", email_verified: 1, role: "customer" };
  const dev2 = { id: "usr_dev_2", email: "dev2@example.test", name: "Dev Two", auth_provider: "email", email_verified: 1, role: "customer" };
  const admin1 = { id: "usr_admin_1", email: "admin1@example.test", name: "Admin One", auth_provider: "email", email_verified: 1, role: "admin" };

  return { db, env, dev1, dev2, admin1 };
}

async function grantEntitlement(db, campaignId, userId, { sourceType = "dodo_paid", status = "active" } = {}) {
  await db
    .prepare(
      `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, order_id, plan_tier, testers_target, duration_days, status)
       VALUES (?, ?, ?, ?, ?, 'standard', 15, 14, ?)`
    )
    .bind(`ent_${campaignId}`, campaignId, userId, sourceType, sourceType === "dodo_paid" ? `ord_${campaignId}` : null, status)
    .run();
}

async function makeSignedRequest({ deviceId, secret, method = "POST", pathWithQuery, body = {}, timestampSec, nonce }) {
  const rawBody = method.toUpperCase() === "GET" ? "" : typeof body === "string" ? body : JSON.stringify(body);
  const signed = await signWorkerV2Request({
    deviceId,
    secret,
    method,
    urlOrPath: `https://worker.example.test${pathWithQuery}`,
    rawBody,
    timestampSec,
    nonce,
  });
  return new Request(`https://worker.example.test${pathWithQuery}`, {
    method,
    headers: signed.headers,
    body: method.toUpperCase() === "GET" ? undefined : rawBody,
  });
}

// ============================================================================
// WP4: REAL QA EVIDENCE, CAMPAIGNS, PREFLIGHT & HONEST REPORTS (E01–E10)
// ============================================================================

test("E01: Launch paid campaign creates pending/queued job ONLY (no verified day, opt-in, or fake metrics)", async () => {
  const { db, env, dev1 } = await setupHarness();
  try {
    const draft = await createOrUpdateCampaignDraft(env, dev1, {
      app_package: "com.example.honestapp",
      app_name: "Honest App",
      version_name: "1.0.0",
      version_code: 1,
      plan_tier: "standard",
    });
    assert.equal(draft.ok, true);
    await grantEntitlement(db, draft.campaign_id, dev1.id);

    const launch = await launchCampaignV12(env, dev1, {
      campaign_id: draft.campaign_id,
      group_confirmed: true,
      countries_confirmed: true,
      play_optin_url: "https://play.google.com/apps/testing/com.example.honestapp",
    });

    assert.equal(launch.ok, true);
    assert.equal(launch.job_queued, true);
    assert.equal(launch.job_status, "queued");
    assert.equal(launch.verified_runs, 0);

    const camp = await db.prepare("SELECT * FROM campaigns WHERE id = ?").bind(draft.campaign_id).first();
    assert.equal(camp.current_day, 0);
    assert.equal(camp.testers_opted_in, 0);
    assert.equal(camp.avg_ram_mb, null);
    assert.equal(camp.avg_jank_pct, null);
    assert.equal(camp.crash_count, null);
    assert.equal(camp.anr_count, null);
    assert.notEqual(camp.preflight_status, "verified_closed_track");
    assert.equal(camp.production_answers_md, null);

    // Zero daily_checkins, zero tester_nodes opted_in, zero qa_runs
    const checkins = await db.prepare("SELECT COUNT(*) AS cnt FROM daily_checkins WHERE campaign_id = ?").bind(draft.campaign_id).first();
    const runs = await db.prepare("SELECT COUNT(*) AS cnt FROM qa_runs WHERE campaign_id = ?").bind(draft.campaign_id).first();
    const job = await db.prepare("SELECT * FROM qa_jobs WHERE id = ?").bind(launch.job_id).first();

    assert.equal(checkins.cnt, 0);
    assert.equal(runs.cnt, 0);
    assert.equal(job.status, "queued");
    assert.equal(job.assigned_device_id, null); // No hardcoded device serial!
    assert.equal(job.attempt_no, 0);
  } finally {
    db.close();
  }
});

test("E02: Repeat & concurrent launches are idempotent with zero duplicate jobs", async () => {
  const { db, env, dev1 } = await setupHarness();
  try {
    const draft = await createOrUpdateCampaignDraft(env, dev1, {
      app_package: "com.example.idemlaunch",
      version_name: "1.0.0",
      version_code: 1,
    });
    await grantEntitlement(db, draft.campaign_id, dev1.id);

    const [r1, r2, r3] = await Promise.all([
      launchCampaignV12(env, dev1, { campaign_id: draft.campaign_id, group_confirmed: true, countries_confirmed: true }),
      launchCampaignV12(env, dev1, { campaign_id: draft.campaign_id, group_confirmed: true, countries_confirmed: true }),
      launchCampaignV12(env, dev1, { campaign_id: draft.campaign_id, group_confirmed: true, countries_confirmed: true }),
    ]);

    assert.equal(r1.ok, true);
    assert.equal(r2.ok, true);
    assert.equal(r3.ok, true);
    assert.equal(r1.job_id, r2.job_id);
    assert.equal(r2.job_id, r3.job_id);

    const jobsCnt = await db.prepare("SELECT COUNT(*) AS cnt FROM qa_jobs WHERE campaign_id = ?").bind(draft.campaign_id).first();
    const relsCnt = await db.prepare("SELECT COUNT(*) AS cnt FROM app_releases WHERE campaign_id = ?").bind(draft.campaign_id).first();
    assert.equal(jobsCnt.cnt, 1);
    assert.equal(relsCnt.cnt, 1);
  } finally {
    db.close();
  }
});

test("E03: Unpaid, refunded, unauthorized, or incomplete setup campaigns cannot launch; active admin_waiver can", async () => {
  const { db, env, dev1, dev2 } = await setupHarness();
  try {
    const draft = await createOrUpdateCampaignDraft(env, dev1, { app_package: "com.example.unpaid" });

    // Unpaid -> 402
    const unpaidRes = await launchCampaignV12(env, dev1, {
      campaign_id: draft.campaign_id,
      group_confirmed: true,
      countries_confirmed: true,
    });
    assert.equal(unpaidRes.ok, false);
    assert.equal(unpaidRes.status, 402);
    assert.equal(unpaidRes.code, "ENTITLEMENT_REQUIRED");

    // Cross-tenant launch attempt -> 403
    const crossTenant = await launchCampaignV12(env, dev2, {
      campaign_id: draft.campaign_id,
      group_confirmed: true,
      countries_confirmed: true,
    });
    assert.equal(crossTenant.ok, false);
    assert.equal(crossTenant.status, 403);

    // Refunded entitlement -> 402
    await grantEntitlement(db, draft.campaign_id, dev1.id, { status: "refunded" });
    const refundedRes = await launchCampaignV12(env, dev1, {
      campaign_id: draft.campaign_id,
      group_confirmed: true,
      countries_confirmed: true,
    });
    assert.equal(refundedRes.ok, false);
    assert.equal(refundedRes.status, 402);

    // Switch to active admin_waiver, test incomplete setup -> 400
    await db
      .prepare("UPDATE campaign_entitlements SET source_type = 'admin_waiver', status = 'active' WHERE campaign_id = ?")
      .bind(draft.campaign_id)
      .run();
    const incompleteRes = await launchCampaignV12(env, dev1, {
      campaign_id: draft.campaign_id,
      group_confirmed: true,
      countries_confirmed: false,
    });
    assert.equal(incompleteRes.ok, false);
    assert.equal(incompleteRes.status, 400);
    assert.equal(incompleteRes.code, "SETUP_INCOMPLETE");

    // Complete setup with active admin_waiver -> succeeds
    const waivedOk = await launchCampaignV12(env, dev1, {
      campaign_id: draft.campaign_id,
      group_confirmed: true,
      countries_confirmed: true,
    });
    assert.equal(waivedOk.ok, true);
    assert.equal(waivedOk.job_queued, true);
  } finally {
    db.close();
  }
});

test("E04: Preflight never infers closed-track readiness from HTTP 404 or network failure, and rejects mismatched packages/URLs", async () => {
  const { db, env, dev1 } = await setupHarness();
  try {
    const draft = await createOrUpdateCampaignDraft(env, dev1, { app_package: "com.example.preflight" });

    // HTTP 404 -> strictly not_listed_or_unverified + unknown
    const res404 = await runPreflightCheck(
      env,
      dev1,
      { campaign_id: draft.campaign_id, app_package: "com.example.preflight" },
      async () => ({ status: 404, text: async () => "Not Found" })
    );
    assert.equal(res404.ok, true);
    assert.equal(res404.play_store_http_status, 404);
    assert.equal(res404.public_reachability, "not_listed_or_unverified");
    assert.equal(res404.readiness_status, "unknown");
    assert.equal(res404.closed_track_verified, false);

    // Network failure -> strictly not_listed_or_unverified + unknown
    const resNetErr = await runPreflightCheck(
      env,
      dev1,
      { campaign_id: draft.campaign_id },
      async () => {
        throw new Error("Simulated DNS timeout");
      }
    );
    assert.equal(resNetErr.ok, true);
    assert.equal(resNetErr.public_reachability, "not_listed_or_unverified");
    assert.equal(resNetErr.readiness_status, "unknown");
    assert.equal(resNetErr.probe_error, "NETWORK_ERROR");

    // Mismatched package vs campaign -> 400 PACKAGE_MISMATCH
    const resMismatch = await runPreflightCheck(
      env,
      dev1,
      { campaign_id: draft.campaign_id, app_package: "com.other.different" },
      async () => ({ status: 200, text: async () => "<title>Other</title>" })
    );
    assert.equal(resMismatch.ok, false);
    assert.equal(resMismatch.status, 400);
    assert.equal(resMismatch.code, "PACKAGE_MISMATCH");

    // Non-canonical Play opt-in URL -> 400 INVALID_PLAY_OPTIN_URL
    const resBadUrl = await runPreflightCheck(
      env,
      dev1,
      { campaign_id: draft.campaign_id, play_optin_url: "https://evil.example.test/apps/testing/com.example.preflight" },
      async () => ({ status: 200, text: async () => "" })
    );
    assert.equal(resBadUrl.ok, false);
    assert.equal(resBadUrl.status, 400);
    assert.equal(resBadUrl.code, "INVALID_PLAY_OPTIN_URL");
  } finally {
    db.close();
  }
});

test("E05: Device inventory reflects observed devices only; launch with 0 approved devices stays awaiting_device_capacity", async () => {
  const { db, env, dev1 } = await setupHarness({ withApprovedDevice: false });
  try {
    const emptyInv = await getDeviceInventory(env);
    assert.equal(emptyInv.observed_devices.length, 0);
    assert.equal(emptyInv.active_approved_count, 0);

    const draft = await createOrUpdateCampaignDraft(env, dev1, { app_package: "com.example.nocap" });
    await grantEntitlement(db, draft.campaign_id, dev1.id);

    const launch = await launchCampaignV12(env, dev1, {
      campaign_id: draft.campaign_id,
      group_confirmed: true,
      countries_confirmed: true,
    });
    assert.equal(launch.ok, true);
    assert.equal(launch.campaign_status, "awaiting_device_capacity");
    assert.equal(launch.job_queued, false);
    assert.equal(launch.job_id, null);

    // Register one device and confirm secret_hash is never leaked in inventory
    await registerDevice(env, {
      device_id: "dev_sim_001",
      label: "Observed Test Device",
      secret: DEV1_SECRET,
      owner_approved: 1,
      status: "active",
    });
    const inv = await getDeviceInventory(env);
    assert.equal(inv.active_approved_count, 1);
    assert.equal(inv.observed_devices.length, 1);
    assert.equal(inv.observed_devices[0].device_id, "dev_sim_001");
    assert.equal("secret_hash" in inv.observed_devices[0], false);
    assert.equal("secret_salt" in inv.observed_devices[0], false);
  } finally {
    db.close();
  }
});

test("E06, E07, E08, E09: Honest report separates human testers vs automated runs, excludes legacy_unverified, verifies failing runs & preserves nulls", async () => {
  const { db, env, dev1 } = await setupHarness();
  try {
    const draft = await createOrUpdateCampaignDraft(env, dev1, {
      app_package: "com.example.reportapp",
      app_name: "Report App",
      version_name: "1.0.0",
      version_code: 10,
    });

    // E07: Unpaid draft report contains zero fabricated metrics or feedback stories
    const draftRep = await buildHonestEvidenceReport(env, draft.campaign_id);
    assert.equal(draftRep.ok, true);
    assert.equal(draftRep.requires_developer_review, true);
    assert.equal(draftRep.approval_guarantee, false);
    assert.equal(draftRep.automated_device_runs.total_verified_runs, 0);
    assert.equal(draftRep.measured_metrics.ram_pss_mb.avg, null);
    assert.equal(draftRep.measured_metrics.ram_pss_mb.display, "Not measured");
    assert.equal(draftRep.measured_metrics.crash_count.total, null);
    assert.equal(draftRep.human_testing.feedback_note, "No verified human tester feedback recorded yet");
    assert.ok(draftRep.missing_prerequisites.length >= 4);
    assert.equal(draftRep.draft_notes.markdown.includes("Pixel 8 Pro"), false);
    assert.equal(draftRep.draft_notes.markdown.includes("100% crash-free"), false);

    // E08: Insert legacy_unverified daily_checkins row (with old V11 fake 83.03 MB) -> MUST be excluded from verified aggregates!
    await db
      .prepare(
        `INSERT INTO daily_checkins (campaign_id, day_number, date_str, version_code, testers_active, avg_ram_mb, avg_jank_pct, crash_count, anr_count, proof_sha256, status, provenance, original_status)
         VALUES (?, 1, '2026-11-20', 10, 15, 83.03, 4.6, 0, 0, 'legacyhash', 'verified', 'legacy_unverified', 'verified')`
      )
      .bind(draft.campaign_id)
      .run();

    const legacyRep = await buildHonestEvidenceReport(env, draft.campaign_id);
    assert.equal(legacyRep.automated_device_runs.total_verified_runs, 0);
    assert.equal(legacyRep.measured_metrics.ram_pss_mb.avg, null);
    assert.equal(legacyRep.legacy_records.excluded_from_verified_aggregates, true);
    assert.equal(legacyRep.legacy_records.legacy_daily_checkins_count, 1);

    // Now grant entitlement, launch, poll, and submit a valid FAILING run with partial/null metrics (E09)
    await grantEntitlement(db, draft.campaign_id, dev1.id);
    const launch = await launchCampaignV12(env, dev1, {
      campaign_id: draft.campaign_id,
      group_confirmed: true,
      countries_confirmed: true,
    });
    const nowSec = Math.floor(Date.now() / 1000);
    const pollReq = await makeSignedRequest({
      deviceId: "dev_sim_001",
      secret: DEV1_SECRET,
      pathWithQuery: "/api/worker/v2/poll",
      body: { device_id: "dev_sim_001" },
      timestampSec: nowSec,
      nonce: "nc_e09_poll_01",
    });
    const polled = await handleWorkerRequest(pollReq, env, { nowMs: nowSec * 1000 });
    assert.equal(polled.ok, true);
    assert.equal(polled.job.job_id, launch.job_id);

    const manifest1 = await sha256Hex("valid-failing-run-manifest-01");
    const recFail = await validateAndRecordRunEvidence(env, {
      job_id: polled.job.job_id,
      campaign_id: draft.campaign_id,
      release_id: launch.release_id,
      device_id: "dev_sim_001",
      attempt_no: polled.job.attempt_no,
      observed_package: "com.example.reportapp",
      observed_version_code: 10,
      observed_version_name: "1.0.0",
      outcome: "failed",
      reason_code: "CRASH_OR_ANR_DETECTED",
      metrics: {
        ram_pss_mb: 112.5,
        ram_status: "measured",
        jank_pct: null,
        jank_status: "not_measured", // Unmeasured stays NULL, NOT 0!
        crash_count: 2,
        crash_status: "measured",
        anr_count: null,
        anr_status: "timeout",
      },
      steps: [{ case_id: "launch", expected: "0 crashes", actual: "2 crashes", passed: false }],
      manifest_sha256: manifest1,
    });

    assert.equal(recFail.ok, true);
    assert.equal(recFail.outcome, "failed");
    assert.equal(recFail.evidence_status, "verified"); // Valid failing test is VERIFIED evidence!
    assert.equal(recFail.metrics.jank_pct, null);
    assert.equal(recFail.metrics.anr_count, null);

    // Also test that a forged 'passed' run with wrong package gets evidence_status='rejected'
    const job2Id = "job_reject_test_01";
    await db
      .prepare(
        `INSERT INTO qa_jobs (id, campaign_id, release_id, app_package, operation_type, idempotency_key, status, assigned_device_id, attempt_no, max_attempts, leased_until)
         VALUES (?, ?, ?, 'com.example.reportapp', 'smoke_qa', 'idem_rej_01', 'leased', 'dev_sim_001', 1, 3, datetime('now', '+5 minutes'))`
      )
      .bind(job2Id, draft.campaign_id, launch.release_id)
      .run();
    const recRej = await validateAndRecordRunEvidence(env, {
      job_id: job2Id,
      campaign_id: draft.campaign_id,
      release_id: launch.release_id,
      device_id: "dev_sim_001",
      attempt_no: 1,
      observed_package: "com.wrong.package",
      observed_version_code: 10,
      outcome: "passed",
      metrics: { ram_pss_mb: 50, ram_status: "measured", jank_pct: 1, jank_status: "measured", crash_count: 0, crash_status: "measured", anr_count: 0, anr_status: "measured" },
      manifest_sha256: await sha256Hex("tampered-pass-manifest"),
    });
    assert.equal(recRej.ok, true);
    assert.equal(recRej.evidence_status, "rejected");
    assert.equal(recRej.rejection_reason, "OBSERVED_PACKAGE_MISMATCH");

    // E06: Insert human_tester_enrollments (1 verified with real feedback, 1 assigned, 1 legacy_unverified)
    await db
      .prepare(
        `INSERT INTO human_tester_enrollments (id, campaign_id, participant_ref, consent_recorded_at, enrollment_status, provenance, feedback_summary)
         VALUES ('hte_1', ?, 'tester_ref_01', datetime('now'), 'opted_in_verified', 'human_attested', 'Login button alignment clipped on 320px screen'),
                ('hte_2', ?, 'tester_ref_02', datetime('now'), 'assigned', 'human_attested', NULL),
                ('hte_legacy', ?, 'legacy_slot_01', NULL, 'opted_in_verified', 'legacy_unverified', 'Should be excluded')`
      )
      .bind(draft.campaign_id, draft.campaign_id, draft.campaign_id)
      .run();

    const finalRep = await buildHonestEvidenceReport(env, draft.campaign_id);
    // Automated runs: only 1 verified (the failing one); rejected excluded from verified count!
    assert.equal(finalRep.automated_device_runs.total_verified_runs, 1);
    assert.equal(finalRep.automated_device_runs.failed_runs, 1);
    assert.equal(finalRep.automated_device_runs.passed_runs, 0);
    assert.equal(finalRep.automated_device_runs.rejected_runs, 1);
    assert.equal(finalRep.measured_metrics.ram_pss_mb.avg, 112.5);
    assert.equal(finalRep.measured_metrics.ram_pss_mb.sample_count, 1);
    assert.equal(finalRep.measured_metrics.jank_pct.avg, null);
    assert.equal(finalRep.measured_metrics.jank_pct.display, "Not measured");
    assert.equal(finalRep.measured_metrics.crash_count.total, 2);
    assert.equal(finalRep.measured_metrics.anr_count.total, null);

    // Human testers strictly separate from automated runs & legacy human excluded!
    assert.equal(finalRep.human_testing.verified_human_testers, 1);
    assert.equal(finalRep.human_testing.assigned_human_testers, 1);
    assert.equal(finalRep.human_testing.legacy_human_records_excluded, 1);
    assert.equal(finalRep.human_testing.feedback_items.length, 1);
    assert.equal(finalRep.human_testing.feedback_items[0].feedback_summary, "Login button alignment clipped on 320px screen");
  } finally {
    db.close();
  }
});

test("E10: Admin advance_day is blocked (403) and release updates preserve prior release qa_runs intact", async () => {
  const { db, env, dev1, admin1 } = await setupHarness();
  try {
    const draft = await createOrUpdateCampaignDraft(env, dev1, {
      app_package: "com.example.releaseiso",
      version_name: "1.0.0",
      version_code: 1,
    });
    await grantEntitlement(db, draft.campaign_id, dev1.id);
    const launch = await launchCampaignV12(env, dev1, {
      campaign_id: draft.campaign_id,
      group_confirmed: true,
      countries_confirmed: true,
    });

    // Admin advance_day strictly disabled
    const advRes = await handleAdminCampaignActionV12(env, admin1, {
      campaign_id: draft.campaign_id,
      action: "advance_day",
    });
    assert.equal(advRes.ok, false);
    assert.equal(advRes.status, 403);
    assert.equal(advRes.code, "UNSUPPORTED_SYNTHETIC_EVIDENCE");

    // Record a verified run against v1.0.0 (versionCode 1)
    const nowSec = Math.floor(Date.now() / 1000);
    const polled = await handleWorkerRequest(
      await makeSignedRequest({
        deviceId: "dev_sim_001",
        secret: DEV1_SECRET,
        pathWithQuery: "/api/worker/v2/poll",
        body: {},
        timestampSec: nowSec,
        nonce: "nc_e10_poll_1",
      }),
      env,
      { nowMs: nowSec * 1000 }
    );
    const v1Manifest = await sha256Hex("v1-run-manifest");
    const v1Comp = await handleWorkerRequest(
      await makeSignedRequest({
        deviceId: "dev_sim_001",
        secret: DEV1_SECRET,
        pathWithQuery: "/api/worker/v2/complete",
        body: {
          job_id: polled.job.job_id,
          campaign_id: draft.campaign_id,
          release_id: launch.release_id,
          attempt_no: polled.job.attempt_no,
          lease_token: polled.job.lease_token,
          observed_package: "com.example.releaseiso",
          observed_version_code: 1,
          observed_version_name: "1.0.0",
          outcome: "passed",
          metrics: { ram_pss_mb: 75.0, ram_status: "measured", jank_pct: 1.5, jank_status: "measured", crash_count: 0, crash_status: "measured", anr_count: 0, anr_status: "measured" },
          steps: [{ case_id: "smoke", expected: "ok", actual: "ok", passed: true }],
          manifest_sha256: v1Manifest,
        },
        timestampSec: nowSec + 1,
        nonce: "nc_e10_comp_1",
      }),
      env,
      { nowMs: (nowSec + 1) * 1000 }
    );
    assert.equal(v1Comp.ok, true);

    // Sync v2.0.0 (versionCode 2) via CI API
    const ciRes = await createOrSyncCiRelease(
      env,
      { user_id: dev1.id, role: "customer", scopes: ["ci:release", "ci:read"] },
      {
        campaign_id: draft.campaign_id,
        app_package: "com.example.releaseiso",
        version_name: "2.0.0",
        version_code: 2,
        idempotency_key: "ci_rel_v2_001",
      }
    );
    assert.equal(ciRes.ok, true);
    assert.equal(ciRes.job_queued, true);

    // Prior v1.0.0 run MUST still be tied to v1 release_id & intact!
    const report = await buildHonestEvidenceReport(env, draft.campaign_id);
    assert.equal(report.releases_tested.length, 2);
    const rel1 = report.releases_tested.find((r) => r.version_code === 1);
    const rel2 = report.releases_tested.find((r) => r.version_code === 2);
    assert.equal(rel1.verified_runs, 1);
    assert.equal(rel1.passed_runs, 1);
    assert.equal(rel2.verified_runs, 0);
  } finally {
    db.close();
  }
});

// ============================================================================
// WP5: HARDWARE PROTOCOL v2, ATOMIC QUEUE, LEASES & WATCHDOG (Q01–Q09)
// ============================================================================

test("Q01: Parallel polls yield strictly one lease per job attempt and hash lease_token in D1", async () => {
  const { db, env, dev1 } = await setupHarness({ withApprovedDevice: true, withSecondDevice: true });
  try {
    const draft = await createOrUpdateCampaignDraft(env, dev1, { app_package: "com.example.racepoll" });
    await grantEntitlement(db, draft.campaign_id, dev1.id);
    const launch = await launchCampaignV12(env, dev1, {
      campaign_id: draft.campaign_id,
      group_confirmed: true,
      countries_confirmed: true,
    });

    const nowSec = Math.floor(Date.now() / 1000);
    const [req1, req2] = await Promise.all([
      makeSignedRequest({ deviceId: "dev_sim_001", secret: DEV1_SECRET, pathWithQuery: "/api/worker/v2/poll", body: {}, timestampSec: nowSec, nonce: "nc_q01_dev1" }),
      makeSignedRequest({ deviceId: "dev_sim_002", secret: DEV2_SECRET, pathWithQuery: "/api/worker/v2/poll", body: {}, timestampSec: nowSec, nonce: "nc_q01_dev2" }),
    ]);

    const [p1, p2] = await Promise.all([
      handleWorkerRequest(req1, env, { nowMs: nowSec * 1000 }),
      handleWorkerRequest(req2, env, { nowMs: nowSec * 1000 }),
    ]);

    const winners = [p1, p2].filter((p) => p.ok && p.job !== null);
    const empties = [p1, p2].filter((p) => p.ok && p.job === null);
    assert.equal(winners.length, 1);
    assert.equal(empties.length, 1);
    assert.equal(winners[0].job.job_id, launch.job_id);
    assert.equal(winners[0].job.attempt_no, 1);

    // Raw lease_token must NOT be stored in DB — only its SHA-256 hash!
    const dbJob = await db.prepare("SELECT * FROM qa_jobs WHERE id = ?").bind(launch.job_id).first();
    assert.notEqual(dbJob.active_lease_hash, winners[0].job.lease_token);
    assert.equal(dbJob.active_lease_hash, await sha256Hex(winners[0].job.lease_token));
  } finally {
    db.close();
  }
});

test("Q02 & Q03: Expired/reclaimed lease stale completion rejected (409) and cross-entity mismatch rejected (403)", async () => {
  const { db, env, dev1 } = await setupHarness({ withApprovedDevice: true, withSecondDevice: true });
  try {
    const draft = await createOrUpdateCampaignDraft(env, dev1, { app_package: "com.example.stalelease" });
    await grantEntitlement(db, draft.campaign_id, dev1.id);
    const launch = await launchCampaignV12(env, dev1, {
      campaign_id: draft.campaign_id,
      group_confirmed: true,
      countries_confirmed: true,
    });

    const t0Sec = 1764000000;
    const poll1 = await handleWorkerRequest(
      await makeSignedRequest({ deviceId: "dev_sim_001", secret: DEV1_SECRET, pathWithQuery: "/api/worker/v2/poll", body: {}, timestampSec: t0Sec, nonce: "nc_q02_p1" }),
      env,
      { nowMs: t0Sec * 1000, leaseDurationSec: 60 }
    );
    assert.equal(poll1.job.attempt_no, 1);

    // Q03: Wrong campaign_id -> 403 without mutating job
    const wrongCamp = await handleWorkerRequest(
      await makeSignedRequest({
        deviceId: "dev_sim_001",
        secret: DEV1_SECRET,
        pathWithQuery: "/api/worker/v2/complete",
        body: {
          job_id: poll1.job.job_id,
          campaign_id: "camp_wrong_other",
          release_id: launch.release_id,
          attempt_no: 1,
          lease_token: poll1.job.lease_token,
          outcome: "passed",
          manifest_sha256: await sha256Hex("m1"),
        },
        timestampSec: t0Sec + 5,
        nonce: "nc_q03_wc",
      }),
      env,
      { nowMs: (t0Sec + 5) * 1000 }
    );
    assert.equal(wrongCamp.ok, false);
    assert.equal(wrongCamp.status, 403);
    assert.equal(wrongCamp.code, "CAMPAIGN_MISMATCH");

    // Q03: Wrong device tries to complete dev_sim_001's job -> 403
    const wrongDev = await handleWorkerRequest(
      await makeSignedRequest({
        deviceId: "dev_sim_002",
        secret: DEV2_SECRET,
        pathWithQuery: "/api/worker/v2/complete",
        body: {
          job_id: poll1.job.job_id,
          campaign_id: draft.campaign_id,
          release_id: launch.release_id,
          attempt_no: 1,
          lease_token: poll1.job.lease_token,
          outcome: "passed",
          manifest_sha256: await sha256Hex("m1"),
        },
        timestampSec: t0Sec + 6,
        nonce: "nc_q03_wd",
      }),
      env,
      { nowMs: (t0Sec + 6) * 1000 }
    );
    assert.equal(wrongDev.ok, false);
    assert.equal(wrongDev.status, 403);
    assert.equal(wrongDev.code, "WRONG_DEVICE_FOR_JOB");

    // Q02: Advance clock past lease expiry (t0 + 65s) -> watchdog reclaims and requeues; dev_sim_002 claims attempt 2
    const wd = await runQueueWatchdog(env, { nowMs: (t0Sec + 65) * 1000, baseBackoffSec: 10 });
    assert.equal(wd.requeued_count, 1);

    const poll2 = await handleWorkerRequest(
      await makeSignedRequest({ deviceId: "dev_sim_002", secret: DEV2_SECRET, pathWithQuery: "/api/worker/v2/poll", body: {}, timestampSec: t0Sec + 80, nonce: "nc_q02_p2" }),
      env,
      { nowMs: (t0Sec + 80) * 1000 }
    );
    assert.equal(poll2.ok, true);
    assert.equal(poll2.job.attempt_no, 2);

    // Original stale owner (dev_sim_001, attempt 1) tries to complete -> rejected 409 STALE_OR_CONFLICTING_COMPLETION!
    const staleComp = await handleWorkerRequest(
      await makeSignedRequest({
        deviceId: "dev_sim_001",
        secret: DEV1_SECRET,
        pathWithQuery: "/api/worker/v2/complete",
        body: {
          job_id: poll1.job.job_id,
          campaign_id: draft.campaign_id,
          release_id: launch.release_id,
          attempt_no: 1,
          lease_token: poll1.job.lease_token,
          observed_package: "com.example.stalelease",
          observed_version_code: 1,
          outcome: "passed",
          metrics: { ram_pss_mb: 70, ram_status: "measured", jank_pct: 1, jank_status: "measured", crash_count: 0, crash_status: "measured", anr_count: 0, anr_status: "measured" },
          manifest_sha256: await sha256Hex("stale-manifest"),
        },
        timestampSec: t0Sec + 85,
        nonce: "nc_q02_stale",
      }),
      env,
      { nowMs: (t0Sec + 85) * 1000 }
    );
    assert.equal(staleComp.ok, false);
    assert.equal(staleComp.status, 409);
    assert.equal(staleComp.code, "STALE_OR_CONFLICTING_COMPLETION");

    // Verify attempt 2 on dev_sim_002 is untouched
    const jobAfter = await db.prepare("SELECT status, assigned_device_id, attempt_no FROM qa_jobs WHERE id = ?").bind(launch.job_id).first();
    assert.equal(jobAfter.status, "leased");
    assert.equal(jobAfter.assigned_device_id, "dev_sim_002");
    assert.equal(jobAfter.attempt_no, 2);
  } finally {
    db.close();
  }
});

test("Q04: Anti-replay rejects duplicate nonce, timestamp skew > 60s, tampered query, and tampered body", async () => {
  const { db, env } = await setupHarness();
  try {
    const nowSec = 1764001000;
    const validReq = await makeSignedRequest({
      deviceId: "dev_sim_001",
      secret: DEV1_SECRET,
      pathWithQuery: "/api/worker/v2/heartbeat?b=2&a=1",
      body: { model: "Sim Phone", android_ver: "Android 14", capabilities: { sdk_int: 34 } },
      timestampSec: nowSec,
      nonce: "nc_replay_unique_01",
    });

    // First call succeeds
    const r1 = await handleWorkerRequest(validReq.clone(), env, { nowMs: nowSec * 1000 });
    assert.equal(r1.ok, true);

    // Exact replay with same nonce -> 409 NONCE_REPLAY
    const rReplay = await handleWorkerRequest(validReq.clone(), env, { nowMs: (nowSec + 1) * 1000 });
    assert.equal(rReplay.ok, false);
    assert.equal(rReplay.status, 409);
    assert.equal(rReplay.code, "NONCE_REPLAY");

    // Timestamp skew > 60s -> 401 TIMESTAMP_OUT_OF_WINDOW
    const oldReq = await makeSignedRequest({
      deviceId: "dev_sim_001",
      secret: DEV1_SECRET,
      pathWithQuery: "/api/worker/v2/heartbeat",
      body: { model: "Sim Phone" },
      timestampSec: nowSec - 61,
      nonce: "nc_old_ts_01",
    });
    const rOld = await handleWorkerRequest(oldReq, env, { nowMs: nowSec * 1000 });
    assert.equal(rOld.ok, false);
    assert.equal(rOld.status, 401);
    assert.equal(rOld.code, "TIMESTAMP_OUT_OF_WINDOW");

    // Tampered query string after signing -> 403 INVALID_SIGNATURE
    const signedQuery = await signWorkerV2Request({
      deviceId: "dev_sim_001",
      secret: DEV1_SECRET,
      method: "POST",
      urlOrPath: "https://worker.example.test/api/worker/v2/heartbeat?a=1",
      rawBody: '{"model":"Sim"}',
      timestampSec: nowSec,
      nonce: "nc_tamper_q_01",
    });
    const tamperedQueryReq = new Request("https://worker.example.test/api/worker/v2/heartbeat?a=2", {
      method: "POST",
      headers: signedQuery.headers,
      body: '{"model":"Sim"}',
    });
    const rTamperQ = await handleWorkerRequest(tamperedQueryReq, env, { nowMs: nowSec * 1000 });
    assert.equal(rTamperQ.ok, false);
    assert.equal(rTamperQ.status, 403);
    assert.equal(rTamperQ.code, "INVALID_SIGNATURE");

    // Tampered body after signing -> 403 INVALID_SIGNATURE
    const tamperedBodyReq = new Request("https://worker.example.test/api/worker/v2/heartbeat?a=1", {
      method: "POST",
      headers: signedQuery.headers,
      body: '{"model":"Tampered"}',
    });
    const rTamperB = await handleWorkerRequest(tamperedBodyReq, env, { nowMs: nowSec * 1000 });
    assert.equal(rTamperB.ok, false);
    assert.equal(rTamperB.status, 403);
    assert.equal(rTamperB.code, "INVALID_SIGNATURE");

    // Heartbeat rejects disallowed accounts PII array -> 400 DISALLOWED_PII_FIELD
    const piiHbReq = await makeSignedRequest({
      deviceId: "dev_sim_001",
      secret: DEV1_SECRET,
      pathWithQuery: "/api/worker/v2/heartbeat",
      body: { model: "Sim", accounts: ["dev1@example.test"] },
      timestampSec: nowSec,
      nonce: "nc_hb_pii_01",
    });
    const rPii = await handleWorkerRequest(piiHbReq, env, { nowMs: nowSec * 1000 });
    assert.equal(rPii.ok, false);
    assert.equal(rPii.status, 400);
    assert.equal(rPii.code, "DISALLOWED_PII_FIELD");
  } finally {
    db.close();
  }
});

test("Q05: Lease renew enforces current owner and strict 15-minute max runtime ceiling", async () => {
  const { db, env, dev1 } = await setupHarness({ withApprovedDevice: true, withSecondDevice: true });
  try {
    const draft = await createOrUpdateCampaignDraft(env, dev1, { app_package: "com.example.renew" });
    await grantEntitlement(db, draft.campaign_id, dev1.id);
    await launchCampaignV12(env, dev1, { campaign_id: draft.campaign_id, group_confirmed: true, countries_confirmed: true });

    const t0Sec = 1764002000;
    const polled = await handleWorkerRequest(
      await makeSignedRequest({ deviceId: "dev_sim_001", secret: DEV1_SECRET, pathWithQuery: "/api/worker/v2/poll", body: {}, timestampSec: t0Sec, nonce: "nc_q05_poll" }),
      env,
      { nowMs: t0Sec * 1000, leaseDurationSec: 300 }
    );

    // Non-owner device cannot renew -> 403
    const wrongOwner = await handleWorkerRequest(
      await makeSignedRequest({
        deviceId: "dev_sim_002",
        secret: DEV2_SECRET,
        pathWithQuery: "/api/worker/v2/renew",
        body: { job_id: polled.job.job_id, attempt_no: 1, lease_token: polled.job.lease_token, status: "running" },
        timestampSec: t0Sec + 60,
        nonce: "nc_q05_wrong",
      }),
      env,
      { nowMs: (t0Sec + 60) * 1000 }
    );
    assert.equal(wrongOwner.status, 403);

    // Owner renews successfully & transitions leased -> running
    const okRenew = await handleWorkerRequest(
      await makeSignedRequest({
        deviceId: "dev_sim_001",
        secret: DEV1_SECRET,
        pathWithQuery: "/api/worker/v2/renew",
        body: { job_id: polled.job.job_id, attempt_no: 1, lease_token: polled.job.lease_token, status: "running", extend_sec: 300 },
        timestampSec: t0Sec + 200,
        nonce: "nc_q05_ok1",
      }),
      env,
      { nowMs: (t0Sec + 200) * 1000 }
    );
    assert.equal(okRenew.ok, true);
    assert.equal(okRenew.job_status, "running");

    // Simulate near max runtime (t0 + 850s) -> leased_until clamped at t0 + 900s!
    await db
      .prepare("UPDATE qa_jobs SET leased_until = ? WHERE id = ?")
      .bind(new Date((t0Sec + 880) * 1000).toISOString(), polled.job.job_id)
      .run();
    const clampedRenew = await handleWorkerRequest(
      await makeSignedRequest({
        deviceId: "dev_sim_001",
        secret: DEV1_SECRET,
        pathWithQuery: "/api/worker/v2/renew",
        body: { job_id: polled.job.job_id, attempt_no: 1, lease_token: polled.job.lease_token, extend_sec: 300 },
        timestampSec: t0Sec + 850,
        nonce: "nc_q05_clamp",
      }),
      env,
      { nowMs: (t0Sec + 850) * 1000 }
    );
    assert.equal(clampedRenew.ok, true);
    assert.equal(clampedRenew.leased_until, new Date((t0Sec + WORKER_MAX_RUNTIME_SEC) * 1000).toISOString());

    // Beyond max runtime (t0 + 905s with artificial future lease) -> 409 MAX_RUNTIME_EXCEEDED
    await db
      .prepare("UPDATE qa_jobs SET leased_until = ? WHERE id = ?")
      .bind(new Date((t0Sec + 950) * 1000).toISOString(), polled.job.job_id)
      .run();
    const exceeded = await handleWorkerRequest(
      await makeSignedRequest({
        deviceId: "dev_sim_001",
        secret: DEV1_SECRET,
        pathWithQuery: "/api/worker/v2/renew",
        body: { job_id: polled.job.job_id, attempt_no: 1, lease_token: polled.job.lease_token },
        timestampSec: t0Sec + 905,
        nonce: "nc_q05_exceed",
      }),
      env,
      { nowMs: (t0Sec + 905) * 1000 }
    );
    assert.equal(exceeded.ok, false);
    assert.equal(exceeded.status, 409);
    assert.equal(exceeded.code, "MAX_RUNTIME_EXCEEDED");
  } finally {
    db.close();
  }
});

test("Q06: Identical duplicate completion is idempotent (200); conflicting completion is rejected (409)", async () => {
  const { db, env, dev1 } = await setupHarness();
  try {
    const draft = await createOrUpdateCampaignDraft(env, dev1, { app_package: "com.example.dupcomp" });
    await grantEntitlement(db, draft.campaign_id, dev1.id);
    const launch = await launchCampaignV12(env, dev1, { campaign_id: draft.campaign_id, group_confirmed: true, countries_confirmed: true });

    const t0Sec = 1764003000;
    const polled = await handleWorkerRequest(
      await makeSignedRequest({ deviceId: "dev_sim_001", secret: DEV1_SECRET, pathWithQuery: "/api/worker/v2/poll", body: {}, timestampSec: t0Sec, nonce: "nc_q06_poll" }),
      env,
      { nowMs: t0Sec * 1000 }
    );

    const manifestHex = await sha256Hex("identical-completion-manifest");
    const compBody = {
      job_id: polled.job.job_id,
      campaign_id: draft.campaign_id,
      release_id: launch.release_id,
      attempt_no: 1,
      lease_token: polled.job.lease_token,
      observed_package: "com.example.dupcomp",
      observed_version_code: 1,
      observed_version_name: "1.0.0",
      outcome: "passed",
      metrics: { ram_pss_mb: 64.5, ram_status: "measured", jank_pct: 1.2, jank_status: "measured", crash_count: 0, crash_status: "measured", anr_count: 0, anr_status: "measured" },
      steps: [{ case_id: "smoke", expected: "ok", actual: "ok", passed: true }],
      manifest_sha256: manifestHex,
    };

    const c1 = await handleWorkerRequest(
      await makeSignedRequest({ deviceId: "dev_sim_001", secret: DEV1_SECRET, pathWithQuery: "/api/worker/v2/complete", body: compBody, timestampSec: t0Sec + 5, nonce: "nc_q06_c1" }),
      env,
      { nowMs: (t0Sec + 5) * 1000 }
    );
    assert.equal(c1.ok, true);
    assert.equal(c1.idempotent_replay, false);

    // Exact duplicate with fresh nonce -> idempotent 200 with SAME run_id
    const c2 = await handleWorkerRequest(
      await makeSignedRequest({ deviceId: "dev_sim_001", secret: DEV1_SECRET, pathWithQuery: "/api/worker/v2/complete", body: compBody, timestampSec: t0Sec + 8, nonce: "nc_q06_c2" }),
      env,
      { nowMs: (t0Sec + 8) * 1000 }
    );
    assert.equal(c2.ok, true);
    assert.equal(c2.idempotent_replay, true);
    assert.equal(c2.run_id, c1.run_id);

    // Conflicting manifest/outcome for same (job_id, attempt_no) -> 409 STALE_OR_CONFLICTING_COMPLETION
    const conflictBody = { ...compBody, outcome: "failed", manifest_sha256: await sha256Hex("conflicting-manifest") };
    const cConflict = await handleWorkerRequest(
      await makeSignedRequest({ deviceId: "dev_sim_001", secret: DEV1_SECRET, pathWithQuery: "/api/worker/v2/complete", body: conflictBody, timestampSec: t0Sec + 10, nonce: "nc_q06_c3" }),
      env,
      { nowMs: (t0Sec + 10) * 1000 }
    );
    assert.equal(cConflict.ok, false);
    assert.equal(cConflict.status, 409);
    assert.equal(cConflict.code, "STALE_OR_CONFLICTING_COMPLETION");
  } finally {
    db.close();
  }
});

test("Q07: Watchdog enforces backoff and dead-letters exhausted jobs cleanly (zero hot-spare fabrication)", async () => {
  const { db, env, dev1 } = await setupHarness();
  try {
    const draft = await createOrUpdateCampaignDraft(env, dev1, { app_package: "com.example.deadletter" });
    await grantEntitlement(db, draft.campaign_id, dev1.id);
    const launch = await launchCampaignV12(env, dev1, { campaign_id: draft.campaign_id, group_confirmed: true, countries_confirmed: true });
    await db.prepare("UPDATE qa_jobs SET max_attempts = 2 WHERE id = ?").bind(launch.job_id).run();

    const t0 = 1764004000;
    // Attempt 1 lease (60s)
    const p1 = await handleWorkerRequest(
      await makeSignedRequest({ deviceId: "dev_sim_001", secret: DEV1_SECRET, pathWithQuery: "/api/worker/v2/poll", body: {}, timestampSec: t0, nonce: "nc_q07_p1" }),
      env,
      { nowMs: t0 * 1000, leaseDurationSec: 60 }
    );
    assert.equal(p1.job.attempt_no, 1);

    // Expire attempt 1 -> watchdog requeues with 30s backoff
    const wd1 = await runQueueWatchdog(env, { nowMs: (t0 + 65) * 1000, baseBackoffSec: 30 });
    assert.equal(wd1.requeued_count, 1);
    assert.equal(wd1.dead_letter_count, 0);

    // Poll during backoff window (t0 + 70s < t0 + 95s) -> returns null!
    const pEarly = await handleWorkerRequest(
      await makeSignedRequest({ deviceId: "dev_sim_001", secret: DEV1_SECRET, pathWithQuery: "/api/worker/v2/poll", body: {}, timestampSec: t0 + 70, nonce: "nc_q07_early" }),
      env,
      { nowMs: (t0 + 70) * 1000 }
    );
    assert.equal(pEarly.job, null);

    // Poll after backoff window (t0 + 100s) -> gets attempt 2
    const p2 = await handleWorkerRequest(
      await makeSignedRequest({ deviceId: "dev_sim_001", secret: DEV1_SECRET, pathWithQuery: "/api/worker/v2/poll", body: {}, timestampSec: t0 + 100, nonce: "nc_q07_p2" }),
      env,
      { nowMs: (t0 + 100) * 1000, leaseDurationSec: 60 }
    );
    assert.equal(p2.job.attempt_no, 2);

    // Expire attempt 2 (max_attempts=2 reached) -> transitions to dead_letter!
    const wd2 = await runQueueWatchdog(env, { nowMs: (t0 + 170) * 1000 });
    assert.equal(wd2.dead_letter_count, 1);

    const dlJob = await db.prepare("SELECT * FROM qa_jobs WHERE id = ?").bind(launch.job_id).first();
    assert.equal(dlJob.status, "dead_letter");
    assert.equal(dlJob.last_error_code, "MAX_ATTEMPTS_EXHAUSTED");
    assert.equal(dlJob.last_error_message.toLowerCase().includes("hot-spare"), false);

    // Zero fabricated qa_runs
    const runsCnt = await db.prepare("SELECT COUNT(*) AS cnt FROM qa_runs WHERE job_id = ?").bind(launch.job_id).first();
    assert.equal(runsCnt.cnt, 0);
  } finally {
    db.close();
  }
});

test("Q08: Concurrent daily scheduling & CI release cap prevent duplicate unintended jobs", async () => {
  const { db, env, dev1 } = await setupHarness();
  try {
    const draft = await createOrUpdateCampaignDraft(env, dev1, { app_package: "com.example.sched" });
    await grantEntitlement(db, draft.campaign_id, dev1.id);
    await launchCampaignV12(env, dev1, { campaign_id: draft.campaign_id, group_confirmed: true, countries_confirmed: true });

    const t0Ms = Date.parse("2026-11-24T12:00:00Z");
    const [w1, w2] = await Promise.all([
      runQueueWatchdog(env, { nowMs: t0Ms, scheduleDaily: true }),
      runQueueWatchdog(env, { nowMs: t0Ms, scheduleDaily: true }),
    ]);
    assert.equal(w1.scheduled_count + w2.scheduled_count, 1);

    // Exceeding MAX_CONCURRENT_CAMPAIGN_JOBS queues no more jobs for the campaign
    const ciKey = { user_id: dev1.id, role: "customer", scopes: ["ci:release"] };
    let skippedAtCap = false;
    for (let v = 2; v <= MAX_CONCURRENT_CAMPAIGN_JOBS + 3; v++) {
      const r = await createOrSyncCiRelease(env, ciKey, {
        campaign_id: draft.campaign_id,
        app_package: "com.example.sched",
        version_name: `1.0.${v}`,
        version_code: v,
      });
      assert.equal(r.ok, true);
      if (r.queue_skip_reason === "campaign_queue_capacity_limit") skippedAtCap = true;
    }
    assert.equal(skippedAtCap, true);

    const activeJobs = await db
      .prepare("SELECT COUNT(*) AS cnt FROM qa_jobs WHERE campaign_id = ? AND status = 'queued'")
      .bind(draft.campaign_id)
      .first();
    assert.equal(activeJobs.cnt, MAX_CONCURRENT_CAMPAIGN_JOBS);

    // Cancel one job explicitly
    const oneJob = await db.prepare("SELECT id FROM qa_jobs WHERE campaign_id = ? LIMIT 1").bind(draft.campaign_id).first();
    const cancelRes = await cancelQaJob(env, oneJob.id, "test_cleanup");
    assert.equal(cancelRes.ok, true);
    assert.equal(cancelRes.job_status, "canceled");
  } finally {
    db.close();
  }
});

test("Q09: Revoked/unapproved/offline devices, legacy v1 endpoints, and shared secret fallback are all denied", async () => {
  const { db, env } = await setupHarness();
  try {
    const nowSec = Math.floor(Date.now() / 1000);

    // Legacy v1 endpoints -> 426 LEGACY_PROTOCOL_DISABLED
    for (const legacyPath of ["/api/worker/poll?serial=sim", "/api/worker/complete", "/api/worker/heartbeat"]) {
      const legacyReq = new Request(`https://worker.example.test${legacyPath}`, {
        method: legacyPath.includes("poll") ? "GET" : "POST",
        headers: { "X-Worker-Timestamp": String(nowSec), "X-Worker-Signature": "deadbeef" },
        body: legacyPath.includes("poll") ? undefined : "{}",
      });
      const res = await handleWorkerRequest(legacyReq, env, { nowMs: nowSec * 1000 });
      assert.equal(res.ok, false);
      assert.equal(res.status, 426);
      assert.equal(res.code, "LEGACY_PROTOCOL_DISABLED");
    }

    // Signing with shared WORKER_HMAC_SECRET instead of per-device secret -> 403
    const sharedSigReq = await makeSignedRequest({
      deviceId: "dev_sim_001",
      secret: env.WORKER_HMAC_SECRET,
      pathWithQuery: "/api/worker/v2/poll",
      body: {},
      timestampSec: nowSec,
      nonce: "nc_q09_shared",
    });
    const sharedRes = await handleWorkerRequest(sharedSigReq, env, { nowMs: nowSec * 1000 });
    assert.equal(sharedRes.ok, false);
    assert.equal(sharedRes.status, 403);
    assert.equal(sharedRes.code, "INVALID_SIGNATURE");

    // Unapproved device -> 403 DEVICE_NOT_APPROVED
    await registerDevice(env, {
      device_id: "dev_sim_002",
      label: "Unapproved Device",
      secret: DEV2_SECRET,
      owner_approved: 0,
      status: "active",
    });
    const unapprovedReq = await makeSignedRequest({
      deviceId: "dev_sim_002",
      secret: DEV2_SECRET,
      pathWithQuery: "/api/worker/v2/poll",
      body: {},
      timestampSec: nowSec,
      nonce: "nc_q09_unapp",
    });
    const unappRes = await handleWorkerRequest(unapprovedReq, env, { nowMs: nowSec * 1000 });
    assert.equal(unappRes.status, 403);
    assert.equal(unappRes.code, "DEVICE_NOT_APPROVED");

    // Revoked device -> 403 DEVICE_NOT_ACTIVE
    await revokeDevice(env, "dev_sim_001", "compromised_test");
    const revokedReq = await makeSignedRequest({
      deviceId: "dev_sim_001",
      secret: DEV1_SECRET,
      pathWithQuery: "/api/worker/v2/poll",
      body: {},
      timestampSec: nowSec,
      nonce: "nc_q09_rev",
    });
    const revRes = await handleWorkerRequest(revokedReq, env, { nowMs: nowSec * 1000 });
    assert.equal(revRes.status, 403);
    assert.equal(revRes.code, "DEVICE_NOT_ACTIVE");
  } finally {
    db.close();
  }
});

// ============================================================================
// WP6 API CONTRACTS: CI RELEASE (B04) & PAGINATION / PRIVACY (B05)
// ============================================================================

test("B04: CI release enforces scope, tenant isolation (even for admin keys), version bounds, idempotency conflicts, and downgrade guard", async () => {
  const { db, env, dev1, admin1 } = await setupHarness();
  try {
    const draft = await createOrUpdateCampaignDraft(env, dev1, {
      app_package: "com.example.ciapp",
      version_name: "1.0.0",
      version_code: 5,
    });

    // Scope check: ci:read-only key rejected (403)
    const readOnlyRes = await createOrSyncCiRelease(
      env,
      { user_id: dev1.id, role: "customer", scopes: ["ci:read"] },
      { campaign_id: draft.campaign_id, app_package: "com.example.ciapp", version_name: "1.1.0", version_code: 6 }
    );
    assert.equal(readOnlyRes.status, 403);
    assert.equal(readOnlyRes.code, "INSUFFICIENT_SCOPE");

    // Admin CI key CANNOT manage another tenant's campaign! (S02 / B04)
    const adminCrossTenant = await createOrSyncCiRelease(
      env,
      { user_id: admin1.id, role: "admin", scopes: ["ci:release", "ci:read"] },
      { campaign_id: draft.campaign_id, app_package: "com.example.ciapp", version_name: "1.1.0", version_code: 6 }
    );
    assert.equal(adminCrossTenant.ok, false);
    assert.equal(adminCrossTenant.status, 404);

    // Invalid version_code bounds -> 400
    const devKey = { user_id: dev1.id, role: "customer", scopes: ["ci:release", "ci:read"] };
    const badVc = await createOrSyncCiRelease(env, devKey, {
      campaign_id: draft.campaign_id,
      app_package: "com.example.ciapp",
      version_name: "1.1.0",
      version_code: 2100000001,
    });
    assert.equal(badVc.status, 400);
    assert.equal(badVc.code, "INVALID_VERSION_CODE");

    // Invalid version_name (> 64 chars) -> 400
    const badVn = await createOrSyncCiRelease(env, devKey, {
      campaign_id: draft.campaign_id,
      app_package: "com.example.ciapp",
      version_name: "v".repeat(65),
      version_code: 6,
    });
    assert.equal(badVn.status, 400);
    assert.equal(badVn.code, "INVALID_VERSION_NAME");

    // Valid release on unpaid campaign -> created, job NOT queued!
    const rel6 = await createOrSyncCiRelease(env, devKey, {
      campaign_id: draft.campaign_id,
      app_package: "com.example.ciapp",
      version_name: "1.1.0",
      version_code: 6,
      idempotency_key: "idem_ci_006",
    });
    assert.equal(rel6.ok, true);
    assert.equal(rel6.job_queued, false);
    assert.equal(rel6.queue_skip_reason, "entitlement_required");

    // Same idempotency key + same payload -> returns original release (idempotent 200)
    const rel6Replay = await createOrSyncCiRelease(env, devKey, {
      campaign_id: draft.campaign_id,
      app_package: "com.example.ciapp",
      version_name: "1.1.0",
      version_code: 6,
      idempotency_key: "idem_ci_006",
    });
    assert.equal(rel6Replay.ok, true);
    assert.equal(rel6Replay.idempotent_replay, true);
    assert.equal(rel6Replay.release.id, rel6.release.id);

    // Same idempotency key + DIFFERENT payload -> 409 IDEMPOTENCY_CONFLICT
    const relConflict = await createOrSyncCiRelease(env, devKey, {
      campaign_id: draft.campaign_id,
      app_package: "com.example.ciapp",
      version_name: "1.2.0",
      version_code: 7,
      idempotency_key: "idem_ci_006",
    });
    assert.equal(relConflict.ok, false);
    assert.equal(relConflict.status, 409);
    assert.equal(relConflict.code, "IDEMPOTENCY_CONFLICT");

    // Lower version_code rejected unless allow_downgrade_test === true
    const downgradeBlocked = await createOrSyncCiRelease(env, devKey, {
      campaign_id: draft.campaign_id,
      app_package: "com.example.ciapp",
      version_name: "0.9.0",
      version_code: 4,
    });
    assert.equal(downgradeBlocked.ok, false);
    assert.equal(downgradeBlocked.status, 409);
    assert.equal(downgradeBlocked.code, "VERSION_DOWNGRADE_REJECTED");

    const downgradeAllowed = await createOrSyncCiRelease(env, devKey, {
      campaign_id: draft.campaign_id,
      app_package: "com.example.ciapp",
      version_name: "0.9.0-downgrade",
      version_code: 4,
      allow_downgrade_test: true,
    });
    assert.equal(downgradeAllowed.ok, true);
    assert.equal(downgradeAllowed.release.source_origin, "ci_downgrade_test");

    // CI status check returns honest report with zero fabricated answers
    const ciStatus = await getCiStatusV12(env, devKey, { campaign_id: draft.campaign_id });
    assert.equal(ciStatus.ok, true);
    assert.equal(ciStatus.honest_report.requires_developer_review, true);
    assert.equal(ciStatus.honest_report.automated_device_runs.total_verified_runs, 0);
  } finally {
    db.close();
  }
});

test("B05: Dashboard & admin overview enforce bounded pagination and strict tenant privacy filtering", async () => {
  const { db, env, dev1, dev2 } = await setupHarness();
  try {
    // Create 3 distinct campaigns for dev1 and 1 for dev2
    const c1 = await createOrUpdateCampaignDraft(env, dev1, { app_package: "com.example.page1" });
    const c2 = await createOrUpdateCampaignDraft(env, dev1, { app_package: "com.example.page2" });
    const c3 = await createOrUpdateCampaignDraft(env, dev1, { app_package: "com.example.page3" });
    const otherCamp = await createOrUpdateCampaignDraft(env, dev2, { app_package: "com.example.tenant2" });

    assert.ok(c1.ok && c2.ok && c3.ok && otherCamp.ok);

    // Bounded pagination: limit=2 returns 2 rows + next_cursor="2"
    const page1 = await getDashboardDataV12(env, dev1, { limit: "2", offset: "0" });
    assert.equal(page1.ok, true);
    assert.equal(page1.campaigns.length, 2);
    assert.equal(page1.pagination.total, 3);
    assert.equal(page1.pagination.next_cursor, "2");
    assert.equal(page1.campaigns.some((c) => c.id === otherCamp.campaign_id), false);

    // Oversized limit=9999 is clamped to 100
    const clamped = await getDashboardDataV12(env, dev1, { limit: "9999" });
    assert.equal(clamped.pagination.limit, 100);

    // Cross-tenant campaign_id access on developer dashboard denied (404)
    const crossDash = await getDashboardDataV12(env, dev1, { campaign_id: otherCamp.campaign_id });
    assert.equal(crossDash.ok, false);
    assert.equal(crossDash.status, 404);

    // Admin overview bounds pagination and omits secret_hash/active_lease_hash
    const adminView = await getAdminOverviewV12(env, { limit: "2", offset: "0" });
    assert.equal(adminView.ok, true);
    assert.equal(adminView.campaigns.length, 2);
    for (const dev of adminView.devices) {
      assert.equal("secret_hash" in dev, false);
      assert.equal("secret_salt" in dev, false);
    }
    for (const job of adminView.qa_jobs) {
      assert.equal("active_lease_hash" in job, false);
    }
  } finally {
    db.close();
  }
});

test("Audit Fixes #20: A01/S01 email_verified & strict tenant ownership, B01/Q09 staging TLS & bounded 413 body, E06/U03 UI fields, B05 redacted audit/quarantine", async () => {
  const { db, env, dev1, admin1 } = await setupHarness();
  try {
    const unverifiedUser = {
      id: "usr_unver_1",
      email: "unver1@example.test",
      name: "Unverified",
      auth_provider: "email",
      email_verified: 0,
      role: "customer",
    };

    const draft = await createOrUpdateCampaignDraft(env, dev1, { app_package: "com.example.auditcheck" });
    await grantEntitlement(db, draft.campaign_id, dev1.id, { sourceType: "admin_waiver", status: "active" });
    await db
      .prepare("UPDATE campaign_entitlements SET reason = 'QA waiver test' WHERE campaign_id = ?")
      .bind(draft.campaign_id)
      .run();

    // 1. A01 / S01: Unverified user denied on preflight, launch, and dashboard; admin denied cross-tenant on customer helpers
    const pfUnver = await runPreflightCheck(env, unverifiedUser, { app_package: "com.example.auditcheck" });
    assert.equal(pfUnver.status, 403);
    assert.equal(pfUnver.code, "EMAIL_VERIFICATION_REQUIRED");

    const dashUnver = await getDashboardDataV12(env, unverifiedUser, {});
    assert.equal(dashUnver.status, 403);
    assert.equal(dashUnver.code, "EMAIL_VERIFICATION_REQUIRED");

    const pfAdminOther = await runPreflightCheck(env, admin1, { campaign_id: draft.campaign_id });
    assert.equal(pfAdminOther.status, 403);
    assert.equal(pfAdminOther.code, "FORBIDDEN");

    const launchAdminOther = await launchCampaignV12(env, admin1, {
      campaign_id: draft.campaign_id,
      group_confirmed: true,
      countries_confirmed: true,
    });
    assert.equal(launchAdminOther.status, 403);
    assert.equal(launchAdminOther.code, "FORBIDDEN");

    // 2. B01 / Q09: Staging requires HTTPS; oversized worker body rejected 413 before full buffering
    const stagingEnv = { ...env, APP_ENV: "staging" };
    const httpStagingReq = new Request("http://staging.example.test/api/worker/v2/poll", {
      method: "POST",
      headers: { "X-Worker-Protocol": "v2", "Content-Type": "application/json" },
      body: "{}",
    });
    const tlsRes = await handleWorkerRequest(httpStagingReq, stagingEnv);
    assert.equal(tlsRes.status, 403);
    assert.equal(tlsRes.code, "TLS_REQUIRED");

    const oversizedStream = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(150000));
        controller.enqueue(new Uint8Array(150000));
        controller.close();
      },
    });
    const oversizedReq = new Request("https://worker.example.test/api/worker/v2/heartbeat", {
      method: "POST",
      headers: { "X-Worker-Protocol": "v2", "Content-Type": "application/json" },
      body: oversizedStream,
      duplex: "half",
    });
    const sizeRes = await handleWorkerRequest(oversizedReq, env);
    assert.equal(sizeRes.status, 413);
    assert.equal(sizeRes.code, "PAYLOAD_TOO_LARGE");

    // 3. E06 / U03: Dashboard exposes human_tester_enrollments, legacy_records, entitlement order_id/reason, order environment/review_reason
    await db
      .prepare(
        `INSERT INTO human_tester_enrollments (id, campaign_id, participant_ref, enrollment_status, provenance)
         VALUES ('hte_ui_1', ?, 'part_ui_1', 'opted_in_verified', 'human_attested')`
      )
      .bind(draft.campaign_id)
      .run();
    await db
      .prepare(
        `INSERT INTO payment_orders (id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, currency, provider, environment, status, lifecycle_state, review_reason)
         VALUES ('ord_ui_1', ?, 'dev1@example.test', ?, 'standard', 24, 2400, 'USD', 'dodopayments', 'test', 'pending', 'review_required', 'AMOUNT_MISMATCH')`
      )
      .bind(dev1.id, draft.campaign_id)
      .run();

    const dash = await getDashboardDataV12(env, dev1, { campaign_id: draft.campaign_id });
    assert.equal(dash.ok, true);
    assert.equal(dash.human_tester_enrollments.length, 1);
    assert.equal(Array.isArray(dash.legacy_records), true);
    assert.equal(dash.entitlement.reason, "QA waiver test");
    assert.equal("order_id" in dash.entitlement, true);
    assert.equal(dash.orders[0].environment, "test");
    assert.equal(dash.orders[0].review_reason, "AMOUNT_MISMATCH");

    // 4. B05 / X01: Admin overview includes redacted metadata_json & snapshot_redacted_json
    await db
      .prepare(
        `INSERT INTO audit_logs (user_id, actor_type, event_type, target_id, ip_address, metadata_json, request_id, outcome)
         VALUES (?, 'user', 'test.event', ?, '127.0.0.1', '{"email":"dev1@example.test","tok":"gt_live_secret1234567890"}', 'req_1', 'ok')`
      )
      .bind(dev1.id, draft.campaign_id)
      .run();
    await db
      .prepare(
        `INSERT INTO legacy_quarantine (source_table, source_pk, anomaly_code, snapshot_redacted_json)
         VALUES ('tester_nodes', 'tn_1', 'LEGACY_UNVERIFIED_NODE', '{"slot":1,"owner":"dev1@example.test"}')`
      )
      .run();

    const adminView = await getAdminOverviewV12(env, { limit: "10", offset: "0" });
    assert.equal(adminView.ok, true);
    const auditRow = adminView.audit_logs.find((a) => a.event_type === "test.event");
    assert.ok(auditRow);
    assert.equal(auditRow.metadata_json.includes("dev1@example.test"), false);
    assert.equal(auditRow.metadata_json.includes("gt_live_secret1234567890"), false);
    assert.equal(auditRow.metadata_json.includes("[REDACTED_EMAIL]"), true);

    const quarRow = adminView.legacy_quarantine.find((q) => q.source_pk === "tn_1");
    assert.ok(quarRow);
    assert.equal(quarRow.snapshot_redacted_json.includes("dev1@example.test"), false);
    assert.equal(quarRow.snapshot_redacted_json.includes("[REDACTED_EMAIL]"), true);
  } finally {
    db.close();
  }
});
