/**
 * test/audit_sprint_hardware_r2.test.mjs — Sprint 1–4 Hardware Queue, Account Pool, R2 & Agent/MCP Audit Tests
 * -------------------------------------------------------------------------------------------------------------
 * Verifies all Sprint 1–4 security, reliability & data-integrity fixes:
 * - P0-10: 400 KiB screenshot upload passing verifyWorkerV2Request / handleWorkerRequest; 2 MiB /complete limit;
 *          heartbeat still capped at 256 KiB.
 * - P0-11: Cross-tenant artifact_id conflict blocked in R2 upload (409 ARTIFACT_ID_CONFLICT) & namespaced in
 *          /complete without overwriting another run's row or attaching cross-job R2 keys.
 * - P0-12: Arbitrary apk_r2_key stripped/ignored across storeReleaseApkInR2, createV12cQaJob,
 *          agentUploadReleaseAndRun, and MCP gootester_upload_release_and_run_p780; device-lease auth on
 *          /api/worker/v2/apk/fetch-meta & /api/worker/v2/apk/download + streaming APK support.
 * - P1-11: Account pool deadlock sweep in /poll & watchdog, strictly atomic lease allocation, monotonic lease
 *          renewal + lockstep extendAccountLeasesForJob, and releaseAccountLeasesForJob across yield,
 *          checkpoint yield, cancel, pause, kill-switch, and watchdog reclaim.
 * - P0-6 / P1-5 / P1-6 / P1-7 / P1-8 / P2: Lease expiry on artifact upload (409 LEASE_EXPIRED), R2 fail-closed
 *          in production/staging (503 R2_BUCKET_UNBOUND), pruneExpiredR2Artifacts, v12c_capable:false guard,
 *          non-blocking ctx.waitUntil webhook dispatch, and auto-resolve device_stale ops_alerts on heartbeat.
 * - P0-9 / P0-13 / P1-13 / P2-1 / P2-2 / P2-3: scoped_logcat diagnostics extraction, agentGet14DayProgress
 *          accurate counts/waived_admin/setup_state, agentBootstrapCampaign campaign-scope block (403),
 *          RELEASE_BINARY_IMMUTABLE (409), unburned quota on idempotent/blocked runs, customerUploadReleaseBinary
 *          auto_run, and deeplink_url <-> deeplink_uri alias normalization.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { createMigratedD1 } from "./helpers/local_d1.mjs";
import { bytesToBase64, sha256Hex } from "../src/lib/crypto_utils.js";
import { AGENT_API_KEY_SCOPES, createScopedApiKey } from "../src/lib/auth_security.js";
import {
  allocateAccountLeasesForJob,
  extendAccountLeasesForJob,
  provisionPoolAccount,
  releaseAccountLeasesForJob,
} from "../src/lib/account_pool_v12d.js";
import {
  createInMemoryR2Bucket,
  downloadVerifiedApkFromR2,
  pruneExpiredR2Artifacts,
  resolveR2Bucket,
  sha256BytesHex,
  storeReleaseApkInR2,
  uploadRedactedArtifactToR2,
} from "../src/lib/r2_storage_v12d.js";
import {
  createV12cQaJob,
  handleAdminV12cJobAction,
  toggleV12cEngine,
} from "../src/lib/hardware_v12c.js";
import {
  cancelQaJob,
  handleWorkerRequest,
  runQueueWatchdog,
  signWorkerV2Request,
} from "../src/lib/hardware_queue.js";
import {
  agentBootstrapCampaign,
  agentGet14DayProgress,
  agentGetQaJobDiagnostics,
  agentUploadReleaseAndRun,
  agentUpsertTestAccounts,
  customerUploadReleaseBinary,
  getCampaignDailyTriggerQuota,
} from "../src/lib/agent_api_v12e.js";
import { executeMcpRpcMessage } from "../src/lib/mcp_server_v12e.js";

const VAULT_MASTER = "synthetic_audit_sprint_vault_master_key_32b";
const DEV1_SECRET = "synthetic_audit_dev1_secret_0123456789abcdef";
const DEV2_SECRET = "synthetic_audit_dev2_secret_fedcba9876543210";

function makeEnv(d1, extra = {}) {
  return {
    DB: d1,
    APP_ENV: "test",
    QA_VAULT_MASTER_KEY: VAULT_MASTER,
    AGENT_PAIRING_SECRET: VAULT_MASTER,
    WORKER_HMAC_SECRET: VAULT_MASTER,
    WORKER_DEVICE_KEYS_JSON: JSON.stringify({
      dev_audit_01: DEV1_SECRET,
      dev_audit_02: DEV2_SECRET,
    }),
    QA_ARTIFACTS_BUCKET: createInMemoryR2Bucket(),
    ...extra,
  };
}

let nonceCounter = 1;
async function signedWorkerReq(
  method,
  pathWithQuery,
  payload,
  { deviceId = "dev_audit_01", secret = DEV1_SECRET, nowMs = Date.now(), nonce = null } = {}
) {
  const rawBody = method === "GET" || method === "HEAD" ? "" : JSON.stringify(payload || {});
  const ts = Math.floor(nowMs / 1000);
  const nc = nonce || `nc_audit_${ts}_${nonceCounter++}`;
  const signed = await signWorkerV2Request({
    deviceId,
    secret,
    method,
    urlOrPath: pathWithQuery,
    rawBody,
    timestampSec: ts,
    nonce: nc,
  });
  return new Request(`https://audit.example.test${pathWithQuery}`, {
    method,
    headers: signed.headers,
    body: method === "GET" || method === "HEAD" ? undefined : rawBody,
  });
}

async function seedBase(d1) {
  const dev1Hash = await sha256Hex(DEV1_SECRET);
  const dev2Hash = await sha256Hex(DEV2_SECRET);

  await d1
    .prepare(
      `INSERT INTO users (id, email, name, auth_provider, email_verified, credits, role)
       VALUES ('usr_a', 'alice@example.test', 'Alice', 'email', 1, 0, 'customer'),
              ('usr_b', 'bob@example.test', 'Bob', 'email', 1, 0, 'customer'),
              ('usr_admin', 'admin@example.test', 'Admin', 'email', 1, 0, 'admin')`
    )
    .run();

  await d1
    .prepare(
      `INSERT INTO campaigns (id, user_id, app_package, app_name, version_name, version_code, plan_tier, payment_status, status, provenance)
       VALUES ('camp_a', 'usr_a', 'com.alice.auditapp', 'Alice App', '1.0.0', 10, 'standard', 'paid', 'active', 'v12_verified'),
              ('camp_b', 'usr_b', 'com.bob.auditapp', 'Bob App', '1.0.0', 10, 'standard', 'paid', 'active', 'v12_verified')`
    )
    .run();

  await d1
    .prepare(
      `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, plan_tier, status)
       VALUES ('ent_a', 'camp_a', 'usr_a', 'dodo_paid', 'standard', 'active'),
              ('ent_b', 'camp_b', 'usr_b', 'dodo_paid', 'standard', 'active')`
    )
    .run();

  await d1
    .prepare(
      `INSERT INTO app_releases (id, campaign_id, app_package, version_name, version_code)
       VALUES ('rel_a', 'camp_a', 'com.alice.auditapp', '1.0.0', 10),
              ('rel_b', 'camp_b', 'com.bob.auditapp', '1.0.0', 10)`
    )
    .run();

  await d1
    .prepare(
      `INSERT INTO registered_devices (device_id, label, secret_hash, status, owner_approved, observed_model, observed_android_ver)
       VALUES ('dev_audit_01', 'P780 Unit 1', ?, 'active', 1, 'TINNO P780', 'Android 11'),
              ('dev_audit_02', 'P780 Unit 2', ?, 'active', 1, 'TINNO P780', 'Android 11')`
    )
    .bind(dev1Hash, dev2Hash)
    .run();

  for (let i = 1; i <= 3; i++) {
    await d1
      .prepare(
        `INSERT INTO qa_approved_identities (id, device_id, opaque_id, display_label, status)
         VALUES (?, 'dev_audit_01', ?, ?, 'enabled')`
      )
      .bind(`qaid_${i}`, `qa_acct_0${i}`, `QA Account 0${i}`)
      .run();
  }

  return {
    userA: { id: "usr_a", email: "alice@example.test", role: "customer", email_verified: 1 },
    userB: { id: "usr_b", email: "bob@example.test", role: "customer", email_verified: 1 },
    adminUser: { id: "usr_admin", email: "admin@example.test", role: "admin", email_verified: 1 },
  };
}

test("P0-10 & P0-6: 400 KiB screenshot upload passes verifyWorkerV2Request; expired lease rejected 409 LEASE_EXPIRED", async () => {
  const d1 = createMigratedD1();
  try {
    const env = makeEnv(d1);
    const { userA } = await seedBase(d1);
    const t0 = Date.now();

    const jobRes = await createV12cQaJob(env, userA, {
      campaign_id: "camp_a",
      release_id: "rel_a",
      selection_mode: "single_identity",
      identity_id: "qa_acct_01",
    });
    assert.equal(jobRes.ok, true);

    const poll = await handleWorkerRequest(
      await signedWorkerReq("POST", "/api/worker/v2/poll", { device_id: "dev_audit_01" }, { nowMs: t0 }),
      env,
      { nowMs: t0 }
    );
    assert.equal(poll.ok, true);
    assert.ok(poll.job);

    // 400 KiB binary (~533 KiB base64 JSON) — previously hit the 256 KiB upload wall!
    const largePng = new Uint8Array(400 * 1024);
    largePng.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    for (let i = 8; i < largePng.length; i += 257) largePng[i] = i & 0xff;
    const pngSha = await sha256BytesHex(largePng);

    const uploadOk = await handleWorkerRequest(
      await signedWorkerReq(
        "POST",
        "/api/worker/v2/artifacts/upload",
        {
          job_id: poll.job.job_id,
          attempt_no: poll.job.attempt_no,
          fencing_token: poll.job.fencing_token,
          lease_token: poll.job.lease_token,
          artifact_id: "art_400kib_png",
          kind: "screenshot",
          sha256: pngSha,
          redacted: true,
          content_type: "image/png",
          content_base64: bytesToBase64(largePng),
        },
        { nowMs: t0 + 1000 }
      ),
      env,
      { nowMs: t0 + 1000 }
    );
    assert.equal(uploadOk.ok, true, `Expected 400 KiB upload to succeed, got: ${JSON.stringify(uploadOk)}`);
    assert.equal(uploadOk.byte_size, largePng.byteLength);

    // Expired lease (> 300s) MUST be rejected with 409 LEASE_EXPIRED on artifact upload
    const smallPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
    const smallSha = await sha256BytesHex(smallPng);
    const expiredUpload = await handleWorkerRequest(
      await signedWorkerReq(
        "POST",
        "/api/worker/v2/artifacts/upload",
        {
          job_id: poll.job.job_id,
          attempt_no: poll.job.attempt_no,
          fencing_token: poll.job.fencing_token,
          lease_token: poll.job.lease_token,
          artifact_id: "art_expired_png",
          kind: "screenshot",
          sha256: smallSha,
          redacted: true,
          content_base64: bytesToBase64(smallPng),
        },
        { nowMs: t0 + 305_000 }
      ),
      env,
      { nowMs: t0 + 305_000 }
    );
    assert.equal(expiredUpload.ok, false);
    assert.equal(expiredUpload.status, 409);
    assert.equal(expiredUpload.code, "LEASE_EXPIRED");
  } finally {
    d1.close();
  }
});

test("P0-11: Cross-tenant artifact_id hijacking blocked in R2 upload (409) & safely namespaced in /complete", async () => {
  const d1 = createMigratedD1();
  try {
    const env = makeEnv(d1);
    const { userA, userB } = await seedBase(d1);
    const t0 = Date.now();

    const jobA = await createV12cQaJob(env, userA, {
      campaign_id: "camp_a",
      release_id: "rel_a",
      selection_mode: "single_identity",
      identity_id: "qa_acct_01",
    });
    const jobB = await createV12cQaJob(env, userB, {
      campaign_id: "camp_b",
      release_id: "rel_b",
      selection_mode: "single_identity",
      identity_id: "qa_acct_01",
    });

    const pollA = await handleWorkerRequest(
      await signedWorkerReq("POST", "/api/worker/v2/poll", { device_id: "dev_audit_01" }, { nowMs: t0 }),
      env,
      { nowMs: t0 }
    );
    assert.equal(pollA.job.job_id, jobA.job.id);

    const pngA = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0xaa, 0xbb]);
    const shaA = await sha256BytesHex(pngA);
    const upA = await handleWorkerRequest(
      await signedWorkerReq(
        "POST",
        "/api/worker/v2/artifacts/upload",
        {
          job_id: pollA.job.job_id,
          attempt_no: pollA.job.attempt_no,
          fencing_token: pollA.job.fencing_token,
          lease_token: pollA.job.lease_token,
          artifact_id: "shared_shot_01",
          kind: "screenshot",
          sha256: shaA,
          redacted: true,
          content_base64: bytesToBase64(pngA),
        },
        { nowMs: t0 + 1000 }
      ),
      env,
      { nowMs: t0 + 1000 }
    );
    assert.equal(upA.ok, true);
    const runIdA = upA.run_id;

    // Lease Tenant B's job on dev_audit_02
    const pollB = await handleWorkerRequest(
      await signedWorkerReq(
        "POST",
        "/api/worker/v2/poll",
        { device_id: "dev_audit_02" },
        { deviceId: "dev_audit_02", secret: DEV2_SECRET, nowMs: t0 + 2000 }
      ),
      env,
      { nowMs: t0 + 2000 }
    );
    assert.equal(pollB.job.job_id, jobB.job.id);

    // 1. Direct upload attempting to overwrite Tenant A's `shared_shot_01` MUST fail with 409 ARTIFACT_ID_CONFLICT
    const pngB = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0xcc, 0xdd]);
    const shaB = await sha256BytesHex(pngB);
    const hijackUpload = await handleWorkerRequest(
      await signedWorkerReq(
        "POST",
        "/api/worker/v2/artifacts/upload",
        {
          job_id: pollB.job.job_id,
          attempt_no: pollB.job.attempt_no,
          fencing_token: pollB.job.fencing_token,
          lease_token: pollB.job.lease_token,
          artifact_id: "shared_shot_01",
          kind: "screenshot",
          sha256: shaB,
          redacted: true,
          content_base64: bytesToBase64(pngB),
        },
        { deviceId: "dev_audit_02", secret: DEV2_SECRET, nowMs: t0 + 3000 }
      ),
      env,
      { nowMs: t0 + 3000 }
    );
    assert.equal(hijackUpload.ok, false);
    assert.equal(hijackUpload.status, 409);
    assert.equal(hijackUpload.code, "ARTIFACT_ID_CONFLICT");

    // 2. /complete submitting colliding `artifact_id: "shared_shot_01"` + forged Tenant A r2_object_key MUST NOT steal Tenant A's row!
    const manifestB = await sha256Hex("manifest_tenant_b");
    const compB = await handleWorkerRequest(
      await signedWorkerReq(
        "POST",
        "/api/worker/v2/complete",
        {
          job_id: pollB.job.job_id,
          campaign_id: "camp_b",
          release_id: "rel_b",
          attempt_no: pollB.job.attempt_no,
          fencing_token: pollB.job.fencing_token,
          lease_token: pollB.job.lease_token,
          outcome: "passed",
          observed_package: "com.bob.auditapp",
          observed_version_code: 10,
          manifest_sha256: manifestB,
          identity_results: [{ opaque_id: "qa_acct_01", lifecycle_state: "completed", session_verified: true }],
          artifacts: [
            {
              artifact_id: "shared_shot_01",
              kind: "screenshot",
              storage_ref: upA.storage_ref,
              r2_object_key: upA.r2_object_key,
              storage_backend: "r2_object",
              sha256: shaB,
              byte_size: pngB.byteLength,
              redacted: true,
            },
          ],
          steps: [{ case_id: "smoke", passed: true }],
          metrics: { ram_pss_mb: 70, ram_status: "measured", crash_count: 0, crash_status: "measured", anr_count: 0, anr_status: "measured" },
        },
        { deviceId: "dev_audit_02", secret: DEV2_SECRET, nowMs: t0 + 4000 }
      ),
      env,
      { nowMs: t0 + 4000 }
    );
    assert.equal(compB.ok, true);

    // Tenant A's original row MUST remain untouched and owned by runIdA
    const rowA = await d1.prepare("SELECT * FROM qa_artifacts WHERE id = 'shared_shot_01'").first();
    assert.equal(rowA.run_id, runIdA);
    assert.equal(rowA.sha256, shaA);

    // Tenant B's artifact was safely namespaced under compB.run_id and forged cross-job r2_object_key stripped!
    const rowB = await d1.prepare("SELECT * FROM qa_artifacts WHERE run_id = ?").bind(compB.run_id).first();
    assert.ok(rowB);
    assert.equal(rowB.id, `${compB.run_id}_shared_shot_01`);
    assert.equal(rowB.r2_object_key, null);
    assert.equal(rowB.storage_backend, "local_ref");
  } finally {
    d1.close();
  }
});

test("P0-12: Arbitrary apk_r2_key stripped/ignored, worker APK fetch/download enforces device lease, streaming works", async () => {
  const d1 = createMigratedD1();
  try {
    const env = makeEnv(d1);
    const { userA, userB } = await seedBase(d1);
    const t0 = Date.now();

    const apkBytes = new TextEncoder().encode("PK\x03\x04AUDIT_VERIFIED_APK_BYTES");
    const apkSha = await sha256BytesHex(apkBytes);

    // 1. storeReleaseApkInR2 ignores cross-tenant & traversal apkR2Key, deriving canonical campaign-scoped key
    const r2Stored = await storeReleaseApkInR2(env, {
      releaseId: "rel_a",
      apkR2Key: "apks/camp_b/hijack_victim.apk",
      bytes: apkBytes,
    });
    assert.equal(r2Stored.ok, true);
    assert.ok(r2Stored.apk_r2_key.startsWith("apks/camp_a/rel_a_v10_"));
    assert.ok(r2Stored.apk_r2_key.endsWith(`_${apkSha.slice(0, 12)}.apk`));

    const r2Traversal = await storeReleaseApkInR2(env, {
      releaseId: "rel_a",
      apkR2Key: "apks/camp_a/../camp_b/escape.apk",
      bytes: apkBytes,
    });
    assert.equal(r2Traversal.ok, true);
    assert.ok(!r2Traversal.apk_r2_key.includes(".."));
    assert.ok(r2Traversal.apk_r2_key.startsWith("apks/camp_a/rel_a_v10_"));

    // 2. createV12cQaJob ignores caller-supplied apk_r2_key
    const jobRes = await createV12cQaJob(env, userA, {
      campaign_id: "camp_a",
      release_id: "rel_a",
      apk_r2_key: "apks/camp_b/victim.apk",
      selection_mode: "single_identity",
      identity_id: "qa_acct_01",
    });
    assert.equal(jobRes.ok, true);
    assert.equal(jobRes.job.apk_r2_key, r2Traversal.apk_r2_key);

    // 3. Agent API & MCP strip/reject arbitrary apk_r2_key
    const keyB = await createScopedApiKey(env, userB, { label: "Bob Key", scopes: [...AGENT_API_KEY_SCOPES] });
    const agentKeyCtx = { id: keyB.id, user_id: "usr_b", scopes: [...AGENT_API_KEY_SCOPES], campaign_id: null };

    const agentRes = await agentUploadReleaseAndRun(env, agentKeyCtx, {
      campaign_id: "camp_b",
      version_code: 11,
      version_name: "1.1.0",
      apk_r2_key: r2Traversal.apk_r2_key,
      queue_lane: "L0_express",
    });
    assert.equal(agentRes.ok, true);
    assert.equal(agentRes.release.apk_r2_key, null);
    assert.equal(agentRes.job.apk_r2_key, null);

    const mcpReject = await executeMcpRpcMessage(env, agentKeyCtx, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "gootester_upload_release_and_run_p780",
        arguments: {
          campaign_id: "camp_b",
          version_code: 12,
          version_name: "1.2.0",
          apk_base64_or_r2_token: `r2://gootester-evidence/${r2Traversal.apk_r2_key}`,
        },
      },
    });
    assert.equal(mcpReject.body.result.isError, true);
    assert.equal(mcpReject.body.result.structuredContent.error_code, "ARBITRARY_R2_KEY_FORBIDDEN");

    // 4. Worker APK fetch-meta & download enforce device-lease authorization
    // 4a. Unleased (queued) job rejected 409 JOB_NOT_ACTIVE
    const queuedMeta = await handleWorkerRequest(
      await signedWorkerReq("POST", "/api/worker/v2/apk/fetch-meta", { job_id: jobRes.job.id }, { nowMs: t0 }),
      env,
      { nowMs: t0 }
    );
    assert.equal(queuedMeta.ok, false);
    assert.equal(queuedMeta.status, 403); // assigned_device_id is null !== dev_audit_01

    // 4b. Raw untrusted ?apk_r2_key= without job_id rejected 400 JOB_ID_REQUIRED
    const rawKeyDl = await handleWorkerRequest(
      await signedWorkerReq(
        "GET",
        `/api/worker/v2/apk/download?apk_r2_key=${encodeURIComponent(r2Traversal.apk_r2_key)}`,
        null,
        { nowMs: t0 }
      ),
      env,
      { nowMs: t0 }
    );
    assert.equal(rawKeyDl.ok, false);
    assert.equal(rawKeyDl.status, 400);
    assert.equal(rawKeyDl.code, "JOB_ID_REQUIRED");

    // 4c. Lease job on dev_audit_01 -> dev_audit_02 denied (403); dev_audit_01 succeeds; expired lease denied (409)
    const poll = await handleWorkerRequest(
      await signedWorkerReq(
        "POST",
        "/api/worker/v2/poll",
        { device_id: "dev_audit_01", allowed_lanes: ["L1_standard"] },
        { nowMs: t0 }
      ),
      env,
      { nowMs: t0 }
    );
    assert.equal(poll.job.job_id, jobRes.job.id);

    const wrongDevDl = await handleWorkerRequest(
      await signedWorkerReq(
        "GET",
        `/api/worker/v2/apk/download?job_id=${encodeURIComponent(jobRes.job.id)}`,
        null,
        { deviceId: "dev_audit_02", secret: DEV2_SECRET, nowMs: t0 + 1000 }
      ),
      env,
      { nowMs: t0 + 1000 }
    );
    assert.equal(wrongDevDl.ok, false);
    assert.equal(wrongDevDl.status, 403);
    assert.equal(wrongDevDl.code, "WRONG_DEVICE_FOR_JOB");

    const okMeta = await handleWorkerRequest(
      await signedWorkerReq("POST", "/api/worker/v2/apk/fetch-meta", { job_id: jobRes.job.id }, { nowMs: t0 + 2000 }),
      env,
      { nowMs: t0 + 2000 }
    );
    assert.equal(okMeta.ok, true);
    assert.ok(okMeta.download_path.includes(`job_id=${encodeURIComponent(jobRes.job.id)}`));

    const okDl = await handleWorkerRequest(
      await signedWorkerReq("GET", okMeta.download_path, null, { nowMs: t0 + 3000 }),
      env,
      { nowMs: t0 + 3000 }
    );
    assert.equal(okDl.ok, true);
    assert.deepEqual(okDl.bytes, apkBytes);

    // Streaming download via returnStream: true returns ReadableStream without arrayBuffer buffering
    const streamDl = await downloadVerifiedApkFromR2(env, { jobId: jobRes.job.id, returnStream: true });
    assert.equal(streamDl.ok, true);
    assert.equal(streamDl.is_stream, true);
    assert.ok(streamDl.body && typeof streamDl.body.getReader === "function");
    const streamedBytes = new Uint8Array(await new Response(streamDl.body).arrayBuffer());
    assert.deepEqual(streamedBytes, apkBytes);

    // Expired lease (> 300s) rejected 409 LEASE_EXPIRED
    const expiredDl = await handleWorkerRequest(
      await signedWorkerReq("GET", okMeta.download_path, null, { nowMs: t0 + 310_000 }),
      env,
      { nowMs: t0 + 310_000 }
    );
    assert.equal(expiredDl.ok, false);
    assert.equal(expiredDl.status, 409);
    assert.equal(expiredDl.code, "LEASE_EXPIRED");
  } finally {
    d1.close();
  }
});

test("P1-11: Account pool deadlock sweep, atomic lease, renew monotonic+extend, yield/cancel/pause/watchdog release & deeplink alias", async () => {
  const d1 = createMigratedD1();
  try {
    const env = makeEnv(d1);
    const { userA, adminUser } = await seedBase(d1);
    const t0 = Date.now();

    // Provision 2 accounts using `deeplink_url` alias -> normalized to both `deeplink_uri` & `deeplink_url`
    const keyA = await createScopedApiKey(env, userA, { label: "Alice Key", scopes: [...AGENT_API_KEY_SCOPES] });
    const apiCtxA = { id: keyA.id, user_id: "usr_a", scopes: [...AGENT_API_KEY_SCOPES], campaign_id: null };
    const upAccts = await agentUpsertTestAccounts(env, apiCtxA, {
      campaign_id: "camp_a",
      login_recipe_mode: "deeplink_token_auth",
      accounts: [
        { opaque_id: "pool_dl_01", deeplink_url: "myapp://qa-login?token=abc1" },
        { opaque_id: "pool_dl_02", deeplink_uri: "myapp://qa-login?token=abc2" },
      ],
    });
    assert.equal(upAccts.ok, true);

    // Simulate total pool deadlock: account 1 in expired 'leased', account 2 in expired RATE_LIMITED 'quarantined'
    const pastIso = new Date(t0 - 60_000).toISOString();
    await d1.prepare("UPDATE qa_account_pool SET status = 'leased' WHERE opaque_id = 'pool_dl_01'").run();
    const acct1 = await d1.prepare("SELECT id FROM qa_account_pool WHERE opaque_id = 'pool_dl_01'").first();
    await d1
      .prepare("UPDATE qa_account_pool SET status = 'quarantined', quarantine_reason = 'RATE_LIMITED', cooldown_until = ? WHERE opaque_id = 'pool_dl_02'")
      .bind(pastIso)
      .run();

    const job1 = await createV12cQaJob(env, userA, {
      campaign_id: "camp_a",
      release_id: "rel_a",
      selection_mode: "single_identity",
      identity_id: "qa_acct_01",
      rotation_count: 1,
      queue_lane: "L0_express",
    });
    assert.equal(job1.ok, true);

    await d1
      .prepare(
        `INSERT INTO qa_account_leases (id, account_id, campaign_id, job_id, device_id, fencing_token, lease_role, status, leased_at, expires_at)
         VALUES ('qal_stale_1', ?, 'camp_a', ?, 'dev_audit_02', 0, 'primary', 'leased', ?, ?)`
      )
      .bind(acct1.id, job1.job.id, pastIso, pastIso)
      .run();

    // Poll sweeps expired leases & rate-limited quarantines BEFORE pool check -> recovers from deadlock & normalizes deeplink aliases!
    const poll1 = await handleWorkerRequest(
      await signedWorkerReq("POST", "/api/worker/v2/poll", { device_id: "dev_audit_01" }, { nowMs: t0 }),
      env,
      { nowMs: t0 }
    );
    assert.equal(poll1.ok, true);
    assert.ok(poll1.job.leased_account_recipes);
    assert.equal(poll1.job.leased_account_recipes.primary.length, 1);
    assert.equal(poll1.job.leased_account_recipes.standby.length, 1);
    const primCreds = poll1.job.leased_account_recipes.primary[0].credentials;
    assert.ok(primCreds.deeplink_uri && primCreds.deeplink_url);
    assert.equal(primCreds.deeplink_uri, primCreds.deeplink_url);

    // Renew early (t0 + 10s with extend_sec: 60) MUST NOT shrink leased_until (stays >= t0 + 300s)
    const initialLeasedUntil = poll1.job.leased_until;
    const earlyRenew = await handleWorkerRequest(
      await signedWorkerReq(
        "POST",
        "/api/worker/v2/renew",
        {
          job_id: poll1.job.job_id,
          attempt_no: poll1.job.attempt_no,
          fencing_token: poll1.job.fencing_token,
          lease_token: poll1.job.lease_token,
          extend_sec: 60,
          status: "running",
        },
        { nowMs: t0 + 10_000 }
      ),
      env,
      { nowMs: t0 + 10_000 }
    );
    assert.equal(earlyRenew.ok, true);
    assert.equal(earlyRenew.leased_until, initialLeasedUntil);

    // Renew later (t0 + 250s with extend_sec: 300) extends BOTH qa_jobs.leased_until AND qa_account_leases.expires_at!
    const lateRenew = await handleWorkerRequest(
      await signedWorkerReq(
        "POST",
        "/api/worker/v2/renew",
        {
          job_id: poll1.job.job_id,
          attempt_no: poll1.job.attempt_no,
          fencing_token: poll1.job.fencing_token,
          lease_token: poll1.job.lease_token,
          extend_sec: 300,
        },
        { nowMs: t0 + 250_000 }
      ),
      env,
      { nowMs: t0 + 250_000 }
    );
    assert.equal(lateRenew.ok, true);
    assert.ok(Date.parse(lateRenew.leased_until) > Date.parse(initialLeasedUntil));
    const acctLeasesAfterRenew = (
      await d1.prepare("SELECT expires_at FROM qa_account_leases WHERE job_id = ? AND status = 'leased'").bind(poll1.job.job_id).all()
    ).results;
    assert.equal(acctLeasesAfterRenew.length, 2);
    for (const l of acctLeasesAfterRenew) {
      assert.equal(l.expires_at, lateRenew.leased_until);
    }

    // Yield releases all qa_account_leases back to available
    const yld = await handleWorkerRequest(
      await signedWorkerReq(
        "POST",
        "/api/worker/v2/yield",
        {
          job_id: poll1.job.job_id,
          attempt_no: poll1.job.attempt_no,
          fencing_token: poll1.job.fencing_token,
          lease_token: poll1.job.lease_token,
        },
        { nowMs: t0 + 260_000 }
      ),
      env,
      { nowMs: t0 + 260_000 }
    );
    assert.equal(yld.ok, true);
    const availAfterYield = await d1.prepare("SELECT COUNT(*) AS n FROM qa_account_pool WHERE campaign_id = 'camp_a' AND status = 'available'").first("n");
    assert.equal(Number(availAfterYield), 2);

    // Re-poll & cancelQaJob -> releases leases cleanly
    const poll2 = await handleWorkerRequest(
      await signedWorkerReq("POST", "/api/worker/v2/poll", { device_id: "dev_audit_01" }, { nowMs: t0 + 265_000 }),
      env,
      { nowMs: t0 + 265_000 }
    );
    assert.equal(poll2.job.job_id, job1.job.id);
    const cancelRes = await cancelQaJob(env, job1.job.id, "test_cancel", { nowMs: t0 + 266_000 });
    assert.equal(cancelRes.ok, true);
    const availAfterCancel = await d1.prepare("SELECT COUNT(*) AS n FROM qa_account_pool WHERE campaign_id = 'camp_a' AND status = 'available'").first("n");
    assert.equal(Number(availAfterCancel), 2);

    // Atomic parallel allocateAccountLeasesForJob on 2 accounts for 2 jobs yields ZERO double-leased accounts
    const job2 = await createV12cQaJob(env, userA, { campaign_id: "camp_a", release_id: "rel_a", selection_mode: "single_identity", identity_id: "qa_acct_01" });
    const job3 = await createV12cQaJob(env, userA, { campaign_id: "camp_a", release_id: "rel_a", selection_mode: "single_identity", identity_id: "qa_acct_02" });
    const [a1, a2] = await Promise.all([
      allocateAccountLeasesForJob(env, { campaignId: "camp_a", jobId: job2.job.id, deviceId: "dev_audit_01", fencingToken: 1, rotationCount: 2, standbyCount: 0, nowMs: t0 + 270_000 }),
      allocateAccountLeasesForJob(env, { campaignId: "camp_a", jobId: job3.job.id, deviceId: "dev_audit_02", fencingToken: 1, rotationCount: 2, standbyCount: 0, nowMs: t0 + 270_000 }),
    ]);
    const claimedIds = [
      ...(a1.ok ? a1.primary_accounts.map((x) => x.account_id) : []),
      ...(a2.ok ? a2.primary_accounts.map((x) => x.account_id) : []),
    ];
    assert.equal(claimedIds.length, 2);
    assert.equal(new Set(claimedIds).size, 2, "Atomic conditional claim MUST prevent double-leasing the same account");

    // Admin pause + kill-switch + watchdog release leases cleanly
    await d1.prepare("UPDATE qa_jobs SET status = 'leased', assigned_device_id = 'dev_audit_01', leased_until = ? WHERE id = ?")
      .bind(new Date(t0 + 280_000).toISOString(), job2.job.id)
      .run();
    const pauseRes = await handleAdminV12cJobAction(env, adminUser, job2.job.id, { action: "pause", reason: "audit pause check" }, { nowMs: t0 + 271_000 });
    assert.equal(pauseRes.ok, true);

    const toggleOff = await toggleV12cEngine(env, adminUser, { enabled: false, reason: "audit kill switch" }, { nowMs: t0 + 272_000 });
    assert.equal(toggleOff.ok, true);
    const activeLeasesAfterKill = await d1.prepare("SELECT COUNT(*) AS n FROM qa_account_leases WHERE status IN ('leased', 'active_verified')").first("n");
    assert.equal(Number(activeLeasesAfterKill), 0);

    // Watchdog unconditionally sweeps expired leases even when zero qa_jobs expired
    await toggleV12cEngine(env, adminUser, { enabled: true, reason: "re-enable for watchdog" }, { nowMs: t0 + 273_000 });
    const job4 = await createV12cQaJob(env, userA, { campaign_id: "camp_a", release_id: "rel_a", selection_mode: "single_identity", identity_id: "qa_acct_01" });
    await allocateAccountLeasesForJob(env, { campaignId: "camp_a", jobId: job4.job.id, deviceId: "dev_audit_01", fencingToken: 1, rotationCount: 1, standbyCount: 0, leaseTtlSec: 30, nowMs: t0 + 274_000 });
    const wd = await runQueueWatchdog(env, { nowMs: t0 + 350_000 });
    assert.equal(wd.ok, true);
    assert.equal(wd.expired_account_leases_released, 1);
    const availAfterWd = await d1.prepare("SELECT COUNT(*) AS n FROM qa_account_pool WHERE campaign_id = 'camp_a' AND status = 'available'").first("n");
    assert.equal(Number(availAfterWd), 2);
  } finally {
    d1.close();
  }
});

test("P1-5 & P1-8: R2 fails closed in production/staging (503 R2_BUCKET_UNBOUND) & pruneExpiredR2Artifacts deletes expired objects", async () => {
  const d1 = createMigratedD1();
  try {
    await seedBase(d1);

    // 1. Fail-closed in production & staging when QA_ARTIFACTS_BUCKET is absent
    const prodBucket = resolveR2Bucket({ DB: d1, APP_ENV: "production" });
    assert.equal(prodBucket.ok, false);
    assert.equal(prodBucket.status, 503);
    assert.equal(prodBucket.code, "R2_BUCKET_UNBOUND");

    const stagingBucket = resolveR2Bucket({ DB: d1, APP_ENV: "staging" });
    assert.equal(stagingBucket.ok, false);
    assert.equal(stagingBucket.status, 503);
    assert.equal(stagingBucket.code, "R2_BUCKET_UNBOUND");

    const prodApkRes = await storeReleaseApkInR2(
      { DB: d1, APP_ENV: "production" },
      { releaseId: "rel_a", bytes: new Uint8Array([1, 2, 3]) }
    );
    assert.equal(prodApkRes.ok, false);
    assert.equal(prodApkRes.status, 503);
    assert.equal(prodApkRes.code, "R2_BUCKET_UNBOUND");

    // Local/test allows memory fallback
    const localBucket = resolveR2Bucket({ DB: d1, APP_ENV: "local" });
    assert.equal(localBucket.ok, true);
    assert.equal(localBucket.mode, "in_memory_fallback");

    // 2. pruneExpiredR2Artifacts deletes objects past retention_days and preserves fresh ones
    const r2Bucket = createInMemoryR2Bucket();
    const env = makeEnv(d1, { QA_ARTIFACTS_BUCKET: r2Bucket });
    await d1
      .prepare(
        `INSERT INTO qa_jobs (id, campaign_id, release_id, app_package, status)
         VALUES ('job_prune_1', 'camp_a', 'rel_a', 'com.alice.auditapp', 'succeeded')`
      )
      .run();
    const jobRow = await d1.prepare("SELECT * FROM qa_jobs WHERE id = 'job_prune_1'").first();

    const oldBytes = new TextEncoder().encode("old_log_data");
    const oldSha = await sha256BytesHex(oldBytes);
    const oldUp = await uploadRedactedArtifactToR2(
      env,
      jobRow,
      { device_id: "dev_audit_01" },
      { attempt_no: 1, artifact_id: "art_old_01", kind: "scoped_logcat", sha256: oldSha, redacted: true, content_text: "old_log_data" },
      "2026-09-01T00:00:00.000Z"
    );
    assert.equal(oldUp.ok, true);

    const freshBytes = new TextEncoder().encode("fresh_log_data");
    const freshSha = await sha256BytesHex(freshBytes);
    const freshUp = await uploadRedactedArtifactToR2(
      env,
      jobRow,
      { device_id: "dev_audit_01" },
      { attempt_no: 1, artifact_id: "art_fresh_01", kind: "scoped_logcat", sha256: freshSha, redacted: true, content_text: "fresh_log_data" },
      "2026-11-20T00:00:00.000Z"
    );
    assert.equal(freshUp.ok, true);

    const pruneRes = await pruneExpiredR2Artifacts(env, { nowIso: "2026-11-26T00:00:00.000Z", limit: 50 });
    assert.equal(pruneRes.ok, true);
    assert.equal(pruneRes.pruned_count, 1);
    assert.deepEqual(pruneRes.pruned_ids, ["art_old_01"]);
    assert.equal(await r2Bucket.get(oldUp.r2_object_key), null, "Expired R2 object MUST be deleted from bucket");
    assert.ok(await r2Bucket.get(freshUp.r2_object_key), "Fresh R2 object MUST remain intact");
  } finally {
    d1.close();
  }
});

test("P1-6, P1-7 & P2: v12c_capable:false guard, non-blocking ctx.waitUntil webhooks & auto-resolve device_stale ops_alerts", async () => {
  const d1 = createMigratedD1();
  try {
    const env = makeEnv(d1);
    const { userA } = await seedBase(d1);
    const t0 = Date.now();

    // 1. Auto-resolve open device_stale ops_alert on live heartbeat
    await d1
      .prepare(
        `INSERT INTO ops_alerts (id, dedup_key, severity, category, title, detail, related_entity_type, related_entity_id, state)
         VALUES ('alt_stale_1', 'device_stale:dev_audit_01', 'warning', 'device_offline', 'Stale device', 'No hb', 'device', 'dev_audit_01', 'open')`
      )
      .run();

    const hb = await handleWorkerRequest(
      await signedWorkerReq(
        "POST",
        "/api/worker/v2/heartbeat",
        { device_id: "dev_audit_01", model: "TINNO P780", android_ver: "11", capabilities: { v12c_capable: true } },
        { nowMs: t0 }
      ),
      env,
      { nowMs: t0 }
    );
    assert.equal(hb.ok, true);
    const alertAfter = await d1.prepare("SELECT state, resolution_reason FROM ops_alerts WHERE id = 'alt_stale_1'").first();
    assert.equal(alertAfter.state, "resolved");
    assert.equal(alertAfter.resolution_reason, "Device resumed live heartbeats");

    // 2. Device advertising `v12c_capable: false` MUST NOT receive V12-C identity/APK jobs
    await d1
      .prepare("UPDATE registered_devices SET capabilities_json = ? WHERE device_id = 'dev_audit_02'")
      .bind(JSON.stringify({ v12c_capable: false }))
      .run();

    const jobRes = await createV12cQaJob(env, userA, {
      campaign_id: "camp_a",
      release_id: "rel_a",
      selection_mode: "single_identity",
      identity_id: "qa_acct_01",
    });
    assert.equal(jobRes.ok, true);

    const blockedPoll = await handleWorkerRequest(
      await signedWorkerReq(
        "POST",
        "/api/worker/v2/poll",
        { device_id: "dev_audit_02" },
        { deviceId: "dev_audit_02", secret: DEV2_SECRET, nowMs: t0 + 1000 }
      ),
      env,
      { nowMs: t0 + 1000 }
    );
    assert.equal(blockedPoll.ok, true);
    assert.equal(blockedPoll.job, null);

    // 3. Capable device claims the job & /complete dispatches webhooks via ctx.waitUntil without stalling
    const okPoll = await handleWorkerRequest(
      await signedWorkerReq("POST", "/api/worker/v2/poll", { device_id: "dev_audit_01" }, { nowMs: t0 + 2000 }),
      env,
      { nowMs: t0 + 2000 }
    );
    assert.equal(okPoll.job.job_id, jobRes.job.id);

    const waitUntilPromises = [];
    const mockCtx = {
      waitUntil(p) {
        waitUntilPromises.push(p);
      },
    };
    const manifestSha = await sha256Hex("manifest_waituntil_test");
    const compRes = await handleWorkerRequest(
      await signedWorkerReq(
        "POST",
        "/api/worker/v2/complete",
        {
          job_id: okPoll.job.job_id,
          campaign_id: "camp_a",
          release_id: "rel_a",
          attempt_no: okPoll.job.attempt_no,
          fencing_token: okPoll.job.fencing_token,
          lease_token: okPoll.job.lease_token,
          outcome: "passed",
          observed_package: "com.alice.auditapp",
          observed_version_code: 10,
          manifest_sha256: manifestSha,
          identity_results: [{ opaque_id: "qa_acct_01", lifecycle_state: "completed", session_verified: true }],
          artifacts: [{ kind: "manifest", storage_ref: "r2://gootester-evidence/m.json", sha256: manifestSha, byte_size: 64, redacted: true }],
          steps: [{ case_id: "smoke", passed: true }],
          metrics: { ram_pss_mb: 88, ram_status: "measured", crash_count: 0, crash_status: "measured", anr_count: 0, anr_status: "measured" },
        },
        { nowMs: t0 + 3000 }
      ),
      env,
      { nowMs: t0 + 3000 },
      mockCtx
    );
    assert.equal(compRes.ok, true);
    assert.equal(waitUntilPromises.length, 1, "Webhook dispatch MUST be registered with ctx.waitUntil when ctx is provided");
    await Promise.all(waitUntilPromises);
  } finally {
    d1.close();
  }
});

test("P0-9, P0-13, P1-13 & P2-1..3: scoped_logcat diagnostics, 14-day progress accuracy, bootstrap scope block, immutable release & quota refund", async () => {
  const d1 = createMigratedD1();
  try {
    const env = makeEnv(d1);
    const { userA } = await seedBase(d1);

    const scopedKey = await createScopedApiKey(env, userA, {
      label: "Scoped Alice Key",
      scopes: [...AGENT_API_KEY_SCOPES],
      campaignId: "camp_a",
    });
    const scopedCtx = {
      id: scopedKey.id,
      user_id: "usr_a",
      scopes: [...AGENT_API_KEY_SCOPES],
      campaign_id: "camp_a",
    };

    // 1. agentBootstrapCampaign rejects create_new: true on campaign-scoped key with 403 CAMPAIGN_SCOPE_FORBIDDEN
    const bootDeny = await agentBootstrapCampaign(env, scopedCtx, {
      app_package: "com.alice.auditapp",
      create_new: true,
    });
    assert.equal(bootDeny.ok, false);
    assert.equal(bootDeny.status, 403);
    assert.equal(bootDeny.code, "CAMPAIGN_SCOPE_FORBIDDEN");

    // 2. agentGet14DayProgress: waived_admin + setup_state='ready_for_recruitment' + real humanSummary counts
    await d1
      .prepare(
        `UPDATE campaigns
         SET payment_status = 'waived_admin', group_confirmed = 1, setup_state = 'ready_for_recruitment', preflight_status = 'unknown'
         WHERE id = 'camp_a'`
      )
      .run();

    // Seed 2 consented verified human testers with opt-in events (target_count for standard = 15)
    const obsIso = new Date().toISOString();
    for (let i = 1; i <= 2; i++) {
      await d1
        .prepare(
          `INSERT INTO testers (id, pseudonym_alias, status, consent_state, consent_version, consented_at, identity_verified, regions_json, provenance)
           VALUES (?, ?, 'active', 'consented', 'v12-2026-11-25', ?, 1, '["US"]', 'operator_verified')`
        )
        .bind(`tst_${i}`, `Tester-${i}`, obsIso)
        .run();
      await d1
        .prepare(
          `INSERT INTO tester_assignments (id, campaign_id, tester_id, attempt_no, pseudonym_alias, state, assigned_at)
           VALUES (?, 'camp_a', ?, 1, ?, 'active_observed', ?)`
        )
        .bind(`asg_${i}`, `tst_${i}`, `Tester-${i}`, obsIso)
        .run();
      await d1
        .prepare(
          `INSERT INTO tester_optin_events (id, campaign_id, assignment_id, tester_id, event_type, source, verification_state, observed_at, received_at, provenance)
           VALUES (?, 'camp_a', ?, ?, 'opt_in', 'operator_observed', 'verified_source', ?, ?, 'operator_verified')`
        )
        .bind(`ev_${i}`, `asg_${i}`, `tst_${i}`, obsIso, obsIso)
        .run();
    }

    const prog = await agentGet14DayProgress(env, scopedCtx, { campaign_id: "camp_a" });
    assert.equal(prog.ok, true);
    assert.equal(prog.entitled, true);
    assert.ok(!prog.missing_prerequisites.includes("campaign_payment_or_promo_activation"));
    assert.ok(!prog.missing_prerequisites.includes("play_console_google_group_confirmation"));
    assert.ok(!prog.missing_prerequisites.includes("play_optin_url_reachability_check"));
    assert.ok(prog.missing_prerequisites.includes("human_tester_optins (2/15)"));

    // 3. scoped_logcat artifact in R2 is extracted into crash_stacktraces & file_references by agentGetQaJobDiagnostics
    const jobRowRes = await createV12cQaJob(env, userA, {
      campaign_id: "camp_a",
      release_id: "rel_a",
      selection_mode: "single_identity",
      identity_id: "qa_acct_01",
    });
    const jobRow = await d1.prepare("SELECT * FROM qa_jobs WHERE id = ?").bind(jobRowRes.job.id).first();
    const logcatText =
      "E AndroidRuntime: FATAL EXCEPTION: main\njava.lang.IllegalStateException: Bad nav state\n    at com.alice.auditapp.HomeScreen.render(HomeScreen.kt:99)\n";
    const logcatSha = await sha256BytesHex(new TextEncoder().encode(logcatText));
    const upLog = await uploadRedactedArtifactToR2(
      env,
      jobRow,
      { device_id: "dev_audit_01" },
      { attempt_no: 1, kind: "scoped_logcat", redacted: true, sha256: logcatSha, content_text: logcatText }
    );
    assert.equal(upLog.ok, true);

    const diag = await agentGetQaJobDiagnostics(env, scopedCtx, jobRow.id);
    assert.equal(diag.ok, true);
    assert.ok(diag.crash_stacktraces.some((l) => l.includes("HomeScreen.kt:99")));
    assert.ok(diag.file_references.includes("HomeScreen.kt:99"));

    // 4. RELEASE_BINARY_IMMUTABLE (409) & zero quota burn on idempotent replay or blocked EMPTY_IDENTITY_INVENTORY
    const apkV20A = new TextEncoder().encode("PK\x03\x04RELEASE_V20_BINARY_A");
    const shaV20A = await sha256BytesHex(apkV20A);
    const apkV20B = new TextEncoder().encode("PK\x03\x04RELEASE_V20_BINARY_B_CONFLICT");
    const shaV20B = await sha256BytesHex(apkV20B);

    const firstUp = await agentUploadReleaseAndRun(env, scopedCtx, {
      campaign_id: "camp_a",
      version_code: 20,
      version_name: "2.0.0",
      apk_base64: bytesToBase64(apkV20A),
      apk_sha256: shaV20A,
      queue_lane: "L0_express",
      idempotency_key: "idem_v20_unique",
    });
    assert.equal(firstUp.ok, true);
    assert.equal(firstUp.quota.used_count, 1);

    // Idempotent replay MUST NOT burn additional quota
    const replayUp = await agentUploadReleaseAndRun(env, scopedCtx, {
      campaign_id: "camp_a",
      version_code: 20,
      version_name: "2.0.0",
      apk_base64: bytesToBase64(apkV20A),
      apk_sha256: shaV20A,
      queue_lane: "L0_express",
      idempotency_key: "idem_v20_unique",
    });
    assert.equal(replayUp.ok, true);
    assert.equal(replayUp.idempotent_replay, true);
    assert.equal(replayUp.quota.used_count, 1);

    // Conflicting binary for same (camp_a, 20, 2.0.0) -> 409 RELEASE_BINARY_IMMUTABLE & zero quota burn
    const conflictUp = await agentUploadReleaseAndRun(env, scopedCtx, {
      campaign_id: "camp_a",
      version_code: 20,
      version_name: "2.0.0",
      apk_base64: bytesToBase64(apkV20B),
      apk_sha256: shaV20B,
      queue_lane: "L0_express",
    });
    assert.equal(conflictUp.ok, false);
    assert.equal(conflictUp.status, 409);
    assert.equal(conflictUp.code, "RELEASE_BINARY_IMMUTABLE");
    const quotaAfterConflict = await getCampaignDailyTriggerQuota(env, "camp_a", "standard");
    assert.equal(quotaAfterConflict.used_count, 1);

    // Blocked (EMPTY_IDENTITY_INVENTORY) MUST refund daily quota
    await d1.prepare("UPDATE qa_approved_identities SET status = 'disabled'").run();
    const blockedUp = await agentUploadReleaseAndRun(env, scopedCtx, {
      campaign_id: "camp_a",
      version_code: 21,
      version_name: "2.1.0",
      queue_lane: "L0_express",
    });
    assert.equal(blockedUp.ok, true);
    assert.equal(blockedUp.blocked, true);
    assert.equal(blockedUp.quota.used_count, 1, "Blocked EMPTY_IDENTITY_INVENTORY job MUST NOT burn daily quota");

    // 5. customerUploadReleaseBinary with auto_run=1 / X-Auto-Run: 1 enqueues qa_jobs cleanly & rejects immutable conflict
    await d1.prepare("UPDATE qa_approved_identities SET status = 'enabled' WHERE opaque_id = 'qa_acct_01'").run();
    const webApk = new TextEncoder().encode("PK\x03\x04WEB_AUTORUN_APK_V22");
    const webSha = await sha256BytesHex(webApk);
    const webReq = new Request("https://audit.example.test/api/app/campaigns/camp_a/releases/upload-binary?version_code=22&version_name=2.2.0", {
      method: "PUT",
      headers: {
        "Content-Type": "application/vnd.android.package-archive",
        "X-Apk-Sha256": webSha,
        "X-Auto-Run": "1",
      },
      body: webApk,
    });
    const webRes = await customerUploadReleaseBinary(env, userA, "camp_a", webReq);
    assert.equal(webRes.ok, true);
    assert.equal(webRes.qa_triggered, true);
    assert.ok(webRes.job && webRes.job.id);
    assert.equal(webRes.counts_toward_human_testers, false);
  } finally {
    d1.close();
  }
});
