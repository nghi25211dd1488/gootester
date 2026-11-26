import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import {
  MIGRATIONS_DIR,
  MIGRATION_FILES,
  REPO_ROOT,
  applyMigrationsAndBackfill,
  scanSqlForDestructiveDdl,
} from "../scripts/migrate_reconcile.mjs";
import { createMigratedD1 } from "./helpers/local_d1.mjs";
import {
  createInMemoryR2Bucket,
  createStreamingSha256,
  generateR2PresignedPutUrl,
  sha256BytesHex,
  streamUploadApkToR2,
} from "../src/lib/r2_storage_v12d.js";
import {
  agentUploadReleaseBinary,
  customerUploadReleaseBinary,
  finalizeUploadedReleaseApk,
} from "../src/lib/agent_api_v12e.js";
import { AGENT_API_KEY_SCOPES, createScopedApiKey } from "../src/lib/auth_security.js";

function makeChunkedStream(bytes, chunkSize = 128 * 1024) {
  let offset = 0;
  return new ReadableStream({
    pull(controller) {
      if (offset >= bytes.byteLength) {
        controller.close();
        return;
      }
      const end = Math.min(bytes.byteLength, offset + chunkSize);
      controller.enqueue(bytes.subarray(offset, end));
      offset = end;
    },
  });
}

function makeFakeApkBytes(totalSize, { marker = null, markerAtTail = false, validZip = true } = {}) {
  const bytes = new Uint8Array(totalSize);
  if (validZip && totalSize >= 4) {
    bytes[0] = 0x50;
    bytes[1] = 0x4b;
    bytes[2] = 0x03;
    bytes[3] = 0x04;
  }
  // Fill deterministic non-zero pattern across payload so SHA-256 tests real content
  for (let i = 4; i < totalSize; i += 4093) {
    bytes[i] = (i * 31 + 17) & 0xff;
  }
  if (marker) {
    const encoded = new TextEncoder().encode(marker);
    const pos = markerAtTail
      ? Math.max(4, totalSize - encoded.byteLength - 64)
      : Math.min(32, Math.max(4, totalSize - encoded.byteLength));
    bytes.set(encoded, pos);
  }
  return bytes;
}

test("WAVE2-SCHEMA-1: Migration 0012 applies cleanly on fresh, pre-0012 & schema.sql DBs and is 100% idempotent", () => {
  const m12Path = path.join(MIGRATIONS_DIR, "0012_v12_wave2_hardening.sql");
  assert.ok(fs.existsSync(m12Path), "0012_v12_wave2_hardening.sql must exist");
  const m12Sql = fs.readFileSync(m12Path, "utf8");
  assert.equal(scanSqlForDestructiveDdl(m12Sql, "0012_v12_wave2_hardening.sql"), true);

  // 1. Fresh migrated D1 via migrate_reconcile.mjs
  const freshD1 = createMigratedD1();
  try {
    const migRow = freshD1.rawDb
      .prepare("SELECT version, checksum_sha256 FROM schema_migrations WHERE version = '0012_v12_wave2_hardening'")
      .get();
    assert.ok(migRow, "0012_v12_wave2_hardening must be recorded in schema_migrations");
    assert.match(migRow.checksum_sha256, /^[0-9a-f]{64}$/);

    // Rerun idempotency
    const rerun = applyMigrationsAndBackfill(freshD1.rawDb);
    assert.equal(rerun.reconciliation_ok, true);
    const step12 = rerun.migration_steps.find((s) => s.version === "0012_v12_wave2_hardening");
    assert.equal(step12.status, "already_applied");
  } finally {
    freshD1.close();
  }

  // 2. Pre-0012 DB (0001..0011 applied directly as Wrangler D1 would) -> apply 0012 standalone & rerun
  const upgradedDb = new DatabaseSync(":memory:");
  try {
    upgradedDb.exec("PRAGMA foreign_keys = ON;");
    for (const m of MIGRATION_FILES.slice(0, 11)) {
      upgradedDb.exec(fs.readFileSync(m.filePath, "utf8"));
    }
    upgradedDb.exec(m12Sql);
    upgradedDb.exec(m12Sql); // idempotent double execution

    const rep = applyMigrationsAndBackfill(upgradedDb);
    assert.equal(rep.reconciliation_ok, true, JSON.stringify(rep, null, 2));
    assert.equal(rep.schema_migrations.length, MIGRATION_FILES.length);
  } finally {
    upgradedDb.close();
  }

  // 3. Canonical schema.sql parity check
  const schemaDb = new DatabaseSync(":memory:");
  try {
    schemaDb.exec(fs.readFileSync(path.join(REPO_ROOT, "schema.sql"), "utf8"));
    const indexNames = new Set(
      schemaDb
        .prepare("SELECT name FROM sqlite_master WHERE type = 'index'")
        .all()
        .map((r) => r.name)
    );
    const expectedIndexes = [
      "idx_payment_orders_unique_active_payment",
      "idx_qa_jobs_lease_started",
      "idx_refund_retest_cases_user_created",
      "idx_qa_account_leases_status_exp",
      "idx_qa_account_pool_status_cd",
      "idx_service_windows_status_end",
      "idx_support_cases_order_id",
      "idx_rate_limits_window_start",
      "idx_sessions_expires_at",
      "idx_qa_artifacts_r2_prune",
    ];
    for (const idx of expectedIndexes) {
      assert.ok(indexNames.has(idx), `schema.sql missing expected index ${idx}`);
    }
    const briefTbl = schemaDb
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'campaign_tester_briefs'")
      .get();
    assert.ok(briefTbl, "schema.sql missing campaign_tester_briefs table");
  } finally {
    schemaDb.close();
  }
});

