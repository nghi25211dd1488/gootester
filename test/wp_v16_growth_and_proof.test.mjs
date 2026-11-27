/**
 * test/wp_v16_growth_and_proof.test.mjs
 * ----------------------------------------------------------------------------
 * Comprehensive verification suite for GOOtester Wave V16:
 * 1. Migration 0013_v16_growth_and_proof.sql idempotency, non-destructive DDL & schema.sql parity
 * 2. Shareable Read-Only Proof Links (create, update, public view counter, strict PII redaction,
 *    security headers, tenant-checked R2 screenshot streaming, regenerate, revoke, expiry)
 * 3. Developer Referral Program ($2 Give / $2 Get) + Immutable Double-Entry Credit Wallet
 *    (lazy GOO-XXXXXX code, self-referral & double-claim blocks, qualifying purchase reward,
 *    atomic balance verification, concurrent overspend guard & $0 entitlement minting)
 * 4. Multi-App Indie Credit Bundles (3-Pack +15% / 5-Pack +20% Wallet Cashback,
 *    Dodo checkout & fail-closed verification, cashback -> free 6th app flow, atomic SQL-fenced
 *    slot claiming until exhausted, concurrency & cross-tenant isolation)
 * 5. GitHub Actions CI/CD Auto-Push YAML Generator in GET /api/app/campaigns/:id/ide-bundle
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import worker from "../src/worker.js";
import {
  MIGRATIONS_DIR,
  MIGRATION_FILES,
  REPO_ROOT,
  applyMigrationsAndBackfill,
  scanSqlForDestructiveDdl,
} from "../scripts/migrate_reconcile.mjs";
import { createMigratedD1 } from "./helpers/local_d1.mjs";
import { hashPasswordV12, sha256Hex } from "../src/lib/crypto_utils.js";
import { createInMemoryR2Bucket, sha256BytesHex } from "../src/lib/r2_storage_v12d.js";
import { registerDevice } from "../src/lib/hardware_queue.js";
import { bindEntitlementToAppV122, verifyPurchaseV122 } from "../src/lib/commerce_v122.js";
import {
  BUNDLE_CATALOG_V16,
  claimBundleSlot,
  claimReferralCode,
  createOrUpdateCampaignShareLink,
  getPublicProofByToken,
  getPublicProofScreenshot,
  redeemWalletCreditForPlan,
  rewardReferrerOnQualifyingPurchase,
} from "../src/lib/growth_v16.js";

const ORIGIN = "https://staging.example.test";
const DASHBOARD_ORIGIN = "https://dashboard.gootester.com";
const PUBLIC_ORIGIN = "https://gootester.com";
const DEV_ID = "dev_p780_v16_01";
const DEV_SECRET = "synthetic_v16_device_secret_2026_01";

async function createSessionCookie(db, userId, rawToken) {
  const sessionHash = await sha256Hex(rawToken);
  await db
    .prepare(
      `INSERT INTO sessions (token, session_hash, user_id, ip_address, user_agent, expires_at, idle_expires_at, auth_version)
       VALUES (?, ?, ?, '198.51.100.88', 'V16Test/1.0', datetime('now', '+2 days'), datetime('now', '+12 hours'), 1)`
    )
    .bind(`sess_${sessionHash.slice(0, 16)}`, sessionHash, userId)
    .run();
  return `gootester_session=${rawToken}`;
}

function makeFakeAssets() {
  return {
    async fetch(req) {
      const u = new URL(req.url);
      if (u.pathname === "/console.html" || u.pathname === "/v12b-app.html" || u.pathname === "/app.html") {
        return new Response(
          '<!doctype html><html><head><title>GOOtester</title></head><body><div id="root"></div></body></html>',
          { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
        );
      }
      return new Response("Not Found", { status: 404 });
    },
  };
}

async function seedHarness({ fetchMock = null } = {}) {
  const db = createMigratedD1();
  const r2Bucket = createInMemoryR2Bucket();
  const sentEmails = [];

  const env = {
    DB: db,
    APP_ENV: "test",
    ALLOWED_ORIGINS: ORIGIN,
    PUBLIC_ORIGIN,
    DASHBOARD_ORIGIN,
    QA_ARTIFACTS_BUCKET: r2Bucket,
    ASSETS: makeFakeAssets(),
    DODO_PAYMENTS_TEST_API_KEY: "test_dodo_key_v16_synthetic",
    DODO_PRODUCT_BASIC: "pdt_test_basic_v16",
    DODO_PRODUCT_STANDARD: "pdt_test_standard_v16",
    DODO_PRODUCT_PREMIUM: "pdt_test_premium_v16",
    WORKER_DEVICE_KEYS_JSON: JSON.stringify({ [DEV_ID]: DEV_SECRET }),
    EMAIL_DELIVERY_HOOK: async (payload) => {
      sentEmails.push(payload);
    },
    ...(fetchMock ? { __TEST_FETCH: fetchMock } : {}),
  };

  const passHash = await hashPasswordV12("StrongPass!V16Test2026");
  await db
    .prepare(
      `INSERT INTO users (id, email, name, auth_provider, email_verified, account_state, password_hash, role, auth_version)
       VALUES ('usr_alice', 'alice@example.test', 'Alice Dev', 'email', 1, 'active', ?, 'customer', 1),
              ('usr_bob', 'bob@example.test', 'Bob Dev', 'email', 1, 'active', ?, 'customer', 1),
              ('usr_carol', 'carol@example.test', 'Carol Dev', 'email', 1, 'active', ?, 'customer', 1),
              ('usr_unverified', 'unverified@example.test', 'Unverified Dev', 'email', 0, 'active', ?, 'customer', 1)`
    )
    .bind(passHash, passHash, passHash, passHash)
    .run();

  const alice = await db.prepare("SELECT * FROM users WHERE id = 'usr_alice'").first();
  const bob = await db.prepare("SELECT * FROM users WHERE id = 'usr_bob'").first();
  const carol = await db.prepare("SELECT * FROM users WHERE id = 'usr_carol'").first();

  const aliceCookie = await createSessionCookie(db, "usr_alice", "tok_alice_v16_00001");
  const bobCookie = await createSessionCookie(db, "usr_bob", "tok_bob_v16_0000002");
  const carolCookie = await createSessionCookie(db, "usr_carol", "tok_carol_v16_00003");
  const unverifiedCookie = await createSessionCookie(db, "usr_unverified", "tok_unver_v16_00004");

  await registerDevice(env, {
    device_id: DEV_ID,
    label: "TINNO P780 V16 Lab",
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

  async function seedCampaignWithEvidence({
    campaignId,
    userId,
    appPackage,
    appName,
    withAdminNote = false,
  }) {
    const orderId = `ord_secret_pay_${campaignId}`;
    const snapId = `ps_${campaignId}`;
    await db
      .prepare(
        `INSERT INTO plan_snapshots (id, tier, amount_minor, currency, target_testers, service_days, buffer_days, terms_version)
         VALUES (?, 'standard', 1200, 'USD', 15, 14, 2, 'v12-2026-03')`
      )
      .bind(snapId)
      .run();

    await db
      .prepare(
        `INSERT INTO campaigns (
           id, user_id, app_package, app_name, version_name, version_code, plan_tier, price_usd,
           payment_status, paid_order_id, google_group, play_optin_url, group_confirmed, status,
           setup_state, plan_snapshot_id, current_day, target_days
         ) VALUES (?, ?, ?, ?, '1.2.0', 12, 'standard', 12, 'paid', ?, 'private-group@example.test',
                   ?, 1, 'active', ?, ?, 8, 14)`
      )
      .bind(
        campaignId,
        userId,
        appPackage,
        appName,
        orderId,
        `https://play.google.com/apps/testing/${appPackage}`,
        withAdminNote ? "review_required" : "ready_for_recruitment",
        snapId
      )
      .run();

    if (withAdminNote) {
      await db
        .prepare(
          `INSERT INTO campaign_setup_reviews (id, campaign_id, admin_review_state, admin_review_note, reviewed_at)
           VALUES (?, ?, 'changes_requested', 'ADMIN_INTERNAL_SECRET_NOTE_DO_NOT_LEAK', datetime('now'))`
        )
        .bind(`csr_${campaignId}`, campaignId)
        .run();
    }

    // Seed 2 releases
    await db
      .prepare(
        `INSERT INTO app_releases (id, campaign_id, app_package, version_name, version_code, created_by)
         VALUES (?, ?, ?, '1.1.0', 11, ?),
                (?, ?, ?, '1.2.0', 12, ?)`
      )
      .bind(
        `rel_${campaignId}_1`, campaignId, appPackage, userId,
        `rel_${campaignId}_2`, campaignId, appPackage, userId
      )
      .run();

    // Seed human tester & feedback containing sensitive internal IDs/notes that MUST be redacted
    const testerId = `tst_secret_${campaignId}`;
    const assignId = `ta_secret_${campaignId}`;
    await db
      .prepare(
        `INSERT INTO testers (id, pseudonym_alias, status, consent_state, consent_version, identity_verified, regions_json, provenance)
         VALUES (?, 'Tester Secret Name', 'active', 'consented', 'v1', 1, '["US"]', 'synthetic_local_test')`
      )
      .bind(testerId)
      .run();
    await db
      .prepare(
        `INSERT INTO tester_assignments (id, campaign_id, tester_id, pseudonym_alias, state, attempt_no)
         VALUES (?, ?, ?, 'Tester Secret Name', 'active_observed', 1)`
      )
      .bind(assignId, campaignId, testerId)
      .run();
    await db
      .prepare(
        `INSERT INTO tester_feedback (
           id, campaign_id, assignment_id, tester_id, pseudonym_alias, release_id,
           severity, content, issue_status, developer_note, moderation_reason, provenance
         ) VALUES (?, ?, ?, ?, 'Tester Secret Name', ?, 'high', 'Crash on settings screen', 'fixed', 'DEV_PRIVATE_NOTE_999', 'ADMIN_MOD_SECRET_777', 'tester_attested'),
                  (?, ?, ?, ?, 'Tester Secret Name', ?, 'low', 'Minor button alignment', 'open', 'DEV_PRIVATE_NOTE_888', NULL, 'tester_attested')`
      )
      .bind(
        `fb_${campaignId}_1`, campaignId, assignId, testerId, `rel_${campaignId}_1`,
        `fb_${campaignId}_2`, campaignId, assignId, testerId, `rel_${campaignId}_2`
      )
      .run();

    // Seed verified physical-device QA run + R2 PNG screenshot + logcat + unredacted screenshot + missing screenshot
    const jobId = `job_${campaignId}`;
    const runId = `run_${campaignId}`;
    await db
      .prepare(
        `INSERT INTO qa_jobs (id, campaign_id, release_id, app_package, status, assigned_device_id, attempt_no)
         VALUES (?, ?, ?, ?, 'succeeded', ?, 1)`
      )
      .bind(jobId, campaignId, `rel_${campaignId}_2`, appPackage, DEV_ID)
      .run();

    await db
      .prepare(
        `INSERT INTO qa_runs (
           id, job_id, attempt_no, campaign_id, release_id, device_id,
           observed_package, observed_version_code, observed_version_name,
           outcome, evidence_status, ram_pss_mb, ram_status, jank_pct, jank_status,
           crash_count, crash_status, anr_count, anr_status, started_at, completed_at
         ) VALUES (?, ?, 1, ?, ?, ?, ?, 12, '1.2.0', 'passed', 'verified',
                   94.5, 'measured', 2.1, 'measured', 0, 'measured', 0, 'measured',
                   datetime('now', '-1 hour'), datetime('now', '-55 minutes'))`
      )
      .bind(runId, jobId, campaignId, `rel_${campaignId}_2`, DEV_ID, appPackage)
      .run();

    // Fake PNG bytes (starts with PNG magic header)
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6]);
    const pngSha = await sha256BytesHex(pngBytes);
    const pngKey = `artifacts/${campaignId}/shot_ok.png`;
    await r2Bucket.put(pngKey, pngBytes, { httpMetadata: { contentType: "image/png" } });

    const logBytes = new TextEncoder().encode("redacted logcat content");
    const logSha = await sha256BytesHex(logBytes);
    const logKey = `artifacts/${campaignId}/logcat.txt`;
    await r2Bucket.put(logKey, logBytes, { httpMetadata: { contentType: "text/plain" } });

    const shotId = `art_shot_${campaignId}`;
    const logId = `art_log_${campaignId}`;
    const unredactedId = `art_unred_${campaignId}`;
    const missingId = `art_miss_${campaignId}`;

    await db
      .prepare(
        `INSERT INTO qa_artifacts (
           id, run_id, kind, storage_ref, sha256, byte_size, redacted, artifact_status,
           r2_object_key, content_type, storage_backend
         ) VALUES
           (?, ?, 'screenshot', ?, ?, ?, 1, 'present', ?, 'image/png', 'r2_object'),
           (?, ?, 'logcat', ?, ?, ?, 1, 'present', ?, 'text/plain', 'r2_object'),
           (?, ?, 'screenshot', ?, ?, ?, 0, 'present', ?, 'image/png', 'r2_object'),
           (?, ?, 'screenshot', ?, ?, ?, 1, 'missing', ?, 'image/png', 'r2_object')`
      )
      .bind(
        shotId, runId, `r2://gootester-evidence/${pngKey}`, pngSha, pngBytes.byteLength, pngKey,
        logId, runId, `r2://gootester-evidence/${logKey}`, logSha, logBytes.byteLength, logKey,
        unredactedId, runId, `r2://gootester-evidence/${pngKey}`, pngSha, pngBytes.byteLength, pngKey,
        missingId, runId, `r2://gootester-evidence/${pngKey}`, pngSha, pngBytes.byteLength, pngKey
      )
      .run();

    return { campaignId, runId, shotId, logId, unredactedId, missingId, pngBytes, pngSha };
  }

  function req(pathAndQuery, { method = "GET", cookie = null, body = null, headers = {} } = {}) {
    const hdrs = new Headers(headers);
    if (cookie) hdrs.set("Cookie", cookie);
    if (method !== "GET" && method !== "HEAD" && !hdrs.has("Origin")) {
      hdrs.set("Origin", ORIGIN);
    }
    if (body !== null && !hdrs.has("Content-Type")) {
      hdrs.set("Content-Type", "application/json");
    }
    return new Request(`${ORIGIN}${pathAndQuery}`, {
      method,
      headers: hdrs,
      body: body !== null ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
    });
  }

  return {
    db,
    env,
    r2Bucket,
    sentEmails,
    alice,
    bob,
    carol,
    aliceCookie,
    bobCookie,
    carolCookie,
    unverifiedCookie,
    seedCampaignWithEvidence,
    req,
    close: () => db.close(),
  };
}

// ============================================================================
// 1. Migration 0013 Idempotency, Non-Destructive DDL & schema.sql Parity
// ============================================================================

test("V16-MIG-1: Migration 0013 is additive, non-destructive, idempotent, matches schema.sql & enforces DB constraints", () => {
  const m13Path = path.join(MIGRATIONS_DIR, "0013_v16_growth_and_proof.sql");
  assert.ok(fs.existsSync(m13Path), "migrations/0013_v16_growth_and_proof.sql must exist");
  const m13Sql = fs.readFileSync(m13Path, "utf8");
  assert.equal(scanSqlForDestructiveDdl(m13Sql, "0013_v16_growth_and_proof.sql"), true);

  // 1. Fresh migrated D1 via migrate_reconcile
  const freshD1 = createMigratedD1();
  try {
    const migRow = freshD1.rawDb
      .prepare("SELECT version, checksum_sha256 FROM schema_migrations WHERE version = '0013_v16_growth_and_proof'")
      .get();
    assert.ok(migRow, "0013_v16_growth_and_proof must be recorded in schema_migrations");
    assert.match(migRow.checksum_sha256, /^[0-9a-f]{64}$/);

    const rerun = applyMigrationsAndBackfill(freshD1.rawDb);
    assert.equal(rerun.reconciliation_ok, true);
    const step13 = rerun.migration_steps.find((s) => s.version === "0013_v16_growth_and_proof");
    assert.equal(step13.status, "already_applied");
  } finally {
    freshD1.close();
  }

  // 2. Pre-0013 DB (0001..0012 applied raw) -> double-apply 0013 standalone
  const upgradedDb = new DatabaseSync(":memory:");
  try {
    upgradedDb.exec("PRAGMA foreign_keys = ON;");
    for (const m of MIGRATION_FILES.slice(0, 12)) {
      upgradedDb.exec(fs.readFileSync(m.filePath, "utf8"));
    }
    upgradedDb.exec(m13Sql);
    upgradedDb.exec(m13Sql); // idempotent rerun

    const rep = applyMigrationsAndBackfill(upgradedDb);
    assert.equal(rep.reconciliation_ok, true);
    assert.equal(rep.schema_migrations.length, MIGRATION_FILES.length);
  } finally {
    upgradedDb.close();
  }

  // 3. schema.sql parity + EXPLAIN QUERY PLAN index verification + CHECK/UNIQUE enforcement
  const schemaDb = new DatabaseSync(":memory:");
  try {
    schemaDb.exec("PRAGMA foreign_keys = ON;");
    schemaDb.exec(fs.readFileSync(path.join(REPO_ROOT, "schema.sql"), "utf8"));

    const expectedTables = [
      "campaign_share_links",
      "referral_profiles",
      "referral_redemptions",
      "credit_wallet_ledger",
      "app_credit_bundles",
    ];
    for (const tbl of expectedTables) {
      const found = schemaDb
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
        .get(tbl);
      assert.ok(found, `schema.sql missing table ${tbl}`);
    }

    const expectedIndexes = [
      "idx_campaign_share_links_campaign_status",
      "idx_credit_wallet_ledger_user_created",
      "idx_app_credit_bundles_user_created",
      "idx_referral_redemptions_referrer",
    ];
    const actualIndexes = new Set(
      schemaDb.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all().map((r) => r.name)
    );
    for (const idx of expectedIndexes) {
      assert.ok(actualIndexes.has(idx), `schema.sql missing index ${idx}`);
    }

    // Verify CHECK constraints at DB level
    schemaDb.exec(`
      INSERT INTO users (id, email, name, email_verified, role)
      VALUES ('u1', 'u1@example.test', 'U1', 1, 'customer'),
             ('u2', 'u2@example.test', 'U2', 1, 'customer');
    `);
    assert.throws(
      () =>
        schemaDb.exec(
          "INSERT INTO referral_redemptions (id, referrer_user_id, referee_user_id, referral_code) VALUES ('r1', 'u1', 'u1', 'GOO-AAAAAA')"
        ),
      /CHECK constraint failed/
    );
    assert.throws(
      () =>
        schemaDb.exec(
          "INSERT INTO credit_wallet_ledger (id, user_id, delta_cents, entry_type, reference_id) VALUES ('c1', 'u1', 0, 'admin_grant', 'ref1')"
        ),
      /CHECK constraint failed/
    );
    assert.throws(
      () =>
        schemaDb.exec(
          "INSERT INTO app_credit_bundles (id, user_id, bundle_code, plan_tier, total_slots, remaining_slots, discount_pct, unit_price_cents, total_amount_cents, wallet_bonus_cents) VALUES ('b1', 'u1', 'pack_4', 'basic', 4, 4, 15, 600, 2400, 360)"
        ),
      /CHECK constraint failed/
    );
  } finally {
    schemaDb.close();
  }
});

// ============================================================================
// 2. Shareable Read-Only Proof Links & Public Screenshot Streaming
// ============================================================================

test("V16-PROOF-1: Shareable Proof Link lifecycle, strict PII redaction, security headers, screenshot isolation, regenerate, revoke & expiry", async () => {
  const h = await seedHarness();
  try {
    const campA = await h.seedCampaignWithEvidence({
      campaignId: "camp_v16_a",
      userId: "usr_alice",
      appPackage: "com.acme.walletpro",
      appName: "WalletPro Android",
      withAdminNote: true,
    });
    const campB = await h.seedCampaignWithEvidence({
      campaignId: "camp_v16_b",
      userId: "usr_bob",
      appPackage: "com.bob.otherapp",
      appName: "Bob Other App",
    });

    // 1. Initially empty for Alice
    const list0 = await worker.fetch(
      h.req("/api/app/campaigns/camp_v16_a/share-link", { cookie: h.aliceCookie }),
      h.env,
      {}
    );
    assert.equal(list0.status, 200);
    const list0Json = await list0.json();
    assert.equal(list0Json.active_link, null);
    assert.equal(list0Json.links.length, 0);

    // 2. Cross-tenant blocked: Bob cannot create or list Alice's share link
    const bobDenied = await worker.fetch(
      h.req("/api/app/campaigns/camp_v16_a/share-link", {
        method: "POST",
        cookie: h.bobCookie,
        body: { label: "Stolen Link" },
      }),
      h.env,
      {}
    );
    assert.equal(bobDenied.status, 404);

    // 3. Alice creates share link
    const createResp = await worker.fetch(
      h.req("/api/app/campaigns/camp_v16_a/share-link", {
        method: "POST",
        cookie: h.aliceCookie,
        body: { label: "Google Play Reviewer Proof", include_screenshots: true, expires_in_days: 30 },
      }),
      h.env,
      {}
    );
    assert.equal(createResp.status, 201);
    const createJson = await createResp.json();
    assert.equal(createJson.created, true);
    assert.match(createJson.link.public_slug, /^gtp_[0-9a-f]{24}$/);
    assert.equal(createJson.share_url, createJson.link.share_url);
    assert.equal(createJson.link.label, "Google Play Reviewer Proof");
    assert.equal(createJson.link.include_screenshots, true);
    assert.ok(createJson.link.expires_at);
    const slug1 = createJson.link.public_slug;
    const link1Id = createJson.link.id;

    // 4. Public HTML route GET /proof/:token serves console.html WITHOUT auth redirect & enforces headers
    const htmlResp = await worker.fetch(h.req(`/proof/${slug1}`), h.env, {});
    assert.equal(htmlResp.status, 200);
    assert.equal(htmlResp.headers.get("X-Robots-Tag"), "noindex, nofollow");
    assert.equal(htmlResp.headers.get("Referrer-Policy"), "no-referrer");
    assert.equal(htmlResp.headers.get("Cache-Control"), "no-store");
    const htmlText = await htmlResp.text();
    assert.ok(htmlText.includes('<div id="root"></div>'));

    // 5. Public API GET /api/public/proof/:token works unauthenticated, increments view_count & redacts all PII
    const pub1 = await worker.fetch(h.req(`/api/public/proof/${slug1}`), h.env, {});
    assert.equal(pub1.status, 200);
    assert.equal(pub1.headers.get("X-Robots-Tag"), "noindex, nofollow");
    assert.equal(pub1.headers.get("Referrer-Policy"), "no-referrer");
    assert.equal(pub1.headers.get("Cache-Control"), "no-store");

    const pub1Text = await pub1.text();
    const pub1Json = JSON.parse(pub1Text);
    assert.equal(pub1Json.pii_redacted, true);
    assert.equal(pub1Json.provenance.pii_redacted, true);
    assert.equal(pub1Json.provenance.production_approval_guaranteed, false);
    assert.equal(pub1Json.provenance.automated_runs_count_as_human_testers, false);
    assert.equal(pub1Json.production_approval_guaranteed, false);
    assert.equal(pub1Json.automated_runs_count_as_human_testers, false);
    assert.equal(pub1Json.view_count, 1);
    assert.equal(pub1Json.proof_link.view_count, 1);
    assert.equal(pub1Json.app.app_package, "com.acme.walletpro");
    assert.equal(pub1Json.campaign.app_package, "com.acme.walletpro");
    assert.equal(pub1Json.releases.length, 2);
    assert.equal(pub1Json.feedback_summary.total, 2);
    assert.equal(pub1Json.feedback_summary.resolved, 1);
    assert.equal(pub1Json.feedback_summary.open, 1);
    assert.equal(pub1Json.feedback_summary.total_count, 2);
    assert.equal(pub1Json.feedback_summary.resolved_count, 1);
    assert.equal(pub1Json.feedback_summary.open_count, 1);
    assert.equal(pub1Json.qa_summary.verified_runs, 1);
    assert.equal(pub1Json.qa_summary.avg_ram_pss_mb, 94.5);
    assert.equal(pub1Json.qa_vitals.verified_runs_count, 1);
    assert.equal(pub1Json.qa_vitals.latest_run.ram_pss_mb, 94.5);
    assert.equal(pub1Json.screenshots.length, 1);
    assert.equal(pub1Json.screenshots[0].id, campA.shotId);
    assert.equal(pub1Json.screenshots[0].raw_url, pub1Json.screenshots[0].url);

    // STRICT PII & SECRET REDACTION ASSERTIONS
    assert.ok(!pub1Text.includes("alice@example.test"), "Customer email must NEVER appear in public proof");
    assert.ok(!pub1Text.includes("private-group@example.test"), "Google group email must NEVER appear in public proof");
    assert.ok(!pub1Text.includes("tst_secret_"), "Raw tester ID must NEVER appear in public proof");
    assert.ok(!pub1Text.includes("Tester Secret Name"), "Tester alias/name must NEVER appear in public proof");
    assert.ok(!pub1Text.includes("ord_secret_pay_"), "Order ID must NEVER appear in public proof");
    assert.ok(!pub1Text.includes("ADMIN_INTERNAL_SECRET_NOTE"), "Admin notes must NEVER appear in public proof");
    assert.ok(!pub1Text.includes("DEV_PRIVATE_NOTE_"), "Developer private notes must NEVER appear in public proof");
    assert.ok(!pub1Text.includes("ADMIN_MOD_SECRET_"), "Moderation notes must NEVER appear in public proof");
    assert.equal(pub1Json.campaign.price_usd, undefined);
    assert.equal(pub1Json.campaign.user_id, undefined);

    // Second view increments view_count to 2
    const pub2 = await worker.fetch(h.req(`/api/public/proof/${slug1}`), h.env, {});
    assert.equal(pub2.status, 200);
    const pub2Json = await pub2.json();
    assert.equal(pub2Json.proof_link.view_count, 2);

    // 6. Public Screenshot Streaming: valid own-campaign redacted screenshot succeeds
    const shotOk = await worker.fetch(
      h.req(`/api/public/proof/${slug1}/screenshot/${campA.shotId}`),
      h.env,
      {}
    );
    assert.equal(shotOk.status, 200);
    assert.equal(shotOk.headers.get("Content-Type"), "image/png");
    assert.equal(shotOk.headers.get("X-Robots-Tag"), "noindex, nofollow");
    assert.equal(shotOk.headers.get("Referrer-Policy"), "no-referrer");
    assert.equal(shotOk.headers.get("Cache-Control"), "no-store");
    const streamedBytes = new Uint8Array(await shotOk.arrayBuffer());
    assert.deepEqual(streamedBytes, campA.pngBytes);

    // Cross-campaign screenshot IDOR attempt -> 404!
    const crossCampShot = await worker.fetch(
      h.req(`/api/public/proof/${slug1}/screenshot/${campB.shotId}`),
      h.env,
      {}
    );
    assert.equal(crossCampShot.status, 404);

    // Non-screenshot kind ('logcat') -> 404!
    const logShot = await worker.fetch(
      h.req(`/api/public/proof/${slug1}/screenshot/${campA.logId}`),
      h.env,
      {}
    );
    assert.equal(logShot.status, 404);

    // Missing artifact_status -> 404!
    const missShot = await worker.fetch(
      h.req(`/api/public/proof/${slug1}/screenshot/${campA.missingId}`),
      h.env,
      {}
    );
    assert.equal(missShot.status, 404);

    // Unredacted screenshot -> 403!
    const unredShot = await worker.fetch(
      h.req(`/api/public/proof/${slug1}/screenshot/${campA.unredactedId}`),
      h.env,
      {}
    );
    assert.equal(unredShot.status, 403);

    // 7. Update link in-place to disable screenshots (same slug!)
    const updResp = await worker.fetch(
      h.req("/api/app/campaigns/camp_v16_a/share-link", {
        method: "POST",
        cookie: h.aliceCookie,
        body: { include_screenshots: false, label: "No Screenshots Proof" },
      }),
      h.env,
      {}
    );
    assert.equal(updResp.status, 200);
    const updJson = await updResp.json();
    assert.equal(updJson.created, false);
    assert.equal(updJson.link.public_slug, slug1);
    assert.equal(updJson.link.include_screenshots, false);

    const shotDisabled = await worker.fetch(
      h.req(`/api/public/proof/${slug1}/screenshot/${campA.shotId}`),
      h.env,
      {}
    );
    assert.equal(shotDisabled.status, 403);
    const pubNoShots = await worker.fetch(h.req(`/api/public/proof/${slug1}`), h.env, {});
    const pubNoShotsJson = await pubNoShots.json();
    assert.equal(pubNoShotsJson.screenshots.length, 0);

    // 8. Regenerate link -> invalidates old token (410), new token works (200)
    const regenResp = await worker.fetch(
      h.req("/api/app/campaigns/camp_v16_a/share-link", {
        method: "POST",
        cookie: h.aliceCookie,
        body: { regenerate: true, include_screenshots: true },
      }),
      h.env,
      {}
    );
    assert.equal(regenResp.status, 201);
    const regenJson = await regenResp.json();
    assert.equal(regenJson.regenerated, true);
    const slug2 = regenJson.link.public_slug;
    const link2Id = regenJson.link.id;
    assert.notEqual(slug2, slug1);
    assert.notEqual(link2Id, link1Id);

    const oldSlugResp = await worker.fetch(h.req(`/api/public/proof/${slug1}`), h.env, {});
    assert.equal(oldSlugResp.status, 410);

    const newSlugResp = await worker.fetch(h.req(`/api/public/proof/${slug2}`), h.env, {});
    assert.equal(newSlugResp.status, 200);

    // 9. Revoke link via DELETE -> 410 on both JSON & screenshot
    const delResp = await worker.fetch(
      h.req(`/api/app/campaigns/camp_v16_a/share-link/${link2Id}`, {
        method: "DELETE",
        cookie: h.aliceCookie,
      }),
      h.env,
      {}
    );
    assert.equal(delResp.status, 200);
    const revokedPub = await worker.fetch(h.req(`/api/public/proof/${slug2}`), h.env, {});
    assert.equal(revokedPub.status, 410);
    const revokedShot = await worker.fetch(
      h.req(`/api/public/proof/${slug2}/screenshot/${campA.shotId}`),
      h.env,
      {}
    );
    assert.equal(revokedShot.status, 410);

    // 10. Expired token blocked (410) for both JSON & screenshot
    const expLink = await createOrUpdateCampaignShareLink(
      h.env,
      h.alice,
      "camp_v16_a",
      { expires_in_days: 1, include_screenshots: true },
      { nowMs: Date.now() - 2 * 24 * 60 * 60 * 1000 }
    );
    assert.equal(expLink.ok, true);
    const expProof = await getPublicProofByToken(h.env, expLink.link.public_slug);
    assert.equal(expProof.ok, false);
    assert.equal(expProof.status, 410);
    assert.equal(expProof.code, "PROOF_LINK_EXPIRED");

    const expShot = await getPublicProofScreenshot(h.env, expLink.link.public_slug, campA.shotId);
    assert.equal(expShot.ok, false);
    assert.equal(expShot.status, 410);
    assert.equal(expShot.code, "PROOF_LINK_EXPIRED");
  } finally {
    h.close();
  }
});

// ============================================================================
// 3. Developer Referral Program ($2 Give / $2 Get) & Credit Wallet
// ============================================================================

test("V16-REF-1: Referrals ($2 Give/$2 Get), self-referral & double-claim guards, qualifying purchase reward & wallet plan redemption", async () => {
  const h = await seedHarness();
  try {
    // 1. Alice gets her referral profile lazily created (GOO-XXXXXX)
    const aliceRefResp = await worker.fetch(
      h.req("/api/app/referrals", { cookie: h.aliceCookie }),
      h.env,
      {}
    );
    assert.equal(aliceRefResp.status, 200);
    const aliceRef = await aliceRefResp.json();
    assert.match(aliceRef.referral_code, /^GOO-[A-Z0-9]{6}$/);
    assert.ok(aliceRef.share_url.includes(`/signup?ref=${aliceRef.referral_code}`));
    assert.equal(aliceRef.balance_cents, 0);
    assert.equal(aliceRef.reward_amount_cents, 200);
    assert.equal(aliceRef.wallet.redeemable_tiers.length, 3);
    assert.ok(Array.isArray(aliceRef.recent_entries));
    assert.equal(aliceRef.redeemable_tiers.length, 3);
    assert.equal(aliceRef.redeemable_tiers[0].tier, "basic");
    assert.equal(aliceRef.redeemable_tiers[0].amount_cents, 600);
    assert.equal(aliceRef.redeemable_tiers[0].affordable, false);

    // 2. Self-referral is strictly blocked (400 SELF_REFERRAL_FORBIDDEN)
    const selfClaimResp = await worker.fetch(
      h.req("/api/app/referrals/claim", {
        method: "POST",
        cookie: h.aliceCookie,
        body: { referral_code: aliceRef.referral_code },
      }),
      h.env,
      {}
    );
    assert.equal(selfClaimResp.status, 400);
    const selfClaimJson = await selfClaimResp.json();
    assert.equal(selfClaimJson.error.code, "SELF_REFERRAL_FORBIDDEN");

    // 3. Bob claims Alice's code (lowercase normalized) -> +$2.00 welcome bonus
    const bobClaimResp = await worker.fetch(
      h.req("/api/app/referrals/claim", {
        method: "POST",
        cookie: h.bobCookie,
        body: { referral_code: aliceRef.referral_code.toLowerCase() },
      }),
      h.env,
      {}
    );
    assert.equal(bobClaimResp.status, 201);
    const bobClaimJson = await bobClaimResp.json();
    assert.equal(bobClaimJson.claimed, true);
    assert.equal(bobClaimJson.bonus_cents, 200);
    assert.equal(bobClaimJson.welcome_bonus_cents, 200);
    assert.equal(bobClaimJson.wallet_balance_cents, 200);

    // 4. Bob cannot double-claim (409 ALREADY_REFERRED)
    const dupClaimResp = await worker.fetch(
      h.req("/api/app/referrals/claim", {
        method: "POST",
        cookie: h.bobCookie,
        body: { referral_code: aliceRef.referral_code },
      }),
      h.env,
      {}
    );
    assert.equal(dupClaimResp.status, 409);
    const dupClaimJson = await dupClaimResp.json();
    assert.equal(dupClaimJson.error.code, "ALREADY_REFERRED");

    // 5. Alice sees 1 total referral, 0 rewarded, 0 wallet balance before Bob's qualifying purchase
    const aliceBeforePurchase = await (
      await worker.fetch(h.req("/api/app/referrals", { cookie: h.aliceCookie }), h.env, {})
    ).json();
    assert.equal(aliceBeforePurchase.stats.total_referrals, 1);
    assert.equal(aliceBeforePurchase.stats.rewarded_referrals, 0);
    assert.equal(aliceBeforePurchase.balance_cents, 0);

    // 6. Bob settles a paid single order -> triggers rewardReferrerOnQualifyingPurchase via verifyPurchaseV122!
    await h.db
      .prepare(
        `INSERT INTO plan_snapshots (id, tier, amount_minor, currency, target_testers, service_days, buffer_days, terms_version)
         VALUES ('ps_bob_paid_1', 'standard', 1200, 'USD', 15, 14, 2, 'v12-2026-03')`
      )
      .run();
    await h.db
      .prepare(
        `INSERT INTO payment_orders (
           id, user_id, user_email, plan_tier, amount_usd, amount_cents, currency,
           provider, environment, status, lifecycle_state, fulfillment_state, order_flow, plan_snapshot_id, paid_at
         ) VALUES (
           'ord_bob_paid_1', 'usr_bob', 'bob@example.test', 'standard', 12, 1200, 'USD',
           'dodopayments', 'test', 'paid', 'paid', 'fulfilled', 'purchase_first_v1', 'ps_bob_paid_1', datetime('now')
         )`
      )
      .run();
    await h.db
      .prepare(
        `INSERT INTO order_settlement_receipts (
           id, order_id, user_id, order_flow, source_type, provider, environment, amount_cents, currency
         ) VALUES ('osr_bob_paid_1', 'ord_bob_paid_1', 'usr_bob', 'purchase_first_v1', 'dodo_paid', 'dodopayments', 'test', 1200, 'USD')`
      )
      .run();
    await h.db
      .prepare(
        `INSERT INTO service_entitlements (
           id, order_id, settlement_receipt_id, user_id, source_type, plan_snapshot_id,
           plan_tier, amount_cents, currency, target_testers, service_days, buffer_days, terms_version, state, hold_state
         ) VALUES ('sent_bob_paid_1', 'ord_bob_paid_1', 'osr_bob_paid_1', 'usr_bob', 'dodo_paid', 'ps_bob_paid_1',
                   'standard', 1200, 'USD', 15, 14, 2, 'v12-2026-03', 'available', 'none')`
      )
      .run();

    const verRes = await verifyPurchaseV122(h.env, h.bob, "ord_bob_paid_1");
    assert.equal(verRes.ok, true);
    assert.equal(verRes.verified, true);

    // Alice MUST now have +$2.00 wallet credit, rewarded_referrals = 1, and celebratory email sent!
    const aliceAfterPurchase = await (
      await worker.fetch(h.req("/api/app/referrals", { cookie: h.aliceCookie }), h.env, {})
    ).json();
    assert.equal(aliceAfterPurchase.stats.rewarded_referrals, 1);
    assert.equal(aliceAfterPurchase.balance_cents, 200);
    assert.equal(aliceAfterPurchase.total_earned_cents, 200);
    assert.ok(
      h.sentEmails.some((e) => e.to === "alice@example.test" && e.event_type === "referral.rewarded"),
      "Celebratory referral reward email must be sent to Alice"
    );

    // Idempotency check: calling rewardReferrerOnQualifyingPurchase again must NOT credit a second time!
    const secondReward = await rewardReferrerOnQualifyingPurchase(h.env, "usr_bob", "ord_bob_paid_1");
    assert.equal(secondReward.rewarded, false);
    assert.equal(secondReward.already_rewarded, true);

    // 7. Insufficient wallet balance blocks redemption (402 INSUFFICIENT_WALLET_BALANCE)
    const poorRedeem = await worker.fetch(
      h.req("/api/app/wallet/redeem-plan", {
        method: "POST",
        cookie: h.aliceCookie,
        body: { tier: "basic" },
      }),
      h.env,
      {}
    );
    assert.equal(poorRedeem.status, 402);
    const poorJson = await poorRedeem.json();
    assert.equal(poorJson.error.code, "INSUFFICIENT_WALLET_BALANCE");

    // 8. Grant Alice +$4.00 more (total = $6.00 = 600 cents) -> basic is now affordable!
    await h.db
      .prepare(
        `INSERT INTO credit_wallet_ledger (id, user_id, delta_cents, entry_type, reference_id, note)
         VALUES ('cwl_grant_alice_400', 'usr_alice', 400, 'admin_grant', 'grant_test_1', 'Test top-up')`
      )
      .run();

    const aliceReady = await (
      await worker.fetch(h.req("/api/app/referrals", { cookie: h.aliceCookie }), h.env, {})
    ).json();
    assert.equal(aliceReady.balance_cents, 600);
    assert.equal(aliceReady.redeemable_tiers[0].affordable, true);
    assert.equal(aliceReady.redeemable_tiers[1].affordable, false);

    // 9. Redeem basic plan with Idempotency-Key -> mints $0 order + available entitlement
    const redeemResp = await worker.fetch(
      h.req("/api/app/wallet/redeem-plan", {
        method: "POST",
        cookie: h.aliceCookie,
        headers: { "Idempotency-Key": "wal-redeem-basic-001" },
        body: { tier: "basic" },
      }),
      h.env,
      {}
    );
    assert.equal(redeemResp.status, 201);
    const redeemJson = await redeemResp.json();
    assert.equal(redeemJson.tier, "basic");
    assert.equal(redeemJson.spent_cents, 600);
    assert.equal(redeemJson.remaining_balance_cents, 0);
    assert.ok(redeemJson.order_id.startsWith("ord_wal_"));
    assert.ok(redeemJson.entitlement_id.startsWith("sent_wal_"));
    assert.equal(redeemJson.next_url, `/app/setup/${redeemJson.entitlement_id}`);

    // Verify DB rows & I03 invariant
    const ordRow = await h.db.prepare("SELECT * FROM payment_orders WHERE id = ?").bind(redeemJson.order_id).first();
    assert.equal(ordRow.amount_cents, 0);
    assert.equal(ordRow.provider, "wallet_credit");
    assert.equal(ordRow.status, "paid");
    assert.equal(ordRow.lifecycle_state, "paid");
    assert.equal(ordRow.fulfillment_state, "fulfilled");

    const entRow = await h.db
      .prepare("SELECT * FROM service_entitlements WHERE id = ?")
      .bind(redeemJson.entitlement_id)
      .first();
    assert.equal(entRow.source_type, "promo_100");
    assert.equal(entRow.state, "available");
    assert.equal(entRow.order_id, redeemJson.order_id);

    // Idempotent replay with same Idempotency-Key returns same entitlement without double-debiting
    const replayResp = await worker.fetch(
      h.req("/api/app/wallet/redeem-plan", {
        method: "POST",
        cookie: h.aliceCookie,
        headers: { "Idempotency-Key": "wal-redeem-basic-001" },
        body: { tier: "basic" },
      }),
      h.env,
      {}
    );
    assert.equal(replayResp.status, 200);
    const replayJson = await replayResp.json();
    assert.equal(replayJson.idempotent_replay, true);
    assert.equal(replayJson.entitlement_id, redeemJson.entitlement_id);

    // Verify entitlement binds cleanly via existing V12.2 flow!
    const bindRes = await bindEntitlementToAppV122(h.env, h.alice, redeemJson.entitlement_id, {
      app_name: "Wallet Redeemed App",
      app_package: "com.acme.walletredeemed",
    });
    assert.equal(bindRes.ok, true);
    assert.ok(bindRes.campaign_id);

    // 10. Concurrent overspend protection on Carol (has 600c, tries 2 simultaneous basic redemptions)
    await h.db
      .prepare(
        `INSERT INTO credit_wallet_ledger (id, user_id, delta_cents, entry_type, reference_id, note)
         VALUES ('cwl_carol_600', 'usr_carol', 600, 'admin_grant', 'carol_init', 'Initial 600c')`
      )
      .run();

    const [r1, r2] = await Promise.all([
      redeemWalletCreditForPlan(h.env, h.carol, { tier: "basic" }, { idempotencyKey: "carol-race-1" }),
      redeemWalletCreditForPlan(h.env, h.carol, { tier: "basic" }, { idempotencyKey: "carol-race-2" }),
    ]);
    const successes = [r1, r2].filter((r) => r.ok);
    const failures = [r1, r2].filter((r) => !r.ok);
    assert.equal(successes.length, 1, "At most one concurrent redemption may succeed");
    assert.equal(failures.length, 1);
    assert.equal(failures[0].status, 402);

    const carolBal = await h.db
      .prepare("SELECT COALESCE(SUM(delta_cents), 0) AS bal FROM credit_wallet_ledger WHERE user_id = 'usr_carol'")
      .first("bal");
    assert.equal(Number(carolBal), 0, "Wallet balance must NEVER go negative");
  } finally {
    h.close();
  }
});

// ============================================================================
// 4. Multi-App Indie Credit Bundles (3-Pack +15% / 5-Pack +20% Cashback)
// ============================================================================

test("V16-BUNDLE-1: Catalog math, Dodo checkout/verify cashback, referral trigger, atomic slot claiming & 5-Pack free 6th app flow", async () => {
  // Deterministic mock Dodo API router
  const dodoState = {
    nextAmountCents: null,
    settled: true,
    checkoutCalls: [],
  };

  const mockFetch = async (urlStr, init = {}) => {
    const u = new URL(urlStr);
    if (init.method === "POST" && u.pathname === "/checkouts") {
      const payload = JSON.parse(init.body);
      dodoState.checkoutCalls.push(payload);
      const sessId = `chk_sess_${dodoState.checkoutCalls.length}`;
      return new Response(
        JSON.stringify({
          session_id: sessId,
          checkout_url: `https://checkout.dodopayments.com/session/${sessId}`,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (init.method === "GET" && u.pathname.startsWith("/checkouts/")) {
      const sessId = u.pathname.slice("/checkouts/".length);
      return new Response(
        JSON.stringify({
          session_id: sessId,
          payment_id: dodoState.settled ? `pay_for_${sessId}` : null,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (init.method === "GET" && u.pathname.startsWith("/payments/")) {
      const payId = u.pathname.slice("/payments/".length);
      const lastCall = dodoState.checkoutCalls[dodoState.checkoutCalls.length - 1];
      const expectedAmt = Number(lastCall?.metadata?.expected_amount_cents || 0);
      return new Response(
        JSON.stringify({
          payment_id: payId,
          status: dodoState.settled ? "succeeded" : "processing",
          total_amount: dodoState.nextAmountCents !== null ? dodoState.nextAmountCents : expectedAmt,
          currency: "USD",
          metadata: lastCall?.metadata || {},
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
  };

  const h = await seedHarness({ fetchMock: mockFetch });
  try {
    // 1. Verify all 6 bundles exact catalog math (15% on 3-pack, 20% on 5-pack)
    const bundlesResp = await worker.fetch(h.req("/api/app/bundles", { cookie: h.aliceCookie }), h.env, {});
    assert.equal(bundlesResp.status, 200);
    const bundlesJson = await bundlesResp.json();
    assert.equal(bundlesJson.catalog.length, 6);
    assert.equal(BUNDLE_CATALOG_V16.pack_3_basic.total_amount_cents, 1800);
    assert.equal(BUNDLE_CATALOG_V16.pack_3_basic.wallet_bonus_cents, 270);
    assert.equal(BUNDLE_CATALOG_V16.pack_3_standard.total_amount_cents, 3600);
    assert.equal(BUNDLE_CATALOG_V16.pack_3_standard.wallet_bonus_cents, 540);
    assert.equal(BUNDLE_CATALOG_V16.pack_3_premium.total_amount_cents, 6000);
    assert.equal(BUNDLE_CATALOG_V16.pack_3_premium.wallet_bonus_cents, 900);
    assert.equal(BUNDLE_CATALOG_V16.pack_5_basic.total_amount_cents, 3000);
    assert.equal(BUNDLE_CATALOG_V16.pack_5_basic.wallet_bonus_cents, 600);
    assert.equal(BUNDLE_CATALOG_V16.pack_5_standard.total_amount_cents, 6000);
    assert.equal(BUNDLE_CATALOG_V16.pack_5_standard.wallet_bonus_cents, 1200);
    assert.equal(BUNDLE_CATALOG_V16.pack_5_premium.total_amount_cents, 10000);
    assert.equal(BUNDLE_CATALOG_V16.pack_5_premium.wallet_bonus_cents, 2000);

    // 2. Terms validation & invalid bundle_code
    const noTerms = await worker.fetch(
      h.req("/api/app/bundles/checkout", {
        method: "POST",
        cookie: h.bobCookie,
        body: { bundle_code: "pack_3_basic", accepted_terms: false },
      }),
      h.env,
      {}
    );
    assert.equal(noTerms.status, 400);

    // Set up referral: Alice refers Bob so Bob's bundle purchase triggers Alice's +$2 reward!
    const aliceRef = await (
      await worker.fetch(h.req("/api/app/referrals", { cookie: h.aliceCookie }), h.env, {})
    ).json();
    await claimReferralCode(h.env, h.bob, { referral_code: aliceRef.referral_code });

    // 3. Bob starts checkout for pack_3_basic ($18 -> +$2.70 cashback)
    const chkResp = await worker.fetch(
      h.req("/api/app/bundles/checkout", {
        method: "POST",
        cookie: h.bobCookie,
        body: { bundle_code: "pack_3_basic", accepted_terms: true },
      }),
      h.env,
      {}
    );
    assert.equal(chkResp.status, 201);
    const chkJson = await chkResp.json();
    const bundleId = chkJson.bundle_id;
    assert.ok(bundleId.startsWith("bnd_"));
    assert.equal(chkJson.status, "pending_payment");
    assert.equal(chkJson.total_amount_cents, 1800);
    assert.equal(chkJson.wallet_bonus_cents, 270);
    assert.ok(chkJson.checkout_url.startsWith("https://checkout.dodopayments.com/"));

    // Verify Dodo cart sent quantity: 3 and return_url with bundle_id
    const lastDodo = dodoState.checkoutCalls[dodoState.checkoutCalls.length - 1];
    assert.deepEqual(lastDodo.product_cart, [{ product_id: "pdt_test_basic_v16", quantity: 3 }]);
    assert.ok(lastDodo.return_url.includes(`/app/checkout/return?bundle_id=${bundleId}`));

    // 4. Claiming slot BEFORE verify -> blocked (409 BUNDLE_NOT_ACTIVE)
    const preClaim = await worker.fetch(
      h.req(`/api/app/bundles/${bundleId}/claim-slot`, {
        method: "POST",
        cookie: h.bobCookie,
      }),
      h.env,
      {}
    );
    assert.equal(preClaim.status, 409);

    // 5. Cross-tenant verify blocked (Alice cannot verify Bob's bundle -> 404)
    const crossVerify = await worker.fetch(
      h.req(`/api/app/bundles/${bundleId}/verify`, {
        method: "POST",
        cookie: h.aliceCookie,
      }),
      h.env,
      {}
    );
    assert.equal(crossVerify.status, 404);

    // 6. Fail-closed amount mismatch check on verify
    dodoState.nextAmountCents = 1799;
    const mismatchVerify = await worker.fetch(
      h.req(`/api/app/bundles/${bundleId}/verify`, {
        method: "POST",
        cookie: h.bobCookie,
      }),
      h.env,
      {}
    );
    assert.equal(mismatchVerify.status, 409);
    dodoState.nextAmountCents = null;

    // 7. Authoritative verify activates bundle, credits +270c cashback to Bob & +200c referral reward to Alice!
    const verifyResp = await worker.fetch(
      h.req(`/api/app/bundles/${bundleId}/verify`, {
        method: "POST",
        cookie: h.bobCookie,
      }),
      h.env,
      {}
    );
    assert.equal(verifyResp.status, 200);
    const verifyJson = await verifyResp.json();
    assert.equal(verifyJson.verified, true);
    assert.equal(verifyJson.status, "active");
    assert.equal(verifyJson.wallet_bonus_credited_cents, 270);
    // Bob had 200c welcome bonus + 270c bundle bonus = 470c!
    assert.equal(verifyJson.wallet_balance_cents, 470);

    // Alice got +200c referral reward from Bob's qualifying bundle purchase!
    const aliceRefAfter = await (
      await worker.fetch(h.req("/api/app/referrals", { cookie: h.aliceCookie }), h.env, {})
    ).json();
    assert.equal(aliceRefAfter.balance_cents, 200);
    assert.equal(aliceRefAfter.stats.rewarded_referrals, 1);

    // Idempotent second verify does NOT credit cashback twice
    const verifyReplay = await (
      await worker.fetch(
        h.req(`/api/app/bundles/${bundleId}/verify`, { method: "POST", cookie: h.bobCookie }),
        h.env,
        {}
      )
    ).json();
    assert.equal(verifyReplay.verified, true);
    assert.equal(verifyReplay.wallet_bonus_credited_cents, 0);
    assert.equal(verifyReplay.wallet_balance_cents, 470);

    // 8. Claim slots atomically until exhausted (3 -> 2 -> 1 -> 0 -> 409)
    const claim1Resp = await worker.fetch(
      h.req(`/api/app/bundles/${bundleId}/claim-slot`, {
        method: "POST",
        cookie: h.bobCookie,
        headers: { "Idempotency-Key": "bnd-slot-idem-1" },
      }),
      h.env,
      {}
    );
    assert.equal(claim1Resp.status, 201);
    const claim1 = await claim1Resp.json();
    assert.equal(claim1.remaining_slots, 2);
    assert.equal(claim1.bundle_status, "active");
    assert.ok(claim1.order_id.startsWith("ord_bnd_"));
    assert.ok(claim1.entitlement_id.startsWith("sent_bnd_"));
    assert.equal(claim1.next_url, `/app/setup/${claim1.entitlement_id}`);

    // Verify minted entitlement is 'dodo_paid' + 'available' and preserves I03
    const ent1 = await h.db
      .prepare("SELECT * FROM service_entitlements WHERE id = ?")
      .bind(claim1.entitlement_id)
      .first();
    assert.equal(ent1.source_type, "dodo_paid");
    assert.equal(ent1.state, "available");
    assert.equal(ent1.order_id, claim1.order_id);

    // Idempotent replay with same Idempotency-Key must NOT decrement remaining_slots!
    const claim1Replay = await (
      await worker.fetch(
        h.req(`/api/app/bundles/${bundleId}/claim-slot`, {
          method: "POST",
          cookie: h.bobCookie,
          headers: { "Idempotency-Key": "bnd-slot-idem-1" },
        }),
        h.env,
        {}
      )
    ).json();
    assert.equal(claim1Replay.idempotent_replay, true);
    assert.equal(claim1Replay.entitlement_id, claim1.entitlement_id);

    // Cross-tenant claim blocked
    const crossClaim = await worker.fetch(
      h.req(`/api/app/bundles/${bundleId}/claim-slot`, { method: "POST", cookie: h.aliceCookie }),
      h.env,
      {}
    );
    assert.equal(crossClaim.status, 404);

    // Concurrent race for remaining 2 slots: fire 4 simultaneous claims -> strictly 2 succeed, 2 get 409!
    const raceResults = await Promise.all([
      claimBundleSlot(h.env, h.bob, bundleId, {}, { idempotencyKey: "race-slot-a" }),
      claimBundleSlot(h.env, h.bob, bundleId, {}, { idempotencyKey: "race-slot-b" }),
      claimBundleSlot(h.env, h.bob, bundleId, {}, { idempotencyKey: "race-slot-c" }),
      claimBundleSlot(h.env, h.bob, bundleId, {}, { idempotencyKey: "race-slot-d" }),
    ]);
    const raceWon = raceResults.filter((r) => r.ok);
    const raceLost = raceResults.filter((r) => !r.ok);
    assert.equal(raceWon.length, 2, "Exactly 2 remaining slots must succeed under concurrency");
    assert.equal(raceLost.length, 2);
    for (const loss of raceLost) {
      assert.equal(loss.status, 409);
      assert.equal(loss.code, "BUNDLE_EXHAUSTED");
    }

    const finalBundleRow = await h.db.prepare("SELECT * FROM app_credit_bundles WHERE id = ?").bind(bundleId).first();
    assert.equal(finalBundleRow.remaining_slots, 0);
    assert.equal(finalBundleRow.status, "exhausted");

    // 9. Carol buys 5-Pack Standard ($60 -> +$12 cashback = 1 extra Standard app free!)
    const pack5Chk = await (
      await worker.fetch(
        h.req("/api/app/bundles/checkout", {
          method: "POST",
          cookie: h.carolCookie,
          body: { bundle_code: "pack_5_standard", accepted_terms: true },
        }),
        h.env,
        {}
      )
    ).json();
    const pack5Ver = await (
      await worker.fetch(
        h.req(`/api/app/bundles/${pack5Chk.bundle_id}/verify`, { method: "POST", cookie: h.carolCookie }),
        h.env,
        {}
      )
    ).json();
    assert.equal(pack5Ver.verified, true);
    assert.equal(pack5Ver.wallet_bonus_credited_cents, 1200);
    assert.equal(pack5Ver.wallet_balance_cents, 1200);

    // Carol immediately redeems her 6th Standard app free from wallet cashback!
    const freeSixth = await worker.fetch(
      h.req("/api/app/wallet/redeem-plan", {
        method: "POST",
        cookie: h.carolCookie,
        body: { tier: "standard" },
      }),
      h.env,
      {}
    );
    assert.equal(freeSixth.status, 201);
    const freeSixthJson = await freeSixth.json();
    assert.equal(freeSixthJson.tier, "standard");
    assert.equal(freeSixthJson.spent_cents, 1200);
    assert.equal(freeSixthJson.remaining_balance_cents, 0);
  } finally {
    h.close();
  }
});

// ============================================================================
// 5. GitHub Actions CI/CD Auto-Push YAML Generator
// ============================================================================

test("V16-CICD-1: GET /api/app/campaigns/:id/ide-bundle generates .github/workflows/gootester-qa.yml with zero secrets", async () => {
  const h = await seedHarness();
  try {
    await h.seedCampaignWithEvidence({
      campaignId: "camp_v16_cicd",
      userId: "usr_alice",
      appPackage: "com.acme.autopush",
      appName: "AutoPush App",
    });

    const resp = await worker.fetch(
      h.req("/api/app/campaigns/camp_v16_cicd/ide-bundle", { cookie: h.aliceCookie }),
      h.env,
      {}
    );
    assert.equal(resp.status, 200);
    const json = await resp.json();

    assert.equal(typeof json.github_actions_yml, "string");
    assert.equal(json.files[".github/workflows/gootester-qa.yml"], json.github_actions_yml);

    const yml = json.github_actions_yml;
    assert.ok(yml.includes("camp_v16_cicd"), "YAML must embed exact campaign ID");
    assert.ok(yml.includes("com.acme.autopush"), "YAML must embed exact Android package ID");
    assert.ok(
      yml.includes(`${ORIGIN}/api/v1/agent/releases/upload-binary?campaign_id=camp_v16_cicd&auto_run=1`),
      "YAML must target PUT upload-binary endpoint with campaign_id & auto_run=1"
    );
    assert.ok(yml.includes("-X PUT"), "YAML must use HTTP PUT");
    assert.ok(yml.includes("X-Apk-Sha256"), "YAML must send X-Apk-Sha256 header");
    assert.ok(
      yml.includes("Authorization: Bearer ${{ secrets.GOOTESTER_API_KEY }}"),
      "YAML must use GitHub Actions secret expression"
    );
    assert.ok(
      yml.includes("automated_runs_count_as_human_testers: false"),
      "YAML must include truthful compliance notice"
    );
    assert.ok(!yml.includes("gt_live_"), "YAML must NEVER embed hardcoded API keys");

    // Cross-tenant check: Bob cannot fetch Alice's IDE bundle
    const bobDenied = await worker.fetch(
      h.req("/api/app/campaigns/camp_v16_cicd/ide-bundle", { cookie: h.bobCookie }),
      h.env,
      {}
    );
    assert.equal(bobDenied.status, 404);
  } finally {
    h.close();
  }
});

// ============================================================================
// 6. Auth Guards, Rate Limit Headers & EXPLAIN QUERY PLAN for 0013 Indexes
// ============================================================================

test("V16-SEC-1: Unauthenticated & unverified customer guards, public proof rate-limit headers & 0013 index query plans", async () => {
  const h = await seedHarness();
  try {
    // 1. All 4 new 0013 indexes are utilized by SQLite query planner
    const planChecks = [
      {
        label: "campaign_share_links_campaign_status",
        sql: "EXPLAIN QUERY PLAN SELECT * FROM campaign_share_links WHERE campaign_id = 'c1' AND status = 'active'",
        expectedIndex: "idx_campaign_share_links_campaign_status",
      },
      {
        label: "credit_wallet_ledger_user_created",
        sql: "EXPLAIN QUERY PLAN SELECT * FROM credit_wallet_ledger WHERE user_id = 'u1' ORDER BY created_at DESC LIMIT 20",
        expectedIndex: "idx_credit_wallet_ledger_user_created",
      },
      {
        label: "app_credit_bundles_user_created",
        sql: "EXPLAIN QUERY PLAN SELECT * FROM app_credit_bundles WHERE user_id = 'u1' ORDER BY created_at DESC LIMIT 20",
        expectedIndex: "idx_app_credit_bundles_user_created",
      },
      {
        label: "referral_redemptions_referrer",
        sql: "EXPLAIN QUERY PLAN SELECT * FROM referral_redemptions WHERE referrer_user_id = 'u1'",
        expectedIndex: "idx_referral_redemptions_referrer",
      },
    ];
    for (const chk of planChecks) {
      const { results } = await h.db.prepare(chk.sql).all();
      const details = results.map((r) => r.detail).join(" | ");
      assert.ok(
        details.includes(chk.expectedIndex),
        `Expected ${chk.label} query plan to use ${chk.expectedIndex}, got: ${details}`
      );
    }

    // 2. Unauthenticated callers get 401 on all /api/app/* V16 routes
    const protectedEndpoints = [
      ["GET", "/api/app/referrals"],
      ["POST", "/api/app/referrals/claim"],
      ["POST", "/api/app/wallet/redeem-plan"],
      ["GET", "/api/app/bundles"],
      ["POST", "/api/app/bundles/checkout"],
      ["POST", "/api/app/bundles/bnd_fake_1/verify"],
      ["POST", "/api/app/bundles/bnd_fake_1/claim-slot"],
      ["GET", "/api/app/campaigns/camp_x/share-link"],
      ["POST", "/api/app/campaigns/camp_x/share-link"],
      ["DELETE", "/api/app/campaigns/camp_x/share-link/shl_x"],
    ];
    for (const [m, p] of protectedEndpoints) {
      const rUnauth = await worker.fetch(
        h.req(p, { method: m, body: m === "POST" ? {} : null }),
        h.env,
        {}
      );
      assert.equal(rUnauth.status, 401, `Expected 401 unauthenticated for ${m} ${p}, got ${rUnauth.status}`);

      const rUnver = await worker.fetch(
        h.req(p, { method: m, cookie: h.unverifiedCookie, body: m === "POST" ? {} : null }),
        h.env,
        {}
      );
      assert.equal(rUnver.status, 403, `Expected 403 unverified for ${m} ${p}, got ${rUnver.status}`);
    }

    // 3. Public proof error responses ALSO enforce noindex, no-referrer, no-store headers
    const missingProof = await worker.fetch(
      h.req("/api/public/proof/gtp_000000000000000000000000"),
      h.env,
      {}
    );
    assert.equal(missingProof.status, 404);
    assert.equal(missingProof.headers.get("X-Robots-Tag"), "noindex, nofollow");
    assert.equal(missingProof.headers.get("Referrer-Policy"), "no-referrer");
    assert.equal(missingProof.headers.get("Cache-Control"), "no-store");

    // 4. Public proof rate limiting enforced (pre-seed bucket at limit=60 -> 61st gets 429 + headers!)
    await h.db
      .prepare(
        `INSERT INTO rate_limits (bucket_key, hit_count, window_start)
         VALUES ('public_proof:198.51.100.200', 60, datetime('now'))`
      )
      .run();
    const rlResp = await worker.fetch(
      h.req("/api/public/proof/gtp_000000000000000000000000", {
        headers: { "CF-Connecting-IP": "198.51.100.200" },
      }),
      h.env,
      {}
    );
    assert.equal(rlResp.status, 429);
    assert.equal(rlResp.headers.get("X-Robots-Tag"), "noindex, nofollow");
    assert.equal(rlResp.headers.get("Referrer-Policy"), "no-referrer");
    assert.equal(rlResp.headers.get("Cache-Control"), "no-store");
  } finally {
    h.close();
  }
});
