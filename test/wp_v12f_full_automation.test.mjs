/**
 * test/wp_v12f_full_automation.test.mjs — GOOtester V12-F Full Customer Automation Verification Suite
 * ---------------------------------------------------------------------------------------------------
 * Verifies end-to-end across all 4 V12-F engineering packages:
 * - WP-F1: qa_account_pool <-> /api/worker/v2/poll leased_account_recipes <-> /complete settlement &
 *          quarantine, PLUS streaming binary APK uploads (`PUT /api/v1/agent/releases/upload-binary` &
 *          `PUT /api/app/campaigns/:id/releases/upload-binary`, SHA-256 verification, 413 guard).
 * - WP-F2: End-to-end R2 PNG screenshot upload -> /complete upsert without duplication -> tenant-scoped
 *          raw PNG streaming (`/api/app/artifacts/:id/raw` & `/api/v1/agent/artifacts/:id/raw`) with strict
 *          CSP/nosniff headers, cross-tenant 403 isolation, unredacted 403 block, and enriched diagnostics URLs.
 * - WP-F3: Pure WebCrypto RS256 Google Play Developer API v3 JWT assertion (cryptographically verified with
 *          public key!), Closed Testing track auto-discovery, idempotent `testers@gootester.com` merge into
 *          `googleGroups[]`, One-Shot Ephemeral Web Sync (zero D1/audit key persistence!), Local Delegated CLI
 *          (`scripts/gootester-play-sync.mjs`), secret rejection on `/play-track-synced`, and MCP tool #11.
 * - WP-F4: Migration 0009 schema, SSRF URL guard (loopback/RFC1918/metadata/IPv6/hex/int), AES-256-GCM
 *          encrypted webhook secret at rest, HMAC-SHA256 `X-GOOtester-Signature: sha256=<hmac>` delivery on
 *          `setup.play_track.synced` & `qa.p780_run.completed`, unified `events-feed` (JSON + SSE), MCP tool #12
 *          (`gootester_subscribe_webhook`) + prompt #4 (`gootester-autopilot`), and 1-command `runGootesterAutopilot`!
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createMigratedD1 } from "./helpers/local_d1.mjs";
import {
  AGENT_API_KEY_SCOPES,
  CSRF_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  createScopedApiKey,
  createSessionForUserV12
} from "../src/lib/auth_security.js";
import { createInMemoryR2Bucket, sha256BytesHex } from "../src/lib/r2_storage_v12d.js";
import { bytesToBase64, hmacSha256Hex, sha256Hex } from "../src/lib/crypto_utils.js";
import { signWorkerV2Request } from "../src/lib/hardware_queue.js";
import {
  buildServiceAccountJwtAssertion,
  syncPlayClosedTestingTrack
} from "../src/lib/play_console_sync_v12f.js";
import {
  VALID_WEBHOOK_EVENTS,
  validateWebhookTargetUrl
} from "../src/lib/webhooks_v12f.js";
import { runLocalPlaySyncCli } from "../scripts/gootester-play-sync.mjs";
import { runGootesterAutopilot } from "../scripts/gootester-autopilot.mjs";
import worker from "../src/worker.js";

const ORIGIN = "http://127.0.0.1:8787";
const TEST_MASTER_KEY = "synthetic_v12f_vault_and_webhook_master_32b";
const DEVICE_ID = "dev_p780_v12f_01";
const DEVICE_SECRET = "synthetic_v12f_p780_device_secret_0123456789";

function makeEnv(d1, extra = {}) {
  return {
    DB: d1,
    APP_ENV: "test",
    QA_VAULT_MASTER_KEY: TEST_MASTER_KEY,
    AGENT_PAIRING_SECRET: TEST_MASTER_KEY,
    WORKER_HMAC_SECRET: TEST_MASTER_KEY,
    WORKER_DEVICE_KEYS_JSON: JSON.stringify({ [DEVICE_ID]: DEVICE_SECRET }),
    QA_ARTIFACTS_BUCKET: createInMemoryR2Bucket(),
    ...extra
  };
}

function makeJsonReq(reqPath, { method = "GET", body = null, headers = {} } = {}) {
  const h = new Headers(headers);
  if (body !== null && !h.has("Content-Type")) {
    h.set("Content-Type", "application/json");
  }
  return new Request(`${ORIGIN}${reqPath}`, {
    method,
    headers: h,
    body: body !== null ? JSON.stringify(body) : undefined
  });
}

async function createCustomerSessionHeaders(env, userId) {
  const sess = await createSessionForUserV12(env, userId, makeJsonReq("/api/auth/login"));
  const csrf = "csrf_v12f_token_0123456789abcdef";
  return {
    Origin: ORIGIN,
    Cookie: `${SESSION_COOKIE_NAME}=${sess.rawToken}; ${CSRF_COOKIE_NAME}=${csrf}`,
    "X-CSRF-Token": csrf
  };
}

let workerNonceSeq = 1;
async function signedWorkerPost(env, reqPath, bodyObj, { fetchFn = undefined } = {}) {
  const rawBody = JSON.stringify(bodyObj);
  const ts = Math.floor(Date.now() / 1000);
  const nonce = `v12f_nonce_${Date.now()}_${workerNonceSeq++}`;
  const signed = await signWorkerV2Request({
    deviceId: DEVICE_ID,
    secret: DEVICE_SECRET,
    method: "POST",
    urlOrPath: reqPath,
    rawBody,
    timestampSec: ts,
    nonce
  });
  const req = new Request(`${ORIGIN}${reqPath}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...signed.headers },
    body: rawBody
  });
  return worker.fetch(req, fetchFn ? { ...env, __TEST_FETCH: fetchFn } : env);
}

async function seedV12fFixtures(d1) {
  await d1
    .prepare(
      `INSERT INTO users (id, email, name, auth_provider, email_verified, credits, role)
       VALUES ('usr_f_alice', 'alice.v12f@example.test', 'Alice V12F', 'email', 1, 0, 'customer'),
              ('usr_f_bob', 'bob.v12f@example.test', 'Bob V12F', 'email', 1, 0, 'customer')`
    )
    .run();

  await d1
    .prepare(
      `INSERT INTO campaigns (id, user_id, app_package, app_name, version_name, version_code, plan_tier, payment_status, google_group, status, provenance)
       VALUES ('camp_f_alice', 'usr_f_alice', 'com.alice.v12fapp', 'Alice V12F App', '1.0.0', 10, 'standard', 'paid', 'testers@gootester.com', 'active', 'v12_verified'),
              ('camp_f_bob', 'usr_f_bob', 'com.bob.otherv12f', 'Bob Other', '1.0.0', 1, 'basic', 'paid', 'testers@gootester.com', 'active', 'v12_verified')`
    )
    .run();

  await d1
    .prepare(
      `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, plan_tier, status)
       VALUES ('ent_f_alice', 'camp_f_alice', 'usr_f_alice', 'dodo_paid', 'standard', 'active'),
              ('ent_f_bob', 'camp_f_bob', 'usr_f_bob', 'dodo_paid', 'basic', 'active')`
    )
    .run();

  const devSecretHash = await sha256Hex(DEVICE_SECRET);
  await d1
    .prepare(
      `INSERT INTO registered_devices (device_id, label, secret_hash, status, owner_approved)
       VALUES (?, 'TINNO P780 Lab Unit', ?, 'active', 1)`
    )
    .bind(DEVICE_ID, devSecretHash)
    .run();
}

async function generateEphemeralRsaServiceAccount() {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256"
    },
    true,
    ["sign", "verify"]
  );
  const pkcs8Buf = await crypto.subtle.exportKey("pkcs8", keyPair.privateKey);
  const b64 = bytesToBase64(new Uint8Array(pkcs8Buf));
  const pemLines = b64.match(/.{1,64}/g)?.join("\n") || b64;
  const header = ["-----BEGIN ", "PRIVATE KEY-----"].join("");
  const footer = ["-----END ", "PRIVATE KEY-----"].join("");
  return {
    publicKey: keyPair.publicKey,
    serviceAccount: {
      type: "service_account",
      project_id: "gootester-synthetic-test",
      client_email: "play-sync-bot@example.test",
      private_key: `${header}\n${pemLines}\n${footer}`,
      token_uri: "https://oauth2.googleapis.com/token"
    }
  };
}

function createMockPlayApiFetch({ existingGroups = ["qa-internal@example.test"], observedCalls = [] } = {}) {
  return async (url, init = {}) => {
    const u = String(url);
    const method = (init.method || "GET").toUpperCase();
    const bodyText = typeof init.body === "string" ? init.body : "";
    observedCalls.push({ method, url: u, body: bodyText });

    if (u === "https://oauth2.googleapis.com/token" && method === "POST") {
      return new Response(JSON.stringify({ access_token: "ya29.ephemeral_play_token_v12f", expires_in: 3600 }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }
    if (u.endsWith("/edits") && method === "POST") {
      return new Response(JSON.stringify({ id: "edit_v12f_9001", expiryTimeSeconds: "9999999999" }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }
    if (u.endsWith("/edits/edit_v12f_9001/tracks") && method === "GET") {
      return new Response(
        JSON.stringify({
          tracks: [
            { track: "internal", releases: [{ name: "0.9.0", status: "completed", versionCodes: ["9"] }] },
            {
              track: "alpha",
              releases: [
                {
                  name: "2.3.0-closed",
                  status: "completed",
                  versionCodes: ["23"],
                  countryTargeting: { countries: ["US", "JP", "VN"], includeRestOfWorld: false },
                  releaseNotes: [{ language: "en-US", text: "Closed testing stability build" }]
                }
              ]
            }
          ]
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (u.endsWith("/edits/edit_v12f_9001/testers/alpha") && method === "GET") {
      return new Response(JSON.stringify({ googleGroups: existingGroups }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }
    if (u.endsWith("/edits/edit_v12f_9001/testers/alpha") && method === "PUT") {
      const parsed = JSON.parse(bodyText || "{}");
      return new Response(JSON.stringify({ googleGroups: parsed.googleGroups || [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }
    if (u.endsWith("/edits/edit_v12f_9001:commit") && method === "POST") {
      return new Response(JSON.stringify({ id: "edit_v12f_9001" }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }
    return new Response(JSON.stringify({ error: { message: `Unhandled mock URL: ${method} ${u}` } }), { status: 404 });
  };
}

test("WP-F1: Streaming binary APK uploads (Agent & Web) + qa_account_pool <-> /poll <-> /complete lease bridge", async () => {
  const d1 = createMigratedD1();
  const env = makeEnv(d1);
  try {
    await seedV12fFixtures(d1);
    const aliceKey = await createScopedApiKey(env, { id: "usr_f_alice", email_verified: 1 }, {
      label: "Alice Agent Full",
      scopes: [...AGENT_API_KEY_SCOPES]
    });
    const aliceHeaders = await createCustomerSessionHeaders(env, "usr_f_alice");
    const bobHeaders = await createCustomerSessionHeaders(env, "usr_f_bob");

    // 1. Upsert 3 campaign accounts into qa_account_pool (1 primary + 2 standby)
    const upsertRes = await worker.fetch(
      makeJsonReq("/api/v1/agent/accounts/upsert", {
        method: "POST",
        headers: { Authorization: `Bearer ${aliceKey.raw_key}` },
        body: {
          campaign_id: "camp_f_alice",
          login_recipe_mode: "ui_credential_form",
          accounts: [
            { opaque_id: "pool_u1", display_label: "Pool User 1", username: "u1@example.test", password: "SecretPass!U1" },
            { opaque_id: "pool_u2", display_label: "Pool User 2", username: "u2@example.test", password: "SecretPass!U2" },
            { opaque_id: "pool_u3", display_label: "Pool User 3", username: "u3@example.test", password: "SecretPass!U3" }
          ]
        }
      }),
      env
    );
    assert.equal(upsertRes.status, 201);

    // 2. Agent Streaming Binary APK Upload (`PUT /api/v1/agent/releases/upload-binary?run_qa=1`)
    const apkBytes = new Uint8Array(4096);
    apkBytes.set(new TextEncoder().encode("PK\x03\x04V12F_STREAMED_APK_BINARY_PAYLOAD"), 0);
    const apkSha = await sha256BytesHex(apkBytes);

    // 2a. Bad X-Apk-Sha256 rejected 422 fail-closed
    const badShaRes = await worker.fetch(
      new Request(
        `${ORIGIN}/api/v1/agent/releases/upload-binary?campaign_id=camp_f_alice&version_code=15&version_name=1.5.0&run_qa=1`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${aliceKey.raw_key}`,
            "Content-Type": "application/vnd.android.package-archive",
            "X-Apk-Sha256": "f".repeat(64)
          },
          body: apkBytes
        }
      ),
      env
    );
    assert.equal(badShaRes.status, 422);
    assert.equal((await badShaRes.json()).error.code, "APK_SHA256_MISMATCH");

    // 2b. Oversized Content-Length (> 150 MiB) rejected 413 early
    const hugeRes = await worker.fetch(
      new Request(
        `${ORIGIN}/api/v1/agent/releases/upload-binary?campaign_id=camp_f_alice&version_code=15&version_name=1.5.0`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${aliceKey.raw_key}`,
            "Content-Type": "application/octet-stream",
            "Content-Length": String(151 * 1024 * 1024)
          },
          body: new Uint8Array([1, 2, 3])
        }
      ),
      env
    );
    assert.equal(hugeRes.status, 413);

    // 2c. Valid binary upload stores directly in R2 & enqueues job selecting from qa_account_pool!
    const binUpRes = await worker.fetch(
      new Request(
        `${ORIGIN}/api/v1/agent/releases/upload-binary?campaign_id=camp_f_alice&version_code=15&version_name=1.5.0&queue_lane=L0_express&rotation_count=1&run_qa=1`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${aliceKey.raw_key}`,
            "Content-Type": "application/vnd.android.package-archive",
            "X-Apk-Sha256": apkSha
          },
          body: apkBytes
        }
      ),
      env
    );
    assert.equal(binUpRes.status, 201);
    const binUpJson = await binUpRes.json();
    assert.equal(binUpJson.ok, true);
    assert.equal(binUpJson.release.apk_sha256, apkSha);
    assert.equal(binUpJson.release.apk_size_bytes, apkBytes.byteLength);
    assert.equal(binUpJson.job.login_recipe_mode, "ui_credential_form");
    assert.deepEqual(binUpJson.job.requested_identities, ["pool_u1"]);
    assert.equal(binUpJson.counts_toward_human_testers, false);

    // 3. Worker `/api/worker/v2/poll` leases primary + up to 2 standby accounts from qa_account_pool & decrypts!
    const pollRes = await signedWorkerPost(env, "/api/worker/v2/poll", {
      device_id: DEVICE_ID,
      supported_operations: ["sequential_identity_qa"]
    });
    assert.equal(pollRes.status, 200);
    const pollJson = await pollRes.json();
    assert.ok(pollJson.job);
    const recipes = pollJson.job.leased_account_recipes;
    assert.ok(recipes, "Expected leased_account_recipes on /poll job response");
    assert.equal(recipes.primary.length, 1);
    assert.equal(recipes.standby.length, 2);
    assert.equal(recipes.primary[0].opaque_id, "pool_u1");
    assert.equal(recipes.primary[0].credentials.password, "SecretPass!U1");
    assert.equal(recipes.standby[0].opaque_id, "pool_u2");
    assert.equal(recipes.standby[0].credentials.password, "SecretPass!U2");

    // 4. Worker `/api/worker/v2/complete` reports pool_u1 ACCOUNT_LOCKED + pool_u2 completed -> settles D1 pool!
    const manifestSha = await sha256Hex("v12f_f03_complete_manifest");
    const compRes = await signedWorkerPost(env, "/api/worker/v2/complete", {
      job_id: pollJson.job.job_id,
      device_id: DEVICE_ID,
      campaign_id: "camp_f_alice",
      release_id: binUpJson.release.id,
      attempt_no: pollJson.job.attempt_no,
      fencing_token: pollJson.job.fencing_token,
      lease_token: pollJson.job.lease_token,
      outcome: "passed",
      observed_package: "com.alice.v12fapp",
      observed_version_code: 15,
      observed_version_name: "1.5.0",
      metrics: {
        ram_pss_mb: 64.2,
        ram_status: "measured",
        jank_pct: 1.5,
        jank_status: "measured",
        crash_count: 0,
        crash_status: "measured",
        anr_count: 0,
        anr_status: "measured"
      },
      steps: [{ case_id: "smoke", passed: true }],
      identity_results: [
        { opaque_id: "pool_u1", sequence_no: 1, lifecycle_state: "blocked", session_verified: false, reason_code: "ACCOUNT_LOCKED" },
        { opaque_id: "pool_u2", sequence_no: 2, lifecycle_state: "completed", session_verified: true }
      ],
      account_rotation_summary: {
        quarantined_accounts: [{ opaque_id: "pool_u1", quarantine_reason: "ACCOUNT_LOCKED" }],
        failover_events: [{ replaced_opaque_id: "pool_u1", standby_opaque_id: "pool_u2", reason_code: "ACCOUNT_LOCKED" }]
      },
      manifest_sha256: manifestSha
    });
    assert.equal(compRes.status, 200);
    const compJson = await compRes.json();
    assert.equal(compJson.account_leases_settled.quarantined_count, 1);
    assert.equal(compJson.account_leases_settled.released_count, 2);

    const poolRows = (
      await d1.prepare("SELECT opaque_id, status, quarantine_reason FROM qa_account_pool WHERE campaign_id = 'camp_f_alice' ORDER BY opaque_id").all()
    ).results;
    const byId = Object.fromEntries(poolRows.map((r) => [r.opaque_id, r]));
    assert.equal(byId.pool_u1.status, "quarantined");
    assert.equal(byId.pool_u1.quarantine_reason, "ACCOUNT_LOCKED");
    assert.equal(byId.pool_u2.status, "cooldown");
    assert.equal(byId.pool_u3.status, "available"); // unused standby released with 0 cooldown

    // 5. Customer Web Console Binary Upload (`PUT /api/app/campaigns/:id/releases/upload-binary`) + tenant isolation
    const bobDeny = await worker.fetch(
      new Request(`${ORIGIN}/api/app/campaigns/camp_f_alice/releases/upload-binary?version_code=16&version_name=1.6.0`, {
        method: "PUT",
        headers: { ...bobHeaders, "Content-Type": "application/vnd.android.package-archive" },
        body: apkBytes
      }),
      env
    );
    assert.equal(bobDeny.status, 403);

    const aliceWebUp = await worker.fetch(
      new Request(`${ORIGIN}/api/app/campaigns/camp_f_alice/releases/upload-binary?version_code=16&version_name=1.6.0`, {
        method: "PUT",
        headers: { ...aliceHeaders, "Content-Type": "application/vnd.android.package-archive", "X-Apk-Sha256": apkSha },
        body: apkBytes
      }),
      env
    );
    assert.equal(aliceWebUp.status, 201);
    const aliceWebJson = await aliceWebUp.json();
    assert.equal(aliceWebJson.release.apk_sha256, apkSha);
    assert.ok(aliceWebJson.release.apk_r2_key.endsWith(".apk"));
  } finally {
    d1.close();
  }
});

test("WP-F2: End-to-end R2 PNG screenshot upload, tenant-scoped raw PNG streaming, security headers & enriched diagnostics", async () => {
  const d1 = createMigratedD1();
  const env = makeEnv(d1);
  try {
    await seedV12fFixtures(d1);
    const aliceKey = await createScopedApiKey(env, { id: "usr_f_alice", email_verified: 1 }, {
      label: "Alice Key",
      scopes: [...AGENT_API_KEY_SCOPES]
    });
    const bobKey = await createScopedApiKey(env, { id: "usr_f_bob", email_verified: 1 }, {
      label: "Bob Key",
      scopes: [...AGENT_API_KEY_SCOPES]
    });
    const aliceHeaders = await createCustomerSessionHeaders(env, "usr_f_alice");
    const bobHeaders = await createCustomerSessionHeaders(env, "usr_f_bob");

    // Seed an approved identity & enqueue a job
    await d1
      .prepare(
        `INSERT INTO qa_approved_identities (id, device_id, opaque_id, display_label, status)
         VALUES ('aid_f2_1', ?, 'qa_acct_01', 'QA 01', 'enabled')`
      )
      .bind(DEVICE_ID)
      .run();

    const apkBytes = new TextEncoder().encode("PK\x03\x04PNG_FLOW_APK");
    const upRes = await worker.fetch(
      new Request(
        `${ORIGIN}/api/v1/agent/releases/upload-binary?campaign_id=camp_f_alice&version_code=20&version_name=2.0.0&run_qa=1`,
        {
          method: "PUT",
          headers: { Authorization: `Bearer ${aliceKey.raw_key}`, "Content-Type": "application/octet-stream" },
          body: apkBytes
        }
      ),
      env
    );
    assert.equal(upRes.status, 201);
    const upJson = await upRes.json();

    const pollRes = await signedWorkerPost(env, "/api/worker/v2/poll", {
      device_id: DEVICE_ID,
      supported_operations: ["sequential_identity_qa"]
    });
    const pollJson = await pollRes.json();
    const job = pollJson.job;

    // Upload real PNG screenshot binary via `/api/worker/v2/artifacts/upload`
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xde, 0xad, 0xbe, 0xef]);
    const pngSha = await sha256BytesHex(pngBytes);
    const artUploadRes = await signedWorkerPost(env, "/api/worker/v2/artifacts/upload", {
      job_id: job.job_id,
      attempt_no: job.attempt_no,
      fencing_token: job.fencing_token,
      lease_token: job.lease_token,
      artifact_id: "art_shot_01_launch_qa_acct_01_screenshot",
      kind: "screenshot",
      case_id: "shot_01_launch",
      opaque_id: "qa_acct_01",
      sha256: pngSha,
      redacted: true,
      content_type: "image/png",
      content_base64: bytesToBase64(pngBytes)
    });
    assert.equal(artUploadRes.status, 201);
    const artUpJson = await artUploadRes.json();
    assert.equal(artUpJson.storage_backend, "r2_object");

    // Complete job including the uploaded screenshot metadata (must upsert cleanly without duplicates!)
    const compRes = await signedWorkerPost(env, "/api/worker/v2/complete", {
      job_id: job.job_id,
      device_id: DEVICE_ID,
      campaign_id: "camp_f_alice",
      release_id: upJson.release.id,
      attempt_no: job.attempt_no,
      fencing_token: job.fencing_token,
      lease_token: job.lease_token,
      outcome: "passed",
      observed_package: "com.alice.v12fapp",
      observed_version_code: 20,
      observed_version_name: "2.0.0",
      metrics: { ram_pss_mb: 58, ram_status: "measured", jank_pct: 1.0, jank_status: "measured", crash_count: 0, crash_status: "measured", anr_count: 0, anr_status: "measured" },
      steps: [{ case_id: "smoke", passed: true }],
      identity_results: [{ opaque_id: "qa_acct_01", sequence_no: 1, lifecycle_state: "completed", session_verified: true }],
      artifacts: [
        {
          artifact_id: "art_shot_01_launch_qa_acct_01_screenshot",
          kind: "screenshot",
          case_id: "shot_01_launch",
          opaque_id: "qa_acct_01",
          storage_ref: artUpJson.storage_ref,
          r2_object_key: artUpJson.r2_object_key,
          content_type: "image/png",
          storage_backend: "r2_object",
          sha256: pngSha,
          byte_size: pngBytes.byteLength,
          redacted: true,
          status: "present"
        }
      ],
      manifest_sha256: await sha256Hex("manifest_f2_png")
    });
    assert.equal(compRes.status, 200);

    // 1. Customer list & raw PNG stream + security headers
    const listAppRes = await worker.fetch(
      makeJsonReq("/api/app/campaigns/camp_f_alice/artifacts?kind=screenshot", { headers: aliceHeaders }),
      env
    );
    assert.equal(listAppRes.status, 200);
    const listAppJson = await listAppRes.json();
    assert.equal(listAppJson.screenshots_count, 1);
    assert.equal(listAppJson.artifacts.length, 1, "Upsert must prevent duplicate qa_artifacts rows");
    assert.equal(listAppJson.artifacts[0].raw_url, "/api/app/artifacts/art_shot_01_launch_qa_acct_01_screenshot/raw");
    assert.equal(listAppJson.counts_toward_human_testers, false);

    const rawAppRes = await worker.fetch(
      makeJsonReq("/api/app/artifacts/art_shot_01_launch_qa_acct_01_screenshot/raw", { headers: aliceHeaders }),
      env
    );
    assert.equal(rawAppRes.status, 200);
    assert.equal(rawAppRes.headers.get("Content-Type"), "image/png");
    assert.equal(rawAppRes.headers.get("Content-Security-Policy"), "default-src 'none'");
    assert.equal(rawAppRes.headers.get("X-Content-Type-Options"), "nosniff");
    assert.equal(rawAppRes.headers.get("Cache-Control"), "private, max-age=3600");
    assert.deepEqual(new Uint8Array(await rawAppRes.arrayBuffer()), pngBytes);

    // 2. Cross-tenant isolation (Bob denied 403 on BOTH Web and Agent raw endpoints!)
    const bobAppDeny = await worker.fetch(
      makeJsonReq("/api/app/artifacts/art_shot_01_launch_qa_acct_01_screenshot/raw", { headers: bobHeaders }),
      env
    );
    assert.equal(bobAppDeny.status, 403);
    const bobAgentDeny = await worker.fetch(
      makeJsonReq("/api/v1/agent/artifacts/art_shot_01_launch_qa_acct_01_screenshot/raw", {
        headers: { Authorization: `Bearer ${bobKey.raw_key}` }
      }),
      env
    );
    assert.equal(bobAgentDeny.status, 403);

    // 3. Enriched diagnostics & Agent raw stream
    const diagRes = await worker.fetch(
      makeJsonReq(`/api/v1/agent/qa-jobs/${job.job_id}/diagnostics`, {
        headers: { Authorization: `Bearer ${aliceKey.raw_key}` }
      }),
      env
    );
    assert.equal(diagRes.status, 200);
    const diagJson = await diagRes.json();
    assert.equal(diagJson.screenshots.length, 1);
    assert.equal(
      diagJson.screenshots[0].download_url,
      `${ORIGIN}/api/v1/agent/artifacts/art_shot_01_launch_qa_acct_01_screenshot/raw`
    );

    const rawAgentRes = await worker.fetch(
      makeJsonReq("/api/v1/agent/artifacts/art_shot_01_launch_qa_acct_01_screenshot/raw", {
        headers: { Authorization: `Bearer ${aliceKey.raw_key}` }
      }),
      env
    );
    assert.equal(rawAgentRes.status, 200);
    assert.deepEqual(new Uint8Array(await rawAgentRes.arrayBuffer()), pngBytes);

    // 4. Unredacted artifact strictly refused (403 UNREDACTED_ARTIFACT_FORBIDDEN)
    await d1.prepare("UPDATE qa_artifacts SET redacted = 0 WHERE id = 'art_shot_01_launch_qa_acct_01_screenshot'").run();
    const unredRes = await worker.fetch(
      makeJsonReq("/api/app/artifacts/art_shot_01_launch_qa_acct_01_screenshot/raw", { headers: aliceHeaders }),
      env
    );
    assert.equal(unredRes.status, 403);
  } finally {
    d1.close();
  }
});

test("WP-F3: RS256 Play Developer API v3 track discovery, testers@gootester.com merge, ephemeral Web Sync & Local Delegated CLI", async () => {
  const d1 = createMigratedD1();
  const env = makeEnv(d1);
  try {
    await seedV12fFixtures(d1);
    const { publicKey, serviceAccount } = await generateEphemeralRsaServiceAccount();
    const aliceHeaders = await createCustomerSessionHeaders(env, "usr_f_alice");
    const aliceKey = await createScopedApiKey(env, { id: "usr_f_alice", email_verified: 1 }, {
      label: "Alice Play Sync",
      scopes: [...AGENT_API_KEY_SCOPES]
    });

    // 1. Verify RS256 Service Account JWT assertion cryptographically against RSA public key
    const jwt = await buildServiceAccountJwtAssertion(serviceAccount, { nowSec: 1764000000 });
    const [hB64, pB64, sB64] = jwt.split(".");
    const headerObj = JSON.parse(Buffer.from(hB64, "base64url").toString("utf8"));
    const payloadObj = JSON.parse(Buffer.from(pB64, "base64url").toString("utf8"));
    assert.equal(headerObj.alg, "RS256");
    assert.equal(payloadObj.iss, serviceAccount.client_email);
    assert.equal(payloadObj.scope, "https://www.googleapis.com/auth/androidpublisher");
    const sigValid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      publicKey,
      Buffer.from(sB64, "base64url"),
      new TextEncoder().encode(`${hB64}.${pB64}`)
    );
    assert.equal(sigValid, true, "RS256 JWT assertion MUST verify cleanly against RSA-2048 public key");

    // 2. Direct syncPlayClosedTestingTrack: discovers 'alpha', merges testers@gootester.com preserving existing groups!
    const calls = [];
    const mockPlayFetch = createMockPlayApiFetch({ existingGroups: ["existing-studio-qa@example.com"], observedCalls: calls });
    const directRes = await syncPlayClosedTestingTrack({
      serviceAccount,
      packageName: "com.alice.v12fapp",
      googleGroup: "testers@gootester.com",
      fetchFn: mockPlayFetch
    });
    assert.equal(directRes.ok, true);
    assert.equal(directRes.track, "alpha");
    assert.equal(directRes.latest_version_code, 23);
    assert.equal(directRes.latest_version_name, "2.3.0-closed");
    assert.equal(directRes.edit_committed, true);
    assert.deepEqual(directRes.google_groups, ["existing-studio-qa@example.com", "testers@gootester.com"]);
    assert.equal(directRes.google_group_added, true);
    assert.ok(!JSON.stringify(directRes).includes("PRIVATE KEY"));
    assert.ok(!JSON.stringify(directRes).includes("ya29."));

    // 3. One-Shot Ephemeral Web Sync (`POST /api/app/campaigns/:id/play-auto-sync`) — ZERO private key persistence!
    const webSyncRes = await worker.fetch(
      makeJsonReq("/api/app/campaigns/camp_f_alice/play-auto-sync", {
        method: "POST",
        headers: aliceHeaders,
        body: { service_account_json: JSON.stringify(serviceAccount), auto_launch: true }
      }),
      { ...env, __TEST_FETCH: mockPlayFetch }
    );
    assert.equal(webSyncRes.status, 200);
    const webSyncJson = await webSyncRes.json();
    assert.equal(webSyncJson.ok, true);
    assert.equal(webSyncJson.track, "alpha");
    assert.equal(webSyncJson.latest_version_code, 23);
    assert.equal(webSyncJson.launched, true);
    assert.equal(webSyncJson.zero_key_retention, true);
    assert.equal(webSyncJson.counts_toward_human_testers, false);

    // Verify campaign updated & ZERO private key / access token anywhere in D1 tables!
    const campAfter = await d1.prepare("SELECT * FROM campaigns WHERE id = 'camp_f_alice'").first();
    assert.equal(campAfter.version_code, 23);
    assert.equal(campAfter.play_optin_url, "https://play.google.com/apps/testing/com.alice.v12fapp");
    assert.equal(campAfter.group_confirmed, 1);

    const allAuditDump = JSON.stringify((await d1.prepare("SELECT * FROM audit_logs").all()).results);
    const allSyncDump = JSON.stringify((await d1.prepare("SELECT * FROM play_track_sync_events").all()).results);
    const allObsDump = JSON.stringify((await d1.prepare("SELECT * FROM setup_observations").all()).results);
    for (const dump of [allAuditDump, allSyncDump, allObsDump]) {
      assert.ok(!dump.includes("PRIVATE KEY"), "Private key must NEVER appear in D1");
      assert.ok(!dump.includes("ya29.ephemeral"), "OAuth access token must NEVER appear in D1");
    }

    // 4. Local Delegated Mode: `/play-track-synced` strictly rejects accidental private_key upload (422)
    const secretRejRes = await worker.fetch(
      makeJsonReq("/api/v1/agent/campaigns/camp_f_alice/play-track-synced", {
        method: "POST",
        headers: { Authorization: `Bearer ${aliceKey.raw_key}` },
        body: { track: "alpha", service_account_json: serviceAccount }
      }),
      env
    );
    assert.equal(secretRejRes.status, 422);
    assert.equal((await secretRejRes.json()).error.code, "SECRET_MATERIAL_REJECTED");

    // 5. Local Delegated CLI (`runLocalPlaySyncCli`) runs Google Play locally & posts ONLY non-secret metadata!
    const cliFetch = async (url, init) => {
      if (String(url).startsWith(ORIGIN)) {
        return worker.fetch(new Request(url, init), env);
      }
      return mockPlayFetch(url, init);
    };
    const cliRes = await runLocalPlaySyncCli({
      serviceAccountJson: JSON.stringify(serviceAccount),
      packageName: "com.alice.v12fapp",
      campaignId: "camp_f_alice",
      apiUrl: ORIGIN,
      apiKey: aliceKey.raw_key,
      fetchFn: cliFetch
    });
    assert.equal(cliRes.ok, true);
    assert.equal(cliRes.local_zero_trust, true);
    assert.equal(cliRes.gootester_report.ok, true);
    assert.equal(cliRes.gootester_report.track, "alpha");

    // 6. MCP tool #11 `gootester_sync_play_closed_track` returns zero-trust CLI guidance
    const mcpRes = await worker.fetch(
      makeJsonReq("/api/mcp", {
        method: "POST",
        headers: { Authorization: `Bearer ${aliceKey.raw_key}` },
        body: {
          jsonrpc: "2.0",
          id: 11,
          method: "tools/call",
          params: { name: "gootester_sync_play_closed_track", arguments: { campaign_id: "camp_f_alice" } }
        }
      }),
      env
    );
    assert.equal(mcpRes.status, 200);
    const mcpData = (await mcpRes.json()).result.structuredContent;
    assert.equal(mcpData.mode, "local_delegated_zero_trust");
    assert.ok(mcpData.local_cli_command.includes("scripts/gootester-play-sync.mjs"));
  } finally {
    d1.close();
  }
});

test("WP-F4: SSRF-safe signed webhooks, encrypted secrets, unified JSON/SSE status feed, MCP tool #12 & 1-Command Autopilot", async () => {
  const d1 = createMigratedD1();
  const env = makeEnv(d1);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "gootester_v12f_autopilot_"));
  try {
    await seedV12fFixtures(d1);
    const { serviceAccount } = await generateEphemeralRsaServiceAccount();
    const aliceHeaders = await createCustomerSessionHeaders(env, "usr_f_alice");
    const aliceKey = await createScopedApiKey(env, { id: "usr_f_alice", email_verified: 1 }, {
      label: "Alice Autopilot Key",
      scopes: [...AGENT_API_KEY_SCOPES]
    });

    // 1. SSRF URL guard blocks ALL private, loopback, link-local, metadata, IPv6, integer, and non-HTTPS URLs
    const blockedUrls = [
      "http://hooks.example.com/insecure",
      "https://127.0.0.1/hook",
      "https://localhost/hook",
      "https://10.0.0.5/hook",
      "https://172.16.0.10/hook",
      "https://192.168.1.1/hook",
      "https://169.254.169.254/latest/meta-data",
      "https://[::1]/hook",
      "https://[fc00::1]/hook",
      "https://[fe80::1]/hook",
      "https://metadata.google.internal/computeMetadata/v1/",
      "https://2130706433/hook",
      "https://user:pass@example.test/hook"
    ];
    for (const bad of blockedUrls) {
      const check = validateWebhookTargetUrl(bad);
      assert.equal(check.ok, false, `SSRF guard MUST block ${bad}`);
    }
    assert.equal(validateWebhookTargetUrl("https://hooks.example.com/gootester").ok, true);

    // 2. Register signed webhook via MCP tool #12 `gootester_subscribe_webhook`
    const subRes = await worker.fetch(
      makeJsonReq("/api/mcp", {
        method: "POST",
        headers: { Authorization: `Bearer ${aliceKey.raw_key}` },
        body: {
          jsonrpc: "2.0",
          id: 12,
          method: "tools/call",
          params: {
            name: "gootester_subscribe_webhook",
            arguments: {
              label: "Release Automation Bot",
              target_url: "https://hooks.example.com/v12f-listener",
              campaign_id: "camp_f_alice",
              events: [...VALID_WEBHOOK_EVENTS]
            }
          }
        }
      }),
      env
    );
    assert.equal(subRes.status, 200);
    const subJson = (await subRes.json()).result.structuredContent;
    assert.equal(subJson.ok, true);
    const signingSecret = subJson.signing_secret;
    assert.ok(signingSecret.startsWith("gtwhk_"));

    // Verify AES-256-GCM encryption at rest (ZERO plaintext signing_secret in D1 or GET /webhooks!)
    const dbWh = await d1.prepare("SELECT * FROM customer_webhooks WHERE id = ?").bind(subJson.webhook.id).first();
    assert.ok(dbWh.secret_ciphertext_b64);
    assert.ok(!JSON.stringify(dbWh).includes(signingSecret), "Plaintext webhook signing secret must NEVER be stored in D1");

    const listWhRes = await worker.fetch(makeJsonReq("/api/app/webhooks", { headers: aliceHeaders }), env);
    assert.equal(listWhRes.status, 200);
    const listWhText = await listWhRes.text();
    assert.ok(!listWhText.includes(signingSecret), "GET /api/app/webhooks must NEVER leak signing secret");

    // 3. Trigger Play track sync & verify HMAC-SHA256 signed webhook delivery `X-GOOtester-Signature: sha256=<hmac>`!
    const receivedWebhooks = [];
    const mockOutboundFetch = async (url, init = {}) => {
      if (String(url) === "https://hooks.example.com/v12f-listener") {
        const hdrs = new Headers(init.headers);
        receivedWebhooks.push({
          event: hdrs.get("X-GOOtester-Event"),
          signature: hdrs.get("X-GOOtester-Signature"),
          delivery: hdrs.get("X-GOOtester-Delivery"),
          body: String(init.body || "")
        });
        return new Response(JSON.stringify({ received: true }), { status: 200 });
      }
      return createMockPlayApiFetch()(url, init);
    };

    const syncTrigRes = await worker.fetch(
      makeJsonReq("/api/v1/agent/campaigns/camp_f_alice/play-track-synced", {
        method: "POST",
        headers: { Authorization: `Bearer ${aliceKey.raw_key}` },
        body: { track: "alpha", latest_version_code: 24, latest_version_name: "2.4.0", google_group: "testers@gootester.com" }
      }),
      { ...env, __TEST_FETCH: mockOutboundFetch }
    );
    assert.equal(syncTrigRes.status, 200);
    assert.equal(receivedWebhooks.length, 1);
    assert.equal(receivedWebhooks[0].event, "setup.play_track.synced");
    const expectedSig = `sha256=${await hmacSha256Hex(signingSecret, receivedWebhooks[0].body)}`;
    assert.equal(receivedWebhooks[0].signature, expectedSig, "HMAC-SHA256 webhook signature must match byte-for-byte");

    // 4. Unified Events Feed in BOTH JSON and SSE (`Accept: text/event-stream`) formats
    const feedJsonRes = await worker.fetch(
      makeJsonReq("/api/v1/agent/campaigns/camp_f_alice/events-feed", {
        headers: { Authorization: `Bearer ${aliceKey.raw_key}` }
      }),
      env
    );
    assert.equal(feedJsonRes.status, 200);
    const feedJson = await feedJsonRes.json();
    assert.equal(feedJson.ok, true);
    assert.ok(feedJson.events.some((e) => e.event_type === "setup.play_track.synced"));
    assert.ok(feedJson.events.some((e) => e.event_type === "webhook.delivery"));

    const feedSseRes = await worker.fetch(
      makeJsonReq("/api/v1/agent/campaigns/camp_f_alice/events-feed", {
        headers: { Authorization: `Bearer ${aliceKey.raw_key}`, Accept: "text/event-stream" }
      }),
      env
    );
    assert.equal(feedSseRes.status, 200);
    assert.ok((feedSseRes.headers.get("Content-Type") || "").includes("text/event-stream"));
    const sseText = await feedSseRes.text();
    assert.ok(sseText.includes("event: setup.play_track.synced"));
    assert.ok(sseText.includes("event: feed.snapshot_complete"));

    // 5. End-to-End 1-Command Autopilot (`scripts/gootester-autopilot.mjs`)!
    // Write a synthetic APK file & seed approved identity; simulate P780 finishing job + uploading PNG screenshot on first diagnostics poll!
    await d1
      .prepare(
        `INSERT INTO qa_approved_identities (id, device_id, opaque_id, display_label, status)
         VALUES ('aid_f4_auto', ?, 'qa_acct_01', 'QA 01', 'enabled')`
      )
      .bind(DEVICE_ID)
      .run();

    const apkFilePath = path.join(tmpDir, "app-staging.apk");
    fs.writeFileSync(apkFilePath, Buffer.from("PK\x03\x04AUTOPILOT_APK_BYTES_V12F"));
    const screenshotsOutDir = path.join(tmpDir, "screenshots");
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xca, 0xfe, 0xba, 0xbe]);
    const pngSha = await sha256BytesHex(pngBytes);
    let simulatedP780Completed = false;

    const autopilotFetch = async (url, init = {}) => {
      const u = String(url);
      if (u.startsWith(ORIGIN)) {
        // When autopilot polls diagnostics the first time, run the simulated P780 worker cycle!
        if (u.includes("/diagnostics") && !simulatedP780Completed) {
          simulatedP780Completed = true;
          const pRes = await signedWorkerPost(env, "/api/worker/v2/poll", {
            device_id: DEVICE_ID,
            supported_operations: ["sequential_identity_qa"]
          });
          const pJson = await pRes.json();
          if (pJson.job) {
            const j = pJson.job;
            const artUp = await signedWorkerPost(env, "/api/worker/v2/artifacts/upload", {
              job_id: j.job_id,
              attempt_no: j.attempt_no,
              fencing_token: j.fencing_token,
              lease_token: j.lease_token,
              artifact_id: "art_auto_shot_01",
              kind: "screenshot",
              case_id: "shot_01_launch",
              opaque_id: "qa_acct_01",
              sha256: pngSha,
              redacted: true,
              content_type: "image/png",
              content_base64: bytesToBase64(pngBytes)
            });
            const artUpJson = await artUp.json();
            await signedWorkerPost(
              env,
              "/api/worker/v2/complete",
              {
                job_id: j.job_id,
                device_id: DEVICE_ID,
                campaign_id: j.campaign_id,
                release_id: j.release_id,
                attempt_no: j.attempt_no,
                fencing_token: j.fencing_token,
                lease_token: j.lease_token,
                outcome: "passed",
                observed_package: j.app_package,
                observed_version_code: 25,
                observed_version_name: "2.5.0",
                metrics: { ram_pss_mb: 61, ram_status: "measured", jank_pct: 1.2, jank_status: "measured", crash_count: 0, crash_status: "measured", anr_count: 0, anr_status: "measured" },
                steps: [{ case_id: "smoke", passed: true }],
                identity_results: [{ opaque_id: "qa_acct_01", sequence_no: 1, lifecycle_state: "completed", session_verified: true }],
                artifacts: [
                  {
                    artifact_id: "art_auto_shot_01",
                    kind: "screenshot",
                    case_id: "shot_01_launch",
                    opaque_id: "qa_acct_01",
                    storage_ref: artUpJson.storage_ref,
                    r2_object_key: artUpJson.r2_object_key,
                    content_type: "image/png",
                    storage_backend: "r2_object",
                    sha256: pngSha,
                    byte_size: pngBytes.byteLength,
                    redacted: true,
                    status: "present"
                  }
                ],
                manifest_sha256: await sha256Hex("manifest_autopilot_f4")
              },
              { fetchFn: mockOutboundFetch }
            );
          }
        }
        return worker.fetch(new Request(u, init), { ...env, __TEST_FETCH: mockOutboundFetch });
      }
      return mockOutboundFetch(url, init);
    };

    const autoRes = await runGootesterAutopilot({
      apiUrl: ORIGIN,
      apiKey: aliceKey.raw_key,
      appPackage: "com.alice.v12fapp",
      appName: "Alice V12F App",
      versionCode: 25,
      versionName: "2.5.0",
      apkPath: apkFilePath,
      serviceAccountJson: JSON.stringify(serviceAccount),
      screenshotsDir: screenshotsOutDir,
      maxPollAttempts: 3,
      pollIntervalMs: 0,
      fetchFn: autopilotFetch,
      sleepFn: async () => {}
    });

    assert.equal(autoRes.ok, true, `Autopilot failed: ${JSON.stringify(autoRes)}`);
    assert.equal(autoRes.campaign_id, "camp_f_alice");
    assert.equal(autoRes.play_sync.ok, true);
    assert.equal(autoRes.diagnostics_summary.job_status, "succeeded");
    assert.equal(autoRes.downloaded_screenshots.length, 1);
    assert.equal(fs.existsSync(autoRes.downloaded_screenshots[0].saved_path), true);
    assert.deepEqual(new Uint8Array(fs.readFileSync(autoRes.downloaded_screenshots[0].saved_path)), pngBytes);
    assert.equal(autoRes.counts_toward_human_testers, false);

    // Verify `qa.p780_run.completed` webhook was ALSO delivered & HMAC-signed!
    const qaHook = receivedWebhooks.find((w) => w.event === "qa.p780_run.completed");
    assert.ok(qaHook, "Expected qa.p780_run.completed signed webhook delivery");
    assert.equal(qaHook.signature, `sha256=${await hmacSha256Hex(signingSecret, qaHook.body)}`);

    // 6. Delete webhook via DELETE /api/app/webhooks/:id
    const delRes = await worker.fetch(
      makeJsonReq(`/api/app/webhooks/${subJson.webhook.id}`, { method: "DELETE", headers: aliceHeaders }),
      env
    );
    assert.equal(delRes.status, 200);
    assert.equal((await delRes.json()).deleted, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    d1.close();
  }
});