test("WAVE2-SCHEMA-2: EXPLAIN QUERY PLAN uses all 9 hot-path indexes & duplicate active dodo_payment_id is blocked", async () => {
  // Apply raw SQL migrations 0001..0012 directly (exact Wrangler production migration path)
  const rawDb = new DatabaseSync(":memory:");
  try {
    rawDb.exec("PRAGMA foreign_keys = ON;");
    for (const m of MIGRATION_FILES) {
      rawDb.exec(fs.readFileSync(m.filePath, "utf8"));
    }

    const planChecks = [
      {
        label: "qa_jobs_lease_started",
        sql: "EXPLAIN QUERY PLAN SELECT * FROM qa_jobs WHERE lease_started_at IS NOT NULL ORDER BY lease_started_at DESC LIMIT 10",
        expectedIndex: "idx_qa_jobs_lease_started",
      },
      {
        label: "refund_retest_cases_user_created",
        sql: "EXPLAIN QUERY PLAN SELECT * FROM refund_retest_cases WHERE user_id = 'u_1' ORDER BY created_at DESC",
        expectedIndex: "idx_refund_retest_cases_user_created",
      },
      {
        label: "qa_account_leases_status_exp",
        sql: "EXPLAIN QUERY PLAN SELECT * FROM qa_account_leases WHERE status = 'leased' AND expires_at < '2026-12-01'",
        expectedIndex: "idx_qa_account_leases_status_exp",
      },
      {
        label: "qa_account_pool_status_cd",
        sql: "EXPLAIN QUERY PLAN SELECT * FROM qa_account_pool WHERE status = 'cooldown' AND cooldown_until < '2026-12-01'",
        expectedIndex: "idx_qa_account_pool_status_cd",
      },
      {
        label: "service_windows_status_end",
        sql: "EXPLAIN QUERY PLAN SELECT * FROM service_windows WHERE status = 'active' AND service_end_at < '2026-12-01'",
        expectedIndex: "idx_service_windows_status_end",
      },
      {
        label: "support_cases_order_id",
        sql: "EXPLAIN QUERY PLAN SELECT * FROM support_cases WHERE order_id = 'ord_1'",
        expectedIndex: "idx_support_cases_order_id",
      },
      {
        label: "rate_limits_window_start",
        sql: "EXPLAIN QUERY PLAN SELECT * FROM rate_limits WHERE window_start < '2026-12-01'",
        expectedIndex: "idx_rate_limits_window_start",
      },
      {
        label: "sessions_expires_at",
        sql: "EXPLAIN QUERY PLAN SELECT * FROM sessions WHERE expires_at < '2026-12-01'",
        expectedIndex: "idx_sessions_expires_at",
      },
      {
        label: "qa_artifacts_r2_prune",
        sql: "EXPLAIN QUERY PLAN SELECT * FROM qa_artifacts WHERE storage_backend = 'r2_object' AND artifact_status = 'present' AND created_at < '2026-10-01'",
        expectedIndex: "idx_qa_artifacts_r2_prune",
      },
    ];

    for (const check of planChecks) {
      const rows = rawDb.prepare(check.sql).all();
      const details = rows.map((r) => r.detail).join(" | ");
      assert.ok(
        details.includes(check.expectedIndex),
        `Expected ${check.label} query plan to use ${check.expectedIndex}, got: ${details}`
      );
    }

    // Verify idx_payment_orders_unique_active_payment blocks duplicate active payment IDs
    rawDb.exec(`
      INSERT INTO users (id, email, name, email_verified, role)
      VALUES ('u_pay_1', 'pay1@example.test', 'Pay User', 1, 'customer');

      INSERT INTO payment_orders (
        id, user_id, user_email, plan_tier, amount_usd, amount_cents, provider, environment,
        dodo_payment_id, status, lifecycle_state
      ) VALUES (
        'ord_active_1', 'u_pay_1', 'pay1@example.test', 'standard', 24, 2400, 'dodopayments', 'live',
        'pay_w2_unique_001', 'paid', 'paid'
      );
    `);

    assert.throws(
      () =>
        rawDb
          .prepare(
            `INSERT INTO payment_orders (
               id, user_id, user_email, plan_tier, amount_usd, amount_cents, provider, environment,
               dodo_payment_id, status, lifecycle_state
             ) VALUES (
               'ord_active_dup', 'u_pay_1', 'pay1@example.test', 'standard', 24, 2400, 'dodopayments', 'live',
               'pay_w2_unique_001', 'paid', 'paid'
             )`
          )
          .run(),
      /UNIQUE constraint failed/
    );

    // Quarantined 'review_required' order is still allowed by partial unique index predicate
    rawDb
      .prepare(
        `INSERT INTO payment_orders (
           id, user_id, user_email, plan_tier, amount_usd, amount_cents, provider, environment,
           dodo_payment_id, status, lifecycle_state
         ) VALUES (
           'ord_quarantined_dup', 'u_pay_1', 'pay1@example.test', 'standard', 24, 2400, 'dodopayments', 'live',
           'pay_w2_unique_001', 'paid', 'review_required'
         )`
      )
      .run();
    const quarantinedRow = rawDb
      .prepare("SELECT lifecycle_state FROM payment_orders WHERE id = 'ord_quarantined_dup'")
      .get();
    assert.equal(quarantinedRow.lifecycle_state, "review_required");
  } finally {
    rawDb.close();
  }
});

