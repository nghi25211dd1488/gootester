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
import { PassThrough } from "node:stream";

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
import { forwardMcpLine, runStdioProxy } from "../scripts/gootester-mcp-stdio.mjs";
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

test("WP-E2.1: Native HTTP MCP Server (/api/mcp) handshake, 10 tools, 3 prompts, scope & tenant isolation", async () => {
  const d1 = createMigratedD1();
  try {
    const env = makeEnv(d1, {
      __TEST_FETCH: async (url) => {
        if (String(url).startsWith("https://play.google.com/apps/testing/")) {
          return new Response("<html>Play Closed Track Testing Opt-In</html>", { status: 200 });
        }
        return new Response("not found", { status: 404 });
      }
    });
    const { userA, userB } = await seedV12eFixtures(d1, { planTier: "standard" });

    // Seed one human feedback item for gootester_list_feedback_and_bugs
    await d1
      .prepare(
        `INSERT INTO v12b_tester_feedback (id, campaign_id, participant_alias, severity, category, body, status, observed_at)
         VALUES ('fb_e2_1', 'camp_v12e_a', 'Tester-01', 'major', 'crash', 'Crash on settings tap on Android 11', 'open', datetime('now'))`
      )
      .run();

    const fullKeyA = await createScopedApiKey(env, userA, {
      label: "Alice MCP Full",
      scopes: [...AGENT_API_KEY_SCOPES]
    });
    const readOnlyKeyA = await createScopedApiKey(env, userA, {
      label: "Alice MCP ReadOnly",
      scopes: ["agent:campaign:read"]
    });
    const fullKeyB = await createScopedApiKey(env, userB, {
      label: "Bob MCP Full",
      scopes: [...AGENT_API_KEY_SCOPES]
    });

    const mcpPost = (rawKey, payload) =>
      worker.fetch(
        makeJsonReq("/api/mcp", {
          method: "POST",
          headers: rawKey ? { Authorization: `Bearer ${rawKey}` } : {},
          body: payload
        }),
        env
      );

    // 1. Unauthenticated rejected (401)
    const noAuth = await mcpPost(null, { jsonrpc: "2.0", id: 1, method: "initialize" });
    assert.equal(noAuth.status, 401);

    // 2. initialize, notifications/initialized, ping
    const initRes = await mcpPost(fullKeyA.raw_key, { jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
    assert.equal(initRes.status, 200);
    const initJson = await initRes.json();
    assert.equal(initJson.jsonrpc, "2.0");
    assert.equal(initJson.id, 1);
    assert.equal(initJson.result.protocolVersion, "2024-11-05");
    assert.deepEqual(initJson.result.serverInfo, { name: "gootester-mcp", version: "12.5.0" });
    assert.deepEqual(initJson.result.capabilities, { tools: {}, prompts: {} });

    const notifRes = await mcpPost(fullKeyA.raw_key, { jsonrpc: "2.0", method: "notifications/initialized" });
    assert.equal(notifRes.status, 202);

    const pingRes = await mcpPost(fullKeyA.raw_key, { jsonrpc: "2.0", id: 2, method: "ping" });
    assert.equal(pingRes.status, 200);
    assert.deepEqual((await pingRes.json()).result, {});

    // 3. tools/list returns all 10 tools
    const toolsListRes = await mcpPost(fullKeyA.raw_key, { jsonrpc: "2.0", id: 3, method: "tools/list" });
    const toolsList = (await toolsListRes.json()).result.tools;
    const expectedTools = [
      "gootester_whoami_and_quota",
      "gootester_bootstrap_campaign",
      "gootester_get_qa_hook_snippet",
      "gootester_upsert_test_accounts",
      "gootester_upload_release_and_run_p780",
      "gootester_get_p780_run_diagnostics",
      "gootester_check_play_setup",
      "gootester_list_feedback_and_bugs",
      "gootester_get_14day_progress",
      "gootester_compose_production_packet",
      "gootester_sync_play_closed_track",
      "gootester_subscribe_webhook"
    ];
    assert.deepEqual(
      toolsList.map((t) => t.name),
      expectedTools
    );

    // 4. prompts/list & prompts/get for all 4 prompts
    const promptsListRes = await mcpPost(fullKeyA.raw_key, { jsonrpc: "2.0", id: 4, method: "prompts/list" });
    const promptsList = (await promptsListRes.json()).result.prompts;
    assert.deepEqual(
      promptsList.map((p) => p.name),
      ["gootester-preflight", "gootester-add-qa-hook", "gootester-fix-feedback", "gootester-autopilot"]
    );
    for (const pName of ["gootester-preflight", "gootester-add-qa-hook", "gootester-fix-feedback"]) {
      const pGetRes = await mcpPost(fullKeyA.raw_key, {
        jsonrpc: "2.0",
        id: `p_${pName}`,
        method: "prompts/get",
        params: { name: pName, arguments: { campaign_id: "camp_v12e_a", app_package: "com.alice.sampleapp" } }
      });
      const pGetJson = await pGetRes.json();
      assert.ok(Array.isArray(pGetJson.result.messages) && pGetJson.result.messages.length >= 1);
      assert.ok(pGetJson.result.messages[0].content.text.length > 30);
    }

    // 5. Execute all 10 tools via tools/call
    const callTool = async (rawKey, name, args = {}) => {
      const r = await mcpPost(rawKey, {
        jsonrpc: "2.0",
        id: `call_${name}`,
        method: "tools/call",
        params: { name, arguments: args }
      });
      assert.equal(r.status, 200);
      return (await r.json()).result;
    };

    const r1 = await callTool(fullKeyA.raw_key, "gootester_whoami_and_quota", {});
    assert.equal(r1.isError, false);
    assert.equal(r1.structuredContent.developer.user_id, "usr_v12e_a");
    assert.equal(r1.structuredContent.p780_hardware_queue.counts_toward_human_testers, false);

    const r2 = await callTool(fullKeyA.raw_key, "gootester_bootstrap_campaign", {
      app_package: "com.alice.mcpapp",
      app_name: "Alice MCP App",
      version_code: 3,
      version_name: "0.3.0",
      plan_tier: "standard"
    });
    assert.equal(r2.isError, false);
    assert.equal(r2.structuredContent.campaign.app_package, "com.alice.mcpapp");

    const r3 = await callTool(fullKeyA.raw_key, "gootester_get_qa_hook_snippet", {
      framework: "kotlin_compose",
      app_package: "com.alice.sampleapp"
    });
    assert.equal(r3.isError, false);
    assert.ok(r3.structuredContent.code.includes("gootester_qa_identity"));
    assert.ok(r3.structuredContent.code.includes("qa_identity:"));

    const r4 = await callTool(fullKeyA.raw_key, "gootester_upsert_test_accounts", {
      campaign_id: "camp_v12e_a",
      login_recipe_mode: "ui_credential_form",
      accounts: [{ opaque_id: "mcp_acct_01", username: "qa@example.test", password: "SuperSecretPassword123!" }]
    });
    assert.equal(r4.isError, false);
    assert.equal(r4.structuredContent.upserted_count, 1);
    assert.ok(!JSON.stringify(r4).includes("SuperSecretPassword123!"), "MCP output must never leak plaintext password");

    const apkBytes = new TextEncoder().encode("PK\x03\x04MCP_SYNTHETIC_APK");
    const apkSha = await sha256BytesHex(apkBytes);
    const r5 = await callTool(fullKeyA.raw_key, "gootester_upload_release_and_run_p780", {
      campaign_id: "camp_v12e_a",
      version_code: 12,
      version_name: "1.2.0",
      apk_sha256: apkSha,
      apk_base64_or_r2_token: bytesToBase64(apkBytes),
      queue_lane: "L0_express",
      rotation_count: 1
    });
    assert.equal(r5.isError, false);
    assert.equal(r5.structuredContent.counts_toward_human_testers, false);
    const mcpJobId = r5.structuredContent.job.id;

    const r6 = await callTool(fullKeyA.raw_key, "gootester_get_p780_run_diagnostics", { job_id: mcpJobId });
    assert.equal(r6.isError, false);
    assert.equal(r6.structuredContent.job_id, mcpJobId);
    assert.equal(r6.structuredContent.counts_toward_human_testers, false);

    const r7 = await callTool(fullKeyA.raw_key, "gootester_check_play_setup", { campaign_id: "camp_v12e_a" });
    assert.equal(r7.isError, false);
    assert.equal(r7.structuredContent.google_group_to_add, "gootester-community@googlegroups.com");

    const r8 = await callTool(fullKeyA.raw_key, "gootester_list_feedback_and_bugs", {
      campaign_id: "camp_v12e_a",
      unresolved_only: true
    });
    assert.equal(r8.isError, false);
    assert.equal(r8.structuredContent.human_tester_feedback.length, 1);

    const r9 = await callTool(fullKeyA.raw_key, "gootester_get_14day_progress", { campaign_id: "camp_v12e_a" });
    assert.equal(r9.isError, false);
    assert.equal(r9.structuredContent.production_approval_guaranteed, false);
    assert.equal(r9.structuredContent.automated_runs_count_as_human_testers, false);

    const r10 = await callTool(fullKeyA.raw_key, "gootester_compose_production_packet", { campaign_id: "camp_v12e_a" });
    assert.equal(r10.isError, false);
    assert.ok(r10.structuredContent.answers.recruitment_and_tester_profile.includes("com.alice.sampleapp"));

    // 6. Per-tool scope enforcement & cross-tenant denial
    const scopeDenied = await callTool(readOnlyKeyA.raw_key, "gootester_compose_production_packet", {
      campaign_id: "camp_v12e_a"
    });
    assert.equal(scopeDenied.isError, true);
    assert.equal(scopeDenied.structuredContent.error_code, "INSUFFICIENT_SCOPE");

    const crossTenantDenied = await callTool(fullKeyB.raw_key, "gootester_get_p780_run_diagnostics", {
      job_id: mcpJobId
    });
    assert.equal(crossTenantDenied.isError, true);
    assert.equal(crossTenantDenied.structuredContent.error_code, "FORBIDDEN");
  } finally {
    d1.close();
  }
});

test("WP-E2.2: Local Stdio MCP Bridge (scripts/gootester-mcp-stdio.mjs) proxies JSON-RPC over stdin/stdout", async () => {
  const d1 = createMigratedD1();
  try {
    const env = makeEnv(d1);
    const { userA } = await seedV12eFixtures(d1);
    const keyA = await createScopedApiKey(env, userA, {
      label: "Stdio Bridge Key",
      scopes: [...AGENT_API_KEY_SCOPES]
    });

    const mockFetch = async (url, init) => {
      assert.equal(url, `${ORIGIN}/api/mcp`);
      return worker.fetch(new Request(url, init), env);
    };

    // Missing key produces clean JSON-RPC error
    const missingKeyLine = await forwardMcpLine(JSON.stringify({ jsonrpc: "2.0", id: 99, method: "initialize" }), {
      apiUrl: ORIGIN,
      apiKey: "",
      fetchFn: mockFetch
    });
    assert.equal(JSON.parse(missingKeyLine).error.code, -32001);

    // Pipe multiple JSON-RPC lines through PassThrough stdin/stdout streams
    const stdinStream = new PassThrough();
    const stdoutStream = new PassThrough();
    const stderrStream = new PassThrough();
    let stdoutBuf = "";
    stdoutStream.on("data", (chunk) => {
      stdoutBuf += chunk.toString("utf8");
    });

    const proxyPromise = runStdioProxy({
      input: stdinStream,
      output: stdoutStream,
      errorOutput: stderrStream,
      apiUrl: ORIGIN,
      apiKey: keyA.raw_key,
      fetchFn: mockFetch
    });

    stdinStream.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" })}\n`);
    stdinStream.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
    stdinStream.write(`${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" })}\n`);
    stdinStream.end();

    await proxyPromise;

    const outLines = stdoutBuf.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
    assert.equal(outLines.length, 2, "Notification (202) should emit no stdout line; 2 requests -> 2 responses");
    assert.equal(outLines[0].id, 1);
    assert.equal(outLines[0].result.serverInfo.name, "gootester-mcp");
    assert.equal(outLines[1].id, 2);
    assert.equal(outLines[1].result.tools.length, 12);
  } finally {
    d1.close();
  }
});

test("WP-E3.1: Android Studio IDE Bundle (/api/v1/agent/ide-bundle & /api/app/campaigns/:id/ide-bundle)", async () => {
  const d1 = createMigratedD1();
  try {
    const env = makeEnv(d1);
    const { userA, userB } = await seedV12eFixtures(d1, { planTier: "standard" });

    const keyA = await createScopedApiKey(env, userA, {
      label: "Alice IDE Key",
      scopes: ["agent:campaign:read"]
    });
    const headersA = await createCustomerSessionHeaders(env, userA);
    const headersB = await createCustomerSessionHeaders(env, userB);

    // 1. Agent API key fetch
    const agentRes = await worker.fetch(
      makeJsonReq("/api/v1/agent/ide-bundle?campaign_id=camp_v12e_a&framework=flutter", {
        headers: { Authorization: `Bearer ${keyA.raw_key}` }
      }),
      env
    );
    assert.equal(agentRes.status, 200);
    const agentJson = await agentRes.json();
    assert.equal(agentJson.ok, true);
    assert.equal(agentJson.campaign_id, "camp_v12e_a");
    assert.equal(agentJson.app_package, "com.alice.sampleapp");
    assert.equal(agentJson.counts_toward_human_testers, false);

    // Check gradle/gootester.gradle.kts
    const gradleKts = agentJson.files["gradle/gootester.gradle.kts"];
    assert.ok(gradleKts.includes('tasks.register("gootesterStatus")'));
    assert.ok(gradleKts.includes('tasks.register("gootesterSyncRelease")'));
    assert.ok(gradleKts.includes('tasks.register("gootesterVerifyOnP780")'));
    assert.ok(gradleKts.includes("SHA-256"));
    assert.ok(gradleKts.includes("/api/v1/agent/releases/upload-binary"));
    assert.ok(!gradleKts.includes("Base64.getEncoder()"), "Gradle streaming upload must not Base64-encode APKs");
    assert.ok(gradleKts.includes("/api/v1/agent/qa-jobs/"));
    assert.ok(!gradleKts.includes(keyA.raw_key), "Gradle script must never embed plaintext API key");

    // Check Android Studio Run Configuration XML
    const runXml = agentJson.files[".idea/runConfigurations/GOOtester_Physical_P780.xml"];
    assert.ok(runXml.includes('name="GOOtester: Verify on Physical P780"'));
    assert.ok(runXml.includes('type="GradleRunConfiguration"'));
    assert.ok(runXml.includes("gootesterVerifyOnP780"));

    // Check .mcp.json parses as valid JSON with both HTTP and stdio
    const mcpParsed = JSON.parse(agentJson.files[".mcp.json"]);
    assert.equal(mcpParsed.mcpServers["gootester-http"].url, `${ORIGIN}/api/mcp`);
    assert.equal(mcpParsed.mcpServers["gootester-stdio"].command, "node");
    assert.deepEqual(mcpParsed.mcpServers["gootester-stdio"].args, ["scripts/gootester-mcp-stdio.mjs"]);

    // Check .gemini/GOOTESTER_AGENT_GUIDE.md & all 4 QA hook snippets
    const guide = agentJson.files[".gemini/GOOTESTER_AGENT_GUIDE.md"];
    assert.ok(guide.includes("com.alice.sampleapp"));
    assert.ok(guide.includes("counts_toward_human_testers = false"));
    for (const fw of ["kotlin_compose", "android_views", "flutter", "react_native"]) {
      assert.ok(agentJson.qa_hook_snippets[fw].code.includes("gootester_qa_identity"));
      assert.ok(agentJson.qa_hook_snippets[fw].code.includes("qa_identity:"));
    }
    assert.equal(agentJson.selected_qa_hook.framework, "flutter");

    // 2. Customer session fetch succeeds for owner & denies cross-tenant
    const custRes = await worker.fetch(
      makeJsonReq("/api/app/campaigns/camp_v12e_a/ide-bundle", { headers: headersA }),
      env
    );
    assert.equal(custRes.status, 200);
    assert.equal((await custRes.json()).campaign_id, "camp_v12e_a");

    const crossCustRes = await worker.fetch(
      makeJsonReq("/api/app/campaigns/camp_v12e_a/ide-bundle", { headers: headersB }),
      env
    );
    assert.equal(crossCustRes.status, 404);
  } finally {
    d1.close();
  }
});

test("WP-E3.2: Google Play Production Access Questionnaire Composer (Customer, Agent & MCP + INV-01 truthfulness)", async () => {
  const d1 = createMigratedD1();
  try {
    const env = makeEnv(d1);
    const { userA, userB } = await seedV12eFixtures(d1, { planTier: "standard" });

    // Seed real releases, feedback, service window, and verified P780 run on camp_v12e_a
    await d1
      .prepare(
        `INSERT INTO app_releases (id, campaign_id, app_package, version_name, version_code, source_origin)
         VALUES ('rel_e3_1', 'camp_v12e_a', 'com.alice.sampleapp', '1.0.0', 10, 'agent_api_v12e'),
                ('rel_e3_2', 'camp_v12e_a', 'com.alice.sampleapp', '1.1.0', 11, 'agent_api_v12e')`
      )
      .run();

    await d1
      .prepare(
        `INSERT INTO v12b_tester_feedback (id, campaign_id, release_id, participant_alias, severity, category, body, status, customer_note)
         VALUES ('fb_e3_1', 'camp_v12e_a', 'rel_e3_1', 'Tester-01', 'major', 'bug', 'Dark mode button contrast too low', 'resolved', 'Fixed contrast in v1.1.0')`
      )
      .run();

    await d1
      .prepare(
        `INSERT INTO qa_jobs (id, campaign_id, release_id, app_package, status, aggregate_outcome, queue_lane, rotation_count)
         VALUES ('job_e3_1', 'camp_v12e_a', 'rel_e3_2', 'com.alice.sampleapp', 'succeeded', 'complete', 'L0_express', 1)`
      )
      .run();

    await d1
      .prepare(
        `INSERT INTO qa_runs (
           id, job_id, attempt_no, campaign_id, release_id, device_id,
           observed_package, observed_version_code, observed_version_name,
           outcome, evidence_status, ram_pss_mb, ram_status, jank_pct, jank_status,
           crash_count, crash_status, anr_count, anr_status
         ) VALUES ('run_e3_1', 'job_e3_1', 1, 'camp_v12e_a', 'rel_e3_2', 'dev_p780_e1',
                   'com.alice.sampleapp', 11, '1.1.0',
                   'passed', 'verified', 118.4, 'measured', 1.2, 'measured',
                   0, 'measured', 0, 'measured')`
      )
      .run();

    const headersA = await createCustomerSessionHeaders(env, userA);
    const headersB = await createCustomerSessionHeaders(env, userB);
    const exportKeyA = await createScopedApiKey(env, userA, {
      label: "Alice Export Key",
      scopes: ["agent:packet:export"]
    });
    const readOnlyKeyA = await createScopedApiKey(env, userA, {
      label: "Alice ReadOnly Key",
      scopes: ["agent:campaign:read"]
    });

    // 1. Customer session endpoint returns 4 structured answers backed by real D1 rows
    const custRes = await worker.fetch(
      makeJsonReq("/api/app/campaigns/camp_v12e_a/production-answers", { headers: headersA }),
      env
    );
    assert.equal(custRes.status, 200);
    const custJson = await custRes.json();
    assert.equal(custJson.ok, true);
    assert.equal(custJson.provenance.counts_toward_human_testers, false);
    assert.equal(custJson.provenance.production_approval_guaranteed, false);
    assert.equal(custJson.p780_hardware_summary.counts_toward_human_testers, false);
    assert.equal(custJson.p780_hardware_summary.avg_ram_pss_mb, 118.4);
    assert.equal(custJson.p780_hardware_summary.avg_jank_pct, 1.2);
    assert.equal(custJson.p780_hardware_summary.total_measured_crashes, 0);
    assert.equal(custJson.p780_hardware_summary.total_measured_anrs, 0);
    assert.equal(custJson.sections.length, 4);
    assert.ok(custJson.answers.recruitment_and_tester_profile.includes("com.alice.sampleapp"));
    assert.ok(custJson.answers.engagement_and_testing_methodology.includes("v1.1.0 (versionCode 11)"));
    assert.ok(custJson.answers.feedback_collected_and_iterations_shipped.includes("Dark mode button contrast too low"));
    assert.ok(custJson.answers.production_readiness_and_hardware_stability.includes("118.4 MB"));
    assert.ok(custJson.answers.production_readiness_and_hardware_stability.includes("counted separately from real human testers"));

    // 2. Agent endpoint enforces `agent:packet:export` scope
    const deniedScopeRes = await worker.fetch(
      makeJsonReq("/api/v1/agent/campaigns/camp_v12e_a/production-answers", {
        headers: { Authorization: `Bearer ${readOnlyKeyA.raw_key}` }
      }),
      env
    );
    assert.equal(deniedScopeRes.status, 403);
    assert.equal((await deniedScopeRes.json()).error.code, "INSUFFICIENT_SCOPE");

    const agentRes = await worker.fetch(
      makeJsonReq("/api/v1/agent/campaigns/camp_v12e_a/production-answers", {
        headers: { Authorization: `Bearer ${exportKeyA.raw_key}` }
      }),
      env
    );
    assert.equal(agentRes.status, 200);
    const agentJson = await agentRes.json();
    assert.equal(agentJson.sections.length, 4);

    // 3. MCP tool gootester_compose_production_packet delegates to the same real composer
    const mcpRes = await worker.fetch(
      makeJsonReq("/api/mcp", {
        method: "POST",
        headers: { Authorization: `Bearer ${exportKeyA.raw_key}` },
        body: {
          jsonrpc: "2.0",
          id: "e3_mcp_prod",
          method: "tools/call",
          params: { name: "gootester_compose_production_packet", arguments: { campaign_id: "camp_v12e_a" } }
        }
      }),
      env
    );
    assert.equal(mcpRes.status, 200);
    const mcpJson = await mcpRes.json();
    assert.equal(mcpJson.result.isError, false);
    assert.equal(mcpJson.result.structuredContent.p780_hardware_summary.avg_ram_pss_mb, 118.4);

    // 4. Untouched campaign (camp_v12e_b) preserves null unmeasured metrics (INV-01 — zero fabrication!)
    const bobRes = await worker.fetch(
      makeJsonReq("/api/app/campaigns/camp_v12e_b/production-answers", { headers: headersB }),
      env
    );
    assert.equal(bobRes.status, 200);
    const bobJson = await bobRes.json();
    assert.equal(bobJson.p780_hardware_summary.avg_ram_pss_mb, null);
    assert.equal(bobJson.p780_hardware_summary.total_measured_crashes, null);
    assert.ok(bobJson.answers.production_readiness_and_hardware_stability.includes("not_measured"));
    assert.ok(bobJson.missing_evidence_warnings.length >= 2);
  } finally {
    d1.close();
  }
});
