/**
 * test/wp_v12c_cloud_matrix.test.mjs — GOOtester V12-C Full 30-Scenario Cloud, Queue, Fencing,
 * Isolation, Security, Migration, Rollback & Admin Monitoring Test Suite (C-001 through C-030).
 * -----------------------------------------------------------------------------------------------
 * Exercises real `src/worker.js` HTTP router + real LocalD1 SQLite (`PRAGMA foreign_keys = ON`)
 * + `scripts/migrate_reconcile.mjs` + strict-CSP Admin monitoring DOM renderer (`public/js/admin.js`).
 * Uses 100% synthetic opaque identities (`qa_acct_01`..`qa_acct_21`) and synthetic device IDs.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";

import worker from "../src/worker.js";
import { createMigratedD1 } from "./helpers/local_d1.mjs";
import {
  MIGRATION_FILES,
  applyMigrationFile,
  applyMigrationsAndBackfill,
} from "../scripts/migrate_reconcile.mjs";
import {
  handleWorkerRequest,
  registerDevice,
  revokeDevice,
  runQueueWatchdog,
  signWorkerV2Request,
} from "../src/lib/hardware_queue.js";
import { sha256Hex } from "../src/lib/evidence_qa.js";
import { hashPasswordV12 } from "../src/lib/crypto_utils.js";
import { renderV12cHardwareMonitoring, createAdminState } from "../public/js/admin.js";

const ORIGIN = "https://staging.example.test";
const DEV_ID = "dev_p780_sim_01";
const DEV_SECRET = "synthetic_v12c_device_secret_0001";
const DEV2_ID = "dev_p780_sim_02";
const DEV2_SECRET = "synthetic_v12c_device_secret_0002";

async function createAuthedCookie(db, userId, rawToken) {
  const sessionHash = await sha256Hex(rawToken);
  await db
    .prepare(
      `INSERT INTO sessions (token, session_hash, user_id, ip_address, user_agent, expires_at, idle_expires_at, auth_version)
       VALUES (?, ?, ?, '198.51.100.10', 'V12C-Test/1.0', datetime('now', '+2 days'), datetime('now', '+12 hours'), 1)`
    )
    .bind(`sess_${sessionHash.slice(0, 16)}`, sessionHash, userId)
    .run();
  return `gootester_session=${rawToken}`;
}

async function setupV12cHarness({ seedIdentitiesCount = 20, seedSecondDevice = false } = {}) {
  const db = createMigratedD1();
  const deviceKeys = { [DEV_ID]: DEV_SECRET };
  if (seedSecondDevice) deviceKeys[DEV2_ID] = DEV2_SECRET;

  const env = {
    DB: db,
    APP_ENV: "test",
    ALLOWED_ORIGINS: ORIGIN,
    WORKER_DEVICE_KEYS_JSON: JSON.stringify(deviceKeys),
  };

  const adminPass = "AdminV12c!Strong2026";
  const adminHash = await hashPasswordV12(adminPass);

  await db
    .prepare(
      `INSERT INTO users (id, email, name, auth_provider, email_verified, password_hash, password_salt, role, auth_version)
       VALUES ('usr_owner_a', 'owner-a@example.test', 'Owner Alpha', 'email', 1, ?, NULL, 'customer', 1),
              ('usr_owner_b', 'owner-b@example.test', 'Owner Beta', 'email', 1, ?, NULL, 'customer', 1),
              ('usr_admin_v12c', 'admin-v12c@example.test', 'Admin V12C', 'email', 1, ?, NULL, 'admin', 1)`
    )
    .bind(adminHash, adminHash, adminHash)
    .run();

  const ownerACookie = await createAuthedCookie(db, "usr_owner_a", "tok_owner_a_v12c_001");
  const ownerBCookie = await createAuthedCookie(db, "usr_owner_b", "tok_owner_b_v12c_002");
  const adminCookie = await createAuthedCookie(db, "usr_admin_v12c", "tok_admin_v12c_003");

  // Create entitled campaign + release for Owner A
  await db
    .prepare(
      `INSERT INTO campaigns (
         id, user_id, app_package, app_name, version_name, version_code, plan_tier, price_usd,
         payment_status, status, group_confirmed, countries_confirmed, testers_assigned, testers_opted_in, provenance
       ) VALUES (
         'camp_v12c_a', 'usr_owner_a', 'com.example.takotest', 'Tako Test App', '1.4.0', 14, 'standard', 24,
         'paid', 'active', 1, 1, 0, 0, 'v12_verified'
       )`
    )
    .run();

  await db
    .prepare(
      `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, order_id, plan_tier, testers_target, duration_days, status)
       VALUES ('ent_v12c_a', 'camp_v12c_a', 'usr_owner_a', 'dodo_paid', 'ord_v12c_a', 'standard', 15, 14, 'active')`
    )
    .run();

  await db
    .prepare(
      `INSERT INTO app_releases (id, campaign_id, app_package, version_name, version_code, source_origin, created_by)
       VALUES ('rel_v12c_14', 'camp_v12c_a', 'com.example.takotest', '1.4.0', 14, 'ci_api', 'usr_owner_a')`
    )
    .run();

  await registerDevice(env, {
    device_id: DEV_ID,
    label: "Synthetic TINNO P780",
    secret: DEV_SECRET,
    owner_approved: 1,
    status: "active",
  });

  if (seedSecondDevice) {
    await registerDevice(env, {
      device_id: DEV2_ID,
      label: "Synthetic Device 2",
      secret: DEV2_SECRET,
      owner_approved: 1,
      status: "active",
    });
  }

  // Helper to mint a fresh single-use admin step-up token via real HTTP endpoint
  async function getAdminStepUp() {
    const req = new Request(`${ORIGIN}/api/admin/stepup`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: ORIGIN,
        Cookie: adminCookie,
      },
      body: JSON.stringify({ password: adminPass }),
    });
    const resp = await worker.fetch(req, env);
    const json = await resp.json();
    assert.equal(resp.status, 200, JSON.stringify(json));
    return json.stepup_token || json.data?.stepup_token;
  }

  async function apiCall(pathname, { method = "GET", cookie = ownerACookie, body = null, extraHeaders = {} } = {}) {
    const headers = {
      Origin: ORIGIN,
      ...extraHeaders,
    };
    if (cookie) headers.Cookie = cookie;
    if (body !== null && method !== "GET") {
      headers["Content-Type"] = "application/json";
    }
    const req = new Request(`${ORIGIN}${pathname}`, {
      method,
      headers,
      body: body !== null && method !== "GET" ? JSON.stringify(body) : undefined,
    });
    const resp = await worker.fetch(req, env);
    const data = await resp.json();
    return { status: resp.status, data };
  }

  async function workerCall(pathname, body, { deviceId = DEV_ID, secret = DEV_SECRET, nowSec = Math.floor(Date.now() / 1000), nonce } = {}) {
    const rawBody = JSON.stringify(body);
    const signed = await signWorkerV2Request({
      deviceId,
      secret,
      method: "POST",
      urlOrPath: `${ORIGIN}${pathname}`,
      rawBody,
      timestampSec: nowSec,
      nonce,
    });
    const req = new Request(`${ORIGIN}${pathname}`, {
      method: "POST",
      headers: signed.headers,
      body: rawBody,
    });
    const resp = await worker.fetch(req, env);
    const data = await resp.json();
    return { status: resp.status, data };
  }

  if (seedIdentitiesCount > 0) {
    const identities = [];
    for (let i = 1; i <= seedIdentitiesCount; i++) {
      const id = `qa_acct_${String(i).padStart(2, "0")}`;
      identities.push({ opaque_id: id, display_label: `QA Account ${String(i).padStart(2, "0")}`, status: "enabled" });
    }
    const stepup = await getAdminStepUp();
    const res = await apiCall("/api/admin/hardware-v12c/identities", {
      method: "POST",
      cookie: adminCookie,
      extraHeaders: { "X-Admin-StepUp-Token": stepup },
      body: { device_id: DEV_ID, identities },
    });
    assert.equal(res.status, 200, JSON.stringify(res));
  }

  return {
    db,
    env,
    ownerACookie,
    ownerBCookie,
    adminCookie,
    getAdminStepUp,
    apiCall,
    workerCall,
  };
}

// ============================================================================
// C-001..C-005: ACCOUNT SELECTION CONTRACT & LEGACY ALL_8_ACCOUNTS COMPAT
// ============================================================================

test("C-001: 1, 2, 5, 8, and 20 approved opaque identities all represented with ZERO hidden truncation", async () => {
  const { db, apiCall } = await setupV12cHarness({ seedIdentitiesCount: 20 });
  try {
    // 1 identity (single_identity)
    const r1 = await apiCall("/api/app/qa-jobs", {
      method: "POST",
      body: {
        campaign_id: "camp_v12c_a",
        release_id: "rel_v12c_14",
        device_id: DEV_ID,
        selection_mode: "single_identity",
        identity_id: "qa_acct_01",
      },
    });
    assert.equal(r1.status, 201);
    assert.equal(r1.data.selected_identities.length, 1);

    // 2, 5, 8, and 20 identities (explicit_list & all_approved)
    for (const n of [2, 5, 8, 20]) {
      const ids = Array.from({ length: n }, (_, i) => `qa_acct_${String(i + 1).padStart(2, "0")}`);
      const res = await apiCall("/api/app/qa-jobs", {
        method: "POST",
        body: {
          campaign_id: "camp_v12c_a",
          release_id: "rel_v12c_14",
          device_id: DEV_ID,
          selection_mode: n === 20 ? "all_approved" : "explicit_list",
          requested_identities: n === 20 ? undefined : ids,
        },
      });
      assert.equal(res.status, 201, `Expected 201 for ${n} identities: ${JSON.stringify(res)}`);
      assert.equal(res.data.selected_identities.length, n, `Hidden truncation detected for n=${n}`);
      assert.equal(res.data.counts.requested, n);
      assert.equal(res.data.counts.eligible, n);
      assert.equal(res.data.excluded_count, 0);
      assert.deepEqual(res.data.job.requested_identities, ids);
    }
  } finally {
    db.close();
  }
});

test("C-002: 21 identities with limit 20 rejected explicitly (422 IDENTITY_LIMIT_EXCEEDED) & config limit range 1..20 enforced", async () => {
  const { db, adminCookie, getAdminStepUp, apiCall } = await setupV12cHarness({ seedIdentitiesCount: 21 });
  try {
    // all_approved with 21 enabled identities vs limit 20 -> 422 (NO silent truncation!)
    const allRes = await apiCall("/api/app/qa-jobs", {
      method: "POST",
      body: {
        campaign_id: "camp_v12c_a",
        release_id: "rel_v12c_14",
        device_id: DEV_ID,
        selection_mode: "all_approved",
      },
    });
    assert.equal(allRes.status, 422);
    assert.equal(allRes.data.error.code, "IDENTITY_LIMIT_EXCEEDED");

    // explicit_list with 21 IDs -> 422 IDENTITY_LIMIT_EXCEEDED
    const ids21 = Array.from({ length: 21 }, (_, i) => `qa_acct_${String(i + 1).padStart(2, "0")}`);
    const expRes = await apiCall("/api/app/qa-jobs", {
      method: "POST",
      body: {
        campaign_id: "camp_v12c_a",
        release_id: "rel_v12c_14",
        device_id: DEV_ID,
        selection_mode: "explicit_list",
        requested_identities: ids21,
      },
    });
    assert.equal(expRes.status, 422);
    assert.equal(expRes.data.error.code, "IDENTITY_LIMIT_EXCEEDED");

    // Admin config rejects 0 and 21, accepts 5, and then 6 identities is rejected
    const bad21 = await apiCall("/api/admin/hardware-v12c/config", {
      method: "POST",
      cookie: adminCookie,
      extraHeaders: { "X-Admin-StepUp-Token": await getAdminStepUp() },
      body: { qa_max_identities_limit: 21, reason: "Try exceeding hard max" },
    });
    assert.equal(bad21.status, 422);
    assert.equal(bad21.data.error.code, "INVALID_IDENTITY_LIMIT");

    const set5 = await apiCall("/api/admin/hardware-v12c/config", {
      method: "POST",
      cookie: adminCookie,
      extraHeaders: { "X-Admin-StepUp-Token": await getAdminStepUp() },
      body: { qa_max_identities_limit: 5, reason: "Staged pilot 5-identity cap" },
    });
    assert.equal(set5.status, 200);
    assert.equal(set5.data.qa_max_identities_limit, 5);

    const req6 = await apiCall("/api/app/qa-jobs", {
      method: "POST",
      body: {
        campaign_id: "camp_v12c_a",
        release_id: "rel_v12c_14",
        device_id: DEV_ID,
        selection_mode: "explicit_list",
        requested_identities: ["qa_acct_01", "qa_acct_02", "qa_acct_03", "qa_acct_04", "qa_acct_05", "qa_acct_06"],
      },
    });
    assert.equal(req6.status, 422);
    assert.equal(req6.data.error.code, "IDENTITY_LIMIT_EXCEEDED");
  } finally {
    db.close();
  }
});

test("C-003: Duplicate, disabled, revoked, unknown, and email/PII identity IDs explicitly rejected", async () => {
  const { db, adminCookie, getAdminStepUp, apiCall } = await setupV12cHarness({ seedIdentitiesCount: 5 });
  try {
    // Reject email PII when registering identities
    const piiReg = await apiCall("/api/admin/hardware-v12c/identities", {
      method: "POST",
      cookie: adminCookie,
      extraHeaders: { "X-Admin-StepUp-Token": await getAdminStepUp() },
      body: {
        device_id: DEV_ID,
        identities: [{ opaque_id: "tester@example.test", display_label: "Bad Email", status: "enabled" }],
      },
    });
    assert.equal(piiReg.status, 422);
    assert.equal(piiReg.data.error.code, "DISALLOWED_PII_IN_IDENTITY");

    // Disable qa_acct_04 and revoke qa_acct_05
    const upd = await apiCall("/api/admin/hardware-v12c/identities", {
      method: "POST",
      cookie: adminCookie,
      extraHeaders: { "X-Admin-StepUp-Token": await getAdminStepUp() },
      body: {
        device_id: DEV_ID,
        identities: [
          { opaque_id: "qa_acct_04", display_label: "QA Account 04", status: "disabled" },
          { opaque_id: "qa_acct_05", display_label: "QA Account 05", status: "revoked" },
        ],
      },
    });
    assert.equal(upd.status, 200);

    // Duplicate IDs -> 422 DUPLICATE_IDENTITY_IDS
    const dupRes = await apiCall("/api/app/qa-jobs", {
      method: "POST",
      body: {
        campaign_id: "camp_v12c_a",
        release_id: "rel_v12c_14",
        device_id: DEV_ID,
        selection_mode: "explicit_list",
        requested_identities: ["qa_acct_01", "qa_acct_01"],
      },
    });
    assert.equal(dupRes.status, 422);
    assert.equal(dupRes.data.error.code, "DUPLICATE_IDENTITY_IDS");

    // Unknown + disabled + revoked -> 422 INVALID_OR_DISABLED_IDENTITIES
    const badMix = await apiCall("/api/app/qa-jobs", {
      method: "POST",
      body: {
        campaign_id: "camp_v12c_a",
        release_id: "rel_v12c_14",
        device_id: DEV_ID,
        selection_mode: "explicit_list",
        requested_identities: ["qa_acct_01", "qa_acct_04", "qa_acct_05", "qa_acct_99"],
      },
    });
    assert.equal(badMix.status, 422);
    assert.equal(badMix.data.error.code, "INVALID_OR_DISABLED_IDENTITIES");
  } finally {
    db.close();
  }
});

test("C-004: Empty identity inventory creates a blocked job with zero completed (never succeeded)", async () => {
  const { db, apiCall } = await setupV12cHarness({ seedIdentitiesCount: 0 });
  try {
    const res = await apiCall("/api/app/qa-jobs", {
      method: "POST",
      body: {
        campaign_id: "camp_v12c_a",
        release_id: "rel_v12c_14",
        device_id: DEV_ID,
        selection_mode: "all_approved",
      },
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.blocked, true);
    assert.equal(res.data.aggregate_outcome, "blocked");
    assert.equal(res.data.code, "EMPTY_IDENTITY_INVENTORY");
    assert.equal(res.data.counts.completed, 0);

    const row = await db.prepare("SELECT status, aggregate_outcome, last_error_code FROM qa_jobs WHERE id = ?")
      .bind(res.data.job.id)
      .first();
    assert.notEqual(row.status, "succeeded");
    assert.equal(row.aggregate_outcome, "blocked");
    assert.equal(row.last_error_code, "EMPTY_IDENTITY_INVENTORY");
  } finally {
    db.close();
  }
});

test("C-005: Legacy ALL_8_ACCOUNTS rejected with migration guidance by default; bounded <= 8 with allow_legacy_compat (never silently expanded to 20)", async () => {
  const { db, apiCall } = await setupV12cHarness({ seedIdentitiesCount: 20 });
  try {
    // Default -> explicit rejection with migration guidance
    const rej = await apiCall("/api/app/qa-jobs", {
      method: "POST",
      body: {
        campaign_id: "camp_v12c_a",
        release_id: "rel_v12c_14",
        device_id: DEV_ID,
        selection_mode: "ALL_8_ACCOUNTS",
      },
    });
    assert.equal(rej.status, 422);
    assert.equal(rej.data.error.code, "LEGACY_SCOPE_REQUIRES_MIGRATION");

    // Explicit legacy compatibility adapter -> strictly <= 8, excluded_count = 12, NEVER 20!
    const compat = await apiCall("/api/app/qa-jobs", {
      method: "POST",
      body: {
        campaign_id: "camp_v12c_a",
        release_id: "rel_v12c_14",
        device_id: DEV_ID,
        selection_mode: "ALL_8_ACCOUNTS",
        allow_legacy_compat: true,
      },
    });
    assert.equal(compat.status, 201);
    assert.equal(compat.data.legacy_compat_applied, true);
    assert.equal(compat.data.selection_mode, "legacy_compat");
    assert.equal(compat.data.selected_identities.length, 8);
    assert.equal(compat.data.excluded_count, 12);
  } finally {
    db.close();
  }
});

// ============================================================================
// C-006..C-008: IDENTITY VERIFICATION, SECURITY CHALLENGE & APP RESTART REVERIFY
// ============================================================================

test("C-006, C-007, C-008: Unverified session rejected/anonymous-labeled, security challenge blocked & non-retryable, restart invalidates session until re-verified", async () => {
  const { db, adminCookie, getAdminStepUp, apiCall, workerCall } = await setupV12cHarness({ seedIdentitiesCount: 5 });
  try {
    const createRes = await apiCall("/api/app/qa-jobs", {
      method: "POST",
      body: {
        campaign_id: "camp_v12c_a",
        release_id: "rel_v12c_14",
        device_id: DEV_ID,
        selection_mode: "explicit_list",
        requested_identities: ["qa_acct_01", "qa_acct_02", "qa_acct_03"],
        allow_anonymous_smoke: true,
      },
    });
    assert.equal(createRes.status, 201);
    const jobId = createRes.data.job.id;

    const pollRes = await workerCall("/api/worker/v2/poll", { device_id: DEV_ID });
    assert.equal(pollRes.status, 200);
    const job = pollRes.data.job;
    assert.equal(job.job_id, jobId);
    assert.equal(job.fencing_token, 1);

    // C-006a: Attempting verified completion with session_verified=false, anonymous_smoke=false -> 422 rejected!
    const badUnverified = await workerCall("/api/worker/v2/checkpoint", {
      job_id: jobId,
      attempt_no: job.attempt_no,
      lease_token: job.lease_token,
      fencing_token: job.fencing_token,
      opaque_id: "qa_acct_01",
      lifecycle_state: "completed",
      session_verified: false,
      anonymous_smoke: false,
    });
    assert.equal(badUnverified.status, 422);
    assert.equal(badUnverified.data.error.code, "UNVERIFIED_IDENTITY_COMPLETION");

    // C-006b: Mismatched session recorded as separately labeled anonymous_smoke -> NOT counted as verified completed!
    const anonCp = await workerCall("/api/worker/v2/checkpoint", {
      job_id: jobId,
      attempt_no: job.attempt_no,
      lease_token: job.lease_token,
      fencing_token: job.fencing_token,
      opaque_id: "qa_acct_01",
      lifecycle_state: "completed",
      session_verified: false,
      anonymous_smoke: true,
      block_or_fail_reason: "session_mismatch_anonymous_fallback",
    });
    assert.equal(anonCp.status, 200);
    assert.equal(anonCp.data.identity_counts.anonymous_smoke, 1);
    assert.equal(anonCp.data.identity_counts.completed, 0);
    assert.equal(anonCp.data.identity_counts.verified, 0);

    // C-007: Security challenge -> blocked, never bypassed
    const secCp = await workerCall("/api/worker/v2/checkpoint", {
      job_id: jobId,
      attempt_no: job.attempt_no,
      lease_token: job.lease_token,
      fencing_token: job.fencing_token,
      opaque_id: "qa_acct_02",
      lifecycle_state: "blocked",
      session_verified: false,
      block_or_fail_reason: "security_challenge_blocked",
    });
    assert.equal(secCp.status, 200);
    assert.equal(secCp.data.identity_counts.blocked, 1);

    // C-008: App restart invalidates session (awaiting_identity, session_verified=false) -> must re-verify before completed
    const restartInvalid = await workerCall("/api/worker/v2/checkpoint", {
      job_id: jobId,
      attempt_no: job.attempt_no,
      lease_token: job.lease_token,
      fencing_token: job.fencing_token,
      opaque_id: "qa_acct_03",
      lifecycle_state: "awaiting_identity",
      session_verified: false,
      block_or_fail_reason: "session_invalidated_after_app_restart",
    });
    assert.equal(restartInvalid.status, 200);

    const reverified = await workerCall("/api/worker/v2/checkpoint", {
      job_id: jobId,
      attempt_no: job.attempt_no,
      lease_token: job.lease_token,
      fencing_token: job.fencing_token,
      opaque_id: "qa_acct_03",
      lifecycle_state: "completed",
      session_verified: true,
      cases: [{ case_id: "reverify_smoke", severity: "high", outcome: "passed", expected_summary: "session matched", actual_summary: "reverified after restart", duration_ms: 420 }],
    });
    assert.equal(reverified.status, 200);
    assert.equal(reverified.data.identity_counts.completed, 1);
    assert.equal(reverified.data.identity_counts.verified, 1);

    // Complete job -> partial (1 verified completed, 1 blocked security challenge, 1 anonymous smoke)
    const comp = await workerCall("/api/worker/v2/complete", {
      job_id: jobId,
      campaign_id: "camp_v12c_a",
      release_id: "rel_v12c_14",
      attempt_no: job.attempt_no,
      lease_token: job.lease_token,
      fencing_token: job.fencing_token,
      observed_package: "com.example.takotest",
      observed_version_code: 14,
      outcome: "inconclusive",
      metrics: { ram_pss_mb: 72.1, ram_status: "measured", jank_pct: null, jank_status: "unsupported", crash_count: 0, crash_status: "measured", anr_count: 0, anr_status: "measured" },
      steps: [{ case_id: "reverify_smoke", passed: true }],
      manifest_sha256: await sha256Hex("c006-c008-manifest"),
    });
    assert.equal(comp.status, 200);
    assert.equal(comp.data.aggregate_outcome, "partial");

    // C-007: Admin retry_eligible MUST refuse auto-retrying a job with security_challenge_blocked!
    const retryDenied = await apiCall(`/api/admin/hardware-v12c/jobs/${jobId}/action`, {
      method: "POST",
      cookie: adminCookie,
      extraHeaders: { "X-Admin-StepUp-Token": await getAdminStepUp() },
      body: { action: "retry_eligible", reason: "Check security challenge retry guard" },
    });
    assert.equal(retryDenied.status, 409);
    assert.equal(retryDenied.data.error.code, "NON_RETRYABLE_SECURITY_CHALLENGE");
  } finally {
    db.close();
  }
});

// ============================================================================
// C-009..C-016: DEVICE HEALTH, SINGLE LEASE, PACKAGE GUARD, CASE OUTCOMES,
// DEADLINE/PAUSE/CANCEL, UNSUPPORTED METRICS & FORBIDDEN DESTRUCTIVE OPS
// ============================================================================

test("C-009, C-010, C-011, C-012: Device unauthorized/offline health, single concurrent lease per serial, package/version check, thermal/battery halt", async () => {
  const { db, apiCall, workerCall } = await setupV12cHarness({ seedIdentitiesCount: 5 });
  try {
    // C-009 & C-012: Heartbeat records unauthorized/offline & thermal/battery halt with nullable unmeasured fields (never 0)
    const hbUnauth = await workerCall("/api/worker/v2/heartbeat", {
      device_id: DEV_ID,
      model: "TINNO P780",
      android_ver: "14",
      capabilities: { adb_available: true },
      health: {
        connection_state: "unauthorized",
        battery_pct: null,
        thermal_c: null,
        free_storage_mb: null,
        connectivity: null,
      },
    });
    assert.equal(hbUnauth.status, 200);
    assert.equal(hbUnauth.data.health_event.connection_state, "unauthorized");
    assert.equal(hbUnauth.data.health_event.battery_pct, null);
    assert.equal(hbUnauth.data.health_event.thermal_c, null);

    const hbThermal = await workerCall("/api/worker/v2/heartbeat", {
      device_id: DEV_ID,
      model: "TINNO P780",
      android_ver: "14",
      capabilities: { adb_available: true },
      health: {
        connection_state: "ready",
        battery_pct: 12,
        thermal_c: 44.5,
        free_storage_mb: 8192,
        connectivity: "wifi",
        unsafe_halt_reason: "thermal_and_battery_threshold_exceeded",
      },
    });
    assert.equal(hbThermal.status, 200);
    assert.equal(hbThermal.data.health_event.thermal_c, 44.5);
    assert.equal(hbThermal.data.health_event.unsafe_halt_reason, "thermal_and_battery_threshold_exceeded");

    // C-011: Wrong package rejected before queueing
    const wrongPkg = await apiCall("/api/app/qa-jobs", {
      method: "POST",
      body: {
        campaign_id: "camp_v12c_a",
        release_id: "rel_v12c_14",
        app_package: "com.unauthorized.other",
        device_id: DEV_ID,
        selection_mode: "single_identity",
        identity_id: "qa_acct_01",
      },
    });
    assert.equal(wrongPkg.status, 400);
    assert.equal(wrongPkg.data.error.code, "PACKAGE_MISMATCH");

    // C-010: Enqueue 2 jobs for the SAME physical device_id -> 5 parallel polls yield STRICTLY ONE active lease!
    const j1 = await apiCall("/api/app/qa-jobs", {
      method: "POST",
      body: {
        campaign_id: "camp_v12c_a",
        release_id: "rel_v12c_14",
        device_id: DEV_ID,
        selection_mode: "single_identity",
        identity_id: "qa_acct_01",
      },
    });
    const j2 = await apiCall("/api/app/qa-jobs", {
      method: "POST",
      body: {
        campaign_id: "camp_v12c_a",
        release_id: "rel_v12c_14",
        device_id: DEV_ID,
        selection_mode: "single_identity",
        identity_id: "qa_acct_02",
      },
    });
    assert.equal(j1.status, 201);
    assert.equal(j2.status, 201);

    const nowSec = Math.floor(Date.now() / 1000);
    const polls = await Promise.all(
      [1, 2, 3, 4, 5].map((idx) =>
        workerCall("/api/worker/v2/poll", { device_id: DEV_ID }, { nowSec, nonce: `nc_c010_race_${idx}` })
      )
    );
    const claimed = polls.filter((p) => p.status === 200 && p.data.job !== null);
    assert.equal(claimed.length, 1, "Only ONE concurrent execution lease may be granted per physical device");
    assert.equal(claimed[0].data.job.fencing_token, 1);

    // C-011: Completing with wrong observed_version_code gets rejected (never false pass)
    const leased = claimed[0].data.job;
    const wrongVer = await workerCall("/api/worker/v2/complete", {
      job_id: leased.job_id,
      campaign_id: "camp_v12c_a",
      release_id: "rel_v12c_14",
      attempt_no: leased.attempt_no,
      lease_token: leased.lease_token,
      fencing_token: leased.fencing_token,
      observed_package: "com.example.takotest",
      observed_version_code: 999,
      outcome: "passed",
      metrics: { ram_pss_mb: 60, ram_status: "measured", jank_pct: null, jank_status: "not_measured", crash_count: 0, crash_status: "measured", anr_count: 0, anr_status: "measured" },
      steps: [{ case_id: "launch", passed: true }],
      manifest_sha256: await sha256Hex("wrong-version-manifest"),
    });
    assert.equal(wrongVer.status, 200);
    assert.equal(wrongVer.data.evidence_status, "rejected");
    assert.equal(wrongVer.data.rejection_reason, "OBSERVED_VERSION_MISMATCH");
    assert.equal(wrongVer.data.aggregate_outcome, "failed");
  } finally {
    db.close();
  }
});

test("C-013, C-014, C-015, C-016: Distinct assertion/crash/ANR case outcomes, deadline/pause/cancel, unsupported metric nulls & destructive op rejected", async () => {
  const { db, env, adminCookie, getAdminStepUp, apiCall, workerCall } = await setupV12cHarness({ seedIdentitiesCount: 5 });
  try {
    // C-016: Unauthorized destructive operations rejected with 403 FORBIDDEN_OPERATION_TYPE
    for (const badOp of ["wipe_device", "pm_clear", "factory_reset", "play_optin_automation", "shell_exec"]) {
      const badRes = await apiCall("/api/app/qa-jobs", {
        method: "POST",
        body: {
          campaign_id: "camp_v12c_a",
          release_id: "rel_v12c_14",
          device_id: DEV_ID,
          operation_type: badOp,
          selection_mode: "single_identity",
          identity_id: "qa_acct_01",
        },
      });
      assert.equal(badRes.status, 403);
      assert.equal(badRes.data.error.code, "FORBIDDEN_OPERATION_TYPE");
    }

    // C-013 & C-015: Distinct case outcomes (passed, assertion_failed, app_crash, anr) + unsupported metrics stay null
    const createRes = await apiCall("/api/app/qa-jobs", {
      method: "POST",
      body: {
        campaign_id: "camp_v12c_a",
        release_id: "rel_v12c_14",
        device_id: DEV_ID,
        selection_mode: "explicit_list",
        requested_identities: ["qa_acct_01", "qa_acct_02"],
      },
    });
    const job = (await workerCall("/api/worker/v2/poll", { device_id: DEV_ID })).data.job;
    assert.equal(job.job_id, createRes.data.job.id);

    const cp = await workerCall("/api/worker/v2/checkpoint", {
      job_id: job.job_id,
      attempt_no: job.attempt_no,
      lease_token: job.lease_token,
      fencing_token: job.fencing_token,
      opaque_id: "qa_acct_01",
      lifecycle_state: "failed",
      session_verified: true,
      block_or_fail_reason: "case_failures_observed",
      cases: [
        { case_id: "tc_launch", severity: "critical", outcome: "passed", expected_summary: "launches", actual_summary: "launched in 610ms", duration_ms: 610, metrics: { fps: null, fps_status: "unsupported", reason: "gfxinfo_unsupported_on_target" } },
        { case_id: "tc_checkout_ui", severity: "high", outcome: "assertion_failed", expected_summary: "price visible", actual_summary: "label missing", duration_ms: 950 },
        { case_id: "tc_profile", severity: "critical", outcome: "app_crash", expected_summary: "no crash", actual_summary: "NullPointerException in ProfileActivity", duration_ms: 300 },
        { case_id: "tc_sync", severity: "high", outcome: "anr", expected_summary: "responsive", actual_summary: "ANR > 5s", duration_ms: 5200 },
      ],
    });
    assert.equal(cp.status, 200);

    const storedCases = await db
      .prepare("SELECT case_id, outcome, metrics_json FROM qa_case_results WHERE job_id = ? ORDER BY case_id ASC")
      .bind(job.job_id)
      .all();
    assert.equal(storedCases.results.length, 4);
    const byId = Object.fromEntries(storedCases.results.map((r) => [r.case_id, r]));
    assert.equal(byId.tc_launch.outcome, "passed");
    assert.equal(byId.tc_checkout_ui.outcome, "assertion_failed");
    assert.equal(byId.tc_profile.outcome, "app_crash");
    assert.equal(byId.tc_sync.outcome, "anr");
    assert.equal(JSON.parse(byId.tc_launch.metrics_json).fps, null);
    assert.equal(JSON.parse(byId.tc_launch.metrics_json).fps_status, "unsupported");

    // C-014: Operator pause invalidates active fencing_token immediately; resume re-enables; cancel marks terminal
    const pauseRes = await apiCall(`/api/admin/hardware-v12c/jobs/${job.job_id}/action`, {
      method: "POST",
      cookie: adminCookie,
      extraHeaders: { "X-Admin-StepUp-Token": await getAdminStepUp() },
      body: { action: "pause", reason: "Operator pausing for thermal cooldown" },
    });
    assert.equal(pauseRes.status, 200);
    assert.equal(pauseRes.data.job.fencing_token, 2);

    // Stale worker trying to checkpoint after pause -> 409 STALE_FENCING_TOKEN!
    const staleAfterPause = await workerCall("/api/worker/v2/checkpoint", {
      job_id: job.job_id,
      attempt_no: job.attempt_no,
      lease_token: job.lease_token,
      fencing_token: 1,
      opaque_id: "qa_acct_02",
      lifecycle_state: "completed",
      session_verified: true,
    });
    assert.equal(staleAfterPause.status, 409);
    assert.equal(staleAfterPause.data.error.code, "STALE_FENCING_TOKEN");

    // Paused job is NOT dispatched on poll
    const pausedPoll = await workerCall("/api/worker/v2/poll", { device_id: DEV_ID });
    assert.equal(pausedPoll.data.job, null);

    // Resume then cancel
    const resumeRes = await apiCall(`/api/admin/hardware-v12c/jobs/${job.job_id}/action`, {
      method: "POST",
      cookie: adminCookie,
      extraHeaders: { "X-Admin-StepUp-Token": await getAdminStepUp() },
      body: { action: "resume", reason: "Cooldown complete" },
    });
    assert.equal(resumeRes.status, 200);
    assert.equal(resumeRes.data.job.paused_at, null);

    const cancelRes = await apiCall(`/api/admin/hardware-v12c/jobs/${job.job_id}/action`, {
      method: "POST",
      cookie: adminCookie,
      extraHeaders: { "X-Admin-StepUp-Token": await getAdminStepUp() },
      body: { action: "cancel", reason: "Operator cancelled run" },
    });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.data.job.status, "canceled");
    assert.equal(cancelRes.data.job.aggregate_outcome, "cancelled");

    // C-014 deadline expiry via watchdog
    const dlJob = await apiCall("/api/app/qa-jobs", {
      method: "POST",
      body: {
        campaign_id: "camp_v12c_a",
        release_id: "rel_v12c_14",
        device_id: DEV_ID,
        selection_mode: "single_identity",
        identity_id: "qa_acct_01",
        deadline_at: new Date(Date.now() + 60_000).toISOString(),
      },
    });
    assert.equal(dlJob.status, 201);
    const wd = await runQueueWatchdog(env, { nowMs: Date.now() + 120_000 });
    assert.equal(wd.deadline_expired_count, 1);
    const dlRow = await db.prepare("SELECT status, last_error_code FROM qa_jobs WHERE id = ?").bind(dlJob.data.job.id).first();
    assert.equal(dlRow.status, "failed");
    assert.equal(dlRow.last_error_code, "JOB_DEADLINE_EXCEEDED");

    // AUD-V12C-03: Runner-parity allowlisted operation types accepted cleanly
    for (const okOp of ["v12c_sequential_qa", "closed_loop_tour"]) {
      const okOpRes = await apiCall("/api/app/qa-jobs", {
        method: "POST",
        body: {
          campaign_id: "camp_v12c_a",
          release_id: "rel_v12c_14",
          device_id: DEV_ID,
          operation_type: okOp,
          selection_mode: "single_identity",
          identity_id: "qa_acct_01",
        },
      });
      assert.equal(okOpRes.status, 201, `expected ${okOp} to be allowed`);
      assert.equal(okOpRes.data.job.operation_type, okOp);
    }
  } finally {
    db.close();
  }
});

// ============================================================================
// C-017..C-021: IDEMPOTENT COMPLETION, STALE FENCING TOKEN, CRASH RESUME,
// TRANSIENT RETRY & PERMANENT AUTH FAILURE
// ============================================================================

test("C-017, C-018, C-019, C-020, C-021: Idempotent completion, stale fencing rejected 409, crash checkpoint resumes ONLY uncompleted identities, retry backoff & permanent auth deny", async () => {
  const { db, env, adminCookie, getAdminStepUp, apiCall, workerCall } = await setupV12cHarness({ seedIdentitiesCount: 5 });
  try {
    const createRes = await apiCall("/api/app/qa-jobs", {
      method: "POST",
      body: {
        campaign_id: "camp_v12c_a",
        release_id: "rel_v12c_14",
        device_id: DEV_ID,
        selection_mode: "explicit_list",
        requested_identities: ["qa_acct_01", "qa_acct_02", "qa_acct_03", "qa_acct_04", "qa_acct_05"],
      },
    });
    const jobId = createRes.data.job.id;

    // Attempt 1 polls at t0
    const t0Sec = Math.floor(Date.now() / 1000);
    const poll1 = await handleWorkerRequest(
      await (async () => {
        const raw = JSON.stringify({ device_id: DEV_ID });
        const s = await signWorkerV2Request({ deviceId: DEV_ID, secret: DEV_SECRET, method: "POST", urlOrPath: `${ORIGIN}/api/worker/v2/poll`, rawBody: raw, timestampSec: t0Sec, nonce: "nc_c019_p1" });
        return new Request(`${ORIGIN}/api/worker/v2/poll`, { method: "POST", headers: s.headers, body: raw });
      })(),
      env,
      { nowMs: t0Sec * 1000, leaseDurationSec: 60 }
    );
    assert.equal(poll1.ok, true);
    const j1 = poll1.job;
    assert.equal(j1.attempt_no, 1);
    assert.equal(j1.fencing_token, 1);
    assert.deepEqual(j1.already_completed_identities, []);
    assert.equal(j1.remaining_identities.length, 5);

    // Attempt 1 checkpoints qa_acct_01 and qa_acct_02, then SIMULATES CRASH!
    for (const oid of ["qa_acct_01", "qa_acct_02"]) {
      const cp = await workerCall(
        "/api/worker/v2/checkpoint",
        {
          job_id: jobId,
          attempt_no: j1.attempt_no,
          lease_token: j1.lease_token,
          fencing_token: j1.fencing_token,
          opaque_id: oid,
          lifecycle_state: "completed",
          session_verified: true,
          cases: [{ case_id: "tc_smoke", severity: "high", outcome: "passed", expected_summary: "ok", actual_summary: "ok", duration_ms: 210 }],
        },
        { nowSec: t0Sec + 5 }
      );
      assert.equal(cp.status, 200);
    }

    // C-020: Lease expires -> watchdog reclaims with bounded backoff and bumps fencing_token!
    const wd = await runQueueWatchdog(env, { nowMs: (t0Sec + 70) * 1000, baseBackoffSec: 10 });
    assert.equal(wd.requeued_count, 1);

    // Attempt 2 polls after backoff -> gets fencing_token=3, attempt_no=2, and ONLY 03..05 in remaining_identities!
    const t2Sec = t0Sec + 85;
    const poll2 = await handleWorkerRequest(
      await (async () => {
        const raw = JSON.stringify({ device_id: DEV_ID });
        const s = await signWorkerV2Request({ deviceId: DEV_ID, secret: DEV_SECRET, method: "POST", urlOrPath: `${ORIGIN}/api/worker/v2/poll`, rawBody: raw, timestampSec: t2Sec, nonce: "nc_c019_p2" });
        return new Request(`${ORIGIN}/api/worker/v2/poll`, { method: "POST", headers: s.headers, body: raw });
      })(),
      env,
      { nowMs: t2Sec * 1000, leaseDurationSec: 300 }
    );
    assert.equal(poll2.ok, true);
    const j2 = poll2.job;
    assert.equal(j2.attempt_no, 2);
    assert.ok(j2.fencing_token > j1.fencing_token);
    assert.deepEqual(j2.already_completed_identities, ["qa_acct_01", "qa_acct_02"]);
    assert.deepEqual(j2.remaining_identities, ["qa_acct_03", "qa_acct_04", "qa_acct_05"]);

    // C-018: Stale Attempt 1 tries to write checkpoint, renew, and complete using old fencing_token=1 -> ALL 409 STALE_FENCING_TOKEN!
    for (const [ep, payload] of [
      ["/api/worker/v2/checkpoint", { job_id: jobId, attempt_no: 1, lease_token: j1.lease_token, fencing_token: j1.fencing_token, opaque_id: "qa_acct_03", lifecycle_state: "completed", session_verified: true }],
      ["/api/worker/v2/renew", { job_id: jobId, attempt_no: 1, lease_token: j1.lease_token, fencing_token: j1.fencing_token }],
      ["/api/worker/v2/complete", { job_id: jobId, campaign_id: "camp_v12c_a", release_id: "rel_v12c_14", attempt_no: 1, lease_token: j1.lease_token, fencing_token: j1.fencing_token, outcome: "passed", manifest_sha256: await sha256Hex("stale-m") }],
    ]) {
      const staleRes = await handleWorkerRequest(
        await (async () => {
          const raw = JSON.stringify(payload);
          const s = await signWorkerV2Request({ deviceId: DEV_ID, secret: DEV_SECRET, method: "POST", urlOrPath: `${ORIGIN}${ep}`, rawBody: raw, timestampSec: t2Sec + 1 });
          return new Request(`${ORIGIN}${ep}`, { method: "POST", headers: s.headers, body: raw });
        })(),
        env,
        { nowMs: (t2Sec + 1) * 1000 }
      );
      assert.equal(staleRes.ok, false);
      assert.equal(staleRes.status, 409);
      assert.equal(staleRes.code, "STALE_FENCING_TOKEN", `Expected STALE_FENCING_TOKEN on ${ep}, got ${staleRes.code}`);
    }

    // C-019: Attempt 2 checkpoints ONLY remaining 03..05 (and test duplicate skip on 01)
    const dupSkip = await handleWorkerRequest(
      await (async () => {
        const raw = JSON.stringify({ job_id: jobId, attempt_no: j2.attempt_no, lease_token: j2.lease_token, fencing_token: j2.fencing_token, opaque_id: "qa_acct_01", lifecycle_state: "completed", session_verified: true });
        const s = await signWorkerV2Request({ deviceId: DEV_ID, secret: DEV_SECRET, method: "POST", urlOrPath: `${ORIGIN}/api/worker/v2/checkpoint`, rawBody: raw, timestampSec: t2Sec + 2 });
        return new Request(`${ORIGIN}/api/worker/v2/checkpoint`, { method: "POST", headers: s.headers, body: raw });
      })(),
      env,
      { nowMs: (t2Sec + 2) * 1000 }
    );
    assert.equal(dupSkip.ok, true);
    assert.equal(dupSkip.checkpointed[0].idempotent_already_completed, true);

    for (const oid of ["qa_acct_03", "qa_acct_04", "qa_acct_05"]) {
      const cp = await handleWorkerRequest(
        await (async () => {
          const raw = JSON.stringify({
            job_id: jobId,
            attempt_no: j2.attempt_no,
            lease_token: j2.lease_token,
            fencing_token: j2.fencing_token,
            opaque_id: oid,
            lifecycle_state: "completed",
            session_verified: true,
            cases: [{ case_id: "tc_smoke", severity: "high", outcome: "passed", expected_summary: "ok", actual_summary: "ok", duration_ms: 195 }],
          });
          const s = await signWorkerV2Request({ deviceId: DEV_ID, secret: DEV_SECRET, method: "POST", urlOrPath: `${ORIGIN}/api/worker/v2/checkpoint`, rawBody: raw, timestampSec: t2Sec + 5 });
          return new Request(`${ORIGIN}/api/worker/v2/checkpoint`, { method: "POST", headers: s.headers, body: raw });
        })(),
        env,
        { nowMs: (t2Sec + 5) * 1000 }
      );
      assert.equal(cp.ok, true);
    }

    // C-017: Complete & submit exact duplicate completion -> 1 logical qa_runs row, idempotent_replay=true!
    const compPayload = {
      job_id: jobId,
      campaign_id: "camp_v12c_a",
      release_id: "rel_v12c_14",
      attempt_no: j2.attempt_no,
      lease_token: j2.lease_token,
      fencing_token: j2.fencing_token,
      observed_package: "com.example.takotest",
      observed_version_code: 14,
      outcome: "passed",
      metrics: { ram_pss_mb: 88.2, ram_status: "measured", jank_pct: null, jank_status: "not_measured", crash_count: 0, crash_status: "measured", anr_count: 0, anr_status: "measured" },
      steps: [{ case_id: "tc_smoke", passed: true }],
      manifest_sha256: await sha256Hex("c017-c019-manifest"),
    };
    const comp1 = await handleWorkerRequest(
      await (async () => {
        const raw = JSON.stringify(compPayload);
        const s = await signWorkerV2Request({ deviceId: DEV_ID, secret: DEV_SECRET, method: "POST", urlOrPath: `${ORIGIN}/api/worker/v2/complete`, rawBody: raw, timestampSec: t2Sec + 10 });
        return new Request(`${ORIGIN}/api/worker/v2/complete`, { method: "POST", headers: s.headers, body: raw });
      })(),
      env,
      { nowMs: (t2Sec + 10) * 1000 }
    );
    assert.equal(comp1.ok, true);
    assert.equal(comp1.idempotent_replay, false);
    assert.equal(comp1.aggregate_outcome, "complete");
    assert.equal(comp1.identity_counts.completed, 5);

    const comp2 = await handleWorkerRequest(
      await (async () => {
        const raw = JSON.stringify(compPayload);
        const s = await signWorkerV2Request({ deviceId: DEV_ID, secret: DEV_SECRET, method: "POST", urlOrPath: `${ORIGIN}/api/worker/v2/complete`, rawBody: raw, timestampSec: t2Sec + 11 });
        return new Request(`${ORIGIN}/api/worker/v2/complete`, { method: "POST", headers: s.headers, body: raw });
      })(),
      env,
      { nowMs: (t2Sec + 11) * 1000 }
    );
    assert.equal(comp2.ok, true);
    assert.equal(comp2.idempotent_replay, true);
    assert.equal(comp2.run_id, comp1.run_id);

    const runCount = await db.prepare("SELECT COUNT(*) AS cnt FROM qa_runs WHERE job_id = ?").bind(jobId).first();
    const identRows = await db.prepare("SELECT attempt_no, opaque_id FROM qa_attempt_identities WHERE job_id = ? ORDER BY attempt_no ASC, opaque_id ASC").bind(jobId).all();
    assert.equal(runCount.cnt, 1);
    assert.equal(identRows.results.length, 5); // 2 on attempt 1 + 3 on attempt 2, ZERO duplicates!

    // C-021: Permanent auth error (revoked device -> 403 DEVICE_NOT_ACTIVE)
    await revokeDevice(env, DEV_ID, "test_permanent_auth");
    const revPoll = await workerCall("/api/worker/v2/poll", { device_id: DEV_ID });
    assert.equal(revPoll.status, 403);
    assert.equal(revPoll.data.error.code, "DEVICE_NOT_ACTIVE");
    // Suppress unused helper lint
    assert.ok(adminCookie && getAdminStepUp && apiCall);
  } finally {
    db.close();
  }
});

// ============================================================================
// C-022..C-024: EVIDENCE REDACTION, MISSING ARTIFACT & SHA-256 MISMATCH
// ============================================================================

test("C-022, C-023, C-024: PII redaction & redacted_excluded, explicit missing artifact status, and SHA-256 hash mismatch rejection", async () => {
  const { db, apiCall, workerCall } = await setupV12cHarness({ seedIdentitiesCount: 3 });
  try {
    // Job 1: C-022 PII redaction + redacted_excluded screenshot + C-023 Missing artifact
    const j1Res = await apiCall("/api/app/qa-jobs", {
      method: "POST",
      body: { campaign_id: "camp_v12c_a", release_id: "rel_v12c_14", device_id: DEV_ID, selection_mode: "single_identity", identity_id: "qa_acct_01" },
    });
    const p1 = (await workerCall("/api/worker/v2/poll", { device_id: DEV_ID })).data.job;
    const comp1 = await workerCall("/api/worker/v2/complete", {
      job_id: p1.job_id,
      campaign_id: "camp_v12c_a",
      release_id: "rel_v12c_14",
      attempt_no: p1.attempt_no,
      lease_token: p1.lease_token,
      fencing_token: p1.fencing_token,
      observed_package: "com.example.takotest",
      observed_version_code: 14,
      outcome: "passed",
      metrics: { ram_pss_mb: 70, ram_status: "measured", jank_pct: null, jank_status: "not_measured", crash_count: 0, crash_status: "measured", anr_count: 0, anr_status: "measured" },
      steps: [{ case_id: "tc_1", passed: true }],
      identity_results: [
        {
          opaque_id: "qa_acct_01",
          lifecycle_state: "completed",
          session_verified: true,
          cases: [{ case_id: "tc_1", severity: "medium", outcome: "passed", expected_summary: "redacted", actual_summary: "Saw private@example.test Bearer secret_tok_999999", duration_ms: 120 }],
        },
      ],
      artifacts: [
        { kind: "screenshot", status: "redacted_excluded", case_id: "tc_1", opaque_id: "qa_acct_01", redacted: true },
        { kind: "logcat", status: "missing", missing: true, case_id: "tc_1", opaque_id: "qa_acct_01", byte_size: 0 },
      ],
      manifest_sha256: await sha256Hex("c022-c023-manifest"),
    });
    assert.equal(comp1.status, 200);
    // C-023: Missing artifact must reject evidence & record artifact_status='missing'
    assert.equal(comp1.data.evidence_status, "rejected");
    assert.equal(comp1.data.rejection_reason, "ARTIFACT_MISSING");
    assert.equal(comp1.data.artifacts_summary.missing, 1);
    assert.equal(comp1.data.artifacts_summary.redacted_excluded, 1);

    // C-022: Verify raw email & bearer token were scrubbed before DB storage
    const storedCase = await db.prepare("SELECT actual_summary FROM qa_case_results WHERE job_id = ?").bind(j1Res.data.job.id).first();
    assert.equal(storedCase.actual_summary.includes("private@example.test"), false);
    assert.equal(storedCase.actual_summary.includes("secret_tok_999999"), false);
    assert.ok(storedCase.actual_summary.includes("[REDACTED_EMAIL]"));
    assert.ok(storedCase.actual_summary.includes("[REDACTED_TOKEN]"));

    // Job 2: C-024 Artifact SHA-256 mismatch -> reject integrity claim
    await apiCall("/api/app/qa-jobs", {
      method: "POST",
      body: { campaign_id: "camp_v12c_a", release_id: "rel_v12c_14", device_id: DEV_ID, selection_mode: "single_identity", identity_id: "qa_acct_02" },
    });
    const p2 = (await workerCall("/api/worker/v2/poll", { device_id: DEV_ID })).data.job;
    const claimedWrongSha = await sha256Hex("tampered-wrong-content");
    const comp2 = await workerCall("/api/worker/v2/complete", {
      job_id: p2.job_id,
      campaign_id: "camp_v12c_a",
      release_id: "rel_v12c_14",
      attempt_no: p2.attempt_no,
      lease_token: p2.lease_token,
      fencing_token: p2.fencing_token,
      observed_package: "com.example.takotest",
      observed_version_code: 14,
      outcome: "passed",
      metrics: { ram_pss_mb: 71, ram_status: "measured", jank_pct: null, jank_status: "not_measured", crash_count: 0, crash_status: "measured", anr_count: 0, anr_status: "measured" },
      steps: [{ case_id: "tc_hash", passed: true }],
      artifacts: [
        {
          kind: "logcat",
          storage_ref: "local://logcat_tc_hash.txt",
          sha256: claimedWrongSha,
          content_text: "actual-different-logcat-bytes",
          byte_size: 29,
          redacted: true,
          case_id: "tc_hash",
          opaque_id: "qa_acct_02",
        },
      ],
      manifest_sha256: await sha256Hex("c024-manifest"),
    });
    assert.equal(comp2.status, 200);
    assert.equal(comp2.data.evidence_status, "rejected");
    assert.equal(comp2.data.rejection_reason, "ARTIFACT_DIGEST_MISMATCH");
    assert.equal(comp2.data.artifacts_summary.hash_mismatch, 1);

    const artRow = await db.prepare("SELECT artifact_status FROM qa_artifacts WHERE run_id = ?").bind(comp2.data.run_id).first();
    assert.equal(artRow.artifact_status, "hash_mismatch");
  } finally {
    db.close();
  }
});

// ============================================================================
// C-025..C-028: STRICT HUMAN-TESTER ISOLATION (20 IDENTITIES = 0 HUMAN DELTA),
// PARTIAL RUN COUNTS, TENANT AUTHZ & FORGED DEVICE REQUESTS
// ============================================================================

test("C-025, C-026, C-027, C-028: 20 QA identities yield ZERO human-tester inflation, accurate partial counts, strict owner authz & forged device rejection", async () => {
  const { db, ownerACookie, ownerBCookie, apiCall, workerCall } = await setupV12cHarness({ seedIdentitiesCount: 20 });
  try {
    // Snapshot ALL human-tester & Google Play tables BEFORE 20-identity QA execution
    const readHumanCounters = async () =>
      db.prepare(
        `SELECT
           (SELECT COUNT(*) FROM testers) AS testers_cnt,
           (SELECT COUNT(*) FROM tester_assignments) AS assignments_cnt,
           (SELECT COUNT(*) FROM tester_optin_events) AS optin_events_cnt,
           (SELECT COUNT(*) FROM human_tester_enrollments) AS hte_cnt,
           (SELECT COUNT(*) FROM google_outcomes) AS google_cnt,
           (SELECT testers_assigned FROM campaigns WHERE id = 'camp_v12c_a') AS camp_assigned,
           (SELECT testers_opted_in FROM campaigns WHERE id = 'camp_v12c_a') AS camp_opted_in`
      ).first();

    const beforeHumans = await readHumanCounters();

    // Execute full 20-identity sequential QA job
    const j20Res = await apiCall("/api/app/qa-jobs", {
      method: "POST",
      cookie: ownerACookie,
      body: {
        campaign_id: "camp_v12c_a",
        release_id: "rel_v12c_14",
        device_id: DEV_ID,
        selection_mode: "all_approved",
      },
    });
    assert.equal(j20Res.status, 201);
    assert.equal(j20Res.data.selected_identities.length, 20);

    const p20 = (await workerCall("/api/worker/v2/poll", { device_id: DEV_ID })).data.job;
    const identityResults20 = Array.from({ length: 20 }, (_, i) => ({
      opaque_id: `qa_acct_${String(i + 1).padStart(2, "0")}`,
      sequence_no: i + 1,
      lifecycle_state: "completed",
      session_verified: true,
      cases: [{ case_id: "tc_launch_nav", severity: "high", outcome: "passed", expected_summary: "launch ok", actual_summary: "ok", duration_ms: 250 }],
    }));
    const validArtText = "redacted-20-identity-log";
    const validArtSha = await sha256Hex(validArtText);

    const comp20 = await workerCall("/api/worker/v2/complete", {
      job_id: p20.job_id,
      campaign_id: "camp_v12c_a",
      release_id: "rel_v12c_14",
      attempt_no: p20.attempt_no,
      lease_token: p20.lease_token,
      fencing_token: p20.fencing_token,
      observed_package: "com.example.takotest",
      observed_version_code: 14,
      outcome: "passed",
      metrics: { ram_pss_mb: 79.5, ram_status: "measured", jank_pct: null, jank_status: "not_measured", crash_count: 0, crash_status: "measured", anr_count: 0, anr_status: "measured" },
      steps: [{ case_id: "tc_launch_nav", passed: true }],
      identity_results: identityResults20,
      artifacts: [{ kind: "logcat", storage_ref: "local://20id.log", sha256: validArtSha, content_text: validArtText, byte_size: validArtText.length, redacted: true, case_id: "tc_launch_nav", opaque_id: "qa_acct_01" }],
      manifest_sha256: await sha256Hex("c025-20-identities-manifest"),
    });
    assert.equal(comp20.status, 200);
    assert.equal(comp20.data.aggregate_outcome, "complete");
    assert.equal(comp20.data.identity_counts.completed, 20);
    assert.equal(comp20.data.identity_counts.verified, 20);

    // C-025 INVARIANT: ZERO change in ANY human tester table or campaign opt-in count!
    const afterHumans = await readHumanCounters();
    assert.deepEqual(afterHumans, beforeHumans, "Completing 20 QA identities MUST NEVER modify human tester counts!");

    // C-026: Partial run (5 requested: 3 completed, 1 blocked, 1 failed -> aggregate_outcome='partial', status='inconclusive')
    const jPartRes = await apiCall("/api/app/qa-jobs", {
      method: "POST",
      cookie: ownerACookie,
      body: {
        campaign_id: "camp_v12c_a",
        release_id: "rel_v12c_14",
        device_id: DEV_ID,
        selection_mode: "explicit_list",
        requested_identities: ["qa_acct_01", "qa_acct_02", "qa_acct_03", "qa_acct_04", "qa_acct_05"],
      },
    });
    const pPart = (await workerCall("/api/worker/v2/poll", { device_id: DEV_ID })).data.job;
    const compPart = await workerCall("/api/worker/v2/complete", {
      job_id: pPart.job_id,
      campaign_id: "camp_v12c_a",
      release_id: "rel_v12c_14",
      attempt_no: pPart.attempt_no,
      lease_token: pPart.lease_token,
      fencing_token: pPart.fencing_token,
      observed_package: "com.example.takotest",
      observed_version_code: 14,
      outcome: "inconclusive",
      metrics: { ram_pss_mb: 81, ram_status: "measured", jank_pct: null, jank_status: "not_measured", crash_count: 0, crash_status: "measured", anr_count: 0, anr_status: "measured" },
      steps: [{ case_id: "tc_part", passed: true }],
      identity_results: [
        { opaque_id: "qa_acct_01", lifecycle_state: "completed", session_verified: true },
        { opaque_id: "qa_acct_02", lifecycle_state: "completed", session_verified: true },
        { opaque_id: "qa_acct_03", lifecycle_state: "completed", session_verified: true },
        { opaque_id: "qa_acct_04", lifecycle_state: "blocked", session_verified: false, block_or_fail_reason: "identity_unverified" },
        { opaque_id: "qa_acct_05", lifecycle_state: "failed", session_verified: true, block_or_fail_reason: "assertion_failed" },
      ],
      manifest_sha256: await sha256Hex("c026-partial-manifest"),
    });
    assert.equal(compPart.status, 200);
    assert.equal(compPart.data.aggregate_outcome, "partial");
    assert.equal(compPart.data.job_status, "inconclusive");
    assert.equal(compPart.data.identity_counts.requested, 5);
    assert.equal(compPart.data.identity_counts.verified, 4);
    assert.equal(compPart.data.identity_counts.completed, 3);
    assert.equal(compPart.data.identity_counts.blocked, 1);
    assert.equal(compPart.data.identity_counts.failed, 1);

    // C-027: Owner A can inspect their job detail; Unauthorized Owner B is DENIED (403 on job, 404 on artifact)!
    const ownerView = await apiCall(`/api/app/qa-jobs/${j20Res.data.job.id}`, { cookie: ownerACookie });
    assert.equal(ownerView.status, 200);
    assert.equal(ownerView.data.qa_category, "automated_device_qa");
    assert.equal(ownerView.data.counts_toward_human_testers, false);
    assert.equal(ownerView.data.identities.length, 20);
    const artId = ownerView.data.artifacts[0].id;

    const crossTenantJob = await apiCall(`/api/app/qa-jobs/${j20Res.data.job.id}`, { cookie: ownerBCookie });
    assert.equal(crossTenantJob.status, 403);
    assert.equal(crossTenantJob.data.error.code, "FORBIDDEN");

    const crossTenantArt = await apiCall(`/api/app/artifacts/${artId}`, { cookie: ownerBCookie });
    assert.equal(crossTenantArt.status, 404);

    // C-028: Forged device signature rejected on /api/worker/v2/checkpoint & /v2/poll
    const forgedCp = await workerCall(
      "/api/worker/v2/checkpoint",
      { job_id: jPartRes.data.job.id, attempt_no: 1, lease_token: "fake", fencing_token: 1, opaque_id: "qa_acct_01", lifecycle_state: "completed", session_verified: true },
      { secret: "forged_wrong_device_secret_0000" }
    );
    assert.equal(forgedCp.status, 403);
    assert.equal(forgedCp.data.error.code, "INVALID_SIGNATURE");
  } finally {
    db.close();
  }
});

// ============================================================================
// C-029, C-030 & ADMIN MONITORING UI: MIGRATION PRESERVATION, SAFE ROLLBACK
// DRAIN/CANCEL WITH ZERO DATA LOSS & STRICT-CSP ADMIN RENDER VERIFICATION
// ============================================================================

test("C-029: Migration 0005 preserves & reconciles pre-existing qa_jobs, qa_runs, qa_artifacts & legacy job_queue cleanly with mid-migration recovery", () => {
  const rawDb = new DatabaseSync(":memory:");
  try {
    // Apply ONLY 0001, 0002, 0003 (simulating pre-V12-C production/staging state)
    const m1 = fs.readFileSync(MIGRATION_FILES[0].filePath, "utf8");
    const m2 = fs.readFileSync(MIGRATION_FILES[1].filePath, "utf8");
    const m3 = fs.readFileSync(MIGRATION_FILES[2].filePath, "utf8");
    applyMigrationFile(rawDb, MIGRATION_FILES[0].version, m1, { recordInLedger: false });
    applyMigrationFile(rawDb, MIGRATION_FILES[1].version, m2, { recordInLedger: true });
    rawDb.prepare("INSERT OR IGNORE INTO schema_migrations (version, checksum_sha256) VALUES (?, ?)").run(MIGRATION_FILES[0].version, "pre_v12c");
    applyMigrationFile(rawDb, MIGRATION_FILES[2].version, m3, { recordInLedger: true });

    // Seed pre-existing V12-A qa_jobs, qa_runs, qa_artifacts, and V11 job_queue records
    rawDb.exec(`
      INSERT INTO users (id, email, name, email_verified, role) VALUES ('u_pre', 'pre@example.test', 'Pre Dev', 1, 'customer');
      INSERT INTO campaigns (id, user_id, app_package, app_name, provenance) VALUES ('c_pre', 'u_pre', 'com.example.pre', 'Pre App', 'v12_verified');
      INSERT INTO registered_devices (device_id, label, secret_hash, status, owner_approved) VALUES ('dev_pre', 'Pre Device', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'active', 1);
      INSERT INTO app_releases (id, campaign_id, app_package, version_name, version_code) VALUES ('rel_pre', 'c_pre', 'com.example.pre', '1.0.0', 1);
      INSERT INTO job_queue (campaign_id, app_package, target_email, status, provenance) VALUES ('c_pre', 'com.example.pre', 'legacy@example.test', 'completed', 'legacy_unverified');
      INSERT INTO qa_jobs (id, campaign_id, release_id, app_package, operation_type, status, assigned_device_id, attempt_no)
        VALUES ('job_pre_ok', 'c_pre', 'rel_pre', 'com.example.pre', 'smoke_qa', 'succeeded', 'dev_pre', 1),
               ('job_pre_fail', 'c_pre', 'rel_pre', 'com.example.pre', 'smoke_qa', 'failed', 'dev_pre', 1);
      INSERT INTO qa_runs (id, job_id, attempt_no, campaign_id, release_id, device_id, outcome, evidence_status, manifest_sha256)
        VALUES ('run_pre_ok', 'job_pre_ok', 1, 'c_pre', 'rel_pre', 'dev_pre', 'passed', 'verified', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
      INSERT INTO qa_artifacts (id, run_id, kind, storage_ref, sha256, byte_size, redacted)
        VALUES ('art_pre_ok', 'run_pre_ok', 'manifest', 'r2://pre', 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc', 128, 1);
    `);

    // Fix 0001 checksum in schema_migrations to real checksum before full reconcile
    rawDb.prepare("DELETE FROM schema_migrations WHERE version = ?").run(MIGRATION_FILES[0].version);

    // Simulate interruption mid-0005, then full recovery + idempotent rerun!
    assert.throws(
      () => applyMigrationsAndBackfill(rawDb, { stopAfterMigration5Statement: 8 }),
      /SIMULATED_MIGRATION_INTERRUPTION/
    );

    const report = applyMigrationsAndBackfill(rawDb);
    assert.equal(report.reconciliation_ok, true, JSON.stringify(report, null, 2));
    assert.equal(report.foreign_key_violations.length, 0);
    assert.equal(report.backfill_stats.v12c_qa_jobs_reconciled, 2);

    // Verify all pre-existing rows preserved & reconciled
    const preOk = rawDb.prepare("SELECT status, aggregate_outcome, fencing_token FROM qa_jobs WHERE id = 'job_pre_ok'").get();
    const preFail = rawDb.prepare("SELECT status, aggregate_outcome FROM qa_jobs WHERE id = 'job_pre_fail'").get();
    const preRun = rawDb.prepare("SELECT outcome, evidence_status FROM qa_runs WHERE id = 'run_pre_ok'").get();
    const preArt = rawDb.prepare("SELECT artifact_status, byte_size FROM qa_artifacts WHERE id = 'art_pre_ok'").get();
    const preLegacy = rawDb.prepare("SELECT COUNT(*) AS cnt FROM job_queue").get();

    assert.equal(preOk.status, "succeeded");
    assert.equal(preOk.aggregate_outcome, "complete");
    assert.equal(preOk.fencing_token, 0);
    assert.equal(preFail.status, "failed");
    assert.equal(preFail.aggregate_outcome, "failed");
    assert.equal(preRun.outcome, "passed");
    assert.equal(preArt.artifact_status, "present");
    assert.equal(preArt.byte_size, 128);
    assert.equal(preLegacy.cnt, 1);

    // Second run is strictly idempotent
    const rerun = applyMigrationsAndBackfill(rawDb);
    assert.equal(rerun.reconciliation_ok, true);
    assert.equal(rerun.migration_steps[3].status, "already_applied");
    assert.equal(rerun.backfill_stats.v12c_qa_jobs_reconciled, 0);
  } finally {
    rawDb.close();
  }
});

test("C-030 & Admin Monitoring UI: Disabling V12-C engine safely drains/cancels active jobs with ZERO data loss & renders Admin V12-C panel safely under strict CSP", async () => {
  const { db, adminCookie, getAdminStepUp, apiCall, workerCall } = await setupV12cHarness({ seedIdentitiesCount: 5 });
  try {
    // 1. Create & complete Job A (should be 100% preserved)
    await apiCall("/api/app/qa-jobs", {
      method: "POST",
      body: { campaign_id: "camp_v12c_a", release_id: "rel_v12c_14", device_id: DEV_ID, selection_mode: "single_identity", identity_id: "qa_acct_01" },
    });
    const pA = (await workerCall("/api/worker/v2/poll", { device_id: DEV_ID })).data.job;
    await workerCall("/api/worker/v2/complete", {
      job_id: pA.job_id,
      campaign_id: "camp_v12c_a",
      release_id: "rel_v12c_14",
      attempt_no: pA.attempt_no,
      lease_token: pA.lease_token,
      fencing_token: pA.fencing_token,
      observed_package: "com.example.takotest",
      observed_version_code: 14,
      outcome: "passed",
      metrics: { ram_pss_mb: 75, ram_status: "measured", jank_pct: null, jank_status: "not_measured", crash_count: 0, crash_status: "measured", anr_count: 0, anr_status: "measured" },
      steps: [{ case_id: "tc_a", passed: true }],
      identity_results: [{ opaque_id: "qa_acct_01", lifecycle_state: "completed", session_verified: true, cases: [{ case_id: "tc_a", outcome: "passed", duration_ms: 150 }] }],
      manifest_sha256: await sha256Hex("c030-job-a"),
    });

    // 2. Create & lease active Job B (1 completed checkpoint + 1 running) + queued Job C
    await apiCall("/api/app/qa-jobs", {
      method: "POST",
      body: { campaign_id: "camp_v12c_a", release_id: "rel_v12c_14", device_id: DEV_ID, selection_mode: "explicit_list", requested_identities: ["qa_acct_01", "qa_acct_02"] },
    });
    await apiCall("/api/app/qa-jobs", {
      method: "POST",
      body: { campaign_id: "camp_v12c_a", release_id: "rel_v12c_14", device_id: DEV_ID, selection_mode: "single_identity", identity_id: "qa_acct_03" },
    });
    const pB = (await workerCall("/api/worker/v2/poll", { device_id: DEV_ID })).data.job;
    await workerCall("/api/worker/v2/checkpoint", {
      job_id: pB.job_id,
      attempt_no: pB.attempt_no,
      lease_token: pB.lease_token,
      fencing_token: pB.fencing_token,
      identities: [
        { opaque_id: "qa_acct_01", lifecycle_state: "completed", session_verified: true },
        { opaque_id: "qa_acct_02", lifecycle_state: "running", session_verified: true },
      ],
    });

    // 3. C-030 Rollback: Disable V12-C engine via audited step-up endpoint
    const toggleOff = await apiCall("/api/admin/hardware-v12c/engine-toggle", {
      method: "POST",
      cookie: adminCookie,
      extraHeaders: { "X-Admin-StepUp-Token": await getAdminStepUp() },
      body: { enabled: false, drain_mode: "cancel_active", reason: "Rollback drill C-030" },
    });
    assert.equal(toggleOff.status, 200);
    assert.equal(toggleOff.data.enabled, false);
    assert.equal(toggleOff.data.drained_or_cancelled_jobs, 2); // Job B (running) + Job C (queued)
    assert.equal(toggleOff.data.data_preserved.total_jobs, 3);
    assert.equal(toggleOff.data.data_preserved.total_runs, 1);
    assert.equal(toggleOff.data.data_preserved.completed_identities, 2); // Job A's 01 + Job B's checkpointed 01 BOTH preserved!

    // New dispatch & creation blocked immediately
    const blockedCreate = await apiCall("/api/app/qa-jobs", {
      method: "POST",
      body: { campaign_id: "camp_v12c_a", release_id: "rel_v12c_14", device_id: DEV_ID, selection_mode: "single_identity", identity_id: "qa_acct_01" },
    });
    assert.equal(blockedCreate.status, 503);
    assert.equal(blockedCreate.data.error.code, "V12C_ENGINE_DISABLED");

    const blockedPoll = await workerCall("/api/worker/v2/poll", { device_id: DEV_ID });
    assert.equal(blockedPoll.status, 200);
    assert.equal(blockedPoll.data.job, null);
    assert.equal(blockedPoll.data.reason, "v12c_engine_disabled");

    // In-flight Job B worker write rejected 409 STALE_FENCING_TOKEN!
    const staleB = await workerCall("/api/worker/v2/checkpoint", {
      job_id: pB.job_id,
      attempt_no: pB.attempt_no,
      lease_token: pB.lease_token,
      fencing_token: pB.fencing_token,
      opaque_id: "qa_acct_02",
      lifecycle_state: "completed",
      session_verified: true,
    });
    assert.equal(staleB.status, 409);
    assert.equal(staleB.data.error.code, "STALE_FENCING_TOKEN");

    // 4. Verify Admin Monitoring Overview endpoint & strict-CSP DOM renderer (`renderV12cHardwareMonitoring`)
    const overview = await apiCall("/api/admin/hardware-v12c/overview", { cookie: adminCookie });
    assert.equal(overview.status, 200);
    assert.equal(overview.data.config.qa_v12c_engine_enabled, false);
    assert.equal(overview.data.jobs.length, 3);
    assert.equal(overview.data.case_results.length, 1);

    // Render into minimal safe fake DOM to verify — / Unknown telemetry & zero HTML execution
    const nodes = new Map();
    const makeNode = (tag = "div") => {
      const n = {
        nodeType: 1,
        tagName: tag.toUpperCase(),
        attributes: new Map(),
        children: [],
        value: "",
        className: "",
        get firstChild() { return this.children[0] || null; },
        get textContent() { return this.children.map((c) => c.textContent).join(""); },
        set textContent(v) { this.children = [{ nodeType: 3, textContent: String(v) }]; },
        setAttribute(k, v) { this.attributes.set(k, String(v)); if (k === "class") this.className = String(v); },
        appendChild(c) { this.children.push(c); return c; },
        removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); return c; },
      };
      return n;
    };
    const fakeDoc = {
      createElement: (t) => makeNode(t),
      createTextNode: (t) => ({ nodeType: 3, textContent: String(t) }),
      getElementById: (id) => nodes.get(id) || null,
    };
    for (const id of [
      "v12cEngineStatusBadge", "btnV12cEngineToggle", "v12cKpiQueueDepth", "v12cKpiActiveJobs",
      "v12cKpiOutcomes", "v12cKpiLimit", "v12cMaxIdentitiesInput", "v12cDeviceHealthContainer",
      "v12cJobsBody", "v12cCaseResultsBody", "v12cArtifactsBody",
    ]) {
      nodes.set(id, makeNode("div"));
    }

    const st = createAdminState();
    st.v12cHardware = {
      ...overview.data,
      case_results: [
        ...overview.data.case_results,
        {
          job_id: "job_xss_1",
          opaque_id: "qa_acct_01",
          case_id: "tc_xss",
          severity: "low",
          outcome: "assertion_failed",
          expected_summary: "<img src=x onerror=alert(1)>",
          actual_summary: "<script>alert(2)</script>",
          duration_ms: null,
        },
      ],
    };
    renderV12cHardwareMonitoring(st, fakeDoc);

    assert.ok(nodes.get("v12cEngineStatusBadge").textContent.includes("Disabled"));
    assert.ok(nodes.get("v12cDeviceHealthContainer").textContent.includes("— / Unknown"));
    assert.equal(nodes.get("v12cJobsBody").children.length, 3);
    assert.equal(nodes.get("v12cCaseResultsBody").children.length, 2);
    // Verify XSS payload rendered strictly as inert text node (zero SCRIPT/IMG tags created)
    const collectTags = (n, out = []) => {
      if (n.nodeType === 1) {
        out.push(n.tagName);
        for (const c of n.children || []) collectTags(c, out);
      }
      return out;
    };
    const renderedTags = collectTags(nodes.get("v12cCaseResultsBody"));
    assert.equal(renderedTags.includes("SCRIPT"), false);
    assert.equal(renderedTags.includes("IMG"), false);
    assert.ok(nodes.get("v12cCaseResultsBody").textContent.includes("<script>alert(2)</script>"));
  } finally {
    db.close();
  }
});