test("WAVE2-SCHEMA-3: campaign_tester_briefs defaults, CHECK constraints & ON DELETE CASCADE", async () => {
  const d1 = createMigratedD1();
  try {
    await d1
      .prepare("INSERT INTO users (id, email, name, email_verified, role) VALUES ('u_br_1', 'brief@example.test', 'Brief Dev', 1, 'customer')")
      .run();
    await d1
      .prepare(
        `INSERT INTO campaigns (id, user_id, app_package, app_name, plan_tier, payment_status, status)
         VALUES ('camp_br_1', 'u_br_1', 'com.example.briefapp', 'Brief App', 'standard', 'paid', 'active')`
      )
      .run();

    // Valid defaults
    await d1.prepare("INSERT INTO campaign_tester_briefs (campaign_id) VALUES ('camp_br_1')").run();
    const row = await d1.prepare("SELECT * FROM campaign_tester_briefs WHERE campaign_id = 'camp_br_1'").first();
    assert.equal(row.app_pricing_type, "free");
    assert.equal(row.login_type, "none");
    assert.equal(row.promo_codes_count, 0);
    assert.ok(row.created_at);
    assert.ok(row.updated_at);

    // Valid update with encrypted payload fields & allowed enum values
    await d1
      .prepare(
        `UPDATE campaign_tester_briefs
         SET app_pricing_type = 'paid',
             login_type = 'phone_otp',
             access_notes_cipher_b64 = 'Y2lwaGVyX25vdGVz',
             access_notes_iv_b64 = 'aXZfMTJfYnl0ZXM=',
             access_notes_preview = 'Use demo login flow...',
             promo_codes_cipher_b64 = 'Y2lwaGVyX3Byb21v',
             promo_codes_iv_b64 = 'aXZfcHJvbW9fMTI=',
             promo_codes_count = 15,
             release_notes_for_testers = 'Hotfix v1.2.1 fixes checkout screen.',
             updated_by = 'u_br_1'
         WHERE campaign_id = 'camp_br_1'`
      )
      .run();

    // CHECK constraint rejects invalid app_pricing_type
    await assert.rejects(
      d1
        .prepare("UPDATE campaign_tester_briefs SET app_pricing_type = 'enterprise_invalid' WHERE campaign_id = 'camp_br_1'")
        .run(),
      /CHECK constraint failed/
    );

    // CHECK constraint rejects invalid login_type
    await assert.rejects(
      d1
        .prepare("UPDATE campaign_tester_briefs SET login_type = 'biometric_invalid' WHERE campaign_id = 'camp_br_1'")
        .run(),
      /CHECK constraint failed/
    );

    // FK constraint rejects unknown campaign_id
    await assert.rejects(
      d1.prepare("INSERT INTO campaign_tester_briefs (campaign_id) VALUES ('camp_missing_999')").run(),
      /FOREIGN KEY constraint failed/
    );

    // ON DELETE CASCADE cleans up brief when parent campaign is deleted
    await d1.prepare("DELETE FROM campaigns WHERE id = 'camp_br_1'").run();
    const afterDelete = await d1
      .prepare("SELECT * FROM campaign_tester_briefs WHERE campaign_id = 'camp_br_1'")
      .first();
    assert.equal(afterDelete, null);
  } finally {
    d1.close();
  }
});

