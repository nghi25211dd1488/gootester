/**
 * test/wp_v12d_high_throughput.test.mjs — GOOtester V12-D Cloud/D1 Verification Suite
 * ------------------------------------------------------------------------------------
 * Covers WP-D3 (Migration 0007, AES-256-GCM Credential Vault, 1/3/5/20 Plan-Tier Rotation,
 * LRU + Cooldown Account Lease Allocator, Auto-Quarantine + Standby Failover, C-025 isolation)
 * and will be extended in WP-D4 with 3-Lane WFQ Scheduler, Express Preemption Yield, R2 Offload,
 * and Admin V12-D Telemetry tests.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { createMigratedD1 } from "./helpers/local_d1.mjs";
import {
  V12D_PLAN_ROTATION_PROFILES,
  V12D_VALID_ROTATION_COUNTS,
  allocateAccountLeasesForJob,
  decryptCredentialPayload,
  encryptCredentialPayload,
  getAccountPoolHealthSummary,
  listPoolAccounts,
  provisionPoolAccount,
  quarantineAccountAndFailover,
  releaseAccountLease,
  resolveRotationProfile,
} from "../src/lib/account_pool_v12d.js";
import { createV12cQaJob, getAdminV12cHardwareOverview, getAdminV12dHotCacheOverview } from "../src/lib/hardware_v12c.js";
import {
  handleWorkerRequest,
  rankCandidatesWithWfq,
  signWorkerV2Request,
} from "../src/lib/hardware_queue.js";
import { createInMemoryR2Bucket, sha256BytesHex, storeReleaseApkInR2 } from "../src/lib/r2_storage_v12d.js";
import { sha256Hex } from "../src/lib/crypto_utils.js";
import worker from "../src/worker.js";

const TEST_VAULT_SECRET = "synthetic_v12d_vault_master_key_32bytes_ok";
const SIM_DEVICE_SECRET = "synthetic_v12d_device_secret_p780_0123456789";

function makeEnv(d1) {
  return {
    DB: d1,
    QA_VAULT_MASTER_KEY: TEST_VAULT_SECRET,
    WORKER_HMAC_SECRET: "synthetic_worker_hmac_fallback_32bytes",
    WORKER_DEVICE_KEYS_JSON: JSON.stringify({ dev_p780_01: SIM_DEVICE_SECRET }),
  };
}

async function seedFixture(d1, { planTier = "standard" } = {}) {
  await d1
    .prepare(
      `INSERT INTO users (id, email, name, auth_provider, email_verified, credits, role)
       VALUES ('usr_v12d_cust', 'owner@example.test', 'Customer Owner', 'email', 1, 5, 'customer'),
              ('usr_v12d_admin', 'admin@example.test', 'Ops Admin', 'email', 1, 0, 'admin')`
    )
    .run();

  await d1
    .prepare(
      `INSERT INTO campaigns (id, user_id, app_package, app_name, version_name, version_code, plan_tier, payment_status, status, provenance)
       VALUES ('camp_v12d_1', 'usr_v12d_cust', 'com.customer.highvol', 'HighVol App', '1.2.0', 12, ?, 'paid', 'active', 'v12_observed')`
    )
    .bind(planTier)
    .run();

  await d1
    .prepare(
      `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, plan_tier, status)
       VALUES ('ent_v12d_1', 'camp_v12d_1', 'usr_v12d_cust', 'dodo_paid', ?, 'active')`
    )
    .bind(planTier)
    .run();

  await d1
    .prepare(
      `INSERT INTO app_releases (id, campaign_id, app_package, version_name, version_code, apk_r2_key, apk_sha256, apk_size_bytes)
       VALUES ('rel_v12d_1', 'camp_v12d_1', 'com.customer.highvol', '1.2.0', 12, 'apks/camp_v12d_1/v12.apk', ?, 18432000)`
    )
    .bind("a".repeat(64))
    .run();

  await d1
    .prepare(
      `INSERT INTO registered_devices (device_id, label, secret_hash, status, owner_approved, observed_model, observed_android_ver)
       VALUES ('dev_p780_01', 'TINNO P780 Lab 1', 'hash_p780_01', 'active', 1, 'TINNO P780', 'Android 11')`
    )
    .run();

  for (let i = 1; i <= 5; i++) {
    const oid = `qa_acct_${String(i).padStart(2, "0")}`;
    await d1
      .prepare(
        `INSERT INTO qa_approved_identities (id, device_id, opaque_id, display_label, status)
         VALUES (?, 'dev_p780_01', ?, ?, 'enabled')`
      )
      .bind(`qai_${i}`, oid, `QA Profile ${i}`)
      .run();
  }

  return {
    customerUser: { id: "usr_v12d_cust", role: "customer", email_verified: 1 },
    adminUser: { id: "usr_v12d_admin", role: "admin", email_verified: 1 },
  };
}

test("WP-D3.1: AES-256-GCM credential vault round-trip, tamper fail-closed & zero plaintext in D1", async () => {
  const d1 = createMigratedD1();
  try {
    const env = makeEnv(d1);
    const { customerUser } = await seedFixture(d1);

    // 1. Direct AES-256-GCM encrypt/decrypt + tamper detection
    const secretPayload = {
      username: "qa.user.01@example.test",
      password: "SyntheticPassword!V12D#99",
      auth_token: "ephemeral_jwt_secret_token_v12d",
    };
    const enc = await encryptCredentialPayload(env, secretPayload, { aad: "camp:camp_v12d_1|acct:app_acct_01" });
    assert.ok(enc.ciphertext_b64.length > 20);
    assert.ok(enc.iv_b64.length >= 16);
    assert.ok(!enc.ciphertext_b64.includes("SyntheticPassword!V12D#99"));

    const dec = await decryptCredentialPayload(env, enc, { aad: "camp:camp_v12d_1|acct:app_acct_01" });
    assert.deepEqual(dec, secretPayload);

    // Wrong AAD MUST fail-closed
    await assert.rejects(
      decryptCredentialPayload(env, enc, { aad: "camp:other|acct:app_acct_01" })
    );

    // Tampered ciphertext MUST fail-closed
    const tampered = { ...enc, ciphertext_b64: "AAAA" + enc.ciphertext_b64.slice(4) };
    await assert.rejects(
      decryptCredentialPayload(env, tampered, { aad: "camp:camp_v12d_1|acct:app_acct_01" })
    );

    // 2. Provision account in D1: opaque_id rejects raw `@` email; valid opaque_id encrypts credentials
    const badEmailId = await provisionPoolAccount(env, customerUser, {
      campaign_id: "camp_v12d_1",
      opaque_id: "raw.user@example.test",
      display_label: "Bad Raw Email",
      credentials: secretPayload,
    });
    assert.equal(badEmailId.ok, false);
    assert.equal(badEmailId.code, "INVALID_OPAQUE_ID");

    const okProv = await provisionPoolAccount(env, customerUser, {
      campaign_id: "camp_v12d_1",
      opaque_id: "app_acct_01",
      display_label: "App Test User 01",
      login_recipe_mode: "ui_credential_form",
      credentials: secretPayload,
    });
    assert.equal(okProv.ok, true);
    assert.equal(okProv.account.has_encrypted_credentials, true);
    assert.equal(okProv.account.ciphertext_b64, undefined); // never exposed publicly

    // Verify D1 row contains ZERO plaintext password or email!
    const rawRow = await d1.prepare("SELECT * FROM qa_account_pool WHERE opaque_id = 'app_acct_01'").first();
    const rawDump = JSON.stringify(rawRow);
    assert.ok(!rawDump.includes("SyntheticPassword!V12D#99"), "Plaintext password must NEVER exist in D1");
    assert.ok(!rawDump.includes("qa.user.01@example.test"), "Plaintext username email must NEVER exist in D1");
    assert.ok(!rawDump.includes("ephemeral_jwt_secret_token_v12d"), "Plaintext token must NEVER exist in D1");

    // List endpoint also exposes zero secrets/ciphertext
    const listed = await listPoolAccounts(env, customerUser, { campaignId: "camp_v12d_1" });
    assert.equal(listed.ok, true);
    assert.equal(listed.accounts.length, 1);
    assert.equal(listed.accounts[0].ciphertext_b64, undefined);
  } finally {
    d1.close();
  }
});

test("WP-D3.2: Flexible 1 / 3 / 5 / 20 plan-tier rotation profiles & admin override", async () => {
  assert.deepEqual([...V12D_VALID_ROTATION_COUNTS], [1, 3, 5, 20]);
  assert.equal(V12D_PLAN_ROTATION_PROFILES.standard.default_count, 3);

  // Basic: default 1, allows [1, 3], blocks 5 & 20
  const bDef = resolveRotationProfile({ planTier: "basic" });
  assert.equal(bDef.ok, true);
  assert.equal(bDef.rotation_count, 1);
  assert.equal(resolveRotationProfile({ planTier: "basic", requestedRotationCount: 3 }).ok, true);
  const b5 = resolveRotationProfile({ planTier: "basic", requestedRotationCount: 5 });
  assert.equal(b5.ok, false);
  assert.equal(b5.code, "ROTATION_COUNT_EXCEEDS_PLAN_TIER");

  // Standard: default 3 (for L1_standard), allows [1, 3, 5], blocks 20
  const sL1 = resolveRotationProfile({ planTier: "standard", queueLane: "L1_standard" });
  assert.equal(sL1.ok, true);
  assert.equal(sL1.rotation_count, 3);
  assert.equal(sL1.queue_lane, "L1_standard");
  assert.equal(resolveRotationProfile({ planTier: "standard", requestedRotationCount: 5 }).ok, true);
  assert.equal(resolveRotationProfile({ planTier: "standard", requestedRotationCount: 20 }).ok, false);

  // Premium: default 5, allows [1, 3, 5, 20], L2_deep -> 20
  const pDef = resolveRotationProfile({ planTier: "premium" });
  assert.equal(pDef.ok, true);
  assert.equal(pDef.rotation_count, 5);
  const pL2 = resolveRotationProfile({ planTier: "premium", queueLane: "L2_deep" });
  assert.equal(pL2.ok, true);
  assert.equal(pL2.rotation_count, 20);

  // Admin override allows 20 even on a basic campaign
  const admin20 = resolveRotationProfile({ planTier: "basic", requestedRotationCount: 20, isAdmin: true });
  assert.equal(admin20.ok, true);
  assert.equal(admin20.rotation_count, 20);
  assert.equal(admin20.admin_override, true);

  // Invalid non-profile count (e.g. 7) rejected
  const bad7 = resolveRotationProfile({ planTier: "premium", requestedRotationCount: 7 });
  assert.equal(bad7.ok, false);
  assert.equal(bad7.code, "INVALID_ROTATION_COUNT");

  // End-to-end createV12cQaJob stores V12-D fields & enforces tier cap
  const d1 = createMigratedD1();
  try {
    const env = makeEnv(d1);
    const { customerUser, adminUser } = await seedFixture(d1, { planTier: "standard" });

    // Customer on standard tier requesting 20 is rejected
    const rejJob = await createV12cQaJob(env, customerUser, {
      campaign_id: "camp_v12d_1",
      selection_mode: "explicit_list",
      requested_identities: ["qa_acct_01", "qa_acct_02", "qa_acct_03"],
      rotation_count: 20,
      queue_lane: "L2_deep",
    });
    assert.equal(rejJob.ok, false);
    assert.equal(rejJob.code, "ROTATION_COUNT_EXCEEDS_PLAN_TIER");

    // Customer on standard tier requesting 3 in L1_standard succeeds
    const okJob = await createV12cQaJob(env, customerUser, {
      campaign_id: "camp_v12d_1",
      selection_mode: "explicit_list",
      requested_identities: ["qa_acct_01", "qa_acct_02", "qa_acct_03"],
      rotation_count: 3,
      queue_lane: "L1_standard",
      lifecycle_policy: "patrol_hot_cache",
      login_recipe_mode: "ui_credential_form",
    });
    assert.equal(okJob.ok, true);
    assert.equal(okJob.job.queue_lane, "L1_standard");
    assert.equal(okJob.job.rotation_count, 3);
    assert.equal(okJob.job.lifecycle_policy, "patrol_hot_cache");
    assert.equal(okJob.job.login_recipe_mode, "ui_credential_form");
    assert.equal(okJob.job.apk_r2_key, "apks/camp_v12d_1/v12.apk");
    assert.equal(okJob.job.counts_toward_human_testers, false);

    // Admin override on same standard campaign can enqueue L2_deep (20)
    const okAdmin = await createV12cQaJob(env, adminUser, {
      campaign_id: "camp_v12d_1",
      selection_mode: "explicit_list",
      requested_identities: ["qa_acct_01", "qa_acct_02", "qa_acct_03"],
      rotation_count: 20,
      queue_lane: "L2_deep",
    });
    assert.equal(okAdmin.ok, true);
    assert.equal(okAdmin.job.rotation_count, 20);
    assert.equal(okAdmin.job.queue_lane, "L2_deep");
  } finally {
    d1.close();
  }
});

test("WP-D3.3: LRU + Cooldown atomic allocator, release cooldown, Auto-Quarantine + Standby Failover & C-025 isolation", async () => {
  const d1 = createMigratedD1();
  try {
    const env = makeEnv(d1);
    const { customerUser } = await seedFixture(d1, { planTier: "standard" });

    // Create 5 encrypted test accounts in pool
    const baseMs = Date.parse("2026-11-25T02:00:00.000Z");
    for (let i = 1; i <= 5; i++) {
      const oid = `pool_acct_0${i}`;
      const res = await provisionPoolAccount(
        env,
        customerUser,
        {
          campaign_id: "camp_v12d_1",
          opaque_id: oid,
          display_label: `Pool Account 0${i}`,
          login_recipe_mode: "ui_credential_form",
          credentials: {
            username: `pool0${i}@example.test`,
            password: `SecretPass_0${i}_V12D!`,
          },
        },
        { nowMs: baseMs }
      );
      assert.equal(res.ok, true);
    }

    // Simulate pool_acct_01 was recently used so NULLS FIRST prefers 02, 03, 04 first!
    await d1
      .prepare("UPDATE qa_account_pool SET last_used_at = '2026-11-25T01:55:00.000Z', successful_runs = 5 WHERE opaque_id = 'pool_acct_01'")
      .run();

    // Enqueue a job
    const jobRes = await createV12cQaJob(env, customerUser, {
      campaign_id: "camp_v12d_1",
      selection_mode: "explicit_list",
      requested_identities: ["qa_acct_01", "qa_acct_02", "qa_acct_03"],
      rotation_count: 3,
      queue_lane: "L1_standard",
    });
    assert.equal(jobRes.ok, true);
    const jobId = jobRes.job.id;

    // 1. Atomic LRU allocation: 3 primary + 2 standby (NULLS FIRST picks 02, 03, 04 as primary; 05, 01 as standby!)
    const alloc = await allocateAccountLeasesForJob(env, {
      campaignId: "camp_v12d_1",
      jobId,
      deviceId: "dev_p780_01",
      fencingToken: 1,
      rotationCount: 3,
      standbyCount: 2,
      includeDecryptedForWorker: true,
      nowMs: baseMs,
    });
    assert.equal(alloc.ok, true);
    assert.deepEqual(
      alloc.primary_accounts.map((a) => a.opaque_id),
      ["pool_acct_02", "pool_acct_03", "pool_acct_04"]
    );
    assert.deepEqual(
      alloc.standby_accounts.map((a) => a.opaque_id),
      ["pool_acct_05", "pool_acct_01"]
    );
    assert.equal(alloc.primary_accounts[0].credentials.password, "SecretPass_02_V12D!");

    // 2. Release pool_acct_02 on completion -> moves into cooldown (30s) & successful_runs=1
    const rel = await releaseAccountLease(env, {
      jobId,
      opaqueId: "pool_acct_02",
      fencingToken: 1,
      outcome: "completed",
      cooldownSec: 30,
      nowMs: baseMs + 5000,
    });
    assert.equal(rel.ok, true);
    assert.equal(rel.account_status, "cooldown");
    assert.ok(rel.cooldown_until);

    // 3. Quarantine pool_acct_03 on RATE_LIMITED -> auto-promotes standby pool_acct_05!
    const fail1 = await quarantineAccountAndFailover(env, {
      jobId,
      opaqueId: "pool_acct_03",
      reasonCode: "RATE_LIMITED",
      fencingToken: 1,
      includeDecryptedForWorker: true,
      nowMs: baseMs + 8000,
    });
    assert.equal(fail1.ok, true);
    assert.equal(fail1.quarantined_opaque_id, "pool_acct_03");
    assert.equal(fail1.quarantine_reason, "RATE_LIMITED");
    assert.ok(fail1.quarantine_cooldown_until); // 6h cooldown for rate limit
    assert.equal(fail1.failover_available, true);
    assert.equal(fail1.failover_source, "reserved_standby_lease");
    assert.equal(fail1.failover_account.opaque_id, "pool_acct_05");
    assert.equal(fail1.failover_account.credentials.password, "SecretPass_05_V12D!");

    // 4. Quarantine pool_acct_04 on security_challenge_blocked -> promotes standby pool_acct_01!
    const fail2 = await quarantineAccountAndFailover(env, {
      jobId,
      opaqueId: "pool_acct_04",
      reasonCode: "security_challenge_blocked",
      fencingToken: 1,
      nowMs: baseMs + 10000,
    });
    assert.equal(fail2.ok, true);
    assert.equal(fail2.failover_account.opaque_id, "pool_acct_01");

    // 5. Health summary reflects exact pool breakdown
    const health = await getAccountPoolHealthSummary(env, { campaignId: "camp_v12d_1" });
    assert.equal(health.total, 5);
    assert.equal(health.cooldown, 1);
    assert.equal(health.quarantined, 2);
    assert.equal(health.leased, 2);
    assert.equal(health.vault_encryption, "AES-256-GCM");
    assert.equal(health.zero_plaintext_d1, true);

    // 6. C-025 Human-Tester Isolation invariant: ZERO rows written to human tester tables!
    for (const tbl of [
      "testers",
      "tester_assignments",
      "human_tester_enrollments",
      "tester_optin_events",
      "google_outcomes",
    ]) {
      const cnt = await d1.prepare(`SELECT COUNT(*) AS n FROM ${tbl}`).first("n");
      assert.equal(Number(cnt), 0, `C-025 violation: ${tbl} must remain untouched!`);
    }
    const optedIn = await d1.prepare("SELECT testers_opted_in FROM campaigns WHERE id = 'camp_v12d_1'").first("testers_opted_in");
    assert.equal(Number(optedIn), 0);
  } finally {
    d1.close();
  }
});

async function signedWorkerReq(method, pathWithQuery, payload, { deviceId = "dev_p780_01", secret = SIM_DEVICE_SECRET, nowMs = Date.now(), nonce } = {}) {
  const rawBody = method === "GET" || method === "HEAD" ? "" : JSON.stringify(payload || {});
  const ts = Math.floor(nowMs / 1000);
  const nc = nonce || `nc_${Math.random().toString(16).slice(2)}_${ts}`;
  const signed = await signWorkerV2Request({
    deviceId,
    secret,
    method,
    urlOrPath: pathWithQuery,
    rawBody,
    timestampSec: ts,
    nonce: nc,
  });
  return new Request(`https://local.test${pathWithQuery}`, {
    method,
    headers: signed.headers,
    body: method === "GET" || method === "HEAD" ? undefined : rawBody,
  });
}

async function seedWorkerDeviceWithSecret(d1, deviceId = "dev_p780_01", secret = SIM_DEVICE_SECRET) {
  const secretHash = await sha256Hex(secret);
  await d1
    .prepare("UPDATE registered_devices SET secret_hash = ? WHERE device_id = ?")
    .bind(secretHash, deviceId)
    .run();
}

test("WP-D4.1: 3-Lane WFQ scheduler (50%/35%/15%), anti-starvation aging & thermal allowed_lanes throttle", async () => {
  const nowMs = Date.parse("2026-11-25T04:00:00.000Z");
  const nowIso = new Date(nowMs).toISOString();

  // 1. Fresh jobs: L0_express beats L1_standard which beats L2_deep
  const fresh = [
    { id: "job_deep", queue_lane: "L2_deep", priority_score: 50, created_at: nowIso },
    { id: "job_std", queue_lane: "L1_standard", priority_score: 100, created_at: nowIso },
    { id: "job_exp", queue_lane: "L0_express", priority_score: 300, created_at: nowIso },
  ];
  const rankedFresh = rankCandidatesWithWfq(fresh, {}, nowMs);
  assert.deepEqual(
    rankedFresh.map((j) => j.id),
    ["job_exp", "job_std", "job_deep"]
  );

  // 2. Anti-starvation aging: L2_deep waiting 20 minutes overtakes brand-new L0_express when L0 already exceeded quota
  const agedDeep = {
    id: "job_deep_aged",
    queue_lane: "L2_deep",
    priority_score: 50,
    created_at: new Date(nowMs - 20 * 60 * 1000).toISOString(),
  };
  const brandNewExp = {
    id: "job_exp_new",
    queue_lane: "L0_express",
    priority_score: 100,
    created_at: nowIso,
  };
  const rankedAged = rankCandidatesWithWfq(
    [brandNewExp, agedDeep],
    { L0_express: 18, L1_standard: 2, L2_deep: 0 },
    nowMs
  );
  assert.equal(rankedAged[0].id, "job_deep_aged");

  // 3. End-to-end /api/worker/v2/poll respects thermal YELLOW `allowed_lanes` (throttles L2_deep)
  const d1 = createMigratedD1();
  try {
    const env = { ...makeEnv(d1), QA_ARTIFACTS_BUCKET: createInMemoryR2Bucket() };
    const { adminUser } = await seedFixture(d1, { planTier: "premium" });
    await seedWorkerDeviceWithSecret(d1);

    const jDeep = await createV12cQaJob(env, adminUser, {
      campaign_id: "camp_v12d_1",
      selection_mode: "explicit_list",
      requested_identities: ["qa_acct_01", "qa_acct_02", "qa_acct_03", "qa_acct_04", "qa_acct_05"],
      queue_lane: "L2_deep",
      rotation_count: 20,
    });
    assert.equal(jDeep.ok, true);

    // Thermal YELLOW poll excludes L2_deep -> receives no job!
    const pollYellow = await handleWorkerRequest(
      await signedWorkerReq("POST", "/api/worker/v2/poll", {
        device_id: "dev_p780_01",
        allowed_lanes: ["L0_express", "L1_standard"],
      }, { nowMs }),
      env,
      { nowMs }
    );
    assert.equal(pollYellow.ok, true);
    assert.equal(pollYellow.job, null);

    // Thermal GREEN poll claims L2_deep cleanly!
    const pollGreen = await handleWorkerRequest(
      await signedWorkerReq("POST", "/api/worker/v2/poll", {
        device_id: "dev_p780_01",
      }, { nowMs: nowMs + 1000 }),
      env,
      { nowMs: nowMs + 1000 }
    );
    assert.equal(pollGreen.ok, true);
    assert.equal(pollGreen.job.job_id, jDeep.job.id);
    assert.equal(pollGreen.job.queue_lane, "L2_deep");
  } finally {
    d1.close();
  }
});

test("WP-D4.2: Express preemption yield on L2_deep preserves identities 1..k without penalty, runs L0_express, then resumes k+1", async () => {
  const d1 = createMigratedD1();
  try {
    const env = { ...makeEnv(d1), QA_ARTIFACTS_BUCKET: createInMemoryR2Bucket() };
    const { adminUser, customerUser } = await seedFixture(d1, { planTier: "premium" });
    await seedWorkerDeviceWithSecret(d1);
    const t0 = Date.parse("2026-11-25T05:00:00.000Z");

    // 1. Enqueue L2_deep job with 5 identities
    const deepJob = await createV12cQaJob(env, adminUser, {
      campaign_id: "camp_v12d_1",
      selection_mode: "explicit_list",
      requested_identities: ["qa_acct_01", "qa_acct_02", "qa_acct_03", "qa_acct_04", "qa_acct_05"],
      queue_lane: "L2_deep",
      rotation_count: 20,
      max_attempts: 3,
    });
    assert.equal(deepJob.ok, true);

    // 2. Poll leases L2_deep job
    const poll1 = await handleWorkerRequest(
      await signedWorkerReq("POST", "/api/worker/v2/poll", { device_id: "dev_p780_01" }, { nowMs: t0 }),
      env,
      { nowMs: t0 }
    );
    assert.equal(poll1.ok, true);
    assert.equal(poll1.job.job_id, deepJob.job.id);
    const { lease_token: deepLease1, fencing_token: deepFence1, attempt_no: deepAttempt1 } = poll1.job;

    // 3. Checkpoint identities 1 & 2 -> no express job waiting yet (`yield_for_express: false`)
    for (const [idx, oid] of ["qa_acct_01", "qa_acct_02"].entries()) {
      const ck = await handleWorkerRequest(
        await signedWorkerReq("POST", "/api/worker/v2/checkpoint", {
          job_id: deepJob.job.id,
          attempt_no: deepAttempt1,
          fencing_token: deepFence1,
          lease_token: deepLease1,
          opaque_id: oid,
          sequence_no: idx + 1,
          lifecycle_state: "completed",
          session_verified: true,
        }, { nowMs: t0 + (idx + 1) * 1000 }),
        env,
        { nowMs: t0 + (idx + 1) * 1000 }
      );
      assert.equal(ck.ok, true);
      assert.equal(ck.yield_for_express, false);
    }

    // 4. Urgent L0_express job arrives!
    const expJob = await createV12cQaJob(env, customerUser, {
      campaign_id: "camp_v12d_1",
      selection_mode: "single_identity",
      identity_id: "qa_acct_01",
      queue_lane: "L0_express",
      rotation_count: 1,
    });
    assert.equal(expJob.ok, true);

    // 5. Checkpoint identity 3 & Renew BOTH signal `yield_for_express: true`!
    const ck3 = await handleWorkerRequest(
      await signedWorkerReq("POST", "/api/worker/v2/checkpoint", {
        job_id: deepJob.job.id,
        attempt_no: deepAttempt1,
        fencing_token: deepFence1,
        lease_token: deepLease1,
        opaque_id: "qa_acct_03",
        sequence_no: 3,
        lifecycle_state: "completed",
        session_verified: true,
      }, { nowMs: t0 + 3000 }),
      env,
      { nowMs: t0 + 3000 }
    );
    assert.equal(ck3.ok, true);
    assert.equal(ck3.yield_for_express, true);
    assert.equal(ck3.waiting_express_count, 1);

    const ren = await handleWorkerRequest(
      await signedWorkerReq("POST", "/api/worker/v2/renew", {
        job_id: deepJob.job.id,
        attempt_no: deepAttempt1,
        fencing_token: deepFence1,
        lease_token: deepLease1,
        status: "running",
      }, { nowMs: t0 + 3500 }),
      env,
      { nowMs: t0 + 3500 }
    );
    assert.equal(ren.ok, true);
    assert.equal(ren.yield_for_express, true);

    // 6. Worker calls signed `/api/worker/v2/yield` -> returns L2_deep to queued with ZERO attempt penalty!
    const yld = await handleWorkerRequest(
      await signedWorkerReq("POST", "/api/worker/v2/yield", {
        job_id: deepJob.job.id,
        attempt_no: deepAttempt1,
        fencing_token: deepFence1,
        lease_token: deepLease1,
        reason: "yield_for_express",
      }, { nowMs: t0 + 4000 }),
      env,
      { nowMs: t0 + 4000 }
    );
    assert.equal(yld.ok, true);
    assert.equal(yld.yielded, true);
    assert.equal(yld.job_status, "queued");
    assert.equal(yld.max_attempts, 4); // incremented so yield costs 0 retries
    assert.deepEqual(yld.preserved_completed_identities, ["qa_acct_01", "qa_acct_02", "qa_acct_03"]);

    // 7. Next poll IMMEDIATELY claims L0_express ahead of L2_deep!
    const pollExp = await handleWorkerRequest(
      await signedWorkerReq("POST", "/api/worker/v2/poll", { device_id: "dev_p780_01" }, { nowMs: t0 + 5000 }),
      env,
      { nowMs: t0 + 5000 }
    );
    assert.equal(pollExp.ok, true);
    assert.equal(pollExp.job.job_id, expJob.job.id);
    assert.equal(pollExp.job.queue_lane, "L0_express");

    // 8. Complete L0_express cleanly
    const manifestExp = await sha256Hex("exp_manifest_v12d");
    const compExp = await handleWorkerRequest(
      await signedWorkerReq("POST", "/api/worker/v2/complete", {
        job_id: expJob.job.id,
        campaign_id: "camp_v12d_1",
        release_id: "rel_v12d_1",
        attempt_no: pollExp.job.attempt_no,
        fencing_token: pollExp.job.fencing_token,
        lease_token: pollExp.job.lease_token,
        outcome: "passed",
        observed_package: "com.customer.highvol",
        observed_version_code: 12,
        manifest_sha256: manifestExp,
        identity_results: [{ opaque_id: "qa_acct_01", lifecycle_state: "completed", session_verified: true }],
        artifacts: [{ kind: "manifest", storage_ref: "r2://gootester-evidence/m.json", sha256: manifestExp, byte_size: 128, redacted: true }],
        steps: [{ case_id: "smoke", passed: true }],
        metrics: { ram_pss_mb: 92.4, ram_status: "measured", crash_count: 0, crash_status: "measured", anr_count: 0, anr_status: "measured" },
      }, { nowMs: t0 + 6000 }),
      env,
      { nowMs: t0 + 6000 }
    );
    assert.equal(compExp.ok, true);
    assert.equal(compExp.job_status, "succeeded");

    // 9. Next poll resumes L2_deep from identity 4 (qa_acct_04, qa_acct_05) preserving 1..3!
    const pollResume = await handleWorkerRequest(
      await signedWorkerReq("POST", "/api/worker/v2/poll", { device_id: "dev_p780_01" }, { nowMs: t0 + 7000 }),
      env,
      { nowMs: t0 + 7000 }
    );
    assert.equal(pollResume.ok, true);
    assert.equal(pollResume.job.job_id, deepJob.job.id);
    assert.deepEqual(pollResume.job.already_completed_identities, ["qa_acct_01", "qa_acct_02", "qa_acct_03"]);
    assert.deepEqual(pollResume.job.remaining_identities, ["qa_acct_04", "qa_acct_05"]);
  } finally {
    d1.close();
  }
});

test("WP-D4.3 & WP-D4.4: Cloudflare R2 evidence upload, verified APK fetch/download & Admin V12-D telemetry", async () => {
  const d1 = createMigratedD1();
  try {
    const r2Bucket = createInMemoryR2Bucket();
    const env = { ...makeEnv(d1), QA_ARTIFACTS_BUCKET: r2Bucket };
    const { customerUser } = await seedFixture(d1, { planTier: "standard" });
    await seedWorkerDeviceWithSecret(d1);
    const t0 = Date.parse("2026-11-25T06:00:00.000Z");

    // 1. Store release APK binary in R2
    const apkBytes = new TextEncoder().encode("PK\x03\x04SYNTHETIC_V12D_R2_APK_BINARY_DATA");
    const storedApk = await storeReleaseApkInR2(env, { releaseId: "rel_v12d_1", bytes: apkBytes });
    assert.equal(storedApk.ok, true);
    assert.equal(storedApk.apk_size_bytes, apkBytes.byteLength);

    // 2. Create & lease job
    const jobRes = await createV12cQaJob(env, customerUser, {
      campaign_id: "camp_v12d_1",
      selection_mode: "single_identity",
      identity_id: "qa_acct_01",
      queue_lane: "L1_standard",
      rotation_count: 3,
    });
    assert.equal(jobRes.ok, true);
    const poll = await handleWorkerRequest(
      await signedWorkerReq("POST", "/api/worker/v2/poll", { device_id: "dev_p780_01" }, { nowMs: t0 }),
      env,
      { nowMs: t0 }
    );
    assert.equal(poll.ok, true);

    // 3. Signed `/api/worker/v2/apk/fetch-meta` & `GET /api/worker/v2/apk/download`
    const metaRes = await handleWorkerRequest(
      await signedWorkerReq("POST", "/api/worker/v2/apk/fetch-meta", { job_id: jobRes.job.id }, { nowMs: t0 + 1000 }),
      env,
      { nowMs: t0 + 1000 }
    );
    assert.equal(metaRes.ok, true);
    assert.equal(metaRes.apk_sha256, storedApk.apk_sha256);

    const dlRes = await handleWorkerRequest(
      await signedWorkerReq("GET", metaRes.download_path, null, { nowMs: t0 + 2000 }),
      env,
      { nowMs: t0 + 2000 }
    );
    assert.equal(dlRes.ok, true);
    assert.equal(dlRes.is_binary, true);
    assert.equal(dlRes.apk_sha256, storedApk.apk_sha256);
    assert.deepEqual(dlRes.bytes, apkBytes);

    // Also verify HTTP binary streaming through `worker.fetch` (wall-clock timestamp for worker.fetch)
    const httpDlReq = await signedWorkerReq("GET", metaRes.download_path, null, { nowMs: Date.now() });
    const httpDlResp = await worker.fetch(httpDlReq, env);
    assert.equal(httpDlResp.status, 200);
    assert.equal(httpDlResp.headers.get("X-APK-SHA256"), storedApk.apk_sha256);
    const httpBuf = new Uint8Array(await httpDlResp.arrayBuffer());
    assert.deepEqual(httpBuf, apkBytes);

    // 4. Signed `/api/worker/v2/artifacts/upload` — rejects unredacted & bad SHA-256; accepts valid redacted PNG
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    const pngSha = await sha256BytesHex(pngBytes);
    const pngB64 = Buffer.from(pngBytes).toString("base64");

    const unredacted = await handleWorkerRequest(
      await signedWorkerReq("POST", "/api/worker/v2/artifacts/upload", {
        job_id: jobRes.job.id,
        attempt_no: poll.job.attempt_no,
        fencing_token: poll.job.fencing_token,
        lease_token: poll.job.lease_token,
        kind: "screenshot",
        sha256: pngSha,
        redacted: false,
        content_base64: pngB64,
      }, { nowMs: t0 + 3000 }),
      env,
      { nowMs: t0 + 3000 }
    );
    assert.equal(unredacted.ok, false);
    assert.equal(unredacted.code, "UNREDACTED_ARTIFACT_FORBIDDEN");

    const badHash = await handleWorkerRequest(
      await signedWorkerReq("POST", "/api/worker/v2/artifacts/upload", {
        job_id: jobRes.job.id,
        attempt_no: poll.job.attempt_no,
        fencing_token: poll.job.fencing_token,
        lease_token: poll.job.lease_token,
        kind: "screenshot",
        sha256: "f".repeat(64),
        redacted: true,
        content_base64: pngB64,
      }, { nowMs: t0 + 3500 }),
      env,
      { nowMs: t0 + 3500 }
    );
    assert.equal(badHash.ok, false);
    assert.equal(badHash.code, "ARTIFACT_HASH_MISMATCH");

    const upOk = await handleWorkerRequest(
      await signedWorkerReq("POST", "/api/worker/v2/artifacts/upload", {
        job_id: jobRes.job.id,
        attempt_no: poll.job.attempt_no,
        fencing_token: poll.job.fencing_token,
        lease_token: poll.job.lease_token,
        artifact_id: "art_png_01",
        kind: "screenshot",
        sha256: pngSha,
        redacted: true,
        content_type: "image/png",
        content_base64: pngB64,
        opaque_id: "qa_acct_01",
      }, { nowMs: t0 + 4000 }),
      env,
      { nowMs: t0 + 4000 }
    );
    assert.equal(upOk.ok, true);
    assert.equal(upOk.storage_backend, "r2_object");
    assert.equal(upOk.storage_ref, `r2://gootester-evidence/${jobRes.job.id}/1/art_png_01`);
    assert.equal(upOk.byte_size, pngBytes.byteLength);

    // Verify D1 row stores metadata ONLY (`storage_backend = 'r2_object'`, `r2_object_key`) and R2 holds exact bytes
    const artRow = await d1.prepare("SELECT * FROM qa_artifacts WHERE id = 'art_png_01'").first();
    assert.equal(artRow.storage_backend, "r2_object");
    assert.equal(artRow.r2_object_key, `${jobRes.job.id}/1/art_png_01`);
    assert.equal(artRow.byte_size, pngBytes.byteLength);
    const r2Stored = await r2Bucket.get(artRow.r2_object_key);
    assert.ok(r2Stored);
    assert.deepEqual(new Uint8Array(await r2Stored.arrayBuffer()), pngBytes);

    // Complete job cleanly after R2 artifact upload (verifies `qa_runs` stub upsert doesn't conflict!)
    const manifestSha = await sha256Hex("manifest_after_r2_upload");
    const compAfterR2 = await handleWorkerRequest(
      await signedWorkerReq("POST", "/api/worker/v2/complete", {
        job_id: jobRes.job.id,
        campaign_id: "camp_v12d_1",
        release_id: "rel_v12d_1",
        attempt_no: poll.job.attempt_no,
        fencing_token: poll.job.fencing_token,
        lease_token: poll.job.lease_token,
        outcome: "passed",
        observed_package: "com.customer.highvol",
        observed_version_code: 12,
        manifest_sha256: manifestSha,
        identity_results: [{ opaque_id: "qa_acct_01", lifecycle_state: "completed", session_verified: true }],
        artifacts: [{ kind: "manifest", storage_ref: "r2://gootester-evidence/m2.json", sha256: manifestSha, byte_size: 96, redacted: true }],
        steps: [{ case_id: "smoke", passed: true }],
        metrics: { ram_pss_mb: 104.2, ram_status: "measured", crash_count: 0, crash_status: "measured", anr_count: 0, anr_status: "measured" },
      }, { nowMs: t0 + 5000 }),
      env,
      { nowMs: t0 + 5000 }
    );
    assert.equal(compAfterR2.ok, true);
    assert.equal(compAfterR2.job_status, "succeeded");

    // 5. Enriched Admin V12-C Overview includes full `v12d_engine` telemetry + hot-cache helper
    await d1
      .prepare(
        `INSERT INTO qa_hot_cache_packages (id, device_id, app_package, version_code, apk_sha256, installed_by_daemon, lifecycle_policy, status, hit_count)
         VALUES ('hc_1', 'dev_p780_01', 'com.customer.highvol', 12, ?, 1, 'patrol_hot_cache', 'cached', 7)`
      )
      .bind(storedApk.apk_sha256)
      .run();

    const hcRes = await getAdminV12dHotCacheOverview(env, { device_id: "dev_p780_01" });
    assert.equal(hcRes.ok, true);
    assert.equal(hcRes.active_cached_count, 1);
    assert.equal(hcRes.max_hot_cache_apps, 15);
    assert.ok(hcRes.protected_resident_packages.includes("com.takolingo.app"));

    const overview = await getAdminV12cHardwareOverview(env);
    assert.equal(overview.ok, true);
    assert.equal(overview.counts_toward_human_testers, false);
    assert.equal(overview.v12d_engine.target_device, "TINNO P780");
    assert.equal(overview.v12d_engine.ram_budget.total_ram_mb, 3474.1);
    assert.equal(overview.v12d_engine.ram_budget.max_cached_processes, 8);
    assert.equal(overview.v12d_engine.hot_cache.active_cached_count, 1);
    assert.equal(overview.v12d_engine.hot_cache.max_hot_cache_apps, 15);
    assert.deepEqual(overview.v12d_engine.rotation_profiles.valid_counts, [1, 3, 5, 20]);
    assert.equal(overview.v12d_engine.r2_offload.r2_artifact_count, 1);
    assert.equal(overview.v12d_engine.r2_offload.r2_verified_apk_releases, 1);
    assert.equal(overview.v12d_engine.capacity_estimate.daily_standard_range, "2,040–3,580 apps/day");
  } finally {
    d1.close();
  }
});

test("WP-D4: /heartbeat and /complete sync hot_cache_packages into qa_hot_cache_packages, filter protected packages, and mark evictions", async () => {
  const d1 = createMigratedD1();
  const env = makeEnv(d1);
  try {
    const { customerUser } = await seedFixture(d1, { planTier: "standard" });
    await seedWorkerDeviceWithSecret(d1);
    const t0 = Date.UTC(2026, 4, 3, 14, 0, 0);
    const shaA = await sha256Hex("apk_app_a");
    const shaB = await sha256Hex("apk_app_b");
    const shaC = await sha256Hex("apk_app_c");

    // 1. /heartbeat syncs 2 customer apps and strictly ignores protected resident packages
    const hbRes = await handleWorkerRequest(
      await signedWorkerReq(
        "POST",
        "/api/worker/v2/heartbeat",
        {
          device_id: "dev_p780_01",
          model: "TINNO P780",
          android_ver: "11",
          capabilities: { v12c_capable: true, hot_cache_active_count: 2, hot_cache_max_apps: 15 },
          hot_cache_packages: [
            {
              package_name: "com.customer.highvol",
              version_code: 12,
              apk_sha256: shaA,
              installed_by_daemon: true,
              lifecycle_policy: "patrol_hot_cache",
              hit_count: 4,
              installed_at: "2026-05-03T12:00:00.000Z",
              last_used_at: "2026-05-03T13:55:00.000Z",
            },
            {
              package_name: "com.customer.legacy_lru",
              version_code: 3,
              apk_sha256: shaB,
              installed_by_daemon: true,
              lifecycle_policy: "patrol_hot_cache",
              hit_count: 1,
              installed_at: "2026-05-03T11:00:00.000Z",
              last_used_at: "2026-05-03T11:30:00.000Z",
            },
            // Protected resident packages MUST be ignored and never persisted to qa_hot_cache_packages!
            { package_name: "com.takolingo.app", version_code: 99, apk_sha256: shaC, hit_count: 9 },
            { package_name: "com.android.vending", version_code: 50, apk_sha256: shaC, hit_count: 2 },
          ],
        },
        { nowMs: t0 }
      ),
      env,
      { nowMs: t0 }
    );
    assert.equal(hbRes.ok, true);
    assert.deepEqual(hbRes.hot_cache_sync, {
      synced_count: 2,
      active_cached_count: 2,
      marked_evicted_count: 0,
      skipped_protected_count: 2,
      skipped_invalid_count: 0,
    });

    const hcAfterHb = await getAdminV12dHotCacheOverview(env, { device_id: "dev_p780_01" });
    assert.equal(hcAfterHb.active_cached_count, 2);
    assert.equal(hcAfterHb.evicted_count, 0);
    assert.equal(hcAfterHb.total_cache_hits, 5);
    assert.equal(hcAfterHb.packages.some((p) => p.app_package === "com.takolingo.app"), false);
    assert.equal(hcAfterHb.packages.some((p) => p.app_package === "com.android.vending"), false);

    // 2. Enqueue, poll, and /complete with updated hot-cache snapshot where com.customer.legacy_lru was evicted
    //    and com.customer.newapp was freshly cached
    const jobRes = await createV12cQaJob(env, customerUser, {
      campaign_id: "camp_v12d_1",
      selection_mode: "single_identity",
      identity_id: "qa_acct_01",
      queue_lane: "L1_standard",
      rotation_count: 3,
    });
    assert.equal(jobRes.ok, true);

    const poll = await handleWorkerRequest(
      await signedWorkerReq("POST", "/api/worker/v2/poll", { device_id: "dev_p780_01" }, { nowMs: t0 + 1000 }),
      env,
      { nowMs: t0 + 1000 }
    );
    assert.equal(poll.ok, true);

    const manifestSha = await sha256Hex("manifest_hot_cache_sync_complete");
    const compRes = await handleWorkerRequest(
      await signedWorkerReq(
        "POST",
        "/api/worker/v2/complete",
        {
          job_id: jobRes.job.id,
          campaign_id: "camp_v12d_1",
          release_id: "rel_v12d_1",
          attempt_no: poll.job.attempt_no,
          fencing_token: poll.job.fencing_token,
          lease_token: poll.job.lease_token,
          outcome: "passed",
          observed_package: "com.customer.highvol",
          observed_version_code: 12,
          manifest_sha256: manifestSha,
          identity_results: [{ opaque_id: "qa_acct_01", lifecycle_state: "completed", session_verified: true }],
          artifacts: [
            { kind: "manifest", storage_ref: "r2://gootester-evidence/hc_sync.json", sha256: manifestSha, byte_size: 80, redacted: true },
          ],
          steps: [{ case_id: "smoke", passed: true }],
          metrics: { ram_pss_mb: 112.0, ram_status: "measured", crash_count: 0, crash_status: "measured", anr_count: 0, anr_status: "measured" },
          hot_cache_packages: [
            {
              package_name: "com.customer.highvol",
              version_code: 12,
              apk_sha256: shaA,
              installed_by_daemon: true,
              lifecycle_policy: "patrol_hot_cache",
              hit_count: 5,
              last_used_at: "2026-05-03T14:00:05.000Z",
            },
            {
              package_name: "com.customer.newapp",
              version_code: 7,
              apk_sha256: shaC,
              installed_by_daemon: true,
              lifecycle_policy: "patrol_hot_cache",
              hit_count: 0,
              last_used_at: "2026-05-03T14:00:05.000Z",
            },
          ],
        },
        { nowMs: t0 + 2000 }
      ),
      env,
      { nowMs: t0 + 2000 }
    );
    assert.equal(compRes.ok, true);
    assert.deepEqual(compRes.hot_cache_sync, {
      synced_count: 2,
      active_cached_count: 2,
      marked_evicted_count: 1,
      skipped_protected_count: 0,
      skipped_invalid_count: 0,
    });

    const hcAfterComp = await getAdminV12dHotCacheOverview(env, { device_id: "dev_p780_01" });
    assert.equal(hcAfterComp.active_cached_count, 2);
    assert.equal(hcAfterComp.evicted_count, 1);
    const evictedRow = hcAfterComp.packages.find((p) => p.app_package === "com.customer.legacy_lru");
    assert.ok(evictedRow);
    assert.equal(evictedRow.status, "evicted");
    assert.ok(evictedRow.evicted_at);
    const highvolRow = hcAfterComp.packages.find((p) => p.app_package === "com.customer.highvol");
    assert.equal(highvolRow.hit_count, 5);
    assert.equal(highvolRow.status, "cached");
    const newRow = hcAfterComp.packages.find((p) => p.app_package === "com.customer.newapp");
    assert.equal(newRow.status, "cached");
    assert.equal(newRow.version_code, 7);
  } finally {
    d1.close();
  }
});
