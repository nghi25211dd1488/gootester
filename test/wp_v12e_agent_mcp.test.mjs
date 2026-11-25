/**
 * test/wp_v12e_agent_mcp.test.mjs — GOOtester V12-E Verification Suite
 * --------------------------------------------------------------------
 * Covers:
 * - WP-E1: Migration 0008, Expanded 5 agent:* scopes (backward-compatible with ci:*),
 *          1-Click Device Code Pairing (AES-256-GCM + AAD, atomic one-time consume),
 *          Scoped Agentic REST API v2 (/api/v1/agent/*), Plan Daily Trigger Quotas,
 *          R2 APK upload + P780 enqueue, AI-ready QA diagnostics & strict tenant isolation.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { createMigratedD1 } from "./helpers/local_d1.mjs";
import {
  AGENT_API_KEY_SCOPES,
  ALLOWED_API_KEY_SCOPES,
  CSRF_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  authenticateApiKeyV12,
  createScopedApiKey,
  createSessionForUserV12,
  hasApiKeyScope
} from "../src/lib/auth_security.js";
import {
  AGENT_DAILY_QUOTA_BY_TIER,
  decryptPairingRawKey,
  encryptPairingRawKey
} from "../src/lib/agent_api_v12e.js";
import {
  createInMemoryR2Bucket,
  sha256BytesHex,
  uploadRedactedArtifactToR2
} from "../src/lib/r2_storage_v12d.js";
import { bytesToBase64, sha256Hex } from "../src/lib/crypto_utils.js";
import worker from "../src/worker.js";

const ORIGIN = "http://127.0.0.1:8787";
const TEST_MASTER_KEY = "synthetic_v12e_pairing_and_vault_master_32b";

function makeEnv(d1, extra = {}) {
  return {
    DB: d1,
    APP_ENV: "test",
    QA_VAULT_MASTER_KEY: TEST_MASTER_KEY,
    AGENT_PAIRING_SECRET: TEST_MASTER_KEY,
    WORKER_HMAC_SECRET: TEST_MASTER_KEY,
    QA_ARTIFACTS_BUCKET: createInMemoryR2Bucket(),
    ...extra
  };
}

function makeJsonReq(path, { method = "GET", body = null, headers = {} } = {}) {
  const h = new Headers(headers);
  if (body !== null && !h.has("Content-Type")) {
    h.set("Content-Type", "application/json");
  }
  return new Request(`${ORIGIN}${path}`, {
    method,
    headers: h,
    body: body !== null ? JSON.stringify(body) : undefined
  });
}

async function createCustomerSessionHeaders(env, user) {
  const sess = await createSessionForUserV12(env, user.id, makeJsonReq("/api/auth/login"));
  const csrf = "csrf_v12e_token_abcdef0123456789";
  return {
    Origin: ORIGIN,
    Cookie: `${SESSION_COOKIE_NAME}=${sess.rawToken}; ${CSRF_COOKIE_NAME}=${csrf}`,
    "X-CSRF-Token": csrf
  };
}

async function seedV12eFixtures(d1, { planTier = "standard" } = {}) {
  await d1
    .prepare(
      `INSERT INTO users (id, email, name, auth_provider, email_verified, credits, role)
       VALUES ('usr_v12e_a', 'alice@example.test', 'Alice Dev', 'email', 1, 0, 'customer'),
              ('usr_v12e_b', 'bob@example.test', 'Bob Dev', 'email', 1, 0, 'customer'),
              ('usr_v12e_admin', 'admin@example.test', 'Ops Admin', 'email', 1, 0, 'admin')`
    )
    .run();

  await d1
    .prepare(
      `INSERT INTO campaigns (id, user_id, app_package, app_name, version_name, version_code, plan_tier, payment_status, status, provenance)
       VALUES ('camp_v12e_a', 'usr_v12e_a', 'com.alice.sampleapp', 'Alice Sample', '1.0.0', 10, ?, 'paid', 'active', 'v12_verified'),
              ('camp_v12e_b', 'usr_v12e_b', 'com.bob.otherapp', 'Bob Other', '1.0.0', 1, 'basic', 'paid', 'active', 'v12_verified')`
    )
    .bind(planTier)
    .run();

  await d1
    .prepare(
      `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, plan_tier, status)
       VALUES ('ent_v12e_a', 'camp_v12e_a', 'usr_v12e_a', 'dodo_paid', ?, 'active'),
              ('ent_v12e_b', 'camp_v12e_b', 'usr_v12e_b', 'dodo_paid', 'basic', 'active')`
    )
    .bind(planTier)
    .run();

  await d1
    .prepare(
      `INSERT INTO registered_devices (device_id, label, secret_hash, status, owner_approved, observed_model, observed_android_ver)
       VALUES ('dev_p780_e1', 'TINNO P780 Lab E1', 'hash_p780_e1', 'active', 1, 'TINNO P780', 'Android 11')`
    )
    .run();

  for (let i = 1; i <= 5; i++) {
    const oid = `qa_acct_${String(i).padStart(2, "0")}`;
    await d1
      .prepare(
        `INSERT INTO qa_approved_identities (id, device_id, opaque_id, display_label, status)
         VALUES (?, 'dev_p780_e1', ?, ?, 'enabled')`
      )
      .bind(`qai_e_${i}`, oid, `QA Profile ${i}`)
      .run();
  }

  return {
    userA: { id: "usr_v12e_a", email: "alice@example.test", name: "Alice Dev", role: "customer", email_verified: 1 },
    userB: { id: "usr_v12e_b", email: "bob@example.test", name: "Bob Dev", role: "customer", email_verified: 1 },
    adminUser: { id: "usr_v12e_admin", email: "admin@example.test", name: "Ops Admin", role: "admin", email_verified: 1 }
  };
}

test("WP-E1.1: Expanded 5 agent:* scopes with 100% ci:* backward compatibility & zero admin inheritance", async () => {
  const d1 = createMigratedD1();
  try {
    const env = makeEnv(d1);
    const { userA, adminUser } = await seedV12eFixtures(d1);

    for (const s of AGENT_API_KEY_SCOPES) {
      assert.ok(ALLOWED_API_KEY_SCOPES.includes(s), `Missing expected scope ${s}`);
    }
    assert.equal(hasApiKeyScope(["ci:read"], "agent:campaign:read"), true);
    assert.equal(hasApiKeyScope(["ci:status:read"], "agent:campaign:read"), true);
    assert.equal(hasApiKeyScope(["ci:release"], "agent:release:write"), true);
    assert.equal(hasApiKeyScope(["ci:release:write"], "agent:release:write"), true);
    assert.equal(hasApiKeyScope(["ci:read"], "agent:qa:trigger"), false);
    assert.equal(hasApiKeyScope(["ci:release"], "agent:qa:trigger"), false);

    // Prohibited admin scope still rejected
    const bad = await createScopedApiKey(env, adminUser, { scopes: ["admin:all"] });
    assert.equal(bad.ok, false);
    assert.equal(bad.code, "INVALID_SCOPE");

    // Legacy ci:read key works on /api/v1/agent/whoami (agent:campaign:read)
    const legacyKey = await createScopedApiKey(env, userA, {
      label: "Legacy CI Read",
      scopes: ["ci:read", "ci:release"]
    });
    assert.equal(legacyKey.ok, true);

    const authCompat = await authenticateApiKeyV12(
      makeJsonReq("/api/v1/agent/whoami", { headers: { Authorization: `Bearer ${legacyKey.raw_key}` } }),
      env,
      { requiredScope: "agent:campaign:read" }
    );
    assert.equal(authCompat.ok, true);
    assert.equal(authCompat.apiKey.is_admin, false);

    // Legacy ci:release does NOT grant agent:qa:trigger
    const authMissingTrigger = await authenticateApiKeyV12(
      makeJsonReq("/api/v1/agent/releases/upload-and-run", {
        method: "POST",
        headers: { Authorization: `Bearer ${legacyKey.raw_key}` }
      }),
      env,
      { requiredScopes: ["agent:release:write", "agent:qa:trigger"] }
    );
    assert.equal(authMissingTrigger.ok, false);
    assert.equal(authMissingTrigger.status, 403);
    assert.equal(authMissingTrigger.code, "INSUFFICIENT_SCOPE");
  } finally {
    d1.close();
  }
});

test("WP-E1.2: 1-Click Device Code Pairing with AES-256-GCM AAD, zero plaintext in D1 & atomic one-time consume", async () => {
  const d1 = createMigratedD1();
  try {
    const env = makeEnv(d1);
    const { userA, userB } = await seedV12eFixtures(d1);

    // Direct AES-256-GCM + AAD round-trip & tamper fail-closed
    const sampleHash = await sha256Hex("gt_dc_sample_device_code_for_aad_test");
    const enc = await encryptPairingRawKey(env, "gt_live_synthetic_secret_key_1234567890", sampleHash);
    assert.ok(enc.issued_key_cipher_b64.length > 10);
    assert.ok(enc.issued_key_iv_b64.length >= 16);
    assert.ok(enc.issued_key_tag_b64.length >= 20);
    const dec = await decryptPairingRawKey(env, enc, sampleHash);
    assert.equal(dec, "gt_live_synthetic_secret_key_1234567890");

    // Tampered AAD or tag MUST reject
    await assert.rejects(decryptPairingRawKey(env, enc, "f".repeat(64)));
    await assert.rejects(
      decryptPairingRawKey(env, { ...enc, issued_key_tag_b64: "AAAAAAAAAAAAAAAAAAAAAA==" }, sampleHash)
    );

    // 1. Start pairing
    const startRes = await worker.fetch(
      makeJsonReq("/api/v1/agent/pair/start", {
        method: "POST",
        body: {
          client_name: "Android Studio Gemini",
          requested_scopes: ["agent:campaign:read", "agent:release:write", "agent:qa:trigger"]
        }
      }),
      env
    );
    assert.equal(startRes.status, 201);
    const startJson = await startRes.json();
    assert.equal(startJson.ok, true);
    assert.match(startJson.user_code, /^GT-[A-Z0-9]{4}-[A-Z0-9]{2}$/);
    assert.ok(startJson.device_code.startsWith("gt_dc_"));
    assert.equal(startJson.verification_uri, `/app/integrations?pair_code=${encodeURIComponent(startJson.user_code)}`);
    assert.equal(startJson.expires_in, 600);
    assert.equal(startJson.interval, 5);

    // Verify D1 stores ONLY device_code_hash, NEVER plaintext device_code
    const rawPendingRow = await d1
      .prepare("SELECT * FROM agent_device_pairings WHERE user_code = ?")
      .bind(startJson.user_code)
      .first();
    assert.equal(rawPendingRow.device_code_hash, await sha256Hex(startJson.device_code));
    assert.ok(!JSON.stringify(rawPendingRow).includes(startJson.device_code));

    // 2. Poll before approval -> 202 pending
    const pollPendingRes = await worker.fetch(
      makeJsonReq("/api/v1/agent/pair/poll", {
        method: "POST",
        body: { device_code: startJson.device_code }
      }),
      env
    );
    assert.equal(pollPendingRes.status, 202);
    const pollPendingJson = await pollPendingRes.json();
    assert.equal(pollPendingJson.ok, true);
    assert.equal(pollPendingJson.status, "pending");

    // 3. Cross-tenant campaign approval rejected
    const headersB = await createCustomerSessionHeaders(env, userB);
    const crossApproveRes = await worker.fetch(
      makeJsonReq("/api/app/agent-pair/approve", {
        method: "POST",
        headers: headersB,
        body: { user_code: startJson.user_code, campaign_id: "camp_v12e_a" }
      }),
      env
    );
    assert.equal(crossApproveRes.status, 403);
    const crossApproveJson = await crossApproveRes.json();
    assert.equal(crossApproveJson.error.code, "CAMPAIGN_OWNERSHIP_REQUIRED");

    // 4. Owner approves with campaign scoping
    const headersA = await createCustomerSessionHeaders(env, userA);
    const approveRes = await worker.fetch(
      makeJsonReq("/api/app/agent-pair/approve", {
        method: "POST",
        headers: headersA,
        body: { user_code: startJson.user_code, campaign_id: "camp_v12e_a" }
      }),
      env
    );
    assert.equal(approveRes.status, 200);
    const approveJson = await approveRes.json();
    assert.equal(approveJson.ok, true);
    assert.equal(approveJson.status, "approved");
    assert.equal(approveJson.campaign_id, "camp_v12e_a");
    assert.equal(approveJson.raw_key, undefined, "Approve endpoint must not leak raw_key to browser");

    // Verify encrypted columns exist in D1 & ZERO plaintext gt_live_ in DB
    const rawApprovedRow = await d1
      .prepare("SELECT * FROM agent_device_pairings WHERE user_code = ?")
      .bind(startJson.user_code)
      .first();
    assert.equal(rawApprovedRow.status, "approved");
    assert.ok(rawApprovedRow.issued_key_cipher_b64);
    assert.ok(rawApprovedRow.issued_key_iv_b64);
    assert.ok(rawApprovedRow.issued_key_tag_b64);
    assert.ok(!JSON.stringify(rawApprovedRow).includes("gt_live_"));

    // 5. First poll after approve returns raw_key ONCE and atomically wipes ciphertext
    const pollOkRes = await worker.fetch(
      makeJsonReq("/api/v1/agent/pair/poll", {
        method: "POST",
        body: { device_code: startJson.device_code }
      }),
      env
    );
    assert.equal(pollOkRes.status, 200);
    const pollOkJson = await pollOkRes.json();
    assert.equal(pollOkJson.ok, true);
    assert.equal(pollOkJson.status, "approved");
    assert.ok(pollOkJson.raw_key.startsWith("gt_live_"));
    assert.equal(pollOkJson.campaign_id, "camp_v12e_a");
    assert.deepEqual(pollOkJson.scopes, ["agent:campaign:read", "agent:release:write", "agent:qa:trigger"]);

    const rawConsumedRow = await d1
      .prepare("SELECT * FROM agent_device_pairings WHERE user_code = ?")
      .bind(startJson.user_code)
      .first();
    assert.equal(rawConsumedRow.status, "consumed");
    assert.equal(rawConsumedRow.issued_key_cipher_b64, null);
    assert.equal(rawConsumedRow.issued_key_iv_b64, null);
    assert.equal(rawConsumedRow.issued_key_tag_b64, null);
    assert.ok(rawConsumedRow.consumed_at);

    // 6. Second poll returns 409 PAIRING_ALREADY_CONSUMED
    const pollSecondRes = await worker.fetch(
      makeJsonReq("/api/v1/agent/pair/poll", {
        method: "POST",
        body: { device_code: startJson.device_code }
      }),
      env
    );
    assert.equal(pollSecondRes.status, 409);
    const pollSecondJson = await pollSecondRes.json();
    assert.equal(pollSecondJson.error.code, "PAIRING_ALREADY_CONSUMED");

    // 7. Paired raw_key immediately authenticates GET /api/v1/agent/whoami
    const whoRes = await worker.fetch(
      makeJsonReq("/api/v1/agent/whoami", {
        headers: { Authorization: `Bearer ${pollOkJson.raw_key}` }
      }),
      env
    );
    assert.equal(whoRes.status, 200);
    const whoJson = await whoRes.json();
    assert.equal(whoJson.ok, true);
    assert.equal(whoJson.developer.user_id, "usr_v12e_a");
    assert.equal(whoJson.campaigns.length, 1);
    assert.equal(whoJson.campaigns[0].id, "camp_v12e_a");
    assert.equal(whoJson.p780_hardware_queue.counts_toward_human_testers, false);
  } finally {
    d1.close();
  }
});

test("WP-E1.3: Agentic API v2 bootstrap, encrypted account upsert, R2 APK upload-and-run, daily tier quotas & diagnostics", async () => {
  const d1 = createMigratedD1();
  try {
    const env = makeEnv(d1);
    const { userA, userB } = await seedV12eFixtures(d1, { planTier: "basic" });

    const keyA = await createScopedApiKey(env, userA, {
      label: "Alice Full Agent",
      scopes: [...AGENT_API_KEY_SCOPES]
    });
    const keyB = await createScopedApiKey(env, userB, {
      label: "Bob Read Agent",
      scopes: ["agent:campaign:read"]
    });
    assert.equal(keyA.ok, true);
    assert.equal(keyB.ok, true);

    // 1. Bootstrap a new draft campaign
    const bootRes = await worker.fetch(
      makeJsonReq("/api/v1/agent/campaigns/bootstrap", {
        method: "POST",
        headers: { Authorization: `Bearer ${keyA.raw_key}` },
        body: {
          app_package: "com.alice.newvibeapp",
          app_name: "Alice Vibe App",
          version_code: 2,
          version_name: "0.2.0",
          plan_tier: "standard"
        }
      }),
      env
    );
    assert.equal(bootRes.status, 201);
    const bootJson = await bootRes.json();
    assert.equal(bootJson.ok, true);
    assert.equal(bootJson.campaign.app_package, "com.alice.newvibeapp");
    assert.equal(bootJson.activated, false);
    assert.ok(bootJson.checkout_path.includes("/checkout"));

    // 2. Upsert test accounts (AES-256-GCM encrypted in qa_account_pool; zero plaintext)
    const acctRes = await worker.fetch(
      makeJsonReq("/api/v1/agent/accounts/upsert", {
        method: "POST",
        headers: { Authorization: `Bearer ${keyA.raw_key}` },
        body: {
          campaign_id: "camp_v12e_a",
          login_recipe_mode: "ui_credential_form",
          accounts: [
            {
              opaque_id: "agent_acct_01",
              display_label: "Agent QA User 01",
              username: "qa.agent.01@example.test",
              password: "SyntheticAgentPass!V12E"
            }
          ]
        }
      }),
      env
    );
    assert.equal(acctRes.status, 201);
    const acctJson = await acctRes.json();
    assert.equal(acctJson.ok, true);
    assert.equal(acctJson.upserted_count, 1);
    assert.equal(acctJson.accounts[0].has_encrypted_credentials, true);
    assert.equal(acctJson.counts_toward_human_testers, false);

    const dbAcct = await d1
      .prepare("SELECT * FROM qa_account_pool WHERE campaign_id = 'camp_v12e_a' AND opaque_id = 'agent_acct_01'")
      .first();
    assert.ok(dbAcct.ciphertext_b64);
    assert.ok(!JSON.stringify(dbAcct).includes("SyntheticAgentPass!V12E"));

    // 3. Plan lane check: basic campaign rejects L1_standard (403)
    const laneRejRes = await worker.fetch(
      makeJsonReq("/api/v1/agent/releases/upload-and-run", {
        method: "POST",
        headers: { Authorization: `Bearer ${keyA.raw_key}` },
        body: {
          campaign_id: "camp_v12e_a",
          version_code: 11,
          version_name: "1.1.0",
          queue_lane: "L1_standard"
        }
      }),
      env
    );
    assert.equal(laneRejRes.status, 403);
    assert.equal((await laneRejRes.json()).error.code, "AGENT_LANE_EXCEEDS_PLAN_TIER");

    // 4. SHA-256 mismatch rejected fail-closed
    const apkBytes = new TextEncoder().encode("PK\x03\x04SYNTHETIC_APK_PAYLOAD_V12E");
    const apkSha = await sha256BytesHex(apkBytes);
    const apkB64 = bytesToBase64(apkBytes);

    const badShaRes = await worker.fetch(
      makeJsonReq("/api/v1/agent/releases/upload-and-run", {
        method: "POST",
        headers: { Authorization: `Bearer ${keyA.raw_key}` },
        body: {
          campaign_id: "camp_v12e_a",
          version_code: 11,
          version_name: "1.1.0",
          apk_base64: apkB64,
          apk_sha256: "0".repeat(64),
          queue_lane: "L0_express"
        }
      }),
      env
    );
    assert.equal(badShaRes.status, 422);
    assert.equal((await badShaRes.json()).error.code, "APK_SHA256_MISMATCH");

    // 5. Valid upload-and-run stores APK in R2, enqueues L0_express job & enforces basic daily quota (5/day)
    let firstJobId = null;
    for (let i = 1; i <= AGENT_DAILY_QUOTA_BY_TIER.basic.daily_limit; i++) {
      const upRes = await worker.fetch(
        makeJsonReq("/api/v1/agent/releases/upload-and-run", {
          method: "POST",
          headers: { Authorization: `Bearer ${keyA.raw_key}` },
          body: {
            campaign_id: "camp_v12e_a",
            version_code: 10 + i,
            version_name: `1.${i}.0`,
            apk_base64: apkB64,
            apk_sha256: apkSha,
            queue_lane: "L0_express",
            rotation_count: 1
          }
        }),
        env
      );
      assert.equal(upRes.status, 201);
      const upJson = await upRes.json();
      assert.equal(upJson.ok, true);
      assert.equal(upJson.release.apk_sha256, apkSha);
      assert.ok(upJson.release.apk_r2_key.endsWith(".apk"));
      assert.equal(upJson.job.queue_lane, "L0_express");
      assert.equal(upJson.job.counts_toward_human_testers, false);
      assert.equal(upJson.quota.used_count, i);
      assert.equal(upJson.quota.daily_limit, 5);
      if (i === 1) firstJobId = upJson.job.id;
    }

    // 6th trigger on same UTC day returns 429 AGENT_DAILY_QUOTA_EXCEEDED
    const quotaExhaustedRes = await worker.fetch(
      makeJsonReq("/api/v1/agent/releases/upload-and-run", {
        method: "POST",
        headers: { Authorization: `Bearer ${keyA.raw_key}` },
        body: {
          campaign_id: "camp_v12e_a",
          version_code: 99,
          version_name: "1.99.0",
          queue_lane: "L0_express"
        }
      }),
      env
    );
    assert.equal(quotaExhaustedRes.status, 429);
    assert.equal((await quotaExhaustedRes.json()).error.code, "AGENT_DAILY_QUOTA_EXCEEDED");

    // 6. Seed measured run + case + R2 crash log artifact & verify AI-ready diagnostics
    const jobRow = await d1.prepare("SELECT * FROM qa_jobs WHERE id = ?").bind(firstJobId).first();
    await d1
      .prepare(
        `INSERT INTO qa_runs (
           id, job_id, attempt_no, campaign_id, release_id, device_id,
           observed_package, observed_version_code, observed_version_name,
           outcome, evidence_status, ram_pss_mb, ram_status, jank_pct, jank_status,
           crash_count, crash_status, anr_count, anr_status
         ) VALUES ('run_e1_1', ?, 1, 'camp_v12e_a', ?, 'dev_p780_e1',
                   'com.alice.sampleapp', 11, '1.1.0',
                   'failed', 'verified', 142.5, 'measured', 2.4, 'measured',
                   1, 'measured', 0, 'measured')`
      )
      .bind(firstJobId, jobRow.release_id)
      .run();

    await d1
      .prepare(
        `INSERT INTO qa_attempt_identities (id, job_id, attempt_no, opaque_id, sequence_no, lifecycle_state, session_verified)
         VALUES ('aid_e1_1', ?, 1, 'qa_acct_01', 1, 'failed', 1)`
      )
      .bind(firstJobId)
      .run();

    await d1
      .prepare(
        `INSERT INTO qa_case_results (id, attempt_identity_id, job_id, attempt_no, case_id, severity, outcome, expected_summary, actual_summary, duration_ms, metrics_json)
         VALUES ('qcr_e1_1', 'aid_e1_1', ?, 1, 'cold_launch_home', 'blocker', 'app_crash',
                 'App renders home screen', 'NullPointerException in MainActivity', 1420,
                 '{"session_leak_delta_mb": 34.5, "cold_start_ms": 880}')`
      )
      .bind(firstJobId)
      .run();

    const crashLogText =
      "FATAL EXCEPTION: main\njava.lang.NullPointerException: Attempt to invoke virtual method on null\n    at com.alice.sampleapp.MainActivity.onCreate(MainActivity.kt:42)\n";
    const crashSha = await sha256BytesHex(new TextEncoder().encode(crashLogText));
    const artRes = await uploadRedactedArtifactToR2(
      env,
      jobRow,
      { device_id: "dev_p780_e1" },
      {
        attempt_no: 1,
        kind: "crash_log",
        redacted: true,
        sha256: crashSha,
        content_text: crashLogText,
        case_id: "cold_launch_home",
        opaque_id: "qa_acct_01"
      }
    );
    assert.equal(artRes.ok, true);

    const diagRes = await worker.fetch(
      makeJsonReq(`/api/v1/agent/qa-jobs/${firstJobId}/diagnostics`, {
        headers: { Authorization: `Bearer ${keyA.raw_key}` }
      }),
      env
    );
    assert.equal(diagRes.status, 200);
    const diagJson = await diagRes.json();
    assert.equal(diagJson.ok, true);
    assert.equal(diagJson.counts_toward_human_testers, false);
    assert.equal(diagJson.ram_pss_mb, 142.5);
    assert.equal(diagJson.session_leak_delta_mb, 34.5);
    assert.equal(diagJson.jank_pct, 2.4);
    assert.equal(diagJson.crash_count, 1);
    assert.ok(diagJson.crash_stacktraces.some((l) => l.includes("MainActivity.kt:42")));
    assert.ok(diagJson.file_references.includes("MainActivity.kt:42"));
    assert.equal(diagJson.artifacts.length, 1);
    assert.equal(diagJson.artifacts[0].sha256, crashSha);
    assert.ok(diagJson.ai_fix_hints.length >= 2);

    // Cross-tenant diagnostics read MUST be denied (403)
    const crossDiagRes = await worker.fetch(
      makeJsonReq(`/api/v1/agent/qa-jobs/${firstJobId}/diagnostics`, {
        headers: { Authorization: `Bearer ${keyB.raw_key}` }
      }),
      env
    );
    assert.equal(crossDiagRes.status, 403);
  } finally {
    d1.close();
  }
});