test("WAVE2-R2-1: createStreamingSha256 matches WebCrypto sha256BytesHex across boundary block lengths", async () => {
  const testLengths = [0, 1, 55, 56, 63, 64, 65, 127, 128, 70000];
  for (const len of testLengths) {
    const data = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      data[i] = (i * 73 + 19) & 0xff;
    }
    const expected = await sha256BytesHex(data);
    const hasher = createStreamingSha256();
    // Feed in uneven chunks (17 bytes, 1024 bytes, etc.) to exercise partial block stitching
    let offset = 0;
    let step = 17;
    while (offset < len) {
      const end = Math.min(len, offset + step);
      await hasher.update(data.subarray(offset, end));
      offset = end;
      step = step === 17 ? 1021 : 4099;
    }
    const observed = await hasher.digestHex();
    assert.equal(observed, expected, `Streaming SHA-256 mismatch at byteLength=${len}`);
  }
});

test("WAVE2-R2-2: streamUploadApkToR2 multipart (>=6 MiB) succeeds, aborts on .aab/SHA/413, and supports standard in-memory R2", async () => {
  // 1. Simulated R2 bucket with createMultipartUpload
  const mpBucket = createInMemoryR2Bucket({ multipart: true });
  const mpEnv = { APP_ENV: "test", QA_ARTIFACTS_BUCKET: mpBucket };

  // 1a. 6.2 MiB valid APK stream -> 2 parts (5 MiB + 1.2 MiB), exact SHA-256 & byte integrity
  const validSize = 6 * 1024 * 1024 + 200 * 1024;
  const validApk = makeFakeApkBytes(validSize, { validZip: true });
  const expectedSha = await sha256BytesHex(validApk);

  const okReq = new Request("https://dashboard.gootester.com/api/app/campaigns/camp_mp/releases/upload-binary", {
    method: "PUT",
    headers: { "Content-Type": "application/vnd.android.package-archive" },
    body: makeChunkedStream(validApk, 128 * 1024),
    duplex: "half",
  });
  const okRes = await streamUploadApkToR2(mpEnv, okReq, {
    declaredSha: expectedSha,
    stagingKeyPrefix: "apks/camp_mp/v10_",
  });
  assert.equal(okRes.ok, true, JSON.stringify(okRes));
  assert.equal(okRes.status, 201);
  assert.equal(okRes.upload_mode, "r2_multipart_stream");
  assert.equal(okRes.parts_count, 2);
  assert.equal(okRes.byte_size, validSize);
  assert.equal(okRes.sha256, expectedSha);
  assert.ok(okRes.r2_object_key.startsWith("apks/camp_mp/v10_"));
  assert.ok(okRes.r2_object_key.endsWith(".apk"));
  assert.equal(mpBucket._size(), 1);
  assert.equal(mpBucket._multipartStats().active_count, 0);

  const storedObj = await mpBucket.get(okRes.r2_object_key);
  assert.equal(storedObj.size, validSize);
  const storedBytes = new Uint8Array(await storedObj.arrayBuffer());
  assert.equal(await sha256BytesHex(storedBytes), expectedSha);

  // Clean out valid object before testing abort cleanup counts
  await mpBucket.delete(okRes.r2_object_key);
  assert.equal(mpBucket._size(), 0);

  // 1b. 6.1 MiB .aab with BundleConfig.pb at the tail (detected AFTER Part 1 already flushed at 5 MiB) -> aborts & cleans up!
  const aabBytes = makeFakeApkBytes(6 * 1024 * 1024 + 100 * 1024, {
    validZip: true,
    marker: "BundleConfig.pb",
    markerAtTail: true,
  });
  const aabReq = new Request("https://dashboard.gootester.com/upload", {
    method: "PUT",
    body: makeChunkedStream(aabBytes, 128 * 1024),
    duplex: "half",
  });
  const aabRes = await streamUploadApkToR2(mpEnv, aabReq, { stagingKeyPrefix: "apks/camp_mp/" });
  assert.equal(aabRes.ok, false);
  assert.equal(aabRes.status, 422);
  assert.equal(aabRes.code, "AAB_REQUIRES_UNIVERSAL_APK");
  assert.equal(mpBucket._size(), 0, "Aborted .aab multipart upload must leave zero R2 objects");
  assert.equal(mpBucket._multipartStats().active_count, 0);
  assert.equal(mpBucket._multipartStats().aborted_count, 1);

  // 1c. 6.1 MiB valid APK with bad declaredSha -> aborts multipart & leaves zero objects
  const badShaReq = new Request("https://dashboard.gootester.com/upload", {
    method: "PUT",
    body: makeChunkedStream(validApk, 256 * 1024),
    duplex: "half",
  });
  const badShaRes = await streamUploadApkToR2(mpEnv, badShaReq, {
    declaredSha: "0".repeat(64),
    stagingKeyPrefix: "apks/camp_mp/",
  });
  assert.equal(badShaRes.ok, false);
  assert.equal(badShaRes.status, 422);
  assert.equal(badShaRes.code, "APK_SHA256_MISMATCH");
  assert.equal(badShaRes.observed_sha256, expectedSha);
  assert.equal(mpBucket._size(), 0);
  assert.equal(mpBucket._multipartStats().active_count, 0);
  assert.equal(mpBucket._multipartStats().aborted_count, 2);

  // 1d. 6.2 MiB stream exceeding maxBytes=5.5 MiB mid-stream (without Content-Length) -> 413 + multipart abort!
  const overReq = new Request("https://dashboard.gootester.com/upload", {
    method: "PUT",
    body: makeChunkedStream(validApk, 128 * 1024),
    duplex: "half",
  });
  const overRes = await streamUploadApkToR2(mpEnv, overReq, {
    maxBytes: 5 * 1024 * 1024 + 512 * 1024,
    stagingKeyPrefix: "apks/camp_mp/",
  });
  assert.equal(overRes.ok, false);
  assert.equal(overRes.status, 413);
  assert.equal(overRes.code, "APK_TOO_LARGE");
  assert.equal(mpBucket._size(), 0);
  assert.equal(mpBucket._multipartStats().active_count, 0);
  assert.equal(mpBucket._multipartStats().aborted_count, 3);

  // 1e. Non-ZIP stream rejected immediately with 422 INVALID_APK_BINARY
  const nonZipReq = new Request("https://dashboard.gootester.com/upload", {
    method: "PUT",
    body: makeChunkedStream(makeFakeApkBytes(32 * 1024, { validZip: false }), 4096),
    duplex: "half",
  });
  const nonZipRes = await streamUploadApkToR2(mpEnv, nonZipReq, { stagingKeyPrefix: "apks/camp_mp/" });
  assert.equal(nonZipRes.ok, false);
  assert.equal(nonZipRes.status, 422);
  assert.equal(nonZipRes.code, "INVALID_APK_BINARY");
  assert.equal(mpBucket._size(), 0);

  // 2. Standard in-memory R2 bucket (without createMultipartUpload) works seamlessly
  const memBucket = createInMemoryR2Bucket();
  const memEnv = { APP_ENV: "test", QA_ARTIFACTS_BUCKET: memBucket };
  const smallApk = makeFakeApkBytes(128 * 1024, { validZip: true });
  const smallSha = await sha256BytesHex(smallApk);
  const memReq = new Request("https://dashboard.gootester.com/upload", {
    method: "PUT",
    body: makeChunkedStream(smallApk, 32 * 1024),
    duplex: "half",
  });
  const memRes = await streamUploadApkToR2(memEnv, memReq, {
    declaredSha: smallSha,
    stagingKeyPrefix: "apks/camp_mem/",
  });
  assert.equal(memRes.ok, true);
  assert.equal(memRes.upload_mode, "r2_single_put");
  assert.equal(memRes.parts_count, 1);
  assert.equal(memRes.sha256, smallSha);
  assert.equal(memBucket._size(), 1);

  // 3. Production without QA_ARTIFACTS_BUCKET fails closed 503 R2_BUCKET_UNBOUND
  const unboundReq = new Request("https://dashboard.gootester.com/upload", {
    method: "PUT",
    body: smallApk,
  });
  const unboundRes = await streamUploadApkToR2({ APP_ENV: "production" }, unboundReq, {});
  assert.equal(unboundRes.ok, false);
  assert.equal(unboundRes.status, 503);
  assert.equal(unboundRes.code, "R2_BUCKET_UNBOUND");
});

