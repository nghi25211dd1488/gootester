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
import { createV12cQaJob } from "../src/lib/hardware_v12c.js";

const TEST_VAULT_SECRET = "synthetic_v12d_vault_master_key_32bytes_ok";

function makeEnv(d1) {
  return {
    DB: d1,
    QA_VAULT_MASTER_KEY: TEST_VAULT_SECRET,
    WORKER_HMAC_SECRET: "synthetic_worker_hmac_fallback_32bytes",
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