test("WAVE2-R2-3: agentUploadReleaseBinary & customerUploadReleaseBinary stream >=6 MiB multipart & clean up R2 on immutability conflict", async () => {
  const d1 = createMigratedD1();
  const mpBucket = createInMemoryR2Bucket({ multipart: true });
  const env = { DB: d1, APP_ENV: "test", QA_ARTIFACTS_BUCKET: mpBucket };
  try {
    await d1
      .prepare("INSERT INTO users (id, email, name, email_verified, role) VALUES ('u_up_1', 'uploader@example.test', 'Uploader', 1, 'customer')")
      .run();
    await d1
      .prepare(
        `INSERT INTO campaigns (id, user_id, app_package, app_name, version_name, version_code, plan_tier, payment_status, status)
         VALUES ('camp_up_1', 'u_up_1', 'com.example.largeapk', 'Large APK App', '1.0.0', 1, 'standard', 'paid', 'active')`
      )
      .run();

    const apiKey = await createScopedApiKey(env, { id: "u_up_1", email_verified: 1 }, {
      label: "Upload Test Key",
      scopes: [...AGENT_API_KEY_SCOPES],
    });
    const apiKeyCtx = { id: apiKey.id, user_id: "u_up_1", scopes: [...AGENT_API_KEY_SCOPES], campaign_id: null };

    const apkV1 = makeFakeApkBytes(6 * 1024 * 1024 + 64 * 1024, { validZip: true });
    const shaV1 = await sha256BytesHex(apkV1);

    // Agent multipart upload for v10
    const agentReq = new Request(
      "https://dashboard.gootester.com/api/v1/agent/releases/upload-binary?campaign_id=camp_up_1&version_code=10&version_name=1.10.0",
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/vnd.android.package-archive",
          "X-Apk-Sha256": shaV1,
        },
        body: makeChunkedStream(apkV1, 256 * 1024),
        duplex: "half",
      }
    );
    const agentRes = await agentUploadReleaseBinary(env, apiKeyCtx, agentReq);
    assert.equal(agentRes.ok, true, JSON.stringify(agentRes));
    assert.equal(agentRes.status, 201);
    assert.equal(agentRes.release.apk_sha256, shaV1);
    assert.equal(agentRes.release.apk_size_bytes, apkV1.byteLength);
    assert.equal(agentRes.r2_storage.upload_mode, "r2_multipart_stream");
    assert.equal(agentRes.r2_storage.parts_count, 2);
    assert.equal(mpBucket._size(), 1);

    // Different binary WITHOUT X-Apk-Sha256 header for same (10, 1.10.0) -> 409 RELEASE_BINARY_IMMUTABLE + orphan R2 key cleaned up!
    const apkV1Tampered = makeFakeApkBytes(16 * 1024, { validZip: true, marker: "different_build" });
    const conflictReq = new Request(
      "https://dashboard.gootester.com/api/app/campaigns/camp_up_1/releases/upload-binary?version_code=10&version_name=1.10.0",
      {
        method: "PUT",
        headers: { "Content-Type": "application/vnd.android.package-archive" },
        body: makeChunkedStream(apkV1Tampered, 4096),
        duplex: "half",
      }
    );
    const conflictRes = await customerUploadReleaseBinary(env, { id: "u_up_1", role: "customer" }, "camp_up_1", conflictReq);
    assert.equal(conflictRes.ok, false);
    assert.equal(conflictRes.status, 409);
    assert.equal(conflictRes.code, "RELEASE_BINARY_IMMUTABLE");
    assert.equal(mpBucket._size(), 1, "Rejected immutable conflict upload must delete staged R2 object");

    // Re-uploading identical binary for same release reuses existing key with zero duplicate R2 objects
    const replayReq = new Request(
      "https://dashboard.gootester.com/api/app/campaigns/camp_up_1/releases/upload-binary?version_code=10&version_name=1.10.0",
      {
        method: "PUT",
        headers: { "Content-Type": "application/vnd.android.package-archive", "X-Apk-Sha256": shaV1 },
        body: makeChunkedStream(apkV1, 512 * 1024),
        duplex: "half",
      }
    );
    const replayRes = await customerUploadReleaseBinary(env, { id: "u_up_1", role: "customer" }, "camp_up_1", replayReq);
    assert.equal(replayRes.ok, true);
    assert.equal(replayRes.release.apk_r2_key, agentRes.release.apk_r2_key);
    assert.equal(mpBucket._size(), 1, "Identical binary replay must not leak duplicate R2 objects");
  } finally {
    d1.close();
  }
});

test("WAVE2-R2-4: generateR2PresignedPutUrl (SigV4 + 503 unconfigured) & finalizeUploadedReleaseApk", async () => {
  // 1. Unconfigured S3 env returns 503 R2_PRESIGNED_UNCONFIGURED
  const unconf = await generateR2PresignedPutUrl(
    { APP_ENV: "production" },
    { objectKey: "apks/camp_pre_1/v2_direct.apk" }
  );
  assert.equal(unconf.ok, false);
  assert.equal(unconf.status, 503);
  assert.equal(unconf.code, "R2_PRESIGNED_UNCONFIGURED");

  // 2. Configured S3 env produces deterministic AWS SigV4 presigned PUT URL
  const signedEnv = {
    APP_ENV: "production",
    R2_ACCOUNT_ID: "acct1234567890abcdef",
    R2_S3_ACCESS_KEY_ID: "synthetic_r2_access_key_id",
    R2_S3_SECRET_ACCESS_KEY: "synthetic_r2_secret_access_key_value",
  };
  const signed = await generateR2PresignedPutUrl(signedEnv, {
    objectKey: "apks/camp_pre_1/v2_direct.apk",
    contentType: "application/vnd.android.package-archive",
    expiresInSec: 600,
    nowMs: Date.UTC(2026, 10, 26, 12, 0, 0),
  });
  assert.equal(signed.ok, true, JSON.stringify(signed));
  assert.equal(signed.method, "PUT");
  assert.equal(signed.expires_in, 600);
  const parsed = new URL(signed.url);
  assert.equal(parsed.protocol, "https:");
  assert.equal(parsed.host, "acct1234567890abcdef.r2.cloudflarestorage.com");
  assert.equal(parsed.pathname, "/gootester-evidence/apks/camp_pre_1/v2_direct.apk");
  assert.equal(parsed.searchParams.get("X-Amz-Algorithm"), "AWS4-HMAC-SHA256");
  assert.equal(
    parsed.searchParams.get("X-Amz-Credential"),
    "synthetic_r2_access_key_id/20261126/auto/s3/aws4_request"
  );
  assert.equal(parsed.searchParams.get("X-Amz-Date"), "20261126T120000Z");
  assert.equal(parsed.searchParams.get("X-Amz-Expires"), "600");
  assert.equal(parsed.searchParams.get("X-Amz-SignedHeaders"), "content-type;host");
  assert.match(parsed.searchParams.get("X-Amz-Signature") || "", /^[0-9a-f]{64}$/);

  // Traversal key rejected 400
  const badKey = await generateR2PresignedPutUrl(signedEnv, { objectKey: "apks/camp_pre_1/../other.apk" });
  assert.equal(badKey.ok, false);
  assert.equal(badKey.status, 400);
  assert.equal(badKey.code, "INVALID_OBJECT_KEY");

  // 3. finalizeUploadedReleaseApk verifies bucket.head, head/tail ZIP/.aab, SHA-256, scoping & immutability
  const d1 = createMigratedD1();
  const bucket = createInMemoryR2Bucket();
  const env = { DB: d1, APP_ENV: "test", QA_ARTIFACTS_BUCKET: bucket };
  try {
    await d1
      .prepare("INSERT INTO users (id, email, name, email_verified, role) VALUES ('u_fin_1', 'fin@example.test', 'Fin Dev', 1, 'customer')")
      .run();
    await d1
      .prepare(
        `INSERT INTO campaigns (id, user_id, app_package, app_name, version_name, version_code, plan_tier, payment_status, status)
         VALUES ('camp_fin_1', 'u_fin_1', 'com.example.presign', 'Presign App', '1.0.0', 1, 'standard', 'paid', 'active')`
      )
      .run();
    const user = { id: "u_fin_1", role: "customer" };

    // Cross-campaign key blocked 403
    const crossCamp = await finalizeUploadedReleaseApk(env, user, "camp_fin_1", {
      object_key: "apks/camp_other/v2.apk",
      version_code: 2,
      version_name: "1.2.0",
    });
    assert.equal(crossCamp.ok, false);
    assert.equal(crossCamp.status, 403);
    assert.equal(crossCamp.code, "FORBIDDEN_OBJECT_KEY");

    // Missing R2 object returns 404
    const missingObj = await finalizeUploadedReleaseApk(env, user, "camp_fin_1", {
      object_key: "apks/camp_fin_1/v2_missing.apk",
      version_code: 2,
      version_name: "1.2.0",
    });
    assert.equal(missingObj.ok, false);
    assert.equal(missingObj.status, 404);
    assert.equal(missingObj.code, "APK_OBJECT_MISSING_IN_R2");

    // Uploaded .aab is rejected 422 AND deleted from R2
    const aabKey = "apks/camp_fin_1/v2_bundle.apk";
    await bucket.put(aabKey, makeFakeApkBytes(80 * 1024, { validZip: true, marker: "BundleConfig.pb", markerAtTail: true }));
    const aabFin = await finalizeUploadedReleaseApk(env, user, "camp_fin_1", {
      object_key: aabKey,
      version_code: 2,
      version_name: "1.2.0",
    });
    assert.equal(aabFin.ok, false);
    assert.equal(aabFin.status, 422);
    assert.equal(aabFin.code, "AAB_REQUIRES_UNIVERSAL_APK");
    assert.equal(await bucket.head(aabKey), null, "Invalid .aab object must be cleaned up from R2");

    // Valid presigned APK finalizes cleanly via bucket.head + ranged check + streaming SHA-256
    const goodKey = "apks/camp_fin_1/v2_good.apk";
    const goodApk = makeFakeApkBytes(150 * 1024, { validZip: true });
    const goodSha = await sha256BytesHex(goodApk);
    await bucket.put(goodKey, goodApk);

    const badShaFin = await finalizeUploadedReleaseApk(env, user, "camp_fin_1", {
      object_key: goodKey,
      version_code: 2,
      version_name: "1.2.0",
      apk_sha256: "a".repeat(64),
    });
    assert.equal(badShaFin.ok, false);
    assert.equal(badShaFin.status, 422);
    assert.equal(badShaFin.code, "APK_SHA256_MISMATCH");
    assert.equal(await bucket.head(goodKey), null, "Mismatched SHA object must be cleaned up from R2");

    // Re-upload good APK and finalize cleanly
    await bucket.put(goodKey, goodApk);
    const okFin = await finalizeUploadedReleaseApk(env, user, "camp_fin_1", {
      object_key: goodKey,
      version_code: 2,
      version_name: "1.2.0",
      apk_sha256: goodSha,
    });
    assert.equal(okFin.ok, true, JSON.stringify(okFin));
    assert.equal(okFin.status, 201);
    assert.equal(okFin.release.apk_r2_key, goodKey);
    assert.equal(okFin.release.apk_sha256, goodSha);
    assert.equal(okFin.release.apk_size_bytes, goodApk.byteLength);
    assert.equal(okFin.r2_storage.upload_mode, "r2_presigned_direct");

    // Immutability check blocks different binary for same (2, 1.2.0) and cleans up new object
    const altKey = "apks/camp_fin_1/v2_alt.apk";
    const altApk = makeFakeApkBytes(90 * 1024, { validZip: true, marker: "alt_build" });
    await bucket.put(altKey, altApk);
    const immutFin = await finalizeUploadedReleaseApk(env, user, "camp_fin_1", {
      object_key: altKey,
      version_code: 2,
      version_name: "1.2.0",
    });
    assert.equal(immutFin.ok, false);
    assert.equal(immutFin.status, 409);
    assert.equal(immutFin.code, "RELEASE_BINARY_IMMUTABLE");
    assert.equal(await bucket.head(altKey), null);
    assert.ok(await bucket.head(goodKey), "Original immutable APK must remain intact");
  } finally {
    d1.close();
  }
});
